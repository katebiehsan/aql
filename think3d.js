/* Denk-Anzeige „Herzschlag“: das Zeichen 思 schlägt kurz, dann Ruhe.
   Eine gemeinsame Zeichenschleife für alle sichtbaren Anzeigen; läuft nur, solange eine da ist. */
import { SI } from "./glyph.js";
const LINEN = "rgb(168,166,159)";   /* Steingrau #A8A69F wie das Zeichen */
let shape = null;

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/* Herzschlag wie beim Start: Skalierung 1 → 1,11 → ,98 → 1,06 → 1 in 620 ms, zweite Spitze 60 ms später, danach Ruhe */
const SC = [1, 1.11, .98, 1.06, 1], AT = [0, .2, .41, .61, 1], BEAT = 620, CYCLE = 1700, SIZE = 24;
const bezEase = (x) => { /* cubic-bezier(.4,0,.3,1) */
  let lo = 0, hi = 1, t = x;
  for (let n = 0; n < 20; n++) { t = (lo + hi) / 2; const u = 1 - t, cx = 3 * u * u * t * .4 + 3 * u * t * t * .3 + t * t * t; cx < x ? lo = t : hi = t; }
  const u = 1 - t; return 3 * u * t * t + t * t * t; };
const pulse = (ms) => { if (ms <= 0 || ms >= BEAT) return 1; const p = ms / BEAT;
  for (let i = 0; i < 4; i++) if (p <= AT[i + 1]) return SC[i] + (SC[i + 1] - SC[i]) * bezEase((p - AT[i]) / (AT[i + 1] - AT[i]));
  return 1; };
let running = false;
function frame(now) {
  const list = document.querySelectorAll("canvas.think3d");
  if (!list.length) { running = false; return; }
  const still = calm(), t = now % CYCLE;
  const ratio = Math.min(3, window.devicePixelRatio || 1), px = Math.round(SIZE * ratio);
  list.forEach((cv) => {
    if (cv.width !== px) cv.width = cv.height = px;
    const ctx = cv.getContext("2d"), k = px * .9 / 100 / 1.11 * (still ? 1 : pulse(t));
    shape ||= new Path2D(SI);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, px, px);
    ctx.setTransform(k, 0, 0, k, px / 2, px / 2); ctx.fillStyle = LINEN; ctx.fill(shape);
  });
  if (still) { running = false; return; }
  requestAnimationFrame(frame);
}
function start() { if (!running) { running = true; requestAnimationFrame(frame); } }

export const spinner = () => { setTimeout(start, 0); return '<canvas class="think3d" aria-hidden="true"></canvas>'; };
