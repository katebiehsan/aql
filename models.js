/* Alle Modelle an einer Stelle. Preise: OpenRouter, Stand Dez. 2026, je nach Anbieter verschieden.
   est = Dollar je Mio. Tokens rein und raus beim Hersteller selbst, nur für die Schätzung der Modell-Weiche. */
export const MODELS = {
  ds:   { name: "DeepSeek V4.1 Flash 1017", slug: "deepseek/deepseek-v4.1-flash-1017", short: "DeepSeek", inUsd: 0.05, est: [0.15, 0.6] },
  max:  { name: "Qwen4 Max",                slug: "qwen/qwen4-max",                    short: "Qwen",     inUsd: 1.43, est: [1.43, 4.3] },
  kimi: { name: "Kimi K3.1 Pro",            slug: "moonshotai/kimi-k3.1-pro",          short: "Kimi",     inUsd: 2, est: [2, 10], always: true },
};
/* Kimi denkt immer: ausdrücklich "low" (Standard wäre "max"), Temperatur weglassen. */
export function params(key, think) {
  const m = MODELS[key];
  return {
    model: m.slug,
    ...(m.always ? {} : { temperature: 0.4 }),
    reasoning: think ? { effort: "high" } : m.always ? { effort: "low" } : { enabled: false },
  };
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
