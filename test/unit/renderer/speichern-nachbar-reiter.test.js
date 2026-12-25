// @vitest-environment jsdom
// 4T-003420 (Bündel 3E-000492, Nachtrag Fehler-Release 2): Der geschriebene
// Stand eines Speicherns landet nie in einem anderen Reiter.
//
// Fehlerbild (Meldung 27 von SC-027 E, Antworten 219 und 220 der Steuerung):
// Speichern, «Speichern unter…» und die Zeitstempel-Automatik merkten sich die
// Stelle des Reiters (Spalte, Platz in der Reiter-Leiste) VOR einem Warten auf
// den Hauptprozess und schrieben danach über diese Stelle in den Reiter. Wurde
// während des Wartens ein Reiter davor geschlossen, rückte der Nachbar auf die
// Stelle; er bekam den Text des gespeicherten Dokuments und schrieb ihn beim
// nächsten Speichern in seine eigene Datei. Zwei Wege führten dorthin, beide
// über `stampFrontmatterInPaneView`: die Übernahme des geschriebenen Stands
// (`uebernimmGeschriebenenStand`) und die Zeitstempel (`stampTabTimestamps`).
//
// Geprüft wird je Fall der Text des Nachbar-Reiters nach dem Speichern: Er
// bleibt unverändert, und der gespeicherte Reiter trägt den geschriebenen
// Stand. Echte Module: save-export.js, speicher-fehler.js, tabs.js
// (`closeTab` für den sauberen Reiter davor) und app-state.js. Nachgebildet ist
// allein der Hauptprozess über `window.api` (api-stub.js); seine Antworten
// werden von Hand freigegeben, damit das Schließen sicher in das Warten fällt.
// Den Reiter selbst und das Verschieben in die andere Spalte bildet der Prüffall
// am Zustand nach, denn der Fehler hängt allein an der Lage im Zustand.
import { describe, it, expect, beforeEach } from 'vitest';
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

// Eine Antwort des Hauptprozesses, die der Prüffall von Hand freigibt.
function offen() {
  let freigeben;
  const versprechen = new Promise((r) => {
    freigeben = r;
  });
  return { versprechen, freigeben };
}

let speicherAntwort;
let speicherUnterAntwort;
let zeitenAntwort;
const aufrufe = { saveFile: [], saveFileAs: [], getFileTimes: 0 };

window.api.reportMenuState = () => {};
window.api.reportPanes = () => {};
let gerendert = 0;
window.api.renderMarkdown = () => {
  gerendert += 1;
  return '';
};
window.api.watchFile = async () => {};
window.api.unwatchFile = async () => {};
window.api.clearIndexOverlay = async () => {};
window.api.saveDrafts = async () => {};
window.api.calendarGetConfig = async () => ({ ok: false });
window.api.showSaveError = async () => {};
window.api.getFileTimes = async () => {
  aufrufe.getFileTimes += 1;
  return zeitenAntwort ? zeitenAntwort.versprechen : { birthtimeMs: 0 };
};
window.api.saveFile = async (pfad, inhalt, optionen) => {
  aufrufe.saveFile.push({ pfad, inhalt, optionen });
  return speicherAntwort.versprechen || speicherAntwort;
};
window.api.saveFileAs = async (vorschlag, inhalt) => {
  aufrufe.saveFileAs.push({ vorschlag, inhalt });
  return speicherUnterAntwort.versprechen || speicherUnterAntwort;
};

const { state, createTab } = await import('../../../src/renderer/modules/app/app-state.js');
const { saveTab, saveTabAs } = await import('../../../src/renderer/modules/views/save-export.js');
const { closeTab } = await import('../../../src/renderer/modules/tabs/tabs.js');

const ORDNER = 'C:\\Bereich\\Notizen\\';
const TEXT = {
  A: '# Davor\n\nGespeichert.\n',
  B: '---\nupdated:\n---\n# Gespeichert wird dieses\n\nNeuer Stand.\n',
  C: '# Nachbar\n\nEigener Text des Nachbarn.\n',
};
// Der geschriebene Stand weicht vom gesendeten ab, wie bei der ersten Teilung
// (Zuordnungs-Zeile im Kopf) oder einer Schema-Änderung.
const GESCHRIEBEN = TEXT.B.replace('updated:', 'updated:\nteile: [Gespeichert.1.md]');

