// @vitest-environment jsdom
// 4T-001526 (Epic 3E-000169): Prüffälle des Ersetzen-Laufs im Anzeige-Prozess.
//
// Der Schwerpunkt ist der Schnitt zwischen Puffer und Platte (Entscheidung E5):
// Eine Datei mit ungespeicherten Änderungen wird gar nicht erst an den
// Hauptprozess geschickt, sondern auf ihrem Puffer ersetzt — als EINE
// Rückgängig-Einheit, und sie bleibt geändert (AK3). Eine ungeänderte Datei
// geht an den Hauptprozess und lädt danach den geschriebenen Stand nach (AK4).
//
// Die Nachbarn sind ersetzt, nicht mitgeladen: Tabbar, Pane-Aufbau und der
// Bericht-Dialog haben mit dieser Frage nichts zu tun und brächten nur ihr
// eigenes DOM mit. Der Ersetzungs-Kern läuft dagegen echt — er IST die Regel,
// um die es geht.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import './api-stub.js';
import { quelltextOhneKommentare } from '../../../src/shared/markdown/markdown.js';
import de from '../../../src/i18n/de.json';

// Der Bericht ist Text für den Anwender; ohne geladene Sprachdatei prüfte man
// Schlüssel statt Sätze (Muster eigenschaften-abgeleitet.test.js).
global.fetch = vi.fn(async () => ({ ok: true, json: async () => de }));
const i18n = await import('../../../src/renderer/i18n.js');
await i18n.loadTranslations('de');

const berichte = [];
const gezeichneteTabbars = [];

vi.mock('../../../src/renderer/modules/views/tabbar.js', () => ({
  renderTabbar: (p) => gezeichneteTabbars.push(p),
}));
vi.mock('../../../src/renderer/modules/views/pane-render.js', () => ({
  invalidatePaneRenderCache: () => {},
  renderPaneContent: () => {},
}));
vi.mock('../../../src/renderer/modules/dialogs/dialogs.js', () => ({
  showLinkReportDialog: async (opts) => {
    berichte.push(opts);
  },
}));
vi.mock('../../../src/renderer/modules/editor/editor.js', () => ({ paneEditors: [null, null] }));

let auswahl = [];
// 4T-002107: Die übrigen Ausfuhren bleiben echt — die Form-Wahl der Zähl-Texte
// (zaehlForm) lebt dort und soll hier nicht nachgebaut werden.
vi.mock('../../../src/renderer/modules/search/search-panel.js', async (importOriginal) => ({
  ...(await importOriginal()),
  ausgewaehlteFundstellen: () => auswahl,
}));

const {
  berichtSchluessel,
  ersetzeAuswahlImBereich,
  ersetzeZieleImBereich,
  ersetztHinweis,
  fundstellenText,
  grundText,
} = await import('../../../src/renderer/modules/search/search-ersetzen.js');
const { state } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');

const DATEI_A = 'C:/Bereich/alpha.md';
const DATEI_B = 'C:/Bereich/beta.md';

let auftraege = [];
let antwort = null;
let gelesen = {};

function reiter(pfad, inhalt, dirty) {
  return { path: pfad, content: inhalt, originalContent: inhalt, dirty, viewMode: 'source' };
}

function setzeReiter(tabs, aktivIdx = 0) {
  // Der Stub kennt eine Spalte; mehr braucht die Frage nach dem Schnitt nicht.
  state.panes[0].tabs = tabs;
  state.panes[0].activeIndex = aktivIdx;
  state.activePaneIndex = 0;
}

// Ein Editor-Doppel: Es hält nur, was der Lauf anfasst — die Dokument-Länge und
// den Auftrag, den er absetzt. Die echten Editor-Instanzen hängen an einem DOM,
// das für diese Frage nichts beiträgt.
function editorDoppel(laenge) {
  const auftraegeDesEditors = [];
  return {
    auftraege: auftraegeDesEditors,
    state: { doc: { length: laenge } },
    dispatch: (tr) => auftraegeDesEditors.push(tr),
  };
}

const OPTS = { muster: 'Notiz', flags: 'gm', ersetzung: 'Merk', regexModus: false };

