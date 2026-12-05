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

`index.html` im Browser öffnen, oder über einen beliebigen statischen Webserver ausliefern. Es gibt keinen Build-Schritt und keine Abhängigkeiten.
