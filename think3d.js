/* Denk-Anzeige „Wandern“: die vier Fenster von 思 (田) glimmen der Reihe nach im Uhrzeigersinn.
   Kommt Text an, läuft das Licht schneller. Eine gemeinsame Zeichenschleife für alle sichtbaren Anzeigen; läuft nur, solange eine da ist. */
import { YUN } from "./glyph.js";
const L = [228, 227, 221], BG = [25, 25, 25];     /* Zeichen #E4E3DD, Seite #191919 */
const CELLS = [[-31.5, -40, 27.1, 14.1], [3.8, -40, 26.5, 14.1], [3.8, -18.9, 26.5, 14.2], [-31.5, -18.9, 27.1, 14.2]];   /* im Uhrzeigersinn */
const SIZE = 24, GLOW = .45;
let shape = null, running = false, last = 0;

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const tint = (t) => `rgb(${BG.map((v, i) => Math.round(v + (L[i] - v) * t))})`;

function frame(now) {
  const list = document.querySelectorAll("canvas.think3d");
  if (!list.length) { running = false; last = 0; return; }
  const still = calm(), dt = Math.min(.05, (now - last) / 1000 || .016);
  last = now;
  const ratio = Math.min(3, window.devicePixelRatio || 1), px = Math.round(SIZE * ratio);
  shape ||= new Path2D(YUN);
  list.forEach((cv) => {
    if (cv.width !== px) cv.width = cv.height = px;
    cv._e = Math.max(0, (cv._e || 0) - dt * 2.2);
    cv._p = (cv._p || 0) + dt * (1.4 + 3 * cv._e);                 /* Fenster pro Sekunde */
    const ctx = cv.getContext("2d"), k = px * .9 / 100;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, px, px);
    ctx.setTransform(k, 0, 0, k, px / 2, px / 2);
    ctx.fillStyle = `rgb(${L})`; ctx.fill(shape, "evenodd");
    CELLS.forEach((c, i) => {
      const d = (((cv._p % 4) - i) + 4) % 4, g = still ? .5 : d < 1 ? Math.sin(d * Math.PI) : 0;
      ctx.fillStyle = tint(GLOW * g); ctx.fillRect(c[0], c[1], c[2], c[3]);
    });
  });
  if (still) { running = false; last = 0; return; }
  requestAnimationFrame(frame);
}
function start() { if (!running) { running = true; requestAnimationFrame(frame); } }

/* Text ist angekommen: das Licht läuft kurz schneller */
export function feed(cv, chars) {
  if (!cv || !chars) return;
  cv._e = Math.min(1, (cv._e || 0) + chars / 40);
  start();
}
export const spinner = () => { setTimeout(start, 0); return '<canvas class="think3d" aria-hidden="true"></canvas>'; };
