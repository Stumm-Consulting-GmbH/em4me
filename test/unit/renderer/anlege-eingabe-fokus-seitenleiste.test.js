// @vitest-environment jsdom
// 4T-002322: Das offene Anlege-Feld des Bereichs-Panels beim Umschalten eines
// anderen Panels.
//
// Gemessen wird am echten Neuaufbau der Seitenleiste (applySidebarVisibility in
// panels/panels.js) und am echten Feld (area-panel-anlage.js); nachgestellt sind
// nur Markup und Registrierung der Panels; die Layout-Ereignisse laufen über den
// echten Empfang (app-settings-broadcasts.js). jsdom verhält sich beim Umhängen
// eines Elements wie der Browser: Es verliert den Fokus. Wohin eine echte Taste
// danach geht, sagt hier document.activeElement; Textannahme selbst kennt jsdom
// nicht, das bleibt dem Ablauf-Fall.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import './api-stub.js';

vi.mock('../../../src/renderer/modules/views/views.js', async (original) => ({
  ...(await original()),
  showStatusbarHint: () => {},
}));

const gruppe = document.querySelector('.pane-group');
gruppe.insertAdjacentHTML(
  'beforeend',
  `<aside class="pane-sidebar pane-sidebar-left">
     <section class="sidebar-area"><h2 class="sidebar-section-title"></h2>
       <div class="area-tree"></div><div class="area-files"></div></section>
     <section class="sidebar-notes"><h2 class="sidebar-section-title"></h2>
       <textarea class="notes-feld"></textarea></section>
   </aside>
   <div class="splitter sidebar-splitter-left"></div>
   <aside class="pane-sidebar pane-sidebar-right">
     <section class="sidebar-calendar"><h2 class="sidebar-section-title"></h2></section>
     <section class="sidebar-clock"><h2 class="sidebar-section-title"></h2></section>
   </aside>
   <div class="splitter sidebar-splitter-right"></div>
   <textarea class="dokument"></textarea>`,
);

const { getPaneEls, state } = await import('../../../src/renderer/modules/app/app-state.js');
const {
  registerSidebarPanel,
  applySidebarLayout,
  resetSidebarLayoutStateForTests,
  setActivePanelForColumn,
  setIconHeadings,
  setPanelHeightMode,
} = await import('../../../src/renderer/modules/sidebar-layout.js');
const { applySidebarVisibility } = await import('../../../src/renderer/modules/panels/panels.js');
const { setSidebarCollapsed } =
  await import('../../../src/renderer/modules/panels/sidebar-collapse.js');
const { registerSettingsBroadcasts } =
  await import('../../../src/renderer/modules/app/app-settings-broadcasts.js');
const { halteFokusBeimPanelKnopf } =
  await import('../../../src/renderer/modules/app/app-bindings.js');
const { erstelleAnlageWege } = await import('../../../src/renderer/modules/area-panel-anlage.js');

const sichtbar = { area: true, notes: true, calendar: false, clock: false };
const els = getPaneEls(0);

// Die Ereignisse des Anordnungs-Modells sollen die Seitenleiste wie in der
// Anwendung neu aufbauen; die übrigen Meldewege des Hauptprozesses bleiben stumm.
window.api.reportMenuState = () => {};
// Die Module halten das Stub-Objekt selbst, deshalb füllt ein Prototyp auf Zeit
// die fehlenden Meldewege statt eines Ersatz-Objekts.
const vorgabe = Object.getPrototypeOf(window.api);
Object.setPrototypeOf(window.api, new Proxy({}, { get: () => () => {} }));
registerSettingsBroadcasts({ initDone: () => true });
Object.setPrototypeOf(window.api, vorgabe);

function melde(id) {
  registerSidebarPanel({
    id,
    titleKey: `panel.${id}`,
    sectionClass: `sidebar-${id}`,
    getVisible: () => sichtbar[id],
    applyVisibility: () => {},
    toggle: () => {},
  });
}

// Wie die Panel-Module: erst das hidden der Fläche, dann der Neuaufbau.
function schalteUm(id) {
  sichtbar[id] = !sichtbar[id];
  gruppe.querySelector(`.sidebar-${id}`).hidden = !sichtbar[id];
  applySidebarVisibility(0);
}

