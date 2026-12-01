/* Vorlesen (Stimme des Geräts, kostenlos) und Diktieren (Aufnahme, Abschrift über OpenRouter). */
import { el, icon } from "./ui.js";

/* ---------- Vorlesen ---------- */
export const canSpeak = () => "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

/* Markdown, Code und Formelzeichen klingen vorgelesen unsinnig */
export function speakable(text) {
  return String(text)
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, "")
    .replace(/```[\s\S]*?(```|$)/g, "\nCode ausgelassen.\n")
    .replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]/g, " Formel. ")
    .replace(/\\\(([\s\S]*?)\\\)|\$(?!\s)([^$\n]*?[^$\s])\$(?!\d)/g, (_, a, b) => (a ?? b).replace(/\\[a-zA-Z]+|[{}\\]/g, " "))
    .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "Link")
    .replace(/^\s*\|?[\s|:-]*-{3,}[\s|:-]*$/gm, "")
    .replace(/^\s*(#{1,6}|>|[-*+•])\s+/gm, "")
    .replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, "$1")
    .replace(/\*\*|__|`|(?<!\w)\*(?=\S)|(?<=\S)\*(?!\w)/g, "")
    .replace(/[ \t]*\|[ \t]*/g, ", ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}
/* Kurze Stücke: lange Texte bricht iOS sonst mittendrin ab */
export function chunks(text, max = 220) {
  const out = [];
  for (const line of text.split("\n")) {
    let part = "";
    for (let piece of line.split(/(?<=[.!?:;])\s+/)) {
      while (piece.length > max) {
        const cut = Math.max(piece.lastIndexOf(", ", max), piece.lastIndexOf(" ", max));
        if (part) { out.push(part); part = ""; }
        const at = cut > 0 ? cut + 1 : max;
        out.push(piece.slice(0, at).trim()); piece = piece.slice(at).trim();
      }
      if (part && part.length + piece.length + 1 > max) { out.push(part); part = ""; }
      part = part ? `${part} ${piece}` : piece;
    }
    if (part.trim()) out.push(part.trim());
  }
  return out;
}

let reading = null;                  /* laufendes Vorlesen */
export function stopSpeaking() {
  const was = reading; reading = null;
  if (!was) return;
  speechSynthesis.cancel();
  was.onState(false);
}
function germanVoice() {
  const de = speechSynthesis.getVoices().filter((v) => /^de([-_]|$)/i.test(v.lang));
  return de.find((v) => /premium|enhanced|erweitert/i.test(`${v.name} ${v.voiceURI}`)) || de.find((v) => /de[-_]DE/i.test(v.lang) && v.default) || de.find((v) => /de[-_]DE/i.test(v.lang)) || de[0] || null;
}
/* Ein Tipp startet, der nächste auf denselben Knopf stoppt */
export function toggleSpeak(id, text, onState) {
  const same = reading?.id === id;
  stopSpeaking();
  if (same) return;
  const parts = chunks(speakable(text));
  if (!parts.length) return;
  const job = { id, onState, utterance: null };
  reading = job;
  onState(true);
  const voice = germanVoice();
  const next = (i) => {
    if (reading !== job) return;
    if (i >= parts.length) { reading = null; onState(false); return; }
    const u = new SpeechSynthesisUtterance(parts[i]);
    u.lang = "de-DE"; if (voice) u.voice = voice;
    u.onend = () => next(i + 1);
    u.onerror = () => { if (reading === job) { reading = null; onState(false); } };
    job.utterance = u;               /* festhalten, sonst verschwindet das Ende-Ereignis */
    speechSynthesis.speak(u);
  };
  speechSynthesis.cancel();
  next(0);
}
if (typeof addEventListener === "function") addEventListener("pagehide", stopSpeaking);

/* ---------- Diktieren ---------- */
const STT_URL = "https://openrouter.ai/api/v1/audio/transcriptions";
const STT_MODEL = "openai/whisper-large-v3-turbo";
const PER_SECOND = 0.000003;         /* Dollar, falls die Antwort keine Kosten nennt */
const MAX_SECONDS = 300;
const TYPES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];

const base64 = (blob) => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] || "");
  r.onerror = () => fail(r.error);
  r.readAsDataURL(blob);
});
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/* app: { button, host, key(), needKey(), insert(text), cents(c) } */
export function createDictation(app) {
  const { button, host } = app;
  let state = "idle", recorder = null, stream = null, parts = [], started = 0, ticker = 0, hide = 0, abort = null, kept = null;

  const release = () => { clearInterval(ticker); stream?.getTracks().forEach((t) => t.stop()); stream = null; recorder = null; };
  function mark() {
    const rec = state === "recording";
    button.setAttribute("aria-pressed", String(rec));
    button.setAttribute("aria-label", rec ? "Aufnahme beenden" : "Diktieren");
    button.querySelector("use").setAttribute("href", rec ? "#sf-stop-fill" : "#sf-microphone");
    button.disabled = state === "starting" || state === "sending";
  }
  function tip(text, { go, onGo, onX, long } = {}) {
    clearTimeout(hide);
    const box = el(`div.tip${long ? ".long" : ""}`, { role: "status" }, el("span", { text }));
    if (go) box.append(el("button.tip-go", { type: "button", text: go, onclick: onGo }));
    if (onX) box.append(el("button.tip-x", { type: "button", "aria-label": "Verwerfen", html: icon("xmark"), onclick: onX }));
    host.replaceChildren(box);
    return box.firstChild;
  }
  function idle() { state = "idle"; kept = null; clearTimeout(hide); host.replaceChildren(); mark(); }
  function fail(text, retry) {
    state = "idle"; mark();
    tip(text, { long: true, go: retry ? "Nochmal" : "", onGo: () => send(kept), onX: idle });
  }

  async function start() {
    if (!app.key()) { app.needKey(); return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { fail("Diktieren geht in diesem Browser nicht. Nutze das Mikrofon der Tastatur."); return; }
    stopSpeaking();
    state = "starting"; mark();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
      recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      parts = [];
      recorder.ondataavailable = (e) => { if (e.data?.size) parts.push(e.data); };
      recorder.start(1000);
    } catch (e) {
      release();
      fail(e?.name === "NotAllowedError" ? "Mikrofon nicht erlaubt. In den iOS-Einstellungen freigeben." : "Mikrofon nicht erreichbar. Nutze das Mikrofon der Tastatur.");
      return;
    }
    state = "recording"; started = Date.now(); mark();
    const label = tip("Aufnahme 0:00", { go: "Fertig", onGo: finish, onX: cancel });
    ticker = setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      label.textContent = `Aufnahme ${clock(s)}`;
      if (s >= MAX_SECONDS) finish();
    }, 500);
  }
  function cancel() {
    if (recorder && recorder.state !== "inactive") { recorder.onstop = null; recorder.stop(); }
    release(); idle();
  }
  function finish() {
    if (state !== "recording" || !recorder) return;
    state = "sending"; mark();
    clearInterval(ticker);
    const rec = recorder, seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
    rec.onstop = () => {
      const type = rec.mimeType || parts[0]?.type || "audio/mp4";
      release();
      send({ blob: new Blob(parts, { type }), seconds });
    };
    if (rec.state === "inactive") rec.onstop(); else rec.stop();
  }
  async function send(audio) {
    if (!audio) return;
    kept = audio; state = "sending"; mark();
    abort = new AbortController();
    const mine = abort;
    tip("Wird abgeschrieben …", { onX: () => { mine.abort(); idle(); } });
    try {
      if (!audio.blob.size) throw new Error("Die Aufnahme ist leer.");
      const t = audio.blob.type, format = /webm/.test(t) ? "webm" : /ogg/.test(t) ? "ogg" : "m4a";
      const data = await base64(audio.blob);
      let r;
      try {
        r = await fetch(STT_URL, {
          method: "POST", signal: mine.signal,
          headers: { Authorization: `Bearer ${app.key()}`, "Content-Type": "application/json", "X-Title": "Aql" },
          body: JSON.stringify({ model: STT_MODEL, input_audio: { data, format }, language: "de" }),
        });
      } catch (e) {
        if (mine.signal.aborted) return;
        throw new Error("Keine Verbindung zum Abschreiben. Netz prüfen oder das Mikrofon der Tastatur nutzen.");
      }
      let j = null; try { j = await r.json(); } catch {}
      if (mine.signal.aborted) return;
      if (!r.ok || typeof j?.text !== "string") {
        const why = { 401: "Schlüssel ungültig.", 402: "Guthaben reicht nicht.", 429: "Zu viele Anfragen. Kurz warten." }[r.status] || `Abschreiben ging nicht (${r.status}).`;
        throw new Error(j?.error?.message ? `${why} ${j.error.message}` : why);
      }
      const text = j.text.trim(), exact = typeof j.usage?.cost === "number";
      const cost = `${exact ? "" : "ca. "}${app.cents((exact ? j.usage.cost : (j.usage?.seconds || audio.seconds) * PER_SECOND) * 100)}`;
      state = "idle"; kept = null; mark();
      if (text) app.insert(text);
      tip(text ? `Diktiert · ${cost}` : `Nichts verstanden · ${cost}`);
      hide = setTimeout(() => host.replaceChildren(), 4000);
    } catch (e) {
      if (!mine.signal.aborted) fail(e?.message || "Abschreiben ging nicht.", true);
    }
  }

  button.addEventListener("click", () => { if (state === "recording") finish(); else if (state === "idle") start(); });
  /* Wechselt die App in den Hintergrund, kappt iOS das Mikrofon: dann gleich abschreiben */
  document.addEventListener("visibilitychange", () => { if (document.hidden) finish(); });
  mark();
  return { start, finish, cancel };
}
