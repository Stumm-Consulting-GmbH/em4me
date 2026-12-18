// @vitest-environment jsdom
// 4T-002639 (Epic 3E-000268, Story 4S-001210 AK4, AK5): Das Ausgeben einer
// Datentabelle als CSV-Datei hängt an der Erweiterung der Datentabelle und
// nicht an «Datenbank» (F11 A), je Zusage einzeln nachgewiesen (Muster
// `db-austausch-aus-zustand.test.js`):
//
//   1. Das Kommando gehört zur Erweiterung `perspective-datatable` und fehlt
//      in deren Aus-Zustand (Registry, `disabledCommandIdSet`); dort zeigt es
//      keinen Dialog und fragt nichts an.
//   2. Bei ausgeschalteter «Datenbank» bleibt es erreichbar: Es fragt die
//      Vorgabe an und zeigt den Dialog, und der Kanal des Haupt-Prozesses
//      antwortet, weil er kein Tor der Datenbank kennt.
//   3. Außerhalb einer Datentabelle meldet es das in der Statuszeile, ohne
//      Dialog und ohne Anfrage.
//
// **Jede Zusage trägt ihre Gegenprobe:** Im An-Zustand geschieht am selben
// Aufbau das Gegenteil, sonst bewiese der Aus-Fall nichts.
import { describe, it, expect, beforeEach } from 'vitest';
import { EditorState } from '@codemirror/state';
import './renderer/api-stub.js';
import { disabledCommandIdSet } from '../../src/shared/extensions/extensions-core.js';
import { extensionById } from '../../src/shared/extensions/extensions.js';
import { registerDatatableCsvExportIpc } from '../../src/main/ipc/datatable-csv-export.js';

const anfragen = [];
function mitschreiben(name, antwort) {
  window.api[name] = async (params) => {
    anfragen.push(name);
    return typeof antwort === 'function' ? antwort(params) : antwort;
  };
}
mitschreiben('datatableCsvVorgabe', { status: 'ready', trennzeichen: ';' });
mitschreiben('datatableExportCsv', { ok: false, canceled: true });
window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};

const { state } = await import('../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../src/renderer/modules/editor/editor.js');
const { commandHandlers } = await import('../../src/renderer/modules/app/app-commands.js');
const lebenszyklus = await import('../../src/renderer/modules/extensions/extension-lifecycle.js');

const DOKUMENT = [
  'Vorher',
  '',
  '```perspective-datatable',
  'columns: Name:text, Betrag:number',
  '| Anna | 5 |',
  '```',
  '',
  'Nachher',
].join('\n');

// Spalte 0 mit einem Editor-Zustand, die Schreibmarke in Zeile `zeile`.
function spalte(zeile) {
  const doc = EditorState.create({ doc: DOKUMENT }).doc;
  const anker = doc.line(zeile).from;
  paneEditors[0] = { state: EditorState.create({ doc: DOKUMENT, selection: { anchor: anker } }) };
  state.panes[0].tabs = [{ path: 'C:/Bereich/Haushalt.md', viewMode: 'split' }];
  state.panes[0].activeIndex = 0;
  state.activePaneIndex = 0;
}

async function auslaufen() {
  for (let i = 0; i < 4; i++) await new Promise((fertig) => setTimeout(fertig, 0));
}

function raeumeAuf() {
  for (const modal of document.querySelectorAll('.db-csv-export-modal')) modal.remove();
}

beforeEach(() => {
  raeumeAuf();
  lebenszyklus.resetExtensionStateForTests();
  anfragen.length = 0;
});

describe('Datentabelle als CSV: das Kommando hängt an der Datentabelle (4T-002639)', () => {
  it('gehört zur Erweiterung perspective-datatable und nicht zu «Datenbank»', () => {
    expect(extensionById('perspective-datatable').commands).toContain('datatable.exportCsv');
    expect(extensionById('database').commands).not.toContain('datatable.exportCsv');
    expect(disabledCommandIdSet(['perspective-datatable']).has('datatable.exportCsv')).toBe(true);
    expect(disabledCommandIdSet(['database']).has('datatable.exportCsv')).toBe(false);
    expect(disabledCommandIdSet([]).has('datatable.exportCsv')).toBe(false);
  });

  it('im Aus-Zustand der Datentabelle kein Dialog und keine Anfrage', async () => {
    // Gegenprobe: eingeschaltet fragt es die Vorgabe an und zeigt den Dialog.
    spalte(4);
    commandHandlers['datatable.exportCsv']();
    await auslaufen();
    expect(anfragen).toEqual(['datatableCsvVorgabe']);
    expect(document.querySelectorAll('.db-csv-export-modal')).toHaveLength(1);
    raeumeAuf();
    anfragen.length = 0;

    await lebenszyklus.applyExtensionsState(['perspective-datatable'], { persist: false });
    commandHandlers['datatable.exportCsv']();
    await auslaufen();
    expect(anfragen).toEqual([]);
    expect(document.querySelectorAll('.db-csv-export-modal')).toHaveLength(0);
  });

  it('bei ausgeschalteter «Datenbank» erreichbar, mit Dialog ohne Tabellen-Wahl', async () => {
    await lebenszyklus.applyExtensionsState(['database'], { persist: false });
    spalte(5);
    commandHandlers['datatable.exportCsv']();
    await auslaufen();
    expect(anfragen).toEqual(['datatableCsvVorgabe']);
    expect(document.querySelectorAll('.db-csv-export-modal')).toHaveLength(1);
    expect(document.querySelectorAll('.db-csv-export-table')).toHaveLength(0);
    // Ohne geladene Sprachdatei zeigt der Dialog den Schlüssel: der Titel der
    // Datentabelle, nicht der der Datenbank.
    expect(document.querySelector('.db-csv-export-modal h2').textContent).toBe(
      'datatable.csvExport.title',
    );
  });

  it('der Kanal antwortet ohne Tor der Datenbank', async () => {
    const kanaele = new Map();
    registerDatatableCsvExportIpc((kanal, fn) => kanaele.set(kanal, fn), {
      app: { getSystemLocale: () => 'de-DE' },
      dialog: { showSaveDialog: async () => ({ canceled: true }) },
      senderWindow: () => null,
      tForWindow: (_w, key) => key,
      MAX_EMBED_BYTES: 1024,
      leseListentrennzeichen: () => null,
    });
    expect(await kanaele.get('datatable:csvVorgabe')({})).toEqual({
      status: 'ready',
      trennzeichen: ';',
    });
    const antwort = await kanaele.get('datatable:exportCsv')(
      {},
      {
        zeilen: [['Name'], ['Anna']],
        typen: ['text'],
        name: 'Haushalt.csv',
        trennzeichen: ';',
        schutz: true,
      },
    );
    expect(antwort).toEqual({ ok: false, canceled: true });
  });

  it('außerhalb einer Datentabelle eine Meldung, kein Dialog und keine Anfrage', async () => {
    // Gegenprobe steht im zweiten Fall: in der Datentabelle fragt es an.
    const hinweis = document.getElementById('statusbar-hint');
    hinweis.textContent = '';
    spalte(1);
    commandHandlers['datatable.exportCsv']();
    await auslaufen();
    expect(anfragen).toEqual([]);
    expect(document.querySelectorAll('.db-csv-export-modal')).toHaveLength(0);
    // 4T-002688: Die Meldung selbst steht in der Statuszeile; ohne geladene
    // Sprachdatei zeigt sie ihren Schlüssel.
    expect(hinweis.textContent).toBe('datatable.csvExport.noTable');
  });
});
