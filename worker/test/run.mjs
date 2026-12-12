/* Lokaler Test: Attrappe für OpenRouter + wrangler dev. Prüft Auth, Proxy, Sync, Hintergrund-Auftrag (auch bei Abbruch des Clients). */
import http from "node:http"; import { spawn } from "node:child_process"; import fs from "node:fs";
const MOCK = 8791, W = 8792, T = "testtoken-123", base = `http://127.0.0.1:${W}`;
let fail = 0; const ok = (c, m) => { console.log((c ? "  ok   " : "  FEHL ") + m); if (!c) fail++; };
const words = Array.from({ length: 24 }, (_, i) => `w${i} `);
const mock = http.createServer((req, res) => {
  let b = ""; req.on("data", (d) => (b += d)); req.on("end", async () => {
    if (req.headers.authorization !== "Bearer sk-or-geheim") { res.writeHead(401).end('{"error":{"message":"key"}}'); return; }
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const w of words) { res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`); await new Promise((r) => setTimeout(r, 120)); }
    res.end("data: [DONE]\n\n");
  });
}).listen(MOCK);
fs.writeFileSync(".dev.vars", `YUN_TOKEN=${T}\nOPENROUTER_KEY=sk-or-geheim\n`);
const wr = spawn("npx", ["wrangler", "dev", "--port", String(W), "--var", `UPSTREAM:http://127.0.0.1:${MOCK}`, "--var", "ALLOWED_ORIGINS:http://localhost:8000"], { stdio: ["ignore", "pipe", "pipe"] });
let log = ""; wr.stdout.on("data", (d) => (log += d)); wr.stderr.on("data", (d) => (log += d));
const H = { authorization: `Bearer ${T}`, "content-type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base + "/health", { headers: H })).ok) break; } catch {} await sleep(500); }
  ok((await fetch(base + "/health")).status === 401, "ohne Token: 401");
  ok((await fetch(base + "/health", { headers: { authorization: "Bearer falsch" } })).status === 401, "falscher Token: 401");
  const pre = await fetch(base + "/health", { method: "OPTIONS", headers: { origin: "http://localhost:8000" } });
  ok(pre.headers.get("access-control-allow-origin") === "http://localhost:8000", "CORS: erlaubte Herkunft");
  const bad = await fetch(base + "/health", { method: "OPTIONS", headers: { origin: "https://boese.example" } });
  ok(!bad.headers.get("access-control-allow-origin"), "CORS: fremde Herkunft bekommt nichts");

  const pr = await fetch(base + "/chat", { method: "POST", headers: H, body: JSON.stringify({ model: "x", messages: [] }) });
  const txt = await pr.text(); ok(pr.status === 200 && txt.includes("w23") && txt.includes("[DONE]"), "Proxy: Stream kommt vollständig durch, Schlüssel stammt aus dem Secret");

  const c1 = { id: "c1", title: "Hallo", messages: [{ role: "user", content: "Hi" }] };
  await fetch(base + "/sync/c1", { method: "PUT", headers: H, body: JSON.stringify(c1) });
  const g = await (await fetch(base + "/sync?since=0", { headers: H })).json();
  ok(g.chats.length === 1 && g.chats[0].data.title === "Hallo", "Sync: Chat gespeichert und abgeholt");
  const since = g.chats[0].ts; await sleep(5);
  ok((await (await fetch(base + `/sync?since=${since}`, { headers: H })).json()).chats.length === 0, "Sync: nur Neues seit Zeitstempel");
  await fetch(base + "/sync/c1", { method: "DELETE", headers: H });
  ok((await (await fetch(base + "/sync?since=0", { headers: H })).json()).chats.length === 0, "Sync: Löschen");

  const st = await fetch(base + "/job/j1", { method: "POST", headers: H, body: JSON.stringify({ model: "x", messages: [] }) });
  ok(st.status === 200, "Auftrag: gestartet, Antwort sofort da (Client muss nicht warten)");
  await sleep(700); // App "wird geschlossen": der Client fragt jetzt lange nichts mehr ab
  const mid = await (await fetch(base + "/job/j1?from=0", { headers: H })).json();
  ok(mid.state === "running" && mid.length > 0 && mid.length < 24 * 4, `Auftrag: läuft, Teilstand ${mid.length} Zeichen`);
  await sleep(3500); // ... und später kommt er zurück
  const end = await (await fetch(base + `/job/j1?from=${mid.length}`, { headers: H })).json();
  ok(end.state === "done" && mid.text + end.text === words.join(""), "Auftrag: ohne Client zu Ende gelaufen, Rest ab Position n vollständig und ohne Lücke");
  await fetch(base + "/job/j2", { method: "POST", headers: H, body: JSON.stringify({}) }); await sleep(400);
  await fetch(base + "/job/j2", { method: "DELETE", headers: H });
  ok((await fetch(base + "/job/j2", { headers: H })).status === 404, "Auftrag: abbrechen und löschen");
} catch (e) { console.log("FEHLER", e); fail++; log += "\n" + e; }
finally { wr.kill("SIGTERM"); mock.close(); fs.rmSync(".dev.vars", { force: true }); if (fail) console.log(log.slice(-1500)); console.log(fail ? `${fail} Fehler` : "Ergebnis: alles in Ordnung"); process.exit(fail ? 1 : 0); }