const links = () => gruppe.querySelector('.pane-sidebar-left');
const rechts = () => gruppe.querySelector('.pane-sidebar-right');
const aufbau = (behaelter) => [...behaelter.children].map((kind) => kind.classList[0]);

// Welche Flächen nimmt ein Schritt aus ihrem Behälter, auch nur kurz?
async function umgehaengt(schritt) {
  const waechter = new MutationObserver(() => {});
  for (const behaelter of [links(), rechts()]) waechter.observe(behaelter, { childList: true });
  const ergebnis = schritt();
  const eintraege = waechter.takeRecords();
  waechter.disconnect();
  await ergebnis;
  return eintraege
    .flatMap((eintrag) => [...eintrag.removedNodes])
    .filter((knoten) => knoten.tagName === 'SECTION')
    .map((knoten) => knoten.classList[0]);
}

const wege = erstelleAnlageWege({
  render: async () => {},
  listingVerwerfen: () => {},
  ausgewaehlterOrdner: () => '/b',
  istGleicherPfad: (a, b) => a === b,
  istAufgeklappt: () => true,
  setzeAufgeklappt: () => {},
});

// Wo der Fokus steht, als kurze Angabe; ein DOM-Vergleich druckte im roten
// Fall die ganze Seite.
const fokus = () => document.activeElement.className || document.activeElement.tagName;

async function oeffneFeld(text) {
  await wege.neueDatei(0);
  const feld = els.areaFiles.querySelector('.area-new-file-input');
  feld.value = text;
  feld.setSelectionRange(3, 5);
  return feld;
}

describe('Anlege-Feld im Bereichs-Panel, während ein Panel umgeschaltet wird', () => {
  beforeEach(async () => {
    resetSidebarLayoutStateForTests();
    state.sidebarCollapsed = { left: [false, false], right: [false, false] };
    Object.assign(sichtbar, { area: true, notes: true, calendar: false, clock: false });
    for (const id of ['area', 'notes', 'calendar', 'clock']) {
      melde(id);
      gruppe.querySelector(`.sidebar-${id}`).hidden = !sichtbar[id];
    }
    await applySidebarLayout(
      {
        left: [{ panels: ['area'] }, { panels: ['notes'] }],
        right: [{ panels: ['calendar'] }, { panels: ['clock'] }],
      },
      { persist: false },
    );
    state.areaPath = '/b';
    els.areaFiles.textContent = '';
    applySidebarVisibility(0);
  });

  it('Anker: Das Feld ist offen, trägt den Fokus und die Schreibmarke', async () => {
    const feld = await oeffneFeld('Protokoll');
    expect(fokus()).toBe(feld.className);
    expect([feld.selectionStart, feld.selectionEnd]).toEqual([3, 5]);
  });

  it('behält Fokus und Schreibmarke, wenn ein Panel der anderen Seite erscheint', async () => {
    const feld = await oeffneFeld('Protokoll');
    schalteUm('calendar');
    expect(feld.isConnected).toBe(true);
    expect(feld.value).toBe('Protokoll');
    expect(fokus()).toBe(feld.className);
    expect([feld.selectionStart, feld.selectionEnd]).toEqual([3, 5]);
  });

  it('behält den Fokus, wenn ein Panel derselben Seite verschwindet', async () => {
    const feld = await oeffneFeld('Protokoll');
    schalteUm('notes');
    expect(fokus()).toBe(feld.className);
  });

  it('behält den Fokus im Feld für einen neuen Unterordner', async () => {
    els.areaTree.innerHTML = '<div class="area-dir-row" title="/b"></div>';
    await wege.neuerOrdner(0, '/b');
    const feld = els.areaTree.querySelector('.area-new-folder-input');
    expect(fokus()).toBe(feld.className);
    schalteUm('calendar');
    expect(fokus()).toBe(feld.className);
  });

  it('behält den Fokus auch in einem anderen Eingabefeld der Seitenleiste', () => {
    const feld = gruppe.querySelector('.notes-feld');
    feld.focus();
    schalteUm('calendar');
    expect(fokus()).toBe(feld.className);
  });

  it('eine Taste nach dem Umschalten geht an das Feld', async () => {
    const feld = await oeffneFeld('Protokoll');
    const ziele = [];
    const merke = (e) => ziele.push(e.target === feld ? 'feld' : e.target.tagName);
    window.addEventListener('keydown', merke);
    schalteUm('calendar');
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    window.removeEventListener('keydown', merke);
    expect(ziele).toEqual(['feld']);
  });

  it('Gegenprobe: Der getippte Name überlebt, und ein Klick setzt den Fokus wieder', async () => {
    const feld = await oeffneFeld('Protokoll');
    schalteUm('calendar');
    feld.focus();
    expect(fokus()).toBe(feld.className);
    expect(feld.value).toBe('Protokoll');
    expect([feld.selectionStart, feld.selectionEnd]).toEqual([3, 5]);
  });

  it('Gegenprobe: Ein Fokus außerhalb des Feldes bleibt, wo er ist', async () => {
    await oeffneFeld('Protokoll');
    const dokument = gruppe.querySelector('.dokument');
    dokument.focus();
    schalteUm('calendar');
    expect(fokus()).toBe('dokument');
  });
});

