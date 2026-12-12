/* Yún-Worker. Drei Aufgaben:
   1. Schlüssel-Proxy: der OpenRouter-Schlüssel liegt hier als Secret, nicht im Browser.
   2. Sync: Chats als JSON-Blöcke in SQLite (ein Durable Object, ein Nutzer).
   3. Hintergrund-Antwort: ein Job holt die Antwort von OpenRouter, speichert sie Stück für Stück und
      läuft weiter, wenn die App geschlossen wird. Die App holt den Rest später ab (GET /job/:id?from=n).
   Alle Routen brauchen "Authorization: Bearer <YUN_TOKEN>". */
import { DurableObject } from "cloudflare:workers";

const json = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", ...h } });
const same = (a, b) => { // Token-Vergleich in gleicher Zeit
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
};
const cors = (req, env) => {
  const o = req.headers.get("origin") || "", ok = env.ALLOWED_ORIGINS.split(",").includes(o);
  return ok ? { "access-control-allow-origin": o, "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "vary": "origin" } : {};
};

export default {
  async fetch(req, env) {
    const h = cors(req, env), url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (!env.YUN_TOKEN || !env.OPENROUTER_KEY) return json({ error: "Worker nicht eingerichtet (Secrets fehlen)." }, 500, h);
    const tok = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
    if (!same(tok, env.YUN_TOKEN)) return json({ error: "Nicht erlaubt." }, 401, h);
    const stub = env.YUN.get(env.YUN.idFromName("main"));
    const r = await stub.fetch(req);
    const out = new Response(r.body, r); for (const [k, v] of Object.entries(h)) out.headers.set(k, v);
    return out;
  },
};

export class Yun extends DurableObject {
  constructor(state, env) {
    super(state, env); this.env = env; this.sql = state.storage.sql; this.live = new Map();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, ts INTEGER NOT NULL, state TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', err TEXT);`);
  }

  async fetch(req) {
    const url = new URL(req.url), p = url.pathname.split("/").filter(Boolean);
    try {
      if (p[0] === "chat" && req.method === "POST") return this.proxy(req);
      if (p[0] === "sync") return this.sync(req, url, p);
      if (p[0] === "job") return this.job(req, url, p);
      if (p[0] === "health") return json({ ok: true });
      return json({ error: "Unbekannt." }, 404);
    } catch (e) { return json({ error: String(e?.message || e) }, 500); }
  }

  /* 1. Durchreichen, mit dem Schlüssel aus dem Secret */
  async proxy(req) {
    const up = await fetch(this.env.UPSTREAM, { method: "POST", signal: req.signal,
      headers: { authorization: `Bearer ${this.env.OPENROUTER_KEY}`, "content-type": "application/json", "x-title": "Yun" }, body: req.body });
    return new Response(up.body, { status: up.status, headers: { "content-type": up.headers.get("content-type") || "application/json" } });
  }

  /* 2. Sync: GET /sync?since=ts, PUT /sync/:id (Body = Chat als JSON), DELETE /sync/:id */
  sync(req, url, p) {
    if (req.method === "GET") {
      const since = Number(url.searchParams.get("since")) || 0;
      const rows = [...this.sql.exec("SELECT id, ts, data FROM chats WHERE ts > ? ORDER BY ts LIMIT 200", since)];
      return json({ chats: rows.map((r) => ({ id: r.id, ts: r.ts, data: JSON.parse(r.data) })) });
    }
    const id = p[1]; if (!id || id.length > 80) return json({ error: "ID fehlt." }, 400);
    if (req.method === "DELETE") { this.sql.exec("DELETE FROM chats WHERE id = ?", id); return json({ ok: true }); }
    if (req.method === "PUT") return req.text().then((t) => {
      if (t.length > 1_500_000) return json({ error: "Chat zu groß." }, 413);
      JSON.parse(t); const ts = Date.now();
      this.sql.exec("INSERT INTO chats (id, ts, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET ts = excluded.ts, data = excluded.data", id, ts, t);
      return json({ ok: true, ts });
    });
    return json({ error: "Methode nicht erlaubt." }, 405);
  }

  /* 3. Jobs: POST /job/:id (Body = OpenRouter-Anfrage) startet; GET /job/:id?from=n liefert Text ab Zeichen n */
  job(req, url, p) {
    const id = p[1]; if (!id || id.length > 80) return json({ error: "ID fehlt." }, 400);
    if (req.method === "POST") return req.json().then((body) => { this.start(id, body); return json({ ok: true, id }); });
    if (req.method === "GET") {
      const j = [...this.sql.exec("SELECT state, text, err FROM jobs WHERE id = ?", id)][0];
      if (!j) return json({ error: "Kein solcher Auftrag." }, 404);
      const from = Number(url.searchParams.get("from")) || 0;
      return json({ state: j.state, from, text: j.text.slice(from), length: j.text.length, error: j.err });
    }
    if (req.method === "DELETE") { this.live.get(id)?.abort(); this.sql.exec("DELETE FROM jobs WHERE id = ?", id); return json({ ok: true }); }
    return json({ error: "Methode nicht erlaubt." }, 405);
  }

  start(id, body) {
    if (this.live.has(id)) return;
    this.sql.exec("DELETE FROM jobs WHERE ts < ?", Date.now() - 7 * 864e5); // alte Aufträge nach 7 Tagen weg
    this.sql.exec("INSERT OR REPLACE INTO jobs (id, ts, state, text) VALUES (?, ?, 'running', '')", id, Date.now());
    const ac = new AbortController(); this.live.set(id, ac);
    this.beat();
    this.run(id, body, ac); // läuft weiter, auch wenn die App längst zu ist
  }

  /* Herzschlag: solange ein Auftrag läuft, weckt ein Alarm das Objekt alle 20 s, damit Cloudflare es nicht für untätig hält */
  beat() { this.ctx.storage.setAlarm(Date.now() + 20_000); }
  async alarm() { if (this.live.size) this.beat(); }

  async run(id, body, ac) {
    let text = "", last = 0;
    const save = (state, err = null) => this.sql.exec("UPDATE jobs SET state = ?, text = ?, err = ? WHERE id = ?", state, text, err, id);
    try {
      const r = await fetch(this.env.UPSTREAM, { method: "POST", signal: ac.signal,
        headers: { authorization: `Bearer ${this.env.OPENROUTER_KEY}`, "content-type": "application/json", "x-title": "Yun" },
        body: JSON.stringify({ ...body, stream: true }) });
      if (!r.ok) { save("error", `OpenRouter ${r.status}`); return; }
      const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i; while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith("data:")) continue;
          const d = line.slice(5).trim(); if (d === "[DONE]") continue;
          try { text += JSON.parse(d)?.choices?.[0]?.delta?.content || ""; } catch {}
        }
        if (Date.now() - last > 400) { last = Date.now(); save("running"); }
      }
      save("done");
    } catch (e) { save(ac.signal.aborted ? "stopped" : "error", ac.signal.aborted ? null : String(e?.message || e)); }
    finally { this.live.delete(id); }
  }
}
