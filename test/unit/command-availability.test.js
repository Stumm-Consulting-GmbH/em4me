// 4T-001635 (Epic 3E-000295): Katalog-Tests des Verfuegbarkeits-Modells
// (src/shared/commands/command-availability.js) plus DER DURCHLAUF-WAECHTER
// mit allen vier Pruefpunkten aus dem Zuschnitt in 4T-000918:
//
//   1. Vollstaendigkeit  — jedes Kommando traegt ein availability-Feld.
//   2. Katalog-Treue     — jeder genannte Name steht im Katalog, und kein Name
//                          des Katalogs ist tot.
//   3. Kein Nebenweg im Menue    (4T-001637) — kein Menue-Eintrag entscheidet
//                          seine Freigabe selbst, und ein Untermenue-Punkt mit
//                          eigener Regel nimmt keinem Kind seine Freigabe.
//   4. Kein Nebenweg in der Palette (4T-001637) — die acht Kontext-Mengen und
//                          der Endpunkt `return true` sind fort.
//
// **Punkt 3 und 4 sind der Kern, nicht der Zierat.** Ohne sie waere das
// gemeinsame Modell eine dritte Fassung der Regeln neben den beiden alten —
// genau der Weg, den 4T-000918 als untauglich ausschliesst. Sie stehen hier und
// nicht je bei ihrer Seite, damit «der Waechter» EIN Ort ist; die Karte der
// Aenderungsklassen fuehrt diese Datei deshalb in Ä4, Ä5 und Ä7, weil sie
// Renderer, Main und den geteilten Kern liest.
//
// Muster command-placement.test.js: Datenmodell-Tests plus Waechter gegen den
// realen Bestand, nicht gegen eine Attrappe.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AVAILABILITY_CATALOG,
  AVAILABILITY_CONTEXT_FIELDS,
  AVAILABILITY_NAMES,
  AVAILABILITY_NAMES_OHNE_MENUE,
  RENDERER_CONTEXT_FIELDS,
  SHARED_CONTEXT_FIELDS,
  availabilityCondition,
  availabilityContext,
  isAvailabilityName,
  isAvailable,
} from '../../src/shared/commands/command-availability.js';
import { COMMANDS } from '../../src/shared/commands/commands.js';

const HIER = path.dirname(fileURLToPath(import.meta.url));
const WURZEL = path.resolve(HIER, '..', '..');
// 4T-001737 (Epic 3E-000308): Der Menue-Baum ist auf mehrere Dateien verteilt,
// seit das Arbeitsbereiche-Untermenue nach menu-workspaces.js ausgezogen ist.
// Gelesen wird deshalb der GANZE Ordner src/main/menu/ statt allein menu.js —
// sonst faenden die Basislinien-Waechter die vier Lebenszyklus-Eintraege nicht
// mehr und meldeten eine Luecke, die es nicht gibt. Die Ordner-Lesung deckt
// jeden weiteren Auszug aus der Menue-Fabrik mit, ohne dass hier eine
// Datei-Liste nachzupflegen waere. Die zeilenweise Auswertung bleibt gueltig,
// weil ein Menue-Eintrag nie ueber eine Datei-Grenze reicht.
const MENUE_ORDNER = path.join(WURZEL, 'src', 'main', 'menu');
const MENUE_QUELLE = fs
  .readdirSync(MENUE_ORDNER)
  .filter((name) => name.endsWith('.js'))
  .sort()
  .map((name) => fs.readFileSync(path.join(MENUE_ORDNER, name), 'utf8'))
  .join('\n');
const PALETTE_QUELLE = fs.readFileSync(
  path.join(WURZEL, 'src', 'renderer', 'modules', 'command-palette.js'),
  'utf8',
);

// 4T-002024 (Epic 3E-000192): Die beiden Lagen des aktiven Editors bleiben aus
// der Voll-Aufzählung. Jedes boolsche Feld verdoppelt sie, mit beiden würde sie
// vervierfacht (die Zahl steht aus demselben Grund wie bei alleKontexte nicht
// im Text), und ihre Zeit trüge jeder Lauf für genau zwei Bedingungen.
// Stattdessen stehen zwei eigene Fälle weiter unten: Alle Bedingungen, die die
// Felder nicht nennen, sind gegen sie unempfindlich (jede der drei übrigen
// Belegungen gegen die Grund-Belegung, über alle Basis-Kontexte; Stand
// 4T-002562), und die beiden Bedingungen, die sie nennen, werden über Basis
// mal vier Belegungen aufgezählt. In der Grundgesamtheit KONTEXTE stehen beide
// auf false.
const LAGE_FELDER = ['inDatentabelle', 'diagrammGewaehlt'];
// Die vier Belegungen zweier Felder, der Lage-Felder wie der Verlaufs-Felder.
const BELEGUNGEN = [
  [false, false],
  [true, false],
  [false, true],
  [true, true],
];
// 4T-002642 (Epic 3E-000397): Die beiden Verlaufs-Felder bleiben aus demselben
// Grund aus der Voll-Aufzählung wie die Lage-Felder; ihre beiden eigenen Fälle
// stehen weiter unten. In KONTEXTE stehen beide auf false.
const VERLAUF_FELDER = ['kannZurueck', 'kannVor'];
const BOOL_FIELDS = AVAILABILITY_CONTEXT_FIELDS.filter(
  (f) => f !== 'viewMode' && !LAGE_FELDER.includes(f) && !VERLAUF_FELDER.includes(f),
);
// Die acht realen Ansichts-Modi plus null (kein Reiter). 'mindmap' ist seit
// 4T-001047 dabei, 'canvas' seit 4T-001697 (Modus aus 4T-001653), 'kanban' seit
// 4T-001847, 'presentation' seit 4T-002160; sourceToggle laesst alle vier
// bewusst draussen, weil dort kein Quelltext sichtbar ist.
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

// Alle Kontexte ueber den Vertrag: jede boolsche Belegung der Felder mal jeden
// Ansichts-Modus samt «kein Reiter». Das ist die Grundgesamtheit der
// Feld-Pruefung unten — sie soll nicht an einer geschickt gewaehlten
// Stichprobe haengen. Die Zahl steht bewusst nicht mehr im Text: Sie waechst
// exponentiell mit jedem neuen Feld des Vertrags und war zuletzt zweimal
// veraltet (4T-001847).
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

const KONTEXTE = alleKontexte();

// 4T-002562: Schlüssel einer Belegung über die genannten Felder als Zahl statt
// als verketteter Text. Je Feld eine Dezimalstelle: ein boolsches Feld als 0
// oder 1, viewMode als seine Stelle in VIEW_MODES (0 bis 8). Weil jede Stelle
// unter zehn bleibt, bekommen genau die gleichen Belegungen denselben
// Schlüssel; die Kontexte zerfallen also in dieselben Gruppen wie mit dem
// Text-Schlüssel, nur ohne je Auswertung eine Zeichenkette zu bauen. Gemessen
// am 2026-11-12 in einem Wegwerf-Skript über den ganzen Katalog: 430 statt
// 1580 ms. Grenzen: Bis 15 Felder bleibt die Zahl unter
// Number.MAX_SAFE_INTEGER (eine Bedingung nennt heute höchstens sieben), und
// jeder viewMode der Belegungen steht in VIEW_MODES, weil KONTEXTE aus genau
// dieser Liste gebaut ist.
const schluesselStelle = (ctx, f) =>
  f === 'viewMode' ? VIEW_MODES.indexOf(ctx.viewMode) : +!!ctx[f];
const belegungsSchluessel = (ctx, felder) =>
  felder.reduce((s, f) => s * 10 + schluesselStelle(ctx, f), 0);

// 4T-002562: Liest eine Bedingung ein Feld, das sie nicht nennt? Gleiche
// Belegung der genannten Felder muss über die ganze Grundgesamtheit dieselbe
// Antwort geben. Eine Funktion für den Fall und seine Gegenprobe, damit die
// Gegenprobe genau den Mechanismus prüft, auf dem der Fall steht.
function liestUngenanntesFeld(bedingung) {
  const gesehen = new Map();
  for (const ctx of KONTEXTE) {
    const schluessel = belegungsSchluessel(ctx, bedingung.felder);
    const wert = bedingung.pruefe(ctx);
    if (!gesehen.has(schluessel)) gesehen.set(schluessel, wert);
    else if (gesehen.get(schluessel) !== wert) return true;
  }
  return false;
}

// 4T-002562: Eine Belegung zweier Felder wird für eine Auswertung am Kontext
// selbst gesetzt und danach wieder auf false gestellt, statt je Belegung eine
// Kopie des Kontexts zu bauen. Die Kopien waren die Kosten der beiden Lage-Fälle:
// rund 44 Millionen neue Objekte je Lauf. Die Fälle einer Datei laufen
// nacheinander, und das finally stellt den Kontext auch nach einer Ausnahme
// zurück; KONTEXTE trägt nach jeder Auswertung wieder seine Grund-Belegung.
// 4T-003127: gemeinsam für die Lage-Felder und die Verlaufs-Felder, damit das
// Kopier-Muster nicht mit dem nächsten Feld-Paar zurückkehrt. Je Paar schreibt
// ein eigener Setzer mit festen Feld-Namen: Mit `ctx[feld] = …` für beide Paare
// brauchte das zweite gemessen das Dreifache des ersten.
const setzeLage = (ctx, a, b) => {
  ctx.inDatentabelle = a;
  ctx.diagrammGewaehlt = b;
};
const setzeVerlauf = (ctx, a, b) => {
  ctx.kannZurueck = a;
  ctx.kannVor = b;
};
function inBelegung(ctx, setze, [a, b], auswertung) {
  setze(ctx, a, b);
  try {
    return auswertung(ctx);
  } finally {
    setze(ctx, false, false);
  }
}
// Nennt die Bedingung eines der beiden Felder?
const nennt = (bedingung, felder) => bedingung.felder.some((f) => felder.includes(f));
const inGrundBelegung = (felder) => KONTEXTE.every((c) => felder.every((f) => c[f] === false));

// Antwortet eine Bedingung bei irgendeiner Belegung der beiden Felder anders als
// bei der Grund-Belegung? Voraussetzung: inGrundBelegung der beiden Felder.
const WECHSEL = BELEGUNGEN.filter(([a, b]) => a || b);
function empfindlich(setze, pruefe) {
  return KONTEXTE.some((ctx) => {
    const grund = pruefe(ctx);
    return WECHSEL.some((w) => inBelegung(ctx, setze, w, pruefe) !== grund);
  });
}

function kontext(teil) {
  return availabilityContext(teil);
}

