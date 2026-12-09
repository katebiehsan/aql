/* Bereiche wie in Claude: unten eine Leiste mit Chat, Projekte, Skills, Artefakte.
   Wechsel ohne Schieben, nur kurzes Einblenden; die Pille gleitet zum aktiven Bereich. */
import { $ } from "./ui.js";

/* views: { name: { title, nodes() → Elemente, add() | undefined, addLabel } } */
const ORDER = ["chat", "projects", "skills", "artifacts"];
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function createTabs(views) {
  let tab = "chat", run = 0, fade = null;
  const view = $("view"), add = $("vAdd"), bar = $("tabs");
  async function refresh() {
    const v = views[tab], turn = ++run;
    if (!v) return;
    const nodes = await v.nodes();
    if (turn === run) $("vBody").replaceChildren(...nodes.filter(Boolean));
  }
  function show(name) {
    const v = views[name], next = v ? name : "chat", changed = next !== tab;
    tab = next;
    document.body.dataset.tab = tab;
    bar.style.setProperty("--ti", ORDER.indexOf(tab));
    for (const b of bar.querySelectorAll("[data-tab]")) {
      if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    }
    add.hidden = !v?.add;
    $("vAddTxt").textContent = v?.addLabel || "Neu";
    document.body.classList.remove("vscrolled");
    if (v) {
      $("vTitle").textContent = $("vMini").textContent = v.title || "";
      view.hidden = false;
      if (changed) { $("vBody").replaceChildren(); view.scrollTop = 0; }
      refresh();
    } else view.hidden = true;
    if (changed && !calm()) {
      fade?.cancel();
      fade = (v ? view : $("chat")).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
    }
  }
  for (const b of bar.querySelectorAll("[data-tab]")) {
    b.addEventListener("click", () => {
      if (b.dataset.tab === tab) (view.hidden ? $("chat") : view).scrollTo({ top: view.hidden ? $("chat").scrollHeight : 0, behavior: "smooth" });
      else show(b.dataset.tab);
    });
  }
  /* Großer Titel scrollt weg, dann erscheint er klein oben in der Mitte */
  view.addEventListener("scroll", () => document.body.classList.toggle("vscrolled", view.scrollTop > 36), { passive: true });
  add.addEventListener("click", () => views[tab]?.add?.());

  /* Beim Tippen weicht die Leiste der Tastatur */
  $("input").addEventListener("focus", () => document.body.classList.add("typing"));
  /* Tippt man einen Knopf der Eingabe an, springt die Zeile erst nach dem Loslassen nach oben, damit der Tipp sitzt */
  let pressing = false;
  $("form").addEventListener("pointerdown", () => { pressing = true; }, true);
  addEventListener("pointerup", () => setTimeout(() => {
    pressing = false;
    if (document.activeElement !== $("input")) document.body.classList.remove("typing");
  }), true);
  $("input").addEventListener("blur", () => { if (!pressing) document.body.classList.remove("typing"); });

  return { show, refresh, current: () => tab };
}
