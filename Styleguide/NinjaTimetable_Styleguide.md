# NinjaTimetable — UI Style Guide

**Version:** 1.0  
**Designrichtung:** Botanical Expedition HUD  
**Referenz:** Pikmin 4 (Nintendo, 2023)  
**Geltungsbereich:** Erfassung, Wochenkalender, Dashboard, Einstellungen

## 1. Ziel und Designanalyse

Die Zeiterfassung soll wie ein freundliches, futuristisches Expeditionstablet wirken. Pikmin 4 kombiniert eine organische, detailreiche Gartenwelt mit einem technischen Interface: dunkelblaue, teilweise transparente Flächen, cyanfarbene Linien und Zahlen, geometrische Rahmen, Kreisindikatoren, gelbe Hervorhebungen und feine Hintergrundraster. Die Naturwelt liefert Grün-, Blüten- und Erdtöne; diese werden sparsam als ergänzende Akzente eingesetzt.

Die App übernimmt diese visuelle Grammatik, nicht die Spielinhalte. Keine Pikmin, Oatchi, Nintendo-Logos, originalen Assets oder nachgezeichneten Figuren. Keine Umbenennung fachlicher Funktionen in Spielbegriffe. Alle vorhandenen Funktionen, Datenmodelle, Synchronisations- und Exportprozesse erhalten. Die folgenden Farbwerte, Schriftarten und Maße sind eigenständige Designvorgaben, keine offiziellen Nintendo-Tokens.

### Designprinzipien

- Technisch, freundlich, präzise; nicht militärisch oder Cyberpunk.
- Dunkles Petrol statt neutralem Schwarzgrau.
- Cyan als strukturelle Farbe; Gelb für Auswahl und Aufmerksamkeit.
- Naturakzente sparsam und abstrakt: Blattadern, Blütenpunkte, organische Kurven.
- Zahlen und Zeitinformationen dominieren; Dekoration bleibt untergeordnet.
- Mobile-first, responsive Desktop-Adaption; keine überdimensionierten leeren Flächen.

## 2. Design Tokens

### 2.1 Farben

| Token | HEX | Anwendung |
|---|---|---|
| `--bg` | `#071D2B` | App-Hintergrund |
| `--surface` | `#102E40` | Panels |
| `--surface-raised` | `#174356` | Aktive/erhöhte Flächen |
| `--input-bg` | `#0B2535` | Eingabefelder |
| `--line` | `#286477` | Dekorative Trennlinien |
| `--control-border` | `#4B8CA0` | Sichtbare Eingabekonturen |
| `--cyan` | `#58D7EF` | Primärfarbe, Kennzahlen |
| `--cyan-hover` | `#88E8F7` | Hover |
| `--yellow` | `#FFD65A` | Auswahl, Fokus, laufende Erfassung |
| `--green` | `#A5DB76` | Erfolg, Synchronisation |
| `--red` | `#FF8588` | Fehler, destruktive Aktionen |
| `--lavender` | `#C2B0FF` | Optionale sekundäre Datenreihe |
| `--text` | `#E9F7FA` | Haupttext |
| `--muted` | `#A6C3D0` | Sekundärtext |
| `--on-accent` | `#071D2B` | Text auf Cyan/Gelb |

Keine beliebigen neuen Farben pro Seite. Statusfarben immer mit Text oder Icon kombinieren. Die Akzentfarben nicht alle gleichzeitig einsetzen.

### 2.2 Typografie

- UI: **Exo 2**, Gewichte 400, 500, 600, 700. Geometrisch-technisch, aber gut lesbar.
- Zeitwerte: **Rajdhani**, Gewicht 700, tabellarische Ziffern, Fallback Exo 2.
- Fonts lokal als WOFF2 mit Lizenzdateien bereitstellen; keine Laufzeitabhängigkeit von externen Fontdiensten.
- Fallback: system-ui, sans-serif.

| Element | Größe | Gewicht | Zeilenhöhe |
|---|---|---|---|
| Hauptzeitwert | 48–64 px | 700 | 1.05 |
| KPI | 32–40 px | 700 | 1.1 |
| Seitentitel | 24 px | 700 | 1.25 |
| Paneltitel | 17 px | 600 | 1.3 |
| Standardtext / Eingaben | 16 px | 400–500 | 1.5 |
| Labels / Navigation | 13–14 px | 500–600 | 1.4 |
| Hilfstext | 13 px | 400 | 1.5 |

