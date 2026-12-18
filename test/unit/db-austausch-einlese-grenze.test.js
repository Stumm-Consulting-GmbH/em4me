// 4T-002854 (Epic 3E-000268, Story 4S-001208, AK3): die Grenze der Dateigröße
// beim Einlesen einer CSV-Datei, aus db-austausch-einlesen.test.js
// herausgelöst, weil jene Datei sonst ihr Zeilen-Budget überschreitet.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 4T-002854 (Epic 3E-000268, AK3): Die Grenze von 5 MB setzt allein der
// Haupt-Prozess; die Fälle der Prüfdatei des Einlesens speisen ihre Grenze
// selbst ein und blieben bei einem geänderten Wert grün. Der Fall liest deshalb
// den Wert und seine Weitergabe an das Einlesen aus `src/main/main.js`, das sich ohne Electron
// nicht laden lässt (Muster `praesentation-fenster.test.js`).
describe('CSV einlesen: Grenze der Dateigröße (4T-002854, AK3)', () => {
  const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const MAIN_QUELLE = fs.readFileSync(path.join(WURZEL, 'src', 'main', 'main.js'), 'utf8');

  it('der Haupt-Prozess setzt 5 MB und gibt den Wert an das Einlesen weiter', () => {
    const treffer = /^const MAX_EMBED_BYTES = ([^;]+);$/m.exec(MAIN_QUELLE);
    expect(treffer).not.toBeNull();
    // Nur ein Produkt ganzer Zahlen wird ausgewertet, alles andere ist rot.
    const ausdruck = treffer[1].trim();
    expect(ausdruck).toMatch(/^\d+(\s*\*\s*\d+)*$/);
    const wert = ausdruck
      .split('*')
      .map((teil) => Number(teil.trim()))
      .reduce((a, b) => a * b, 1);
    expect(wert).toBe(5 * 1024 * 1024);

    // Weitergabe: Der Wert steht im Abhängigkeits-Objekt, mit dem das Einlesen
    // registriert wird, und das Einlesen liest ihn dort unter demselben Namen.
    const block = /const ipcDeps = \{([\s\S]*?)\n {2}\};/.exec(MAIN_QUELLE);
    expect(block).not.toBeNull();
    expect(block[1]).toMatch(/^\s*MAX_EMBED_BYTES,$/m);
    expect(MAIN_QUELLE).toContain('registerDatabaseCsvImportIpc(registriere, ipcDeps);');
  });
});
