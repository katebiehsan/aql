/* Vorlesen (Stimme des Geräts, kostenlos) und Diktieren (Apples Spracherkennung kostenlos, sonst Aufnahme mit Abschrift über OpenRouter). */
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
/* Apples Spracherkennung: in Safari da, in Home-Bildschirm-Apps oft gesperrt. Scheitert sie einmal, merkt sich Aql das und nimmt danach mit Whisper auf. */
const APPLE_FLAG = "aql.dictApple";
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
const appleBroken = () => { try { return localStorage.getItem(APPLE_FLAG) === "off"; } catch { return false; } };
const markAppleBroken = () => { try { localStorage.setItem(APPLE_FLAG, "off"); } catch {} };
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/* app: { button, host, canvas, key(), needKey(), insert(text), submit(), onRec(an), cents(c) } */
export function createDictation(app) {
  const { button, host, canvas } = app;
  let state = "idle", recorder = null, stream = null, parts = [], started = 0, ticker = 0, hide = 0, abort = null, kept = null;
  let audio = null, analyser = null, raf = 0, levels = [], goAfter = false, shown = false;
  let sr = null, srText = "", srErr = "", srTimer = 0;

  const release = () => {
    clearInterval(ticker); cancelAnimationFrame(raf); raf = 0;
    stream?.getTracks().forEach((t) => t.stop()); stream = null; recorder = null;
    try { audio?.close(); } catch {}
    audio = null; analyser = null;
  };
  /* Punktreihe wie in Claude: kleine Punkte, die Reihe wächst von links und läuft danach gleichmäßig nach links; Sprache lässt Striche wachsen */
  function showWave() {
    if (!canvas) return;
    levels = [];
    const g = canvas.getContext("2d"), SPEED = 90, EVERY = 1000 / 15, DOT = 2.2, buf = analyser ? new Uint8Array(analyser.fftSize) : null;
    let t0 = 0, last = 0, smooth = 0;
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      const dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      if (!t0) { t0 = now; last = now - EVERY; }
      if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      if (now - last >= EVERY) {
        last = now - last > 4 * EVERY ? now : last + EVERY;
        let v = 0;
        if (analyser) {
          analyser.getByteTimeDomainData(buf);
          let sum = 0; for (const b of buf) { const d = (b - 128) / 128; sum += d * d; }
          v = Math.max(0, Math.min(1, (Math.sqrt(sum / buf.length) - 0.012) / 0.14)) ** 0.7;   /* Rauschen bleibt ein Punkt */
        }
        smooth = v > smooth ? v : smooth * 0.8 + v * 0.2;                                       /* schnell hoch, langsam runter */
        levels.push({ t: now, v: smooth });
      }
      const edge = w - DOT, full = t0 + (edge / SPEED) * 1000;
      const sc = (t) => Math.max(0, ((t - full) / 1000) * SPEED);                              /* wie weit die Reihe schon gelaufen ist */
      const xOf = (s) => Math.min(((s.t - t0) / 1000) * SPEED, edge) - (sc(now) - sc(s.t));
      while (levels.length && xOf(levels[0]) < -DOT) levels.shift();
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      for (const s of levels) {
        const bh = DOT + s.v * (h - DOT - 2), x = xOf(s), y = (h - bh) / 2;
        g.fillStyle = s.v > 0.06 ? "rgba(232,227,216,.95)" : "rgba(194,194,183,.5)";
        g.beginPath(); if (g.roundRect) g.roundRect(x, y, DOT, bh, DOT / 2); else g.rect(x, y, DOT, bh); g.fill();
      }
    };
    raf = requestAnimationFrame(tick);
  }
  function mark() {
    const rec = state === "recording";
    button.setAttribute("aria-pressed", String(rec));
    button.setAttribute("aria-label", rec ? "Aufnahme beenden" : "Diktieren");
    button.querySelector("use").setAttribute("href", rec ? "#sf-stop-fill" : "#sf-microphone");
    button.disabled = state === "starting" || state === "sending";
    if (shown !== rec) { shown = rec; app.onRec?.(rec); }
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

  /* ---------- Apples Spracherkennung (kostenlos) ---------- */
  function appleFail() {
    markAppleBroken();
    fail("Apples Diktat geht in dieser App nicht. Tippe nochmal, dann nimmt Aql mit Whisper auf.");
  }
  function startApple() {
    stopSpeaking();
    let r;
    try { r = new (SR())(); } catch { appleFail(); return; }
    r.lang = "de-DE"; r.continuous = true; r.interimResults = false;
    srText = ""; srErr = ""; sr = r; goAfter = false;
    state = "starting"; mark();
    r.onstart = () => {
      if (sr !== r) return;
      clearTimeout(srTimer);
      state = "recording"; started = Date.now(); mark();
      host.replaceChildren();
      showWave();                                   /* ohne Mikrofon-Pegel: nur die ruhige Punktreihe */
      ticker = setInterval(() => { if ((Date.now() - started) / 1000 >= MAX_SECONDS) finish(); }, 500);
    };
    r.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) srText += `${e.results[i][0].transcript} `; };
    r.onerror = (e) => { srErr = e.error || "error"; };
    r.onend = () => {
      if (sr !== r) return;
      sr = null; clearTimeout(srTimer); clearInterval(ticker); cancelAnimationFrame(raf); raf = 0;
      const err = srErr, text = srText.trim(), go = goAfter, started4 = state === "starting";
      if (err === "aborted") { idle(); return; }
      if (["service-not-allowed", "not-allowed", "language-not-supported"].includes(err) || (started4 && !text)) { state = "idle"; appleFail(); return; }
      if (err && err !== "no-speech" && !text) { fail("Diktieren ging nicht. Nutze das Mikrofon der Tastatur."); return; }
      state = "idle"; kept = null; mark();
      if (text) app.insert(text);
      if (text && go) app.submit?.();
      tip(text ? "Diktiert · kostenlos" : "Nichts verstanden");
      hide = setTimeout(() => host.replaceChildren(), 4000);
    };
    /* Manche iOS-Versionen melden weder Start noch Fehler: dann nach 4 Sekunden aufgeben */
    srTimer = setTimeout(() => { if (sr === r && state === "starting") { sr = null; try { r.abort(); } catch {} state = "idle"; appleFail(); } }, 4000);
    try { r.start(); } catch { sr = null; clearTimeout(srTimer); state = "idle"; appleFail(); }
  }

  async function start() {
    if (SR() && !appleBroken()) { startApple(); return; }
    if (!app.key()) { app.needKey(); return; }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { fail("Diktieren geht in diesem Browser nicht. Nutze das Mikrofon der Tastatur."); return; }
    stopSpeaking();
    state = "starting"; mark();
    /* Der Audio-Kontext muss im Tipp entstehen, sonst lässt iOS ihn nicht laufen */
    try { const AC = window.AudioContext || window.webkitAudioContext; audio = AC ? new AC() : null; audio?.resume?.(); } catch { audio = null; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (audio) { try { const src = audio.createMediaStreamSource(stream); analyser = audio.createAnalyser(); analyser.fftSize = 512; src.connect(analyser); } catch { analyser = null; } }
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
    host.replaceChildren();
    showWave();
    ticker = setInterval(() => { if ((Date.now() - started) / 1000 >= MAX_SECONDS) finish(); }, 500);
  }
  function cancel() {
    if (sr) { const r = sr; sr = null; clearTimeout(srTimer); try { r.abort(); } catch {} release(); idle(); return; }
    if (recorder && recorder.state !== "inactive") { recorder.onstop = null; recorder.stop(); }
    release(); idle();
  }
  function finish(go) {
    if (sr && state === "recording") {
      goAfter = go === true; state = "sending"; mark(); clearInterval(ticker);
      tip("Wird abgeschrieben …");
      const r = sr; try { r.stop(); } catch {}
      setTimeout(() => { if (sr === r && state === "sending") { try { r.abort(); } catch {} sr = null; idle(); } }, 6000);
      return;
    }
    if (state !== "recording" || !recorder) return;
    goAfter = go === true;
    state = "sending"; mark();
    clearInterval(ticker);
    const rec = recorder, seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
    rec.onstop = () => {
      const type = rec.mimeType || parts[0]?.type || "audio/mp4";
      release();
      send({ blob: new Blob(parts, { type }), seconds, go: goAfter });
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
      if (text && audio.go) app.submit?.();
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
  return { start, finish, cancel, recording: () => state === "recording" };
}