beforeEach(() => {
  auftraege = [];
  berichte.length = 0;
  gezeichneteTabbars.length = 0;
  antwort = { geaendert: [], fehlgeschlagen: [], veraendert: [] };
  gelesen = {};
  auswahl = [];
  paneEditors[0] = null;
  paneEditors[1] = null;
  state.areaPath = 'C:/Bereich';
  setzeReiter([]);
  window.api.replaceInArea = async (params) => {
    auftraege.push(params);
    return antwort;
  };
  window.api.readFile = async (pfad) => ({ ok: true, content: gelesen[pfad] ?? '' });
  window.api.basename = (p) => String(p).split(/[\\/]/).pop();
});

describe('Schnitt zwischen Puffer und Platte (E5)', () => {
  it('schickt eine ungeaenderte Datei an den Hauptprozess', async () => {
    setzeReiter([reiter(DATEI_A, 'Notiz eins\n', false)]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];
    antwort = { geaendert: [{ pfad: DATEI_A, anzahl: 1 }], fehlgeschlagen: [], veraendert: [] };
    gelesen[DATEI_A] = 'Merk eins\n';

    const erg = await ersetzeAuswahlImBereich(OPTS);

    expect(auftraege).toHaveLength(1);
    expect(auftraege[0].dateien).toEqual([{ pfad: DATEI_A, offsets: [0] }]);
    expect(erg.geaendert).toEqual([{ pfad: DATEI_A, anzahl: 1 }]);
  });

  it('schickt eine geaenderte Datei GAR NICHT an den Hauptprozess', async () => {
    setzeReiter([reiter(DATEI_A, 'Notiz eins\n', true)]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];

    await ersetzeAuswahlImBereich(OPTS);

    // Kein Auftrag: Der Hauptprozess wuerde die Datei ohnehin als «offen»
    // abweisen; ihn danach zu fragen waere eine Runde ohne Gegenwert.
    expect(auftraege).toHaveLength(0);
  });

  it('teilt einen gemischten Auftrag auf beide Wege auf', async () => {
    setzeReiter([reiter(DATEI_A, 'Notiz eins\n', true), reiter(DATEI_B, 'Notiz zwei\n', false)]);
    auswahl = [
      { pfad: DATEI_A, offsets: [0] },
      { pfad: DATEI_B, offsets: [0] },
    ];
    antwort = { geaendert: [{ pfad: DATEI_B, anzahl: 1 }], fehlgeschlagen: [], veraendert: [] };
    gelesen[DATEI_B] = 'Merk zwei\n';

    const erg = await ersetzeAuswahlImBereich(OPTS);

    expect(auftraege[0].dateien).toEqual([{ pfad: DATEI_B, offsets: [0] }]);
    expect(erg.geaendert).toHaveLength(2);
    expect(erg.geaendert.find((g) => g.pfad === DATEI_A).imPuffer).toBe(true);
    expect(erg.geaendert.find((g) => g.pfad === DATEI_B).imPuffer).toBeUndefined();
  });

  it('fragt den Hauptprozess gar nicht, wenn nichts ausgewaehlt ist', async () => {
    setzeReiter([reiter(DATEI_A, 'Notiz eins\n', false)]);
    auswahl = [];

    const erg = await ersetzeAuswahlImBereich(OPTS);

    expect(erg).toBeNull();
    expect(auftraege).toHaveLength(0);
    expect(berichte).toHaveLength(0);
  });
});

