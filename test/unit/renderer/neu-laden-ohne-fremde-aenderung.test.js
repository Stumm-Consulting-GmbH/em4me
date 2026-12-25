// @vitest-environment jsdom
// Fehler-Zug 2, Etappe 3: Der Dialog «Datei inzwischen geändert» darf nur
// erscheinen, wenn die Datei einen anderen Inhalt trägt als den zuletzt
// geladenen Stand und als den Text im Fenster.
//
// Gezählt werden die Aufrufe von `api.confirmConflict` mit dem echten
// `reloadFile`. Aufbau nach speicher-runde-neu-geladen.test.js; der Fall zum
// Abhaken nutzt zusätzlich den echten Editor, das echte Abhaken und das echte
// Speichern.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';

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

// Stand der Datei auf der Platte. `angehalten` sammelt die Lese-Aufrufe, wenn
// ein Fall sie selbst freigeben will; sonst antwortet das Lesen sofort.
let platte = '';
let angehalten = null;
let waehrendDesSchreibens = null;
let dialogAntwort = 'keepOurs';
const dialoge = [];
const geschrieben = [];
// Erwartungen der Schreib-Aufrufe. Mit `pruefeErwartung` weist das Schreiben
// wie der Hauptprozess ab, wenn die Datei nicht den erwarteten Stand trägt.
const auftraege = [];
let pruefeErwartung = false;

window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};
window.api.renderMarkdown = () => '';
window.api.getFileTimes = async () => ({ birthtimeMs: 0 });
window.api.unwatchFile = async () => {};
window.api.setIndexOverlay = async () => {};
window.api.clearIndexOverlay = async () => {};
window.api.saveDrafts = async () => {};
window.api.calendarGetConfig = async () => ({ ok: false });
window.api.showSaveError = async () => {};
window.api.readFile = () => {
  const antwort = { ok: true, content: platte };
  if (!angehalten) return Promise.resolve(antwort);
  return new Promise((fertig) => angehalten.push(() => fertig(antwort)));
};
window.api.confirmConflict = async (opts) => {
  dialoge.push(opts);
  return dialogAntwort;
};
window.api.saveFile = async (pfad, inhalt, optionen) => {
  const o = optionen || {};
  auftraege.push({ expected: o.expected, force: o.force });
  if (pruefeErwartung && typeof o.expected === 'string' && o.expected !== platte) {
    return { ok: false, reason: 'conflict', vorgefunden: platte };
  }
  geschrieben.push(inhalt);
  if (waehrendDesSchreibens) await waehrendDesSchreibens(inhalt);
  platte = inhalt;
  return { ok: true, path: pfad };
};

