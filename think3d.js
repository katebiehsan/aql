/* Denk-Anzeige „Echo“: der Stern schwingt wie ein Pendel um die Senkrechte, zwei blasse Nachbilder schwingen hinterher.
   Eine gemeinsame Zeichenschleife für alle sichtbaren Anzeigen; läuft nur, solange eine da ist. */
const TAU = Math.PI * 2, PERIOD = 2.2, SC = .028;
const rx = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; };
const ry = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; };
const bez = (p, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]]; };
const poly = (P) => { const o = []; for (const s of P) for (let i = 0; i < 18; i++) { const [x, y] = bez(s, i / 18); o.push([x, y, 0]); } return o; };
const BLADES = [
  poly([[[0, -38], [9, -12], [9, 12], [0, 38]], [[0, 38], [-9, 12], [-9, -12], [0, -38]]]),
  poly([[[-27, 0], [-9, -5.5], [9, -5.5], [27, 0]], [[27, 0], [9, 5.5], [-9, 5.5], [-27, 0]]]),
];
const SHADOW = [64, 58, 49], LINEN = [232, 227, 216];   /* frontal = Leinen #E8E3D8 wie das Zeichen, schräg wärmer dunkel */

function star(ctx, a, c, s, alpha) {
  const T3 = (p) => rx(ry([p[0] * SC, p[1] * SC, p[2] * SC], a), .35);
  const nz = rx(ry([0, 0, 1], a), .35)[2], face = .62 + .38 * Math.pow(Math.abs(nz), .6);
  const k = (face - .62) / .38 * .85 + .15, fill = SHADOW.map((v, i) => Math.round(v + (LINEN[i] - v) * k));
  ctx.globalAlpha = alpha; ctx.fillStyle = `rgb(${fill})`;
  BLADES.map((P) => P.map(T3)).sort((p, q) => p[0][2] - q[0][2]).forEach((pts) => {
    ctx.beginPath();
    pts.forEach((p, i) => { const d = 150 / (150 - p[2] * 1.2), x = c + p[0] * s * d, y = c + p[1] * s * d; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.closePath(); ctx.fill();
  });
  ctx.globalAlpha = 1;
}

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let running = false;
function frame(now) {
  const list = document.querySelectorAll("canvas.think3d");
  if (!list.length) { running = false; return; }
  const t = now / 1000, still = calm(), swing = (tt) => still ? 0 : .88 * Math.sin(TAU * tt / PERIOD);
  const ratio = Math.min(3, window.devicePixelRatio || 1), px = Math.round(28 * ratio);
  list.forEach((cv) => {
    if (cv.width !== px) cv.width = cv.height = px;
    const ctx = cv.getContext("2d"), c = px / 2, s = px * .46 * .92;
    ctx.clearRect(0, 0, px, px);
    if (!still) { star(ctx, swing(t - .2), c, s, .12); star(ctx, swing(t - .1), c, s, .24); }
    star(ctx, swing(t), c, s, 1);
  });
  if (still) { running = false; return; }
  requestAnimationFrame(frame);
}
function start() { if (!running) { running = true; requestAnimationFrame(frame); } }

export const spinner = () => { setTimeout(start, 0); return '<canvas class="think3d" aria-hidden="true"></canvas>'; };
