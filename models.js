/* Alle Modelle an einer Stelle. Preise: OpenRouter, Stand Dez. 2026, je nach Anbieter verschieden.
   est = Dollar je Mio. Tokens rein und raus beim Hersteller selbst, nur für die Schätzung der Modell-Weiche. */
export const MODELS = {
  ds:   { name: "DeepSeek V4.1 Flash 1017", slug: "deepseek/deepseek-v4.1-flash-1017", short: "DeepSeek", inUsd: 0.05, est: [0.15, 0.6], desc: "Für fast alles · schnell und sehr günstig" },
  max:  { name: "Qwen4 Max",                slug: "qwen/qwen4-max",                    short: "Qwen",     inUsd: 1.43, est: [1.43, 4.3], desc: "Für Mathe und schwere Fragen · teurer" },
  kimi: { name: "Kimi K3.1 Pro",            slug: "moonshotai/kimi-k3.1-pro",          short: "Kimi",     inUsd: 2, est: [2, 10], always: true, desc: "Für Folien, Bilder und Einstieg · am teuersten" },
  glm:  { name: "GLM 5.4",                  slug: "z-ai/glm-5.4",                      short: "GLM",      inUsd: 1.4, est: [1.4, 4.4], desc: "Für Code und lange Aufgaben · teurer" },
};
/* Aufwand = wie lange das Modell nachdenkt (reasoning.effort bei OpenRouter). "off" = nicht nachdenken. */
export const EFFORTS = [{ key: "off", label: "Aus" }, { key: "low", label: "Niedrig" }, { key: "medium", label: "Mittel" }, { key: "high", label: "Hoch" }];
export const RECOMMENDED = (key) => (MODELS[key]?.always ? "low" : "medium");
/* Kimi denkt immer: ohne Nachdenken ausdrücklich "low" (Standard wäre "max"), Temperatur weglassen. */
export function params(key, think, level = "high") {
  const m = MODELS[key];
  return {
    model: m.slug,
    ...(m.always ? {} : { temperature: 0.4 }),
    reasoning: think ? { effort: level } : m.always ? { effort: "low" } : { enabled: false },
  };
}

/* Weitere Modelle: eigene OpenRouter-Modelle, nur auf diesem Gerät gespeichert (aql.extra).
   Der Preis kommt aus der öffentlichen Modellliste von OpenRouter, nichts ist geschätzt. */
const EXTRA = "aql.extra";
const readExtra = () => { try { const l = JSON.parse(localStorage.getItem(EXTRA) || "[]"); return Array.isArray(l) ? l.filter((x) => x?.key && x.slug) : []; } catch { return []; } };
const writeExtra = (l) => { try { localStorage.setItem(EXTRA, JSON.stringify(l)); } catch {} };
for (const x of readExtra()) if (!MODELS[x.key]) MODELS[x.key] = { ...x, extra: true };
export const extras = () => Object.entries(MODELS).filter(([, m]) => m.extra).map(([key]) => key);
export function addExtra(entry) {
  const key = `x-${entry.slug}`;
  MODELS[key] = { ...entry, key, extra: true };
  writeExtra([...readExtra().filter((x) => x.key !== key), MODELS[key]]);
  return key;
}
export function dropExtra(key) {
  if (!MODELS[key]?.extra) return;
  delete MODELS[key];
  writeExtra(readExtra().filter((x) => x.key !== key));
}
/* Sucht ein Modell in der Liste von OpenRouter; wirft, wenn es das nicht gibt */
export async function lookupModel(slug) {
  const r = await fetch("https://openrouter.ai/api/v1/models", { cache: "no-store", signal: AbortSignal.timeout?.(15000) });
  if (!r.ok) throw new Error(`Fehler ${r.status}`);
  const m = (await r.json()).data?.find((x) => x.id === slug);
  if (!m) throw new Error("Dieses Modell gibt es bei OpenRouter nicht.");
  const inUsd = +m.pricing?.prompt * 1e6, outUsd = +m.pricing?.completion * 1e6;
  if (!Number.isFinite(inUsd) || !Number.isFinite(outUsd)) throw new Error("OpenRouter nennt keinen Preis.");
  const round = (v) => +v.toPrecision(3);
  return { name: m.name || slug, slug, short: (m.name || slug).split(":").pop().trim().split(" ")[0], inUsd: round(inUsd), est: [round(inUsd), round(outUsd)], desc: `Eigenes Modell · ${round(inUsd)} $ rein, ${round(outUsd)} $ raus je Mio.` };
}
/* Modelle, die Seiten als Bild abschreiben. pageCt = Schätzung je Seite, wird nach dem ersten Lauf ersetzt. */
export const READERS = {
  kimi: { name: "Kimi K3.1 Pro",            short: "Kimi",     slug: "moonshotai/kimi-k3.1-pro",          pageCt: 1.2, reasoning: { effort: "low" } },
  ds:   { name: "DeepSeek V4.1 Flash 1017", short: "DeepSeek", slug: "deepseek/deepseek-v4.1-flash-1017", pageCt: 0.1, reasoning: { enabled: false } },
  glm:  { name: "GLM 5.3 Flash",            short: "GLM",      slug: "z-ai/glm-5.3-flash",                pageCt: 0.1, reasoning: { enabled: false } },
};
/* Günstiges Modell für Nebenaufgaben (Verdichten, Skill-Entwurf) */
export const HELPER = "ds";
export const LIMIT = 16000, LIMIT_THINK = 32000, MAX_CONTEXT = 200000;
/* Websuche von OpenRouter: Parallel "basic" kann Deutsch (turbo nur Englisch und Japanisch), 0,5 ct je Suche. */
export const WEB_TOOL = { type: "openrouter:web_search", parameters: { engine: "parallel", mode: "basic", max_results: 5, max_uses: 2 } };