const { state, createTab } = await import('../../../src/renderer/modules/app/app-state.js');
const { reloadFile, renderPaneContent } =
  await import('../../../src/renderer/modules/views/pane-render.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { closeTab } = await import('../../../src/renderer/modules/tabs/tabs.js');
const { runWindowAction } =
  await import('../../../src/renderer/modules/workflows/workflow-window.js');
const { saveTab } = await import('../../../src/renderer/modules/views/save-export.js');
const { performAutoSave } = await import('../../../src/renderer/modules/views/views.js');

const PFAD = 'C:\\Bereich\\Notizen\\Eigene.md';
const GELADEN = '# Eigene\n\nGeladener Stand.\n';
const EIGEN = '# Eigene\n\nGeladener Stand.\nUngespeicherte Eingabe.\n';
const FREMD = '# Eigene\n\nFremder Stand.\n';

function oeffne(text = GELADEN, viewMode = 'rendered') {
  const tab = createTab(PFAD, text, { viewMode });
  tab.name = 'Eigene.md';
  state.panes.length = 1;
  state.panes[0].tabs = [tab];
  state.panes[0].activeIndex = 0;
  state.activePaneIndex = 0;
  platte = text;
  return tab;
}

function tippe(tab, text) {
  tab.content = text;
  tab.dirty = text !== tab.originalContent;
}

beforeEach(() => {
  angehalten = null;
  waehrendDesSchreibens = null;
  dialogAntwort = 'keepOurs';
  dialoge.length = 0;
  geschrieben.length = 0;
  auftraege.length = 0;
  pruefeErwartung = false;
  state.autoSave = false;
});

afterEach(async () => {
  for (let i = state.panes[0].tabs.length - 1; i >= 0; i--) {
    await closeTab(0, i, { skipDirtyCheck: true });
  }
  state.panes.length = 1;
  state.panes[0].tabs = [];
  state.panes[0].activeIndex = -1;
  state.activePaneIndex = 0;
});

describe('Neuladen fragt nur bei einer fremden Änderung', () => {
  it('a) unveränderter Reiter, zwei überlappende Aufrufe mit demselben neuen Stand: keine Frage', async () => {
    const tab = oeffne();
    platte = FREMD;
    angehalten = [];
    const laeufe = [reloadFile(PFAD), reloadFile(PFAD)];
    expect(angehalten).toHaveLength(2);
    for (const freigeben of angehalten) freigeben();
    await Promise.all(laeufe);

    expect(dialoge).toHaveLength(0);
    expect(tab.content).toBe(FREMD);
    expect(tab.dirty).toBe(false);
  });

  it('b) ungespeichert, die Datei trägt den zuletzt geladenen Stand: keine Frage, Eingaben bleiben', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    await reloadFile(PFAD);

    expect(dialoge).toHaveLength(0);
    expect(tab.content).toBe(EIGEN);
    expect(tab.dirty).toBe(true);
  });

  it('c) ungespeichert, die Datei trägt den Text des Reiters: keine Frage, der Reiter gilt als gespeichert', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    platte = EIGEN;
    await reloadFile(PFAD);

    expect(dialoge).toHaveLength(0);
    expect(tab.content).toBe(EIGEN);
    expect(tab.originalContent).toBe(EIGEN);
    expect(tab.dirty).toBe(false);
  });

  it('d) Gegenprobe: ungespeichert und fremder Stand, eine Frage, «Eigene behalten» merkt den fremden Stand', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    platte = FREMD;
    await reloadFile(PFAD);

    expect(dialoge).toHaveLength(1);
    expect(tab.content).toBe(EIGEN);
    expect(tab.dirty).toBe(true);
    expect(tab.foreignOverride).toBe(FREMD);
  });

  it('d) Gegenprobe: dieselbe Frage mit der Antwort «neu laden» übernimmt den fremden Stand', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    platte = FREMD;
    dialogAntwort = 'reload';
    await reloadFile(PFAD);

    expect(dialoge).toHaveLength(1);
    expect(tab.content).toBe(FREMD);
    expect(tab.dirty).toBe(false);
  });

  it('e) Gegenprobe: Eingabe während des Lesens bei fremdem Stand, eine Frage, Eingaben bleiben', async () => {
    const tab = oeffne();
    platte = FREMD;
    angehalten = [];
    const lauf = reloadFile(PFAD);
    tippe(tab, EIGEN);
    for (const freigeben of angehalten) freigeben();
    await lauf;

    expect(dialoge).toHaveLength(1);
    expect(tab.content).toBe(EIGEN);
    expect(tab.dirty).toBe(true);
  });
});

