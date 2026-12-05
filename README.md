# NinjaTimetable

Simple Zeiterfassung: Arbeitszeiten für jeden Wochentag (Mo–So) erfassen, mit kleinem Dashboard und Excel-Export. Optimiert für Safari auf dem iPhone.

## Funktionen

- **Heute** – beim Öffnen wird der aktuelle Tag angezeigt. Zeiten als Von/Bis hinzufügen oder per „Jetzt einstempeln/ausstempeln“.
- **Woche** – Mo–So mit Zeiten und Tagessummen. Tippen auf einen Tag öffnet ihn.
- **Dashboard** – Arbeitszeit der aktuellen Woche, Diagramm der Peak-Arbeitsstunden (Uhrzeiten, zu denen am meisten gearbeitet wird), umschaltbar zwischen *Diese Woche* und *Gesamt*.
- **Excel-Export** – Zeitraum wählbar: Monat oder Kalenderwochen (von–bis). Erzeugt eine `.xlsx` mit den Blättern *Übersicht* (Tage, Wochensummen, Gesamt) und *Zeiten* (alle Einzelzeiten).
- **Backup** – JSON speichern und laden.

## Daten

Gespeichert wird nur lokal auf dem Gerät (`localStorage`). Tipp fürs iPhone: Die Seite über *Teilen → Zum Home-Bildschirm* hinzufügen. Dann läuft sie wie eine App, und Safari löscht die Daten nicht nach längerer Nichtnutzung.

## Lokal starten

`index.html` im Browser öffnen, oder über einen beliebigen statischen Webserver ausliefern. Es gibt keinen Build-Schritt und keine Abhängigkeiten.