describe('Kontext-Vertrag (4T-001635)', () => {
  it('nennt die siebzehn gemeinsamen und die drei renderer-eigenen Felder', () => {
    expect(SHARED_CONTEXT_FIELDS).toEqual([
      'hasTab',
      'manualTab',
      'systemTab',
      'viewMode',
      'editMode',
      'hasArea',
      'hasBook',
      'hasShelf',
      'hasWorkspace',
      // 4T-001697 (Epic 3E-000287): das zehnte Feld, und das einzige, das eine
      // Eigenschaft des INHALTS meldet statt eine des Zustands.
      'canvasTab',
      // 4T-001847 (Epic 3E-000110): das elfte Feld, das zweite mit einer
      // Eigenschaft des INHALTS — ist das aktive Dokument eine Tafel?
      'tafelTab',
      // 4T-002160 (Epic 3E-000149): ist das aktive Dokument eine Präsentation?
      // Im Zuschnitt von tafelTab, eine weitere Eigenschaft des INHALTS.
      'praesentationTab',
      // 4T-001852 (Epic 3E-000110): das zwölfte Feld, das dritte mit einer
      // Eigenschaft des INHALTS — ist das aktive Dokument leer? Es entscheidet
      // über das Umwandeln in eine Tafel und wird auf beiden Prozess-Seiten
      // aus derselben Funktion hergeleitet (dokumentIstLeer).
      'leeresDokument',
      // 4T-002024 (Epic 3E-000192): das dreizehnte und vierzehnte Feld, die
      // ersten mit einer Lage IN der Ansicht — Datentabelle unter der
      // Schreibmarke oder angeklickt, Diagramm unter der Schreibmarke oder
      // ausgewählt. Beide Seiten lesen sie aus lageFuer (charts/chart-lage.js).
      'inDatentabelle',
      'diagrammGewaehlt',
      // 4T-002642 (Epic 3E-000397): «Zurück» und «Vor» im Verlauf möglich.
      'kannZurueck',
      'kannVor',
    ]);
    // 4T-002406 (Epic 3E-000266): `karteikarteTab`, ob das aktive Dokument eine
    // Karteikarte ist; renderer-eigen, weil der Menü-Zustand den Überblick der
    // Datenbank nicht führt.
    expect(RENDERER_CONTEXT_FIELDS).toEqual(['inTable', 'hasCalendarConfig', 'karteikarteTab']);
    // 4T-001541: Die Gesamt-Liste wird nicht mehr gegen die Zahl 12 gehalten,
    // sondern gegen ihre beiden Bestandteile. Die Zahl war die Summe der
    // Listen darüber und musste mit jedem neuen Feld ein zweites Mal
    // nachgezogen werden; die Aussage dagegen ist, dass die Gesamt-Liste genau
    // aus den beiden Teil-Listen besteht — nichts fehlt, nichts kommt hinzu,
    // kein Feld steht doppelt.
    expect(AVAILABILITY_CONTEXT_FIELDS).toEqual([
      ...SHARED_CONTEXT_FIELDS,
      ...RENDERER_CONTEXT_FIELDS,
    ]);
    expect(new Set(AVAILABILITY_CONTEXT_FIELDS).size).toBe(AVAILABILITY_CONTEXT_FIELDS.length);
  });

  it('availabilityContext normalisiert defensiv auf den Vertrag', () => {
    const leer = availabilityContext(null);
    expect(Object.keys(leer).sort()).toEqual([...AVAILABILITY_CONTEXT_FIELDS].sort());
    for (const feld of BOOL_FIELDS) expect(leer[feld]).toBe(false);
    expect(leer.viewMode).toBe(null);

    const gemischt = availabilityContext({
      hasTab: 1,
      systemTab: 'ja',
      viewMode: '',
      unbekannt: true,
    });
    expect(gemischt.hasTab).toBe(true);
    expect(gemischt.systemTab).toBe(true);
    expect(gemischt.viewMode).toBe(null);
    expect(gemischt.hasArea).toBe(false);
    expect('unbekannt' in gemischt).toBe(false);
  });
});