describe('Neuaufbau der Seitenleiste (4T-002322): Reihenfolge und Umhängen', () => {
  const GRUPPIERT = {
    left: [{ panels: ['notes', 'calendar'], active: 'notes' }, { panels: ['area'] }],
    right: [{ panels: ['clock'] }],
  };

  beforeEach(async () => {
    resetSidebarLayoutStateForTests();
    state.sidebarCollapsed = { left: [false, false], right: [false, false] };
    Object.assign(sichtbar, { area: true, notes: true, calendar: true, clock: true });
    for (const id of ['area', 'notes', 'calendar', 'clock']) {
      melde(id);
      gruppe.querySelector(`.sidebar-${id}`).hidden = false;
    }
    state.areaPath = '/b';
    els.areaFiles.textContent = '';
    await applySidebarLayout(GRUPPIERT, { persist: false });
    applySidebarVisibility(0);
  });

  it('baut Reiterleiste, Höhen-Griff und Flächen in der Reihenfolge der Anordnung', () => {
    expect(aufbau(links())).toEqual([
      'sidebar-slot-tabs',
      'sidebar-notes',
      'sidebar-calendar',
      'sidebar-panel-resizer',
      'sidebar-area',
      'sidebar-collapse-strip',
    ]);
    expect(aufbau(rechts())).toEqual(['sidebar-clock', 'sidebar-collapse-strip']);
  });

  it('ein zweiter Lauf lässt die Reihenfolge stehen und hängt keine Fläche um', async () => {
    const vorher = [aufbau(links()), aufbau(rechts())];
    const flaechen = [...links().querySelectorAll('section')];
    expect(await umgehaengt(() => applySidebarVisibility(0))).toEqual([]);
    expect([aufbau(links()), aufbau(rechts())]).toEqual(vorher);
    expect([...links().querySelectorAll('section')]).toEqual(flaechen);
  });

  it('Aus- und Einblenden eines Panels hängt keine Fläche um und führt zum alten Aufbau', async () => {
    const vorher = aufbau(links());
    expect(await umgehaengt(() => schalteUm('area'))).toEqual([]);
    expect(aufbau(links())).toEqual([
      'sidebar-slot-tabs',
      'sidebar-notes',
      'sidebar-calendar',
      'sidebar-area',
      'sidebar-collapse-strip',
    ]);
    expect(await umgehaengt(() => schalteUm('area'))).toEqual([]);
    expect(aufbau(links())).toEqual(vorher);
  });

  it('jede Umordnung ergibt genau die Reihenfolge der Anordnung', async () => {
    const ids = ['area', 'notes', 'calendar', 'clock'];
    const folgen = ids.flatMap((a) =>
      ids.flatMap((b) =>
        ids.flatMap((c) =>
          ids.filter((d) => new Set([a, b, c, d]).size === 4).map((d) => [a, b, c, d]),
        ),
      ),
    );
    expect(folgen).toHaveLength(24);
    for (const folge of folgen) {
      for (const schnitt of [0, 2, 4]) {
        await applySidebarLayout(
          {
            left: folge.slice(0, schnitt).map((id) => ({ panels: [id] })),
            right: folge.slice(schnitt).map((id) => ({ panels: [id] })),
          },
          { persist: false },
        );
        const gezeigt = [links(), rechts()].flatMap((behaelter) =>
          aufbau(behaelter).filter((name) => ids.includes(name.replace('sidebar-', ''))),
        );
        expect(gezeigt).toEqual(folge.map((id) => `sidebar-${id}`));
        expect(links().querySelectorAll('section')).toHaveLength(schnitt);
      }
    }
  });
});

