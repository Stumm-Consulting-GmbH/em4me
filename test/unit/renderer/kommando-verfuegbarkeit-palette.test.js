// @vitest-environment jsdom
// 4T-001636 (Epic 3E-000295): Die Kommando-Palette entscheidet die
// Verfuegbarkeit nicht mehr selbst, sondern liest das Verfuegbarkeits-Feld der
// Registry ueber den Katalog in shared/commands/command-availability.js.
//
// Drei Dinge sind hier zu belegen, und sie haengen zusammen:
//
//   1. Die sechs in 4T-000918 gemessenen Abweichungen sind geschlossen — jede
//      mit ihrem eigenen Fall gegen das Soll der Erhebungs-Tabelle.
//   2. Der Palette-Kontext fuehrt hasBook und hasShelf. Ohne sie KONNTEN drei
//      der sechs Faelle hier gar nicht richtig entschieden werden; der Weg
//      ueber isCommandIdAvailable prueft deshalb den Kontext-Bau mit, statt
//      einen von Hand gebauten Kontext einzusetzen.
//   3. Sonst hat sich nichts verschoben. Das ist die eigentliche Zusage dieses
//      Vorgangs und der Grund fuer den Vollbestands-Vergleich unten: Er stellt
//      die alte Entscheidungs-Logik als eingefrorene Kopie neben die neue und
//      vergleicht sie ueber ALLE Kommandos und ALLE Kontext-Belegungen. Genau
//      sechs Unterschiede duerfen herauskommen, und es muessen diese sechs sein.
//
// Muster book-panel.test.js: jsdom plus api-Stub vor dem Modul-Import, weil
// command-palette.js den Renderer-Zustand und die Editor-Module nachzieht.
import { describe, expect, it, beforeEach, vi } from 'vitest';
import './api-stub.js';
import { COMMANDS } from '../../../src/shared/commands/commands.js';
import {
  AVAILABILITY_CONTEXT_FIELDS,
  availabilityContext,
} from '../../../src/shared/commands/command-availability.js';
import { state } from '../../../src/renderer/modules/app/app-state.js';
import {
  buildPaletteEntries,
  isCommandAvailable,
  isCommandIdAvailable,
  rendererAvailabilityContext,
} from '../../../src/renderer/modules/command-palette.js';
import {
  applyExtensionsState,
  resetExtensionStateForTests,
} from '../../../src/renderer/modules/extensions/extension-lifecycle.js';
import { paneEditors } from '../../../src/renderer/modules/editor/editor.js';
import { lageFuer } from '../../../src/renderer/modules/charts/chart-lage.js';

// 4T-002024 (Epic 3E-000192): lageFuer wird beobachtet, damit der Fall «der
// Kontext trägt die beiden Lage-Felder» den Kontext-Bau der Palette misst und
// nicht die Lage-Erkennung selbst (die hat ihre eigene Prüfdatei,
// renderer/diagramm-lage.test.js). Ohne vorgegebenen Rückgabewert läuft die
// echte Funktion.
vi.mock('../../../src/renderer/modules/charts/chart-lage.js', async (original) => {
  const echt = await original();
  return { ...echt, lageFuer: vi.fn(echt.lageFuer) };
});

// --- Die alte Entscheidungs-Logik, eingefroren ------------------------------
//
// Woertliche Kopie des Standes vor diesem Vorgang (command-palette.js vor
// 4T-001636): acht Kontext-Mengen, drei eigens behandelte Kennungen, Endpunkt
// `return true`. Sie steht hier als MASSSTAB, nicht als Vorbild — sie ist im
// Programm entfernt, und dieser Vergleich ist der einzige Ort, an dem sie
// weiterlebt. Die erste Abweichung von der Vorlage: sourceVisible und
// hasCalendarConfig kommen aus dem Kontext statt aus einem eigenen Feld und
// einem Modul-Aufruf; beide Ausdruecke sind woertlich dieselben.
//
// 4T-002255: Die zweite Abweichung betrifft die Form, nicht den Inhalt. Die
// Vorlage waehlte je Kommando eine Regel und wertete sie im selben Zug aus.
// Beides ist hier getrennt: altRegelFuer waehlt die Regel nach derselben
// Kette von Pruefungen in derselben Reihenfolge, ALT_REGELN traegt ihre
// Ausdruecke woertlich, und altIsCommandAvailable setzt beides wieder
// zusammen. So kann der Vollbestands-Vergleich jede Regel einmal je
// Kontext-Belegung auswerten statt einmal je Kommando.
const ALT_AREA = new Set([
  'journal.openToday',
  'journal.openForDate',
  'journal.nachtragen',
  'area.close',
  'graph.openArea',
  'stats.openArea',
]);
const ALT_FILE_TAB = new Set([
  'file.newSubpage',
  'file.save',
  'file.saveAs',
  'file.rename',
  'file.detachSubpage',
  'history.open',
  'view.toggleEdit',
]);
const ALT_CONTENT_TAB = new Set(['file.print', 'file.exportPdf', 'file.exportPortable']);
const ALT_ANY_TAB = new Set(['file.bookmarkAdd', 'tab.close', 'view.toggleScrollSync']);
const ALT_AREA_OR_TAB = new Set(['file.quickOpen']);
const ALT_VIEW_MODE = new Set([
  'view.modeRendered',
  'view.modeSplit',
  'view.modeSource',
  'view.modeLive',
]);
const ALT_SOURCE_TOGGLE = new Set([
  'view.toggleFoldGutter',
  'view.toggleLineNumbers',
  'view.toggleWordWrap',
]);
const ALT_EDITOR_CONTEXT = new Set(['edit.insertTimestamp', 'edit.insertTemplate']);

function altEditorContext(ctx) {
  return (
    ctx.hasTab && !ctx.manualTab && !ctx.systemTab && ctx.editMode && ctx.viewMode !== 'rendered'
  );
}

function altSourceVisible(ctx) {
  return ctx.viewMode === 'source' || ctx.viewMode === 'split' || ctx.viewMode === 'live';
}

