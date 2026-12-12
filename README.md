# Yún

Persönlicher KI-Client als Web-App (PWA), gemacht für iPhone und iPad. Er spricht über OpenRouter mit den Modellen, speichert Chats nur auf dem Gerät und braucht keinen Build-Schritt: reines JavaScript mit ES-Modulen.

Live: https://katebiehsan.github.io/yun/

## Starten

```bash
python3 -m http.server 8000
```

Dann `http://localhost:8000` öffnen. Der OpenRouter-Schlüssel wird in den Einstellungen eingetragen und bleibt im Browser (localStorage, Schlüssel `aql.key`). Er steht nie im Repo.

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `app.js` | Einstieg: lädt die Module und startet sie der Reihe nach |
| `state.js` | Gemeinsamer Zustand `S` (aktueller Chat, Modell, Entwurf …), DOM-Anker, `store` |
| `stream.js` | Antworten: Nachrichten zeichnen, Senden, Streaming, Fehler, Abschluss |
| `eingabe.js` | Eingabefeld: Größe, Tastatur, Entwürfe, Warteschlange, Slash-Liste, Kürzel |
| `seitenleiste.js` | Chat-Verlauf: Liste, Öffnen, Neu, Archiv, Löschen, Wischgesten, Inkognito |
| `einstellungen.js` | Menü, Schlüssel, Modell und Aufwand, Guthaben, Schalter, Backup |
| `anhaenge.js` | Dateien: Import, Chips, Datei-Sheet, Abschreiben, Vergleich |
| `dienste.js` | Verdrahtet Skills, Projekte, Artefakte, Coach, Chat-Menü, Diktat, Tabs |
| `api.js` | OpenRouter-Anfragen (SSE) mit einmaligem Neuversuch |
| `db.js`, `files.js` | Chats und Dateien in IndexedDB |
| `sw.js` | Service Worker: startet aus dem Speicher, lädt neue Fassungen im Hintergrund vor |

Die Module hängen gegenseitig voneinander ab (zum Beispiel braucht das Streaming die Seitenleiste und umgekehrt). Darum läuft Code, der beim Laden etwas starten würde, in je einer `start…()`-Funktion, die `app.js` aufruft, sobald alle Module geladen sind.

Neue Moduldatei? Dann in `sw.js` (`FILES`) und als `modulepreload` in `index.html` eintragen, sonst fehlt sie offline.

## Tests

```bash
pip install playwright && playwright install chromium
python3 tests/run.py
```

Die Tests starten einen lokalen Server, öffnen die App in einem Handy-Fenster, ersetzen `fetch` durch eine Attrappe und prüfen etwa 40 Abläufe (Streaming, Neuversuch, Werkzeuge, Warteschlange, Eingabe …).

## Version erhöhen

Die Version steht nur an einer Stelle: `<meta name="aql-build" content="…">` in `index.html`. Sie erscheint in den Einstellungen und ist zugleich der Name des Caches. Der Meta-Name bleibt `aql-build`, weil schon installierte Service Worker genau dieses Feld lesen.

## Alte Namen (`aql`, `si`)

Die App hieß früher Aql und Sī. Diese Namen stecken noch in Speicherschlüsseln: `aql.*` in localStorage, die IndexedDB-Namen `aql` und `aql-data`, die Cache-Namen `aql-*`. Sie bleiben absichtlich, sonst wären die Chats und Einstellungen auf jedem Gerät weg. Neue Dateien und Texte heißen `yun`. Alte Backups (`si-backup-….json`) lassen sich weiter laden.

## Sicherheit

- Kein Schlüssel im Repo. Auf OpenRouter am besten ein Limit am Schlüssel setzen.
- Eine Content-Security-Policy im `<meta>` von `index.html` begrenzt, wohin die Seite Verbindungen aufbauen darf.
- Widgets und Artefakte laufen in abgeschotteten iframes.
- Chats liegen nur auf dem Gerät. Ein Backup (Einstellungen) ist eine Datei ohne Schlüssel.
