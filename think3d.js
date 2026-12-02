/* Denk-Anzeige „Atmen“: das Zeichen (zwei gekreuzte Spitzen) atmet und dreht sich bei jedem Atemzug um eine Vierteldrehung.
   Eine gemeinsame Zeichenschleife für alle sichtbaren Anzeigen; läuft nur, solange eine da ist. */
const TAU = Math.PI * 2, PERIOD = 2.2;
const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const bez = (p, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]]; };
const poly = (P) => { const o = []; for (const s of P) for (let i = 0; i < 18; i++) o.push(bez(s, i / 18)); return o; };
const BLADES = [
  poly([[[0, -38], [9, -12], [9, 12], [0, 38]], [[0, 38], [-9, 12], [-9, -12], [0, -38]]]),
  poly([[[-27, 0], [-9, -5.5], [9, -5.5], [27, 0]], [[27, 0], [9, 5.5], [-9, 5.5], [-27, 0]]]),
];
const LINEN = "rgb(232,227,216)";   /* Leinen #E8E3D8 wie das Zeichen */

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
let running = false;
function frame(now) {
  const list = document.querySelectorAll("canvas.think3d");
  if (!list.length) { running = false; return; }
  const still = calm(), ph = (now / 1000 % PERIOD) / PERIOD, breath = .5 - .5 * Math.cos(TAU * ph);
  const turn = (ph < .6 ? ease(ph / .6) : 1) * Math.PI / 2;
  const ratio = Math.min(3, window.devicePixelRatio || 1), px = Math.round(28 * ratio);
  list.forEach((cv) => {
    if (cv.width !== px) cv.width = cv.height = px;
    const ctx = cv.getContext("2d"), c = px / 2, k = (px / 2) * .92 / 38;
    ctx.clearRect(0, 0, px, px);
    if (still) mark(ctx, c, k, 0, 1); else mark(ctx, c, k * (.78 + .22 * breath), turn, .55 + .45 * breath);
  });
  if (still) { running = false; return; }
  requestAnimationFrame(frame);
}
function start() { if (!running) { running = true; requestAnimationFrame(frame); } }

export const spinner = () => { setTimeout(start, 0); return '<canvas class="think3d" aria-hidden="true"></canvas>'; };
