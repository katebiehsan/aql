"""Abläufe von Aql im Headless-Browser prüfen (ohne echte KI, ohne Kosten).
Start: python3 tests/run.py  (startet selbst einen Server auf Port 8125)
Die Antworten des Modells werden im Browser vorgespielt (fetch auf chat/completions)."""
import asyncio, json, subprocess, sys, os, time
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "http://localhost:8125/index.html"

FAKE = r"""
(() => {
  const real = window.fetch;
  window.__calls = [];
  window.__plan = [];           // je Aufruf: {status, chunks:[delta...], finish, gap}
  window.fetch = async (url, opt) => {
    if (!String(url).includes("chat/completions")) {
      if (String(url).includes("openrouter")) return new Response('{"data":{}}', { headers: { "content-type": "application/json" } });
      return real(url, opt);
    }
    const body = JSON.parse(opt.body); window.__calls.push(body);
    const step = window.__plan.shift() || { chunks: [{ content: "Leer." }] };
    if (step.status && step.status !== 200) return new Response(JSON.stringify({ error: { message: "Testfehler" } }), { status: step.status });
    const enc = new TextEncoder(), gap = step.gap ?? 5;
    const stream = new ReadableStream({ async start(c) {
      for (const d of step.chunks) { await new Promise((r) => setTimeout(r, gap)); c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: d }] })}\n\n`)); }
      c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: step.finish || "stop" }], usage: { cost: 0.0001, completion_tokens: 10 } })}\n\ndata: [DONE]\n\n`));
      c.close();
    } });
    return new Response(stream, { headers: { "content-type": "text/event-stream" } });
  };
})();
"""

def words(t, n=3):
    w = t.split(" "); return [{"content": " ".join(w[i:i + n]) + (" " if i + n < len(w) else "")} for i in range(0, len(w), n)]

LONG = ("Erster Absatz mit etwas Text über Klassen.\n\nZweiter Absatz.\n\n```java\nclass A {\n\n  int x;\n}\n```\n\n"
        "- Punkt eins\n- Punkt zwei\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n## Überschrift\n\nLetzter Absatz am Ende.")

class T:
    def __init__(s): s.fail = 0
    def ok(s, cond, msg):
        print(("  ok   " if cond else "  FEHL ") + msg); s.fail += 0 if cond else 1

async def send(pg, text):
    await pg.fill("#input", text); await pg.press("#input", "Enter")

async def idle(pg, ms=8000):
    await pg.wait_for_function("!document.querySelector('.steps.live') && !document.body.classList.contains('busy')", timeout=ms)
    await pg.wait_for_timeout(300)