Zeitwerte einheitlich als `08:35 h`, Uhrzeiten als `08:35`. Vorhandene fachliche Berechnung unverändert lassen. Keine langen Texte in Versalien; kurze technische Labels optional mit 0.06em Zeichenabstand.

### 2.3 Abstände und Geometrie

4-px-Raster: 4 / 8 / 12 / 16 / 24 / 32 / 48 px. Panels: 16–24 px Innenabstand. Abstand zwischen Panels: 12–16 px. Eingaben und Buttons mindestens 48 px hoch. Normale Ecken 8 px, Kapseln 999 px. Technische Panels erhalten zwei diagonal gegenüberliegende abgeschrägte Ecken (12 px), nicht alle Elemente.

## 3. Hintergrund und Material

Der Hintergrund erinnert an das digitale Expeditionstablet. Dunkler Petrolverlauf mit einem regelmäßigen, extrem subtilen Punktraster (24 px Abstand). Optional abstrakte Blattadern als eigene SVG-Dekoration ausschließlich in freien Randzonen, Deckkraft maximal 5 %. Keine fotografischen Hintergründe, keine Texturen unter kleinen Texten.

Panels wirken wie matte, leicht transluzente Instrumentenflächen. Kontur 1 px, selektiv cyanfarbene Eckmarkierungen. Keine starken Neon-Glows, kein flächendeckendes Glassmorphism, keine Scanlines über Text. Schatten nur dezent.

## 4. Komponenten

### 4.1 Technisches Panel

Dunkelblaue Fläche, dünne Kontur, zwei abgeschrägte Ecken, klarer Titel. Aktive Panels dürfen eine stärkere Cyan-Kontur erhalten. Dekorative Eckmarkierungen dürfen keine Interaktion suggerieren. Für interaktive Inhalte sichtbare Fokusrahmen außerhalb der abgeschnittenen Dekoration erhalten.

### 4.2 Buttons

| Variante | Darstellung |
|---|---|
| Primär | Cyanfüllung, dunkelblauer Text, 8 px Radius |
| Sekundär | Petrolfläche, Cyan-Kontur und Cyantext |
| Aktiver Timer | Gelbe Kontur, gelber Zeitwert, eindeutige Ausstempelaktion |
| Destruktiv | Roter Text und Kontur; keine dauerhaft rote Vollfläche |
| Disabled | Gedämpfte Fläche und Text; keine Hoveranimation |

Hover: hellere Kontur/Füllung. Pressed: scale(0.98). Fokus: 2 px gelber Outline mit 3 px Abstand. Loading: Spinner plus Statuslabel; Mehrfachauslösung verhindern.

### 4.3 Eingabefelder

Dunkler als das umgebende Panel, 1 px sichtbare Kontur, feste Labels oberhalb, 48 px Höhe. Native Zeiteingabe beibehalten, soweit kompatibel. Icon rechts, ausreichend Platz für Browser-Picker. Fehler direkt am Feld mit Text. Passwort und Token maskieren; optional bestehende Reveal-Funktion konsistent gestalten. Keine Geheimnisse in Statusanzeigen oder dekorativen Logs.

### 4.4 Icons und Status

Ein konsistentes Outline-Iconset, z. B. Lucide, 24 px, Strichstärke 1.75–2 px. Icons können in runden Instrumentenrahmen sitzen. Zeit = Uhr, Woche = Kalender, Dashboard = Balkendiagramm, Einstellungen = Zahnrad, Sync = Kreispfeile, Backup = Archiv. Keine Spielfiguren oder Emojis als Funktionsicons.

Statuskapseln mit kleinem Punkt und Text: synchronisiert (grün), Synchronisierung läuft (cyan), Aufmerksamkeit (gelb), Fehler (rot), neutral (muted). Nur tatsächlichen Anwendungszustand anzeigen.

### 4.5 Navigation

Mobil: bestehende Bottom Navigation mit vier gleich breiten Tabs, 64–72 px plus Safe Area. Jeweils Icon und Label. Aktiver Tab: Cyanfläche mit geringer Deckkraft, Cyanicon/-text, kleine gelbe Auswahlmarkierung. Inaktive Tabs: muted. Desktop ab 900 px: vertikale kompakte Navigationsleiste links (200–224 px), dieselben vier Ziele, keine zusätzlichen Seiten. Bei Tastaturfokus sichtbarer Outline.

