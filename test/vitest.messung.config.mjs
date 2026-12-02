// 4T-001632 (Epic 3E-000156): Konfiguration ausschliesslich fuer die
// Eingaben-Messung von scripts/zuordnung-pruefen.js.
//
// **Warum eine zweite Konfiguration und keine Zeile in der ersten.** Die
// Messung braucht eine Setup-Datei (test/phase-marke.js), die die Phasen-Marke
// setzt; die Haupt-Konfiguration braucht sie nicht. Vitest kennt kein
// CLI-Flag `--setupFiles`, wohl aber `--config`. Diese Datei erbt deshalb alles
// aus der Haupt-Konfiguration und legt genau eine Eigenschaft darauf. Damit
// bleibt der Normal-Lauf unberuehrt: Er laedt die Setup-Datei nicht und zahlt
// auch keinen Import.
//
// **Die Vorbereitungs-Liste wird geerbt, nicht ersetzt** (4T-002947). Die
// Messung faehrt jede Pruefdatei mit denselben Vorbereitungs-Dateien wie die
// Unit-Suite und haengt ihre Mess-Datei dahinter. Bis zum 2026-11-27 ersetzte
// diese Datei die Liste: Sie entstand am 2026-09-09, als die
// Haupt-Konfiguration noch keine Vorbereitungs-Datei hatte, und ueberschrieb
// die am 2026-09-30 hinzugekommene seither stillschweigend. Pruefdateien, die
// sich auf die gemeinsame Vorbereitung stuetzen, liefen in der Messung
// deshalb rot, obwohl sie in der Suite gruen sind.
//
// **Die Wurzel wird ausdruecklich gesetzt.** Vitest leitet `root` sonst aus dem
// Ort der Konfigurationsdatei ab, und der ist hier `test/`; alle relativen
// Pfade der geerbten Konfiguration — Projekt-Muster, globalSetup, Berichts-Ziel
// — zeigten dann ins Leere. Ein Messwerkzeug, das am falschen Ort misst, ist
// schlimmer als keines.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import basis from '../vitest.config.mjs';

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export default {
  ...basis,
  test: {
    ...basis.test,
    root: WURZEL,
    // Vitest nimmt eine Liste oder eine einzelne Zeichenkette; .flat() deckt
    // beide, ohne eine Zeichenkette in Einzelzeichen zu zerlegen.
    setupFiles: [basis.test.setupFiles ?? [], './test/phase-marke.js'].flat(),
  },
};
