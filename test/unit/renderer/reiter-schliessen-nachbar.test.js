// @vitest-environment jsdom
// 4T-003420 (Bündel 3E-000492, Fehler-Release 2): Das Schließen eines Reiters
// nimmt nie einen anderen mit.
//
// Fehlerbild (Frage 1 von SC-027 A vom 2026-12-24): Das Schließen merkte sich
// die Stelle des Reiters, wartete auf die Rückfrage, das Speichern und das Ende
// der Datei-Beobachtung und entfernte danach, was an der gemerkten Stelle
// stand. Wurde während des Wartens ein Reiter davor geschlossen, war das der
// Nachbar; sein ungespeicherter Text ging ohne Rückfrage verloren. Dasselbe
// galt für das Verschieben in ein anderes Fenster, das den Quell-Reiter nach
// dem Transfer schließt.
//
// Geprüft wird je Fall, welche Reiter übrig sind und dass C seinen
// ungespeicherten Text behält. Beim Schließen des Fensters gilt dieselbe
// Regel für die Liste der geänderten Reiter. Echte Module: tabs.js,
// app-broadcasts.js, save-export.js, speicher-fehler.js,
// reiter-pfadwechsel.js und app-state.js. Nachgebildet ist
// allein der Hauptprozess über `window.api`; seine Antworten werden von Hand
// freigegeben, damit der zweite Handgriff sicher in das Warten fällt.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';

for (const paneIdx of [0, 1]) {
  document.querySelector(`.pane-group[data-pane="${paneIdx}"]`).innerHTML = `
    <section class="sidebar-properties">
      <div class="properties-fields"></div>
      <div class="properties-parse-error" hidden></div>
    </section>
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

// Eine Antwort des Hauptprozesses, die der Prüffall von Hand freigibt.
function offen() {
  let freigeben;
  const versprechen = new Promise((r) => {
    freigeben = r;
  });
  return { versprechen, freigeben };
}

// Je Aufruf: sofortige Antwort oder eine offene (`offen()`).
let antwort;
const aufrufe = {};
function nachbilden(name) {
  aufrufe[name] = [];
  window.api[name] = async (...args) => {
    aufrufe[name].push(args);
    const a = antwort[name];
    return a && a.versprechen ? a.versprechen : a;
  };
}
for (const name of [
  'unwatchFile',
  'confirmCloseDirty',
  'saveFile',
  'saveFileAs',
  'openNewWindow',
  'appendTabToWindow',
  'readFile',
]) {
  nachbilden(name);
}
window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};
window.api.renderMarkdown = () => '';
window.api.watchFile = async () => {};
window.api.clearIndexOverlay = async () => {};
window.api.saveDrafts = async () => {};
window.api.calendarGetConfig = async () => ({ ok: false });
window.api.showSaveError = async () => {};
window.api.getFileTimes = async () => ({ birthtimeMs: 0 });
const fenster = { geschlossen: 0, abgebrochen: 0, anfrage: null };
window.api.onWindowRequestClose = (handler) => {
  fenster.anfrage = handler;
};
window.api.confirmClose = () => {
  fenster.geschlossen++;
};
window.api.cancelWindowClose = () => {
  fenster.abgebrochen++;
};

const { state, createTab } = await import('../../../src/renderer/modules/app/app-state.js');
const { saveTabAs } = await import('../../../src/renderer/modules/views/save-export.js');
const { closeTab, moveTabToNewWindow, moveTabToWindow } =
  await import('../../../src/renderer/modules/tabs/tabs.js');

const { scheduleSavePropertiesFromPane } =
  await import('../../../src/renderer/modules/properties/properties-save.js');
const { meldeLetzteEingabenAn, verfolgeSchreiben } =
  await import('../../../src/renderer/modules/app/letzte-eingaben.js');
const { registerAppBroadcasts } =
  await import('../../../src/renderer/modules/app/app-broadcasts.js');

registerAppBroadcasts({
  initDone: () => true,
  pendingExternalFiles: [],
  pendingAppendPayloads: [],
  setPendingLanguageChange: () => {},
  setPendingExtensionsChange: () => {},
});
const ORDNER = 'C:\\Bereich\\Notizen\\';

function reiter(name, geaendert) {
  const tab = createTab(`${ORDNER}${name}.md`, `# ${name}\n`, { viewMode: 'rendered' });
  tab.name = `${name}.md`;
  if (geaendert) {
    tab.content = `# ${name}\n\nUngespeicherter Text von ${name}.\n`;
    tab.dirty = true;
  }
  return tab;
}