describe('Geaenderter Reiter: Ersetzung auf den Puffer (AK3)', () => {
  it('setzt den neuen Text als EINE Rueckgaengig-Einheit in den aktiven Editor', async () => {
    const inhalt = 'Notiz eins\nzweite Notiz\n';
    setzeReiter([reiter(DATEI_A, inhalt, true)]);
    const editor = editorDoppel(inhalt.length);
    paneEditors[0] = editor;
    auswahl = [{ pfad: DATEI_A, offsets: [0, 18] }];

    const erg = await ersetzeAuswahlImBereich(OPTS);

    expect(editor.auftraege).toHaveLength(1);
    const tr = editor.auftraege[0];
    // Das ganze Dokument in EINEM Dispatch: Ein Strg+Z nimmt den Lauf als
    // Ganzes zurueck und nicht Stelle fuer Stelle.
    expect(tr.changes).toEqual({ from: 0, to: inhalt.length, insert: 'Merk eins\nzweite Merk\n' });
    // Die Annotation ist die eigene Rueckgaengig-Einheit; ohne sie
    // verschmilzt der Lauf mit der letzten Nutzer-Eingabe.
    expect(tr.annotations).toBeTruthy();
    expect(erg.geaendert).toEqual([{ pfad: DATEI_A, anzahl: 2, imPuffer: true }]);
  });

  it('haelt den Reiter geaendert und erzwingt kein Speichern', async () => {
    setzeReiter([reiter(DATEI_A, 'Notiz eins\n', true)]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];

    await ersetzeAuswahlImBereich(OPTS);

    const tab = state.panes[0].tabs[0];
    expect(tab.dirty).toBe(true);
    // Ohne sichtbaren Editor wandert die Ersetzung in den Puffer; der
    // Doc-Aufbau beim Aktivieren nutzt ihn.
    expect(tab.content).toBe('Merk eins\n');
  });

  it('meldet einen Puffer, der seit dem Suchlauf nicht mehr passt', async () => {
    // Der Anwender hat weitergetippt: An der gemerkten Stelle steht kein Fund
    // mehr. Geraten wird nicht.
    setzeReiter([reiter(DATEI_A, 'voran Notiz eins\n', true)]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];

    const erg = await ersetzeAuswahlImBereich(OPTS);

    expect(erg.veraendert).toEqual([DATEI_A]);
    expect(erg.geaendert).toEqual([]);
    expect(state.panes[0].tabs[0].content).toBe('voran Notiz eins\n');
  });
});

describe('Ungeaenderter Reiter: Nachladen des geschriebenen Stands (AK4)', () => {
  it('laedt den neuen Platten-Stand nach und bleibt ungeaendert', async () => {
    setzeReiter([reiter(DATEI_A, 'Notiz eins\n', false)]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];
    antwort = { geaendert: [{ pfad: DATEI_A, anzahl: 1 }], fehlgeschlagen: [], veraendert: [] };
    gelesen[DATEI_A] = 'Merk eins\n';

    await ersetzeAuswahlImBereich(OPTS);

    const tab = state.panes[0].tabs[0];
    expect(tab.content).toBe('Merk eins\n');
    expect(tab.originalContent).toBe('Merk eins\n');
    expect(tab.dirty).toBe(false);
  });

  it('laedt einen Reiter nicht nach, dessen Datei gar nicht geschrieben wurde', async () => {
    setzeReiter([reiter(DATEI_B, 'Notiz zwei\n', false)]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];
    antwort = { geaendert: [{ pfad: DATEI_A, anzahl: 1 }], fehlgeschlagen: [], veraendert: [] };
    gelesen[DATEI_B] = 'DARF NICHT ERSCHEINEN';

    await ersetzeAuswahlImBereich(OPTS);

    expect(state.panes[0].tabs[0].content).toBe('Notiz zwei\n');
  });
});

describe('Bericht nach dem Lauf (AK6)', () => {
  it('nennt geaenderte, nicht ersetzte und zwischenzeitlich veraenderte Dateien', async () => {
    setzeReiter([]);
    auswahl = [
      { pfad: DATEI_A, offsets: [0] },
      { pfad: DATEI_B, offsets: [0] },
    ];
    antwort = {
      geaendert: [{ pfad: DATEI_A, anzahl: 3 }],
      fehlgeschlagen: [{ pfad: DATEI_B, grund: 'geteilt' }],
      veraendert: ['C:/Bereich/gamma.md'],
    };

    await ersetzeAuswahlImBereich(OPTS);

    expect(berichte).toHaveLength(1);
    const abschnitte = berichte[0].sections;
    expect(abschnitte).toHaveLength(3);
    expect(abschnitte[0].rows).toEqual([
      { text: 'alpha.md', detail: de['areaReplace.hits'].replace('{n}', '3') },
    ]);
    expect(abschnitte[1].rows[0].text).toBe('beta.md');
    // Der Grund erscheint als Satz und nicht als Kennung — sonst stuende im
    // Bericht des Anwenders «geteilt».
    expect(abschnitte[1].rows[0].detail).toBe(de['areaReplace.reason.geteilt']);
    expect(abschnitte[2].rows).toEqual([{ text: 'gamma.md' }]);
  });

  it('nennt einen Fehlschlag der Bruecke, statt ihn zu verschlucken', async () => {
    setzeReiter([]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];
    window.api.replaceInArea = async () => {
      throw new Error('Kanal weg');
    };

    const erg = await ersetzeAuswahlImBereich(OPTS);

    expect(erg.fehlgeschlagen).toHaveLength(1);
    expect(erg.fehlgeschlagen[0].grund).toBe('kanal');
    expect(berichte).toHaveLength(1);
  });
});