async def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8125"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8); t = T()
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()
            ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
            await ctx.add_init_script(FAKE + "localStorage.setItem('aql.key','sk-or-test');localStorage.setItem('aql.think','0');")
            pg = await ctx.new_page(); errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
            pg.on("console", lambda m: m.type == "error" and errs.append(m.text[:200]))
            await pg.goto(URL); await pg.wait_for_timeout(3300)

            print("Lange Antwort, schrittweise gezeichnet")
            await pg.evaluate("p => window.__plan.push(p)", {"chunks": words(LONG, 2), "gap": 25})
            await send(pg, "Erklär Klassen")
            seen = False
            for _ in range(40):
                await pg.wait_for_timeout(100)
                if await pg.evaluate("!!document.querySelector('.msg.bot .sx-h:not(:empty)')"): seen = True; break
            t.ok(seen, "fertige Absätze stehen fest, nur der Rest wird neu gezeichnet")
            await idle(pg)
            final = await pg.evaluate("document.querySelectorAll('.msg.bot')[0].innerHTML")
            t.ok(".sx" not in final, "am Ende steht die normale Darstellung")
            t.ok(all(x in final for x in ["<pre>", "<table>", "<ul>", "Letzter Absatz"]), "Code, Tabelle, Liste und Schluss sind da")

            print("Neuversuch nach Serverfehler")
            await pg.evaluate("p => window.__plan.push(...p)", [{"status": 503}, {"chunks": words("Klappt beim zweiten Mal.")}])
            await send(pg, "Noch was"); await idle(pg)
            last = await pg.evaluate("[...document.querySelectorAll('.msg')].pop().innerText")
            t.ok("zweiten Mal" in last, "Antwort kommt nach einem leisen zweiten Versuch")
            t.ok(not await pg.evaluate("!!document.querySelector('.msg.error')"), "keine Fehlermeldung")

            print("Werkzeug mit Etappen-Anzeige")
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"tool_calls": [{"index": 0, "id": "c1", "function": {"name": "skill_laden", "arguments": json.dumps({"name": "Nachbereitung"})}}]}], "finish": "tool_calls", "gap": 400},
                {"chunks": words("Skill ist geladen, los geht es."), "gap": 60}])
            await send(pg, "Bereite mir die Vorlesung nach")
            await pg.wait_for_timeout(300)
            t.ok(await pg.evaluate("!!document.querySelector('.steps.live')"), "Live-Zeile erscheint")
            await idle(pg)
            sm = await pg.evaluate("[...document.querySelectorAll('.msg.bot .steps summary')].map(x=>x.innerText)")
            t.ok(any("Schritte" in x for x in sm), f"Zusammenfassung über der Antwort: {sm}")

            print("Automatisch merken mit Rückgängig")
            await pg.evaluate("p => window.__plan.push(...p)", [
                {"chunks": [{"content": "Alles klar, viel Erfolg in PG."}, {"tool_calls": [{"index": 0, "id": "m1", "function": {"name": "merken", "arguments": json.dumps({"ziel": "profil", "text": "Studiert Wirtschaftsinformatik in Bremen"})}}]}], "finish": "tool_calls"}])
            await send(pg, "Ich studiere WInf in Bremen"); await idle(pg)
            card = await pg.evaluate("document.querySelector('.memo.auto')?.innerText || ''")
            t.ok("Gemerkt" in card, f"Karte zeigt Gemerkt: {card[:60]!r}")
            calls = await pg.evaluate("window.__calls.length")
            mem = await pg.evaluate("new Promise(r=>{const q=indexedDB.open('aql-data');q.onsuccess=()=>{const g=q.result.transaction('kv').objectStore('kv').get('memory');g.onsuccess=()=>r(g.result)}})")
            t.ok("Wirtschaftsinformatik" in (mem or {}).get("profil", ""), "steht im Profil")
            await pg.click(".memo.auto .act-btn"); await pg.wait_for_timeout(400)
            mem = await pg.evaluate("new Promise(r=>{const q=indexedDB.open('aql-data');q.onsuccess=()=>{const g=q.result.transaction('kv').objectStore('kv').get('memory');g.onsuccess=()=>r(g.result)}})")
            t.ok("Wirtschaftsinformatik" not in (mem or {}).get("profil", ""), "Rückgängig entfernt die Zeile")
            sysmsg = await pg.evaluate("window.__calls[window.__calls.length-1].messages[0].content")
            t.ok("speichere es von dir aus" in sysmsg and "Schon abgelehnt" not in sysmsg, "Prompt: selbst merken, keine Ablehnungsliste")

            print("Neu laden")
            await pg.reload(); await pg.wait_for_timeout(3000)
            await pg.click("#menuBtn"); await pg.wait_for_timeout(500); await pg.click(".d-row"); await pg.wait_for_timeout(800)
            n = await pg.evaluate("document.querySelectorAll('.msg.bot').length")
            t.ok(n == 4, f"alle vier Antworten sind wieder da ({n})")

            t.ok(not errs, f"keine Konsolenfehler {errs}")
            await b.close()
    finally:
        srv.terminate()
    print("Ergebnis:", "alles in Ordnung" if not t.fail else f"{t.fail} Fehler")
    sys.exit(1 if t.fail else 0)

if __name__ == "__main__": asyncio.run(main())
