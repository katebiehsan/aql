/* Guthaben bei OpenRouter. /key geht mit jedem Schlüssel; /credits (Kontostand) laut Doku nur mit
   Verwaltungsschlüssel – wird trotzdem versucht und sonst still übergangen. */
const BASE = "https://openrouter.ai/api/v1/";
export const dollars = (v) => (v > 0 && v < 0.005 ? "unter 0,01\u00a0$" : `${(Math.abs(v) < 0.005 ? 0 : v).toFixed(2).replace(".", ",")}\u00a0$`);

async function get(path, key) {
  const r = await fetch(BASE + path, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout?.(10000) });
  if (!r.ok) throw Object.assign(new Error(`Fehler ${r.status}`), { status: r.status });
  return (await r.json()).data;
}
const BUDGET = 10;   /* geplantes Monatsbudget in Dollar */
const num = (v) => typeof v === "number" && Number.isFinite(v);

export async function loadCredit(key) {
  const [own, account] = await Promise.allSettled([get("key", key), get("credits", key)]);
  if (own.status === "rejected") throw own.reason;
  const k = own.value || {}, a = account.status === "fulfilled" ? account.value : null;
  let left = "–", leftSub = "Nicht sichtbar", note = "Den Kontostand zeigt OpenRouter nur einem Verwaltungsschlüssel. Setz bei OpenRouter ein Limit auf deinen Schlüssel, dann steht hier, was davon übrig ist.";
  if (num(a?.total_credits) && num(a?.total_usage)) {
    left = dollars(a.total_credits - a.total_usage); leftSub = `Konto · ${dollars(a.total_credits)} aufgeladen`; note = "";
  } else if (num(k.limit_remaining) && num(k.limit)) {
    left = dollars(k.limit_remaining); leftSub = `Vom Schlüssel-Limit ${dollars(k.limit)}`;
    note = "Das ist der Rest vom Schlüssel-Limit, nicht der Kontostand.";
  }
  /* Hochrechnung: Verbrauch des Monats bis heute, auf den ganzen Monat und auf das Restguthaben bezogen */
  const now = new Date(), day = now.getDate(), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const rest = num(a?.total_credits) && num(a?.total_usage) ? a.total_credits - a.total_usage : num(k.limit_remaining) ? k.limit_remaining : null;
  if (num(k.usage_monthly) && k.usage_monthly >= 0.01 && day >= 3) {
    const rate = k.usage_monthly / day, month = rate * days;
    const reach = rest != null && rest >= 0 ? ` Das Guthaben reicht so ${rest / rate < 1 ? "keinen ganzen Tag" : `etwa ${Math.floor(rest / rate)} ${Math.floor(rest / rate) === 1 ? "Tag" : "Tage"}`}.` : "";
    const plan = `Dein Tempo: ${dollars(rate)} je Tag, hochgerechnet ${dollars(month)} im Monat.${reach}${month > BUDGET ? ` Das liegt über deinen ${BUDGET}\u00a0$ im Monat.` : ""}`;
    note = note ? `${plan} ${note}` : plan;
  } else if (!note) note = "Eine Hochrechnung gibt es ab dem dritten Tag des Monats.";
  const used = num(k.usage) ? dollars(k.usage) : "–";
  const usedSub = num(k.usage_daily) && num(k.usage_monthly) ? `Heute ${dollars(k.usage_daily)} · Monat ${dollars(k.usage_monthly)}` : "Mit diesem Schlüssel";
  return { left, leftSub, used, usedSub, note };
}
