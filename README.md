# NinjaTimetable

Simple Zeiterfassung mit ein wenig Auswertung – als kleine Web-App, ohne Build-Schritt, ohne Abhängigkeiten, ohne Server.

**Live:** https://djphilzlaus.github.io/NinjaTimetable/

## Funktionen

- **Timer** – Projekt eingeben, Start/Stop. Laufzeit steht auch im Browser-Tab.
- **Nachtragen** – Einträge mit Datum, Von/Bis manuell erfassen (auch über Mitternacht).
- **Einträge** – Wochenansicht, nach Tagen gruppiert; Klick auf einen Eintrag zum Bearbeiten/Löschen.
- **Auswertung** – Woche / Monat / Jahr:
  - Gesamtstunden, Ø pro Arbeitstag, Arbeitstage, Top-Projekt
  - Gestapeltes Balkendiagramm (Stunden pro Tag bzw. Monat, nach Projekt) mit Tooltip
  - Tabelle mit Stunden und Anteil je Projekt
- **Daten** – CSV-Export (Excel-freundlich, `;` und Dezimalkomma), JSON-Backup und -Import.
- **Offline & installierbar** (PWA), helles und dunkles Design.

## Daten

Alles wird ausschließlich lokal im Browser gespeichert (`localStorage`). Nichts verlässt das Gerät.
Deshalb: Ab und zu über *Daten → Backup (JSON)* sichern – Browserdaten löschen löscht auch die Zeiten.

## Lokal starten

Einfach `index.html` im Browser öffnen. Für den Offline-Modus (Service Worker) über einen lokalen Webserver ausliefern, z. B.:

```sh
npx serve .
# oder
python -m http.server
```

## Aufbau

| Datei | Inhalt |
|---|---|
| `index.html` | Oberfläche |
| `style.css` | Styles, Hell/Dunkel |
| `app.js` | Logik, Speicherung, Auswertung, Diagramm |
| `sw.js` | Offline-Cache |

## Lizenz

[MIT](LICENSE)
