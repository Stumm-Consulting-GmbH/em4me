// @vitest-environment jsdom
// 4T-003181 (Epic 3E-000492, Story 4S-000846): «Speichern unter» bei einem
// geteilten Dokument, dem ein Teil fehlt, auf der Seite des Reiters.
//
// Zwei Lagen sehen am Reiter gleich aus (`readOnly` samt `fehlendeTeile`) und
// brauchen Verschiedenes. Lage 1: Der Teil fehlte schon beim Laden, der Text im
// Reiter hat eine Lücke, «Speichern unter» darf ihn nicht als ganzes Dokument
// ausgeben. Lage 2: Der Teil verschwand nach dem vollständigen Laden, der Reiter
// hält den einzigen vollständigen Text, «Speichern unter» ist die Rettung.
//
// Nachtrag vom 2026-12-23 (Fälle am Ende der Datei): Eine Eingabe, während der
// Hauptprozess ein geteiltes Dokument schreibt, bleibt im Reiter. Die Antwort
// trägt dann den geschriebenen Text, der sich vom Reiter nur in der
// Zuordnungs-Zeile unterscheidet; sie ersetzte den inzwischen neueren Text.
//
// 4T-003448 (Block «Eingabe während der Umstellung»): dieselbe Frage nach dem
// Schreiben, solange die Datei-Beobachtung auf den neuen Pfad umstellt.
//
// Echt sind save-export.js, views.js, tabs.js, pane-render.js,
// sitzungs-wiederherstellung.js und der Editor der Spalte; nachgebildet ist der
// Hauptprozess über `window.api` (Vorbild speichern-belegt-reiter.test.js).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));

// Spalten-Markup, so weit Aktivieren und Schließen es anfassen.
for (const paneIdx of [0, 1]) {
  document.querySelector(`.pane-group[data-pane="${paneIdx}"]`).innerHTML = `
    <div class="tabbar"></div>
    <div class="content view-split">
      <section class="pane pane-source"><div class="pane-source-editor"></div></section>
      <section class="pane pane-rendered"><article class="markdown-body"></article></section>
      <section class="pane pane-system"></section>
      <section class="pane pane-mindmap"></section>
    </div>
  `;
}
document.body.insertAdjacentHTML(
  'beforeend',
  '<button id="btn-wrap"></button><button id="btn-numbers"></button>',
);

const PFAD = 'C:\\Bereich\\Gross.md';
const KOPIE = 'C:\\Bereich\\Gerettet.md';
const VOLL = '# Gross\n\n## Eins\n\n## Zwei\n\n## Drei\n';
const MIT_LUECKE = '# Gross\n\n## Eins\n\n## Drei\n';
const LAGE_1 = {
  ok: true,
  path: PFAD,
  content: MIT_LUECKE,
  nurLesen: 'partsMissing',
  fehlend: [2],
};
const LAGE_2 = { ok: false, reason: 'partsMissing', fehlend: [2] };

let leseAntwort;
let speicherAntwort;
let aufrufeUnter;
// Nachtrag vom 2026-12-23: Antwort des Hauptprozesses je Fall, gesetzt im Fall.
let unterAntwort;
let speichernAntwort;
// 4T-003448: läuft, sobald die Beobachtung die neue Datei liest.
let beimUmstellen;

Object.assign(window.api, {
  reportMenuState: () => {},
  reportPanes: () => {},
  renderMarkdown: () => '',
  getFileTimes: async () => ({ birthtimeMs: 0 }),
  unwatchFile: async () => {},
  pushRecent: () => {},
  clearIndexOverlay: async () => {},
  saveDrafts: async () => {},
  calendarGetConfig: async () => ({ ok: false }),
  readFile: async (pfad) => {
    if (pfad !== KOPIE) return leseAntwort;
    if (beimUmstellen) await beimUmstellen();
    return { ok: true, path: KOPIE, content: VOLL };
  },
  saveFile: async (pfad, inhalt) => (speichernAntwort ? speichernAntwort(inhalt) : speicherAntwort),
  saveFileAs: async (pfad, inhalt) => {
    aufrufeUnter.push({ pfad, inhalt });
    return unterAntwort ? unterAntwort(inhalt) : { ok: true, path: KOPIE };
  },
  showSaveError: async () => {},
  // Die Ausgabe als portables Markdown wandelt den Text vorher um; hier genügt
  // er unverändert.
  convertMarkdownPortable: (text) => text,
});