// Spalte 0 mit A, B, C und D; `geaendert` nennt die ungespeicherten Reiter.
function aufbauen({ geaendert = ['C'], aktiv = 1 } = {}) {
  const alle = ['A', 'B', 'C', 'D'].map((n) => reiter(n, geaendert.includes(n)));
  state.panes.length = 1;
  state.panes[0].tabs = [...alle];
  state.panes[0].activeIndex = aktiv;
  state.activePaneIndex = 0;
  return Object.fromEntries(alle.map((tab) => [tab.name[0], tab]));
}

const namen = (spalte = 0) => state.panes[spalte].tabs.map((tab) => tab.name[0]).join(' ');

// C steht noch da und trägt seinen ungespeicherten Text.
function erwarteCUnversehrt(c) {
  expect(state.panes.some((p) => p.tabs.includes(c))).toBe(true);
  expect(c.dirty).toBe(true);
  expect(c.content).toContain('Ungespeicherter Text von C.');
}

// Wartet, bis der Hauptprozess den Aufruf erhalten hat.
async function bisAufgerufen(name, anzahl = 1) {
  for (let i = 0; i < 50 && aufrufe[name].length < anzahl; i++) {
    await new Promise((r) => setTimeout(r, 0));
  }
  expect(aufrufe[name]).toHaveLength(anzahl);
}

beforeEach(() => {
  for (const liste of Object.values(aufrufe)) liste.length = 0;
  fenster.geschlossen = 0;
  fenster.abgebrochen = 0;
  antwort = {
    confirmCloseDirty: 'cancel',
    saveFile: { ok: true },
    appendTabToWindow: { ok: true },
    readFile: { ok: true, content: '' },
  };
  state.frontmatterTimestamps = { createdEnabled: false, updatedEnabled: false };
});

