// @vitest-environment jsdom
// 4T-002889 (Review Runde 1, Nr. 2 und Nr. 7): Der Teil des Wurzel-Schutzes,
// der im Anzeige-Prozess liegt (src/renderer/modules/workflows/workflow-start.js).
//
// - T17b, Teil Oberfläche: Nach dem Umräumen der Wurzel (`rename . <Ziel>
//   allow-root`) wird der Stand des Laufs am neuen Ort der Workflow-Datei
//   geschrieben; nach dem Löschen der Wurzel (`delete . allow-root`) entfällt
//   er. Groß- und Kleinschreibung zählt dabei nach der Plattform.
// - T17b, Rückfrage: Die eine Bestätigung vor dem ersten Schritt nennt den
//   Bereich im fertigen Satz beim Namen.
// - T17c: «Nein» auf diese Rückfrage lässt keinen Schritt laufen, schließt
//   keinen Reiter und fragt kein Recht ab.
//
// Echt sind der Start, der Ablauf-Kern, die Bestätigung des Workflow-Fensters
// (`bestaetigeLoeschZiele`) und die deutschen Texte. Ersetzt sind der Dialog
// (schreibt mit und antwortet nach Vorgabe), die Brücke zum Hauptprozess
// (`workflowStep` liefert die Wirkung, wie die Schritt-Module sie bilden;
// diese prüft `test/unit/eingriffs-schutz-wurzel.test.js`), das Schließen der Reiter
// vor `delete` und die Statusleiste.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

vi.mock('../../../src/renderer/modules/extensions/extension-lifecycle.js', () => ({
  isExtensionActive: () => true,
}));
vi.mock('../../../src/renderer/modules/templates.js', () => ({
  collectAnswers: async () => ({}),
  folderDisplayFor: () => '',
  templateDocumentContext: () => ({ file: '', area: 'Bereich' }),
}));
const showStatusbarHint = vi.fn();
vi.mock('../../../src/renderer/modules/views/views.js', async (importOriginal) => ({
  ...(await importOriginal()),
  scheduleAutoSave: () => {},
  showStatusbarHint: (...a) => showStatusbarHint(...a),
}));
vi.mock('../../../src/renderer/modules/editor/editor.js', async (importOriginal) => ({
  ...(await importOriginal()),
  updateWindowTitle: () => {},
}));
// Der Dialog der Bestätigung: schreibt mit und antwortet nach `dialogAntwort`.
const dialoge = [];
let dialogAntwort = true;
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', async (importOriginal) => ({
  ...(await importOriginal()),
  showLinkPreviewDialog: async (opts) => {
    dialoge.push(opts);
    return dialogAntwort;
  },
}));
// Die echte Bestätigung; ersetzt sind nur die Handgriffe an Reitern und Puffern.
const schliesseVorDemLoeschen = vi.fn(async () => true);
vi.mock('../../../src/renderer/modules/workflows/workflow-window.js', async (importOriginal) => ({
  ...(await importOriginal()),
  schliesseVorDemLoeschen: (...a) => schliesseVorDemLoeschen(...a),
  flushPendingBuffers: async () => {},
}));
vi.mock('../../../src/renderer/modules/workflows/workflow-folder-list.js', () => ({
  getWorkflowFolderList: async () => ({ workflows: [] }),
}));

