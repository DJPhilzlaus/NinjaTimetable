# NinjaTimetable

Simple Zeiterfassung: Arbeitszeiten für jeden Wochentag (Mo–So) erfassen, mit kleinem Dashboard und Excel-Export. Optimiert für Safari auf dem iPhone.

## Funktionen

- **Heute** – beim Öffnen wird der aktuelle Tag angezeigt. Zeiten als Von/Bis hinzufügen oder per „Jetzt einstempeln/ausstempeln“.
- **Woche** – Mo–So mit Zeiten und Tagessummen. Tippen auf einen Tag öffnet ihn.
- **Dashboard** – Arbeitszeit der aktuellen Woche. **Peak-Tage**: an welchen Tagen am meisten gearbeitet wurde (diese Woche bzw. Ø je Wochentag und die fünf stärksten Tage insgesamt). **Peak-Uhrzeiten**: zu welchen Uhrzeiten am meisten gearbeitet wird.
- **Excel-Export** – Zeitraum wählbar: Monat oder Kalenderwochen (von–bis, auch über den Jahreswechsel). Erzeugt eine `.xlsx` mit den Blättern *Übersicht* (Tage, Wochensummen, Gesamt) und *Zeiten* (alle Einzelzeiten).
- **Profil** – eigener Name, erscheint im Dashboard und im Excel-Export.
- **Backup** – JSON speichern und laden.

## Daten

Gespeichert wird nur lokal auf dem Gerät (`localStorage`). Tipp fürs iPhone: die Seite über *Teilen → Zum Home-Bildschirm* hinzufügen. Dann läuft sie wie eine App, und die Daten sind besser vor dem automatischen Aufräumen von Safari geschützt. Eine Garantie ist das nicht, deshalb regelmäßig *Backup speichern*.

## Synchronisierung (Laptop ↔ Handy)

Optional gleicht die App die Daten über dieses GitHub-Repo ab. Sie liegen dann in `data/zeiten.json`, **Ende-zu-Ende verschlüsselt** (AES-256-GCM, Schlüssel per PBKDF2 aus einem Passwort). Wer das Repo ansieht, sieht nur unlesbaren Text.

Einrichten:

1. Token anlegen, und zwar vom Besitzer des Repos: GitHub → *Settings → Developer settings → Fine-grained tokens → Generate new token*.
   - *Repository access*: nur dieses Repo
   - *Permissions → Contents*: **Read and write**
   - Ablaufdatum nach Wunsch (max. 1 Jahr)
2. In der App: *Dashboard → Synchronisierung* → Repo (`besitzer/NinjaTimetable`), Token und ein Passwort eingeben → *Verbinden*.
3. Auf jedem weiteren Gerät dasselbe Repo, denselben Token und **dasselbe Passwort** eingeben.

Die App synchronisiert beim Öffnen, nach jeder Änderung und wenn das Gerät wieder online ist. Wurde derselbe Tag auf zwei Geräten geändert, gewinnt die jüngere Änderung.

Hinweise:
- Ohne das Passwort lassen sich die Daten nicht wiederherstellen.
- Jede Synchronisierung ist ein Commit auf `main`. Vor eigenen Pushes also `git pull` ausführen.

## Privatsphäre

Die Seite verbietet Suchmaschinen das Indexieren (`noindex`) und gibt keinen Referrer weiter. Wer die Adresse kennt, kann die Seite trotzdem öffnen. Er sieht dann aber nur eine leere App, weil die Daten ausschließlich auf deinem Gerät liegen.

## Lokal starten

`index.html` per Doppelklick öffnen – fertig. Live Server oder ein anderer Webserver funktioniert ebenso.

Der Quellcode liegt als ES-Module in `js/`. Weil Browser Module per Doppelklick (`file://`) nicht laden, fasst `npm run build` sie zu `js/app.bundle.js` zusammen. Die Seite lädt nur diese Datei. **Nach jeder Änderung an `js/*.js` also `npm run build` ausführen.** Ein Test schlägt fehl, wenn das vergessen wurde. Abhängigkeiten gibt es keine.

## Aufbau

| Datei | Inhalt |
|---|---|
| `index.html`, `style.css` | Oberfläche |
| `js/app.bundle.js` | aus den Modulen erzeugt, wird von der Seite geladen |
| `js/boot.js` | zeigt einen Hinweis auf der Seite, falls die App nicht startet |
| `tools/build.mjs` | erzeugt das Bundle |
| `js/app.js` | Ansichten, Eingaben, Dialoge (einziger Teil mit DOM) |
| `js/dates.js` | Datum, ISO-Kalenderwochen, Formatierung |
| `js/model.js` | Datenmodell, Validierung, Berechnungen, Abgleich |
| `js/xlsx.js` | Excel-Export (OOXML + ZIP, ohne Bibliothek) |
| `js/crypto.js` | Verschlüsselung (PBKDF2 + AES-256-GCM) |
| `js/sync.js` | GitHub-Synchronisierung |
| `sw.js` | Offline-Cache |

## Tests

Die Tests brauchen Node.js ab Version 20, sonst nichts:

```sh
npm test
```

Sie prüfen Logik, Excel-Datei (mit unabhängigem ZIP-Leser und CRC-Prüfung), Verschlüsselung, die Synchronisierung gegen eine nachgebaute GitHub-API (Konflikte, offline, falsches Passwort) und den Abgleich von HTML, CSS und Code. Auf GitHub laufen sie bei jedem Push automatisch.
