// Startprüfung (klassisches Skript, läuft vor den Modulen): Startet die App nicht, erklärt ein
// Hinweis auf der Seite selbst, woran es liegt – ohne dass man die Browser-Konsole öffnen muss.
(() => {
  const errors = [];
  const show = text => {
    const bar = document.getElementById('boot-error');
    if (!bar || window.ninjaStarted) return;
    bar.textContent = text;
    bar.hidden = false;
  };

  addEventListener('error', e => {
    const src = e.target?.src;
    errors.push(src ? `Datei nicht geladen: ${src}` : `${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`);
  }, true);
  addEventListener('unhandledrejection', e => errors.push(String(e.reason?.message ?? e.reason)));

  addEventListener('load', () => setTimeout(() => {
    if (window.ninjaStarted) return;
    const hint = location.protocol === 'file:'
      ? 'Die Seite wurde direkt als Datei geöffnet. Bitte über einen Webserver öffnen, z. B. in VS Code: Rechtsklick auf index.html → „Open with Live Server“.'
      : 'Bitte die Seite mit Strg+F5 neu laden.';
    show(`Die App konnte nicht starten. ${hint}${errors.length ? ` Fehler: ${errors.join(' · ')}` : ''}`);
  }, 1500));
})();