// 4T-002003 (Epic 3E-000307): Der Rumpf ist als `ersetzeZieleImBereich`
// herausgelöst, damit der Schutz gespeicherter Kalender-Werte seine selbst
// ermittelten Ziele durch dieselbe Tür schicken kann — mehrere Läufe
// nacheinander und am Ende ein eigener Bericht.
describe('Lauf mit vorgegebenen Zielen (4T-002003)', () => {
  it('schreibt die übergebenen Ziele ohne Auswahl der Trefferliste und trennt Puffer und Platte', async () => {
    const view = editorDoppel(11);
    paneEditors[0] = view;
    setzeReiter([reiter(DATEI_A, 'Notiz eins\n', true), reiter(DATEI_B, 'Notiz zwei\n', false)], 0);
    auswahl = [];
    antwort = { geaendert: [{ pfad: DATEI_B, anzahl: 1 }], fehlgeschlagen: [], veraendert: [] };

    const erg = await ersetzeZieleImBereich(
      [
        { pfad: DATEI_A, offsets: [0] },
        { pfad: DATEI_B, offsets: [0] },
      ],
      OPTS,
    );

    expect(auftraege).toHaveLength(1);
    expect(auftraege[0].dateien).toEqual([{ pfad: DATEI_B, offsets: [0] }]);
    expect(view.auftraege).toHaveLength(1);
    expect(erg.geaendert).toEqual([
      { pfad: DATEI_B, anzahl: 1 },
      { pfad: DATEI_A, anzahl: 1, imPuffer: true },
    ]);
    expect(berichte).toHaveLength(1);
  });

  // Plan-Änderung vom 2026-10-01: Jeder Wert bekommt seinen eigenen neuen
  // Text. Der Puffer-Weg muss ihn genauso setzen wie die Platte, und der
  // Platten-Anteil reist mit seinen `ersetzungen` unverändert zum Hauptprozess.
  it('setzt im Puffer je Fundstelle den eigenen Ersetzungs-Text und reicht ihn zur Platte durch', async () => {
    const view = editorDoppel(43);
    paneEditors[0] = view;
    const puffer = '@{K: 25-02-03} und @{K: 6-03-07} im Puffer\n';
    setzeReiter([reiter(DATEI_A, puffer, true), reiter(DATEI_B, 'Platte\n', false)], 0);
    const anPlatte = { pfad: DATEI_B, offsets: [0], ersetzungen: ['@{K: 1-01-01}'] };
    antwort = { geaendert: [{ pfad: DATEI_B, anzahl: 1 }], fehlgeschlagen: [], veraendert: [] };
    const opts = { muster: '(?<!@)@\\{[^{}\\n]*\\}', flags: 'g', ersetzung: '', regexModus: false };

    await ersetzeZieleImBereich(
      [
        { pfad: DATEI_A, offsets: [0, 19], ersetzungen: ['@{K: 5-02-03}', '@{K: 6-03-07 NZ}'] },
        anPlatte,
      ],
      opts,
      { zeigen: false },
    );

    expect(view.auftraege).toHaveLength(1);
    expect(view.auftraege[0].changes.insert).toBe('@{K: 5-02-03} und @{K: 6-03-07 NZ} im Puffer\n');
    expect(auftraege).toHaveLength(1);
    expect(auftraege[0].dateien).toEqual([anPlatte]);
  });

  it('zeigt mit zeigen: false keinen Bericht und gibt das Ergebnis trotzdem zurück', async () => {
    antwort = {
      geaendert: [],
      fehlgeschlagen: [{ pfad: DATEI_A, grund: 'geteilt' }],
      veraendert: [],
    };

    const erg = await ersetzeZieleImBereich([{ pfad: DATEI_A, offsets: [0] }], OPTS, {
      zeigen: false,
    });

    expect(berichte).toHaveLength(0);
    expect(erg.fehlgeschlagen).toEqual([{ pfad: DATEI_A, grund: 'geteilt' }]);
  });
});