describe('4T-003420: Schließen eines Reiters lässt den Nachbarn stehen', () => {
  it('Kontrolle: C schließen und «Abbrechen» lässt alle vier Reiter stehen', async () => {
    const { C } = aufbauen({ aktiv: 2 });
    expect(await closeTab(0, 2)).toBe(false);
    expect(aufrufe.confirmCloseDirty).toHaveLength(1);
    expect(namen()).toBe('A B C D');
    erwarteCUnversehrt(C);
  });

  it('zweimal schnell Strg+W auf B schließt nur B', async () => {
    const { C } = aufbauen();
    antwort.unwatchFile = offen();
    const erster = closeTab(0, 1);
    const zweiter = closeTab(0, 1);
    await bisAufgerufen('unwatchFile', 2);
    antwort.unwatchFile.freigeben();
    expect(await erster).toBe(true);
    expect(await zweiter).toBe(true);
    expect(namen()).toBe('A C D');
    erwarteCUnversehrt(C);
  });

  it('B schließen und währenddessen A schließen entfernt genau diese beiden', async () => {
    const { C } = aufbauen();
    antwort.unwatchFile = offen();
    const laufB = closeTab(0, 1);
    const laufA = closeTab(0, 0);
    await bisAufgerufen('unwatchFile', 2);
    antwort.unwatchFile.freigeben();
    await Promise.all([laufB, laufA]);
    expect(namen()).toBe('C D');
    erwarteCUnversehrt(C);
  });

  it('B mit «Speichern» schließen, währenddessen A schließen', async () => {
    const { C } = aufbauen({ geaendert: ['B', 'C'] });
    antwort.confirmCloseDirty = 'save';
    antwort.saveFile = offen();
    const laufB = closeTab(0, 1);
    await bisAufgerufen('saveFile');
    expect(await closeTab(0, 0)).toBe(true);
    antwort.saveFile.freigeben({ ok: true });
    expect(await laufB).toBe(true);
    expect(aufrufe.saveFile.map(([pfad]) => pfad)).toEqual([`${ORDNER}B.md`]);
    expect(namen()).toBe('C D');
    erwarteCUnversehrt(C);
  });

  it('A schließt während der Rückfrage zu B: gespeichert wird B, nicht C', async () => {
    const { C } = aufbauen({ geaendert: ['B', 'C'] });
    antwort.confirmCloseDirty = offen();
    const laufB = closeTab(0, 1);
    await bisAufgerufen('confirmCloseDirty');
    expect(await closeTab(0, 0)).toBe(true);
    antwort.confirmCloseDirty.freigeben('save');
    expect(await laufB).toBe(true);
    expect(aufrufe.saveFile.map(([pfad]) => pfad)).toEqual([`${ORDNER}B.md`]);
    expect(namen()).toBe('C D');
    erwarteCUnversehrt(C);
  });

  it('die linke Spalte fällt während des Wartens weg', async () => {
    const { A, B, C, D } = aufbauen();
    state.panes[0].tabs = [A];
    state.panes[0].activeIndex = 0;
    state.panes.push({ ...state.panes[0], tabs: [B, C, D], activeIndex: 0 });
    antwort.unwatchFile = offen();
    const laufA = closeTab(0, 0);
    const laufB = closeTab(1, 0);
    await bisAufgerufen('unwatchFile', 2);
    antwort.unwatchFile.freigeben();
    await Promise.all([laufA, laufB]);
    expect(state.panes).toHaveLength(1);
    expect(namen()).toBe('C D');
    erwarteCUnversehrt(C);
  });
});

describe('4T-003420: Verschieben in ein anderes Fenster schließt den verschobenen Reiter', () => {
  it.each([
    ['neues Fenster', 'openNewWindow', () => moveTabToNewWindow(0, 1)],
    ['offenes Fenster', 'appendTabToWindow', () => moveTabToWindow(7, 0, 1)],
  ])('%s: A schließt während des Transfers von B', async (_titel, weg, verschieben) => {
    const { C } = aufbauen();
    antwort[weg] = offen();
    const lauf = verschieben();
    await bisAufgerufen(weg);
    expect(await closeTab(0, 0)).toBe(true);
    antwort[weg].freigeben({ ok: true });
    await lauf;
    expect(namen()).toBe('C D');
    erwarteCUnversehrt(C);
  });
});

describe('4T-003420: Text, der während des Transfers noch getippt wird', () => {
  it.each([
    ['neues Fenster', 'openNewWindow', () => moveTabToNewWindow(0, 1)],
    ['offenes Fenster', 'appendTabToWindow', () => moveTabToWindow(7, 0, 1)],
  ])('%s: das Programm fragt, «Abbrechen» behält den Reiter', async (_titel, weg, verschieben) => {
    const { B } = aufbauen();
    antwort[weg] = offen();
    const lauf = verschieben();
    await bisAufgerufen(weg);
    B.content = '# B\n\nNachtrag während des Transfers.\n';
    B.dirty = true;
    antwort[weg].freigeben({ ok: true });
    await lauf;
    expect(aufrufe.confirmCloseDirty).toHaveLength(1);
    expect(namen()).toBe('A B C D');
    expect(B.content).toContain('Nachtrag während des Transfers.');
  });

  it('Gegenprobe: ein geänderter Reiter ohne Nachtrag wandert ohne Rückfrage', async () => {
    aufbauen({ geaendert: ['B', 'C'] });
    antwort.appendTabToWindow = { ok: true };
    await moveTabToWindow(7, 0, 1);
    expect(aufrufe.confirmCloseDirty).toHaveLength(0);
    expect(namen()).toBe('A C D');
  });
});

