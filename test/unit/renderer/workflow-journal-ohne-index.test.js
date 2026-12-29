// @vitest-environment jsdom
// 4T-003402 (Nachtrag Fehler-Release 2): Ein Schritt `rename` hat ein Bild
// umbenannt, während der Bereichs-Index noch aufgebaut wurde; Verweise ohne
// Endung blieben stehen. Das Journal auf der Seite «Workflow-Läufe»
// (src/renderer/modules/workflows/workflow-laeufe-spalten.js) nennt es am Punkt
// des Schritts, und der Hinweis der Statusleiste
// (workflow-hinweis-ohne-index.js) trägt den deutschen Satz. Echt sind
// Sprachdatei und Aufbau der Journal-Zeile; der Weg bis zur Journal-Angabe
// steht in test/unit/bild-umbenennen-index-im-aufbau.test.js.
import { describe, it, expect, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

const showStatusbarHint = vi.fn();
vi.mock('../../../src/renderer/modules/views/views.js', async (orig) => ({
  ...(await orig()),
  showStatusbarHint: (...a) => showStatusbarHint(...a),
}));
vi.mock('../../../src/renderer/modules/workflows/workflow-window.js', () => ({
  flushPendingBuffers: async () => {},
}));

const i18n = await import('../../../src/renderer/i18n.js');
const { t } = i18n;
const { begleitFehlerMeldung } =
  await import('../../../src/renderer/modules/views/rename-companion.js');
const { linkFehlerText, nachzugHinweis } =
  await import('../../../src/renderer/modules/views/link-update-fehler.js');
await i18n.loadTranslations('de');
const { journalAufklapper } =
  await import('../../../src/renderer/modules/workflows/workflow-laeufe-spalten.js');
const { vermerkeOhneIndex } =
  await import('../../../src/renderer/modules/workflows/workflow-hinweis-ohne-index.js');

function journalTexte(journal) {
  const zelle = document.createElement('td');
  const w = { lastRun: { at: '2026-12-23T16:00:00Z', status: 'ok', journal } };
  const zeile = journalAufklapper(zelle, w, 7);
  return [...zeile.querySelectorAll('li')].map((e) => e.textContent);
}

// 4T-003456: Dokumente, deren Verweise stehen blieben, weil sie nicht in UTF-8
// vorliegen, nennen Workflow, Journal, Buch und Umbenennen mit Name und Grund.
const FAILED = [
  { path: 'C:/B/Alt.md', error: 'keinUtf8', code: 'keinUtf8' },
  { path: 'C:/B/Belegt.md', error: 'busy', code: 'busy' },
  { path: 'C:/B/Zwei.md', error: 'keinUtf8', code: 'keinUtf8' },
];
const NICHT_UTF8 =
  'Links in 2 Datei(en) sind nicht angepasst, weil die Dateien nicht in UTF-8 vorliegen; zuerst in «Alt.md».';

describe('Dokumente ohne UTF-8 werden genannt (4T-003456)', () => {
  it('Workflow: Statusleiste und Journal', () => {
    showStatusbarHint.mockClear();
    const zeilen = [{ line: 5, command: 'move', path: 'P/neu.md' }];
    vermerkeOhneIndex(zeilen, {
      ok: true,
      line: 5,
      keyword: 'move',
      effect: { kind: 'moved', paths: ['P/neu.md'], linkUpdate: { updated: [], failed: FAILED } },
    });
    expect(showStatusbarHint).toHaveBeenCalledWith(null, { text: NICHT_UTF8, duration: 8000 });
    expect(journalTexte(zeilen)).toEqual([
      'Zeile 5: move – P/neu.md (Links in 2 Datei(en) nicht angepasst, weil die Dateien nicht in UTF-8 vorliegen; zuerst in «Alt.md»)',
    ]);
  });

  it('Umbenennen eines geteilten Dokuments: die Meldung nennt den Teil und den Ausweg', () => {
    const { text } = begleitFehlerMeldung('partNotUtf8', {
      ausgelassen: [{ pfad: 'C:/B/Alt•part-00002.md', grund: 'keinUtf8' }],
    });
    expect(text).toContain('Alt•part-00002.md');
    expect(text).toMatch(/UTF-8.*nichts umbenannt/);
  });

  it('Bericht: der Grund steht bei der Datei', () => {
    expect(linkFehlerText(FAILED[0], t)).toMatch(/nicht in UTF-8/);
    expect(nachzugHinweis({ updated: [], failed: [FAILED[1]] }, t)).toBeNull();
  });
});

describe('Journal und Hinweis nennen übersprungene Dokumente (4T-003402)', () => {
  it('der Punkt des Schritts nennt Zahl und erstes Dokument', () => {
    expect(
      journalTexte([
        {
          line: 5,
          command: 'rename',
          path: 'P/neu.png',
          ohneIndex: { anzahl: 2, name: 'Notiz.md' },
        },
        { line: 6, command: 'create', path: 'Neu.md' },
      ]),
    ).toEqual([
      'Zeile 5: rename – P/neu.png (Links ohne Dateiendung in 2 Datei(en) nicht angepasst, weil nicht feststand, worauf sie zeigen; zuerst in «Notiz.md»)',
      'Zeile 6: create – Neu.md',
    ]);
  });

  it('ohne übersprungene Dokumente bleibt der Punkt wie bisher', () => {
    expect(journalTexte([{ line: 5, command: 'rename', path: 'P/neu.png' }])).toEqual([
      'Zeile 5: rename – P/neu.png',
    ]);
  });

  it('der Hinweis der Statusleiste trägt den Satz des Berichts', () => {
    showStatusbarHint.mockClear();
    const zeilen = [{ line: 5, command: 'rename', path: 'C:/B/P/neu.png' }];
    vermerkeOhneIndex(zeilen, {
      ok: true,
      line: 5,
      keyword: 'rename',
      effect: {
        kind: 'renamed',
        paths: ['C:/B/P/neu.png'],
        linkUpdate: { updated: [], failed: [], ohneIndex: { anzahl: 2, erstes: 'C:/B/Notiz.md' } },
      },
    });
    expect(showStatusbarHint).toHaveBeenCalledWith(null, {
      text: 'Links ohne Dateiendung in 2 Datei(en) sind nicht angepasst, weil nicht feststand, worauf sie zeigen; zuerst in «Notiz.md». Bitte dort von Hand prüfen.',
      duration: 8000,
    });
  });
});