// 4T-002107: Einzahl und Mehrzahl in den Zähl-Texten des Ersetzens. Vorher
// stand dort «1 Fundstellen in 1 Dateien ersetzt» bzw. «1 Fundstellen», weil es
// nur die Mehrzahl gab. Geprüft am deutschen Wortlaut der Sprachdatei.
describe('4T-002107: Einzahl und Mehrzahl beim Ersetzen im Bereich', () => {
  it('4T-002107: der Hinweis nach «Alle ersetzen» wählt die Form nach Fundstellen und Dateien (1/1, n/1, n/g)', () => {
    expect(ersetztHinweis(1, 1)).toBe('1 Fundstelle in 1 Datei ersetzt');
    expect(ersetztHinweis(3, 1)).toBe('3 Fundstellen in 1 Datei ersetzt');
    expect(ersetztHinweis(5, 2)).toBe('5 Fundstellen in 2 Dateien ersetzt');
    // Die Bestands-Schlüssel behalten ihre Bedeutung (Mehrzahl).
    expect(de['areaReplace.count']).toBe('{n} Fundstellen in {d} Dateien ersetzt');
  });

  it('4T-002107: der Bericht nennt je Datei «1 Fundstelle» bzw. «n Fundstellen»', async () => {
    expect(fundstellenText(1)).toBe('1 Fundstelle');
    expect(fundstellenText(2)).toBe('2 Fundstellen');
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];
    antwort = { geaendert: [{ pfad: DATEI_A, anzahl: 1 }], fehlgeschlagen: [], veraendert: [] };
    gelesen[DATEI_A] = 'Merk eins\n';

    await ersetzeAuswahlImBereich(OPTS);

    expect(berichte).toHaveLength(1);
    expect(berichte[0].sections[0].rows).toEqual([{ text: 'alpha.md', detail: '1 Fundstelle' }]);
  });

  // Nacharbeit Zweitblick 3E-000267 (Runde 1): Eine Definition, die ohne
  // Schema-Schritt geschrieben wurde, nennt das in ihrer Zeile unter «Geändert».
  it('nennt unter «Geändert» eine Definition, die ohne Schema-Schritt geschrieben wurde', async () => {
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];
    antwort = {
      geaendert: [{ pfad: DATEI_A, anzahl: 1, ohneSchritt: true }],
      fehlgeschlagen: [],
      veraendert: [],
    };
    gelesen[DATEI_A] = 'Merk eins\n';

    await ersetzeAuswahlImBereich(OPTS);

    expect(berichte[0].sections[0].rows).toEqual([
      { text: 'alpha.md', detail: `1 Fundstelle · ${de['areaReplace.noSchemaStep']}` },
    ]);
    expect(de['areaReplace.noSchemaStep']).toBeTruthy();
  });
});