// Die Eigenschaften-Leiste übernimmt eine Eingabe erst eine halbe Sekunde nach
// dem letzten Tastendruck. Hier steht sie noch aus, wenn verschoben wird.
describe('4T-003420: offene Eingabe in der Eigenschaften-Leiste beim Verschieben', () => {
  const EINGABE = '---\nstatus: offen\n---\n# B\n';
  const wege = [
    ['neues Fenster', 'openNewWindow', () => moveTabToNewWindow(0, 1)],
    ['offenes Fenster', 'appendTabToWindow', () => moveTabToWindow(7, 0, 1)],
  ];
  beforeEach(() => {
    window.api.getFrontmatter = () => ({ data: {} });
    window.api.writeFrontmatter = () => ({ ok: true, text: EINGABE });
  });

  it.each(wege)('%s: sie kommt im anderen Fenster an', async (_titel, weg, verschieben) => {
    aufbauen();
    scheduleSavePropertiesFromPane(0);
    await verschieben();
    const [[, nutzlast]] = aufrufe[weg];
    expect(nutzlast).toMatchObject({ content: EINGABE, dirty: true });
    expect(aufrufe.confirmCloseDirty).toHaveLength(0);
    expect(namen()).toBe('A C D');
  });

  it.each(wege)('%s: während der Übergabe fragt das Programm', async (_t, weg, verschieben) => {
    const { B } = aufbauen();
    antwort[weg] = offen();
    const lauf = verschieben();
    await bisAufgerufen(weg);
    scheduleSavePropertiesFromPane(0);
    antwort[weg].freigeben({ ok: true });
    await lauf;
    expect(aufrufe[weg][0][1].content).toBe('# B\n');
    expect(aufrufe.confirmCloseDirty).toHaveLength(1);
    expect(namen()).toBe('A B C D');
    expect(B.content).toBe(EINGABE);
  });
});