function reiter(name, geaendert) {
  const tab = createTab(ORDNER + name + '.md', geaendert ? '# alt\n' : TEXT[name], {
    viewMode: 'rendered',
  });
  tab.name = name + '.md';
  tab.content = TEXT[name];
  tab.dirty = !!geaendert;
  return tab;
}

// Spalte 0 mit A (sauber), B (wird gespeichert) und C (Nachbar); B ist aktiv.
// Mit `zweiSpalten` steht in Spalte 1 der Reiter D.
function aufbauen({ zweiSpalten = false } = {}) {
  const a = reiter('A', false);
  const b = reiter('B', true);
  const c = reiter('C', false);
  state.panes.length = 1;
  state.panes[0].tabs = [a, b, c];
  state.panes[0].activeIndex = 1;
  state.activePaneIndex = 0;
  let d = null;
  if (zweiSpalten) {
    d = reiter('A', false);
    d.name = 'D.md';
    state.panes.push({ ...state.panes[0], tabs: [d], activeIndex: 0 });
  }
  return { a, b, c, d };
}

// Wartet, bis der Hauptprozess den Aufruf erhalten hat.
async function bisAufgerufen(bedingung) {
  for (let i = 0; i < 50 && !bedingung(); i++) await new Promise((r) => setTimeout(r, 0));
  expect(bedingung()).toBe(true);
}

beforeEach(() => {
  aufrufe.saveFile.length = 0;
  aufrufe.saveFileAs.length = 0;
  aufrufe.getFileTimes = 0;
  gerendert = 0;
  zeitenAntwort = null;
  speicherAntwort = { ok: true, content: GESCHRIEBEN };
  speicherUnterAntwort = { ok: true, path: ORDNER + 'Kopie.md', content: GESCHRIEBEN };
  // Zeitstempel aus, außer im Fall, der sie prüft.
  state.frontmatterTimestamps = { createdEnabled: false, updatedEnabled: false };
});