// 4T-002113: Die Tag-Umbenennung schreibt durch dieselbe Tür wie das Ersetzen
// im Bereich und bekam bis hierher auch dessen Bericht — Überschrift «Ersetzen
// im Bereich», Abschnitt «Nicht ersetzt», Grund «hier wird nicht ersetzt»,
// gemeldet am gebauten Programm. Gewählt wird nach dem Aufrufer, erkannt an
// `opts.tag`; der Bericht des Ersetzens bleibt unverändert.
describe('4T-002113: Bericht je Aufrufer', () => {
  // Das Muster ist für die Wahl des Berichts ohne Belang; die Platte ist ein
  // Stub. Erkannt wird die Umbenennung allein an `tag`.
  const TAG_OPTS = {
    muster: 'projekt((?:/[a-z]+)?)',
    flags: 'gui',
    ersetzung: 'arbeit$1',
    regexModus: true,
    tag: { alt: 'projekt', neu: 'arbeit' },
  };
  const FEHLSCHLAG = {
    geaendert: [{ pfad: DATEI_A, anzahl: 2 }],
    fehlgeschlagen: [{ pfad: DATEI_B, grund: 'geteilt' }],
    veraendert: [],
  };

  it('4T-002113: berichtSchluessel wählt für die Umbenennung die eigenen, sonst die des Ersetzens', () => {
    expect(berichtSchluessel(TAG_OPTS)).toEqual({
      titel: 'tagRename.report.title',
      nichtGeaendert: 'tagRename.report.failed',
      gruende: 'tagRename.reason.',
    });
    for (const opts of [OPTS, undefined, { ...OPTS, tag: { alt: 'x' } }]) {
      expect(berichtSchluessel(opts)).toEqual({
        titel: 'areaReplace.report.title',
        nichtGeaendert: 'areaReplace.report.failed',
        gruende: null,
      });
    }
  });

  it('4T-002113: der Bericht der Umbenennung heißt «Tag umbenennen» und spricht nirgends vom Ersetzen', async () => {
    auswahl = [
      { pfad: DATEI_A, offsets: [0] },
      { pfad: DATEI_B, offsets: [0] },
    ];
    antwort = FEHLSCHLAG;

    await ersetzeAuswahlImBereich(TAG_OPTS);

    expect(berichte).toHaveLength(1);
    const b = berichte[0];
    expect(b.title).toBe('Tag umbenennen');
    expect(b.sections.map((s) => s.title)).toEqual([
      'Geändert',
      'Nicht umbenannt',
      'Seit der Suche geändert',
    ]);
    expect(b.sections[1].rows[0].detail).toBe('Geteiltes Dokument; hier wird nicht umbenannt');
    const alles = JSON.stringify(b);
    expect(alles).not.toMatch(/ersetz/i);
  });

  it('4T-002113: der Bericht des Ersetzens im Bereich bleibt unverändert', async () => {
    auswahl = [
      { pfad: DATEI_A, offsets: [0] },
      { pfad: DATEI_B, offsets: [0] },
    ];
    antwort = FEHLSCHLAG;

    await ersetzeAuswahlImBereich(OPTS);

    const b = berichte[0];
    expect(b.title).toBe('Ersetzen im Bereich');
    expect(b.sections[1].title).toBe('Nicht ersetzt');
    expect(b.sections[1].rows[0].detail).toBe('Geteiltes Dokument; hier wird nicht ersetzt');
    // Ein Grund ohne eigenen Wortlaut der Umbenennung kommt aus dem Ersetzen.
    expect(grundText('lesen', 'tagRename.reason.')).toBe(de['areaReplace.reason.lesen']);
  });

  it('4T-002310: die Gründe des Definitions-Schutzes haben einen Satz', () => {
    for (const grund of ['defineNichtErlaubt', 'defineRechteNichtBestimmbar']) {
      expect(de[`areaReplace.reason.${grund}`]).toBeTruthy();
      expect(grundText(grund)).toBe(de[`areaReplace.reason.${grund}`]);
      expect(grundText(grund, 'tagRename.reason.')).toBe(de[`areaReplace.reason.${grund}`]);
    }
  });

  it('4T-002878: «belegt» zeigt den gemeinsamen Satz des Schreib-Bausteins', () => {
    expect(de['save.writeBusy']).toBeTruthy();
    expect(grundText('belegt')).toBe(de['save.writeBusy']);
    expect(grundText('belegt', 'tagRename.reason.')).toBe(de['save.writeBusy']);
  });
});