// Ein Workflow hängt eine Aufgabe an und hakt sie ab. Die Meldung der
// Datei-Beobachtung zum Anhängen trifft ein, während das Abhaken speichert.
describe('Abhaken durch einen Workflow: verspätete Meldung der Datei-Beobachtung', () => {
  const OFFEN = '# Eigene\n\n- [ ] Neue Aufgabe\n';
  const abhaken = () =>
    runWindowAction({
      ok: true,
      line: 9,
      keyword: 'complete-task',
      window: { action: 'completeTask', path: PFAD, line: 3, taskText: '- [ ] Neue Aufgabe' },
    });

  async function laufMitMeldung(standBeiMeldung) {
    const tab = oeffne(GELADEN, 'source');
    renderPaneContent(0);
    expect(paneEditors[0].state.doc.toString()).toBe(GELADEN);
    platte = OFFEN;
    waehrendDesSchreibens = async (inhalt) => {
      waehrendDesSchreibens = null;
      platte = standBeiMeldung(inhalt);
      await reloadFile(PFAD);
    };
    const ergebnis = await abhaken();
    return { tab, ergebnis };
  }

  it('die Datei trägt noch den Stand vor dem Abhaken: keine Frage', async () => {
    const { tab, ergebnis } = await laufMitMeldung(() => OFFEN);
    expect(ergebnis.ok).toBe(true);
    expect(geschrieben).toHaveLength(1);
    expect(geschrieben[0]).toContain('- [x] Neue Aufgabe');
    expect(dialoge).toHaveLength(0);
    expect(tab.content).toBe(geschrieben[0]);
    expect(tab.dirty).toBe(false);
  });

  it('die Datei trägt schon den abgehakten Stand: keine Frage', async () => {
    const { tab, ergebnis } = await laufMitMeldung((inhalt) => inhalt);
    expect(ergebnis.ok).toBe(true);
    expect(geschrieben[0]).toContain('- [x] Neue Aufgabe');
    expect(dialoge).toHaveLength(0);
    expect(tab.content).toBe(geschrieben[0]);
    expect(tab.dirty).toBe(false);
  });

  it('Gegenprobe: ohne Meldung während des Speicherns keine Frage', async () => {
    const tab = oeffne(GELADEN, 'source');
    renderPaneContent(0);
    platte = OFFEN;
    expect((await abhaken()).ok).toBe(true);
    expect(dialoge).toHaveLength(0);
    expect(platte).toContain('- [x] Neue Aufgabe');
    expect(tab.dirty).toBe(false);
  });
});

// AK8: Der Merker «Eigene Version behalten» gilt dem fremden Stand, gegen den
// entschieden wurde. Trägt die Datei später wieder den geladenen Stand, ist er
// gegenstandslos. Maßgeblich ist der Inhalt der Datei, nicht ihre Zeit.
describe('Merker «Eigene Version behalten» verfällt mit dem geladenen Stand', () => {
  const FREMD_2 = '# Eigene\n\nEin anderer fremder Stand.\n';

  async function behalteEigeneVersion() {
    const tab = oeffne();
    tippe(tab, EIGEN);
    platte = FREMD;
    await reloadFile(PFAD);
    expect(dialoge).toHaveLength(1);
    expect(tab.foreignOverride).toBe(FREMD);
    pruefeErwartung = true;
    return tab;
  }

  it('eine Meldung trifft ein, die Datei trägt wieder den geladenen Stand: keine Frage, Merker gelöscht, Speichern ohne Zusammenstoß', async () => {
    const tab = await behalteEigeneVersion();
    platte = GELADEN;
    await reloadFile(PFAD);
    expect(dialoge).toHaveLength(1);
    expect(tab.foreignOverride).toBe(null);
    expect(tab.content).toBe(EIGEN);
    expect(tab.dirty).toBe(true);

    expect(await saveTab(0, 0)).toBe(true);
    expect(dialoge).toHaveLength(1);
    expect(auftraege).toEqual([{ expected: GELADEN, force: false }]);
    expect(platte).toBe(EIGEN);
    expect(tab.dirty).toBe(false);
  });

  it('ohne Meldung der Datei-Beobachtung: Speichern von Hand schreibt gegen den geladenen Stand, ohne Frage und ohne Sicherung', async () => {
    const tab = await behalteEigeneVersion();
    platte = GELADEN;

    expect(await saveTab(0, 0)).toBe(true);
    expect(dialoge).toHaveLength(1);
    expect(auftraege).toEqual([
      { expected: FREMD, force: true },
      { expected: GELADEN, force: false },
    ]);
    expect(tab.foreignOverride).toBe(null);
    expect(platte).toBe(EIGEN);
    expect(tab.dirty).toBe(false);
  });

  it('ohne Meldung der Datei-Beobachtung: das Speichern im Hintergrund schreibt ebenso und setzt den Reiter nicht aus', async () => {
    const tab = await behalteEigeneVersion();
    platte = GELADEN;
    state.autoSave = true;

    await performAutoSave();
    expect(dialoge).toHaveLength(1);
    expect(auftraege).toEqual([
      { expected: FREMD, force: true },
      { expected: GELADEN, force: false },
    ]);
    expect(tab.saveConflict).toBeFalsy();
    expect(platte).toBe(EIGEN);
    expect(tab.dirty).toBe(false);
  });

  it('Gegenprobe: derselbe fremde Stand wird erneut gemeldet: keine zweite Frage, das Speichern sichert ihn wie entschieden', async () => {
    const tab = await behalteEigeneVersion();
    await reloadFile(PFAD);
    expect(dialoge).toHaveLength(1);
    expect(tab.foreignOverride).toBe(FREMD);

    expect(await saveTab(0, 0)).toBe(true);
    expect(dialoge).toHaveLength(1);
    expect(auftraege).toEqual([{ expected: FREMD, force: true }]);
    expect(platte).toBe(EIGEN);
  });

  it('Gegenprobe: ein anderer fremder Stand, die Meldung fragt wie bisher', async () => {
    const tab = await behalteEigeneVersion();
    platte = FREMD_2;
    await reloadFile(PFAD);
    expect(dialoge).toHaveLength(2);
    expect(tab.foreignOverride).toBe(FREMD_2);
    expect(tab.content).toBe(EIGEN);
  });

  it('Gegenprobe: ein anderer fremder Stand ohne Meldung, das Speichern von Hand fragt wie bisher', async () => {
    const tab = await behalteEigeneVersion();
    platte = FREMD_2;

    expect(await saveTab(0, 0)).toBe(true);
    expect(dialoge).toHaveLength(2);
    expect(dialoge[1].erneut).toBe(false);
    expect(auftraege).toEqual([
      { expected: FREMD, force: true },
      { expected: FREMD_2, force: true },
    ]);
    expect(tab.foreignOverride).toBe(null);
    expect(platte).toBe(EIGEN);
  });

  it('Gegenprobe: ein anderer fremder Stand ohne Meldung, das Speichern im Hintergrund setzt den Reiter aus', async () => {
    const tab = await behalteEigeneVersion();
    platte = FREMD_2;
    state.autoSave = true;

    await performAutoSave();
    expect(dialoge).toHaveLength(1);
    expect(tab.saveConflict).toBe(true);
    expect(platte).toBe(FREMD_2);
    expect(tab.dirty).toBe(true);
  });
});

