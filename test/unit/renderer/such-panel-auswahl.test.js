// @vitest-environment jsdom
// 4T-001525 (Epic 3E-000169): Die Auswahl je Fundstelle in der Trefferliste.
//
// Geprüft wird die Auswahl-Ebene selbst: dass sie neben dem Auswahl-Index
// steht statt an seiner Stelle, dass «alles ausgewählt» die Vorgabe ist, dass
// die Gruppen-Anzeige dreiwertig aus ihren Treffern folgt, was ein Klappen und
// ein zweiter Suchlauf mit ihr machen — und dass das Panel ohne Ersetzen-Modus
// Element für Element das von 4T-000759 bleibt.
//
// Der letzte Punkt ist der Grund für den Vergleich ganzer Element-Folgen statt
// einzelner Zählungen: Die Zusicherung lautet «unverändert», und eine Zählung
// bewiese nur «ungefähr gleich viel».
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './api-stub.js';

// Das Grundgerüst des Stubs kennt die Panel-Abschnitte nicht; sie kommen hier
// dazu, bevor app-state.js seine Element-Verweise baut (das geschieht beim
// ersten getPaneEls, also nach diesem Einschub).
for (const pane of document.querySelectorAll('.pane-group')) {
  pane.innerHTML = `
    <section class="sidebar-section sidebar-searchresults">
      <div class="search-results-status"></div>
      <div class="search-results-list"></div>
    </section>`;
}

// jsdom kennt scrollIntoView nicht. Das Panel hält den gewählten Treffer
// sichtbar; für die Auswahl-Ebene ist das ohne Belang, also genügt hier ein
// stiller Platzhalter statt einer Verrenkung im Produktiv-Code.
Element.prototype.scrollIntoView = () => {};