// 4T-003046, Runde 2 der Reviews (Sicherheits-Review, Befund 1): Der Puffer
// einer geänderten Datei bekommt denselben Kommentarschutz wie die Platte.
describe('Private Kommentare beim Ersetzen im Puffer (4T-003046)', () => {
  const P = '%'.repeat(2);

  // Die bereinigte Fassung kommt im Programm über die Brücke aus dem Zerleger
  // der Anzeige (preload.js); hier steht derselbe Zerleger dahinter.
  beforeEach(() => {
    window.api.quelltextOhneKommentare = quelltextOhneKommentare;
  });
  afterEach(() => {
    delete window.api.quelltextOhneKommentare;
  });

  it('lässt einen Kommentar stehen, über den ein Ausdruck hinwegreicht', async () => {
    setzeReiter([reiter(DATEI_A, `Preis 10 ${P}intern${P}\nNächste\n`, true)]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];

    const erg = await ersetzeAuswahlImBereich({
      muster: 'Preis.*',
      flags: 'gm',
      ersetzung: 'X',
      regexModus: true,
    });

    expect(erg.veraendert).toEqual([]);
    expect(state.panes[0].tabs[0].content).toBe(`X${P}intern${P}\nNächste\n`);
  });

  it('lässt Kalender-Werte im Kommentar wie bisher mitschreiben', async () => {
    const puffer = `@{K: 1} ${P}@{K: 2}${P}\n`;
    setzeReiter([reiter(DATEI_A, puffer, true)]);
    const opts = { muster: '(?<!@)@\\{[^{}\\n]*\\}', flags: 'g', ersetzung: '', regexModus: false };

    const erg = await ersetzeZieleImBereich(
      [{ pfad: DATEI_A, offsets: [0, 10], ersetzungen: ['@{K: eins}', '@{K: zwei}'] }],
      opts,
    );

    expect(erg.veraendert).toEqual([]);
    expect(state.panes[0].tabs[0].content).toBe(`@{K: eins} ${P}@{K: zwei}${P}\n`);
  });

  // Zweitblick, Runde 3, Hinweis 1: Die Tag-Umbenennung im Puffer bleibt wie auf
  // der Platte ohne Schutz und schreibt auch im Kommentar.
  it('benennt ein Tag im Puffer auch im Kommentar um, ohne die Datei abzuweisen', async () => {
    const puffer = `Stand #projekt ${P}früher #projekt${P}\n`;
    setzeReiter([reiter(DATEI_A, puffer, true)]);
    const offsets = [puffer.indexOf('projekt'), puffer.lastIndexOf('projekt')];
    const opts = {
      muster: 'projekt((?:/[a-z]+)?)',
      flags: 'gui',
      ersetzung: 'arbeit$1',
      regexModus: true,
      tag: { alt: 'projekt', neu: 'arbeit' },
    };

    const erg = await ersetzeZieleImBereich([{ pfad: DATEI_A, offsets }], opts);

    expect(erg.veraendert).toEqual([]);
    expect(state.panes[0].tabs[0].content).toBe(`Stand #arbeit ${P}früher #arbeit${P}\n`);
  });

  // Sicherheits-Review, Runde 3, Hinweis 1: Ohne Brücke gilt die sichere Seite.
  // Der ganze Rumpf gilt als privat, und die Datei wird gemeldet statt geändert.
  it('schreibt ohne Brücke nicht in einen Puffer mit Kommentar', async () => {
    delete window.api.quelltextOhneKommentare;
    const puffer = `Preis 10 ${P}intern${P}\nNächste\n`;
    setzeReiter([reiter(DATEI_A, puffer, true)]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];

    const erg = await ersetzeAuswahlImBereich({
      muster: 'Preis',
      flags: 'gm',
      ersetzung: 'X',
      regexModus: false,
    });

    expect(erg.veraendert).toEqual([DATEI_A]);
    expect(state.panes[0].tabs[0].content).toBe(puffer);
  });

  // 4T-003138: Der Puffer schreibt dasselbe wie die Platte (dieselben Eingaben
  // wie die Fälle 1 und 7 in bereichssuche-ohne-kommentare.test.js).
  it('setzt über einen Rückverweis keine Füllzeichen an der Stelle des Kommentars ein', async () => {
    setzeReiter([reiter(DATEI_A, `Wort${P}geheim${P} Ende\n`, true)]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];

    const erg = await ersetzeAuswahlImBereich({
      muster: 'Wort.*Ende',
      flags: 'gm',
      ersetzung: '[$&]',
      regexModus: true,
    });

    expect(erg.veraendert).toEqual([]);
    expect(state.panes[0].tabs[0].content).toBe(`[Wort Ende]${P}geheim${P}\n`);
  });

  it('erhält den Zeilenumbruch in einem Kommentar, über den der Treffer reicht', async () => {
    setzeReiter([reiter(DATEI_A, `X${P}a\nb${P}Y\n`, true)]);
    auswahl = [{ pfad: DATEI_A, offsets: [0] }];

    const erg = await ersetzeAuswahlImBereich({
      muster: 'X[^]*?Y',
      flags: 'gm',
      ersetzung: 'Z',
      regexModus: true,
    });

    expect(erg.veraendert).toEqual([]);
    expect(state.panes[0].tabs[0].content).toBe(`Z${P}a\nb${P}\n`);
  });
});