const { loadTranslations } = await import('../../../src/renderer/i18n.js');
await loadTranslations('de');
const { state, createTab, createEmptyPane, getEditorViewDefaults } =
  await import('../../../src/renderer/modules/app/app-state.js');
const { saveTab, saveTabAs, exportCurrentTabAsPortable } =
  await import('../../../src/renderer/modules/views/save-export.js');
const { performAutoSave } = await import('../../../src/renderer/modules/views/views.js');
const { reloadFile, renderPaneContent } =
  await import('../../../src/renderer/modules/views/pane-render.js');
const { openInPane, closeTab, activateTab } =
  await import('../../../src/renderer/modules/tabs/tabs.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { readPartLine, writePartLine } = await import('../../../src/shared/document-parts.js');
const { restorePanes } =
  await import('../../../src/renderer/modules/app/sitzungs-wiederherstellung.js');

const hinweis = () => document.getElementById('statusbar-hint').textContent;
const reiter = () => state.panes[0].tabs[0];

// Ein vollständig geladener Reiter, aktiv in Spalte 0.
function oeffneVollstaendig() {
  const tab = createTab(PFAD, VOLL, { viewMode: 'rendered' });
  state.panes[0].tabs = [tab];
  state.panes[0].activeIndex = 0;
  return tab;
}

beforeEach(() => {
  leseAntwort = LAGE_1;
  speicherAntwort = LAGE_2;
  aufrufeUnter = [];
  unterAntwort = null;
  speichernAntwort = null;
  beimUmstellen = null;
  state.autoSave = false;
  state.panes = [createEmptyPane()];
  state.activePaneIndex = 0;
  document.getElementById('statusbar-hint').textContent = '';
});

afterEach(async () => {
  state.autoSave = false;
  while (state.panes[0] && state.panes[0].tabs.length > 0) {
    await closeTab(0, 0, { skipDirtyCheck: true });
  }
});

describe('«Speichern unter» bei fehlendem Teil (4T-003181)', () => {
  describe('AK3: der Teil fehlte schon beim Laden', () => {
    const wege = [
      ['beim Öffnen', () => openInPane(0, [PFAD])],
      [
        'beim Wiederherstellen der Sitzung',
        () => restorePanes([{ paths: [PFAD], activeIndex: 0, tabSettings: [{}] }]),
      ],
      [
        'beim Neuladen',
        async () => {
          oeffneVollstaendig();
          await reloadFile(PFAD);
        },
      ],
    ];

    it.each(wege)('%s: es wird nichts geschrieben, der Teil wird benannt', async (_n, lade) => {
      await lade();
      expect(reiter()).toMatchObject({ content: MIT_LUECKE, readOnly: true, fehlendeTeile: [2] });
      document.getElementById('statusbar-hint').textContent = '';

      const ergebnis = await saveTabAs(0, 0);

      expect(aufrufeUnter).toEqual([]);
      expect(ergebnis).toBe(false);
      expect(hinweis()).toContain('Teil 2 fehlt');
    });
  });

  describe('AK4: der Teil verschwand nach dem vollständigen Laden', () => {
    const wege = [
      ['von Hand', async () => expect(await saveTab(0, 0)).toBe(false)],
      [
        'im Hintergrund',
        async () => {
          state.autoSave = true;
          await performAutoSave();
          state.autoSave = false;
        },
      ],
    ];
    const geaendert = `${VOLL}Nachtrag\n`;

    // Hält fest, was schon heute gilt und bleiben muss.
    it.each(wege)('Speichern %s abgewiesen: der ganze Text geht hinaus', async (_n, speichere) => {
      const tab = oeffneVollstaendig();
      tab.content = geaendert;
      tab.dirty = true;
      await speichere();
      expect(tab).toMatchObject({ readOnly: true, fehlendeTeile: [2] });

      expect(await saveTabAs(0, 0)).toBe(true);

      expect(aufrufeUnter).toEqual([{ pfad: PFAD, inhalt: geaendert }]);
      expect(tab.path).toBe(KOPIE);
    });

    it.each(wege)(
      'Speichern %s abgewiesen: der Reiter der Kopie ist danach schreibfähig',
      async (_n, speichere) => {
        const tab = oeffneVollstaendig();
        tab.content = geaendert;
        tab.dirty = true;
        await speichere();
        expect(await saveTabAs(0, 0)).toBe(true);

        expect({ readOnly: !!tab.readOnly, fehlendeTeile: tab.fehlendeTeile || null }).toEqual({
          readOnly: false,
          fehlendeTeile: null,
        });
      },
    );
  });

  // Die Ausgabe als portables Markdown ist eine neue Datei wie «Speichern unter»
  // und folgt derselben Regel (Zweitblick, Runde 1, Befund H3).
  describe('Ausgabe als portables Markdown', () => {
    it('der Teil fehlte schon beim Laden: es wird nichts geschrieben, der Teil wird benannt', async () => {
      await openInPane(0, [PFAD]);
      expect(reiter()).toMatchObject({ content: MIT_LUECKE, textUnvollstaendig: true });
      document.getElementById('statusbar-hint').textContent = '';

      const ergebnis = await exportCurrentTabAsPortable();

      expect(aufrufeUnter).toEqual([]);
      expect(ergebnis).toBe(false);
      expect(hinweis()).toContain('Teil 2 fehlt');
    });

    it('der Teil verschwand nach dem vollständigen Laden: der ganze Text geht hinaus', async () => {
      const tab = oeffneVollstaendig();
      expect(await saveTab(0, 0)).toBe(false);
      expect(tab).toMatchObject({ readOnly: true, fehlendeTeile: [2] });

      expect(await exportCurrentTabAsPortable()).toBe(true);

      expect(aufrufeUnter).toEqual([{ pfad: 'C:\\Bereich\\Gross-portable.md', inhalt: VOLL }]);
    });
  });

  // Gegenprobe: «nur lesen» allein ist kein Grund zur Sperre; hier fehlt nichts,
  // der Anwender hat die Teilung abgelehnt.
  it('abgelehnte Teilung: «Speichern unter» bleibt möglich', async () => {
    const tab = oeffneVollstaendig();
    tab.readOnly = true;

    expect(await saveTabAs(0, 0)).toBe(true);

    expect(aufrufeUnter).toEqual([{ pfad: PFAD, inhalt: VOLL }]);
  });
});

// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 122): Eine
// Datei, die nur wie ein Teil heißt, wird am Bildschirm genannt, mit Ausweg.
describe('Hinweis auf ausgelassene Dateien', () => {
  const NAME = 'Gross•part-00003.md';
  const fremd = (index, name = NAME) => ({
    pfad: `C:\\Bereich\\${name}`,
    index,
    grund: 'ohneZuordnung',
    zeile: `doc-part: v1|${index}|Gross`,
  });
  const LETZTE = { ok: true, path: PFAD, content: VOLL, ausgelassen: [fremd(3)] };
  const MITTLERE = { ...LAGE_1, fehlend: [3], ausgelassen: [fremd(3)] };
  const LADE = [
    ['Öffnen', () => openInPane(0, [PFAD])],
    ['Start', () => restorePanes([{ paths: [PFAD], activeIndex: 0, tabSettings: [{}] }])],
  ];

  it.each(LADE)('%s, letzte Datei: Name und beide Auswege, bearbeitbar', async (_n, lade) => {
    leseAntwort = LETZTE;
    await lade();
    expect(reiter()).toMatchObject({ readOnly: false, content: VOLL });
    expect(hinweis()).toContain(`'${NAME}'`);
    expect(hinweis()).toContain('im Dateimanager um oder verschieben Sie sie');
    expect(hinweis()).toContain('doc-part: v1|3|Gross');
    expect(hinweis()).not.toMatch(/nur lesbar|\{\w+\}/);
  });

  it.each(LADE)('%s, mittlere Datei: nur lesbar, nicht «Teil fehlt»', async (_n, lade) => {
    leseAntwort = MITTLERE;
    await lade();
    expect(reiter().readOnly).toBe(true);
    expect(hinweis()).toContain(`'${NAME}'`);
    expect(hinweis()).toContain('nur lesbar');
    expect(hinweis()).not.toMatch(/fehlt|\{\w+\}/);
    // Auch ein Speichern von Hand nennt sie wieder.
    document.getElementById('statusbar-hint').textContent = '';
    expect(await saveTab(0, 0)).toBe(false);
    expect(hinweis()).toContain(`'${NAME}'`);
  });

  it('mehrere Dateien und ein wirklich fehlender Teil werden alle genannt', async () => {
    const zweite = 'Gross•part-00005.md';
    leseAntwort = { ...LAGE_1, fehlend: [2, 3], ausgelassen: [fremd(3), fremd(5, zweite)] };
    await openInPane(0, [PFAD]);
    expect(hinweis()).toContain('Teil 2 fehlt');
    expect(hinweis()).toContain(`'${NAME}', '${zweite}'`);
  });

  it.each(LADE)('Gegenprobe %s: ein vollständiges Dokument zeigt keinen Hinweis', async (_n, l) => {
    leseAntwort = { ok: true, path: PFAD, content: VOLL };
    await l();
    expect(reiter().content).toBe(VOLL);
    expect(hinweis()).toBe('');
  });

  it('automatisches Speichern zeigt den Satz mit der Datei statt «fehlgeschlagen»', async () => {
    const satz = `Es gibt schon '${NAME}'.`;
    speicherAntwort = { ok: false, code: 'fremde-datei', error: satz, satz };
    const tab = oeffneVollstaendig();
    tab.content = `${VOLL}Nachtrag\n`;
    tab.dirty = true;
    state.autoSave = true;
    await performAutoSave();
    expect(hinweis()).toBe(satz);
    expect(tab).toMatchObject({ dirty: true, content: `${VOLL}Nachtrag\n` });
  });

  it('erste Teilung unterblieben: der Hinweis nennt die Datei', async () => {
    speicherAntwort = { ok: true, hinweis: 'fremde-datei', hinweisDatei: fremd(3).pfad };
    const tab = oeffneVollstaendig();
    tab.content = `${VOLL}Nachtrag\n`;
    tab.dirty = true;
    expect(await saveTab(0, 0)).toBe(true);
    expect(hinweis()).toContain(`'${NAME}'`);
    expect(hinweis()).toContain('ungeteilt');
  });

  it('Umbenennen und Verschieben: die Meldung nennt jede Datei und den Ausweg', async () => {
    const { begleitFehlerMeldung } =
      await import('../../../src/renderer/modules/views/rename-companion.js');
    const { text } = begleitFehlerMeldung('partForeign', { ausgelassen: [fremd(3)] });
    expect(text).toContain(`'${NAME}'`);
    expect(text).toContain('doc-part: v1|3|Gross');
    // Neben einem ungeteilten Dokument hilft die Zeile nicht und fehlt.
    const ungeteilt = [{ ...fremd(3), grund: 'kopfUngeteilt' }];
    expect(begleitFehlerMeldung('partForeign', { ausgelassen: ungeteilt }).text).not.toContain(
      'doc-part',
    );
  });
});

// --- Nachtrag vom 2026-12-23: Eingabe während des Schreibens -----------------
//
// Fehlerbild (Prüfbericht des Fehler-Release 2, Fund 1): Bei «Speichern unter…»
// eines geteilten Dokuments an ein freies Ziel entfernt der Hauptprozess die
// Zuordnungs-Zeile und schickt den geschriebenen Text zurück. Tippte der
// Anwender, während noch geschrieben wurde, ersetzte die Anzeige den Reiter
// durch diesen Text und markierte ihn als gespeichert; die Eingabe stand in
// keiner Datei. Dasselbe beim «Speichern» der ersten Teilung, dort kommt die
// Zeile hinzu. Erwartet ist: Die Eingabe bleibt, nur die Zuordnungs-Zeile
// folgt dem geschriebenen Stand, und der Reiter gilt als ungespeichert.
describe('Eingabe während des Schreibens eines geteilten Dokuments (Nachtrag 2026-12-23)', () => {
  const EINGABE = '\nGetippt während des Schreibens\n';
  const ZUORDNUNG = { index: 1, base: 'Gross' };
  const mitZeile = (text) => writePartLine(text, ZUORDNUNG).text;
  const ohneZeile = (text) => writePartLine(text, null).text;
  const GETEILT = mitZeile(VOLL);
  const ANDERER = 'C:\\Bereich\\Anderer.md';

  // Der Reiter in der Quelltext-Ansicht und ein zweiter daneben; der Editor der
  // Spalte ist der echte und zieht den Text des sichtbaren Reiters nach.
  function oeffneZwei(text, sichtbar) {
    const tab = createTab(PFAD, text, { viewMode: 'source' });
    const anderer = createTab(ANDERER, '# Anderer\n', { viewMode: 'source' });
    state.panes[0].tabs = [tab, anderer];
    state.panes[0].activeIndex = sichtbar ? 0 : 1;
    renderPaneContent(0);
    return tab;
  }

  // Getippt wird am Ende: im sichtbaren Reiter über den Editor, im nicht
  // sichtbaren in den Puffer, wie ihn der Editor beim Verlassen hinterlässt.
  function tippe(tab, text = EINGABE) {
    const pane = state.panes[0];
    const view = paneEditors[0];
    if (pane.tabs[pane.activeIndex] === tab) {
      const ende = view.state.doc.length;
      view.dispatch({ changes: { from: ende, insert: text }, userEvent: 'input.type' });
    } else {
      tab.content += text;
      tab.dirty = true;
    }
  }

  // Was der Anwender tut, während der Hauptprozess schreibt.
  const lagen = [
    ['sichtbarer Reiter', true, (tab) => tippe(tab)],
    ['nicht sichtbarer Reiter', false, (tab) => tippe(tab)],
    [
      'Reiterwechsel nach der Eingabe',
      true,
      (tab) => {
        tippe(tab);
        activateTab(0, 1);
      },
    ],
  ];

  // Der Editor zeigt, sobald der Reiter wieder sichtbar ist, seinen Text.
  function editorText(tab) {
    if (state.panes[0].tabs[state.panes[0].activeIndex] !== tab) activateTab(0, 0);
    return paneEditors[0].state.doc.toString();
  }

  describe('«Speichern unter…» an ein freies Ziel', () => {
    it.each(lagen)('%s: die Eingabe bleibt, der Reiter ist ungespeichert', async (_n, s, tue) => {
      const tab = oeffneZwei(GETEILT, s);
      unterAntwort = async (inhalt) => {
        tue(tab);
        return { ok: true, path: KOPIE, content: ohneZeile(inhalt) };
      };

      expect(await saveTabAs(0, 0)).toBe(true);

      expect(tab.content).toBe(ohneZeile(GETEILT + EINGABE));
      expect(readPartLine(tab.content)).toBeNull();
      expect(tab.dirty).toBe(true);
      expect(tab.originalContent).toBe(ohneZeile(GETEILT));
      expect(editorText(tab)).toBe(tab.content);
    });

    // Gegenprobe: ohne Eingabe wie bisher, Text ohne Zeile und gespeichert.
    it.each([
      ['sichtbarer Reiter', true],
      ['nicht sichtbarer Reiter', false],
    ])('%s ohne Eingabe: Text ohne Zuordnungs-Zeile, gespeichert', async (_n, s) => {
      const tab = oeffneZwei(GETEILT, s);
      unterAntwort = async (inhalt) => ({ ok: true, path: KOPIE, content: ohneZeile(inhalt) });

      expect(await saveTabAs(0, 0)).toBe(true);

      expect(tab.content).toBe(ohneZeile(GETEILT));
      expect(tab.dirty).toBe(false);
      expect(editorText(tab)).toBe(tab.content);
    });
  });

  describe('«Speichern» mit der ersten Teilung', () => {
    it.each(lagen)('%s: die Eingabe bleibt, der Reiter ist ungespeichert', async (_n, s, tue) => {
      const tab = oeffneZwei(VOLL, s);
      // Die Änderung, die das Speichern auslöst.
      tippe(tab, 'Änderung\n');
      const gesendet = tab.content;
      expect(gesendet).toBe(`${VOLL}Änderung\n`);
      speichernAntwort = async (inhalt) => {
        tue(tab);
        return { ok: true, path: PFAD, geteilt: true, content: mitZeile(inhalt) };
      };

      expect(await saveTab(0, 0)).toBe(true);

      expect(tab.content).toBe(mitZeile(gesendet + EINGABE));
      expect(readPartLine(tab.content)).toMatchObject(ZUORDNUNG);
      expect(tab.dirty).toBe(true);
      expect(tab.originalContent).toBe(mitZeile(gesendet));
      expect(editorText(tab)).toBe(tab.content);
    });

    // Gegenprobe: ohne Eingabe wie bisher, Text mit Zeile und gespeichert.
    it('ohne Eingabe: Text mit Zuordnungs-Zeile, gespeichert', async () => {
      const tab = oeffneZwei(VOLL, true);
      speichernAntwort = async (inhalt) => ({
        ok: true,
        path: PFAD,
        geteilt: true,
        content: mitZeile(inhalt),
      });
      tab.dirty = true;

      expect(await saveTab(0, 0)).toBe(true);

      expect(tab.content).toBe(GETEILT);
      expect(tab.dirty).toBe(false);
      expect(editorText(tab)).toBe(GETEILT);
    });
  });
});

// Nachtrag 5 vom 2026-12-23 (Antwort 139): dieselbe Frage bei einem
// ungeteilten Dokument, wenn «Speichern unter…» vor dem Schreiben Werte in den
// Text übernimmt, die Zeitstempel der Automatik oder bei einem Reiter ohne Pfad
// die abweichenden Ansicht-Schalter. Danach setzte die Anzeige den Text vom
// Beginn samt diesen Werten in den Reiter und markierte ihn als gespeichert.
// «Speichern» stempelt den Reiter vor dem Schreiben selbst; dort ist die Frage
// mit denselben Lagen gemessen.
describe('Eingabe während des Schreibens mit übernommenen Werten (Nachtrag 5, 2026-12-23)', () => {
  const EINGABE = '\nGetippt während des Schreibens\n';
  const KLEIN = '---\ntitle: Klein\n---\n# Klein\n\nText\n';
  const ANDERER = 'C:\\Bereich\\Anderer.md';
  let gesichertZeitstempel;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 18, 0, 0));
    gesichertZeitstempel = state.frontmatterTimestamps;
    state.frontmatterTimestamps = {
      createdEnabled: true,
      createdField: 'created',
      updatedEnabled: true,
      updatedField: 'updated',
      format: 'datetime',
      autoCreate: true,
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    state.frontmatterTimestamps = gesichertZeitstempel;
  });

  // Wie oben: der Reiter in der Quelltext-Ansicht, ein zweiter daneben.
  function oeffneZwei(pfad, sichtbar) {
    const tab = createTab(pfad, KLEIN, { viewMode: 'source' });
    const anderer = createTab(ANDERER, '# Anderer\n', { viewMode: 'source' });
    state.panes[0].tabs = [tab, anderer];
    state.panes[0].activeIndex = sichtbar ? 0 : 1;
    renderPaneContent(0);
    return tab;
  }

  function tippe(tab, text = EINGABE) {
    const pane = state.panes[0];
    const view = paneEditors[0];
    if (pane.tabs[pane.activeIndex] === tab) {
      const ende = view.state.doc.length;
      view.dispatch({ changes: { from: ende, insert: text }, userEvent: 'input.type' });
    } else {
      tab.content += text;
      tab.dirty = true;
    }
  }

  const lagen = [
    ['sichtbarer Reiter', true, (tab) => tippe(tab)],
    ['nicht sichtbarer Reiter', false, (tab) => tippe(tab)],
    [
      'Reiterwechsel nach der Eingabe',
      true,
      (tab) => {
        tippe(tab);
        activateTab(0, 1);
      },
    ],
  ];

  function editorText(tab) {
    if (state.panes[0].tabs[state.panes[0].activeIndex] !== tab) activateTab(0, 0);
    return paneEditors[0].state.doc.toString();
  }

  // Der Text, der hinausging, trägt die übernommenen Werte; die Eingabe steht
  // am Ende und bleibt dort. Der Reiter gilt als ungespeichert.
  function pruefeEingabeBleibt(tab, gesendet) {
    expect(tab.content).toBe(gesendet + EINGABE);
    expect(tab.dirty).toBe(true);
    expect(tab.originalContent).toBe(gesendet);
    expect(editorText(tab)).toBe(tab.content);
  }

  describe('«Speichern unter…» mit Zeitstempeln', () => {
    it.each(lagen)('%s: die Eingabe bleibt, der Reiter ist ungespeichert', async (_n, s, tue) => {
      const tab = oeffneZwei(PFAD, s);
      unterAntwort = async () => {
        tue(tab);
        return { ok: true, path: KOPIE };
      };

      expect(await saveTabAs(0, 0)).toBe(true);

      const gesendet = aufrufeUnter[0].inhalt;
      expect(gesendet).toMatch(/^---\ntitle: Klein\ncreated: .+\nupdated: .+\n---\n/);
      pruefeEingabeBleibt(tab, gesendet);
    });

    it.each([
      ['sichtbarer Reiter', true],
      ['nicht sichtbarer Reiter', false],
    ])('%s ohne Eingabe: Text mit Zeitstempeln, gespeichert', async (_n, s) => {
      const tab = oeffneZwei(PFAD, s);

      expect(await saveTabAs(0, 0)).toBe(true);

      expect(tab.content).toBe(aufrufeUnter[0].inhalt);
      expect(tab.content).toContain('\nupdated: ');
      expect(tab.dirty).toBe(false);
      expect(editorText(tab)).toBe(tab.content);
    });
  });

  describe('«Speichern unter…» eines Reiters ohne Pfad mit Ansicht-Schaltern', () => {
    beforeEach(() => {
      state.frontmatterTimestamps = { createdEnabled: false, updatedEnabled: false };
    });

    function oeffneOhnePfad(sichtbar) {
      const tab = oeffneZwei(null, sichtbar);
      tab.wrapLines = !getEditorViewDefaults().wrapLines;
      return tab;
    }

    it.each(lagen)('%s: die Eingabe bleibt, der Reiter ist ungespeichert', async (_n, s, tue) => {
      const tab = oeffneOhnePfad(s);
      unterAntwort = async () => {
        tue(tab);
        return { ok: true, path: KOPIE };
      };

      expect(await saveTabAs(0, 0)).toBe(true);

      const gesendet = aufrufeUnter[0].inhalt;
      expect(gesendet).toContain('\nword-wrap: ');
      pruefeEingabeBleibt(tab, gesendet);
    });

    it('ohne Eingabe: Text mit Ansicht-Schalter, gespeichert', async () => {
      const tab = oeffneOhnePfad(true);

      expect(await saveTabAs(0, 0)).toBe(true);

      expect(tab.content).toBe(aufrufeUnter[0].inhalt);
      expect(tab.content).toContain('\nword-wrap: ');
      expect(tab.dirty).toBe(false);
      expect(editorText(tab)).toBe(tab.content);
    });
  });

  // 4T-003448: Geschrieben ist schon, der Reiter trägt die Werte bereits; die
  // Ansicht bekam sie erst nach der Umstellung. Eine Eingabe dazwischen nahm
  // sie aus dem Reiter wieder heraus, und das nächste Speichern aus der Datei.
  describe('Eingabe während der Umstellung auf den neuen Pfad (4T-003448)', () => {
    it.each(lagen)('Zeitstempel, %s: Werte und Eingabe bleiben', async (_n, s, tue) => {
      const tab = oeffneZwei(PFAD, s);
      beimUmstellen = async () => tue(tab);

      expect(await saveTabAs(0, 0)).toBe(true);

      const gesendet = aufrufeUnter[0].inhalt;
      expect(gesendet).toMatch(/^---\ntitle: Klein\ncreated: .+\nupdated: .+\n---\n/);
      pruefeEingabeBleibt(tab, gesendet);
    });

    it.each(lagen)('Ansicht-Schalter ohne Pfad, %s: beides bleibt', async (_n, s, tue) => {
      state.frontmatterTimestamps = { createdEnabled: false, updatedEnabled: false };
      const tab = oeffneZwei(null, s);
      tab.wrapLines = !getEditorViewDefaults().wrapLines;
      beimUmstellen = async () => tue(tab);

      expect(await saveTabAs(0, 0)).toBe(true);

      const gesendet = aufrufeUnter[0].inhalt;
      expect(gesendet).toContain('\nword-wrap: ');
      pruefeEingabeBleibt(tab, gesendet);
    });

    it('das nächste Speichern schreibt Werte und Eingabe in die Datei', async () => {
      const tab = oeffneZwei(PFAD, true);
      beimUmstellen = async () => tippe(tab);
      expect(await saveTabAs(0, 0)).toBe(true);
      let geschrieben;
      speichernAntwort = async (inhalt) => {
        geschrieben = inhalt;
        return { ok: true, path: KOPIE };
      };

      // Ohne Automatik, damit kein neuer Stempel den verlorenen ersetzt.
      state.frontmatterTimestamps = { createdEnabled: false, updatedEnabled: false };
      expect(await saveTab(0, 0)).toBe(true);

      expect(geschrieben).toBe(aufrufeUnter[0].inhalt + EINGABE);
      expect(tab.dirty).toBe(false);
    });

    // Zweitblick Runde 1, Hinweis 2: Die Übernahme geht über den Editor der
    // Spalte, auch wenn sie die Vorschau zeigt. Trägt er dort noch einen älteren
    // Text als der Reiter, darf dieser nicht in den Reiter zurückkommen.
    it.each([
      ['Editor auf dem Stand des Reiters', ''],
      ['Editor hinter dem Reiter zurück', 'Aus der Vorschau geändert\n'],
    ])('Vorschau, %s: der Reiter trägt den geschriebenen Text', async (_n, zusatz) => {
      const tab = oeffneZwei(PFAD, true);
      tab.viewMode = 'rendered';
      renderPaneContent(0);
      tab.content += zusatz;

      expect(await saveTabAs(0, 0)).toBe(true);

      const gesendet = aufrufeUnter[0].inhalt;
      expect(gesendet).toContain('\nupdated: ');
      expect(gesendet.endsWith('Text\n' + zusatz)).toBe(true);
      expect(tab.content).toBe(gesendet);
      expect(tab.dirty).toBe(false);
      tab.viewMode = 'source';
      renderPaneContent(0);
      expect(editorText(tab)).toBe(gesendet);
    });

    it('zweite Spalte: Werte und Eingabe bleiben, die erste Spalte bleibt unberührt', async () => {
      const links = oeffneZwei(ANDERER, true);
      const rechts = createTab(PFAD, KLEIN, { viewMode: 'source' });
      state.panes.push(createEmptyPane());
      state.panes[1].tabs = [rechts];
      state.panes[1].activeIndex = 0;
      renderPaneContent(1);
      const ansicht = paneEditors[1];
      beimUmstellen = async () =>
        ansicht.dispatch({
          changes: { from: ansicht.state.doc.length, insert: EINGABE },
          userEvent: 'input.type',
        });

      expect(await saveTabAs(1, 0)).toBe(true);

      const gesendet = aufrufeUnter[0].inhalt;
      expect(gesendet).toContain('\nupdated: ');
      expect(rechts.content).toBe(gesendet + EINGABE);
      expect(rechts.dirty).toBe(true);
      expect(ansicht.state.doc.toString()).toBe(rechts.content);
      expect(links.content).toBe(KLEIN);
      expect(paneEditors[0].state.doc.toString()).toBe(KLEIN);
    });
  });

  describe('«Speichern» mit Zeitstempeln', () => {
    it.each(lagen)('%s: die Eingabe bleibt, der Reiter ist ungespeichert', async (_n, s, tue) => {
      const tab = oeffneZwei(PFAD, s);
      tippe(tab, 'Änderung\n');
      let gesendet;
      speichernAntwort = async (inhalt) => {
        gesendet = inhalt;
        tue(tab);
        return { ok: true, path: PFAD };
      };

      expect(await saveTab(0, 0)).toBe(true);

      expect(gesendet).toMatch(/^---\ntitle: Klein\ncreated: .+\nupdated: .+\n---\n/);
      pruefeEingabeBleibt(tab, gesendet);
    });

    it('ohne Eingabe: Text mit Zeitstempeln, gespeichert', async () => {
      const tab = oeffneZwei(PFAD, true);
      tippe(tab, 'Änderung\n');
      let gesendet;
      speichernAntwort = async (inhalt) => {
        gesendet = inhalt;
        return { ok: true, path: PFAD };
      };

      expect(await saveTab(0, 0)).toBe(true);

      expect(tab.content).toBe(gesendet);
      expect(tab.content).toContain('\nupdated: ');
      expect(tab.dirty).toBe(false);
      expect(editorText(tab)).toBe(tab.content);
    });
  });
});
