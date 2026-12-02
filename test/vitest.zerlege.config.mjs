// 4T-002944 (Epic 3E-000452): Konfiguration ausschliesslich fuer den Mess-Lauf
// mit erschoepftem Zerlege-Budget (Gate `test:zerlege`, scripts/gate-zerlege.js).
//
// Sie erbt alles aus der Haupt-Konfiguration und ersetzt allein die
// Reporter-Liste, damit der Lauf seinen Maschinen-Bericht nach
// test-berichte/unit-zerlege.json schreibt und die Berichte der unveraenderten
// Suite und des Wanduhr-Waechters stehen laesst. Warum das nicht ueber die
// Kommandozeile geht und warum die Wurzel ausdruecklich gesetzt wird, steht in
// test/vitest.uhr.config.mjs, dem Muster dieser Datei.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import basis from '../vitest.config.mjs';

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export default {
  ...basis,
  test: {
    ...basis.test,
    root: WURZEL,
    reporters: ['default', ['json', { outputFile: 'test-berichte/unit-zerlege.json' }]],
  },
};