## 5. Seitenkonzepte

### 5.1 Heute / Erfassung

Ziel: Arbeitszeit mit einem Blick erkennen und mit minimaler Interaktion erfassen.

1. Datumskopf mit zentriertem Datum, runden Pfeilbuttons und dünnen cyanfarbenen Trennlinien.
2. Dominantes Zeitpanel: große Cyan-Zeit, Label „Gearbeitet“, optional segmentierte Ringanzeige der Tageszeit. Ohne vorhandene Sollzeit keine scheinbare Zielerreichung darstellen; Ring dann rein dekorativ oder als 24-Stunden-Skala eindeutig beschriften.
3. Erfasste Intervalle als kompakte Zeilen mit Von–Bis und Dauer; vorhandene Bearbeitungs-/Löschaktionen erhalten.
4. Panel für manuelle Eingabe mit zwei gleich breiten Feldern und Cyanbutton „Hinzufügen“.
5. Einstempeln als klar erkennbare Aktion; im laufenden Zustand gelber Live-Indikator und sichtbare Ausstempelfunktion. Laufende und gespeicherte Zeit nicht versehentlich doppelt anzeigen oder zählen.

Empty State: abstrahierte Uhr mit feinen Kreislinien und Text „Noch keine Zeiten erfasst.“ Keine erfundenen Zeitwerte.

```text
  ‹         HEUTE · SA., 5. DEZ.         ›
  ╱─────────────────────────────────────┐
  │ GEARBEITET                          │
  │              00:00 h                │
  └─────────────────────────────────────╱
  Noch keine Zeiten erfasst.
  ╱── ZEIT HINZUFÜGEN ──────────────────┐
  │ Von [ --:-- ]    Bis [ --:-- ]     │
  │          [ Hinzufügen ]             │
  └─────────────────────────────────────╱
             [ Jetzt einstempeln ]
```

### 5.2 Woche

Kalender als technisches Wochenprotokoll. Header mit KW und Datumsbereich. Sieben Tageszeilen Montag bis Sonntag, jeweils Wochentag, Datum, Zeitwert und optionaler horizontaler Zeitbalken. Balken entweder mit beschrifteter 24-h-Skala (Intervalle positioniert) oder einer gemeinsamen, klar ausgewiesenen Dauer-Skala. Keine fiktive Sollzeit.

- Heute: gelbe Eckmarkierung und Cyan-Kontur, optional Label „Heute“.
- Tage mit erfassten Zeiten: Cyan-Zahlen, gut unterscheidbare Intervalle.
- Tage ohne Daten: neutraler Gedankenstrich, keine Fehlerfarbe.
- Wochenende: dezentes alternatives Panel-Tint, keine pauschale Abwertung.
- Tag auswählen führt zur Erfassungsansicht dieses Datums, sofern bestehende Navigation dies unterstützt; andernfalls keine Änderung des Funktionsumfangs.
- Wochensumme als abschließendes hervorgehobenes KPI-Panel.

Auf Desktop optional zweite Spalte mit Wochensumme, sofern die Lesereihenfolge erhalten bleibt.

### 5.3 Dashboard

Designreferenz: Tagesabschluss-/Exploration-Results-Screen in Pikmin 4. Stärkster technischer Charakter aller Seiten. Großes KPI-Panel „Diese Woche bisher“, KW und Anzahl Arbeitstage. Darunter segmentierte Umschaltung „Diese Woche / Gesamt“ mit gelber Auswahlmarkierung und Cyan-Aktivfläche. Bestehende Filterlogik beibehalten.

- Peak-Tage: Cyan-Balken, höchster Wert optional gelb und beschriftet. Achsen und Einheiten sichtbar; keine 3D-Balken.
- Peak-Uhrzeiten: bestehende Metrik unverändert visualisieren, bevorzugt kompakte Balken oder Linien mit 24-h-Achse, sofern die Datenauflösung dies zulässt. Keine Umdeutung der Aggregation.
- Gitterlinien dünn und gedämpft, Achsentext muted. Tooltips kontrastreich und auch per Tastatur/Touch zugänglich.
- Leere Diagramme durch kompakte Empty States ersetzen, statt eine bedeutungslose 0–1-Skala anzuzeigen.
- Excel-Export als eigenständiges Panel mit Dokumenticon, kurzer Erklärung und Primärbutton. Bestehende Monats-/KW-Auswahl unverändert.

