// Fasst die ES-Module aus js/ zu einem klassischen Skript zusammen (js/app.bundle.js).
// Grund: Browser laden Module nicht, wenn index.html direkt als Datei (file://) geöffnet wird.
// Jedes Modul bekommt einen eigenen Gültigkeitsbereich; Importe werden zu Zugriffen auf dessen Exporte.
//
//   node tools/build.mjs           → schreibt js/app.bundle.js
//   bundle()                        → liefert den Inhalt (für den Test, der Aktualität prüft)

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ORDER = ['dates', 'model', 'xlsx', 'crypto', 'sync', 'app'];   // Abhängigkeiten zuerst
const jsDir = new URL('../js/', import.meta.url);

function transform(name, source) {
  const exported = [];
  let code = source.replace(/^import\s*\{([^}]*)\}\s*from\s*'\.\/(\w+)\.js';\s*$/gm, (_, list, from) => {
    if (!ORDER.includes(from)) throw new Error(`${name}.js: unbekanntes Modul ${from}`);
    const names = list.split(',').map(s => s.trim()).filter(Boolean).map(s => s.replace(/^(\w+)\s+as\s+(\w+)$/, '$1: $2'));
    return `const { ${names.join(', ')} } = modules.${from};`;
  });
  code = code.replace(/^export\s+(?:async\s+)?(?:const|let|function|class)\s+(\w+)/gm, (m, id) => {
    exported.push(id);
    return m.replace(/^export\s+/, '');
  });
  if (/^\s*(import|export)\b/m.test(code)) throw new Error(`${name}.js: nicht unterstützte import/export-Form`);
  return `// ---- js/${name}.js ----\nmodules.${name} = (() => {\n${code.trimEnd()}\nreturn { ${exported.join(', ')} };\n})();\n`;
}

export function bundle() {
  const parts = ORDER.map(name => transform(name, readFileSync(new URL(`${name}.js`, jsDir), 'utf8')));
  return `// Automatisch erzeugt aus js/*.js mit „node tools/build.mjs“ – nicht von Hand bearbeiten.\n(() => {\n'use strict';\nconst modules = {};\n\n${parts.join('\n')}})();\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('app.bundle.js', jsDir), bundle());
  console.log('js/app.bundle.js geschrieben');
}