// Zweitblick Runde 1 (Hinweise 2, 3 und 5): Die Ausgänge ohne Neuladen und die
// Frage selbst lassen den Reiter in einem stimmigen Zustand zurück.
describe('Neuladen ohne Übernahme lässt die Merkmale des Reiters stimmen', () => {
  const SPAETER = '# Eigene\n\nStand, der während der Frage entstand.\n';

  it('die Datei trägt wieder den geladenen Stand: «fehlt» und der ausgesetzte Hintergrund-Lauf fallen weg', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    tab.missing = true;
    tab.saveConflict = true;
    await reloadFile(PFAD);

    expect(dialoge).toHaveLength(0);
    expect(tab.content).toBe(EIGEN);
    expect({ fehlt: tab.missing, ausgesetzt: tab.saveConflict }).toEqual({
      fehlt: false,
      ausgesetzt: false,
    });
    expect(document.querySelector('.tab-missing')).toBe(null);
  });

  it('gegen den fremden Stand ist entschieden: «fehlt» fällt weg, die Entscheidung und der ausgesetzte Lauf bleiben', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    platte = FREMD;
    tab.missing = true;
    await reloadFile(PFAD);
    expect(dialoge).toHaveLength(1);
    expect(tab.missing).toBe(false);

    tab.missing = true;
    tab.saveConflict = true;
    await reloadFile(PFAD);
    expect(dialoge).toHaveLength(1);
    expect({
      fehlt: tab.missing,
      ausgesetzt: tab.saveConflict,
      merker: tab.foreignOverride,
    }).toEqual({ fehlt: false, ausgesetzt: true, merker: FREMD });
  });

  it('«neu laden» übernimmt den Stand der Datei zum Zeitpunkt der Antwort', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    platte = FREMD;
    const frage = window.api.confirmConflict;
    window.api.confirmConflict = async (opts) => {
      dialoge.push(opts);
      platte = SPAETER;
      return 'reload';
    };
    try {
      await reloadFile(PFAD);
    } finally {
      window.api.confirmConflict = frage;
    }

    expect(dialoge).toHaveLength(1);
    expect({ text: tab.content, geladen: tab.originalContent, dirty: tab.dirty }).toEqual({
      text: SPAETER,
      geladen: SPAETER,
      dirty: false,
    });
  });

  it('die Frage scheitert: nichts ist entschieden, die Eingaben bleiben, die Datei gilt nicht als fehlend', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    platte = FREMD;
    const frage = window.api.confirmConflict;
    window.api.confirmConflict = async () => {
      throw new Error('Dialog nicht verfügbar');
    };
    try {
      await reloadFile(PFAD);
    } finally {
      window.api.confirmConflict = frage;
    }

    expect({
      text: tab.content,
      dirty: tab.dirty,
      fehlt: tab.missing,
      merker: tab.foreignOverride ?? null,
    }).toEqual({ text: EIGEN, dirty: true, fehlt: false, merker: null });

    // Die nächste Meldung fragt erneut.
    await reloadFile(PFAD);
    expect(dialoge).toHaveLength(1);
    expect(tab.foreignOverride).toBe(FREMD);
  });
});

