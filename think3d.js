/* Denk-Anzeige „Vier Felder“: die vier Felder von 思 (田) sind die Phasen einer Anfrage.
   Senden, Werkzeug, Nachdenken, Schreiben. Das laufende Feld atmet, erledigte bleiben grau, Übersprungenes bleibt leer.
   Eine gemeinsame Zeichenschleife für alle sichtbaren Anzeigen; läuft nur, solange eine da ist. */
import { SI } from "./glyph.js";
const LINEN = [228, 227, 221];      /* fast Weiß #E4E3DD wie das Zeichen */
const DONE = [110, 110, 104], DIM = [70, 70, 66];
const CELLS = [[-31.5, -40, 27.1, 14.1], [3.8, -40, 26.5, 14.1], [-31.5, -18.9, 27.1, 14.2], [3.8, -18.9, 26.5, 14.2]];   /* oben links, oben rechts, unten links, unten rechts */
export const PHASE = { send: 0, tool: 1, think: 2, write: 3 };
const SIZE = 24;
let shape = null, running = false;

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function frame(now) {
  const list = document.querySelectorAll("canvas.think3d");
  if (!list.length) { running = false; return; }
  const still = calm(), breath = still ? .5 : .5 + .5 * Math.sin(now / 260);
  const ratio = Math.min(3, window.devicePixelRatio || 1), px = Math.round(SIZE * ratio);
  shape ||= new Path2D(SI);
  list.forEach((cv) => {
    if (cv.width !== px) cv.width = cv.height = px;
    const ph = +cv.dataset.ph, seen = +cv.dataset.seen || 0, ctx = cv.getContext("2d"), k = px * .9 / 100;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, px, px);
    ctx.setTransform(k, 0, 0, k, px / 2, px / 2);
    ctx.fillStyle = `rgb(${LINEN})`; ctx.fill(shape, "evenodd");
    CELLS.forEach((c, i) => {
      const col = i === ph ? mix(DIM, LINEN, .35 + .65 * breath) : seen >> i & 1 ? DONE : null;
      if (col) { ctx.fillStyle = `rgb(${col})`; ctx.fillRect(c[0], c[1], c[2], c[3]); }
    });
  });
  if (still) { running = false; return; }
  requestAnimationFrame(frame);
}
function start() { if (!running) { running = true; requestAnimationFrame(frame); } }

/* Phase eines Feldes setzen; frühere Phasen bleiben als erledigt markiert */
export function setPhase(cv, ph) {
  if (!cv) return;
  cv.dataset.ph = ph; cv.dataset.seen = (+cv.dataset.seen || 0) | 1 << ph;
  start();
}
/* ph: Startphase (Standard Nachdenken, Senden gilt dann als erledigt) */
export const spinner = (ph = PHASE.think) => { setTimeout(start, 0); return `<canvas class="think3d" aria-hidden="true" data-ph="${ph}" data-seen="${ph === PHASE.send ? 1 : 1 | 1 << ph}"></canvas>`; };