const {
  zeigeTreffer,
  leereTreffer,
  setzeErsetzenModus,
  zeigeUmbenennung,
  beendeUmbenennung,
  setzeAuswahl,
  aktuelleAuswahl,
  ausgewaehlteFundstellen,
  anzahlAusgewaehlt,
  setzeSprungHandler,
  zaehlForm,
  zaehlSchluessel,
} = await import('../../../src/renderer/modules/search/search-panel.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
// 4T-001921: der Suchlauf, der Trefferliste und F3-Zeiger zusammenfuehrt.
const lauf = await import('../../../src/renderer/modules/search/search-run.js');

const DATEI_A = 'C:/Bereich/alpha.md';
const DATEI_B = 'C:/Bereich/unter/beta.md';

// Ein Treffer in der Form, die der Suchraum-Kern liefert (shared/search-scope.js).
function treffer(gruppe, kennung, offset) {
  return {
    gruppe,
    gruppeTitel: gruppe,
    quelle: 'area',
    sprung: { offset, zeile: 0, spalte: offset, kennung },
    ausschnitt: `… Notiz bei ${offset} …`,
    von: 2,
    bis: 7,
  };
}

// Zwei Dateien, drei plus zwei Fundstellen.
function bestand(muster = 'Notiz') {
  return {
    raum: 'area',
    muster,
    flags: 'gm',
    abgeschnitten: false,
    gruppen: [
      { gruppe: 'alpha.md', titel: 'alpha', anzahl: 3 },
      { gruppe: 'unter/beta.md', titel: 'unter/beta', anzahl: 2 },
    ],
    treffer: [
      treffer('alpha.md', DATEI_A, 10),
      treffer('alpha.md', DATEI_A, 40),
      treffer('alpha.md', DATEI_A, 90),
      treffer('unter/beta.md', DATEI_B, 5),
      treffer('unter/beta.md', DATEI_B, 60),
    ],
  };
}

function liste() {
  return document.querySelector('.pane-group[data-pane="0"] .search-results-list');
}

// Die Element-Folge der Liste als lesbare Kurzform: 'gruppe', 'treffer' oder
// 'feld'. Sie ist der Massstab fuer «unveraendert».
function folge() {
  return [...liste().children].map((el) => {
    if (el.classList.contains('search-results-check')) return 'feld';
    if (el.classList.contains('search-results-group')) return 'gruppe';
    return 'treffer';
  });
}

function felder() {
  return [...liste().querySelectorAll('.search-results-check')];
}

// Die Ankreuzfelder der Treffer, ohne die der Gruppen.
function trefferFelder() {
  return felder().filter((f) => !f.classList.contains('search-results-check-group'));
}

function gruppenFelder() {
  return felder().filter((f) => f.classList.contains('search-results-check-group'));
}

// Ein Ankreuzfeld so umschalten, wie der Anwender es tut: Zustand setzen und
// das change-Ereignis auslösen.
function schalte(feld, an) {
  feld.checked = an;
  feld.dispatchEvent(new Event('change'));
}

beforeEach(() => {
  state.searchResults.visibleByPane[0] = true;
  state.searchResults.visibleByPane[1] = false;
  state.activePaneIndex = 0;
  setzeErsetzenModus(false);
  leereTreffer(null);
  setzeSprungHandler(null);
});

describe('Trefferliste ohne Ersetzen-Modus (AK6)', () => {
  it('zeigt kein einziges Ankreuzfeld und keine Raster-Klasse', () => {
    zeigeTreffer(bestand());
    expect(folge()).toEqual([
      'gruppe',
      'treffer',
      'treffer',
      'treffer',
      'gruppe',
      'treffer',
      'treffer',
    ]);
    expect(felder()).toHaveLength(0);
    expect(liste().classList.contains('auswahl-modus')).toBe(false);
  });

  it('zeigt auch im Ersetzen-Modus keine Felder ausserhalb des Bereichs-Raums', () => {
    // Handbuch und Einstellungen sind schreibgeschuetzt; eine Auswahl zum
    // Ersetzen waere dort eine Zusage, die niemand einloest.
    zeigeTreffer({ ...bestand(), raum: 'manual' });
    setzeErsetzenModus(true);
    expect(felder()).toHaveLength(0);
    expect(liste().classList.contains('auswahl-modus')).toBe(false);
  });

  it('kehrt beim Verlassen des Modus zur unveraenderten Folge zurueck', () => {
    zeigeTreffer(bestand());
    const vorher = folge();
    setzeErsetzenModus(true);
    expect(folge()).not.toEqual(vorher);
    setzeErsetzenModus(false);
    expect(folge()).toEqual(vorher);
    expect(liste().classList.contains('auswahl-modus')).toBe(false);
  });
});

describe('Ankreuzfelder im Ersetzen-Modus (AK1, AK2)', () => {
  beforeEach(() => {
    zeigeTreffer(bestand());
    setzeErsetzenModus(true);
  });

  it('traegt je Treffer und je Gruppe ein Feld, das Feld vor seiner Zeile', () => {
    expect(folge()).toEqual([
      'feld',
      'gruppe',
      'feld',
      'treffer',
      'feld',
      'treffer',
      'feld',
      'treffer',
      'feld',
      'gruppe',
      'feld',
      'treffer',
      'feld',
      'treffer',
    ]);
    expect(trefferFelder()).toHaveLength(5);
    expect(gruppenFelder()).toHaveLength(2);
    expect(liste().classList.contains('auswahl-modus')).toBe(true);
  });

  it('hat alles ausgewaehlt, ohne dass jemand etwas anklicken muss', () => {
    expect(trefferFelder().every((f) => f.checked)).toBe(true);
    expect(gruppenFelder().every((f) => f.checked && !f.indeterminate)).toBe(true);
    expect(anzahlAusgewaehlt()).toBe(5);
  });
});

describe('Dreiwertigkeit der Gruppe (AK3)', () => {
  beforeEach(() => {
    zeigeTreffer(bestand());
    setzeErsetzenModus(true);
  });

  it('meldet teilweise, sobald ein Treffer der Gruppe abgewaehlt ist', () => {
    schalte(trefferFelder()[0], false);
    const gruppe = gruppenFelder()[0];
    expect(gruppe.indeterminate).toBe(true);
    // Die zweite Gruppe ist davon unberuehrt.
    expect(gruppenFelder()[1].indeterminate).toBe(false);
    expect(gruppenFelder()[1].checked).toBe(true);
    expect(anzahlAusgewaehlt()).toBe(4);
  });

  it('meldet keine, wenn alle Treffer der Gruppe abgewaehlt sind', () => {
    for (let i = 0; i < 3; i++) schalte(trefferFelder()[i], false);
    const gruppe = gruppenFelder()[0];
    expect(gruppe.checked).toBe(false);
    expect(gruppe.indeterminate).toBe(false);
    expect(anzahlAusgewaehlt()).toBe(2);
  });

  it('setzt ueber das Gruppen-Feld die ganze Gruppe und nur sie', () => {
    schalte(gruppenFelder()[0], false);
    expect(anzahlAusgewaehlt()).toBe(2);
    expect(
      trefferFelder()
        .slice(0, 3)
        .every((f) => !f.checked),
    ).toBe(true);
    expect(
      trefferFelder()
        .slice(3)
        .every((f) => f.checked),
    ).toBe(true);

    schalte(gruppenFelder()[0], true);
    expect(anzahlAusgewaehlt()).toBe(5);
  });

  it('macht aus einer Teilauswahl beim Klick die ganze Gruppe', () => {
    schalte(trefferFelder()[1], false);
    expect(gruppenFelder()[0].indeterminate).toBe(true);
    // Ein Anwender, der zum Gruppen-Feld greift, will die Gruppe als Ganzes
    // setzen — nicht seine Teilauswahl gespiegelt bekommen.
    schalte(gruppenFelder()[0], true);
    expect(anzahlAusgewaehlt()).toBe(5);
    expect(gruppenFelder()[0].indeterminate).toBe(false);
  });
});

describe('Bestaendigkeit der Auswahl (AK4)', () => {
  beforeEach(() => {
    zeigeTreffer(bestand());
    setzeErsetzenModus(true);
  });

  it('ueberlebt das Zu- und Aufklappen einer Gruppe', () => {
    schalte(trefferFelder()[0], false);
    const kopf = liste().querySelector('.search-results-group');
    kopf.click(); // zuklappen
    expect(trefferFelder()).toHaveLength(2); // nur noch die zweite Gruppe
    kopf.click(); // wieder auf
    expect(trefferFelder()[0].checked).toBe(false);
    expect(anzahlAusgewaehlt()).toBe(4);
  });

  it('ueberlebt einen erneuten Lauf mit demselben Muster', () => {
    schalte(trefferFelder()[0], false);
    zeigeTreffer(bestand());
    expect(anzahlAusgewaehlt()).toBe(4);
    expect(trefferFelder()[0].checked).toBe(false);
  });

  it('wird von einem anderen Muster zurueckgesetzt', () => {
    schalte(trefferFelder()[0], false);
    zeigeTreffer(bestand('Merk'));
    expect(anzahlAusgewaehlt()).toBe(5);
    expect(trefferFelder().every((f) => f.checked)).toBe(true);
  });

  it('wird von einem Raum-Wechsel zurueckgesetzt', () => {
    schalte(trefferFelder()[0], false);
    zeigeTreffer({ ...bestand(), raum: 'manual' });
    expect(anzahlAusgewaehlt()).toBe(5);
  });
});

describe('Herausgabe der Auswahl (AK7)', () => {
  beforeEach(() => {
    zeigeTreffer(bestand());
    setzeErsetzenModus(true);
  });

  // 4T-001531 (Epic 3E-000175): Dazu gekommen ist die zweite Liste je Datei.
  // Sie bleibt leer, solange die Treffer aus einem Suchlauf stammen — eine
  // Fundstelle im Frontmatter-Feld kennt nur die Tag-Umbenennung, und sie
  // wandert dorthin, weil sie ueber das Feld geschrieben wird und nicht ueber
  // ihre Position.
  it('buendelt die Offsets nach Datei', () => {
    expect(ausgewaehlteFundstellen()).toEqual([
      { pfad: DATEI_A, offsets: [10, 40, 90], frontmatter: [] },
      { pfad: DATEI_B, offsets: [5, 60], frontmatter: [] },
    ]);
  });

  it('laesst abgewaehlte Fundstellen weg und eine leere Datei ganz entfallen', () => {
    schalte(trefferFelder()[1], false);
    schalte(gruppenFelder()[1], false);
    expect(ausgewaehlteFundstellen()).toEqual([
      { pfad: DATEI_A, offsets: [10, 90], frontmatter: [] },
    ]);
  });

  it('legt eine Fundstelle des Frontmatter-Feldes in die zweite Liste (4T-001531)', () => {
    // Der Schnitt entscheidet ueber den Schreibweg: Offsets gehen durch die
    // Ersetzen-Strecke, ein Feld-Index ueber writeFrontmatter. Landete beides
    // in einer Liste, aenderte der Lauf dieselbe Stelle zweimal.
    const mitFeld = bestand();
    mitFeld.treffer[0] = {
      ...mitFeld.treffer[0],
      zusatz: { art: 'frontmatter', index: 2, alt: 'projekt', neu: 'arbeit', kind: false },
    };
    zeigeTreffer(mitFeld);
    const [ersteDatei] = ausgewaehlteFundstellen();
    expect(ersteDatei.frontmatter).toEqual([2]);
    expect(ersteDatei.offsets).not.toContain(mitFeld.treffer[0].sprung.offset);
  });

  it('gibt ausserhalb des Bereichs-Raums nichts heraus', () => {
    // Handbuch und Einstellungen sind schreibgeschuetzt; eine Auswahl dort
    // haette kein Ziel.
    zeigeTreffer({ ...bestand(), raum: 'manual' });
    expect(ausgewaehlteFundstellen()).toEqual([]);
  });
});

describe('Tastatur-Fuehrung der Ankreuzfelder', () => {
  // Das Umschalten eines Felds zeichnet die Liste neu, und dabei geht das eben
  // benutzte DOM-Element verloren. Ohne die Fokus-Rueckgabe faende ein
  // Anwender, der die Felder mit Tabulator und Leertaste bedient, nach jedem
  // Haken den Fokus im Nichts wieder. Gemessen: Ohne sie steht er auf BODY.
  it('gibt dem umgeschalteten Feld den Fokus zurueck', () => {
    zeigeTreffer(bestand());
    setzeErsetzenModus(true);
    const feld = trefferFelder()[1];
    feld.focus();
    schalte(feld, false);

    const danach = document.activeElement;
    expect(danach.tagName).toBe('INPUT');
    expect(trefferFelder()[1]).toBe(danach);
    expect(danach.checked).toBe(false);
  });

  it('gibt auch dem Gruppen-Feld den Fokus zurueck', () => {
    zeigeTreffer(bestand());
    setzeErsetzenModus(true);
    const feld = gruppenFelder()[1];
    feld.focus();
    schalte(feld, false);

    expect(document.activeElement).toBe(gruppenFelder()[1]);
    expect(document.activeElement.checked).toBe(false);
  });
});

describe('Tastatur-Fuehrung der Trefferliste (4T-001561)', () => {
  // Der Bestands-Fehler, den dieser Prüffall festhält: Das Neuzeichnen verwarf
  // das fokussierte Element, der Fokus fiel auf BODY, und der Handler prüft
  // `ev.target.closest('.sidebar-searchresults')` — der ZWEITE Druck erreichte
  // ihn damit nicht mehr. Gemessen am 2026-09-07; deshalb misst dieser Fall
  // zwei Drücke und nicht einen.
  function druecke(el, taste) {
    el.dispatchEvent(new window.KeyboardEvent('keydown', { key: taste, bubbles: true }));
  }

  it('bewegt die Auswahl ueber ZWEI aufeinanderfolgende Druecke', async () => {
    const { initSearchResultsPanel } =
      await import('../../../src/renderer/modules/search/search-panel.js');
    initSearchResultsPanel();
    zeigeTreffer(bestand());
    const zeilen = liste().querySelectorAll('.search-results-item');
    zeilen[0].focus();

    druecke(document.activeElement, 'ArrowDown');
    expect(aktuelleAuswahl()).toBe(1);
    // Der Fokus liegt auf der neu gezeichneten Zeile, nicht auf BODY.
    expect(document.activeElement.className).toContain('search-results-item');

    druecke(document.activeElement, 'ArrowDown');
    expect(aktuelleAuswahl()).toBe(2);
  });

  it('loest Enter danach den Sprung auf die gewaehlte Zeile aus', async () => {
    const { initSearchResultsPanel } =
      await import('../../../src/renderer/modules/search/search-panel.js');
    initSearchResultsPanel();
    const gesprungen = [];
    setzeSprungHandler((tr, index) => gesprungen.push(index));
    zeigeTreffer(bestand());
    liste().querySelectorAll('.search-results-item')[0].focus();

    druecke(document.activeElement, 'ArrowDown');
    druecke(document.activeElement, 'Enter');

    expect(gesprungen).toEqual([1]);
  });

  it('holt den Fokus bei einem Klick NICHT in die Liste zurueck', async () => {
    const { initSearchResultsPanel } =
      await import('../../../src/renderer/modules/search/search-panel.js');
    initSearchResultsPanel();
    setzeSprungHandler(() => {});
    zeigeTreffer(bestand());
    document.body.focus();

    liste().querySelectorAll('.search-results-item')[2].click();

    // Ein Klick springt in das geoeffnete Dokument; dort gehoert der Fokus hin,
    // nicht zurueck in die Liste.
    expect(document.activeElement.className).not.toContain('search-results-item');
  });
});

describe('Trennung von Auswahl und Sprung (AK5)', () => {
  it('laesst den Auswahl-Index vom Abwaehlen unberuehrt', () => {
    zeigeTreffer(bestand());
    setzeErsetzenModus(true);
    setzeAuswahl(3);
    expect(aktuelleAuswahl()).toBe(3);
    schalte(trefferFelder()[3], false);
    expect(aktuelleAuswahl()).toBe(3);
  });

  it('loest ein Klick auf die Trefferzeile weiterhin den Sprung aus', () => {
    const gesprungen = [];
    setzeSprungHandler((tr, index) => gesprungen.push(index));
    zeigeTreffer(bestand());
    setzeErsetzenModus(true);
    liste().querySelectorAll('.search-results-item')[2].click();
    expect(gesprungen).toEqual([2]);
    // Der Sprung ist keine Abwahl: Die Auswahl steht unveraendert.
    expect(anzahlAusgewaehlt()).toBe(5);
  });

  it('haelt die Auswahl ueber das Aus- und Einschalten des Modus', () => {
    zeigeTreffer(bestand());
    setzeErsetzenModus(true);
    schalte(trefferFelder()[0], false);
    setzeErsetzenModus(false);
    setzeErsetzenModus(true);
    expect(anzahlAusgewaehlt()).toBe(4);
  });
});

// 4T-001921 (Epic 3E-000341): Die mit den Pfeiltasten gewaehlte Zeile ueberlebt
// einen neuen Aufbau der Liste mit derselben Anfrage. Den loest der Anwender
// nicht selbst aus — eine Eingabe im Dokument, ein Ansichts-Wechsel oder das
// Zeichnen eines Diagramms genuegen —, und bis zur Behebung setzte jeder davon
// die Auswahl auf die erste Zeile zurueck; die Eingabetaste sprang danach zum
// falschen Treffer. Gemessen wird deshalb am Bedienweg: zwei Druecke, ein
// zweiter Aufbau, dann die Eingabetaste.
describe('Auswahl ueber den Neuaufbau der Liste (4T-001921)', () => {
  function druecke(el, taste) {
    el.dispatchEvent(new window.KeyboardEvent('keydown', { key: taste, bubbles: true }));
  }

  // Derselbe Bestand ohne die Fundstellen an den genannten Positionen, mit
  // nachgezogenen Gruppen-Anzahlen — so sieht ein Lauf aus, dessen Treffer-Zahl
  // sich geaendert hat.
  function ohne(...positionen) {
    const b = bestand();
    const weg = new Set(positionen.map((i) => auswahlSchluessel(b.treffer[i])));
    b.treffer = b.treffer.filter((tr) => !weg.has(auswahlSchluessel(tr)));
    for (const g of b.gruppen) g.anzahl = b.treffer.filter((tr) => tr.gruppe === g.gruppe).length;
    return b;
  }

  function auswahlSchluessel(tr) {
    return `${tr.gruppe}|${tr.sprung.offset}`;
  }

  function gewaehlteZeile() {
    return liste().querySelector('.search-results-item.selected');
  }

  it('haelt die gewaehlte Zeile bei derselben Anfrage, und Enter springt zu ihr (AK1)', async () => {
    const { initSearchResultsPanel } =
      await import('../../../src/renderer/modules/search/search-panel.js');
    initSearchResultsPanel();
    const gesprungen = [];
    setzeSprungHandler((tr, index) => gesprungen.push([index, tr.sprung.offset]));
    zeigeTreffer(bestand());
    liste().querySelectorAll('.search-results-item')[0].focus();
    druecke(document.activeElement, 'ArrowDown');
    druecke(document.activeElement, 'ArrowDown');
    expect(aktuelleAuswahl()).toBe(2);

    zeigeTreffer(bestand());

    expect(aktuelleAuswahl()).toBe(2);
    expect(gewaehlteZeile().dataset.index).toBe('2');
    druecke(gewaehlteZeile(), 'Enter');
    expect(gesprungen).toEqual([[2, 90]]);
  });

  it('findet die Fundstelle wieder, wenn sich die Treffer-Zahl aendert', () => {
    zeigeTreffer(bestand());
    setzeAuswahl(3); // unter/beta.md, Offset 5

    zeigeTreffer(ohne(1)); // eine Fundstelle davor faellt weg

    expect(aktuelleAuswahl()).toBe(2);
    expect(gewaehlteZeile().dataset.schluessel).toContain('unter/beta.md');
  });

  it('faellt auf die erste Zeile, wenn Fundstelle und bisheriger Index fehlen', () => {
    zeigeTreffer(bestand());
    setzeAuswahl(4);
    zeigeTreffer(ohne(4)); // vier Treffer, Index 4 liegt ausserhalb
    expect(aktuelleAuswahl()).toBe(0);
  });

  it('haelt den bisherigen Index, wenn sich der Offset der Fundstelle verschiebt', () => {
    // Wer in der offenen Datei VOR der gewaehlten Fundstelle tippt, verschiebt
    // ihren Offset; der Schluessel findet sie dann nicht mehr wieder.
    zeigeTreffer(bestand());
    setzeAuswahl(1); // alpha.md, Offset 40
    const verschoben = bestand();
    for (const tr of verschoben.treffer.slice(0, 3)) tr.sprung.offset += 5;

    zeigeTreffer(verschoben);

    expect(aktuelleAuswahl()).toBe(1);
  });

  it('gibt den Fokus nach dem Neuaufbau an die gewaehlte Zeile zurueck', () => {
    zeigeTreffer(bestand());
    setzeAuswahl(2, { fokus: true });
    expect(document.activeElement.dataset.index).toBe('2');

    zeigeTreffer(bestand());

    // Ohne Rueckgabe faende sich der Fokus auf BODY, und der naechste
    // Pfeil-Druck erreichte den Handler des Panels nicht mehr.
    expect(document.activeElement.tagName).toBe('BUTTON');
    expect(document.activeElement.dataset.index).toBe('2');
  });

  it('nimmt einem Fokus ausserhalb der Liste nichts weg', () => {
    const feld = document.createElement('input');
    document.body.appendChild(feld);
    zeigeTreffer(bestand());
    feld.focus();

    zeigeTreffer(bestand());

    expect(document.activeElement).toBe(feld);
    feld.remove();
  });

  it('setzt bei einer neuen Anfrage auf die erste Zeile (AK2)', () => {
    zeigeTreffer(bestand());
    setzeAuswahl(3);
    zeigeTreffer(bestand('Merk'));
    expect(aktuelleAuswahl()).toBe(0);
  });

  it('setzt bei anderen Schaltern oder einem anderen Raum auf die erste Zeile', () => {
    zeigeTreffer(bestand());
    setzeAuswahl(3);
    zeigeTreffer({ ...bestand(), flags: 'gim' });
    expect(aktuelleAuswahl()).toBe(0);

    setzeAuswahl(3);
    zeigeTreffer({ ...bestand(), raum: 'manual' });
    expect(aktuelleAuswahl()).toBe(0);
  });

  it('beginnt nach dem Leeren der Liste wieder bei der ersten Zeile', () => {
    zeigeTreffer(bestand());
    setzeAuswahl(3);
    leereTreffer('area');
    zeigeTreffer(bestand());
    expect(aktuelleAuswahl()).toBe(0);
  });
});

// 4T-002224: Im Ersetzen-Modus kann der Tastatur-Fokus auch auf einem Ankreuzfeld
// stehen. Einen Lauf mit derselben Anfrage löst der Anwender dort nicht selbst
// aus (Ansichts-Wechsel, Eingabe im Dokument); ohne Rückgabe landete der Fokus
// auf BODY, und die Leertaste schaltete nichts mehr.
describe('Fokus auf einem Ankreuzfeld über den Neuaufbau der Liste (4T-002224)', () => {
  // Der Bestand ohne die Fundstellen, für die `weg` zutrifft. Eine Datei ohne
  // Fundstellen liefert der Suchraum-Kern nicht als Gruppe, sie entfällt mit.
  function ohne(weg) {
    const b = bestand();
    b.treffer = b.treffer.filter((tr, i) => !weg(tr, i));
    for (const g of b.gruppen) g.anzahl = b.treffer.filter((tr) => tr.gruppe === g.gruppe).length;
    b.gruppen = b.gruppen.filter((g) => g.anzahl > 0);
    return b;
  }

  function gewaehlteZeile() {
    return liste().querySelector('.search-results-item.selected');
  }

  beforeEach(() => {
    zeigeTreffer(bestand());
    setzeErsetzenModus(true);
  });

  it('4T-002224: bleibt auf dem Ankreuzfeld derselben Fundstelle', () => {
    const vorher = trefferFelder()[3]; // unter/beta.md, Offset 5
    vorher.focus();
    expect(document.activeElement).toBe(vorher);

    zeigeTreffer(bestand());

    expect(document.activeElement).not.toBe(vorher); // das Feld ist neu gebaut
    expect(document.activeElement).toBe(trefferFelder()[3]);
    // Die Auswahl der Zeilen ist davon unberührt.
    expect(aktuelleAuswahl()).toBe(0);
  });

  it('4T-002224: folgt der Fundstelle, wenn davor eine andere entfällt', () => {
    trefferFelder()[3].focus();

    zeigeTreffer(ohne((tr, i) => i === 1));

    expect(document.activeElement).toBe(trefferFelder()[2]);
    expect(document.activeElement.dataset.schluessel).toContain('unter/beta.md');
  });

  it('4T-002224: bleibt auf dem Ankreuzfeld derselben Datei', () => {
    gruppenFelder()[1].focus();

    zeigeTreffer(bestand());

    expect(document.activeElement).toBe(gruppenFelder()[1]);
  });

  it('4T-002224: geht auf die gewählte Zeile, wenn die Fundstelle entfällt', () => {
    setzeAuswahl(1);
    trefferFelder()[3].focus();

    zeigeTreffer(ohne((tr, i) => i === 3));

    expect(aktuelleAuswahl()).toBe(1);
    expect(document.activeElement).toBe(gewaehlteZeile());
  });

  it('4T-002224: geht auf die gewählte Zeile, wenn die Datei entfällt', () => {
    setzeAuswahl(1);
    gruppenFelder()[1].focus();

    zeigeTreffer(ohne((tr) => tr.gruppe === 'unter/beta.md'));

    expect(document.activeElement).toBe(gewaehlteZeile());
  });

  it('4T-002224: lässt einen Fokus außerhalb der Liste auch im Ersetzen-Modus stehen', () => {
    const feld = document.createElement('input');
    document.body.appendChild(feld);
    feld.focus();

    zeigeTreffer(bestand());

    expect(document.activeElement).toBe(feld);
    feld.remove();
  });
});

// 4T-002224: Dieselbe Regel gilt, wenn der Suchlauf oder ein Sprung den Zeiger
// über die Liste legt (setzeRaumIndex, setzeAuswahl): Auch das zeichnet neu.
describe('Fokus in der Liste über den F3-Zeiger (4T-002224)', () => {
  const MUSTER = /Notiz/gm;
  let geliefert;

  function gewaehlteZeile() {
    return liste().querySelector('.search-results-item.selected');
  }

  // Die letzte Fundstelle entfällt: Eine Auswahl auf ihr trägt dann weder über
  // den Schlüssel noch über den Index, und der Lauf legt den F3-Zeiger auf.
  function ohneLetzte() {
    const b = bestand();
    b.treffer.pop();
    b.gruppen[1].anzahl = 1;
    return b;
  }

  beforeEach(async () => {
    geliefert = bestand();
    lauf.registriereLieferant('area', async () => geliefert);
    lauf.leereRaumBestand(null);
    await lauf.sucheImRaum('area', MUSTER);
    setzeErsetzenModus(true);
    lauf.setzeRaumIndex(1);
  });

  it('4T-002224: bleibt auf dem Ankreuzfeld, wenn der Lauf den F3-Zeiger auflegt', async () => {
    setzeAuswahl(4);
    trefferFelder()[0].focus();
    geliefert = ohneLetzte();

    await lauf.sucheImRaum('area', MUSTER, { behalteIndex: true });

    expect(aktuelleAuswahl()).toBe(1);
    expect(document.activeElement).toBe(trefferFelder()[0]);
  });

  it('4T-002224: geht auf die Zeile des F3-Zeigers, wenn das Feld dabei entfällt', async () => {
    setzeAuswahl(4);
    trefferFelder()[4].focus();
    geliefert = ohneLetzte();

    await lauf.sucheImRaum('area', MUSTER, { behalteIndex: true });

    expect(aktuelleAuswahl()).toBe(1);
    expect(document.activeElement).toBe(gewaehlteZeile());
  });

  it('4T-002224: folgt bei F3 von einer Trefferzeile auf die neu gewählte', () => {
    setzeAuswahl(1, { fokus: true });

    lauf.naechsterRaumTreffer();

    expect(aktuelleAuswahl()).toBe(2);
    expect(document.activeElement).toBe(gewaehlteZeile());
  });

  it('4T-002224: bleibt bei F3 auf dem fokussierten Ankreuzfeld', () => {
    trefferFelder()[3].focus();

    lauf.naechsterRaumTreffer();

    expect(aktuelleAuswahl()).toBe(2);
    expect(document.activeElement).toBe(trefferFelder()[3]);
  });

  it('4T-002224: bleibt bei F3 im Suchfeld', () => {
    const suchfeld = document.createElement('input');
    document.body.appendChild(suchfeld);
    suchfeld.focus();

    lauf.naechsterRaumTreffer();
    lauf.vorherigerRaumTreffer();

    expect(document.activeElement).toBe(suchfeld);
    suchfeld.remove();
  });

  it('4T-002224: ein Fokus-Wechsel in den Editor nach der Eingabetaste gewinnt', async () => {
    const { initSearchResultsPanel } =
      await import('../../../src/renderer/modules/search/search-panel.js');
    initSearchResultsPanel();
    const editor = document.createElement('textarea');
    document.body.appendChild(editor);
    // Reihenfolge wie in app-bindings.js: erst der Zeiger, dann der Sprung.
    let sprung = null;
    setzeSprungHandler((tr, index) => {
      lauf.setzeRaumIndex(index);
      sprung = Promise.resolve().then(() => editor.focus());
    });
    setzeAuswahl(2, { fokus: true });

    document.activeElement.dispatchEvent(
      new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    await sprung;
    expect(document.activeElement).toBe(editor);

    // Der Sprung zieht einen Lauf nach sich; auch er holt den Fokus nicht zurück.
    await lauf.sucheImRaum('area', MUSTER, { behalteIndex: true });
    expect(document.activeElement).toBe(editor);
    editor.remove();
  });
});

// 4T-003270: Auch das Klappen einer Gruppe und das Umschalten des Ersetzen-Modus
// zeichnen die Liste neu. Der Fokus bleibt auf seiner Zeile; ist sie verborgen,
// geht er auf den Kopf ihrer Gruppe.
describe('Fokus über das Klappen und den Ersetzen-Modus (4T-003270)', () => {
  function zeilen() {
    return [...liste().querySelectorAll('.search-results-item')];
  }

  function kopf(gruppe) {
    return [...liste().querySelectorAll('.search-results-group')].find(
      (el) => el.dataset.gruppe === gruppe,
    );
  }

  function klappe(gruppe, offen) {
    if ((kopf(gruppe).getAttribute('aria-expanded') === 'true') !== offen) kopf(gruppe).click();
  }

  beforeEach(() => {
    zeigeTreffer(bestand());
  });

  // Der Klapp-Zustand gehört zum Modul und überlebte sonst den Fall.
  afterEach(() => {
    zeigeTreffer(bestand());
    klappe('alpha.md', true);
    klappe('unter/beta.md', true);
  });

  it('4T-003270: geht beim Zuklappen auf den Kopf der Gruppe und bleibt dort beim Aufklappen', () => {
    zeilen()[1].focus();

    klappe('alpha.md', false);
    expect(zeilen()).toHaveLength(2);
    expect(document.activeElement).toBe(kopf('alpha.md'));

    klappe('alpha.md', true);
    expect(zeilen()).toHaveLength(5);
    expect(document.activeElement).toBe(kopf('alpha.md'));
  });

  it('4T-003270: bleibt auf derselben Zeile, wenn eine andere Gruppe klappt', () => {
    // Zeile 1 trägt den Fokus, gewählt ist Zeile 0: Gehalten wird die Zeile.
    zeilen()[1].focus();

    klappe('unter/beta.md', false);
    expect(document.activeElement).toBe(zeilen()[1]);

    klappe('unter/beta.md', true);
    expect(document.activeElement).toBe(zeilen()[1]);
    expect(aktuelleAuswahl()).toBe(0);
  });

  it('4T-003270: bleibt auf dem Kopf, der mit der Tastatur geklappt wird', () => {
    kopf('unter/beta.md').focus();

    klappe('unter/beta.md', false);
    expect(document.activeElement).toBe(kopf('unter/beta.md'));

    klappe('unter/beta.md', true);
    expect(document.activeElement).toBe(kopf('unter/beta.md'));
  });

  it('4T-003270: geht mit der Pfeiltaste in eine zugeklappte Gruppe auf deren Kopf', async () => {
    const { initSearchResultsPanel } =
      await import('../../../src/renderer/modules/search/search-panel.js');
    initSearchResultsPanel();
    klappe('unter/beta.md', false);
    setzeAuswahl(2, { fokus: true });

    document.activeElement.dispatchEvent(
      new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );

    expect(aktuelleAuswahl()).toBe(3);
    expect(document.activeElement).toBe(kopf('unter/beta.md'));
  });

  it('4T-003270: bleibt beim Umschalten des Ersetzen-Modus auf derselben Zeile', () => {
    zeilen()[3].focus();

    setzeErsetzenModus(true);
    expect(document.activeElement).toBe(zeilen()[3]);

    setzeErsetzenModus(false);
    expect(document.activeElement).toBe(zeilen()[3]);
    expect(aktuelleAuswahl()).toBe(0);
  });

  it('4T-003270: geht vom Ankreuzfeld auf dessen Zeile bzw. Kopf, wenn der Modus endet', () => {
    setzeErsetzenModus(true);
    trefferFelder()[3].focus();
    setzeErsetzenModus(false);
    expect(document.activeElement).toBe(zeilen()[3]);

    setzeErsetzenModus(true);
    gruppenFelder()[1].focus();
    setzeErsetzenModus(false);
    expect(document.activeElement).toBe(kopf('unter/beta.md'));
  });

  it('4T-003270: geht vom Ankreuzfeld auf den Kopf, wenn dessen Gruppe zuklappt', () => {
    setzeErsetzenModus(true);
    trefferFelder()[1].focus();

    klappe('alpha.md', false);

    expect(document.activeElement).toBe(kopf('alpha.md'));
  });

  it('4T-003270: bleibt auf derselben Zeile, wenn die Vorschau der Tag-Umbenennung endet', () => {
    zeigeUmbenennung({ ...bestand(), alt: 'a', neu: 'b' });
    zeilen()[3].focus();

    beendeUmbenennung();

    expect(felder()).toHaveLength(0);
    expect(document.activeElement).toBe(zeilen()[3]);
  });

  it('4T-003270: zieht einen Fokus außerhalb der Liste nie in die Liste', () => {
    const feld = document.createElement('input');
    document.body.appendChild(feld);
    feld.focus();

    klappe('alpha.md', false);
    expect(document.activeElement).toBe(feld);
    klappe('alpha.md', true);
    setzeErsetzenModus(true);
    setzeErsetzenModus(false);
    expect(document.activeElement).toBe(feld);

    feld.remove();
    klappe('alpha.md', false);
    setzeErsetzenModus(true);
    expect(document.activeElement).toBe(document.body);
  });
});

// 4T-001921: Der Suchlauf kennt zwei Auswahl-Zustaende, den F3-Zeiger der
// Suchleiste und die Auswahl des Panels. Ein Neuzeichen-Lauf legt den Zeiger
// nicht mehr ueber eine gehaltene Panel-Auswahl; ein F3-Sprung bewegt die
// Panel-Auswahl dagegen weiterhin mit, und das ueberlebt den Lauf, den der
// Sprung nach sich zieht.
describe('F3-Zeiger und Panel-Auswahl im Suchlauf (4T-001921)', () => {
  const MUSTER = /Notiz/gm;

  beforeEach(() => {
    lauf.registriereLieferant('area', async () => {
      const { treffer: tr, gruppen, abgeschnitten } = bestand();
      return { treffer: tr, gruppen, abgeschnitten };
    });
    lauf.leereRaumBestand(null);
  });

  it('laesst die Panel-Auswahl bei einem Neuzeichen-Lauf vor dem F3-Zeiger stehen', async () => {
    await lauf.sucheImRaum('area', MUSTER);
    lauf.setzeRaumIndex(1); // F3-Zeiger auf der zweiten Zeile
    setzeAuswahl(3); // danach mit den Pfeiltasten weiter

    await lauf.sucheImRaum('area', MUSTER, { behalteIndex: true });

    expect(aktuelleAuswahl()).toBe(3);
    expect(lauf.raumIndex()).toBe(1);
  });

  it('nimmt die Panel-Auswahl bei einem F3-Sprung mit, auch ueber den folgenden Lauf', async () => {
    await lauf.sucheImRaum('area', MUSTER);
    lauf.setzeRaumIndex(1);
    setzeAuswahl(3);

    lauf.naechsterRaumTreffer(); // F3 vom Zeiger aus, nicht von der Panel-Auswahl
    expect(aktuelleAuswahl()).toBe(2);
    await lauf.sucheImRaum('area', MUSTER, { behalteIndex: true });

    expect(aktuelleAuswahl()).toBe(2);
    expect(lauf.raumIndex()).toBe(2);
  });

  it('zeigt den gehaltenen Zeiger, wenn ein Schalter die Anfrage aendert', async () => {
    await lauf.sucheImRaum('area', MUSTER);
    lauf.setzeRaumIndex(2);
    setzeAuswahl(4);

    await lauf.sucheImRaum('area', /Notiz/g, { behalteIndex: true });

    expect(aktuelleAuswahl()).toBe(2);
    expect(lauf.raumIndex()).toBe(2);
  });
});

// 4T-002107: Die Status-Zeile der Trefferliste wählt Einzahl und Mehrzahl je
// Zahl. Vorher stand dort «1 Treffer in 1 Dateien», weil es nur die Mehrzahl gab.
// Die Bestands-Schlüssel bleiben die Mehrzahl, die Einzahl kommt dazu.
describe('4T-002107: Einzahl und Mehrzahl in der Status-Zeile', () => {
  it('4T-002107: wählt im Bereich die Form nach Treffer- und Dateizahl (1/1, n/1, n/g)', () => {
    expect(zaehlSchluessel('area', 1, 1)).toBe('searchResults.countFilesOne');
    expect(zaehlSchluessel('area', 3, 1)).toBe('searchResults.countFilesManyInOne');
    expect(zaehlSchluessel('area', 3, 2)).toBe('searchResults.countFiles');
  });

  it('4T-002107: wählt in Handbuch und Einstellungen die Form nach Treffer- und Abschnittszahl', () => {
    for (const raum of ['manual', 'settings']) {
      expect(zaehlSchluessel(raum, 1, 1)).toBe('searchResults.countOne');
      expect(zaehlSchluessel(raum, 4, 1)).toBe('searchResults.countManyInOne');
      expect(zaehlSchluessel(raum, 4, 3)).toBe('searchResults.count');
    }
  });

  it('4T-002107: fällt bei einem Treffer in mehreren Gruppen auf die Mehrzahl zurück', () => {
    // Kommt nicht vor (ein Treffer gehört genau einer Gruppe); die Wahl bleibt
    // trotzdem bestimmt, statt eine falsche Einzahl zu zeigen.
    expect(zaehlSchluessel('area', 1, 2)).toBe('searchResults.countFiles');
    expect(zaehlSchluessel('manual', 1, 2)).toBe('searchResults.count');
  });

  it('4T-002107: die Status-Zeile verwendet die gewählte Form', () => {
    // Ohne geladene Sprache liefert t() den Schlüssel selbst; so zeigt der
    // Text, welcher Schlüssel gewählt wurde.
    const status = () =>
      document.querySelector('.pane-group[data-pane="0"] .search-results-status').textContent;
    zeigeTreffer({
      raum: 'area',
      muster: 'Notiz',
      flags: 'gm',
      gruppen: [{ gruppe: 'alpha.md', titel: 'alpha', anzahl: 1 }],
      treffer: [treffer('alpha.md', DATEI_A, 10)],
    });
    expect(status()).toBe('searchResults.countFilesOne');
    zeigeTreffer({
      raum: 'area',
      muster: 'Notiz',
      flags: 'gm',
      gruppen: [{ gruppe: 'alpha.md', titel: 'alpha', anzahl: 2 }],
      treffer: [treffer('alpha.md', DATEI_A, 10), treffer('alpha.md', DATEI_A, 40)],
    });
    expect(status()).toBe('searchResults.countFilesManyInOne');
    zeigeTreffer(bestand());
    expect(status()).toBe('searchResults.countFiles');
  });
});

// 4T-002107: Dieselbe Regel für den Hinweis nach der Tag-Umbenennung. Vorher
// «1 Fundstellen in 1 Dateien umbenannt».
describe('4T-002107: Einzahl und Mehrzahl nach der Tag-Umbenennung', () => {
  it('4T-002107: wählt die Form nach Fundstellen und Dateien (1/1, n/1, n/g)', async () => {
    const { umbenanntSchluessel } =
      await import('../../../src/renderer/modules/search/tag-umbenennen.js');
    expect(umbenanntSchluessel(1, 1)).toBe('tagRename.doneOne');
    expect(umbenanntSchluessel(4, 1)).toBe('tagRename.doneManyInOne');
    expect(umbenanntSchluessel(4, 3)).toBe('tagRename.done');
  });

  it('4T-002107: zaehlForm ist die eine Regel für alle Zähl-Texte', () => {
    const formen = { eins: 'E', vieleInEiner: 'V1', viele: 'V' };
    expect(zaehlForm(1, 1, formen)).toBe('E');
    expect(zaehlForm(2, 1, formen)).toBe('V1');
    expect(zaehlForm(2, 2, formen)).toBe('V');
    expect(zaehlForm(1, 2, formen)).toBe('V');
    expect(zaehlForm(0, 0, formen)).toBe('V');
  });
});