Desktop: KPI über volle Breite, beide Diagramme nebeneinander; mobil untereinander. Keine zusätzliche Gamification, Rankings oder Produktivitätsbewertungen.

### 5.4 Einstellungen

Drei Module entsprechend der bestehenden Oberfläche: Profil, Synchronisierung, Backup. Hier weniger Dekoration, höchste Informationsklarheit.

- Profil: Name mit Nutzericon im Panelkopf und normalem Input.
- Synchronisierung: Statuskapsel plus letzte erfolgreiche Synchronisierung, Repo, Token und Verschlüsselungspasswort. Bestehende Verbindung und Aktionen eindeutig voneinander abgrenzen. „Trennen“ als destruktive Sekundäraktion. Bestehende Verschlüsselungs- und Wiederherstellungshinweise vollständig erhalten.
- Backup: zwei Sekundärbuttons „Backup speichern“ und „Backup laden“. Hinweise in einem kontrastreichen Informationspanel; keine Behauptung, lokale Backups seien verschlüsselt, falls dies nicht implementiert ist.
- Meldungen und Dialoge im selben Panelstil; destruktive Bestätigungen und bestehende Schutzmechanismen nicht entfernen.

## 6. Responsive Layout

| Viewport | Verhalten |
|---|---|
| < 600 px | Einspaltig, 16 px Rand, Bottom Navigation |
| 600–899 px | Zentrierte Inhalte, max. 720 px, 24 px Rand |
| >= 900 px | Seitennavigation, 32 px Rand, flexible Hauptfläche |
| >= 1200 px | Heute/Einstellungen max. 760 px; Woche/Dashboard max. 1120 px |

Inhalte nicht über CSS transform skalieren. Keine horizontale Scrollbar bei 320 CSS-px. Bottom Navigation darf keine Inhalte verdecken. Safe-Area-Inset und dynamische Viewporthöhe berücksichtigen.

## 7. Motion Design

| Ereignis | Animation | Dauer |
|---|---|---|
| Seitenwechsel | Fade + 4 px Translate | 160 ms |
| Button | Farbwechsel / Pressed | 100 ms |
| Zeit gespeichert | Kurzer Cyan-Konturimpuls, Statusmeldung | 200 ms |
| Live-Timer | Ruhiger gelber Statuspunkt | optional 1600 ms Zyklus |
| Daten geladen | Dezentes Einblenden | 180 ms |

Keine Introanimation, Partikelsysteme oder dauerhaften Hintergrundeffekte. Bei `prefers-reduced-motion: reduce` sämtliche nicht essenziellen Animationen deaktivieren. Kein Audio ohne ausdrückliche Anforderung.

## 8. CSS-Implementierungsbasis

