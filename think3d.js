/* Denk-Anzeige „Herzschlag“: das Zeichen schlägt wie beim Start, dann kurz Ruhe.
   Eine gemeinsame Zeichenschleife für alle sichtbaren Anzeigen; läuft nur, solange eine da ist. */
const bez = (p, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]]; };
const poly = (P) => { const o = []; for (const s of P) for (let i = 0; i < 18; i++) o.push(bez(s, i / 18)); return o; };
const BLADES = [
  poly([[[0, -38], [9, -12], [9, 12], [0, 38]], [[0, 38], [-9, 12], [-9, -12], [0, -38]]]),
  poly([[[-27, 0], [-9, -5.5], [9, -5.5], [27, 0]], [[27, 0], [9, 5.5], [-9, 5.5], [-27, 0]]]),
];
const LINEN = "rgb(168,166,159)";   /* Steingrau #A8A69F wie das Zeichen */

function mark(ctx, c, k, rot, alpha) {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  ctx.globalAlpha = alpha; ctx.fillStyle = LINEN;
  for (const pts of BLADES) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => { const X = c + (x * cos - y * sin) * k, Y = c + (x * sin + y * cos) * k; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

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
function blade(ctx, c, k, pts, rot, sc) {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  ctx.beginPath();
  pts.forEach(([x, y], i) => { const X = c + (x * cos - y * sin) * k * sc, Y = c + (x * sin + y * cos) * k * sc; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
  ctx.closePath(); ctx.fill();
}
let running = false;
function frame(now) {
  const list = document.querySelectorAll("canvas.think3d");
  if (!list.length) { running = false; return; }
  const still = calm(), t = now % CYCLE;
  const ratio = Math.min(3, window.devicePixelRatio || 1), px = Math.round(SIZE * ratio);
  list.forEach((cv) => {
    if (cv.width !== px) cv.width = cv.height = px;
    const ctx = cv.getContext("2d"), c = px / 2, k = (px / 2) * .92 / 38 / 1.11;
    ctx.clearRect(0, 0, px, px); ctx.fillStyle = LINEN;
    blade(ctx, c, k, BLADES[0], -9 * Math.PI / 180, still ? 1 : pulse(t));
    blade(ctx, c, k, BLADES[1], 14 * Math.PI / 180, still ? 1 : pulse(t - 60));
  });
  if (still) { running = false; return; }
  requestAnimationFrame(frame);
}
function start() { if (!running) { running = true; requestAnimationFrame(frame); } }

export const spinner = () => { setTimeout(start, 0); return '<canvas class="think3d" aria-hidden="true"></canvas>'; };
