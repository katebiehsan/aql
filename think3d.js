/* Denk-Anzeige „Tinte“: das Zeichen 思 füllt sich wie ein Gefäß. Der Pegel steigt mit dem, was wirklich ankommt
   (Zeichen aus dem Stream), die Oberfläche wellt sich stärker, wenn gerade Text eintrifft.
   Eine gemeinsame Zeichenschleife für alle sichtbaren Anzeigen; läuft nur, solange eine da ist. */
import { SI } from "./glyph.js";
const LINEN = "rgb(228,227,221)";   /* fast Weiß #E4E3DD wie das Zeichen */
const SIZE = 24, FLOOR = .07;       /* Pegel ohne Daten: ein dünner Rest am Boden */
let shape = null, running = false, last = 0;

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/* Pegel aus der Menge an angekommenem Text: steigt schnell, nähert sich oben nur an, voll wird er erst mit dem Ende */
const target = (n) => FLOOR + (1 - FLOOR) * .93 * (1 - Math.exp(-n / 700));

function frame(now) {
  const list = document.querySelectorAll("canvas.think3d");
  if (!list.length) { running = false; last = 0; return; }
  const still = calm(), dt = Math.min(.05, (now - last) / 1000 || .016), t = now / 1000;
  last = now;
  const ratio = Math.min(3, window.devicePixelRatio || 1), px = Math.round(SIZE * ratio);
  shape ||= new Path2D(SI);
  list.forEach((cv) => {
    if (cv.width !== px) cv.width = cv.height = px;
    const tg = target(+cv.dataset.n || 0);
    cv._l = still ? tg : (cv._l ?? FLOOR) + (tg - (cv._l ?? FLOOR)) * Math.min(1, dt * 5);
    cv._e = Math.max(0, (cv._e || 0) - dt * 2.2);
    const ctx = cv.getContext("2d"), k = px * .9 / 100, amp = still ? 0 : 1.6 + 3.5 * cv._e;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, px, px);
    ctx.setTransform(k, 0, 0, k, px / 2, px / 2);
    ctx.globalAlpha = .17; ctx.fillStyle = LINEN; ctx.fill(shape, "evenodd"); ctx.globalAlpha = 1;
    ctx.save(); ctx.clip(shape, "evenodd");
    const y0 = 52 - cv._l * 108;
    ctx.beginPath(); ctx.moveTo(-60, 60);
    for (let x = -60; x <= 60; x += 4) ctx.lineTo(x, y0 + Math.sin(x * .09 + t * 4.2) * amp + Math.sin(x * .17 - t * 2.6) * amp * .5);
    ctx.lineTo(60, 60); ctx.closePath(); ctx.fill();
    ctx.restore();
  });
  if (still) { running = false; last = 0; return; }
  requestAnimationFrame(frame);
}
function start() { if (!running) { running = true; requestAnimationFrame(frame); } }

/* Text ist angekommen: Pegel steigt, Oberfläche bewegt sich kurz stärker */
export function feed(cv, chars) {
  if (!cv || !chars) return;
  cv.dataset.n = (+cv.dataset.n || 0) + chars; cv._e = Math.min(1, (cv._e || 0) + chars / 30);
  start();
}
/* n: Startmenge (ohne Angabe schon etwas gefüllt, für „denkt nach …“ ohne Stream) */
export const spinner = (n = 200) => { setTimeout(start, 0); return `<canvas class="think3d" aria-hidden="true" data-n="${n}"></canvas>`; };
