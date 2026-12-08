/* Bereiche: Chat, Projekte, Skills, Artefakte. Außer dem Chat sind das Listen mit Titel.
   Unten rechts sitzt eine Kugel; ein Tipp öffnet das Menü mit den Bereichen. */
import { $ } from "./ui.js";

/* views: { name: { title, nodes() → Elemente, add() | undefined } } */
const PUSH = { duration: 350, easing: "cubic-bezier(0.32,0.72,0,1)" };
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function createTabs(views) {
  let tab = "chat", run = 0, slide = null;
  const view = $("view"), add = $("vAdd");
  async function refresh() {
    const v = views[tab], turn = ++run;
    if (!v) return;
    const nodes = await v.nodes();
    if (turn === run) $("vBody").replaceChildren(...nodes.filter(Boolean));
  }
  /* from: Pixel, ab denen das Wegschieben weiterläuft (nach dem Wischen) */
  function show(name, { from = 0 } = {}) {
    const changed = name !== tab, v = views[name], wasOpen = !view.hidden;
    slide?.cancel(); slide = null;
    document.body.classList.remove("tmenu-open"); $("orb").setAttribute("aria-expanded", "false");
    tab = v ? name : "chat";
    document.body.dataset.tab = tab;
    for (const b of $("tabs").querySelectorAll("[data-tab]")) {
      if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    }
    add.hidden = !v?.add;
    if (!v) {
      if (!wasOpen || calm()) { view.hidden = true; view.style.transform = ""; document.body.classList.remove("pushing"); return; }
      document.body.classList.add("pushing");
      const a = slide = view.animate([{ transform: `translateX(${from}px)` }, { transform: "translateX(100%)" }], { ...PUSH, duration: from ? 250 : 350, fill: "forwards" });
      view.style.transform = "";
      a.finished.then(() => { if (slide !== a) return; slide = null; view.hidden = true; a.cancel(); document.body.classList.remove("pushing"); }, () => {});
      return;
    }
    $("vTitle").textContent = v.title || "";
    view.hidden = false; view.style.transform = "";
    if (changed) { $("vBody").replaceChildren(); view.scrollTop = 0; }
    refresh();
    if (wasOpen || calm()) { document.body.classList.remove("pushing"); return; }
    document.body.classList.add("pushing");
    const a = slide = view.animate([{ transform: "translateX(100%)" }, { transform: "none" }], PUSH);
    a.finished.then(() => { if (slide === a) { slide = null; document.body.classList.remove("pushing"); } }, () => {});
  }
  const menu = (on) => { document.body.classList.toggle("tmenu-open", on); $("orb").setAttribute("aria-expanded", String(on)); };
  $("orb").addEventListener("click", () => menu(!document.body.classList.contains("tmenu-open")));
  $("tscrim").addEventListener("click", () => menu(false));
  addEventListener("keydown", (e) => { if (e.key === "Escape") menu(false); });
  for (const b of $("tabs").querySelectorAll("[data-tab]")) {
    b.addEventListener("click", () => {
      menu(false);
      if (b.dataset.tab === tab) (view.hidden ? $("chat") : view).scrollTo({ top: view.hidden ? $("chat").scrollHeight : 0, behavior: "smooth" });
      else show(b.dataset.tab);
    });
  }
  add.addEventListener("click", () => views[tab]?.add?.());

  /* Beim Tippen weicht die Kugel. Zurück kommt sie im selben Moment, in dem das Feld zuklappt,
     damit alles in einem Schritt mit der Tastatur geht. „Senden“ nimmt den Fokus nicht weg (app.js). */
  $("input").addEventListener("focus", () => document.body.classList.add("typing"));
  $("input").addEventListener("blur", () => document.body.classList.remove("typing"));

  return { show, refresh, current: () => tab };
}