const ALT_REGELN = {
  tabelle: (ctx) => altEditorContext(ctx) && !!ctx.inTable,
  editor: (ctx) => altEditorContext(ctx),
  kalender: (ctx) => altEditorContext(ctx) && ctx.hasArea && ctx.hasCalendarConfig,
  area: (ctx) => ctx.hasArea,
  workspaceOhne: (ctx) => !ctx.hasWorkspace,
  workspaceMit: (ctx) => ctx.hasWorkspace,
  fileTab: (ctx) => ctx.hasTab && !ctx.manualTab && !ctx.systemTab,
  contentTab: (ctx) => ctx.hasTab && !ctx.systemTab,
  anyTab: (ctx) => ctx.hasTab,
  areaOrTab: (ctx) => ctx.hasTab || ctx.hasArea,
  viewMode: (ctx) => !ctx.systemTab,
  sourceToggle: (ctx) => altSourceVisible(ctx),
  immer: () => true,
};

function altRegelFuer(cmd) {
  if (cmd.id.startsWith('table.')) return 'tabelle';
  if (cmd.editorScoped || ALT_EDITOR_CONTEXT.has(cmd.id)) return 'editor';
  if (cmd.id === 'calendar.insertValue') return 'kalender';
  if (ALT_AREA.has(cmd.id)) return 'area';
  if (cmd.id === 'workspace.saveAs') return 'workspaceOhne';
  if (cmd.id === 'workspace.close') return 'workspaceMit';
  if (ALT_FILE_TAB.has(cmd.id)) return 'fileTab';
  if (ALT_CONTENT_TAB.has(cmd.id)) return 'contentTab';
  if (ALT_ANY_TAB.has(cmd.id)) return 'anyTab';
  if (ALT_AREA_OR_TAB.has(cmd.id)) return 'areaOrTab';
  if (ALT_VIEW_MODE.has(cmd.id)) return 'viewMode';
  if (ALT_SOURCE_TOGGLE.has(cmd.id)) return 'sourceToggle';
  return 'immer';
}

function altIsCommandAvailable(cmd, ctx) {
  return ALT_REGELN[altRegelFuer(cmd)](ctx);
}

// Die sechs gemessenen Abweichungen aus 4T-000918 mit dem Soll der
// Menue-Seite, das nach diesem Vorgang gilt.
const SECHS_FAELLE = [
  { id: 'area.close', soll: 'areaOhneBuchUndRegal' },
  { id: 'book.close', soll: 'buch' },
  { id: 'shelf.close', soll: 'regal' },
  { id: 'book.moveChapterFile', soll: 'buch' },
  { id: 'file.rejoinParts', soll: 'fileTab' },
  { id: 'view.modeMindmap', soll: 'viewMode' },
];

