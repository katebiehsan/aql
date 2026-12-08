/* Vorlesen (Stimme des Geräts kostenlos, oder natürliche Stimme über OpenRouter) und Diktieren (Aufnahme mit Abschrift über OpenRouter, ohne Schlüssel Apples Spracherkennung). */
import { el, icon } from "./ui.js";

/* ---------- Vorlesen ---------- */
export const canSpeak = () => "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

/* cloud(): natürliche Stimme an? key(): OpenRouter-Schlüssel, onError(text): Meldung, wenn das Vorlesen scheitert */
const speech = { cloud: () => false, key: () => "", onError: () => {} };
export const configureSpeech = (o) => Object.assign(speech, o);
const TTS_URL = "https://openrouter.ai/api/v1/audio/speech";
const TTS_MODEL = "microsoft/mai-voice-2.1-flash", TTS_VOICE = "de-DE-Mia:MAI-Voice-2.1-Flash";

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
  was.stop?.();
  speechSynthesis.cancel();
  was.onState(false);
}
/* Beste installierte deutsche Stimme: Premium vor Erweitert vor Standard. Siri-Stimmen gibt iOS an Web-Apps nicht heraus. */
const tier = (v) => (/premium/i.test(`${v.name} ${v.voiceURI}`) ? 3 : /enhanced|erweitert/i.test(`${v.name} ${v.voiceURI}`) ? 2 : /compact|kompakt/i.test(v.voiceURI) ? 0 : 1);
function germanVoice() {
  const de = speechSynthesis.getVoices().filter((v) => /^de([-_]|$)/i.test(v.lang));
  const rank = (v) => tier(v) * 4 + (/de[-_]DE/i.test(v.lang) ? 2 : 0) + (v.default ? 1 : 0);
  return de.sort((a, b) => rank(b) - rank(a))[0] || null;
}
/* Für die Einstellungen: welche Stimme Sī auf dem Gerät nimmt */
export function voiceInfo() {
  if (!canSpeak()) return "Dieses Gerät liest nicht vor.";
  const v = germanVoice();
  if (!v) return "Noch keine deutsche Stimme gefunden.";
  const name = v.name.replace(/\s*\((Premium|Erweitert|Enhanced|Compact|Kompakt)\)/i, "");
  return tier(v) >= 2 ? `Aktuelle Stimme: ${name} (${tier(v) === 3 ? "Premium" : "Erweitert"})` : `Aktuelle Stimme: ${name} (Standard). Für besseren Klang eine Premium-Stimme laden.`;
}