describe('Fokus eines Feldes der Seitenleiste in den Randfällen (4T-002322)', () => {
  const notizFeld = gruppe.querySelector('.notes-feld');

  beforeEach(async () => {
    resetSidebarLayoutStateForTests();
    state.sidebarCollapsed = { left: [false, false], right: [false, false] };
    Object.assign(sichtbar, { area: true, notes: true, calendar: false, clock: true });
    for (const id of ['area', 'notes', 'calendar', 'clock']) {
      melde(id);
      gruppe.querySelector(`.sidebar-${id}`).hidden = !sichtbar[id];
    }
    state.areaPath = '/b';
    els.areaFiles.textContent = '';
    await applySidebarLayout(
      {
        left: [{ panels: ['area'] }, { panels: ['notes'] }],
        right: [{ panels: ['calendar'] }, { panels: ['clock'] }],
      },
      { persist: false },
    );
    applySidebarVisibility(0);
  });

  it('Verschieben auf die andere Seite: Die Fläche wandert, Fokus und Markierung bleiben', async () => {
    const feld = await oeffneFeld('Protokoll');
    feld.setSelectionRange(2, 6, 'backward');
    const gewandert = await umgehaengt(() =>
      applySidebarLayout(
        {
          left: [{ panels: ['notes'] }],
          right: [{ panels: ['calendar'] }, { panels: ['clock'] }, { panels: ['area'] }],
        },
        { persist: false },
      ),
    );
    expect(gewandert).toContain('sidebar-area');
    expect(rechts().contains(feld)).toBe(true);
    expect(fokus()).toBe(feld.className);
    expect([feld.selectionStart, feld.selectionEnd, feld.selectionDirection]).toEqual([
      2,
      6,
      'backward',
    ]);
  });

  it('Verschieben auf derselben Seite: Der Fokus bleibt im gewanderten Notizfeld', async () => {
    notizFeld.value = 'Notiz';
    notizFeld.focus();
    notizFeld.setSelectionRange(1, 4);
    const gewandert = await umgehaengt(() =>
      applySidebarLayout(
        {
          left: [{ panels: ['notes'] }, { panels: ['area'] }],
          right: [{ panels: ['calendar'] }, { panels: ['clock'] }],
        },
        { persist: false },
      ),
    );
    expect(gewandert).toEqual(['sidebar-notes']);
    expect(fokus()).toBe('notes-feld');
    expect([notizFeld.selectionStart, notizFeld.selectionEnd]).toEqual([1, 4]);
  });

  it('das Panel mit dem Feld verschwindet: Das Feld wird verlassen, der Fokus kehrt nicht zurück', async () => {
    const feld = await oeffneFeld('Protokoll');
    const verlassen = vi.fn();
    feld.addEventListener('blur', verlassen);
    schalteUm('area');
    expect(fokus()).toBe('BODY');
    expect(verlassen).toHaveBeenCalledTimes(1);
    schalteUm('area');
    expect(fokus()).toBe('BODY');
    expect(feld.value).toBe('Protokoll');
  });

  it('das letzte Panel der Seite verschwindet samt Spalte: Der Fokus kehrt nicht zurück', async () => {
    const feld = await oeffneFeld('Protokoll');
    sichtbar.notes = false;
    // Nur die Spalte trägt hier hidden, nicht die Fläche mit dem Feld.
    sichtbar.area = false;
    applySidebarVisibility(0);
    expect(links().hidden).toBe(true);
    expect(document.activeElement).not.toBe(feld);
  });

  it('das Panel mit dem Feld wird verdeckter Reiter: Das Feld wird verlassen', async () => {
    await applySidebarLayout(
      {
        left: [{ panels: ['area', 'notes'], active: 'area' }],
        right: [{ panels: ['calendar'] }, { panels: ['clock'] }],
      },
      { persist: false },
    );
    const feld = await oeffneFeld('Protokoll');
    const verlassen = vi.fn();
    feld.addEventListener('blur', verlassen);
    await setActivePanelForColumn('notes', 0, { persist: false });
    expect(gruppe.querySelector('.sidebar-area').classList.contains('tab-hidden')).toBe(true);
    expect(fokus()).toBe('BODY');
    expect(verlassen).toHaveBeenCalledTimes(1);
  });

  it('die Spalte mit dem Feld wird eingeklappt: Das Feld wird verlassen', async () => {
    const feld = await oeffneFeld('Protokoll');
    setSidebarCollapsed(0, 'left', true);
    expect(links().classList.contains('collapsed')).toBe(true);
    expect(document.activeElement).not.toBe(feld);
    setSidebarCollapsed(0, 'left', false);
    expect(document.activeElement).not.toBe(feld);
  });

  it('ein Feld, das beim Verlassen speichert, bleibt beim fremden Umschalten offen', async () => {
    const feld = await oeffneFeld('Protokoll');
    const verlassen = vi.fn();
    feld.addEventListener('blur', verlassen);
    schalteUm('calendar');
    schalteUm('notes');
    expect(verlassen).not.toHaveBeenCalled();
    expect(fokus()).toBe(feld.className);
  });

  it('eine Einstellungs-Meldung ohne Handgriff lässt Fokus und Schreibmarke stehen', async () => {
    const feld = await oeffneFeld('Protokoll');
    const gemeldet = [];
    const merke = (e) => gemeldet.push(e.type);
    const arten = ['scg:sidebar-icon-headings-changed', 'scg:sidebar-height-mode-changed'];
    for (const art of arten) document.addEventListener(art, merke);
    await setIconHeadings(true, { persist: false });
    expect(fokus()).toBe(feld.className);
    await setPanelHeightMode('group', { persist: false });
    expect(fokus()).toBe(feld.className);
    for (const art of arten) document.removeEventListener(art, merke);
    expect(gemeldet).toEqual(arten);
    expect([feld.selectionStart, feld.selectionEnd]).toEqual([3, 5]);
  });

  it('ein Fokus außerhalb der Seitenleiste bleibt, auch wenn das Feld offen ist und wandert', async () => {
    await oeffneFeld('Protokoll');
    const dokument = gruppe.querySelector('.dokument');
    const verlassen = vi.fn();
    dokument.addEventListener('blur', verlassen);
    dokument.focus();
    schalteUm('calendar');
    await applySidebarLayout(
      {
        left: [{ panels: ['notes'] }, { panels: ['area'] }],
        right: [{ panels: ['clock'] }, { panels: ['calendar'] }],
      },
      { persist: false },
    );
    schalteUm('area');
    expect(fokus()).toBe('dokument');
    expect(verlassen).not.toHaveBeenCalled();
  });

  it('ohne Fokus in der Seitenleiste setzt der Neuaufbau keinen', async () => {
    const feld = await oeffneFeld('Protokoll');
    feld.blur();
    schalteUm('calendar');
    expect(fokus()).toBe('BODY');
  });
});