describe('Bedingungs-Katalog (4T-001635)', () => {
  it('traegt genau die benannten Bedingungen des Katalogs', () => {
    expect(AVAILABILITY_NAMES).toEqual([
      'immer',
      'anyTab',
      'contentTab',
      'fileTab',
      'viewMode',
      'sourceToggle',
      'area',
      'areaOhneBuchUndRegal',
      'areaOrTab',
      'buch',
      'regal',
      'workspaceMit',
      'workspaceOhne',
      // 4T-001697 (Epic 3E-000287): die beiden Canvas-Bedingungen, nach dem
      // freigegebenen Zuschnitt von 4T-001635 hinzugekommen. Ihre Ausdruecke
      // stammen woertlich aus den enabled-Zeilen, die menu.js bis dahin selbst
      // trug; der Katalog ist damit gewachsen, seine Regeln sind es nicht.
      'canvasAnsicht',
      'canvasKarte',
      // 4T-001805 (Epic 3E-000292): die dritte Canvas-Bedingung. Sie traegt
      // die Ausgabe im offenen Format JSON Canvas und nennt `hasTab`
      // ausdruecklich, weil ihr Menue-Eintrag unter einem Untermenue-Punkt mit
      // eigener Freigabe-Regel haengt.
      'canvasFlaecheOffen',
      // 4T-001847 (Epic 3E-000110): die Bedingung des Tafel-Ansichts-Modus, im
      // Zuschnitt von canvasAnsicht und aus demselben Grund — der Modus ist
      // dokument-abhaengig.
      'tafelAnsicht',
      // 4T-002160 (Epic 3E-000149): die Bedingung des Präsentations-Ansichts-
      // Modus, im Zuschnitt von tafelAnsicht.
      'praesentationsAnsicht',
      // 4T-002162 (Epic 3E-000149): die Bedingung der Vorführung, im Zuschnitt
      // von tafelKarte — sie startet nur aus der gezeigten Präsentations-Ansicht.
      'praesentationsAnsichtAktiv',
      // 4T-002163 (Epic 3E-000149): die Bedingung der beiden Ausgaben des
      // Foliensatzes, im Zuschnitt von canvasFlaecheOffen — sie nennt `hasTab`
      // ausdrücklich, weil beide Einträge unter dem Untermenü «Exportieren»
      // mit eigener Freigabe-Regel hängen.
      'praesentationsDokument',
      // 4T-002282 (Epic 3E-000348): die Bedingung des Dialogs «Gestaltung
      // dieser Präsentation…», der in den Dateikopf schreibt — eine änderbare
      // Präsentation in jeder Ansicht; sie liest editMode wie die beiden
      // Diagramm-Bedingungen.
      'praesentationAenderbar',
      // 4T-001849 (Epic 3E-000110): die Bedingung der Tafel-Befehle, im
      // Zuschnitt von canvasKarte — die Karte entsteht in der gezeigten Tafel,
      // und die gibt es nur in dieser Ansicht.
      'tafelKarte',
      // 4T-002843 (Epic 3E-000499): die Bedingung der schreibenden
      // Tafel-Befehle — tafelKarte an einem Dokument, das geschrieben werden
      // darf; sie liest editMode wie praesentationAenderbar.
      'tafelAenderbar',
      // 4T-001852 (Epic 3E-000110): die Bedingung des Umwandelns — leeres
      // Dokument, das geschrieben werden darf und noch keine Tafel ist. Sie
      // nennt `tafelTab` ausdrücklich, obwohl ein Tafel-Dokument nie leer sein
      // kann; dieselbe Überlegung wie bei canvasFlaecheOffen.
      'leeresDokumentOhneTafel',
      // 4T-002024 (Epic 3E-000192): die beiden Diagramm-Bedingungen —
      // Editor-Kontext, sichtbarer Quelltext bzw. Live-Modus und die jeweilige
      // Lage. Die ersten Bedingungen mit Menü-Eintrag, die editMode lesen.
      'datentabelleAenderbar',
      'diagrammAenderbar',
      'editor',
      'tabelle',
      'editorUndKalender',
      // 4T-001874 (Epic 3E-000323): die Bedingung des Dialogs «Datum
      // umrechnen» — Bereich mit Zeitrechnung, bewusst ohne Editor-Bedingung.
      'bereichUndKalender',
      // 4T-002406 (Epic 3E-000266): «In der Maske öffnen» an einer Karteikarte;
      // menüfrei, weil sie das renderer-eigene Feld karteikarteTab liest.
      'karteikarte',
      // 4T-002642 (Epic 3E-000397): «Zurück» und «Vor», je ein Verlaufs-Feld.
      'navZurueck',
      'navVor',
    ]);
    expect(new Set(AVAILABILITY_NAMES).size).toBe(AVAILABILITY_NAMES.length);
  });

  it('jede Bedingung nennt nur Felder des Vertrags und liefert einen Wahrheitswert', () => {
    for (const bedingung of AVAILABILITY_CATALOG) {
      for (const feld of bedingung.felder) {
        expect(
          AVAILABILITY_CONTEXT_FIELDS.includes(feld),
          `Bedingung ${bedingung.name} liest das vertragsfremde Feld ${feld}`,
        ).toBe(true);
      }
      expect(typeof bedingung.pruefe(kontext({}))).toBe('boolean');
    }
  });

  // Die Feld-Liste ist nicht nur Dokumentation: Sie ist die Zusage, welche
  // Zustands-Felder eine Prozess-Seite fuer diese Bedingung ueberhaupt
  // befuellen muss. Wer still ein weiteres Feld liest, bricht sie — und der
  // Bruch faellt erst beim Verbraucher auf, dem das Feld fehlt.
  // 4T-001847 (Epic 3E-000110): Der Vergleich sammelt seit diesem Vorgang
  // Befunde und behauptet **einmal**, statt je Paar aus Bedingung und Kontext
  // eine Behauptung aufzustellen. Grund: Die Grundgesamtheit waechst
  // exponentiell mit jedem neuen boolschen Feld des Vertrags — mit `tafelTab`
  // von 14 336 auf 32 768 Kontexte —, und 655 000 Behauptungen rissen das
  // Vitest-Vorgabe-Limit von 5 s unter der Last des Voll-Laufs. Die AUSSAGE
  // ist unveraendert: Es wird dieselbe Grundgesamtheit durchlaufen und
  // dasselbe verglichen; allein die Buchfuehrung ist billiger geworden, und
  // der Befund nennt jetzt zusaetzlich die Bedingung namentlich. Ein
  // angehobenes Zeitlimit waere der schlechtere Weg gewesen: Es haette den
  // naechsten neuen Feld-Zuwachs erneut gerissen (test/zeitlimits.js, «Eine
  // Grenze, die ein zweites Mal steigt, verdeckt einen Befund»).
  // 4T-002562: Der Vergleich steht seither in liestUngenanntesFeld oben und
  // bildet den Schlüssel der Belegung als Zahl (belegungsSchluessel);
  // Grundgesamtheit, Vergleich und Wortlaut des Befunds sind unverändert.
  it('keine Bedingung liest ein Feld, das sie nicht nennt', () => {
    const befunde = AVAILABILITY_CATALOG.filter(liestUngenanntesFeld).map(
      (b) => `Bedingung ${b.name} haengt an einem Feld ausserhalb von [${b.felder.join(', ')}]`,
    );
    expect(befunde).toEqual([]);
  });

  // Gegenprobe der Erkennung: Eine Bedingung, die ein nicht genanntes Feld
  // liest, muss der Durchlauf oben wirklich finden — sonst waere sein Schweigen
  // wertlos (L11). Gemessen an derselben Grundgesamtheit, aber an einer
  // eigens gebauten, absichtlich falschen Bedingung. Seit 4T-002562 über
  // dieselbe Funktion wie der Fall, statt über eine Abschrift seiner Schleife.
  it('findet eine Bedingung, die ein nicht genanntes Feld liest (Gegenprobe)', () => {
    const luegner = {
      name: 'luegner',
      felder: ['hasTab'],
      pruefe: (c) => !!c.hasTab && !c.editMode,
    };
    expect(liestUngenanntesFeld(luegner)).toBe(true);
  });

  // 4T-002024 (Epic 3E-000192): Die beiden Lage-Felder stehen in KONTEXTE fest
  // auf false. Die zwei Fälle hier schließen die Lücke, die das öffnet.
  //
  // Erstens: Jede Bedingung, die keines der beiden Felder nennt, antwortet mit
  // beiden auf true genauso wie mit beiden auf false — über alle
  // Basis-Kontexte. Damit ist die Aussage «keine Bedingung liest ein Feld, das
  // sie nicht nennt» für die beiden Felder an dieser Stelle getroffen.
  // Alle vier Belegungen der beiden Felder gegen die Grund-Belegung (V4b der
  // Nachbesserung vom 2026-09-30): Ein Vergleich nur von «beide an» gegen
  // «beide aus» übersähe eine Bedingung wie `inDatentabelle && !diagrammGewaehlt`.
  //
  // 4T-002562: Dieselbe Frage an dieselbe Grundgesamtheit, aber billiger. Bis
  // hierher baute der Fall je Bedingung, Kontext und Belegung eine Kopie des
  // Kontexts und riss am 2026-11-12 in der vollen Suite der Merge-Queue die
  // 5000 ms; einzeln und ohne Last brauchte er 4768 ms. Jetzt ist die
  // Grund-Belegung der Kontext selbst (in KONTEXTE stehen beide Lage-Felder auf
  // false, der Fall stellt das fest), und die drei übrigen Belegungen setzt
  // inBelegung am Kontext und stellt sie danach zurück. Der Vergleich der
  // Grund-Belegung mit sich selbst entfällt: Er verglich zwei inhaltsgleiche
  // Eingaben und konnte bei keiner Bedingung anschlagen, die bei gleicher
  // Eingabe gleich antwortet, auch bei einer nicht, die fremde Felder liest.
  // Dass die Grund-Belegung nach jedem verändernden Fall wieder steht, stellen
  // die drei Fälle an ihrem Ende fest.
  const lageEmpfindlich = (pruefe) => empfindlich(setzeLage, pruefe);

  it('Bedingungen ohne Lage-Feld sind gegen beide Lage-Felder unempfindlich', () => {
    // Voraussetzung der Grund-Belegung: in KONTEXTE stehen beide Lage-Felder auf false.
    expect(KONTEXTE.some((c) => c.inDatentabelle || c.diagrammGewaehlt)).toBe(false);
    const ohneLage = AVAILABILITY_CATALOG.filter((b) => !nennt(b, LAGE_FELDER));
    expect(ohneLage.length).toBe(AVAILABILITY_CATALOG.length - 2);
    const befunde = ohneLage.filter((b) => lageEmpfindlich(b.pruefe)).map((b) => b.name);
    expect(befunde, 'Bedingungen, die still ein Lage-Feld lesen').toEqual([]);
    expect(KONTEXTE.some((c) => c.inDatentabelle || c.diagrammGewaehlt)).toBe(false);
  });

  // Gegenprobe zum Fall darüber: Eine Bedingung, die still ein Lage-Feld liest,
  // muss er wirklich finden — auch eine, die nur bei gemischter Belegung kippt.
  it('findet eine Bedingung, die still ein Lage-Feld liest (Gegenprobe)', () => {
    const luegner = [
      (c) => !!c.hasTab && !c.diagrammGewaehlt,
      (c) => !!c.hasTab && !!c.inDatentabelle && !c.diagrammGewaehlt,
      (c) => !!c.hasTab && !c.inDatentabelle && !!c.diagrammGewaehlt,
      (c) => !!c.hasTab && c.inDatentabelle !== c.diagrammGewaehlt,
    ];
    expect(luegner.map(lageEmpfindlich)).toEqual([true, true, true, true]);
    expect(KONTEXTE.some((c) => c.inDatentabelle || c.diagrammGewaehlt)).toBe(false);
  });

  // Zweitens: Die beiden Bedingungen, die ein Lage-Feld nennen, werden über
  // Basis mal vier Belegungen der Lage-Felder aufgezählt. Geprüft wird wie oben,
  // dass keine ein Feld außerhalb ihrer Liste liest, und dazu ihr Ausdruck.
  //
  // 4T-002562: Die Belegung setzt inBelegung am Kontext, statt eine Kopie zu
  // bauen, und der Schlüssel ist die Zahl aus belegungsSchluessel; alle vier
  // Belegungen bleiben, weil der Fall auch freie und gesperrte Lagen zählt.
  it('die beiden Lage-Bedingungen, aufgezählt über Basis mal vier Belegungen', () => {
    const mitLage = AVAILABILITY_CATALOG.filter((b) => nennt(b, LAGE_FELDER));
    expect(mitLage.map((b) => b.name)).toEqual(['datentabelleAenderbar', 'diagrammAenderbar']);
    const soll = {
      datentabelleAenderbar: (c) =>
        !!c.hasTab &&
        !c.manualTab &&
        !c.systemTab &&
        !!c.editMode &&
        ['source', 'split', 'live'].includes(c.viewMode) &&
        !!c.inDatentabelle,
      diagrammAenderbar: (c) =>
        !!c.hasTab &&
        !c.manualTab &&
        !c.systemTab &&
        !!c.editMode &&
        ['source', 'split', 'live'].includes(c.viewMode) &&
        !!c.diagrammGewaehlt,
    };
    const befunde = [];
    for (const b of mitLage) {
      const gesehen = new Map();
      let frei = 0;
      let gesperrt = 0;
      let falsch = 0;
      const auswerten = (c) => {
        const wert = b.pruefe(c);
        if (wert) frei += 1;
        else gesperrt += 1;
        if (wert !== soll[b.name](c)) falsch += 1;
        const schluessel = belegungsSchluessel(c, b.felder);
        if (!gesehen.has(schluessel)) gesehen.set(schluessel, wert);
        else if (gesehen.get(schluessel) !== wert) {
          befunde.push(`${b.name} liest ein Feld außerhalb von [${b.felder.join(', ')}]`);
        }
      };
      for (const ctx of KONTEXTE) {
        for (const w of BELEGUNGEN) inBelegung(ctx, setzeLage, w, auswerten);
      }
      expect(falsch, `${b.name}: Ausdruck weicht ab`).toBe(0);
      expect(frei, `${b.name}: gibt nie frei`).toBeGreaterThan(0);
      expect(gesperrt, `${b.name}: sperrt nie`).toBeGreaterThan(0);
    }
    expect([...new Set(befunde)]).toEqual([]);
    expect(KONTEXTE.some((c) => c.inDatentabelle || c.diagrammGewaehlt)).toBe(false);
  });

  // 4T-002642 (Epic 3E-000397): Die beiden Verlaufs-Felder stehen in KONTEXTE
  // fest auf false. Die zwei Fälle hier sind nach dem Muster der Lage-Fälle
  // darüber gebaut und zählen wie sie die volle Grundgesamtheit auf. Erstens:
  // Jede Bedingung ohne Verlaufs-Feld antwortet bei jeder Belegung beider
  // Felder wie bei beiden auf false. Zweitens: Die beiden Verlaufs-Bedingungen
  // lesen genau ihr Feld.
  //
  // 4T-003127: Beide Fälle bauten je Bedingung, Kontext und Belegung eine Kopie
  // des Kontexts. Jetzt setzen sie die Belegung am Kontext, wie die Lage-Fälle
  // seit 4T-002562 und mit derselben Hilfsfunktion; dieselben Vergleiche bleiben.
  const verlaufEmpfindlich = (pruefe) => empfindlich(setzeVerlauf, pruefe);

  it('Bedingungen ohne Verlaufs-Feld sind gegen beide Verlaufs-Felder unempfindlich', () => {
    expect(inGrundBelegung(VERLAUF_FELDER)).toBe(true);
    const ohne = AVAILABILITY_CATALOG.filter((b) => !nennt(b, VERLAUF_FELDER));
    expect(ohne.length).toBe(AVAILABILITY_CATALOG.length - 2);
    const befunde = ohne.filter((b) => verlaufEmpfindlich(b.pruefe)).map((b) => b.name);
    expect(befunde, 'Bedingungen, die still ein Verlaufs-Feld lesen').toEqual([]);
    // Gegenprobe: eine Bedingung, die still ein Verlaufs-Feld liest, fällt auf.
    expect(verlaufEmpfindlich((c) => !!c.hasTab && !c.kannVor)).toBe(true);
    expect(inGrundBelegung(VERLAUF_FELDER)).toBe(true);
  });

  it('die beiden Verlaufs-Bedingungen lesen genau ihr Feld', () => {
    const mit = AVAILABILITY_CATALOG.filter((b) => nennt(b, VERLAUF_FELDER));
    expect(mit.map((b) => [b.name, b.felder])).toEqual([
      ['navZurueck', ['kannZurueck']],
      ['navVor', ['kannVor']],
    ]);
    let falsch = 0;
    for (const ctx of KONTEXTE) {
      for (const [z, v] of BELEGUNGEN) {
        inBelegung(ctx, setzeVerlauf, [z, v], (c) => {
          if (isAvailable('navZurueck', c) !== z) falsch += 1;
          if (isAvailable('navVor', c) !== v) falsch += 1;
        });
      }
    }
    expect(falsch, 'Verlaufs-Bedingungen lesen mehr als ihr Feld').toBe(0);
    expect(inGrundBelegung(VERLAUF_FELDER)).toBe(true);
  });

  it('wertet jede Bedingung an ihrer freigebenden und ihrer sperrenden Lage aus', () => {
    expect(isAvailable('immer', kontext({}))).toBe(true);

    expect(isAvailable('anyTab', kontext({ hasTab: true }))).toBe(true);
    expect(isAvailable('anyTab', kontext({}))).toBe(false);

    expect(isAvailable('contentTab', kontext({ hasTab: true, manualTab: true }))).toBe(true);
    expect(isAvailable('contentTab', kontext({ hasTab: true, systemTab: true }))).toBe(false);

    expect(isAvailable('fileTab', kontext({ hasTab: true }))).toBe(true);
    expect(isAvailable('fileTab', kontext({ hasTab: true, manualTab: true }))).toBe(false);
    expect(isAvailable('fileTab', kontext({ hasTab: true, systemTab: true }))).toBe(false);

    expect(isAvailable('viewMode', kontext({}))).toBe(true);
    expect(isAvailable('viewMode', kontext({ systemTab: true }))).toBe(false);

    // 4T-001765 (Epic 3E-000186, E6): sourceToggle verlangt seither
    // zusaetzlich ein geoeffnetes Dokument, das keine System-Seite ist — die
    // strengere Regel, die die Statusleiste bis dahin selbst mitbrachte. Der
    // eigene Pruefblock dazu steht weiter unten.
    for (const modus of ['source', 'split', 'live']) {
      expect(isAvailable('sourceToggle', kontext({ viewMode: modus, hasTab: true }))).toBe(true);
    }
    for (const modus of ['rendered', 'mindmap']) {
      expect(isAvailable('sourceToggle', kontext({ viewMode: modus, hasTab: true }))).toBe(false);
    }

    expect(isAvailable('area', kontext({ hasArea: true }))).toBe(true);
    expect(isAvailable('area', kontext({}))).toBe(false);

    expect(isAvailable('areaOhneBuchUndRegal', kontext({ hasArea: true }))).toBe(true);
    expect(isAvailable('areaOhneBuchUndRegal', kontext({ hasArea: true, hasBook: true }))).toBe(
      false,
    );
    expect(isAvailable('areaOhneBuchUndRegal', kontext({ hasArea: true, hasShelf: true }))).toBe(
      false,
    );

    expect(isAvailable('areaOrTab', kontext({ hasTab: true }))).toBe(true);
    expect(isAvailable('areaOrTab', kontext({ hasArea: true }))).toBe(true);
    expect(isAvailable('areaOrTab', kontext({}))).toBe(false);

    expect(isAvailable('buch', kontext({ hasBook: true }))).toBe(true);
    expect(isAvailable('buch', kontext({}))).toBe(false);

    expect(isAvailable('regal', kontext({ hasShelf: true }))).toBe(true);
    expect(isAvailable('regal', kontext({}))).toBe(false);

    expect(isAvailable('workspaceMit', kontext({ hasWorkspace: true }))).toBe(true);
    expect(isAvailable('workspaceMit', kontext({}))).toBe(false);
    expect(isAvailable('workspaceOhne', kontext({}))).toBe(true);
    expect(isAvailable('workspaceOhne', kontext({ hasWorkspace: true }))).toBe(false);

    // 4T-001805 (Epic 3E-000292): die dritte Canvas-Bedingung, an jeder ihrer
    // vier Voraussetzungen einzeln gemessen. Sie traegt die Ausgabe im offenen
    // Format JSON Canvas: waehlbar in der OFFENEN Canvas-Ansicht, sonst
    // ausgegraut (Freigabe des Product Owners vom 2026-09-19 zu F2).
    const flaecheOffen = { hasTab: true, canvasTab: true, viewMode: 'canvas' };
    expect(isAvailable('canvasFlaecheOffen', kontext(flaecheOffen))).toBe(true);
    // Dokument mit Flaeche, aber in einer anderen Ansicht: gesperrt.
    expect(
      isAvailable('canvasFlaecheOffen', kontext({ ...flaecheOffen, viewMode: 'rendered' })),
    ).toBe(false);
    // Kein Reiter: gesperrt — und zwar ausgeschrieben, weil der
    // Untermenue-Punkt «Exportieren» dieselbe Voraussetzung traegt.
    expect(isAvailable('canvasFlaecheOffen', kontext({ ...flaecheOffen, hasTab: false }))).toBe(
      false,
    );
    // Einstellungs-Reiter: gesperrt.
    expect(isAvailable('canvasFlaecheOffen', kontext({ ...flaecheOffen, systemTab: true }))).toBe(
      false,
    );
    // Dokument ohne Flaeche: gesperrt.
    expect(isAvailable('canvasFlaecheOffen', kontext({ ...flaecheOffen, canvasTab: false }))).toBe(
      false,
    );

    const imEditor = { hasTab: true, editMode: true, viewMode: 'source' };
    expect(isAvailable('editor', kontext(imEditor))).toBe(true);
    expect(isAvailable('editor', kontext({ ...imEditor, editMode: false }))).toBe(false);
    expect(isAvailable('editor', kontext({ ...imEditor, viewMode: 'rendered' }))).toBe(false);
    expect(isAvailable('editor', kontext({ ...imEditor, manualTab: true }))).toBe(false);
    expect(isAvailable('editor', kontext({ ...imEditor, systemTab: true }))).toBe(false);

    expect(isAvailable('tabelle', kontext({ ...imEditor, inTable: true }))).toBe(true);
    expect(isAvailable('tabelle', kontext(imEditor))).toBe(false);

    // 4T-002024 (Epic 3E-000192): die beiden Diagramm-Bedingungen; die
    // Ansichten im Einzelnen misst der eigene Block weiter unten.
    expect(
      isAvailable('datentabelleAenderbar', kontext({ ...imEditor, inDatentabelle: true })),
    ).toBe(true);
    expect(isAvailable('datentabelleAenderbar', kontext(imEditor))).toBe(false);
    expect(isAvailable('diagrammAenderbar', kontext({ ...imEditor, diagrammGewaehlt: true }))).toBe(
      true,
    );
    expect(isAvailable('diagrammAenderbar', kontext(imEditor))).toBe(false);

    const mitKalender = { ...imEditor, hasArea: true, hasCalendarConfig: true };
    expect(isAvailable('editorUndKalender', kontext(mitKalender))).toBe(true);
    expect(isAvailable('editorUndKalender', kontext({ ...mitKalender, hasArea: false }))).toBe(
      false,
    );
    expect(
      isAvailable('editorUndKalender', kontext({ ...mitKalender, hasCalendarConfig: false })),
    ).toBe(false);

    // 4T-001874 (Epic 3E-000323): Bereich und Zeitrechnung genügen — ohne
    // Editor, ohne Dokument, in der Lese-Ansicht. Ohne Bereich oder ohne
    // Zeitrechnung gesperrt.
    const bereichMitKalender = { hasArea: true, hasCalendarConfig: true };
    expect(isAvailable('bereichUndKalender', kontext(bereichMitKalender))).toBe(true);
    expect(
      isAvailable(
        'bereichUndKalender',
        kontext({ ...bereichMitKalender, hasTab: true, viewMode: 'rendered' }),
      ),
    ).toBe(true);
    expect(isAvailable('bereichUndKalender', kontext({ hasCalendarConfig: true }))).toBe(false);
    expect(isAvailable('bereichUndKalender', kontext({ hasArea: true }))).toBe(false);
    expect(availabilityCondition('bereichUndKalender').felder).toEqual([
      'hasArea',
      'hasCalendarConfig',
    ]);
  });

  // 4T-001765 (Epic 3E-000186, E6): die strengere Editor-Regel im Katalog.
  //
  // **Warum hier ein eigener Prüfblock steht.** Die Menü-Basislinie weiter
  // unten hält je Kommando den NAMEN seiner Bedingung, und der Name
  // 'sourceToggle' hat sich nicht geändert — ihr Schweigen ist deshalb kein
  // Nachweis, dass die Regel unverändert ist. Geändert hat sich ihr AUSDRUCK,
  // und zwar absichtlich: Die drei Editor-Schalter verlangen jetzt auch im
  // Modell ein geöffnetes Dokument, das keine System-Seite ist. Dieser Block
  // schreibt die neue Regel fest, damit die Absicht belegt ist und nicht in
  // der Lücke zwischen Name und Ausdruck verschwindet.
  it('sourceToggle verlangt Quelltext UND ein geoeffnetes Dokument ohne System-Seite', () => {
    const bedingung = availabilityCondition('sourceToggle');
    expect(bedingung.felder).toEqual(['hasTab', 'systemTab', 'viewMode']);

    // Freigebend: die drei Quelltext-Modi an einem geöffneten Dokument.
    for (const modus of ['source', 'split', 'live']) {
      expect(isAvailable('sourceToggle', kontext({ viewMode: modus, hasTab: true }))).toBe(true);
      // Handbuch-Seiten bleiben ausdrücklich freigegeben: Ihr Quelltext ist
      // lesbar, und Umbruch, Zeilennummern und Gliederung wirken dort.
      expect(
        isAvailable('sourceToggle', kontext({ viewMode: modus, hasTab: true, manualTab: true })),
      ).toBe(true);
    }

    // Sperrend, und das ist der Zuwachs dieses Vorgangs: ohne Dokument und auf
    // einer System-Seite, deren gespeicherter Modus zufällig ein
    // Quelltext-Modus ist.
    for (const modus of ['source', 'split', 'live']) {
      expect(isAvailable('sourceToggle', kontext({ viewMode: modus }))).toBe(false);
      expect(
        isAvailable('sourceToggle', kontext({ viewMode: modus, hasTab: true, systemTab: true })),
      ).toBe(false);
    }

    // Und sie ist wirklich strenger und nicht anders: Was die alte Regel
    // (allein sourceVisible) sperrte, sperrt die neue auch.
    const altSourceVisible = (c) => ['source', 'split', 'live'].includes(c.viewMode);
    for (const ctx of KONTEXTE) {
      if (isAvailable('sourceToggle', ctx)) {
        expect(altSourceVisible(ctx), 'neue Regel gibt frei, wo die alte sperrte').toBe(true);
      }
    }
  });

  // 4T-002024 (Epic 3E-000192): die beiden Diagramm-Bedingungen je Ansicht und
  // Änderbarkeit (AK16, AK17, AK24 und AK31 des Vorgangs). Wählbar nur mit
  // Lage, in Quelltext, geteilter Ansicht oder Live-Modus und mit
  // eingeschaltetem Bearbeiten; nie in der Lese-Ansicht, der Canvas-, Tafel-
  // und Mindmap-Ansicht, nie auf Handbuch- und System-Seiten, nie ohne Reiter.
  it('Diagramm-Bedingungen je Ansicht, Bearbeiten und Anzeige', () => {
    const faelle = [
      ['datentabelleAenderbar', 'inDatentabelle'],
      ['diagrammAenderbar', 'diagrammGewaehlt'],
    ];
    for (const [name, feld] of faelle) {
      for (const viewMode of ['source', 'split', 'live']) {
        const basis = { hasTab: true, viewMode, [feld]: true };
        expect(
          isAvailable(name, kontext({ ...basis, editMode: true })),
          `${name} ${viewMode}`,
        ).toBe(true);
        // Anzeige statt Bearbeiten: nicht wählbar (AK17).
        expect(
          isAvailable(name, kontext({ ...basis, editMode: false })),
          `${name} ${viewMode}`,
        ).toBe(false);
        // Ohne Lage: nicht wählbar (AK16).
        expect(
          isAvailable(name, kontext({ ...basis, editMode: true, [feld]: false })),
          `${name} ${viewMode} ohne Lage`,
        ).toBe(false);
        // Die Lage der jeweils anderen Bedingung gibt nicht frei.
        const anderes = feld === 'inDatentabelle' ? 'diagrammGewaehlt' : 'inDatentabelle';
        expect(
          isAvailable(name, kontext({ hasTab: true, viewMode, editMode: true, [anderes]: true })),
          `${name} ${viewMode} mit fremder Lage`,
        ).toBe(false);
        // Handbuch- und System-Seite: nicht wählbar.
        expect(isAvailable(name, kontext({ ...basis, editMode: true, manualTab: true }))).toBe(
          false,
        );
        expect(isAvailable(name, kontext({ ...basis, editMode: true, systemTab: true }))).toBe(
          false,
        );
      }
      // Lese-Ansicht (AK31), Canvas-, Tafel-, Präsentations- und Mindmap-Ansicht:
      // auch mit Lage und eingeschaltetem Bearbeiten nicht wählbar.
      for (const viewMode of ['rendered', 'canvas', 'kanban', 'presentation', 'mindmap', null]) {
        for (const editMode of [true, false]) {
          expect(
            isAvailable(name, kontext({ hasTab: true, viewMode, editMode, [feld]: true })),
            `${name} ${viewMode} editMode=${editMode}`,
          ).toBe(false);
        }
      }
      // Ohne Reiter: nicht wählbar.
      expect(isAvailable(name, kontext({ viewMode: 'live', editMode: true, [feld]: true }))).toBe(
        false,
      );
    }
  });

  it('isAvailabilityName und availabilityCondition antworten ueber den Katalog', () => {
    for (const name of AVAILABILITY_NAMES) {
      expect(isAvailabilityName(name)).toBe(true);
      expect(availabilityCondition(name).name).toBe(name);
    }
    expect(isAvailabilityName('gibtEsNicht')).toBe(false);
    expect(availabilityCondition('gibtEsNicht')).toBe(null);
  });

  // Bewusst NICHT fail-closed; die Begruendung steht bei isAvailable. Der
  // Fall wird hier festgeschrieben, damit die Entscheidung nicht als
  // Nachlaessigkeit gelesen und still umgedreht wird.
  it('ein unbekannter Name gilt als verfuegbar, statt ein Kommando still zu sperren', () => {
    expect(isAvailable('gibtEsNicht', kontext({}))).toBe(true);
    expect(isAvailable(undefined, kontext({}))).toBe(true);
  });

  it('isAvailable ohne Kontext faellt auf den leeren Vertrag zurueck', () => {
    expect(isAvailable('anyTab')).toBe(false);
    expect(isAvailable('workspaceOhne')).toBe(true);
  });
});