const schritte = [];
const laeufe = [];
const rechtsAbfragen = [];
let wirkung = () => ({});
Object.assign(window.api, {
  dirname: (p) => p.slice(0, Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'))),
  workflowStep: async (pfad, step) => {
    schritte.push(`${step.keyword}:${step.args[0]}`);
    return { ok: true, line: step.line, keyword: step.keyword, effect: wirkung(step) };
  },
  workflowRecordRun: async (pfad, run) => {
    laeufe.push({ pfad, run });
    return { ok: true };
  },
  areaEingriffPruefen: async (pfad) => {
    rechtsAbfragen.push(pfad);
    return { ok: true };
  },
});

const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { setPlatformForTests } = await import('../../../src/shared/platform.js');
const { starteWorkflow } =
  await import('../../../src/renderer/modules/workflows/workflow-start.js');

const W = (...zeilen) =>
  ['---', 'workflow: true', 'name: A', '---', '', '```workflow', ...zeilen, '```', ''].join('\n');
const hinweisTexte = () => showStatusbarHint.mock.calls.map((c) => c[1] && c[1].text);

// Die Wirkung des Hauptprozesses nach `rename . Alt allow-root` (Form aus
// `wurzelUmraeumen` in src/main/workflows/workflow-file-steps.js).
const umgeraeumt = (root, newRoot) => () => ({
  kind: 'renamed',
  paths: [],
  areaEnd: { kind: 'areaContentMoved', area: 'Bereich', target: 'Alt', root, newRoot },
});
// Die Wirkung nach `delete . allow-root` (Form aus workflow-maintenance-steps.js).
const geloescht = (root) => () => ({
  kind: 'trashed',
  paths: [],
  areaEnd: { kind: 'areaTrashed', area: 'Bereich', root },
});

beforeEach(() => {
  schritte.length = 0;
  laeufe.length = 0;
  rechtsAbfragen.length = 0;
  dialoge.length = 0;
  dialogAntwort = true;
  wirkung = () => ({});
  showStatusbarHint.mockReset();
  schliesseVorDemLoeschen.mockClear();
  state.areaPath = 'C:/b/Bereich';
  setPlatformForTests('win32');
});
afterEach(() => {
  setPlatformForTests(undefined);
});

describe('Stand des Laufs nach dem Ende an der Wurzel (4T-002889, T17b)', () => {
  it('nach dem Umräumen steht er am neuen Ort der Workflow-Datei, kein folgender Schritt läuft', async () => {
    wirkung = umgeraeumt('C:\\b\\Bereich', 'C:\\b\\Bereich\\Alt');
    const ok = await starteWorkflow({
      path: 'C:/b/Bereich/Workflows/A.md',
      text: W('rename "." "Alt" allow-root', 'create "Neu.md"'),
    });
    expect(ok).toBe(false);
    expect(schritte).toEqual(['rename:.']);
    expect(laeufe).toEqual([
      {
        pfad: 'C:/b/Bereich/Alt/Workflows/A.md',
        run: { status: 'stopped', line: 7, startedAt: expect.any(Number), journal: [] },
      },
    ]);
    expect(hinweisTexte()).toEqual([
      'Der Inhalt des Bereichs ‹Bereich› liegt jetzt im Unterordner ‹Alt›; der Workflow endet hier.',
    ]);
  });

  it('die Schreibweise der Workflow-Datei bleibt erhalten (Rückstriche, abweichende Großschreibung unter Windows)', async () => {
    wirkung = umgeraeumt('C:/b/Bereich', 'C:/b/Bereich/Alt');
    await starteWorkflow({
      path: 'c:\\B\\bereich\\Workflows\\A.md',
      text: W('rename "." "Alt" allow-root'),
    });
    expect(laeufe.map((l) => l.pfad)).toEqual(['C:\\b\\Bereich\\Alt\\Workflows\\A.md']);
  });

  it('unter Linux zählt die Großschreibung: ein anders geschriebener Pfad ist nicht unter der Wurzel', async () => {
    setPlatformForTests('linux');
    state.areaPath = '/home/b/Bereich';
    wirkung = umgeraeumt('/home/b/Bereich', '/home/b/Bereich/Alt');
    await starteWorkflow({
      path: '/home/b/bereich/Workflows/A.md',
      text: W('rename "." "Alt" allow-root'),
    });
    expect(laeufe.map((l) => l.pfad)).toEqual(['/home/b/bereich/Workflows/A.md']);
    laeufe.length = 0;
    await starteWorkflow({
      path: '/home/b/Bereich/Workflows/A.md',
      text: W('rename "." "Alt" allow-root'),
    });
    expect(laeufe.map((l) => l.pfad)).toEqual(['/home/b/Bereich/Alt/Workflows/A.md']);
  });

  it('nach dem Löschen der Wurzel entfällt er ohne Fehler-Eintrag; der Lauf endet mit der Meldung', async () => {
    wirkung = geloescht('C:\\b\\Bereich');
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const ok = await starteWorkflow({
        path: 'C:/b/Bereich/Workflows/A.md',
        text: W('delete "." allow-root', 'create "Neu.md"'),
      });
      expect(ok).toBe(false);
      expect(schritte).toEqual(['delete:.']);
      expect(laeufe).toEqual([]);
      expect(warnung).not.toHaveBeenCalled();
      expect(hinweisTexte()).toEqual([
        'Der Bereich ‹Bereich› liegt im Papierkorb; der Workflow endet hier.',
      ]);
    } finally {
      warnung.mockRestore();
    }
  });
});

