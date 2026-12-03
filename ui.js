/* Kleine Bausteine für Oberflächen, die zur Laufzeit entstehen. Aufbau wie die Einstellungen. */
export const $ = (id) => document.getElementById(id);
export function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
export const icon = (name, cls = "") => `<svg class="ic${cls ? ` ${cls}` : ""}" aria-hidden="true"><use href="#sf-${name}"/></svg>`;

/* el("div.klasse", {attribute}, kinder…) */
export function el(spec, props = {}, ...kids) {
  const [tag, ...cls] = spec.split(".");
  const n = document.createElement(tag || "div");
  if (cls.length) n.className = cls.join(" ");
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k === "html") n.innerHTML = v;
    else if (k === "text") n.textContent = v;
    else if (k === "value") n.value = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...kids.flat().filter(Boolean));
  return n;
}

/* Zeile wie in den Einstellungen: Symbol, Titel, Unterzeile, rechts ein Haken oder Pfeil */
export function row({ lead, title, sub, onClick, cls = "", pressed, check, chevron, disabled }) {
  const b = el(`button.opt${cls ? `.${cls}` : ""}`, { type: "button", onclick: onClick, disabled });
  b.innerHTML = `${lead ? icon(lead, "lead") : ""}<span><strong></strong>${sub ? "<small></small>" : ""}</span>${check ? icon("checkmark") : ""}${chevron ? icon("chevron-right", "go") : ""}`;
  b.querySelector("strong").textContent = title;
  if (sub) b.querySelector("small").textContent = sub;
  if (pressed !== undefined) b.setAttribute("aria-pressed", String(!!pressed));
  return b;
}
export const group = (...rows) => el("div.seg", {}, ...rows);
export const heading = (text, first) => el(first ? "h2" : "h2.h2k", { text });
export const foot = (text) => el("p.foot", { text });
export function field({ value = "", placeholder = "", label, max, rows, onInput }) {
  const input = el(rows ? "textarea" : "input", { placeholder, "aria-label": label || placeholder, maxlength: max, rows: rows || undefined, type: rows ? undefined : "text", value });
  if (onInput) input.addEventListener("input", () => onInput(input.value));
  const box = el(`label.opt.field${rows ? ".area" : ""}`, {}, input);
  box.input = input;
  return box;
}

/* Seiten-Sheet: eine Ebene, deren Inhalt zur Laufzeit gesetzt wird */
let onShut = null, onBack = null;
export const pageOpen = () => document.body.classList.contains("psheet-open");
export function openPage(title, nodes, { close, back } = {}) {
  const prev = onShut; onShut = null; prev?.();
  onShut = close || null;
  onBack = back || null;
  $("pX").setAttribute("aria-label", back ? "Zurück" : "Schließen");
  $("pX").querySelector("use").setAttribute("href", back ? "#sf-chevron-left" : "#sf-xmark");
  $("pTitle").textContent = title;
  $("pBody").replaceChildren(...nodes.filter(Boolean));
  if (!pageOpen()) $("psheet").scrollTop = 0;
  document.body.classList.add("psheet-open");
}
export function closePage() {
  if (!pageOpen()) return;
  document.activeElement?.blur?.();
  document.body.classList.remove("psheet-open");
  const fn = onShut; onShut = null; fn?.();
}

/* Kopfknopf: eine Ebene zurück, ohne Ziel schließen. Wischen und Abdunklung schließen ganz. */
export function backPage() { const b = onBack; closePage(); b?.(); }

/* Löschen in zwei Tipps, damit nichts versehentlich verschwindet */
export function confirmRow({ lead = "trash", title, again, onConfirm }) {
  let armed = false, t = 0;
  const b = row({ lead, title, cls: "danger", onClick: () => {
    if (!armed) { armed = true; b.querySelector("strong").textContent = again; t = setTimeout(() => { armed = false; b.querySelector("strong").textContent = title; }, 3500); return; }
    clearTimeout(t); onConfirm();
  } });
  return b;
}