describe('Durchlauf-Waechter ueber die Registry (4T-001635)', () => {
  // Punkt 1: Vollstaendigkeit. Bis hierher fielen 66 der 144 Kommandos auf den
  // stillen Endpunkt `return true` der Palette; danach steht an jedem ein Name,
  // den jemand geschrieben hat.
  it('jedes Kommando traegt ein availability-Feld', () => {
    const ohne = COMMANDS.filter(
      (c) => typeof c.availability !== 'string' || c.availability === '',
    );
    expect(
      ohne.map((c) => c.id),
      'Kommandos ohne availability-Feld (Pflichtfeld seit 4T-001635)',
    ).toEqual([]);
  });

  // Punkt 2, erste Haelfte: Katalog-Treue.
  it('jeder genannte Name steht im Katalog', () => {
    const fremd = COMMANDS.filter((c) => !isAvailabilityName(c.availability));
    expect(
      fremd.map((c) => `${c.id}: ${c.availability}`),
      'availability-Werte ausserhalb des Katalogs',
    ).toEqual([]);
  });

  // Punkt 2, zweite Haelfte: tote Namen fallen auf. Ein Katalog-Eintrag, den
  // kein Kommando mehr benutzt, ist entweder ein Ueberbleibsel oder das
  // Symptom eines vergessenen Nachzugs — beides gehoert gesehen.
  it('kein Katalog-Name ist tot', () => {
    const benutzt = new Set(COMMANDS.map((c) => c.availability));
    const tot = AVAILABILITY_NAMES.filter((n) => !benutzt.has(n));
    expect(tot, 'Katalog-Namen, die kein Kommando benutzt').toEqual([]);
  });

  // Die Zusage des Katalog-Kommentars, gegengeprueft am Bestand statt
  // geglaubt: Die drei menuefreien Bedingungen tragen wirklich kein
  // Menue-Kommando. Sie traegt den Waechter-Punkt 3 aus 4T-001637, der diese
  // drei aus der Menue-Pruefung nimmt.
  it('die drei menuefreien Bedingungen tragen kein Kommando mit Menue-Eintrag', () => {
    const verletzt = COMMANDS.filter(
      (c) => c.menu && AVAILABILITY_NAMES_OHNE_MENUE.includes(c.availability),
    );
    expect(verletzt.map((c) => `${c.id}: ${c.availability}`)).toEqual([]);
  });

  // Die beiden Regeln, aus denen die Palette ihre Antwort heute VOR allen
  // Kontext-Mengen zieht (Praefix table. und editorScoped), muessen sich im
  // Feld wiederfinden — sonst entschiede das Modell nach der Umstellung in
  // 4T-001636 anders als die Palette heute.
  it('Tabellen- und editorScoped-Kommandos tragen ihre bisherige Regel', () => {
    for (const cmd of COMMANDS) {
      if (cmd.id.startsWith('table.')) {
        expect(cmd.availability, `${cmd.id} muss die Tabellen-Bedingung tragen`).toBe('tabelle');
      } else if (cmd.editorScoped) {
        expect(cmd.availability, `${cmd.id} muss die Editor-Bedingung tragen`).toBe('editor');
      }
    }
  });
});

