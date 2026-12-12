/* OpenRouter: eine Anfrage mit Streaming (SSE). Schlüssel und Adresse kommen von der App. */
let API = "", getKey = () => "";
export function setupApi(api, keyFn) { API = api; getKey = keyFn; }

/* Gemeinsam für Streaming und Einzelantwort: Anfrage, Netzfehler und Fehlertexte stehen nur hier */
const WHY = { 401: "Schlüssel ungültig oder gelöscht.", 402: "Guthaben reicht nicht. Bei OpenRouter aufladen.", 429: "Zu viele Anfragen. Kurz warten.", 400: "Anfrage abgelehnt." };
const post = async (body, stream, signal) => {
  try {
    return await fetch(API, {
      method: "POST", signal,
      headers: { Authorization: `Bearer ${getKey()}`, "Content-Type": "application/json", "X-Title": "Yun" },
      body: JSON.stringify({ ...body, stream, usage: { include: true } }),
    });
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    throw Object.assign(new Error("Keine Verbindung zu OpenRouter. Netz prüfen."), { net: true });
  }
};
const apiError = (status, m) => {
  const why = WHY[status] || `Fehler ${status || ""}.`;
  return Object.assign(new Error(m ? `${why} (${m})` : why), { status });
};

const RETRY = new Set([408, 429, 500, 502, 503, 504]);
const pause = (ms, signal) => new Promise((ok, fail) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); fail(new DOMException("Abgebrochen", "AbortError")); }, { once: true });
});
/* Netzfehler, Überlastung oder Serverfehler vor dem ersten Zeichen: einmal leise mit demselben Modell neu versuchen */
export async function ask(body, onChunk, signal, again = true) {
  try { return await askOnce(body, onChunk, signal); }
  catch (e) {
    if (!again || e?.name === "AbortError" || signal?.aborted || e?.got || !(e?.net || RETRY.has(e?.status))) throw e;
    await pause(e?.status === 429 ? 2500 : 1200, signal);
    return ask(body, onChunk, signal, false);
  }
}
async function askOnce(body, onChunk, signal) {
  const r = await post(body, true, signal);
  if (!r.ok) {
    let m = ""; try { m = (await r.json())?.error?.message || ""; } catch {}
    throw apiError(r.status, m);
  }
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = "", got = false;
  for (;;) {
    let done, value;
    try { ({ done, value } = await reader.read()); }
    catch (e) { if (e?.name === "AbortError") throw e; throw Object.assign(new Error("Verbindung abgerissen."), { net: true, got }); }
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const d = line.slice(5).trim();
      if (d === "[DONE]") return;
      let j; try { j = JSON.parse(d); } catch { continue; }
      if (j.error) throw Object.assign(new Error(j.error.message || "Fehler vom Anbieter."), { status: Number(j.error.code) || 0, got });
      got = true;
      onChunk(j);
    }
  }
}

/* Eine Anfrage ohne Streaming, für Bilder: die Antwort kommt am Stück. */
export async function askOnce2(body, signal) {
  const r = await post(body, false, signal);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw apiError(r.ok ? Number(j.error?.code) || 0 : r.status, j.error?.message || "");
  return j;
}