```css
:root {
  color-scheme: dark;
  --bg: #071d2b;
  --surface: #102e40;
  --surface-raised: #174356;
  --input-bg: #0b2535;
  --line: #286477;
  --control-border: #4b8ca0;
  --cyan: #58d7ef;
  --cyan-hover: #88e8f7;
  --yellow: #ffd65a;
  --green: #a5db76;
  --red: #ff8588;
  --lavender: #c2b0ff;
  --text: #e9f7fa;
  --muted: #a6c3d0;
  --on-accent: #071d2b;
  --font-ui: 'Exo 2', system-ui, sans-serif;
  --font-data: 'Rajdhani', 'Exo 2', system-ui, sans-serif;
  --radius: 8px;
  --cut: 12px;
}
body {
  margin: 0;
  min-height: 100dvh;
  color: var(--text);
  font: 400 16px/1.5 var(--font-ui);
  background-color: var(--bg);
  background-image:
    radial-gradient(circle, rgb(88 215 239 / 0.07) 1px, transparent 1px),
    radial-gradient(ellipse at top, #12394b, transparent 70%);
  background-size: 24px 24px, 100% 100%;
}
.hud-panel {
  position: relative;
  isolation: isolate;
  padding: 20px;
}
.hud-panel::before, .hud-panel::after {
  content: '';
  position: absolute;
  pointer-events: none;
  clip-path: polygon(var(--cut) 0, 100% 0,
    100% calc(100% - var(--cut)), calc(100% - var(--cut)) 100%,
    0 100%, 0 var(--cut));
}
.hud-panel::before { inset: 0; background: var(--line); z-index: -2; }
.hud-panel::after { inset: 1px; background: var(--surface); z-index: -1; }
.hud-panel.is-active::before { background: var(--cyan); }
.time-value {
  font: 700 clamp(48px, 8vw, 64px)/1.05 var(--font-data);
  font-variant-numeric: tabular-nums;
  color: var(--cyan);
}
.btn-primary {
  min-height: 48px;
  padding: 10px 20px;
  border: 1px solid transparent;
  border-radius: var(--radius);
  background: var(--cyan);
  color: var(--on-accent);
  font: 600 16px/1.3 var(--font-ui);
  transition: background 100ms, transform 100ms;
}
@media (hover: hover) {
  .btn-primary:not(:disabled):hover { background: var(--cyan-hover); }
}
.btn-primary:not(:disabled):active { transform: scale(.98); }
.btn-primary:disabled { background: var(--surface-raised); color: var(--muted); }
:focus-visible { outline: 2px solid var(--yellow); outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
```

CSS ist eine frameworkneutrale Vorlage, kein getesteter Patch für die bestehende Anwendung. Integrationsdetails an vorhandene Komponenten anpassen.

## 9. Definition of Done / Abnahmekriterien

- [ ] Alle vier Seiten verwenden dieselben zentralen Tokens und Komponenten.
- [ ] Keine neutralgrauen Legacy-Panels oder Standard-Blau-Buttons bleiben zurück.
- [ ] Cyan/Petrol, technische Rahmen und feines Raster ergeben klar erkennbaren Expeditionstablet-Charakter.
- [ ] Vorhandene Erfassung, Navigation, Aggregation, Synchronisierung, Backup und Excel-Export funktionieren unverändert.
- [ ] Empty, Loading, Error, Active, Disabled und Focus sind konsistent implementiert.
- [ ] WCAG 2.2 AA: Kontrast mindestens 4.5:1 für normalen Text, 3:1 für großen Text und erforderliche nichttextliche UI-Grenzen; tatsächliche gerenderte Kombinationen prüfen.
- [ ] Touch-Ziele mindestens 44 x 44 CSS-px als Designziel; Tastaturbedienung und Screenreader-Labels vorhanden.
- [ ] Responsive Prüfung bei 320, 390, 768, 1024 und 1920 CSS-px sowie bei 200 % Zoom.
- [ ] Lange Namen, mehrstellige Stundenwerte, mehrere Intervalle, fehlende Daten, Sync-Fehler und laufende Timer visuell getestet.
- [ ] Keine Nintendo-Assets, nachgebauten Figuren oder nicht lizenzierte Fonts verwendet.
- [ ] Keine neuen externen Laufzeitabhängigkeiten oder Änderungen der Sicherheitsarchitektur allein für das Theme.

## 10. Referenzen und Abgrenzung

- Nintendo, offizielle Pikmin-4-Website: https://pikmin4.nintendo.com/
- Nintendo, Guide for Fresh Recruits: https://www.nintendo.com/jp/switch/ampya/guide/en/index.html
- Nintendo, Rewind-Time-Interface: https://www.nintendo.com/hk/switch/ampya/rescue/arrangement/
- Pikipedia, Menü-Screenshots: https://www.pikminwiki.com/Category:Menu_images
- Pikipedia, HUD: https://www.pikminwiki.com/Cursor
- Vier bereitgestellte Screenshots von NinjaTimetable als funktionale Ausgangsbasis.

Die Vorgaben sind eine eigenständige Interpretation des Spiel-HUDs und keine offizielle Nintendo-Designrichtlinie. Der Quellcode der App lag nicht vor; Funktionsdetails, die aus den Screenshots nicht eindeutig hervorgehen, sind vor der Umsetzung am Bestand zu verifizieren. Es wird ein dunkles Theme spezifiziert; ein zusätzlicher Light Mode ist nicht Gegenstand dieses Guides.
