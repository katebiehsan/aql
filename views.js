/* Bereiche: Chat, Projekte, Skills, Artefakte. Außer dem Chat sind das Listen mit Titel.
   Unten rechts sitzt eine Kugel; ein Tipp öffnet das Menü mit den Bereichen. */
import { $ } from "./ui.js";

/* views: { name: { title, nodes() → Elemente, add() | undefined } } */
export function createTabs(views) {
  let tab = "chat", run = 0;
  const view = $("view"), add = $("vAdd");
  async function refresh() {
    const v = views[tab], turn = ++run;
    if (!v) return;
    const nodes = await v.nodes();
    if (turn === run) $("vBody").replaceChildren(...nodes.filter(Boolean));
  }
  function show(name) {
    const changed = name !== tab, v = views[name];
    document.body.classList.remove("tmenu-open"); $("orb").setAttribute("aria-expanded", "false");
    tab = v ? name : "chat";
    document.body.dataset.tab = tab;
    for (const b of $("tabs").querySelectorAll("[data-tab]")) {
      if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    }
    view.hidden = !v;
    $("vTitle").textContent = v?.title || "";
    add.hidden = !v?.add;
    if (!v) return;
    if (changed) { $("vBody").replaceChildren(); view.scrollTop = 0; }
    refresh();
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