// 4T-001697 (Epic 3E-000287): Kommandos, die es zur Messung von 4T-000918 noch
// nicht gab, und die deshalb NICHT in den Vollbestands-Vergleich unten gehoeren.
//
// Der Vergleich haelt die neue Entscheidungs-Logik gegen eine eingefrorene
// Kopie der alten und verlangt genau die sechs Abweichungen der Erhebung. Die
// eingefrorene Kopie kennt ein spaeter entstandenes Kommando nicht und faellt
// bei ihm auf ihren Endpunkt (return true) zurueck; ihre Antwort ist dort also
// die ABWESENHEIT einer Regel und kein gemessenes Soll. Eine Abweichung gegen
// diese Abwesenheit ist deshalb kein Befund, sondern die zwangslaeufige Folge
// davon, dass das Kommando juenger ist als der Massstab.
//
// Verworfen ist die naheliegende Alternative, die Erwartung von sechs auf
// sieben zu heben: Sie machte aus der Zusage von 4T-001636 (genau diese sechs
// und sonst nichts) eine mitwachsende Liste, die bei jedem neuen Kommando
// erneut anzupassen waere — und damit aus einem Nachweis eine Buchfuehrung.
//
// 4T-001701 (Epic 3E-000288): Die fuenf Kommandos der Formen und der
// Stapel-Reihenfolge kommen aus demselben Grund hinzu — sie sind juenger als
// der Massstab, und die eingefrorene Kopie kennt sie nicht. 4T-001747 (Epic
// 3E-000289): die Kommandos der Verweis- und der Bild-Karten ebenso. 4T-001770
// (Epic 3E-000290): das Kommando der Verbindung ohne Maus, aus demselben Grund.
// 4T-001759 (Epic 3E-000253): die Uebersicht der Datenbank aus demselben Grund.
// 4T-001805 (Epic 3E-000292): die Ausgabe der Flaeche als JSON-Canvas-Datei
// aus demselben Grund. 4T-001806 (Epic 3E-000292): das Einlesen einer solchen
// Datei ebenso. 4T-001939 (Epic 3E-000257): die Neuanlage aus der Einzel-Maske
// der Datenbank ebenso. 4T-001944 (Epic 3E-000257): die Konsistenz-Pruefung der
// Datenbank ebenso.
const NACH_DER_MESSUNG = new Set([
  'database.openOverview',
  'database.newRecord',
  'database.checkConsistency',
  // 4T-002389 (Epic 3E-000265): die beiden Kommandos der Kartei-Form, aus
  // demselben Grund; es gibt sie erst seit dem Schreibweg der Karteikarten.
  'database.newCard',
  'database.adoptCard',
  // 4T-002406 (Epic 3E-000266): «In der Maske öffnen», aus demselben Grund.
  'database.openInForm',
  // 4T-002534 (Epic 3E-000267): die Handgriffe des Abschnitts «Felder», aus demselben Grund.
  'database.addField',
  'database.moveFieldUp',
  'database.moveFieldDown',
  // 4T-002535 (Epic 3E-000267): «Feld umbenennen», aus demselben Grund.
  'database.renameField',
  // 4T-002536 (Epic 3E-000267): «Typ eines Feldes ändern», aus demselben Grund.
  'database.changeFieldType',
  // 4T-002537 (Epic 3E-000267): «Feld löschen», aus demselben Grund.
  'database.deleteField',
  // 4T-002538 (Epic 3E-000267): «Pflicht-Angabe setzen», aus demselben Grund.
  'database.setFieldRequired',
  // 4T-002634 (Epic 3E-000268): «Tabelle als CSV-Datei ausgeben», aus demselben Grund.
  'database.exportCsv',
  // 4T-002635 (Epic 3E-000268): «CSV-Datei in eine Tabelle einlesen», aus demselben Grund.
  'database.importCsv',
  // 4T-002769 (Epic 3E-000269): «Datenbank als Paket ausgeben», aus demselben Grund.
  'database.exportPaket',
  // 4T-002771 (Epic 3E-000269): «Paket einer Datenbank einlesen», aus demselben Grund.
  'database.importPaket',
  'view.modeCanvas',
  'canvas.addCard',
  'canvas.addShape',
  'canvas.addGroup',
  'canvas.addLinkCard',
  'canvas.addImageCard',
  'canvas.addConnection',
  'canvas.stackFront',
  'canvas.stackForward',
  'canvas.stackBackward',
  'canvas.stackBack',
  'insert.canvas',
  'file.exportJsonCanvas',
  'file.importJsonCanvas',
  // 4T-002167 (Epic 3E-000347): der HTML-Export, aus demselben Grund — es gibt
  // ihn erst seit diesem Vorgang. Seine Regel ist die des PDF-Exports
  // (contentTab); die eingefrorene alte Logik kennt das Kommando nicht.
  'file.exportHtml',
  // 4T-001847 (Epic 3E-000110): der Tafel-Ansichts-Modus. Wie die Canvas-Zeilen
  // darueber entsteht er lange nach der Erhebung; es gibt zu ihm keinen alten
  // Wert, gegen den sich vergleichen liesse.
  'view.modeKanban',
  // 4T-002160 (Epic 3E-000149): der Präsentations-Ansichts-Modus, aus demselben
  // Grund wie die Tafel darüber; sein Feld praesentationTab kennt die
  // eingefrorene alte Logik nicht.
  'view.modePresentation',
  // 4T-002162 (Epic 3E-000149): Start und Ende der Vorführung, aus demselben
  // Grund — es gibt sie erst seit diesem Vorgang.
  'presentation.start',
  'presentation.stop',
  // 4T-002278 (Epic 3E-000348): die Vorführung im eigenen Fenster, aus
  // demselben Grund.
  'presentation.startWindow',
  'presentation.presenterView',
  // 4T-002280 (Epic 3E-000348): die Folien-Übersicht, aus demselben Grund.
  'presentation.overview',
  // 4T-002282 (Epic 3E-000348): der Dialog «Gestaltung dieser Präsentation…»,
  // aus demselben Grund.
  'presentation.gestaltung',
  // 4T-002163 (Epic 3E-000149): der Weg zu einer neuen Präsentation und die
  // beiden Ausgaben des Foliensatzes, aus demselben Grund — es gibt sie erst
  // seit diesem Vorgang.
  'presentation.new',
  'presentation.exportPdf',
  'presentation.exportHtml',
  // 4T-002294 (Epic 3E-000349): die PowerPoint-Datei des Foliensatzes, aus
  // demselben Grund.
  'presentation.exportPptx',
  // 4T-002295 (Epic 3E-000349): die Bilder des Foliensatzes, ebenso.
  'presentation.exportImages',
  // 4T-001849 (Epic 3E-000110): die Karten-Anlage der Tafel, aus demselben
  // Grund wie der Modus darueber.
  'kanban.addCard',
  // 4T-001851 (Epic 3E-000110): die Spalten-Anlage der Tafel, aus demselben
  // Grund wie die Karten-Anlage darueber.
  'kanban.addColumn',
  // 4T-001852 (Epic 3E-000110): die beiden Wege zu einer Tafel, aus demselben
  // Grund. Das Umwandeln traegt zudem die erste Bedingung, die das neue
  // Vertrags-Feld leeresDokument liest — die eingefrorene alte Logik kennt
  // weder das Kommando noch das Feld.
  'kanban.newBoard',
  'kanban.convertToBoard',
  // 4T-001904 (Epic 3E-000318): der Schalter «Tags am Kartenfuß», aus demselben
  // Grund — es gibt ihn erst seit der zweiten Ausbaustufe der Tafel.
  'kanban.toggleTagsFooter',
  // 4T-001903 (Epic 3E-000318): der Schalter «Termine relativ anzeigen», aus
  // demselben Grund.
  'kanban.toggleRelativeDates',
  // 4T-001906 (Epic 3E-000318): das Archivieren der gewählten Karte, aus
  // demselben Grund.
  'kanban.archiveCard',
  // 4T-001955 (Epic 3E-000319): der Dialog «Einstellungen dieser Tafel…», aus
  // demselben Grund — es gibt ihn erst seit der dritten Ausbaustufe.
  'kanban.boardSettings',
  // 4T-001956 (Epic 3E-000319): «Notiz aus Karte erzeugen…», aus demselben
  // Grund.
  'kanban.noteFromCard',
  // 4T-002024 (Epic 3E-000192): die beiden Diagramm-Kommandos, aus demselben
  // Grund; sie lesen zudem die beiden Lage-Felder, die die alte Logik nicht
  // kennt. Ihre Regel misst der eigene Block am Ende dieser Datei.
  'chart.insert',
  'chart.edit',
  // 4T-002639 (Epic 3E-000268): «Datentabelle als CSV ausgeben», aus demselben
  // Grund; es trägt die Bedingung fileTab und meldet außerhalb einer
  // Datentabelle selbst.
  'datatable.exportCsv',
  // 4T-001874 (Epic 3E-000323): «Datum umrechnen», aus demselben Grund — es
  // entsteht lange nach der Erhebung und trägt die neue Bedingung
  // bereichUndKalender, die die eingefrorene alte Logik nicht kennt.
  'calendar.convert',
  // 4T-002642 (Epic 3E-000397): «Zurück» und «Vor», aus demselben Grund; sie
  // lesen die beiden Verlaufs-Felder, die die alte Logik nicht kennt.
  'nav.back',
  'nav.forward',
  // 4T-002738 (Epic 3E-000396): der Übertrag offener Aufgaben, aus demselben
  // Grund — es gibt ihn erst seit diesem Vorgang; seine Regel ist die der
  // beiden Journal-Kommandos (area).
  'journal.carryOver',
]);