describe('Panel-Knöpfe der Statusleiste nehmen den Fokus nicht (4T-002322)', () => {
  // jsdom verschiebt den Fokus bei einem Mausdruck nicht; geprüft ist deshalb,
  // dass die Vorgabe des Browsers aufgehalten wird. Die Wirkung misst BP-11.
  const druecke = (ziel) => {
    const ereignis = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    ziel.dispatchEvent(ereignis);
    return ereignis.defaultPrevented;
  };

  it('hält den Mausdruck am Knopf und an seinem Symbol auf, nicht daneben', () => {
    const leiste = document.createElement('div');
    leiste.innerHTML = '<button><svg><path></path></svg></button><span></span>';
    document.body.append(leiste);
    halteFokusBeimPanelKnopf(leiste);
    const klick = vi.fn();
    leiste.querySelector('button').addEventListener('click', klick);
    expect(druecke(leiste.querySelector('button'))).toBe(true);
    expect(druecke(leiste.querySelector('path'))).toBe(true);
    expect(druecke(leiste.querySelector('span'))).toBe(false);
    leiste.querySelector('button').click();
    expect(klick).toHaveBeenCalledTimes(1);
    leiste.remove();
  });

  it('fehlt das Segment, bleibt der Aufruf folgenlos', () => {
    expect(() => halteFokusBeimPanelKnopf(null)).not.toThrow();
  });
});
