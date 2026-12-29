// @vitest-environment jsdom
// 4T-002580: Eine ungültige Abfrage nennt an der Auswertung der Ereignisse
// denselben übersetzten Grund wie am Abfrage-Ergebnis.
//
// Gemessen wird am echten Weg der Anzeige (Abruf, Zustand, Zeichnen) mit den
// echten Fehler-Objekten der Abfrage-Sprache. Gestellt ist allein der Kanal
// des Haupt-Prozesses. Der Maßstab ist der Satz, den das Abfrage-Ergebnis für
// dasselbe Fehler-Objekt zeigt.
import { describe, it, expect, vi } from 'vitest';
import './api-stub.js';
import { parseQuery } from '../../../src/shared/query/perspective-query.js';
import { makeResultSet, makeState } from '../../../src/shared/query/result-set.js';
import de from '../../../src/i18n/de.json';
import en from '../../../src/i18n/en.json';
import es from '../../../src/i18n/es.json';
import fr from '../../../src/i18n/fr.json';
import it_ from '../../../src/i18n/it.json';

const KATALOG = { de, en, es, fr, it: it_ };
global.fetch = vi.fn(async (url) => ({
  ok: true,
  json: async () => KATALOG[String(url).match(/(\w\w)\.json/)[1]],
}));

let fehler;
window.api.eventsQuery = async () => ({ status: 'ready', queryError: fehler, events: [] });

const i18n = await import('../../../src/renderer/i18n.js');
const { ensureAggregation } =
  await import('../../../src/renderer/modules/events/events-aggregation.js');
const { buildQueryListDom } =
  await import('../../../src/renderer/modules/query/frontmatter-query-view.js');

// Der Text, den die Auswertung der Ereignisse zeigt.
async function auswertung(abfrage) {
  const container = document.createElement('div');
  container.className = 'perspective-events';
  container.dataset.evSource = `query: ${abfrage}`;
  document.body.appendChild(container);
  ensureAggregation({ container, tab: null, aggregation: true });
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  return container.querySelector('.pev-agg-status').textContent;
}

// Der Text, den das Abfrage-Ergebnis für dasselbe Fehler-Objekt zeigt.
function abfrageErgebnis() {
  const huelle = document.createElement('div');
  const resultSet = makeResultSet({
    scope: 'files',
    type: 'list',
    columns: [],
    rows: [],
    state: makeState('ready', { queryError: fehler }),
  });
  huelle.appendChild(buildQueryListDom({ status: 'ready', resultSet }, i18n.t));
  return huelle.textContent;
}

const FAELLE = [
  ['Grenze ohne Zahl', 'LIST LIMIT'],
  ['unbekanntes Zeichen', 'LIST WHERE a ~~ 1'],
  ['Text ohne Ende', 'LIST WHERE a = "x'],
];

describe('Ereignis-Auswertung: Grund einer ungültigen Abfrage (4T-002580)', () => {
  for (const sprache of ['de', 'en', 'es', 'fr', 'it']) {
    for (const [name, abfrage] of FAELLE) {
      it(`${sprache}, ${name}: derselbe Satz wie am Abfrage-Ergebnis`, async () => {
        await i18n.loadTranslations(sprache);
        const gelesen = parseQuery(abfrage);
        expect(gelesen.ok).toBe(false);
        fehler = gelesen.error;
        const soll = abfrageErgebnis();
        expect(soll).not.toBe('');
        // Ganzer Satz statt Teil-Text: Ein doppelter Vorspann fiele sonst nicht auf.
        expect(await auswertung(abfrage)).toBe(soll);
      });
    }
    it(`${sprache}, Abfrage auf Blöcke: eigener Satz statt des internen Texts`, async () => {
      await i18n.loadTranslations(sprache);
      // Wörtlich das Fehler-Objekt aus src/main/index/query-data.js.
      fehler = { code: 'eventsFilesOnly', message: 'nur Datei-Scope', pos: -1 };
      expect(await auswertung('LIST BLOCKS')).toBe(
        KATALOG[sprache]['query.syntax.eventsFilesOnly'],
      );
    });
    it(`${sprache}: der Vorspann ist übersetzt (Gegenprobe)`, async () => {
      await i18n.loadTranslations(sprache);
      fehler = { code: 'syntax', message: 'x', pos: 0 };
      const satz = KATALOG[sprache]['query.syntax.syntax'];
      const vorspann = satz.slice(0, satz.indexOf(':') + 1);
      expect(vorspann).not.toBe('');
      expect(await auswertung('LIST')).toContain(vorspann);
    });
  }
});