// Nachtrag vom 2026-12-23 (Fehler-Release 2, dok-bericht Fund 2): Nach der
// Antwort «Neu laden» wird die Datei ein zweites Mal gelesen. Wer währenddessen
// tippt (Netzlaufwerk, großes Dokument), bekommt wie in 1.166.1 die Frage
// erneut, statt dass das Gelesene die Eingabe still ersetzt. Ablauf nach dem
// Mess-Skript dok-m1.cjs: erste Antwort «Neu laden», zweite «Eigene behalten».
describe('«Neu laden»: Eingabe während des zweiten Lesens', () => {
  const NACHGETIPPT = '# Eigene\n\nGeladener Stand.\nUngespeicherte Eingabe.\nNachgetippt.\n';

  // Beantwortet die Fragen der Reihe nach und hält nach der ersten Antwort das
  // Lesen an; `waehrendDesLesens` läuft, solange das zweite Lesen aussteht.
  async function antworteUndHalte(antworten, waehrendDesLesens) {
    const frage = window.api.confirmConflict;
    window.api.confirmConflict = async (opts) => {
      dialoge.push(opts);
      if (dialoge.length === 1) angehalten = [];
      return antworten[dialoge.length - 1];
    };
    try {
      const lauf = reloadFile(PFAD);
      await vi.waitFor(() => expect(angehalten).toHaveLength(1));
      waehrendDesLesens();
      const freigeben = angehalten[0];
      angehalten = null;
      freigeben();
      await lauf;
    } finally {
      window.api.confirmConflict = frage;
    }
  }

  it('getippt während des zweiten Lesens: die Frage kommt erneut, «Eigene behalten» lässt die Eingabe stehen', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    platte = FREMD;
    await antworteUndHalte(['reload', 'keepOurs'], () => tippe(tab, NACHGETIPPT));

    expect(dialoge).toHaveLength(2);
    expect({ text: tab.content, dirty: tab.dirty, merker: tab.foreignOverride }).toEqual({
      text: NACHGETIPPT,
      dirty: true,
      merker: FREMD,
    });
  });

  it('getippt während des zweiten Lesens, die erneute Frage mit «Neu laden»: der Stand der Datei gilt', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    platte = FREMD;
    await antworteUndHalte(['reload', 'reload'], () => tippe(tab, NACHGETIPPT));

    expect(dialoge).toHaveLength(2);
    expect({ text: tab.content, dirty: tab.dirty }).toEqual({ text: FREMD, dirty: false });
  });

  it('Gegenprobe: ohne Eingabe während des zweiten Lesens lädt «Neu laden» ohne zweite Frage', async () => {
    const tab = oeffne();
    tippe(tab, EIGEN);
    platte = FREMD;
    await antworteUndHalte(['reload'], () => {});

    expect(dialoge).toHaveLength(1);
    expect({ text: tab.content, geladen: tab.originalContent, dirty: tab.dirty }).toEqual({
      text: FREMD,
      geladen: FREMD,
      dirty: false,
    });
  });
});
