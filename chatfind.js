/* Im Chat suchen: Leiste oben wie in der Claude-App, Treffer markiert, Pfeile springen. */
const HL = "CSS" in window && CSS.highlights && typeof Highlight === "function";

export function createChatFind({ bar, chat }) {
  const input = bar.querySelector("input"), count = bar.querySelector(".cnt"), up = bar.querySelector(".up"), down = bar.querySelector(".down"), done = bar.querySelector(".done");
  let hits = [], at = -1;

  function clear() { hits = []; at = -1; count.textContent = ""; if (HL) { CSS.highlights.delete("find"); CSS.highlights.delete("find-cur"); } }
  function scan(q) {
    clear();
    if (!q) return;
    const needle = q.toLocaleLowerCase("de");
    const walker = document.createTreeWalker(chat, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement?.closest(".msg") && !n.parentElement.closest("script,style,button") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    for (let n; (n = walker.nextNode());) {
      const hay = n.nodeValue.toLocaleLowerCase("de");
      for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + needle.length); hits.push(r);
      }
    }
    if (HL && hits.length) CSS.highlights.set("find", new Highlight(...hits));
    count.textContent = hits.length ? "" : "Kein Treffer";
    if (hits.length) go(hits.length - 1);   /* neueste Stelle zuerst, wie man es im Chat erwartet */
  }
  function go(i) {
    if (!hits.length) return;
    at = (i + hits.length) % hits.length;
    const r = hits[at];
    if (HL) CSS.highlights.set("find-cur", new Highlight(r));
    r.startContainer.parentElement?.scrollIntoView({ block: "center" });
    count.textContent = `${at + 1} von ${hits.length}`;
  }
  const open = () => { bar.hidden = false; document.body.classList.add("finding"); input.value = ""; clear(); input.focus(); };
  const close = () => { bar.hidden = true; document.body.classList.remove("finding"); input.blur(); clear(); };

  input.addEventListener("input", () => scan(input.value.trim()));
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(at + (e.shiftKey ? 1 : -1)); } if (e.key === "Escape") close(); });
  up.addEventListener("click", () => go(at - 1));
  down.addEventListener("click", () => go(at + 1));
  done.addEventListener("click", close);
  return { open, close, isOpen: () => !bar.hidden };
}