// Die Bedingung, die jedes der 55 Menue-Kommandos VOR dem Umbau trug —
// gemessen am 2026-09-09 mit scripts/erhebung-kommando-verfuegbarkeit.js am
// damaligen Stand von menu.js, nicht geschaetzt. Sie ist die Basislinie fuer
// AK4 von 4T-001637: Das sichtbare Menue-Verhalten ist unveraendert, wenn jedes
// dieser Kommandos heute dieselbe Bedingung traegt. Die sechs Abweichungen aus
// 4T-000918 lagen auf der Palette-Seite; die Menue-Seite hat sich bei keinem
// einzigen Kommando bewegt.
//
// **Was diese Basislinie NICHT misst, und wo es gemessen wird** (4T-001765,
// Epic 3E-000186): Sie haelt je Kommando den NAMEN seiner Bedingung, nicht
// deren Ausdruck. Aendert ein Vorgang die Regel HINTER einem Namen, schweigt
// sie — und genau das tut E6 von 3E-000186 mit 'sourceToggle', das seither
// zusaetzlich ein geoeffnetes Dokument ohne System-Seite verlangt. Die drei
// Editor-Eintraege des Menues stehen damit auf einer System-Seite mit
// gespeichertem Quelltext-Modus blass statt freigegeben da; das ist die
// beabsichtigte Gleichstellung mit der Statusleiste und keine Regression. Den
// Ausdruck selbst haelt der Pruefblock «sourceToggle verlangt Quelltext UND
// ein geoeffnetes Dokument ohne System-Seite» weiter oben fest.
const MENUE_BASISLINIE = new Map([
  ['file.newTab', 'immer'],
  // 4T-001738 (Epic 3E-000308): «Neues Fenster» stand am 2026-09-09 nicht im
  // gemessenen Menue, weil es erst hier entsteht; seine Basislinie ist deshalb
  // die Bedingung, mit der es eingehaengt wird. Sie ist 'immer' wie bei seinem
  // Nachbarn, und aus einem Grund, der in der Bauart liegt: Ein Menue existiert
  // nur in einem Fenster, und jedes Fenster gehoert einer Applikation.
  ['window.newWindow', 'immer'],
  ['app.newApplication', 'immer'],
  ['file.open', 'immer'],
  ['file.quickOpen', 'areaOrTab'],
  ['file.newSubpage', 'fileTab'],
  ['file.newFromTemplate', 'immer'],
  // Zug 3E-000281 (Rebase auf 1.131.1 am 2026-09-11): die sechs Datei-Menue-Eintraege
  // des Ex- und Imports der Einrichtung (3E-000160) und der eigenen Sprache
  // (3E-000129), im Zug ohne Bedingung angelegt und damit 'immer'.
  ['file.exportSetup', 'immer'],
  ['file.importSetup', 'immer'],
  ['file.exportLocaleTemplate', 'immer'],
  ['file.importLocale', 'immer'],
  ['file.removeLocale', 'immer'],
  ['file.updateLocale', 'immer'],
  ['journal.openToday', 'area'],
  ['journal.openForDate', 'area'],
  // 4T-002738 (Epic 3E-000396): «Offene Aufgaben in den aktuellen Journal-Eintrag
  // übertragen» entsteht erst hier; seine Basislinie ist die Bedingung, mit der
  // es eingehängt wird, dieselbe wie bei den beiden Journal-Nachbarn.
  ['journal.carryOver', 'area'],
  ['area.open', 'immer'],
  ['area.close', 'areaOhneBuchUndRegal'],
  ['area.createDemo', 'immer'],
  ['book.open', 'immer'],
  ['book.create', 'immer'],
  ['book.close', 'buch'],
  ['shelf.open', 'immer'],
  ['shelf.create', 'immer'],
  ['shelf.close', 'regal'],
  ['book.moveChapterFile', 'buch'],
  ['workspace.saveAs', 'workspaceOhne'],
  ['workspace.create', 'immer'],
  ['workspace.close', 'workspaceMit'],
  ['workspace.manage', 'immer'],
  ['file.save', 'fileTab'],
  ['file.saveAs', 'fileTab'],
  ['file.rename', 'fileTab'],
  ['file.detachSubpage', 'fileTab'],
  ['file.rejoinParts', 'fileTab'],
  ['file.print', 'contentTab'],
  ['file.exportPdf', 'contentTab'],
  // 4T-002167 (Epic 3E-000347): Der HTML-Export stand am 2026-09-09 nicht im
  // gemessenen Menue, weil er erst hier entsteht; seine Basislinie ist die
  // Bedingung, mit der er eingehaengt wird — die des PDF-Exports darueber.
  ['file.exportHtml', 'contentTab'],
  // 4T-002163 (Epic 3E-000149): die beiden Ausgaben des Foliensatzes, aus
  // demselben Grund wie der HTML-Export darüber — es gibt sie erst seit diesem
  // Vorgang; ihre Basislinie ist die Bedingung, mit der sie eingehängt werden.
  ['presentation.exportPdf', 'praesentationsDokument'],
  ['presentation.exportHtml', 'praesentationsDokument'],
  // 4T-002294 (Epic 3E-000349): die PowerPoint-Datei des Foliensatzes, aus
  // demselben Grund.
  ['presentation.exportPptx', 'praesentationsDokument'],
  // 4T-002295 (Epic 3E-000349): die Bilder des Foliensatzes, ebenso.
  ['presentation.exportImages', 'praesentationsDokument'],
  ['file.exportPortable', 'contentTab'],
  ['app.openSettings', 'immer'],
  ['history.open', 'fileTab'],
  ['graph.openArea', 'area'],
  ['stats.openArea', 'area'],
  // 4T-001759 (Epic 3E-000253): Die Uebersicht der Datenbank. Sie stand am
  // 2026-09-09 nicht im gemessenen Menue, weil sie erst hier entsteht; ihre
  // Basislinie ist deshalb die Bedingung, mit der sie in das Menue eingehaengt
  // wird — der gebundene Bereich, wie bei ihren beiden Nachbarn. Dass der
  // Bereich auch eine Datenbank fuehrt, entscheidet der Anzeige-Prozess.
  ['database.openOverview', 'area'],
  // 4T-001599 (Epic 3E-000191): My Extended Memory ist an keinen Bereich gebunden.
  ['memory.openPage', 'immer'],
  ['view.toggleEdit', 'fileTab'],
  ['view.modeRendered', 'viewMode'],
  ['view.modeSplit', 'viewMode'],
  ['view.modeSource', 'viewMode'],
  ['view.modeLive', 'viewMode'],
  ['view.modeMindmap', 'viewMode'],
  // 4T-001697 (Epic 3E-000287): Die beiden Canvas-Eintraege. Sie standen am
  // 2026-09-09 nicht im gemessenen Menue, weil sie auf dem Zug-Zweig der
  // Canvas entstanden; ihre Basislinie ist deshalb der enabled-Ausdruck, den
  // sie DORT vor der Umstellung trugen — '!systemTab && canvasTab' und
  // derselbe Ausdruck plus offener Canvas-Ansicht. Die Aussage der Basislinie
  // bleibt damit dieselbe: unveraendertes Menue-Verhalten.
  ['view.modeCanvas', 'canvasAnsicht'],
  // 4T-001847 (Epic 3E-000110): Der Tafel-Eintrag. Dieselbe Begruendung wie
  // eine Zeile darueber — er entsteht auf dem Zug-Zweig der Kanban-Tafel und
  // stand am 2026-09-09 in keinem gemessenen Menue; seine Basislinie ist die
  // Bedingung, mit der er eingehaengt wird.
  ['view.modeKanban', 'tafelAnsicht'],
  // 4T-002160 (Epic 3E-000149): Der Präsentations-Eintrag, aus demselben Grund
  // wie der Tafel-Eintrag darüber: Er entsteht auf dem Zug-Zweig der
  // Präsentation, und seine Basislinie ist die Bedingung, mit der er
  // eingehängt wird.
  ['view.modePresentation', 'praesentationsAnsicht'],
  // 4T-002162 (Epic 3E-000149): der Start der Vorführung im Untermenü
  // «Präsentation», aus demselben Grund wie der Modus-Eintrag darüber; seine
  // Basislinie ist die Bedingung, mit der er eingehängt wird.
  ['presentation.start', 'praesentationsAnsichtAktiv'],
  // 4T-002278 (Epic 3E-000348): die Vorführung im eigenen Fenster und das Ende
  // im selben Untermenü, aus demselben Grund; Bedingung wie beim Start.
  ['presentation.startWindow', 'praesentationsAnsichtAktiv'],
  ['presentation.presenterView', 'praesentationsAnsichtAktiv'],
  ['presentation.stop', 'praesentationsAnsichtAktiv'],
  // 4T-002280 (Epic 3E-000348): die Folien-Übersicht, nur in der Ansicht.
  ['presentation.overview', 'praesentationsAnsichtAktiv'],
  // 4T-002282 (Epic 3E-000348): der Dialog «Gestaltung dieser Präsentation…»
  // im selben Untermenü, aus demselben Grund; seine Basislinie ist die
  // Bedingung, mit der er eingehängt wird.
  ['presentation.gestaltung', 'praesentationAenderbar'],
  // 4T-002163 (Epic 3E-000149): der Weg zu einer neuen Präsentation im selben
  // Untermenü, aus demselben Grund; wie die neue Kanban-Tafel immer wählbar.
  ['presentation.new', 'immer'],
  // 4T-001849 (Epic 3E-000110): Die Karten-Anlage der Tafel. Dieselbe
  // Begruendung wie beim Modus darueber — sie entsteht auf dem Zug-Zweig der
  // Kanban-Tafel, und ihre Basislinie ist die Bedingung, mit der sie in das
  // Menue eingehaengt wird: offene Tafel in der Tafel-Ansicht.
  // 4T-002843 (Epic 3E-000499): Die vier schreibenden Tafel-Befehle dieser
  // Liste verlangen seither zusätzlich den Bearbeitungs-Zustand. Das ist eine
  // beabsichtigte Änderung des Menü-Verhaltens und kein Nachziehen der Liste.
  ['kanban.addCard', 'tafelAenderbar'],
  // 4T-001906 (Epic 3E-000318): das Archivieren der gewählten Karte, mit
  // derselben Begründung und derselben Bedingung wie die Karten-Anlage.
  ['kanban.archiveCard', 'tafelAenderbar'],
  ['kanban.addColumn', 'tafelAenderbar'],
  // 4T-001852 (Epic 3E-000110): die beiden Eintraege des Untermenues
  // «Kanban-Tafel». Dieselbe Begruendung wie bei ihren Nachbarn — sie
  // entstehen auf dem Zug-Zweig der Kanban-Tafel, und ihre Basislinie ist die
  // Bedingung, mit der sie eingehaengt werden: das neue Dokument ohne
  // Voraussetzung (wie file.newTab), das Umwandeln am leeren Dokument, das
  // noch keine Tafel ist.
  ['kanban.newBoard', 'immer'],
  ['kanban.convertToBoard', 'leeresDokumentOhneTafel'],
  // 4T-001904 (Epic 3E-000318): der Schalter «Tags am Kartenfuß» im selben
  // Untermenü. Dieselbe Begründung wie bei seinen Nachbarn; seine Basislinie
  // ist die offene Tafel in der Tafel-Ansicht, ohne Bearbeitungs-Zustand, weil
  // er nur die Anzeige ändert.
  ['kanban.toggleTagsFooter', 'tafelKarte'],
  // 4T-001903 (Epic 3E-000318): der Schalter «Termine relativ anzeigen»,
  // dieselbe Basislinie wie sein Nachbar.
  ['kanban.toggleRelativeDates', 'tafelKarte'],
  // 4T-001955 (Epic 3E-000319): der Dialog «Einstellungen dieser Tafel…»,
  // dieselbe Basislinie wie die übrigen schreibenden Tafel-Befehle.
  ['kanban.boardSettings', 'tafelAenderbar'],
  ['canvas.addCard', 'canvasKarte'],
  // 4T-001701 (Epic 3E-000288): Form-Anlage und die vier Stapel-Befehle.
  // Dieselbe Begruendung wie eine Zeile darueber — sie entstehen auf dem
  // Zug-Zweig der Canvas, und ihre Basislinie ist die Bedingung, mit der sie
  // in das Menue eingehaengt werden: offene Flaeche in der Canvas-Ansicht.
  ['canvas.addShape', 'canvasKarte'],
  // 4T-001702 (Epic 3E-000288): die Gruppen-Anlage, aus demselben Grund und
  // mit derselben Bedingung.
  ['canvas.addGroup', 'canvasKarte'],
  // 4T-001747 (Epic 3E-000289): die Verweis-Karte der Stufe 3, aus demselben
  // Grund und mit derselben Bedingung.
  ['canvas.addLinkCard', 'canvasKarte'],
  // 4T-001748 (Epic 3E-000289): die Bild-Karte derselben Stufe.
  ['canvas.addImageCard', 'canvasKarte'],
  // 4T-001770 (Epic 3E-000290): die Verbindung ohne Maus, aus demselben Grund
  // und mit derselben Bedingung; dass eine Karte GEWAEHLT sein muss, faengt der
  // Guard der Karten-Liste und nicht der Bedingungs-Katalog.
  ['canvas.addConnection', 'canvasKarte'],
  ['canvas.stackFront', 'canvasKarte'],
  ['canvas.stackForward', 'canvasKarte'],
  ['canvas.stackBackward', 'canvasKarte'],
  ['canvas.stackBack', 'canvasKarte'],
  ['view.toggleFocusMode', 'immer'],
  ['view.toggleSidebarLeft', 'immer'],
  ['view.toggleSidebarRight', 'immer'],
  ['file.bookmarkAdd', 'anyTab'],
  ['sidebar.saveVariant', 'immer'],
  ['help.open', 'immer'],
  ['help.tour', 'immer'],
  ['app.commandPalette', 'immer'],
  // 4T-002642 (Epic 3E-000397): «Zurück» und «Vor» entstehen erst hier; ihre
  // Basislinie ist die Bedingung, mit der sie über der Palette eingehängt
  // werden: ein Schritt im Verlauf des Fensters ist möglich.
  ['nav.back', 'navZurueck'],
  ['nav.forward', 'navVor'],
  ['file.toggleAutoSave', 'immer'],
  ['app.toggleRestoreSession', 'immer'],
  ['view.toggleScrollSync', 'anyTab'],
  ['view.toggleFoldGutter', 'sourceToggle'],
  ['view.toggleLineNumbers', 'sourceToggle'],
  ['view.toggleWordWrap', 'sourceToggle'],
  ['view.toggleTypewriterScroll', 'immer'],
  // 4T-001805 (Epic 3E-000292): Die Ausgabe der Flaeche im offenen Format JSON
  // Canvas. Sie stand am 2026-09-09 nicht im gemessenen Menue, weil sie erst
  // hier entsteht; ihre Basislinie ist deshalb die Bedingung, mit der sie in
  // das Untermenue «Exportieren» eingehaengt wird: die offene Canvas-Ansicht
  // (Freigabe des Product Owners vom 2026-09-19 zu F2, im Wortlaut «nur in der
  // Canvas-Ansicht waehlbar und sonst ausgegraut»).
  ['file.exportJsonCanvas', 'canvasFlaecheOffen'],
  // 4T-001806 (Epic 3E-000292): Das Einlesen einer solchen Datei. Es stand am
  // 2026-09-09 ebenso wenig im gemessenen Menue; seine Basislinie ist die
  // Bedingung, mit der es in das neue Untermenue «Importieren» eingehaengt
  // wird — `immer`, weil es weder Reiter noch offene Flaeche braucht. Der
  // Untermenue-Punkt darueber traegt bewusst keine eigene Regel.
  ['file.importJsonCanvas', 'immer'],
  // 4T-002634 (Epic 3E-000268): die Ausgabe einer Tabelle als CSV-Datei, im Bereich.
  ['database.exportCsv', 'area'],
  // 4T-002635 (Epic 3E-000268): das Einlesen einer CSV-Datei in eine Tabelle, im Bereich.
  ['database.importCsv', 'area'],
  // 4T-002769 (Epic 3E-000269): die Ausgabe der Datenbank als Paket, im Bereich.
  ['database.exportPaket', 'area'],
  // 4T-002771 (Epic 3E-000269): das Einlesen eines Pakets, im Bereich.
  ['database.importPaket', 'area'],
  // 4T-002024 (Epic 3E-000192): die beiden Einträge des Untermenüs «Diagramm».
  // Sie standen am 2026-09-09 nicht im gemessenen Menü, weil sie erst hier
  // entstehen; ihre Basislinie ist die Bedingung, mit der sie eingehängt
  // werden. Dass das Menü seither editMode liest, ändert keinen der Einträge
  // darüber — der Nachweis steht in test/unit/diagramm-menue-ort.test.js.
  ['chart.insert', 'datentabelleAenderbar'],
  ['chart.edit', 'diagrammAenderbar'],
]);

