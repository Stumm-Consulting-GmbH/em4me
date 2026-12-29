// @vitest-environment jsdom
// 4T-003455 (Epic 3E-000500): Getippte Block-Eigenschaften überstehen jeden
// Neubau der Felder: Neuaufbau der Seitenleiste, Wechsel des Blocks und des
// Dokuments, Nachricht über geänderte Daten. Gemessen wird am echten Panel;
// das Schreiben dauert, und danach kommt wie im Programm die Nachricht über
// die geänderten Daten auch im eigenen Fenster an.
//
// Gerüst wie in block-eigenschaften-speichern-fehlschlag.test.js.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import de from '../../../src/i18n/de.json';

global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const lauf = vi.hoisted(() => ({ hinweise: [], menue: null }));

// Vollständige Attrappe: Mit dem Original als Grundlage bände sich das
// Melde-Modul beim Laden des Originals an dessen echte Statusleiste.
vi.mock('../../../src/renderer/modules/views/views.js', () => ({
  showStatusbarHint: (key, opts) => lauf.hinweise.push({ key, ...opts }),
  persistSetting: async () => true,
  isAllEmpty: () => false,
}));
vi.mock(
  '../../../src/renderer/modules/properties/properties-suggest.js',
  async (importOriginal) => ({
    ...(await importOriginal()),
    openFieldSuggestMenu: (_anker, _gruppen, rueckrufe) => {
      lauf.menue = rueckrufe;
    },
  }),
);
vi.mock('../../../src/renderer/modules/properties/properties-types.js', async (importOriginal) => ({
  ...(await importOriginal()),
  refreshProfileResolution: async () => {},
}));

// Abschnitt der Block-Eigenschaften beider Spalten, wie ihn index.html trägt.
for (const gruppe of document.querySelectorAll('.pane-group')) {
  gruppe.insertAdjacentHTML(
    'beforeend',
    `<section class="sidebar-blockprops">
       <div class="block-props-empty" hidden></div>
       <div class="block-props-suspended" hidden></div>
       <div class="block-props-anchorbar">
         <select class="block-props-anchor-select"></select>
         <button type="button" class="block-props-rename-btn"></button>
       </div>
       <div class="block-props-no-anchor" hidden>
         <button type="button" class="block-props-create-btn"></button>
       </div>
       <div class="block-props-duplicate" hidden></div>
       <div class="block-props-fields"></div>
       <button type="button" class="block-props-add-btn"></button>
       <div class="block-props-orphans" hidden>
         <div class="block-props-orphans-list"></div>
       </div>
     </section>`,
  );
}

const { state, getPaneEls } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const panel = await import('../../../src/renderer/modules/properties/block-props-panel.js');
const speichern = await import('../../../src/renderer/modules/properties/block-props-save.js');

const PFAD = 'C:/bereich/doku.md';
const ANDERES = 'C:/bereich/anderes.md';
const TEXT = 'Erster Absatz ^a1\n\nZweiter Absatz ^b2\n\nOhne Anker\n';
const VERZOEGERUNG = 500; // Wartezeit des Speicherns nach der letzten Eingabe
const DAUER = 30; // so lange dauert ein Schreiben

// Inhalt der Begleitdateien je Dokument.
let platte;
let zeile;
let reiter;
let schreibe;

// Schreiben, die im Fall ohne Antwort bleiben; danach scheitern sie, damit
// kein Auftrag in den nächsten Fall reicht.
const haengend = [];
const ohneAntwort = () => new Promise((ja) => haengend.push(ja));

const kopie = (wert) => JSON.parse(JSON.stringify(wert));
const warte = (ms) => vi.advanceTimersByTimeAsync(ms);
const els = () => getPaneEls(0);
const wertFeld = (nr = 0) =>
  els().blockPropsFields.querySelectorAll('.properties-field-value input')[nr];
const werte = (pfad, anker) => platte[pfad][anker] && platte[pfad][anker].values;
const melde = (pfad) =>
  panel.handleBlockDataChanged({ path: pfad, blockData: kopie(platte[pfad]) });

function tippe(text) {
  wertFeld().value = text;
  wertFeld().dispatchEvent(new Event('input', { bubbles: true }));
}

function setzeSchreibmarke(aufZeile) {
  zeile = aufZeile;
  panel.scheduleBlockPropsCursorUpdate(0);
}

panel.initBlockPropsPanel();

