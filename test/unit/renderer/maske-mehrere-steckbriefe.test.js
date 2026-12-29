// @vitest-environment jsdom
// Befund aus 4T-002931: Führt die Datenbank mehrere Steckbriefe, nennen Einzel-
// und Listen-Maske den Grund statt einer Rolle «—».
//
// Die Erlaubnis-Menge kommt aus der echten Auflösung des Haupt-Prozesses
// (`rolleUndRechteDerTabelle`), gezeichnet wird mit den echten Bau-Funktionen
// beider Masken und den deutschen Texten.
import { describe, it, expect, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import en from '../../../src/i18n/en.json';
import es from '../../../src/i18n/es.json';
import fr from '../../../src/i18n/fr.json';
import it_ from '../../../src/i18n/it.json';
import katalog from '../../../src/main/database/table-catalog.js';
import {
  makeColumn,
  recordOrigin,
  makeRow,
  makeWishes,
  makeState,
  makeResultSet,
} from '../../../src/shared/query/result-set.js';

const KATALOG = { de, en, es, fr, it: it_ };
global.fetch = vi.fn(async (url) => ({
  ok: true,
  json: async () => KATALOG[String(url).match(/(\w\w)\.json/)[1]],
}));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const { zeichneInhalt } = await import('../../../src/renderer/modules/database/masken-koerper.js');
const { zeichneListe } = await import('../../../src/renderer/modules/database/listen-maske.js');
const { MODUS_LESEN } = await import('../../../src/renderer/modules/database/masken-felder.js');

const LOANS = '/raum/Loans.md';
const STECKBRIEF =
  '---\ndb-database:\n  name: L\n  roles:\n    assistant:\n      Loans: [create]\n' +
  '  defaultRole: assistant\n---\n';

// Rolle und Rechte der Tabelle, wie die Kanäle beider Masken sie liefern.
async function rechte(steckbriefe) {
  const dateien = {
    [LOANS]: '---\ndb-table:\n  name: Loans\n  fields:\n    - name: borrower\n---\n',
  };
  const marken = new Map([[LOANS, ['table']]]);
  for (const p of steckbriefe) {
    dateien[p] = STECKBRIEF;
    marken.set(p, ['database']);
  }
  const fsp = {
    async stat(p) {
      if (!(p in dateien)) throw new Error('ENOENT');
      return { mtimeMs: 1, size: Buffer.byteLength(dateien[p], 'utf8') };
    },
    async readFile(p) {
      if (!(p in dateien)) throw new Error('ENOENT');
      return dateien[p];
    },
  };
  return katalog.rolleUndRechteDerTabelle({
    tabellenPfad: LOANS,
    sicht: { dbKindsPerFile: marken },
    fsp,
    herkunft: () => ({ benutzer: 'tom', rechner: 'pc' }),
  });
}

function zeichneEinzel(stand, neu = false) {
  const wurzel = document.createElement('div');
  const daten = {
    status: 'ready',
    fields: [{ name: 'borrower', type: 'string' }],
    zellen: [{ name: 'borrower', text: 'Clara', value: 'Clara', error: null, fehlt: false }],
    editable: null,
    koerper: { segmente: [{ art: 'feld', name: 'borrower' }], hints: [] },
    ...stand,
  };
  const seite = { tabellenPfad: LOANS, modus: MODUS_LESEN, entwurf: null, befunde: null, neu };
  zeichneInhalt(wurzel, daten, { seite, verweise: { optionen: () => ({}) } });
  return wurzel;
}
const einzelMaske = (stand) => zeichneEinzel(stand).querySelector('.db-form-role').textContent;

function zeichneZeile(stand, allow) {
  const menge = makeResultSet({
    scope: 'records',
    type: 'table',
    columns: [makeColumn({ name: 'borrower', label: 'Name', source: 'borrower' })],
    rows: [makeRow(['Clara'], { ...recordOrigin('Loans', 'r-00001'), path: LOANS, display: 'C' })],
    groups: null,
    wishes: makeWishes(),
    state: makeState('ready', { area: { root: '/raum', fileCount: 3 } }),
  });
  const liste = {
    istListe: true,
    angaben: { editable: true, form: null, allow },
    tabelle: { path: LOANS, name: 'Loans' },
    maske: null,
    spalten: [{ index: 0, feld: 'borrower' }],
    hinweise: [],
    ...stand,
  };
  const naht = { anschliessen: vi.fn(), beginneNeu: vi.fn() };
  return zeichneListe(menge, liste, i18n.t, 0, naht).querySelector('tbody tr');
}
const listenMaske = (stand) => zeichneZeile(stand, ['create', 'update', 'delete']).title;

const ZWEI = ['/raum/A Database.md', '/raum/Library Database.md'];

describe('Masken bei mehreren Steckbriefen (Befund aus 4T-002931)', () => {
  for (const [name, zeichne] of [
    ['Einzel-Maske', einzelMaske],
    ['Listen-Maske', listenMaske],
  ]) {
    it(`${name}: nennt die Steckbriefe als Grund statt der Rolle «—»`, async () => {
      const text = zeichne(await rechte(ZWEI));
      expect(text).not.toContain('«—»');
      expect(text).toMatch(/Steckbrief/);
    });
    it(`${name}: nennt Grund, Tabelle und Ausweg, keine Dateinamen`, async () => {
      expect(zeichne(await rechte(ZWEI))).toBe(
        'Diese Datenbank hat mehrere Steckbriefe. Solange es mehr als einen gibt, sind ihre ' +
          'Berechtigungen nicht bestimmbar; Datensätze der Tabelle «Loans» lassen sich deshalb ' +
          'nicht ändern. Zur Auflösung die überzähligen Steckbriefe entfernen, bis genau einer ' +
          'bleibt.',
      );
    });
    it(`${name}: nennt den Grund in allen Sprachen ohne offenen Platzhalter`, async () => {
      const stand = await rechte(ZWEI);
      try {
        for (const sprache of ['en', 'es', 'fr', 'it']) {
          await i18n.loadTranslations(sprache);
          const text = zeichne(stand);
          expect(text, sprache).toContain('«Loans»');
          expect(text, sprache).not.toMatch(/«—»|[{}]/);
        }
      } finally {
        await i18n.loadTranslations('de');
      }
    });
    it(`${name}: nennt bei einem Steckbrief die Rolle (Gegenprobe)`, async () => {
      expect(zeichne(await rechte(ZWEI.slice(0, 1)))).toBe(
        'Die Rolle «assistant» darf Datensätze der Tabelle «Loans» nicht ändern.',
      );
    });
  }
  it('beim Anlegen und Löschen steht kein Satz, auch keiner mit «—»', async () => {
    const stand = await rechte(ZWEI);
    expect(zeichneEinzel(stand, true).querySelector('.db-form-role')).toBeNull();
    // Der Titel bleibt die gewöhnliche Adresse des Datensatzes.
    expect(zeichneZeile(stand, ['create', 'delete']).title).toBe('Loans#^r-00001');
  });
  it('die Antwort trägt die Angabe allein bei mehreren Steckbriefen', async () => {
    expect((await rechte(ZWEI)).steckbriefMehrdeutig).toBe(true);
    expect(Object.keys(await rechte(ZWEI.slice(0, 1)))).toEqual(['rolle', 'rechte']);
    expect(Object.keys(await rechte([]))).toEqual(['rolle', 'rechte']);
  });
  it('das Recht bleibt bei mehreren Steckbriefen verwehrt (Gegenprobe)', async () => {
    expect((await rechte(ZWEI)).rechte).toEqual({
      create: false,
      update: false,
      delete: false,
      define: false,
    });
  });
});