// --- Punkt 3: kein Nebenweg im Menue (4T-001637) ----------------------------

// Grenzen der Objekt-Klammer, in der eine Zeile steht: rueckwaerts zur
// oeffnenden, vorwaerts zur zugehoerigen schliessenden Klammer.
function objektBereich(zeilen, idx) {
  let tiefe = 0;
  let start = -1;
  for (let i = idx; i >= 0 && start < 0; i--) {
    for (const ch of [...zeilen[i]].reverse()) {
      if (ch === '}') tiefe++;
      else if (ch === '{') {
        if (tiefe === 0) {
          start = i;
          break;
        }
        tiefe--;
      }
    }
  }
  tiefe = 0;
  let ende = -1;
  for (let i = start; i < zeilen.length && ende < 0; i++) {
    for (const ch of zeilen[i]) {
      if (ch === '{') tiefe++;
      else if (ch === '}') {
        tiefe--;
        if (tiefe === 0) {
          ende = i;
          break;
        }
      }
    }
  }
  return [start, ende];
}

// Die Menue-Eintraege mit literaler Kommando-Kennung: je die Kennung aus dem
// Accelerator und die enabled-Zeilen derselben Eintrags-Klammer. Gelesen wird
// der Quelltext, weil menu.js Electron nachzieht und im Unit-Kontext nicht
// ladbar ist (Muster kommando-dispatcher.test.js).
function menueEintraege() {
  const zeilen = MENUE_QUELLE.split('\n');
  const eintraege = [];
  zeilen.forEach((z, i) => {
    const m = /^(\s*)accelerator: acc\('([^']+)'\),\s*$/.exec(z);
    if (!m) return;
    const einzug = m[1];
    const [start, ende] = objektBereich(zeilen, i);
    const enabledZeilen = [];
    for (let k = start; k <= ende; k++) {
      if (new RegExp('^' + einzug + 'enabled: ').test(zeilen[k])) enabledZeilen.push(zeilen[k]);
    }
    eintraege.push({ id: m[2], zeile: i + 1, enabledZeilen });
  });
  return eintraege;
}