// 4T-001765 (Epic 3E-000186, E6): Die drei Editor-Schalter, deren REGEL dieser
// Vorgang absichtlich verschaerft hat — 'sourceToggle' verlangt seither
// zusaetzlich ein geoeffnetes Dokument, das keine System-Seite ist. Damit
// weichen sie von der eingefrorenen alten Logik ab, und zwar mit Grund:
//
//   - Es ist die strengere Regel, die die STATUSLEISTE bis dahin zusaetzlich
//     zum Modell selbst mitbrachte. Sie ist nicht erfunden, sondern umgezogen,
//     und sie macht Menue, Palette und Leiste an dieser Stelle gleich.
//   - Sie ist nachweislich enger und nicht anders: Der Fall unten prueft ueber
//     alle Kontext-Belegungen, dass die alte Logik in jeder Abweichung
//     freigab, wo die neue sperrt — nie umgekehrt.
//
// Sie gehoeren deshalb NICHT in die Menge der «sechs und sonst nichts», aber
// auch nicht stillschweigend in NACH_DER_MESSUNG: Diese Kommandos gab es zur
// Messung, ihr alter Wert ist gemessen, und die Abweichung ist eine
// ENTSCHEIDUNG statt einer Altersfrage. Zwei Mengen statt einer, damit der
// Unterschied sichtbar bleibt.
const STRENGERE_EDITOR_REGEL = [
  'view.toggleFoldGutter',
  'view.toggleLineNumbers',
  'view.toggleWordWrap',
];

// 4T-002024 (Epic 3E-000192): Die beiden Lagen des aktiven Editors bleiben aus
// der Voll-Aufzählung, aus demselben Grund wie in
// test/unit/command-availability.test.js: Jedes boolsche Feld verdoppelt die
// Grundgesamtheit (heute 65 536, mit beiden 262 144), und sie trüge die Zeit
// für genau zwei Kommandos. Die Lücke schließen zwei eigene Fälle am Ende
// dieser Datei: Alle übrigen Kommandos sind gegen beide Felder unempfindlich,
// und die beiden neuen werden über Basis mal vier Belegungen aufgezählt.
const LAGE_FELDER = ['inDatentabelle', 'diagrammGewaehlt'];
const NEUE_KOMMANDOS = ['chart.insert', 'chart.edit'];
// 4T-002642 (Epic 3E-000397): Die beiden Verlaufs-Felder bleiben aus
// demselben Grund aus der Voll-Aufzählung; in KONTEXTE stehen sie auf false.
// Dass nur «Zurück» und «Vor» sie lesen, prüft
// test/unit/command-availability.test.js an den Bedingungen.
const VERLAUF_FELDER = ['kannZurueck', 'kannVor'];
const BOOL_FIELDS = AVAILABILITY_CONTEXT_FIELDS.filter(
  (f) => f !== 'viewMode' && !LAGE_FELDER.includes(f) && !VERLAUF_FELDER.includes(f),
);
// 4T-001847 (Epic 3E-000110): 'kanban' als siebter Modus.
// 4T-002160 (Epic 3E-000149): 'presentation' als achter.
const VIEW_MODES = [
  null,
  'source',
  'split',
  'live',
  'rendered',
  'mindmap',
  'canvas',
  'kanban',
  'presentation',
];

function alleKontexte() {
  const out = [];
  for (let maske = 0; maske < 1 << BOOL_FIELDS.length; maske += 1) {
    for (const viewMode of VIEW_MODES) {
      const roh = { viewMode };
      BOOL_FIELDS.forEach((feld, i) => {
        roh[feld] = (maske & (1 << i)) !== 0;
      });
      out.push(availabilityContext(roh));
    }
  }
  return out;
}

// 4T-002255: Die Grundgesamtheit einmal je Prüfdatei, geteilt zwischen dem
// Vollbestands-Vergleich und den Diagramm-Fällen; bis hierher baute jeder der
// beiden Blöcke sie selbst.
const KONTEXTE = alleKontexte();

// 4T-002255: Hülle um ein Kommando, die jedes Lesen am Kommando außer seinem
// Feld `availability` vermerkt. Zwei Fälle unten werten isCommandAvailable
// einmal je Bedingung statt einmal je Kommando über alle Belegungen aus,
// und das trägt nur, solange die Palette am Kommando allein dieses Feld
// liest: Dann nimmt jedes Kommando derselben Bedingung bei derselben Belegung
// denselben Weg zum selben Ergebnis. Die Hülle prüft genau diese Voraussetzung
// bei jeder Auswertung mit, statt sie aus dem heutigen Quelltext zu folgern;
// liest die Palette künftig etwa die Kennung, steht das im Befund, und der
// Fall ist rot.
function lesendeHuelle(cmd, fremdGelesen) {
  return new Proxy(cmd, {
    get(ziel, schluessel, empfaenger) {
      if (schluessel !== 'availability') fremdGelesen.add(`liest ${String(schluessel)}`);
      return Reflect.get(ziel, schluessel, empfaenger);
    },
    has(ziel, schluessel) {
      fremdGelesen.add(`fragt nach ${String(schluessel)}`);
      return Reflect.has(ziel, schluessel);
    },
    ownKeys(ziel) {
      fremdGelesen.add('zählt die Felder auf');
      return Reflect.ownKeys(ziel);
    },
    getOwnPropertyDescriptor(ziel, schluessel) {
      fremdGelesen.add(`liest die Beschreibung von ${String(schluessel)}`);
      return Reflect.getOwnPropertyDescriptor(ziel, schluessel);
    },
  });
}

// --- Renderer-Zustand fuer den Weg ueber isCommandIdAvailable ---------------
//
// isCommandIdAvailable baut den Kontext selbst aus dem Renderer-Zustand. Genau
// deshalb laeuft der Nachweis der sechs Faelle ueber diese Funktion und nicht
// ueber einen von Hand gebauten Kontext: Ein Kontext, der hasBook nicht fuehrt,
// waere der Fehler, den dieser Vorgang behebt, und ein Test mit selbstgebautem
// Kontext haette ihn nicht gesehen.
function setzeZustand({ tab = null, areaPath = null, bookName = null, shelfName = null } = {}) {
  state.activePaneIndex = 0;
  state.panes[0].tabs = tab ? [tab] : [];
  state.panes[0].activeIndex = tab ? 0 : -1;
  state.areaPath = areaPath;
  state.bookName = bookName;
  state.shelfName = shelfName;
  state.workspaceName = null;
}

const DATEI_TAB = { manualPage: false, systemPage: false, viewMode: 'source', editMode: false };

beforeEach(() => {
  setzeZustand();
});