describe('4T-003420: der geschriebene Stand bleibt beim gespeicherten Reiter', () => {
  it('Speichern: Reiter davor während des Schreibens geschlossen', async () => {
    const { b, c } = aufbauen();
    speicherAntwort = offen();
    const lauf = saveTab(0, 1);
    await bisAufgerufen(() => aufrufe.saveFile.length === 1);
    expect(await closeTab(0, 0)).not.toBe(false);
    speicherAntwort.freigeben({ ok: true, content: GESCHRIEBEN });
    expect(await lauf).toBe(true);
    expect(c.content).toBe(TEXT.C);
    expect(b.content).toBe(GESCHRIEBEN);
  });

  it('«Speichern unter…»: Reiter davor während des Dialogs geschlossen', async () => {
    const { b, c } = aufbauen();
    speicherUnterAntwort = offen();
    const lauf = saveTabAs(0, 1);
    await bisAufgerufen(() => aufrufe.saveFileAs.length === 1);
    await closeTab(0, 0);
    speicherUnterAntwort.freigeben({ ok: true, path: ORDNER + 'Kopie.md', content: GESCHRIEBEN });
    expect(await lauf).toBe(true);
    expect(c.content).toBe(TEXT.C);
    expect(b.content).toBe(GESCHRIEBEN);
  });

  it('«Speichern unter…» auf das eigene Dokument: Reiter davor geschlossen', async () => {
    const { b, c } = aufbauen();
    // Das Ziel ist das eigene Dokument, und der Hauptprozess hält an; der
    // gewöhnliche Speicher-Weg übernimmt (schreibeReiter).
    speicherUnterAntwort = offen();
    const lauf = saveTabAs(0, 1);
    await bisAufgerufen(() => aufrufe.saveFileAs.length === 1);
    await closeTab(0, 0);
    speicherUnterAntwort.freigeben({ ok: false, eigenesZiel: true, reason: 'splitPending' });
    expect(await lauf).toBe(true);
    expect(aufrufe.saveFile).toHaveLength(1);
    expect(c.content).toBe(TEXT.C);
    expect(b.content).toBe(GESCHRIEBEN);
  });

  it('der gespeicherte Reiter selbst wird während des Schreibens geschlossen', async () => {
    const { b, c } = aufbauen();
    speicherAntwort = offen();
    const lauf = saveTab(0, 1);
    await bisAufgerufen(() => aufrufe.saveFile.length === 1);
    // Geschlossen mit «Verwerfen»; der Nachbar rückt auf die Stelle.
    state.panes[0].tabs.splice(state.panes[0].tabs.indexOf(b), 1);
    speicherAntwort.freigeben({ ok: true, content: GESCHRIEBEN });
    await lauf;
    expect(c.content).toBe(TEXT.C);
    expect(state.panes[0].tabs).toEqual([expect.anything(), c]);
  });

  it('der Reiter wandert während des Schreibens in die andere Spalte', async () => {
    const { b, c, d } = aufbauen({ zweiSpalten: true });
    speicherAntwort = offen();
    const lauf = saveTab(0, 1);
    await bisAufgerufen(() => aufrufe.saveFile.length === 1);
    state.panes[0].tabs.splice(1, 1);
    state.panes[1].tabs.push(b);
    speicherAntwort.freigeben({ ok: true, content: GESCHRIEBEN });
    expect(await lauf).toBe(true);
    expect(c.content).toBe(TEXT.C);
    expect(d.content).toBe(TEXT.A);
    expect(b.content).toBe(GESCHRIEBEN);
  });

  it('Zeitstempel an, gewöhnliches Speichern, Reiter davor geschlossen', async () => {
    const { b, c } = aufbauen();
    state.frontmatterTimestamps = {
      createdEnabled: false,
      createdField: 'created',
      updatedEnabled: true,
      updatedField: 'updated',
      format: 'date',
      autoCreate: false,
    };
    speicherAntwort = { ok: true };
    zeitenAntwort = offen();
    const lauf = saveTab(0, 1);
    await bisAufgerufen(() => aufrufe.getFileTimes === 1);
    await closeTab(0, 0);
    zeitenAntwort.freigeben({ birthtimeMs: 0 });
    expect(await lauf).toBe(true);
    expect(c.content).toBe(TEXT.C);
    expect(b.content).toMatch(/^---\nupdated: \d{4}-\d{2}-\d{2}\n---\n# Gespeichert wird dieses/);
    // Geschrieben wurde der gestempelte Text des gespeicherten Reiters.
    expect(aufrufe.saveFile[0].inhalt).toBe(b.content);
  });

  // Zweitblick Runde 1, Befund 2: Ist der Reiter beim Halt auf dem eigenen
  // Dokument inzwischen geschlossen, wird nichts mehr geschrieben.
  it('«Speichern unter…» auf das eigene Dokument: der Reiter selbst geschlossen', async () => {
    const { b, c } = aufbauen();
    speicherUnterAntwort = offen();
    const lauf = saveTabAs(0, 1);
    await bisAufgerufen(() => aufrufe.saveFileAs.length === 1);
    state.panes[0].tabs.splice(state.panes[0].tabs.indexOf(b), 1);
    speicherUnterAntwort.freigeben({ ok: false, eigenesZiel: true, reason: 'splitPending' });
    expect(await lauf).toBe(false);
    expect(aufrufe.saveFile).toHaveLength(0);
    expect(c.content).toBe(TEXT.C);
  });

  // Zweitblick Runde 1, Befund 1: Übernimmt «Speichern unter…» Werte in den
  // Text (hier die Zeitstempel), baut die Ansicht des Reiters an seiner
  // jetzigen Stelle neu auf, auch wenn davor ein Reiter geschlossen wurde.
  it('«Speichern unter…» mit Zeitstempeln: die Ansicht folgt nach dem Schließen davor', async () => {
    const { b, c } = aufbauen();
    state.frontmatterTimestamps = {
      createdEnabled: false,
      createdField: 'created',
      updatedEnabled: true,
      updatedField: 'updated',
      format: 'date',
      autoCreate: false,
    };
    speicherUnterAntwort = offen();
    const lauf = saveTabAs(0, 1);
    await bisAufgerufen(() => aufrufe.saveFileAs.length === 1);
    await closeTab(0, 0);
    expect(state.panes[0].activeIndex).toBe(0);
    gerendert = 0;
    speicherUnterAntwort.freigeben({ ok: true, path: ORDNER + 'Kopie.md' });
    expect(await lauf).toBe(true);
    expect(c.content).toBe(TEXT.C);
    expect(b.content).toMatch(/^---\nupdated: \d{4}-\d{2}-\d{2}\n---\n/);
    expect(gerendert).toBeGreaterThan(0);
  });
});