beforeEach(async () => {
  vi.useFakeTimers();
  lauf.hinweise.length = 0;
  lauf.menue = null;
  zeile = 1;
  platte = {
    [PFAD]: {
      a1: { values: { titel: 'x' }, updated: null },
      b2: { values: { titel: 'zwei', extra: 'e' }, updated: null },
    },
    [ANDERES]: { a1: { values: { titel: 'fremd' }, updated: null } },
  };
  // Das eigene Fenster hört die Nachricht über die geänderten Daten mit; sie
  // geht im Hauptprozess vor der Antwort hinaus.
  schreibe = async (pfad, anker, neu) => {
    await new Promise((r) => setTimeout(r, DAUER));
    if (Object.keys(neu).length === 0) delete platte[pfad][anker];
    else platte[pfad][anker] = { values: neu, updated: null };
    melde(pfad);
    return { ok: true };
  };
  window.api.writeBlockData = vi.fn((pfad, anker, neu) => schreibe(pfad, anker, kopie(neu)));
  window.api.readBlockData = vi.fn(async (pfad) => ({ ok: true, blockData: kopie(platte[pfad]) }));
  paneEditors[0] = {
    state: {
      selection: { main: { head: 0 } },
      doc: { toString: () => TEXT, lineAt: () => ({ number: zeile }) },
    },
    dispatch: vi.fn(),
  };
  reiter = [PFAD, ANDERES].map((path) => ({ path, content: TEXT, editMode: true }));
  state.panes[0].tabs = reiter;
  state.panes[0].activeIndex = 0;
  state.blockProps.visibleByPane[0] = true;
  state.blockProps.activeAnchorByPane[0] = null;
  state.properties.profileByPane[0] = null;
  await panel.renderBlockProps(0);
  expect(wertFeld().value).toBe('x');
});

afterEach(async () => {
  if (document.activeElement) document.activeElement.blur();
  for (const antworte of haengend.splice(0)) antworte({ ok: false, code: 'busy' });
  await warte(2000);
  vi.useRealTimers();
});