describe('4T-003420: Schließen des Fensters speichert die gefragten Reiter', () => {
  const gespeichert = () => aufrufe.saveFile.map(([pfad]) => pfad.slice(ORDNER.length));

  it('Kontrolle: B und C geändert, beide «Speichern»', async () => {
    aufbauen({ geaendert: ['B', 'C'] });
    antwort.confirmCloseDirty = 'save';
    await fenster.anfrage();
    expect(gespeichert()).toEqual(['B.md', 'C.md']);
    expect(fenster).toMatchObject({ geschlossen: 1, abgebrochen: 0 });
  });

  it('A schließt während der ersten Frage: gespeichert werden B und C', async () => {
    const { B, C } = aufbauen({ geaendert: ['B', 'C'] });
    antwort.confirmCloseDirty = offen();
    const lauf = fenster.anfrage();
    await bisAufgerufen('confirmCloseDirty');
    expect(await closeTab(0, 0)).toBe(true);
    antwort.confirmCloseDirty.freigeben('save');
    await lauf;
    expect(gespeichert()).toEqual(['B.md', 'C.md']);
    expect([B.dirty, C.dirty]).toEqual([false, false]);
    expect(fenster).toMatchObject({ geschlossen: 1, abgebrochen: 0 });
  });

  it('ein zweites Schließen während der Rückfrage fragt nicht noch einmal (4T-003458)', async () => {
    aufbauen({ geaendert: ['B'] });
    antwort.confirmCloseDirty = offen();
    const erster = fenster.anfrage();
    await bisAufgerufen('confirmCloseDirty');
    await Promise.race([fenster.anfrage(), new Promise((r) => setTimeout(r, 20))]);
    expect(aufrufe.confirmCloseDirty).toHaveLength(1);
    antwort.confirmCloseDirty.freigeben('cancel');
    await erster;
    expect(fenster).toMatchObject({ geschlossen: 0, abgebrochen: 1 });
    // Nach dem Abbruch beginnt das nächste Schließen von vorn.
    antwort.confirmCloseDirty = 'discard';
    await fenster.anfrage();
    expect(aufrufe.confirmCloseDirty).toHaveLength(2);
    expect(fenster).toMatchObject({ geschlossen: 1, abgebrochen: 1 });
  });

  it('bricht ein Schließen mit einem Fehler ab, beginnt das nächste von vorn (4T-003458)', async () => {
    aufbauen({ geaendert: ['B'] });
    const { confirmCloseDirty } = window.api;
    window.api.confirmCloseDirty = () => Promise.reject(new Error('Aufruf abgewiesen'));
    await expect(fenster.anfrage()).rejects.toThrow('Aufruf abgewiesen');
    window.api.confirmCloseDirty = confirmCloseDirty;
    antwort.confirmCloseDirty = 'discard';
    await fenster.anfrage();
    expect(fenster).toMatchObject({ geschlossen: 1, abgebrochen: 0 });
  });

  // Ein Speichern, das nicht antwortet, etwa auf ein nicht erreichbares
  // Netzlaufwerk; `spaeter` stellt die Uhr des Programms vor.
  describe('4T-003458: das Speichern antwortet nicht', () => {
    let versatz = 0;
    const echteZeit = Date.now;
    const spaeter = (ms) => {
      versatz += ms;
    };
    const kurz = () => new Promise((r) => setTimeout(r, 20));
    let haengt;
    let erster;

    beforeEach(async () => {
      versatz = 0;
      vi.spyOn(Date, 'now').mockImplementation(() => echteZeit() + versatz);
      aufbauen({ geaendert: ['B'] });
      antwort.confirmCloseDirty = 'save';
      haengt = offen();
      antwort.saveFile = haengt;
      erster = fenster.anfrage();
      await bisAufgerufen('saveFile');
    });
    afterEach(async () => {
      haengt.freigeben({ ok: true });
      await erster;
      vi.restoreAllMocks();
    });

    it('nach der Frist fragt ein weiteres Schließen erneut, «Verwerfen» schließt', async () => {
      spaeter(7000);
      antwort.confirmCloseDirty = 'discard';
      await fenster.anfrage();
      expect(aufrufe.confirmCloseDirty).toHaveLength(2);
      expect(fenster).toMatchObject({ geschlossen: 1, abgebrochen: 0 });
    });

    it('vor der Frist bleibt es beim ersten Durchgang', async () => {
      spaeter(3000);
      await Promise.race([fenster.anfrage(), kurz()]);
      expect(aufrufe.confirmCloseDirty).toHaveLength(1);
      haengt.freigeben({ ok: true });
      await erster;
      expect(aufrufe.saveFile).toHaveLength(1);
      expect(fenster).toMatchObject({ geschlossen: 1, abgebrochen: 0 });
    });

    it('bei offener Frage fragt ein weiteres Schließen auch nach der Frist nicht', async () => {
      spaeter(7000);
      antwort.confirmCloseDirty = offen();
      const zweiter = fenster.anfrage();
      await bisAufgerufen('confirmCloseDirty', 2);
      spaeter(60000);
      await Promise.race([fenster.anfrage(), kurz()]);
      expect(aufrufe.confirmCloseDirty).toHaveLength(2);
      antwort.confirmCloseDirty.freigeben('cancel');
      await zweiter;
      expect(fenster).toMatchObject({ geschlossen: 0, abgebrochen: 1 });
    });

    it.each([
      ['gelungen', { ok: true }],
      ['gescheitert', { ok: false, error: 'Netzwerk' }],
    ])('der überholte Durchgang bewirkt nichts mehr (Speichern %s)', async (_name, spaet) => {
      spaeter(7000);
      antwort.confirmCloseDirty = 'cancel';
      await fenster.anfrage();
      expect(fenster).toMatchObject({ geschlossen: 0, abgebrochen: 1 });
      haengt.freigeben(spaet);
      await erster;
      expect(aufrufe.confirmCloseDirty).toHaveLength(2);
      expect(fenster).toMatchObject({ geschlossen: 0, abgebrochen: 1 });
    });

    it('eine lange offene Frage zählt nicht zur Frist', async () => {
      spaeter(7000);
      antwort.confirmCloseDirty = offen();
      const zweiter = fenster.anfrage();
      await bisAufgerufen('confirmCloseDirty', 2);
      spaeter(60000);
      antwort.confirmCloseDirty.freigeben('save');
      await kurz();
      await Promise.race([fenster.anfrage(), kurz()]);
      expect(aufrufe.confirmCloseDirty).toHaveLength(2);
      haengt.freigeben({ ok: true });
      await zweiter;
      expect(fenster).toMatchObject({ geschlossen: 1, abgebrochen: 0 });
    });

    it('die Frist beginnt mit jeder Antwort neu', async () => {
      const { C } = Object.fromEntries(state.panes[0].tabs.map((tab) => [tab.name[0], tab]));
      haengt.freigeben({ ok: true });
      await erster;
      C.content += 'Neu';
      C.dirty = true;
      const [B] = state.panes[0].tabs.filter((tab) => tab.name === 'B.md');
      B.content += 'Neu';
      B.dirty = true;
      const [speichernB, speichernC] = [offen(), offen()];
      antwort.saveFile = speichernB;
      const lauf = fenster.anfrage();
      await bisAufgerufen('saveFile', 2);
      spaeter(4000);
      antwort.saveFile = speichernC;
      speichernB.freigeben({ ok: true });
      await bisAufgerufen('saveFile', 3);
      spaeter(4000);
      await Promise.race([fenster.anfrage(), kurz()]);
      expect(aufrufe.confirmCloseDirty).toHaveLength(3);
      speichernC.freigeben({ ok: true });
      await lauf;
      expect(fenster.geschlossen).toBe(2);
    });
  });

  it('ein inzwischen geschlossener Reiter wird übersprungen', async () => {
    const { C } = aufbauen({ geaendert: ['B', 'C'] });
    antwort.confirmCloseDirty = offen();
    const lauf = fenster.anfrage();
    await bisAufgerufen('confirmCloseDirty');
    state.panes[0].tabs.splice(state.panes[0].tabs.indexOf(C), 1);
    antwort.confirmCloseDirty.freigeben('save');
    await lauf;
    expect(aufrufe.confirmCloseDirty).toHaveLength(1);
    expect(gespeichert()).toEqual(['B.md']);
    expect(fenster).toMatchObject({ geschlossen: 1, abgebrochen: 0 });
  });
});