// Loest den rohen enabled-Ausdruck eines Untermenue-Punkts in die Regel auf,
// die ihn gegen einen Kontext auswertet. Die Ausdrucks-Formen des Bestands sind
// endlich und in der Messung benannt; eine unbekannte Form wirft, statt still
// mit einem Ja zu antworten.
//
// 4T-002255: Bis hierher normierte die Funktion den Ausdruck bei JEDER
// Kontext-Belegung neu, mit zwei regulaeren Ausdruecken je Aufruf. Jetzt wird
// er einmal je Untermenue-Punkt aufgeloest, und die Regel laeuft gegen die
// Belegungen. Die Formen und ihre Ausdruecke sind unveraendert.
function elternRegel(ausdruck) {
  const normiert = ausdruck.replace(/\s+/g, '').replace(/!!\((state&&[^)]+)\)/g, '$1');
  const formen = {
    'state&&state.hasActiveTab&&!systemTab': (c) => !!c.hasTab && !c.systemTab,
    'state&&state.hasActiveTab': (c) => !!c.hasTab,
    '!systemTab': (c) => !c.systemTab,
    'state&&state.hasArea': (c) => !!c.hasArea,
    // 4T-002634 (S14): «Exportieren» ist mit Dokument frei oder, ohne Dokument,
    // für die Tabellen-Ausgabe mit ihrer Bedingung 'area'. 4T-002769: Die Ausgabe
    // der Datenbank als Paket kam hinzu, ebenfalls mit 'area'; menu.js fasst beide
    // Einträge in datenbankAusgabeFrei zusammen.
    'exportDokument||datenbankAusgabeFrei': (c) =>
      (!!c.hasTab && !c.systemTab) || isAvailable('area', c),
  };
  const f = formen[normiert];
  if (!f)
    throw new Error('unbekannte Untermenue-Regel: ' + ausdruck + ' (normiert: ' + normiert + ')');
  return f;
}

// 4T-002255: Die Freigabe einer Bedingung je Kontext-Belegung, einmal je
// Bedingung ueber die ganze Grundgesamtheit KONTEXTE berechnet und zwischen den
// Kindern aller Untermenue-Punkte geteilt. Der Eintrag an Stelle i ist genau
// der Wert von isAvailable(name, KONTEXTE[i]); isAvailable ist eine reine
// Funktion von Name und Kontext, der Speicher aendert also kein Ergebnis,
// sondern spart die Wiederholung derselben Auswertung fuer jedes Kind mit
// derselben Bedingung.
const FREIGABE_JE_BEDINGUNG = new Map();
function freigabeJeKontext(name) {
  const werte = FREIGABE_JE_BEDINGUNG.get(name) || KONTEXTE.map((ctx) => isAvailable(name, ctx));
  FREIGABE_JE_BEDINGUNG.set(name, werte);
  return werte;
}

