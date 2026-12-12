# Yún-Worker (Prototyp)

Läuft im kostenlosen Cloudflare-Plan. Drei Aufgaben:

| Route | Zweck |
| --- | --- |
| `POST /chat` | Durchreichen an OpenRouter (Streaming). Der Schlüssel liegt hier als Secret. |
| `GET /sync?since=ts`, `PUT /sync/:id`, `DELETE /sync/:id` | Chats zwischen Geräten abgleichen (SQLite im Durable Object). |
| `POST /job/:id`, `GET /job/:id?from=n`, `DELETE /job/:id` | Antwort im Hintergrund holen. Läuft weiter, wenn die App zu ist. Abholen ab Zeichen `n`. |

Jede Anfrage braucht `Authorization: Bearer <YUN_TOKEN>`. CORS erlaubt nur die Herkunft aus `ALLOWED_ORIGINS` (`wrangler.jsonc`).

## Einrichten (geht komplett im Browser)

1. Cloudflare-Dashboard → Workers & Pages → Create → **Import a repository** → `katebiehsan/yun`. Root directory: `worker`. Deploy command: `npx wrangler deploy`.
2. Danach beim Worker → Settings → Variables and Secrets → **Secret** anlegen:
   - `OPENROUTER_KEY`: dein OpenRouter-Schlüssel (am besten ein eigener mit Limit).
   - `YUN_TOKEN`: ein langer Zufallscode, den du dir ausdenkst (mind. 32 Zeichen). Er kommt später in die App-Einstellungen.
3. `https://yun-worker.<dein-name>.workers.dev/health` mit dem Token aufrufen: `{"ok":true}`.

Am Rechner geht es auch mit `npm i && npx wrangler login && npx wrangler secret put OPENROUTER_KEY && npx wrangler deploy`.

## Test

```bash
npm i && npm test
```

Startet `wrangler dev` mit einer Attrappe für OpenRouter und prüft Auth, CORS, Proxy, Sync und den Hintergrund-Auftrag (der Client fragt zwischendurch lange nichts ab).

## Was nicht geprüft ist

Der Test läuft lokal. Ob Cloudflare ein Durable Object im echten Betrieb weiterlaufen lässt, während kein Client verbunden ist, zeigt erst ein Test nach dem Deploy: Auftrag starten, App schließen, nach einer Minute abholen. Ein Alarm alle 20 Sekunden hält das Objekt wach, damit es nicht als untätig gilt.

## Noch offen

Die App spricht den Worker noch nicht an. Als Nächstes: Einstellungen für Worker-Adresse und Token, Sync-Schalter, Modus „im Hintergrund antworten“.