describe('4T-003420: «Speichern unter…» eines inzwischen geschlossenen Reiters', () => {
  it('beobachtet das Ziel nicht und lässt dessen ungespeicherten Reiter stehen', async () => {
    const { B, C } = aufbauen();
    antwort.saveFileAs = offen();
    const lauf = saveTabAs(0, 1);
    await bisAufgerufen('saveFileAs');
    state.panes[0].tabs.splice(state.panes[0].tabs.indexOf(B), 1);
    antwort.saveFileAs.freigeben({ ok: true, path: `${ORDNER}C.md` });
    await lauf;
    expect(aufrufe.readFile).toHaveLength(0);
    expect(namen()).toBe('A C D');
    erwarteCUnversehrt(C);
  });

  it('Gegenprobe: der offene Reiter übernimmt das Ziel wie bisher', async () => {
    aufbauen();
    antwort.saveFileAs = { ok: true, path: `${ORDNER}C.md` };
    expect(await saveTabAs(0, 1)).toBe(true);
    expect(aufrufe.readFile).toHaveLength(1);
    expect(namen()).toBe('A B D');
  });
});

// 4T-003458 (Bündel 3E-000500): Notiz und Eigenschaften übernehmen eine Eingabe
// erst eine halbe Sekunde nach dem letzten Tastendruck. Das Schließen des
// Fensters holt sie vorher ein.
describe('4T-003458: letzte Eingaben beim Schließen des Fensters', () => {
  let anstoss = () => {};
  meldeLetzteEingabenAn(() => anstoss());
  afterEach(() => {
    anstoss = () => {};
  });

  it('das Fenster schließt erst, wenn die Begleitdatei geschrieben ist', async () => {
    aufbauen({ geaendert: [] });
    const schreiben = offen();
    let angestossen = 0;
    anstoss = () => {
      angestossen++;
      if (angestossen === 1) verfolgeSchreiben(() => schreiben.versprechen);
    };
    const lauf = fenster.anfrage();
    for (let i = 0; i < 50 && angestossen === 0; i++) await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect([angestossen, fenster.geschlossen]).toEqual([1, 0]);
    schreiben.freigeben({ ok: true });
    await lauf;
    expect(fenster.geschlossen).toBe(1);
  });

  it('ein zweites Schließen während des Schreibens schreibt nicht noch einmal', async () => {
    aufbauen({ geaendert: [] });
    const schreiben = offen();
    let geschrieben = 0;
    let wartet = true;
    anstoss = () => {
      if (!wartet) return;
      wartet = false;
      verfolgeSchreiben(() => {
        geschrieben++;
        return schreiben.versprechen;
      });
    };
    const lauf = fenster.anfrage();
    for (let i = 0; i < 50 && geschrieben === 0; i++) await new Promise((r) => setTimeout(r, 0));
    await Promise.race([fenster.anfrage(), new Promise((r) => setTimeout(r, 20))]);
    schreiben.freigeben({ ok: true });
    await lauf;
    expect([geschrieben, fenster.geschlossen]).toEqual([1, 1]);
  });

  const notiz = { schluessel: 'notiz B', titelKey: 'notes.title', pfad: `${ORDNER}B.md` };

  it.each([
    ['cancel', 0, 1, 1],
    ['discard', 1, 0, 1],
    ['save', 1, 0, 2],
  ])(
    'scheitert das Schreiben, entscheidet die Rückfrage (%s)',
    async (wahl, geschlossen, abgebrochen, versuche) => {
      aufbauen({ geaendert: [] });
      antwort.confirmCloseDirty = wahl;
      const antworten = [{ ok: false, code: 'busy' }, { ok: true }];
      let geschrieben = 0;
      verfolgeSchreiben(async () => antworten[geschrieben++], notiz);
      await fenster.anfrage();
      expect(aufrufe.confirmCloseDirty).toEqual([
        [{ detail: `notes.title: ${ORDNER}B.md\nsave.writeBusyFile` }],
      ]);
      expect([fenster.geschlossen, fenster.abgebrochen]).toEqual([geschlossen, abgebrochen]);
      expect(geschrieben).toBe(versuche);
      // Aufräumen: Eine gemerkte Eingabe gälte sonst auch im nächsten Fall.
      await verfolgeSchreiben(async () => ({ ok: true }), notiz);
    },
  );

  it('eine offene Eingabe der Dokument-Eigenschaften führt zur Rückfrage', async () => {
    const EINGABE = '---\nstatus: offen\n---\n# B\n';
    window.api.getFrontmatter = () => ({ data: {} });
    window.api.writeFrontmatter = () => ({ ok: true, text: EINGABE });
    const { B } = aufbauen({ geaendert: [] });
    scheduleSavePropertiesFromPane(0);
    await fenster.anfrage();
    expect(aufrufe.confirmCloseDirty).toEqual([[{ detail: `${ORDNER}B.md` }]]);
    expect([B.content, fenster.geschlossen, fenster.abgebrochen]).toEqual([EINGABE, 0, 1]);
  });
});