describe('Palette liest aus dem Verfügbarkeits-Modell (4T-001636)', () => {
  it('entscheidet über das Registry-Feld und nicht mehr über die Kennung', () => {
    // Dieselbe Kennung, zwei Bedingungen: Wer die Kennung noch in einer
    // eigenen Menge nachschlüge, käme hier zweimal zum selben Ergebnis.
    const ohneBuch = availabilityContext(null);
    expect(isCommandAvailable({ id: 'probe.x', availability: 'buch' }, ohneBuch)).toBe(false);
    expect(isCommandAvailable({ id: 'probe.x', availability: 'immer' }, ohneBuch)).toBe(true);
    // Und das Feld schlägt auch die beiden Regeln, die früher VOR allen
    // Mengen kamen (Präfix table. und editorScoped).
    expect(
      isCommandAvailable(
        { id: 'table.probe', availability: 'immer', editorScoped: true },
        ohneBuch,
      ),
    ).toBe(true);
  });

  it('der Endpunkt "immer verfügbar" ist ausgewertete Bedingung statt Rückfall', () => {
    const immerKommandos = COMMANDS.filter((c) => c.availability === 'immer');
    expect(immerKommandos.length, 'kein Kommando mit der Bedingung "immer"').toBeGreaterThan(0);
    for (const cmd of immerKommandos) {
      expect(isCommandAvailable(cmd, availabilityContext(null)), cmd.id).toBe(true);
    }
  });

  // Dass der Endpunkt `return true` und die acht Kontext-Mengen wirklich aus
  // dieser Datei verschwunden sind, prüft der Durchlauf-Wächter als Punkt 4
  // (test/unit/command-availability.test.js). Die Aussage stand mit 4T-001636
  // hier; 4T-001637 hat sie dorthin gezogen, weil die vier Prüfpunkte des
  // Zuschnitts EIN Wächter sind und eine Abwesenheits-Aussage genau einen Ort
  // braucht. Hier bleibt, was den laufenden Code misst statt seinen Text.

  it('der Kontext führt hasBook und hasShelf aus dem Renderer-Zustand', () => {
    setzeZustand({ bookName: 'Handbuch' });
    expect(isCommandIdAvailable('book.close')).toBe(true);
    expect(isCommandIdAvailable('shelf.close')).toBe(false);

    setzeZustand({ shelfName: 'Regal 1' });
    expect(isCommandIdAvailable('book.close')).toBe(false);
    expect(isCommandIdAvailable('shelf.close')).toBe(true);
  });
});

describe('Die sechs gemessenen Abweichungen (4T-000918, geschlossen mit 4T-001636)', () => {
  it('area.close: Bereich ja, aber nicht bei aktivem Buch oder Regal', () => {
    setzeZustand({ areaPath: 'C:/Bereich' });
    expect(isCommandIdAvailable('area.close')).toBe(true);
    setzeZustand({ areaPath: 'C:/Bereich', bookName: 'Buch' });
    expect(isCommandIdAvailable('area.close')).toBe(false);
    setzeZustand({ areaPath: 'C:/Bereich', shelfName: 'Regal' });
    expect(isCommandIdAvailable('area.close')).toBe(false);
    setzeZustand();
    expect(isCommandIdAvailable('area.close')).toBe(false);
  });

  it('book.close und book.moveChapterFile: nur mit aktivem Buch', () => {
    for (const id of ['book.close', 'book.moveChapterFile']) {
      setzeZustand({ bookName: 'Buch' });
      expect(isCommandIdAvailable(id), `${id} mit Buch`).toBe(true);
      setzeZustand();
      expect(isCommandIdAvailable(id), `${id} ohne Buch`).toBe(false);
    }
  });

  it('shelf.close: nur mit aktivem Regal', () => {
    setzeZustand({ shelfName: 'Regal' });
    expect(isCommandIdAvailable('shelf.close')).toBe(true);
    setzeZustand();
    expect(isCommandIdAvailable('shelf.close')).toBe(false);
  });

  it('file.rejoinParts: nur auf einer echten Datei', () => {
    setzeZustand({ tab: DATEI_TAB });
    expect(isCommandIdAvailable('file.rejoinParts')).toBe(true);
    setzeZustand({ tab: { ...DATEI_TAB, manualPage: true } });
    expect(isCommandIdAvailable('file.rejoinParts')).toBe(false);
    setzeZustand({ tab: { ...DATEI_TAB, systemPage: true } });
    expect(isCommandIdAvailable('file.rejoinParts')).toBe(false);
    setzeZustand();
    expect(isCommandIdAvailable('file.rejoinParts')).toBe(false);
  });

  it('view.modeMindmap: überall außer auf der System-Seite', () => {
    setzeZustand({ tab: DATEI_TAB });
    expect(isCommandIdAvailable('view.modeMindmap')).toBe(true);
    setzeZustand({ tab: { ...DATEI_TAB, systemPage: true } });
    expect(isCommandIdAvailable('view.modeMindmap')).toBe(false);
  });

  it('alle sechs tragen in der Registry das Soll der Menü-Seite', () => {
    for (const fall of SECHS_FAELLE) {
      const cmd = COMMANDS.find((c) => c.id === fall.id);
      expect(cmd, `Kommando ${fall.id} nicht in der Registry`).toBeTruthy();
      expect(cmd.availability, `${fall.id} trägt nicht das Soll der Erhebung`).toBe(fall.soll);
    }
  });
});

