/* Gedächtnis und Präferenzen. Beides liegt auf dem Gerät und geht als Text mit deinen Fragen mit.
   Standard: Aql merkt sich Bleibendes selbst und zeigt es unter der Antwort mit "Rückgängig".
   Mit "Vorher fragen" bleibt es beim Vorschlag, gespeichert wird erst nach einem Tipp.
   In Projekten gibt es ein eigenes Projekt-Gedächtnis (project: { name, account, get(), set(text) }). */
import { el, row, group, heading, foot, field, openPage } from "./ui.js";
import { getKv, setKv } from "./db.js";
import { searchOn, toggleSearch } from "./chatsearch.js";

export const LIMITS = { profil: 1375, notizen: 2200, wuensche: 1500, projekt: 2200 };
const NAMES = { profil: "Profil", notizen: "Notizen", wuensche: "Präferenzen", projekt: "Projekt-Gedächtnis" };
const REMEMBER = "aql.remember", USE = "aql.memuse", ASK = "aql.memask";
const MAX_PROPOSALS = 3;
/* Schlüssel, Passwörter, Konto- und Kartennummern gehören nie ins Gedächtnis */
const SECRET = /sk-[a-z0-9_-]{12,}|\b(?:passwort|kennwort|password|pin)\s*(?:ist|:|=)\s*\S+|\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}|\b(?:\d[ -]?){13,19}\b/i;

const num = (n) => n.toLocaleString("de-DE");
const merged = (current, { text, ersetzt }) => {
  if (ersetzt && current.includes(ersetzt)) return current.replace(ersetzt, () => text);
  return current.trim() ? `${current.replace(/\s+$/, "")}\n${text}` : text;
};