describe('Durchlauf-Wächter Punkt 3: kein Nebenweg im Menü (4T-001637)', () => {
  const eintraege = menueEintraege();

  it('liest eine plausible Zahl von Menü-Einträgen aus der Quelle', () => {
    // Bricht die Form der Datei, fällt der Wächter hier auf und nicht still
    // durch eine leere Trefferliste.
    expect(eintraege.length).toBeGreaterThanOrEqual(50);
    expect(new Set(eintraege.map((e) => e.id)).size).toBe(eintraege.length);
  });

  it('jeder Eintrag ruft das Modell auf, mit der Kennung seines eigenen Accelerators', () => {
    const befunde = [];
    for (const e of eintraege) {
      if (e.enabledZeilen.length !== 1) {
        befunde.push(`${e.id} (Zeile ${e.zeile}): ${e.enabledZeilen.length} enabled-Zeilen`);
        continue;
      }
      const soll = `enabled: avail('${e.id}'),`;
      if (e.enabledZeilen[0].trim() !== soll)
        befunde.push(`${e.id} (Zeile ${e.zeile}): "${e.enabledZeilen[0].trim()}" statt "${soll}"`);
    }
    expect(befunde, 'Menü-Einträge mit eigener Freigabe-Regel').toEqual([]);
  });

  it('der dynamisch gebaute Panel-Zweig ruft das Modell ebenfalls auf', () => {
    // Die sechzehn Panel-Umschalter tragen kein literales acc('<id>') und sind
    // der Erhebung vom 2026-09-08 entgangen — sie hat 55 von 71 Menü-Einträgen
    // gemessen. Ihre Bedingung ist 'immer' wie ihr Zustand vorher; gesehen hat
    // sie bis zu diesem Wächter niemand.
    expect(MENUE_QUELLE.includes('enabled: avail(meta.commandId),')).toBe(true);
  });

  it('kein Menü-Kommando trägt eine der drei menüfreien Bedingungen', () => {
    const ids = new Set(eintraege.map((e) => e.id));
    const verletzt = COMMANDS.filter(
      (c) => ids.has(c.id) && AVAILABILITY_NAMES_OHNE_MENUE.includes(c.availability),
    );
    expect(verletzt.map((c) => `${c.id}: ${c.availability}`)).toEqual([]);
  });

  // Die Untermenü-Vererbung bleibt als Tatsache der Oberfläche: Electron sperrt
  // mit einem Untermenü-Punkt auch dessen Kinder. Ein solcher Punkt ist kein
  // Kommando und bekommt keinen Modell-Eintrag — aber seine eigene Regel darf
  // keinem Kind die Freigabe nehmen, die dessen Bedingung ihm gibt. Gemessen
  // statt geglaubt, über alle Kontext-Belegungen.
  //
  // 4T-002255: Der Fall stellt dieselbe Frage an dieselbe Grundgesamtheit, aber
  // billiger. Bis hierher wertete er je Untermenü-Punkt, je Kind und je
  // Kontext-Belegung die Bedingung des Kindes aus, normierte den Ausdruck des
  // Punkts neu und stellte eine eigene Erwartung auf; mit dem Feld
  // praesentationTab und dem Ansichts-Modus presentation riss er am 2026-10-14
  // ohne fremde Last die 5000 ms. Jetzt kommt die Freigabe des Kindes aus dem
  // geteilten Speicher je Bedingung, der Ausdruck des Punkts wird einmal
  // aufgelöst, und die Befunde werden gesammelt und einmal behauptet. Jeder
  // Befund nennt Punkt, Kind, Bedingung, die Zahl der sperrenden Belegungen und
  // die erste davon; die frühere Einzel-Erwartung brach beim ersten Befund ab
  // und nannte nur ihn.
  it('ein Untermenü-Punkt mit eigener Regel nimmt keinem Kind seine Freigabe', () => {
    const zeilen = MENUE_QUELLE.split('\n');
    const eigene = [];
    zeilen.forEach((z, i) => {
      const m = /^\s*enabled: (.+),\s*$/.exec(z);
      if (!m) return;
      if (m[1].startsWith('avail(')) return;
      // Statische Beschriftungen (Gruppen-Titel, Leer-Hinweis) sind keine
      // Kommando-Regeln und bleiben unberührt.
      if (m[1] === 'false') return;
      eigene.push({ zeile: i, ausdruck: m[1] });
    });

    const befunde = [];
    for (const e of eigene) {
      const [start, ende] = objektBereich(zeilen, e.zeile);
      const kinder = [
        ...zeilen
          .slice(start, ende + 1)
          .join('\n')
          .matchAll(/enabled: avail\('([^']+)'\)/g),
      ].map((m) => m[1]);
      expect(
        kinder.length,
        `eigene enabled-Regel in Zeile ${e.zeile + 1} ohne Kommando darunter: ${e.ausdruck}`,
      ).toBeGreaterThan(0);
      // Aufgelöst erst, wenn ein Kind in einer Belegung frei ist, wie vorher:
      // Eine unbekannte Form wirft an derselben Stelle wie bisher.
      let eltern = null;
      for (const kind of kinder) {
        const cmd = COMMANDS.find((c) => c.id === kind);
        const frei = freigabeJeKontext(cmd.availability);
        const sperrend = [];
        for (let i = 0; i < KONTEXTE.length; i++) {
          if (!frei[i]) continue;
          if (!eltern) eltern = elternRegel(e.ausdruck);
          if (eltern(KONTEXTE[i]) !== true) sperrend.push(KONTEXTE[i]);
        }
        if (sperrend.length > 0)
          befunde.push(
            `Untermenü-Regel "${e.ausdruck}" (Zeile ${e.zeile + 1}) sperrt ${kind}, obwohl dessen Bedingung "${cmd.availability}" freigibt: in ${sperrend.length} Belegungen, zuerst ${JSON.stringify(sperrend[0])}`,
          );
      }
    }
    expect(befunde, 'Untermenü-Regeln, die einem Kind die Freigabe nehmen').toEqual([]);
  });
});

describe('Durchlauf-Wächter Punkt 4: kein Nebenweg in der Palette (4T-001637)', () => {
  it('die acht Kontext-Mengen und die drei Sonderfälle sind verschwunden', () => {
    const reste = [
      'AREA_COMMANDS',
      'FILE_TAB_COMMANDS',
      'CONTENT_TAB_COMMANDS',
      'ANY_TAB_COMMANDS',
      'AREA_OR_TAB_COMMANDS',
      'VIEW_MODE_COMMANDS',
      'SOURCE_TOGGLE_COMMANDS',
      'EDITOR_CONTEXT_COMMANDS',
      'editorContextAvailable',
    ].filter((name) => PALETTE_QUELLE.includes(name));
    expect(reste, 'eigene Verfügbarkeits-Logik in der Palette').toEqual([]);
  });

  it('der Endpunkt "return true" ist fort, und der Modell-Aufruf steht da', () => {
    expect(PALETTE_QUELLE.includes('return true;')).toBe(false);
    expect(PALETTE_QUELLE.includes('isAvailable(cmd.availability, ctx)')).toBe(true);
    expect(PALETTE_QUELLE.includes('availabilityContext({')).toBe(true);
  });
});

// Befunde der Basislinien-Prüfung über eine gegebene Kommando-Liste. Die Liste
// ist Parameter und nicht fest die Registry, damit die Negativ-Probe unten
// dieselbe Prüfung gegen eine künstlich zurückgedrehte Vorlage laufen lassen
// kann — sonst bliebe der Nachweis, dass sie anschlägt, eine Behauptung.
function basislinienBefunde(kommandos) {
  const befunde = [];
  for (const [id, soll] of MENUE_BASISLINIE) {
    const cmd = kommandos.find((c) => c.id === id);
    if (!cmd) {
      befunde.push(`${id}: nicht mehr in der Registry`);
      continue;
    }
    if (cmd.availability !== soll) befunde.push(`${id}: "${cmd.availability}" statt "${soll}"`);
  }
  return befunde;
}

describe('Menü-Verhalten unverändert (AK4 von 4T-001637)', () => {
  it('jedes Menü-Kommando trägt die Bedingung, die es vor dem Umbau trug', () => {
    expect(
      basislinienBefunde(COMMANDS),
      'gegenüber der Messung vom 2026-09-09 veränderte Menü-Regeln',
    ).toEqual([]);
  });

  it('die Basislinie deckt jeden Menü-Eintrag mit literaler Kennung ab', () => {
    // Die Lehre aus dem Panel-Zweig: Eine Vollständigkeits-Aussage prüft nicht
    // nur ihr Suchmuster, sondern auch die MENGE, auf die sie es anwendet.
    const ids = menueEintraege().map((e) => e.id);
    const fehlend = ids.filter((id) => !MENUE_BASISLINIE.has(id));
    expect(fehlend, 'Menü-Einträge ohne Basislinie').toEqual([]);
    expect(MENUE_BASISLINIE.size).toBe(ids.length);
  });
});

// --- Negativ-Probe (4T-001638) ------------------------------------------------
//
// AK4 von 4T-000918 verlangt den Nachweis, dass die Absicherung vor dem Umbau
// gegriffen hätte. Er ist hier ohne Kunstgriff zu haben: Die sechs Fälle, an
// denen Menü und Palette auseinanderliefen, sind gemessen belegt, und ihr
// damaliger Palette-Wert steht im Erhebungs-Vorgang.
//
// **Die Probe ist ein dauerhafter Prüffall und kein einmal geführtes
// Protokoll.** Ein einmaliger Nachweis veraltet mit der nächsten Änderung; ein
// Prüffall, der die Prüfung gegen eine künstlich zurückgedrehte Vorlage laufen
// lässt, wiederholt ihn bei jedem Lauf. Zurückgedreht wird eine KOPIE der
// Registry, nie sie selbst.
//
// **Welche Prüfung hier antwortet, ist eine Feststellung wert.** Die vier
// Punkte des Durchlauf-Wächters sichern die STRUKTUR — eine Quelle, keine
// Nebenwege — und würden bei einem falschen, aber gültigen Bedingungs-Namen
// schweigen. Die WERTE sichern zwei Basislinien: die Menü-Basislinie oben und
// der Vollbestands-Vergleich in
// test/unit/renderer/kommando-verfuegbarkeit-palette.test.js. Auf die
// Menü-Basislinie zielt diese Probe, weil alle sechs Fälle Menü-Kommandos sind
// und sie den Fall beim Namen nennt.

// Die sechs Fälle mit dem Wert, den die PALETTE vor dem Umbau trug, und dem
// Wert des Menüs, der seither für beide gilt. Beide Spalten stammen aus dem
// Lauf von scripts/erhebung-kommando-verfuegbarkeit.js vom 2026-09-09, nicht
// aus einer Rekonstruktion.
const SECHS_FAELLE_ZURUECK = [
  { id: 'area.close', alt: 'area', gilt: 'areaOhneBuchUndRegal' },
  { id: 'book.close', alt: 'immer', gilt: 'buch' },
  { id: 'shelf.close', alt: 'immer', gilt: 'regal' },
  { id: 'book.moveChapterFile', alt: 'immer', gilt: 'buch' },
  { id: 'file.rejoinParts', alt: 'immer', gilt: 'fileTab' },
  { id: 'view.modeMindmap', alt: 'immer', gilt: 'viewMode' },
];

// Kopie der Registry mit genau einem zurückgedrehten Kommando.
function zurueckgedreht(id, wert) {
  return COMMANDS.map((c) => (c.id === id ? { ...c, availability: wert } : c));
}

describe('Negativ-Probe: die Absicherung schlägt bei jedem der sechs Fälle an (4T-001638)', () => {
  it('deckt genau die sechs gemessenen Fälle ab', () => {
    // Die Menge vor dem Muster: Sechs Fälle hat die Erhebung gefunden, sechs
    // stehen hier, und jeder trägt heute den Wert, den die Menü-Seite trug.
    expect(SECHS_FAELLE_ZURUECK).toHaveLength(6);
    for (const fall of SECHS_FAELLE_ZURUECK) {
      const cmd = COMMANDS.find((c) => c.id === fall.id);
      expect(cmd, `${fall.id} fehlt in der Registry`).toBeTruthy();
      expect(cmd.availability, `${fall.id} trägt nicht mehr den Wert der Menü-Seite`).toBe(
        fall.gilt,
      );
      expect(fall.alt, `${fall.id}: alter und heutiger Wert sind gleich`).not.toBe(fall.gilt);
    }
  });

  for (const fall of SECHS_FAELLE_ZURUECK) {
    it(`${fall.id}: zurück auf "${fall.alt}" wird erkannt und beim Namen genannt`, () => {
      const befunde = basislinienBefunde(zurueckgedreht(fall.id, fall.alt));
      // Genau ein Befund — die Probe reagiert auf die Ursache und nicht auf
      // einen Nebenumstand.
      expect(befunde).toHaveLength(1);
      // Und er benennt den Fall: Kennung, gefundener und erwarteter Wert.
      expect(befunde[0]).toContain(fall.id);
      expect(befunde[0]).toContain(fall.alt);
      expect(befunde[0]).toContain(fall.gilt);
    });
  }

  it('ohne Rückdrehung schweigt sie', () => {
    // Die Gegenprobe zur Probe: Eine Prüfung, die immer rot ist, beweist
    // nichts. Sie ist am unveränderten Bestand grün.
    expect(basislinienBefunde(COMMANDS)).toEqual([]);
  });
});