describe('Rückfrage vor dem Löschen der Wurzel (4T-002889, T17b und T17c)', () => {
  const SATZ =
    'Der ganze Bereich ‹Bereich› geht mit allen Dateien in den Papierkorb. Ungespeicherte Änderungen geöffneter Dokumente lassen sich danach an diesem Ort nicht mehr speichern.';

  it('nennt den Bereich im fertigen Satz beim Namen, vor dem ersten Schritt', async () => {
    wirkung = geloescht('C:\\b\\Bereich');
    await starteWorkflow({
      path: 'C:/b/Bereich/Workflows/A.md',
      text: W('delete "." allow-root'),
    });
    expect(dialoge).toHaveLength(1);
    expect(dialoge[0].title).toBe('Workflow ‹A›: in den Papierkorb legen?');
    expect(schritte).toEqual(['delete:.']);
  });

  // 4T-003020 (AK1, AK2): Geht allein der Bereich, ist sein Satz die ganze
  // Auskunft. Am Stand vor der Behebung rot: Die Liste trug den Satz und eine
  // Zeile «.», die Zusammenfassung zählte beide «samt Begleitdateien (2)».
  it('allein der Bereich: Satz als Auskunft, keine Zeile «.», keine Zählung', async () => {
    await starteWorkflow({
      path: 'C:/b/Bereich/Workflows/A.md',
      text: W('delete "." allow-root'),
    });
    expect(dialoge).toHaveLength(1);
    expect(dialoge[0].summary).toBe(SATZ);
    expect(dialoge[0].sections).toEqual([]);
    expect(JSON.stringify(dialoge[0])).not.toContain('Begleitdateien');
  });

  it('die Wurzel in anderer Schreibweise («./») gilt ebenso als der Bereich', async () => {
    await starteWorkflow({
      path: 'C:/b/Bereich/Workflows/A.md',
      text: W('delete "./" allow-root'),
    });
    expect(dialoge[0].summary).toBe(SATZ);
    expect(dialoge[0].sections).toEqual([]);
  });

  it('Bereich und weitere Ziele: Satz als Fließtext-Zeile, gezählt werden nur die Pfade', async () => {
    await starteWorkflow({
      path: 'C:/b/Bereich/Workflows/A.md',
      text: W('delete "Alt.md"', 'delete "." allow-root'),
    });
    expect(dialoge[0].summary).toBe(
      'Dieser Lauf legt Folgendes samt Begleitdateien in den Papierkorb (1):',
    );
    expect(dialoge[0].sections[0].rows).toEqual([{ text: SATZ, satz: true }, { text: 'Alt.md' }]);
  });

  it('ohne allow-root und unterhalb der Wurzel kein Satz zum Bereich', async () => {
    await starteWorkflow({
      path: 'C:/b/Bereich/Workflows/A.md',
      text: W('delete "Alt.md" allow-root'),
    });
    expect(dialoge[0].sections[0].rows).toEqual([{ text: 'Alt.md' }]);
  });

  it('T17c: «Nein» lässt keinen Schritt laufen, schließt keinen Reiter und verbucht canceled', async () => {
    dialogAntwort = false;
    wirkung = geloescht('C:\\b\\Bereich');
    const ok = await starteWorkflow({
      path: 'C:/b/Bereich/Workflows/A.md',
      text: W('delete "." allow-root', 'create "Neu.md"'),
    });
    expect(ok).toBe(false);
    expect(dialoge[0].summary).toBe(SATZ);
    expect(schritte).toEqual([]);
    expect(rechtsAbfragen).toEqual([]);
    expect(schliesseVorDemLoeschen).not.toHaveBeenCalled();
    expect(showStatusbarHint).not.toHaveBeenCalled();
    expect(laeufe).toEqual([
      {
        pfad: 'C:/b/Bereich/Workflows/A.md',
        run: { status: 'canceled', startedAt: expect.any(Number) },
      },
    ]);
  });
});