describe('Vollbestands-Vergleich gegen die alte Logik (4T-001636)', () => {
  // Die Gegenprobe zu AK4: Was heute in der Palette zu Recht verfügbar ist,
  // bleibt es. Gemessen ueber alle Kommandos der Erhebungs-Zeit und alle
  // Belegungen des Kontext-Vertrags — nicht an einer Stichprobe, die die
  // interessante Lage gerade auslassen koennte.
  const kontexte = KONTEXTE;
  const gemessenerBestand = COMMANDS.filter(
    (c) => !NACH_DER_MESSUNG.has(c.id) && !STRENGERE_EDITOR_REGEL.includes(c.id),
  );

  // 4T-002255: Dieselbe Frage an dieselbe Grundgesamtheit, billiger gerechnet.
  // Bis hierher wertete der Fall für jedes der rund 170 Kommandos beide
  // Logiken an allen Belegungen aus, rund 25 Millionen Paare; mit dem Feld
  // praesentationTab und dem Ansichts-Modus presentation riss er am
  // 2026-10-14 ohne fremde Last die 5000 ms. Jetzt wird jede Regel der alten
  // Logik und jede Bedingung der neuen einmal je Belegung ausgewertet, und
  // jedes Paar aus alter Regel und neuer Bedingung einmal verglichen; ein
  // Kommando weicht ab, wenn sein Paar abweicht. Die neue Seite läuft dabei
  // weiter über isCommandAvailable, mit dem ersten Kommando der Bedingung in
  // der lesenden Hülle; warum das für alle Kommandos derselben Bedingung
  // trägt und wie es mitgeprüft wird, steht bei lesendeHuelle.
  //
  // 4T-002661: Die Werte je Regel und Bedingung stehen in einem Byte-Feld statt
  // in einem Array aus kontexte.map. Ein solches Array hält je Eintrag einen
  // Verweis von acht Byte; bei bis zu 41 Reihen (13 alte Regeln, 28 neue
  // Bedingungen) zu 294 912 Belegungen waren das bis zu rund 97 MB je Lauf,
  // jetzt rund 12 MB. Ausgewertet und verglichen wird dasselbe in derselben
  // Zahl; die Zeit des Falls tragen die Auswertungen in der lesenden Hülle.
  function werteUeber(auswertung) {
    const werte = new Uint8Array(kontexte.length);
    for (let i = 0; i < kontexte.length; i++) werte[i] = auswertung(kontexte[i]) ? 1 : 0;
    return werte;
  }

  it('genau die sechs gemessenen Kommandos entscheiden anders als vorher', () => {
    const fremdGelesen = new Set();
    const altWerte = new Map();
    const neuWerte = new Map();
    const paarWeichtAb = new Map();
    const abweichend = new Set();
    for (const cmd of gemessenerBestand) {
      const altName = altRegelFuer(cmd);
      if (!altWerte.has(altName)) altWerte.set(altName, werteUeber(ALT_REGELN[altName]));
      if (!neuWerte.has(cmd.availability)) {
        const beobachtet = lesendeHuelle(cmd, fremdGelesen);
        neuWerte.set(
          cmd.availability,
          werteUeber((ctx) => isCommandAvailable(beobachtet, ctx)),
        );
      }
      const paar = `${altName}|${cmd.availability}`;
      if (!paarWeichtAb.has(paar)) {
        const alt = altWerte.get(altName);
        const neu = neuWerte.get(cmd.availability);
        let weichtAb = false;
        for (let i = 0; i < kontexte.length; i++) {
          if (neu[i] !== alt[i]) {
            weichtAb = true;
            break;
          }
        }
        paarWeichtAb.set(paar, weichtAb);
      }
      if (paarWeichtAb.get(paar)) abweichend.add(cmd.id);
    }
    expect([...fremdGelesen], 'die Palette liest am Kommando mehr als availability').toEqual([]);
    expect([...abweichend].sort()).toEqual(SECHS_FAELLE.map((f) => f.id).sort());
  });

  // Ohne diesen Satz wäre der obige auch dann grün, wenn die Umstellung gar
  // nichts bewirkt hätte und die sechs Fälle zufällig nie auseinanderfielen.
  // 4T-001937: Der Schleifen-Rumpf ruft kein expect() mehr auf, sondern zählt.
  // Jedes Ja/Nein-Feld des Kontext-Vertrags verdoppelt die Zahl der Kontexte;
  // mit der Tafel (zwei Felder, ein Modus) wuchs sie von 14 336 auf 65 536, und
  // rund 426 000 expect()-Aufrufe je Lauf rissen auf Windows die 5-Sekunden-
  // Grenze. Behauptet wird deshalb einmal je Kommando, mit derselben Aussage:
  // Es gibt Unterschiede, und in jedem gab die alte Logik frei, wo die neue
  // sperrt. Ein Kontext, der das verletzt, wird mit seinem Inhalt genannt.
  it('und sie entscheiden wirklich anders, nicht nur potenziell', () => {
    for (const fall of SECHS_FAELLE) {
      const cmd = COMMANDS.find((c) => c.id === fall.id);
      let unterschiede = 0;
      const verletzungen = [];
      for (const ctx of kontexte) {
        const alt = altIsCommandAvailable(cmd, ctx);
        const neu = isCommandAvailable(cmd, ctx);
        if (alt === neu) continue;
        unterschiede += 1;
        // Und der Unterschied geht in die erwartete Richtung: Die alte Palette
        // war zu großzügig, nie zu streng.
        if (!alt || neu) verletzungen.push(ctx);
      }
      expect(
        unterschiede,
        `${fall.id} entscheidet in keiner Lage anders als vorher`,
      ).toBeGreaterThan(0);
      expect(verletzungen, `${fall.id}: alte Logik war strenger`).toEqual([]);
    }
  });

  // 4T-001765 (Epic 3E-000186, E6): die dritte, entschiedene Abweichung — und
  // sie wird gemessen statt bloss ausgenommen. Ohne diesen Fall waere die
  // Ausnahme oben ein Loch: Jede weitere Verschiebung an diesen drei
  // Kommandos fiele niemandem auf.
  it('die drei Editor-Schalter weichen genau um die strengere Regel ab', () => {
    for (const id of STRENGERE_EDITOR_REGEL) {
      const cmd = COMMANDS.find((c) => c.id === id);
      expect(cmd, `${id} fehlt in der Registry`).toBeTruthy();
      expect(cmd.availability, `${id} traegt nicht die Editor-Bedingung`).toBe('sourceToggle');
      // 4T-001937: gezählt statt je Kontext behauptet, aus demselben Grund wie
      // im Fall darüber; die drei Aussagen bleiben dieselben.
      let unterschiede = 0;
      const richtungsVerletzungen = [];
      const lageVerletzungen = [];
      for (const ctx of kontexte) {
        const alt = altIsCommandAvailable(cmd, ctx);
        const neu = isCommandAvailable(cmd, ctx);
        if (alt === neu) continue;
        unterschiede += 1;
        // Die Abweichung geht nur in eine Richtung: Die alte Logik gab frei,
        // die neue sperrt.
        if (!alt || neu) richtungsVerletzungen.push(ctx);
        // Und jede Abweichung hat genau einen der zwei benannten Gruende:
        // kein geoeffnetes Dokument oder eine System-Seite.
        if (ctx.hasTab && !ctx.systemTab) lageVerletzungen.push(ctx);
      }
      // Die Abweichung gibt es wirklich.
      expect(unterschiede, `${id} weicht in keiner Lage ab`).toBeGreaterThan(0);
      expect(richtungsVerletzungen, `${id}: neue Regel ist nicht strenger`).toEqual([]);
      expect(lageVerletzungen, `${id}: unerwartete Abweichungs-Lage`).toEqual([]);
    }
  });
});