/* Ein Tipp startet, der nächste auf denselben Knopf stoppt */
export function toggleSpeak(id, text, onState) {
  const same = reading?.id === id;
  stopSpeaking();
  if (same) return;
  const cloud = speech.cloud() && !!speech.key();
  const parts = chunks(speakable(text), cloud ? 700 : 220);
  if (!parts.length) return;
  const job = { id, onState, utterance: null, stop: null };
  reading = job;
  onState(true);
  if (cloud) { cloudSpeak(job, parts); return; }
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
/* Natürliche Stimme: Stück für Stück holen, das nächste schon laden, während das aktuelle spricht.
   Der Audio-Kontext entsteht im Tipp, sonst sperrt iOS die Wiedergabe. */
function cloudSpeak(job, parts) {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx;
  try { ctx = new AC(); ctx.resume?.(); } catch { reading = null; job.onState(false); speech.onError("Vorlesen geht in diesem Browser nicht."); return; }
  const abort = new AbortController();
  let src = null;
  const close = () => { try { ctx.close(); } catch {} };
  job.stop = () => { abort.abort(); try { src?.stop(); } catch {} close(); };
  const fetchPart = async (input) => {
    const r = await fetch(TTS_URL, {
      method: "POST", signal: abort.signal,
      headers: { Authorization: `Bearer ${speech.key()}`, "Content-Type": "application/json", "X-Title": "Si" },
      body: JSON.stringify({ model: TTS_MODEL, voice: TTS_VOICE, input, response_format: "mp3" }),
    });
    if (!r.ok) {
      let why = ""; try { why = (await r.json())?.error?.message || ""; } catch {}
      throw new Error({ 401: "Schlüssel ungültig.", 402: "Guthaben reicht nicht.", 429: "Zu viele Anfragen. Kurz warten." }[r.status] || `Vorlesen ging nicht (${r.status}). ${why}`.trim());
    }
    return ctx.decodeAudioData(await r.arrayBuffer());
  };
  (async () => {
    try {
      let next = fetchPart(parts[0]); next.catch(() => {});
      for (let i = 0; i < parts.length; i++) {
        const buf = await next;
        if (reading !== job) return;
        if (i + 1 < parts.length) { next = fetchPart(parts[i + 1]); next.catch(() => {}); }
        await new Promise((ok) => { src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.onended = ok; src.start(); });
      }
      if (reading === job) { reading = null; close(); job.onState(false); }
    } catch (e) {
      if (reading !== job) return;
      reading = null; close(); job.onState(false);
      if (e?.name !== "AbortError") speech.onError(e?.message || "Vorlesen ging nicht.");
    }
  })();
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
/* Apples Spracherkennung: nur im Safari-Tab ohne Schlüssel, sie ist dort unzuverlässig. Scheitert sie einmal, merkt sich Sī das und nimmt danach mit Whisper auf. */
const APPLE_FLAG = "aql.dictApple";
const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
/* Als Home-Bildschirm-App liefert Apples Erkennung auf dem iPhone keinen Text: dort gleich Whisper */
const standalone = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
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
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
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
      const vert = h > w * 1.5, L = vert ? h : w, T = vert ? w : h, edge = L - DOT, full = t0 + (edge / SPEED) * 1000;
      const sc = (t) => Math.max(0, ((t - full) / 1000) * SPEED);                              /* wie weit die Reihe schon gelaufen ist */
      const xOf = (s) => Math.min(((s.t - t0) / 1000) * SPEED, edge) - (sc(now) - sc(s.t));
      while (levels.length && xOf(levels[0]) < -DOT) levels.shift();
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      if (w < 60) {                                                    /* im Mikrofon-Kreis: fünf ruhige Striche, die mit der Stimme atmen */
        const n = 5, gap = (w - n * DOT) / (n - 1), shape = [.55, .8, 1, .8, .55];
        g.fillStyle = "rgba(235,235,245,.85)";
        for (let i = 0; i < n; i++) {
          const lv = levels.length ? levels[Math.max(0, levels.length - 1 - Math.abs(i - 2) * 2)].v : 0;
          const bh = DOT + lv * shape[i] * (h - DOT), x = i * (DOT + gap), y = (h - bh) / 2;
          g.beginPath(); if (g.roundRect) g.roundRect(x, y, DOT, bh, DOT / 2); else g.rect(x, y, DOT, bh); g.fill();
        }
        return;
      }
      for (const s of levels) {
        const bh = DOT + s.v * (T - DOT - 2), x = xOf(s), y = (T - bh) / 2;
        g.fillStyle = s.v > 0.06 ? "rgba(168,166,159,.95)" : "rgba(168,166,159,.45)";
        const [rx, ry, rw, rh] = vert ? [y, x, bh, DOT] : [x, y, DOT, bh];
        g.beginPath(); if (g.roundRect) g.roundRect(rx, ry, rw, rh, DOT / 2); else g.rect(rx, ry, rw, rh); g.fill();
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
    fail("Apples Diktat geht in dieser App nicht. Tippe nochmal, dann nimmt Sī mit Whisper auf.");
  }
  function startApple() {
    stopSpeaking();
    let r;
    try { r = new (SR())(); } catch { appleFail(); return; }
    r.lang = "de-DE"; r.continuous = true; r.interimResults = true;   /* iOS meldet "final" nicht überall: der letzte Stand zählt */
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
    r.onresult = (e) => { srText = Array.from(e.results, (x) => x[0]?.transcript || "").join(" ").replace(/\s+/g, " ").trim(); };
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
      tip(text ? "Diktiert · kostenlos" : `Nichts verstanden${err ? ` (${err})` : ""}`);
      hide = setTimeout(() => host.replaceChildren(), 4000);
    };
    /* Manche iOS-Versionen melden weder Start noch Fehler: dann nach 4 Sekunden aufgeben */
    srTimer = setTimeout(() => { if (sr === r && state === "starting") { sr = null; try { r.abort(); } catch {} state = "idle"; appleFail(); } }, 4000);
    try { r.start(); } catch { sr = null; clearTimeout(srTimer); state = "idle"; appleFail(); }
  }

  async function start() {
    if (!app.key() && SR() && !appleBroken() && !standalone()) { startApple(); return; }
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
          headers: { Authorization: `Bearer ${app.key()}`, "Content-Type": "application/json", "X-Title": "Si" },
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