describe('Neuaufbau der Seitenleiste (4T-003455)', () => {
  it('eine wartende Eingabe steht danach im Feld und geht beim Weitertippen nicht verloren', async () => {
    tippe('xneu');
    await panel.renderBlockProps(0);
    expect(wertFeld().value).toBe('xneu');
    wertFeld().focus();
    await warte(DAUER);
    tippe(`${wertFeld().value}!`);
    await warte(VERZOEGERUNG + DAUER);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu!' });
  });

  it('eine Eingabe, die gerade geschrieben wird, steht danach im Feld', async () => {
    tippe('xneu');
    await warte(VERZOEGERUNG);
    expect(window.api.writeBlockData).toHaveBeenCalledTimes(1);
    await panel.renderBlockProps(0);
    expect(wertFeld().value).toBe('xneu');
  });

  it('das Schreiben endet, während noch der ältere Stand gelesen wird', async () => {
    tippe('xneu');
    const alt = kopie(platte[PFAD]);
    window.api.readBlockData = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 2 * DAUER));
      return { ok: true, blockData: alt };
    });
    const fertig = panel.renderBlockProps(0);
    await warte(2 * DAUER);
    await fertig;
    expect(wertFeld().value).toBe('xneu');
    expect(state.blockProps.dataByPane[0].a1.values).toEqual({ titel: 'xneu' });
  });

  it.each([
    ['mit Schreibmarke im Feld', true],
    ['ohne Schreibmarke im Feld', false],
  ])('eine Eingabe während des Lesens bleibt, %s', async (_art, imFeld) => {
    if (imFeld) wertFeld().focus();
    const feldVorher = wertFeld();
    const fertig = panel.renderBlockProps(0);
    tippe('xneu');
    await fertig;
    expect(wertFeld().value).toBe('xneu');
    // Wer gerade tippt, behält sein Feld samt Schreibmarke.
    if (imFeld) expect(wertFeld()).toBe(feldVorher);
    await warte(VERZOEGERUNG + DAUER);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu' });
  });

  it('ein Schreiben ohne Antwort hält den Neuaufbau nicht auf', async () => {
    schreibe = ohneAntwort;
    tippe('xneu');
    await panel.renderBlockProps(0);
    expect(wertFeld().value).toBe('xneu');
  });

  it('ein Schreiben ohne Antwort verdeckt keinen später gespeicherten Stand', async () => {
    const gut = schreibe;
    schreibe = ohneAntwort;
    tippe('alt');
    await warte(VERZOEGERUNG);
    schreibe = gut;
    tippe('neu');
    await warte(VERZOEGERUNG + DAUER);
    await panel.renderBlockProps(0);
    expect(wertFeld().value).toBe('neu');
  });

  it('nach einem gescheiterten Schreiben zeigt das Feld, was gespeichert ist', async () => {
    schreibe = async () => ({ ok: false, error: 'busy', code: 'busy' });
    tippe('xneu');
    await panel.renderBlockProps(0);
    await warte(DAUER);
    expect(wertFeld().value).toBe('x');
    expect(lauf.hinweise.some((h) => h.error)).toBe(true);
    await panel.renderBlockProps(0);
    expect(wertFeld().value).toBe('x');
  });

  it('das Schreiben scheitert, während gelesen wird: das Feld zeigt, was gespeichert ist', async () => {
    const lies = window.api.readBlockData;
    window.api.readBlockData = vi.fn(async (pfad) => {
      await new Promise((r) => setTimeout(r, 2 * DAUER));
      return lies(pfad);
    });
    schreibe = async () => {
      await new Promise((r) => setTimeout(r, DAUER));
      return { ok: false, error: 'busy', code: 'busy' };
    };
    tippe('xneu');
    const fertig = panel.renderBlockProps(0);
    await warte(2 * DAUER);
    await fertig;
    expect(wertFeld().value).toBe('x');
    await warte(DAUER);
    expect(wertFeld().value).toBe('x');
  });

  it('ein älteres Schreiben scheitert, während das jüngere läuft: das Feld zeigt die jüngere Eingabe', async () => {
    schreibe = ohneAntwort;
    tippe('eins');
    await warte(VERZOEGERUNG);
    tippe('zwei');
    await warte(VERZOEGERUNG);
    haengend.shift()({ ok: false, code: 'busy' });
    await warte(DAUER);
    expect(wertFeld().value).toBe('zwei');
    expect(state.blockProps.dataByPane[0].a1.values).toEqual({ titel: 'zwei' });
  });

  it('die späte Antwort eines überholten Schreibens lässt laufende Schreiben gelten', async () => {
    const gut = schreibe;
    const tippeUndWarte = async (text, art) => {
      schreibe = art;
      tippe(text);
      await warte(VERZOEGERUNG + DAUER);
    };
    await tippeUndWarte('eins', ohneAntwort);
    await tippeUndWarte('zwei', gut);
    await tippeUndWarte('drei', ohneAntwort);
    await tippeUndWarte('vier', ohneAntwort);
    haengend.shift()({ ok: true });
    await warte(DAUER);
    haengend.pop()({ ok: false, code: 'busy' });
    await warte(DAUER);
    expect(wertFeld().value).toBe('drei');
  });

  it('Gegenprobe: eine Änderung von außen steht nach dem Neuaufbau im Feld', async () => {
    platte[PFAD].a1.values.titel = 'von außen';
    await panel.renderBlockProps(0);
    expect(wertFeld().value).toBe('von außen');
    expect(window.api.writeBlockData).not.toHaveBeenCalled();
  });
});

describe('Wechsel des Blocks kurz nach der Eingabe (4T-003455)', () => {
  it('die Eingabe steht am verlassenen Block, der neue bleibt unverändert', async () => {
    tippe('xneu');
    setzeSchreibmarke(3);
    await warte(100);
    expect(wertFeld().value).toBe('zwei');
    await warte(VERZOEGERUNG + DAUER);
    expect(platte[PFAD]).toEqual({
      a1: { values: { titel: 'xneu' }, updated: null },
      b2: { values: { titel: 'zwei', extra: 'e' }, updated: null },
    });
  });

  it('auf einen Absatz ohne Anker: die Eigenschaften des Blocks bleiben erhalten', async () => {
    tippe('xneu');
    setzeSchreibmarke(5);
    await warte(100 + VERZOEGERUNG + DAUER);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu' });
  });

  it('und sofort zurück: das Feld zeigt die Eingabe', async () => {
    tippe('xneu');
    setzeSchreibmarke(3);
    await warte(100);
    setzeSchreibmarke(1);
    await warte(100);
    expect(wertFeld().value).toBe('xneu');
  });

  it('Gegenprobe: ohne Eingabe schreibt der Wechsel nichts', async () => {
    setzeSchreibmarke(3);
    await warte(100 + VERZOEGERUNG);
    expect(window.api.writeBlockData).not.toHaveBeenCalled();
  });
});