// --- 4T-002024 (Epic 3E-000192): die beiden Diagramm-Kommandos --------------

describe('Diagramm-Kommandos in der Palette (4T-002024)', () => {
  const kontexte = KONTEXTE;
  const LAGE_BELEGUNGEN = [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ];

  function sollDiagramm(id, c) {
    const editor =
      c.hasTab &&
      !c.manualTab &&
      !c.systemTab &&
      c.editMode &&
      ['source', 'split', 'live'].includes(c.viewMode);
    return !!(editor && (id === 'chart.insert' ? c.inDatentabelle : c.diagrammGewaehlt));
  }

  it('der Kontext trägt die beiden Lage-Felder aus lageFuer der aktiven Spalte', () => {
    const tab = { ...DATEI_TAB, viewMode: 'live', editMode: true };
    setzeZustand({ tab });
    lageFuer.mockClear();
    lageFuer.mockReturnValueOnce({
      inDatentabelle: true,
      diagrammGewaehlt: false,
      art: 'datentabelle',
      zeile: 3,
      quelle: 'klick',
    });
    const ctx = rendererAvailabilityContext();
    expect(ctx.inDatentabelle).toBe(true);
    expect(ctx.diagrammGewaehlt).toBe(false);
    // Gefragt wird der Editor der aktiven Spalte mit ihrem aktiven Reiter.
    expect(lageFuer).toHaveBeenCalledTimes(1);
    expect(lageFuer.mock.calls[0][0]).toBe(paneEditors[state.activePaneIndex]);
    expect(lageFuer.mock.calls[0][1]).toBe(state.panes[0].tabs[0]);

    // Derselbe Weg über isCommandIdAvailable: Einfügen wählbar, Bearbeiten nicht.
    const lage = (a, d) => ({
      inDatentabelle: a,
      diagrammGewaehlt: d,
      art: null,
      zeile: null,
      quelle: null,
    });
    lageFuer.mockReturnValueOnce(lage(true, false));
    expect(isCommandIdAvailable('chart.insert')).toBe(true);
    lageFuer.mockReturnValueOnce(lage(true, false));
    expect(isCommandIdAvailable('chart.edit')).toBe(false);
    lageFuer.mockReturnValueOnce(lage(false, true));
    expect(isCommandIdAvailable('chart.edit')).toBe(true);
    lageFuer.mockReturnValueOnce(lage(false, true));
    expect(isCommandIdAvailable('chart.insert')).toBe(false);

    // Anzeige statt Bearbeiten und Lese-Ansicht: trotz Lage nicht wählbar.
    setzeZustand({ tab: { ...tab, editMode: false } });
    lageFuer.mockReturnValueOnce(lage(true, true));
    expect(isCommandIdAvailable('chart.insert')).toBe(false);
    setzeZustand({ tab: { ...tab, viewMode: 'rendered' } });
    lageFuer.mockReturnValueOnce(lage(true, true));
    expect(isCommandIdAvailable('chart.edit')).toBe(false);
  });

  // AK22: Im Aus-Zustand der Erweiterung stehen beide Kommandos nicht in der
  // Palette, auch nicht gedimmt; ist die Datentabelle aus, von der das
  // Diagramm abhängt, ebenso.
  it('Aus-Zustand der Erweiterung: keines der beiden Kommandos in der Palette (AK22)', async () => {
    const ids = () => buildPaletteEntries().map((e) => e.id);
    try {
      resetExtensionStateForTests();
      for (const id of NEUE_KOMMANDOS) expect(ids(), `${id} eingeschaltet`).toContain(id);
      for (const aus of [['perspective-chart'], ['perspective-datatable']]) {
        await applyExtensionsState(aus, { persist: false });
        for (const id of NEUE_KOMMANDOS) expect(ids(), `${id} bei ${aus}`).not.toContain(id);
        resetExtensionStateForTests();
      }
    } finally {
      resetExtensionStateForTests();
    }
  });

  it('ohne Editor und ohne Reiter tragen beide Felder false', () => {
    setzeZustand();
    lageFuer.mockClear();
    const ctx = rendererAvailabilityContext();
    expect(ctx.inDatentabelle).toBe(false);
    expect(ctx.diagrammGewaehlt).toBe(false);
    expect(isCommandIdAvailable('chart.insert')).toBe(false);
    expect(isCommandIdAvailable('chart.edit')).toBe(false);
  });

  // Die Lücke, die das Herausnehmen der Lage-Felder aus der Voll-Aufzählung
  // öffnet, für die Kommandos: Jedes Kommando außer den beiden neuen antwortet
  // in allen vier Belegungen der Felder wie in der Grund-Belegung (V4b der
  // Nachbesserung vom 2026-09-30; der frühere Vergleich «beide an» gegen «beide
  // aus» übersah eine Bedingung, die nur bei gemischter Belegung kippt).
  //
  // 4T-002154: gemessen über das Lesen der Felder statt über vier Belegungen.
  // Der Vergleich über Basis mal vier Belegungen kostete rund 65 Millionen
  // Auswertungen und riss auf Windows auch ohne Last die 5-Sekunden-Grenze.
  // Die Felder sind jetzt Getter, die ihr Lesen vermerken und `false` liefern,
  // und jedes Kommando wird je Kontext einmal ausgewertet. Die Aussage bleibt
  // vollständig: Liest eine Auswertung in der Grund-Belegung keines der beiden
  // Felder, nimmt sie bei jeder anderen Belegung denselben Weg und kommt zum
  // selben Ergebnis. Jedes empfindliche Kommando liest also mindestens eines
  // der Felder, auch eines, das erst bei gemischter Belegung kippt (V4b).
  // Strenger als zuvor ist der Fall nur bei einem Kommando, das ein Feld liest,
  // ohne dass sein Ergebnis davon abhängt; auch das ist ein stilles Lesen.
  //
  // 4T-002661: Die Grund-Belegung ist EIN Objekt je Messung, das belege() für
  // jeden Kontext neu beschreibt, statt je Kontext ein neues Objekt mit einer
  // Abschrift aus Object.entries zu bauen (bis hierher 294 912 Objekte und
  // ebenso viele Eintrags-Listen je Lauf). Die Felder außer den beiden
  // Lage-Feldern sind eigene Werte des Objekts, die beiden Lage-Felder die
  // vermerkenden Getter seines Prototyps; das ist dieselbe Form wie zuvor.
  const NICHT_LAGE_FELDER = AVAILABILITY_CONTEXT_FIELDS.filter((f) => !LAGE_FELDER.includes(f));
  function vermerkendeGrundBelegung() {
    const messung = { gelesen: false };
    const lesezeichen = {};
    for (const feld of LAGE_FELDER) {
      Object.defineProperty(lesezeichen, feld, {
        get() {
          messung.gelesen = true;
          return false;
        },
      });
    }
    const grund = Object.create(lesezeichen);
    messung.belege = (ctx) => {
      for (const feld of NICHT_LAGE_FELDER) grund[feld] = ctx[feld];
      return grund;
    };
    return messung;
  }

  // 4T-002255: Dieselbe Messung, einmal je Bedingung statt einmal je Kommando.
  // Der Fall lag am 2026-10-14 ohne fremde Last bei rund 4900 ms seiner
  // 5000 ms. Jede Bedingung wird an allen Grund-Belegungen ausgewertet, über
  // isCommandAvailable mit ihrem ersten Kommando in der lesenden Hülle, und
  // ein Kommando gilt als empfindlich, wenn seine Bedingung ein Lage-Feld
  // liest; warum das für alle Kommandos derselben Bedingung trägt, steht bei
  // lesendeHuelle.
  //
  // 4T-002661: Die Schleife läuft außen über die Kontexte und innen über die
  // Bedingungen, die noch nicht beim Lesen gesehen wurden, damit die eine
  // Grund-Belegung je Kontext einmal beschrieben wird. Ausgewertet wird
  // dasselbe: jede Bedingung an jeder Grund-Belegung, bis sie ein Lage-Feld
  // liest.
  it('alle bisherigen Kommandos sind gegen beide Lage-Felder unempfindlich', () => {
    const bisherige = COMMANDS.filter((c) => !NEUE_KOMMANDOS.includes(c.id));
    expect(bisherige.length).toBe(COMMANDS.length - NEUE_KOMMANDOS.length);
    const messung = vermerkendeGrundBelegung();
    const fremdGelesen = new Set();
    const beobachtetJeBedingung = new Map();
    for (const cmd of bisherige) {
      if (!beobachtetJeBedingung.has(cmd.availability)) {
        beobachtetJeBedingung.set(cmd.availability, lesendeHuelle(cmd, fremdGelesen));
      }
    }
    let offen = [...beobachtetJeBedingung.values()];
    const lesend = new Set();
    for (const ctx of kontexte) {
      if (offen.length === 0) break;
      const grund = messung.belege(ctx);
      let gesehen = false;
      for (let i = 0; i < offen.length; i++) {
        messung.gelesen = false;
        isCommandAvailable(offen[i], grund);
        if (messung.gelesen) {
          lesend.add(offen[i].availability);
          gesehen = true;
        }
      }
      if (gesehen) offen = offen.filter((b) => !lesend.has(b.availability));
    }
    const empfindlich = bisherige.filter((c) => lesend.has(c.availability)).map((c) => c.id);
    expect([...fremdGelesen], 'die Palette liest am Kommando mehr als availability').toEqual([]);
    expect(empfindlich, 'Kommandos, die still ein Lage-Feld lesen').toEqual([]);
  });

  // 4T-002154: Gegenprobe, dass die Messung ein Lesen überhaupt sieht: Das
  // neue Kommando «Diagramm zu dieser Tabelle einfügen» liest das Feld in
  // einer Lage, in der es mit Datentabelle frei wäre.
  it('die Messung über das Lesen erkennt ein Kommando, das ein Lage-Feld liest', () => {
    const messung = vermerkendeGrundBelegung();
    const basis = kontexte.find((c) =>
      sollDiagramm('chart.insert', { ...c, inDatentabelle: true }),
    );
    expect(basis, 'keine Lage, in der das Kommando frei wäre').toBeTruthy();
    isCommandAvailable(
      COMMANDS.find((c) => c.id === 'chart.insert'),
      messung.belege(basis),
    );
    expect(messung.gelesen).toBe(true);
  });

  // 4T-002661: Die Belegung setzt inLageBelegung am Kontext, statt je Kontext
  // und Belegung eine Kopie zu bauen (bis hierher rund 2,4 Millionen Kopien je
  // Lauf); Vorbild ist test/unit/command-availability.test.js seit 4T-002562.
  // Eine abweichende Lage wird erst beim Vermerken abgeschrieben, weil der
  // Kontext danach wieder seine Grund-Belegung trägt.
  function inLageBelegung(ctx, inDatentabelle, diagrammGewaehlt, auswertung) {
    ctx.inDatentabelle = inDatentabelle;
    ctx.diagrammGewaehlt = diagrammGewaehlt;
    try {
      return auswertung(ctx);
    } finally {
      ctx.inDatentabelle = false;
      ctx.diagrammGewaehlt = false;
    }
  }
  const traegtLage = (c) => c.inDatentabelle || c.diagrammGewaehlt;

  it('die beiden neuen Kommandos, aufgezählt über Basis mal vier Belegungen', () => {
    // Voraussetzung der Grund-Belegung: in KONTEXTE stehen beide Lage-Felder auf false.
    expect(kontexte.some(traegtLage)).toBe(false);
    for (const id of NEUE_KOMMANDOS) {
      const cmd = COMMANDS.find((c) => c.id === id);
      expect(cmd, `${id} fehlt in der Registry`).toBeTruthy();
      let frei = 0;
      let gesperrt = 0;
      const abweichend = [];
      const auswerten = (c) => {
        const wert = isCommandAvailable(cmd, c);
        if (wert) frei += 1;
        else gesperrt += 1;
        if (wert !== sollDiagramm(id, c) && abweichend.length < 3) abweichend.push({ ...c });
      };
      for (const ctx of kontexte) {
        for (const [a, d] of LAGE_BELEGUNGEN) inLageBelegung(ctx, a, d, auswerten);
      }
      expect(abweichend, `${id}: weicht von der Regel ab`).toEqual([]);
      expect(frei, `${id}: nie wählbar`).toBeGreaterThan(0);
      expect(gesperrt, `${id}: nie gesperrt`).toBeGreaterThan(0);
    }
    // Und KONTEXTE trägt danach wieder seine Grund-Belegung.
    expect(kontexte.some(traegtLage)).toBe(false);
  });
});
