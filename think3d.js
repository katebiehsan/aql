/* Denk-Anzeige: der Stern aus vier plastischen Pinselspitzen, dreht als Gruppe im Raum und steht vorn kurz als Stern.
   Eine gemeinsame Zeichenschleife für alle sichtbaren Anzeigen; läuft nur, solange eine da ist. */
const TAU = Math.PI * 2, PERIOD = 2200;
const rx = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; };
const ry = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; };
const rz = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; };
const LIGHT = (() => { const v = [-.5, -.6, .65], n = Math.hypot(...v); return v.map((x) => x / n); })();
const SHADOW = [64, 58, 49], LINEN = [232, 227, 216];   /* hellste Fläche = Leinen #E8E3D8 wie das Zeichen */

/* Pinselspitze: dicker Ansatz in der Mitte, läuft entlang +y zur Spitze aus */
function tip(len, radius, orient) {
  const grid = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, r = radius * (1 - Math.pow(t, 1.6)), row = [];
    for (let j = 0; j <= 10; j++) { const a = TAU * j / 10; row.push(orient([r * Math.cos(a), t * len, r * Math.sin(a)])); }
    grid.push(row);
  }
  return grid;
}
const BODIES = [
  tip(1, .2, (p) => p), tip(1, .2, (p) => rz(p, Math.PI)),
  tip(.72, .15, (p) => rz(p, -Math.PI / 2)), tip(.72, .15, (p) => rz(p, Math.PI / 2)),
];

function paint(canvas, a, tilt) {
  const ctx = canvas.getContext("2d"), w = canvas.width, c = w / 2, s = w * .4;
  ctx.clearRect(0, 0, w, w);
  const rot = (p) => rx(ry(p, a), tilt), centre = rot([0, 0, 0]), quads = [];
  for (const g of BODIES) {
    const m = g.map((row) => row.map(rot));
    for (let i = 0; i < 8; i++) for (let j = 0; j < 10; j++) {
      const p0 = m[i][j], p1 = m[i + 1][j], p2 = m[i + 1][j + 1], p3 = m[i][j + 1];
      const mid = [0, 1, 2].map((k) => (p0[k] + p1[k] + p2[k] + p3[k]) / 4);
      const e1 = [0, 1, 2].map((k) => p1[k] - p0[k]), e2 = [0, 1, 2].map((k) => p3[k] - p0[k]);
      let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const len = Math.hypot(...n) || 1; n = n.map((v) => v / len);
      if (n[0] * (mid[0] - centre[0]) + n[1] * (mid[1] - centre[1]) + n[2] * (mid[2] - centre[2]) < 0) n = n.map((v) => -v);
      const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const k = Math.min(1, .3 + .62 * lit + .12 * Math.max(0, n[2]) + .08 * mid[2]);   /* nach hinten etwas dunkler */
      quads.push({ z: mid[2], pts: [p0, p1, p2, p3], k });
    }
  }
  quads.sort((p, q) => p.z - q.z);
  for (const q of quads) {
    const f = `rgb(${SHADOW.map((v, i) => Math.round(v + (LINEN[i] - v) * q.k)).join(",")})`;
    ctx.beginPath();
    q.pts.forEach((p, i) => { const d = 1 / (1 - p[2] * .28), x = c + p[0] * s * d, y = c + p[1] * s * d; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.closePath(); ctx.fillStyle = f; ctx.strokeStyle = f; ctx.lineWidth = .6; ctx.fill(); ctx.stroke();
  }
}

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let running = false;
function frame(now) {
  const list = document.querySelectorAll("canvas.think3d");
  if (!list.length) { running = false; return; }
  const u = (now % PERIOD) / PERIOD, still = calm(), a = still ? 0 : TAU * u, tilt = still ? .2 : .4 * Math.sin(a) + .2;
  const ratio = Math.min(3, window.devicePixelRatio || 1), px = Math.round(28 * ratio);
  list.forEach((cv) => { if (cv.width !== px) cv.width = cv.height = px; paint(cv, a, tilt); });
  if (still) { running = false; return; }
  requestAnimationFrame(frame);
}
function start() { if (!running) { running = true; requestAnimationFrame(frame); } }

export const spinner = () => { setTimeout(start, 0); return '<canvas class="think3d" aria-hidden="true"></canvas>'; };