describe('Wechsel des Dokuments kurz nach der Eingabe (4T-003455)', () => {
  it('die Eingabe steht am verlassenen Dokument', async () => {
    tippe('xneu');
    state.panes[0].activeIndex = 1;
    await panel.renderBlockProps(0);
    expect(wertFeld().value).toBe('fremd');
    await warte(VERZOEGERUNG + DAUER);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu' });
    expect(werte(ANDERES, 'a1')).toEqual({ titel: 'fremd' });
  });

  it('eine Eingabe während des Ladens gehört noch zum verlassenen Dokument', async () => {
    wertFeld().focus();
    state.panes[0].activeIndex = 1;
    const fertig = panel.renderBlockProps(0);
    tippe('xneu');
    await fertig;
    expect(wertFeld().value).toBe('fremd');
    expect(state.blockProps.dataByPane[0].a1.values).toEqual({ titel: 'fremd' });
    await warte(VERZOEGERUNG + DAUER);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu' });
    expect(werte(ANDERES, 'a1')).toEqual({ titel: 'fremd' });
  });
});

describe('Wechsel zu einem Dokument ohne Block-Eigenschaften (4T-003455)', () => {
  it.each([
    ['noch nicht gespeichert', null],
    ['mit unlesbarer Begleitdatei', ANDERES],
  ])('%s: die Felder verschwinden, die Eingabe ist gespeichert', async (_art, pfad) => {
    const lies = window.api.readBlockData;
    window.api.readBlockData = vi.fn(async (p) => (p === ANDERES ? { ok: false } : lies(p)));
    reiter[1].path = pfad;
    tippe('xneu');
    state.panes[0].activeIndex = 1;
    await panel.renderBlockProps(0);
    expect(wertFeld()).toBeUndefined();
    expect(els().blockPropsAddBtn.hidden).toBe(true);
    await warte(VERZOEGERUNG + DAUER);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu' });
    state.panes[0].activeIndex = 0;
    await panel.renderBlockProps(0);
    expect(wertFeld().value).toBe('xneu');
    expect(els().blockPropsAddBtn.hidden).toBe(false);
  });

  it('bei gleicher Kennung gehen Felder danach nicht ohne Meldung verloren', async () => {
    window.api.readBlockData = vi.fn(async () => ({ ok: false }));
    window.api.writeBlockData = vi.fn(async () => ({ ok: false }));
    state.panes[0].activeIndex = 1;
    await panel.renderBlockProps(0);
    setzeSchreibmarke(1);
    await warte(200);
    els().blockPropsAddBtn.click();
    els().blockPropsFields.querySelector('.properties-field-key').value = 'titel';
    tippe('neu');
    await warte(VERZOEGERUNG + DAUER);
    expect(window.api.writeBlockData).toHaveBeenCalledWith(ANDERES, 'a1', { titel: 'neu' });
    expect(lauf.hinweise.some((h) => h.error)).toBe(true);
  });

  it('eine Eingabe während des Ladens geht auch dann nicht verloren', async () => {
    window.api.readBlockData = vi.fn(async () => ({ ok: false }));
    state.panes[0].activeIndex = 1;
    const fertig = panel.renderBlockProps(0);
    tippe('xneu');
    await fertig;
    await warte(VERZOEGERUNG + DAUER);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu' });
    expect(werte(ANDERES, 'a1')).toEqual({ titel: 'fremd' });
  });
});

describe('Nachricht über geänderte Daten kurz nach der Eingabe (4T-003455)', () => {
  it('eine wartende Eingabe bleibt, auch wenn das Feld verlassen ist', async () => {
    tippe('xneu');
    melde(PFAD);
    expect(wertFeld().value).toBe('xneu');
    await warte(VERZOEGERUNG + DAUER);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu' });
  });

  it('die Nachricht zu einem älteren Schreiben ersetzt das jüngere nicht', async () => {
    tippe('eins');
    await warte(VERZOEGERUNG + DAUER);
    const aelter = kopie(platte[PFAD]);
    tippe('zwei');
    await warte(VERZOEGERUNG);
    expect(window.api.writeBlockData).toHaveBeenCalledTimes(2);
    panel.handleBlockDataChanged({ path: PFAD, blockData: aelter });
    expect(wertFeld().value).toBe('zwei');
    expect(state.blockProps.dataByPane[0].a1.values).toEqual({ titel: 'zwei' });
  });
});