export function createMemory() {
  const data = { profil: "", notizen: "", wuensche: "" };
  let loaded = false, timer = 0, dirty = new Set(), status = null;
  const ready = Promise.all([getKv("memory"), getKv("prefs")]).then(([m, p]) => {
    data.profil = String(m?.profil || ""); data.notizen = String(m?.notizen || "");
    data.wuensche = String(p || ""); loaded = true;
  }).catch(() => {});

  const on = () => { try { return localStorage.getItem(REMEMBER) !== "0"; } catch { return true; } };
  const use = () => { try { return localStorage.getItem(USE) !== "0"; } catch { return true; } };
  const ask = () => { try { return localStorage.getItem(ASK) === "1"; } catch { return false; } };
  /* Lesen und Schreiben je Ziel; "projekt" liegt im Projekt selbst */
  const read = (ziel, project) => ziel === "projekt" ? String(project?.get() || "") : data[ziel];
  async function store(ziel, text, project) {
    if (ziel === "projekt") { if (!project) throw new Error("Dieser Chat gehört zu keinem Projekt."); await project.set(text); return; }
    const before = data[ziel];
    data[ziel] = text;
    try { await write(new Set([ziel])); } catch (e) { data[ziel] = before; throw e; }
  }
  async function write(keys) {
    await ready;
    if (!loaded) throw new Error("Speicher nicht erreichbar.");
    if (keys.has("wuensche")) await setKv("prefs", data.wuensche);
    if (keys.has("profil") || keys.has("notizen")) await setKv("memory", { profil: data.profil, notizen: data.notizen });
  }
  async function flush() {
    clearTimeout(timer);
    if (!dirty.size) return;
    const keys = dirty; dirty = new Set();
    try { await write(keys); if (status) status.textContent = "Gespeichert."; }
    catch (e) { for (const k of keys) dirty.add(k); if (status) status.textContent = `Nicht gespeichert: ${e.message}`; }
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  addEventListener("pagehide", flush);

  function editor(key, placeholder, rows) {
    const count = foot(""), tell = () => { count.textContent = `${num(data[key].length)} von ${num(LIMITS[key])} Zeichen`; };
    const box = field({ value: data[key], placeholder, label: NAMES[key], max: LIMITS[key], rows, onInput: (v) => {
      data[key] = v; dirty.add(key); tell(); status.textContent = "";
      clearTimeout(timer); timer = setTimeout(flush, 400);
    } });
    box.input.disabled = !loaded;
    tell();
    return [group(box), count];
  }
  async function showPage() {
    await ready;
    status = foot(loaded ? "" : "Speicher nicht erreichbar. Bitte Aql neu öffnen.");
    status.setAttribute("aria-live", "polite");
    const using = row({ lead: "person-text-rectangle", title: "Gedächtnis in Antworten nutzen", sub: "Präferenzen, Profil und Notizen gehen mit jeder Frage mit", onClick: () => {
      try { localStorage.setItem(USE, use() ? "0" : "1"); } catch {}
      using.setAttribute("aria-checked", String(use()));
    } });
    using.setAttribute("role", "switch"); using.setAttribute("aria-checked", String(use()));
    using.append(el("i.sw"));
    const auto = row({ lead: "bookmark", title: "Aus Chats merken", sub: "Aql merkt sich Bleibendes aus deinen Chats und zeigt es unter der Antwort", onClick: () => {
      try { localStorage.setItem(REMEMBER, on() ? "0" : "1"); } catch {}
      auto.setAttribute("aria-checked", String(on()));
    } });
    auto.setAttribute("role", "switch"); auto.setAttribute("aria-checked", String(on()));
    auto.append(el("i.sw"));
    const asking = row({ lead: "hand-raised", title: "Vorher fragen", sub: "Erst nach deinem Tipp speichern", onClick: () => {
      try { localStorage.setItem(ASK, ask() ? "0" : "1"); } catch {}
      asking.setAttribute("aria-checked", String(ask()));
    } });
    asking.setAttribute("role", "switch"); asking.setAttribute("aria-checked", String(ask()));
    asking.append(el("i.sw"));
    const search = row({ lead: "magnifyingglass", title: "Alte Chats durchsuchen", sub: "Aql darf in früheren Chats nachsehen. Gefundene Auszüge gehen mit an das Modell", onClick: () => search.setAttribute("aria-checked", String(toggleSearch())) });
    search.setAttribute("role", "switch"); search.setAttribute("aria-checked", String(searchOn()));
    search.append(el("i.sw"));
    openPage("Gedächtnis", [
      heading("Präferenzen", true),
      ...editor("wuensche", "Wie soll Aql antworten? Zum Beispiel: kurz, mit Beispiel in Java.", 4),
      heading("Profil"),
      ...editor("profil", "Wer du bist: Studium, Arbeit, Wissensstand.", 6),
      heading("Notizen"),
      ...editor("notizen", "Was Aql sich sonst merken soll.", 8),
      status,
      group(using, auto, asking, search),
      foot("Alles bleibt auf diesem Gerät und geht als Text mit deinen Fragen an OpenRouter. Je voller, desto teurer jede Frage."),
    ], { close: flush });
  }

  /* opts.project: Projekt-Gedächtnis dieses Chats; mit account === false gilt nur das Projekt */
  function prompt({ project } = {}) {
    const out = [], acct = !project || project.account !== false;
    if (acct && use() && data.wuensche.trim()) out.push(`Wünsche des Nutzers an deine Antworten (gehen dem Standardstil vor, eine Projektanweisung und ein aktiver Skill gehen ihnen vor):\n${data.wuensche.trim()}`);
    const known = acct ? [data.profil.trim() && `Über den Nutzer:\n${data.profil.trim()}`, data.notizen.trim() && `Notizen:\n${data.notizen.trim()}`].filter(Boolean) : [];
    if (use() && known.length) out.push(`Gedächtnis, vom Nutzer bestätigt. Nutze es nur, wo es zur Frage passt.\n\n${known.join("\n\n")}`);
    const pm = read("projekt", project).trim();
    if (pm) out.push(`Projekt-Gedächtnis „${project.name}“ (gilt nur in diesem Projekt):\n${pm}`);
    if (loaded && on()) out.push(ask()
      ? "Merken: Taucht in diesem Chat etwas Bleibendes auf, das dir in späteren Chats helfen würde, schlage es von dir aus mit dem Werkzeug merken vor. Warte nicht darauf, darum gebeten zu werden. Beantworte zuerst die Frage vollständig und rufe merken danach auf. Nur, wenn es sich wirklich lohnt; meistens gibt es nichts."
      : "Merken: Taucht in diesem Chat etwas Bleibendes auf, das dir in späteren Chats helfen würde (Angaben zum Nutzer, Ziele, Entscheidungen, Vorlieben, feste Termine), speichere es von dir aus mit dem Werkzeug merken. Warte nicht darauf, darum gebeten zu werden. Beantworte zuerst die Frage vollständig und rufe merken danach auf. Nur, wenn es sich wirklich lohnt; meistens gibt es nichts. Erwähne das Merken in der Antwort nicht.");
    return out.join("\n\n");
  }

  /* Werkzeug "merken": speichert selbst oder legt mit "Vorher fragen" nur einen Vorschlag an */
  function tools(onProposal, earlier = [], { project } = {}) {
    if (!loaded || !on()) return [];
    let made = 0;
    const flat = (t) => t.toLowerCase().replace(/[\s.!]+/g, " ").trim(), seen = new Set(earlier.map(flat));
    const acct = !project || project.account !== false;
    const ziele = [...(acct ? ["profil", "notizen"] : []), ...(project ? ["projekt"] : [])];
    const zielInfo = [acct && "profil: Angaben zur Person.", acct && "notizen: alles andere, das überall gilt.", project && `projekt: gilt nur im Projekt „${project.name}“ (Stoff, Absprachen, Stand).`].filter(Boolean).join(" ");
    return [{
      quiet: true,                     /* steht die Antwort schon, braucht es keine zweite Runde */
      def: { type: "function", function: {
        name: "merken",
        description: "Merkt sich etwas dauerhaft für spätere Chats. Nutze es von dir aus, wenn etwas Bleibendes auftaucht, das in späteren Chats hilft: Angaben zu ihm, Studium, Arbeit, Ziele, Wünsche, Entscheidungen, feste Termine oder was ihm wichtig ist. Nichts Einmaliges, nichts, was schon im Gedächtnis steht.",
        parameters: { type: "object", properties: {
          ziel: { type: "string", enum: ziele, description: zielInfo },
          text: { type: "string", description: "Eine kurze, für sich verständliche Zeile." },
          ersetzt: { type: "string", description: "Nur beim Ändern: der alte Text, wörtlich wie im Gedächtnis." },
        }, required: ["ziel", "text"] },
      } },
      run: async (args) => {
        const ziel = args?.ziel, text = String(args?.text || "").trim(), ersetzt = String(args?.ersetzt || "").trim();
        if (!ziele.includes(ziel)) return `Fehler: ziel muss ${ziele.join(" oder ")} sein.`;
        if (!text) return "Fehler: text fehlt.";
        if (SECRET.test(text)) return "Abgelehnt: Passwörter, Schlüssel und Kontonummern werden nie gemerkt.";
        const have = read(ziel, project);
        if (have.includes(text)) return "Steht schon im Gedächtnis.";
        if (seen.has(flat(text))) return "Das hat der Nutzer schon abgelehnt oder zurückgenommen. Nicht erneut merken.";
        if (ersetzt && !have.includes(ersetzt)) return "Fehler: Der Text bei ersetzt steht nicht wörtlich im Gedächtnis.";
        const size = merged(have, { text, ersetzt }).length;
        if (size > LIMITS[ziel]) return `Kein Platz: ${NAMES[ziel]} hätte ${size} von ${LIMITS[ziel]} Zeichen. Nutze ersetzt für eine kürzere Fassung oder sag dem Nutzer, dass das Gedächtnis voll ist.`;
        if (made >= MAX_PROPOSALS) return "Genug für diese Antwort.";
        made++; seen.add(flat(text));
        const memo = { ziel, text, ...(ersetzt ? { ersetzt } : {}), state: "offen" };
        if (!ask()) {
          try { await apply(memo, project); } catch (e) { return `Nicht gespeichert: ${e.message}`; }
          memo.state = "gemerkt"; memo.auto = true;
          onProposal(memo);
          return "Gespeichert. Antworte jetzt normal, ohne das Merken zu erwähnen.";
        }
        onProposal(memo);
        return "Der Vorschlag liegt dem Nutzer vor. Gespeichert ist noch nichts. Antworte jetzt normal, ohne den Vorschlag zu wiederholen.";
      },
    }];
  }
  async function apply(memo, project) {
    await ready;
    if (!loaded) throw new Error("Speicher nicht erreichbar.");
    const { ziel } = memo, have = read(ziel, project);
    if (have.includes(memo.text)) return;
    const next = merged(have, memo);
    if (next.length > LIMITS[ziel]) throw new Error(`${NAMES[ziel]} ist voll (${num(next.length)} von ${num(LIMITS[ziel])} Zeichen). Erst im Gedächtnis kürzen.`);
    await store(ziel, next, project);
  }
  /* Rückgängig: neue Zeile entfernen oder den ersetzten Text zurückholen */
  async function undo(memo, project) {
    await ready;
    if (!loaded) throw new Error("Speicher nicht erreichbar.");
    const have = read(memo.ziel, project);
    if (!have.includes(memo.text)) return;
    const lines = have.split("\n"), k = lines.findIndex((l) => l.trim() === memo.text);
    const next = memo.ersetzt ? have.replace(memo.text, () => memo.ersetzt) : k >= 0 ? lines.filter((_, n) => n !== k).join("\n") : have.replace(memo.text, "");
    await store(memo.ziel, next, project);
  }

  /* Backup laden ergänzt nur fehlende Zeilen. Was nicht mehr passt, wird gemeldet. */
  async function importData(memory, prefs) {
    await ready;
    if (!loaded) return { added: 0, skipped: 0 };
    let added = 0, skipped = 0;
    const keys = new Set();
    for (const [key, value] of [["profil", memory?.profil], ["notizen", memory?.notizen], ["wuensche", prefs]]) {
      if (typeof value !== "string" || !value.trim()) continue;
      const have = new Set(data[key].split("\n").map((l) => l.trim()));
      if (!data[key].trim() && value.length <= LIMITS[key]) { data[key] = value; keys.add(key); added += value.split("\n").filter((l) => l.trim()).length; continue; }
      for (const line of value.split("\n")) {
        if (!line.trim() || have.has(line.trim())) continue;
        const next = merged(data[key], { text: line });
        if (next.length > LIMITS[key]) { skipped++; continue; }
        data[key] = next; have.add(line.trim()); keys.add(key); added++;
      }
    }
    if (keys.size) await write(keys);
    return { added, skipped };
  }

  return {
    ready, showPage, prompt, tools, apply, undo, importData,
    exportMemory: () => ({ profil: data.profil, notizen: data.notizen }),
    exportPrefs: () => data.wuensche,
  };
}

/* Karte unter einer Antwort: Merken oder verwerfen */
export function memoCard(memo, { memory, changed, project: lazy }) {
  const box = el("div.memo");
  const project = { get name() { return lazy?.()?.name; }, get account() { return lazy?.()?.account; }, get: () => lazy?.()?.get() || "", set: (t) => { const p = lazy?.(); if (!p) throw new Error("Projekt nicht gefunden."); return p.set(t); } };
  const draw = (error) => {
    if (memo.auto) {
      box.classList.add("auto");
      const gone = memo.state === "zurückgenommen";
      box.replaceChildren(...[
        el("small", { text: `${gone ? "Nicht mehr gemerkt" : "Gemerkt"} · ${NAMES[memo.ziel] || "Notizen"}` }),
        el("p", { text: memo.text }),
        error ? el("small.memo-error", { text: error }) : null,
        el("button.act-btn", { type: "button", text: gone ? "Wieder merken" : "Rückgängig", onclick: async () => {
          try { if (gone) { await memory.apply(memo, project); memo.state = "gemerkt"; } else { await memory.undo(memo, project); memo.state = "zurückgenommen"; } changed(); draw(); }
          catch (e) { draw(e.message); }
        } }),
      ].filter(Boolean));
      return;
    }
    const title = memo.state === "gemerkt" ? "Gemerkt" : memo.state === "verworfen" ? "Nicht gemerkt" : "Merken?";
    const act = (state) => async () => {
      try { if (state === "gemerkt") await memory.apply(memo, project); memo.state = state; changed(); draw(); }
      catch (e) { draw(e.message); }
    };
    box.replaceChildren(...[
      el("small", { text: `${title} · ${NAMES[memo.ziel] || "Notizen"}` }),
      el("p", { text: memo.text }),
      memo.ersetzt ? el("small", { text: `Ersetzt: ${memo.ersetzt}` }) : null,
      error ? el("small.memo-error", { text: error }) : null,
      memo.state === "offen" ? el("div.memo-act", {},
        el("button.act-btn.primary-act", { type: "button", text: "Merken", onclick: act("gemerkt") }),
        el("button.act-btn", { type: "button", text: "Verwerfen", onclick: act("verworfen") }),
        error ? el("button.act-btn", { type: "button", text: "Gedächtnis öffnen", onclick: () => memory.showPage() }) : null,
      ) : null,
    ].filter(Boolean));
  };
  draw();
  return box;
}