describe('Komplett-Übernahme eines Profils während einer Eingabe (4T-003455)', () => {
  it('Eingabe und neue Felder bleiben beide erhalten', async () => {
    state.properties.profileByPane[0] = { fields: [] };
    panel.addBlockPropsField(0);
    lauf.menue.onBulk({ map: { status: '' } });
    tippe('xneu');
    await warte(VERZOEGERUNG + 2 * DAUER);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu', status: '' });
  });

  it('scheitert die Übernahme, behält das Feld Eingabe und Schreibmarke', async () => {
    const gut = schreibe;
    schreibe = async () => {
      await new Promise((r) => setTimeout(r, DAUER));
      return { ok: false, error: 'busy', code: 'busy' };
    };
    state.properties.profileByPane[0] = { fields: [] };
    panel.addBlockPropsField(0);
    lauf.menue.onBulk({ map: { status: '' } });
    const feld = wertFeld();
    feld.focus();
    tippe('xneu');
    schreibe = gut;
    await warte(2 * DAUER);
    expect(lauf.hinweise.some((h) => h.error)).toBe(true);
    expect(wertFeld()).toBe(feld);
    await warte(VERZOEGERUNG + DAUER);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu', status: '' });
  });
});

// Chromium meldet eine geänderte Eingabe mit `change`, wenn ihr angewähltes
// Feld entfernt wird; jsdom tut das nicht. Nachgebildet für das Leeren der
// Felder über innerHTML, den einzigen Weg, auf dem das Panel sie entfernt.
function meldeBeimEntfernen() {
  const behaelter = els().blockPropsFields;
  const { get, set } = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  let vorher = null;
  let gemeldet = 0;
  const merke = (e) => (vorher = e.target.value);
  behaelter.addEventListener('focusin', merke);
  Object.defineProperty(behaelter, 'innerHTML', {
    configurable: true,
    get() {
      return get.call(this);
    },
    set(inhalt) {
      const feld = document.activeElement;
      if (this.contains(feld) && feld.value !== vorher) {
        gemeldet++;
        feld.dispatchEvent(new Event('change', { bubbles: true }));
        feld.blur();
      }
      set.call(this, inhalt);
    },
  });
  return {
    anzahl: () => gemeldet,
    ende: () => {
      delete behaelter.innerHTML;
      behaelter.removeEventListener('focusin', merke);
    },
  };
}

describe('Das angewählte Feld meldet seine Eingabe beim Entfernen (4T-003455)', () => {
  let meldung;
  beforeEach(() => (meldung = meldeBeimEntfernen()));
  afterEach(() => meldung.ende());

  const zuReiter = async (pfad) => {
    reiter[1].path = pfad;
    state.panes[0].activeIndex = 1;
    await panel.renderBlockProps(0);
  };
  const zuZeile = async (nr) => {
    setzeSchreibmarke(nr);
    await warte(100);
  };
  const wege = [
    ['neue Datei', () => zuReiter(null)],
    ['anderes Dokument', () => zuReiter(ANDERES)],
    [
      'Dokument mit unlesbarer Begleitdatei',
      () => {
        window.api.readBlockData = vi.fn(async () => ({ ok: false }));
        return zuReiter(ANDERES);
      },
    ],
    ['anderer Absatz', () => zuZeile(3)],
    ['Absatz ohne Kennung', () => zuZeile(5)],
  ];

  it.each(
    wege.flatMap(([name, wechsle]) => [
      [name, 'sofort', 0, wechsle],
      [name, 'nach einer Pause', 2 * VERZOEGERUNG, wechsle],
    ]),
  )('%s, %s: nur der verlassene Block ändert sich', async (_name, _wann, pause, wechsle) => {
    const soll = kopie(platte);
    soll[PFAD].a1.values.titel = 'xneu';
    wertFeld().focus();
    tippe('xneu');
    await warte(pause);
    await wechsle();
    expect(meldung.anzahl()).toBe(1);
    await warte(2 * VERZOEGERUNG);
    expect(platte).toEqual(soll);
  });

  it('ohne gezeigte Felder plant keine Meldung ein Speichern ein', async () => {
    speichern.leereFelder(0, els());
    speichern.scheduleSaveBlockProps(0);
    expect(state.blockProps.saveTimers[0]).toBeFalsy();
    await warte(2 * VERZOEGERUNG);
    expect(window.api.writeBlockData).not.toHaveBeenCalled();
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'x' });
  });

  it('eine Eingabe gleich nach dem Wechsel steht am neuen Block', async () => {
    wertFeld().focus();
    tippe('xneu');
    await zuZeile(3);
    wertFeld().focus();
    tippe('zwei neu');
    await warte(2 * VERZOEGERUNG);
    expect(werte(PFAD, 'a1')).toEqual({ titel: 'xneu' });
    expect(werte(PFAD, 'b2')).toEqual({ titel: 'zwei neu', extra: 'e' });
  });
});
