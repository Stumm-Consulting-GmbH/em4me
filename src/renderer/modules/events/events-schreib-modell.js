'use strict';

// 4T-003353 (Stories 4S-000372, AK13, und 4S-000377, AK9): der Arbeitsstand,
// aus dem jeder Schreibweg des Ereignis-Blocks schreibt, und die Zuordnung
// zwischen der Tabellen-Zeile und ihrem Eintrag.
//
// Der Block hat zwei Fassungen desselben Rumpfs. Die Anzeige-Fassung ist ohne
// private Kommentare (ereignisRumpf, zeilentreu); aus ihr ist die Tabelle
// gebaut, und ihre Zeilen-Nummern (data-ev-row) zählen dort. Die rohe Fassung
// steht im Dokument, aus ihr wird geschrieben. Verbirgt ein Kommentar einen
// Eintrag ganz, hat die rohe Fassung einen Eintrag mehr: Wer die Nummer der
// Tabellen-Zeile auf den rohen Bestand anwendet, trifft den Nachbarn (Fehler
// des veröffentlichten Stands seit 1.162.0). Zugeordnet wird deshalb immer
// über die Dokument-Zeile des Eintrags, nie über den Platz in der Liste.
//
// Bewusst ohne Abhängigkeit zu den Nachbar-Modulen der Familie, damit es
// jedes von ihnen ohne Zyklus lesen kann.

import { ereignisRumpf } from '../../../shared/markdown/plugins/comments-block.js';
import {
  parsePerspectiveEvents,
  serializePerspectiveEvents,
} from '../../../shared/events/events-fence.js';

const norm = (s) =>
  String(s || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n$/, '');

// Felder eines Eintrags, die die Anzeige zeigt (alles außer der Zeile).
const INHALT = [
  'date',
  'end',
  'text',
  'category',
  'notes',
  'recurring',
  'id',
  'predecessors',
  'successors',
];
const kern = (wert) => (Array.isArray(wert) ? wert.join(',') : wert == null ? '' : String(wert));

const BEZUEGE = ['predecessors', 'successors'];
const rohWerte = (entry) => Object.fromEntries(INHALT.map((feld) => [feld, kern(entry[feld])]));
const rohBezuege = (entry) => Object.fromEntries(BEZUEGE.map((f) => [f, [...(entry[f] || [])]]));

// Anzeige-Fassung eines gespeicherten Filters, für sich allein geschrieben und
// gelesen, als vergleichbarer Text.
const filterSicht = (filter, roh) =>
  JSON.stringify(allein({ roh, savedFilters: [filter], entries: [] }).savedFilters[0] || null);

// Stand beim Lesen, je Eintrag und je Arbeitsstand: die rohen Werte und die
// Anzeige-Fassung dazu. Daran misst die letzte Sperre, was ein Schreiben in
// der Anzeige verändern darf. Bewusst neben den Objekten geführt: Eine Kopie
// eines Eintrags erbt den Stand nicht von selbst; kopieAlsNeu gibt ihr den
// Stand ihrer Vorlage mit.
const STAND = new WeakMap();

/**
 * Liest den rohen Rumpf als Arbeitsstand für ein Schreiben. Zeilen, die die
 * Anzeige nicht kennt, bleiben wörtlich an ihrem Platz (lead und tail des
 * Lesers); eine Steuer-Zeile innerhalb eines Kommentars wird dabei nicht
 * wirksam. Einträge ohne Anzeige-Fassung tragen `verborgen`.
 *
 * @param {string} body Roher Rumpf des Blocks aus dem Dokument.
 * @returns {object} Modell des Lesers, dazu `sicht` (Dokument-Zeilen der
 *   angezeigten Einträge in der Reihenfolge der Tabelle).
 */
export function schreibModell(body) {
  const roh = norm(body);
  const anzeige = ereignisRumpf(roh);
  const rohZeilen = roh.split('\n');
  const anzeigeZeilen = anzeige.split('\n');
  const wortgetreu = new Set();
  rohZeilen.forEach((zeile, i) => {
    const text = zeile.trim();
    if (text === '' || text.startsWith('|')) return;
    if ((anzeigeZeilen[i] || '').trim() === '') wortgetreu.add(i + 1);
  });
  const model = parsePerspectiveEvents(roh, { wortgetreu });
  const gezeigt = parsePerspectiveEvents(anzeige);
  model.sicht = gezeigt.entries.map((entry) => entry.line);
  const jeZeile = new Map(gezeigt.entries.map((entry) => [entry.line, entry]));
  for (const entry of model.entries) {
    const sicht = jeZeile.get(entry.line) || null;
    if (!sicht) entry.verborgen = true;
    STAND.set(entry, { roh: rohWerte(entry), bezuege: rohBezuege(entry), gezeigt: sicht });
  }
  // Filter, die nur die Anzeige liest: Steht ein privater Kommentar vor dem
  // Schlüsselwort, ist die Zeile im Dokument keine Steuer-Zeile und bleibt
  // wörtlich stehen; die Anzeige zeigt ihren Filter vor wie nach dem Schreiben.
  const eigene = model.savedFilters.map((filter) => filterSicht(filter, true));
  const fremd = gezeigt.savedFilters
    .map((filter) => JSON.stringify(filter))
    .filter((filter) => {
      const platz = eigene.indexOf(filter);
      if (platz >= 0) eigene.splice(platz, 1);
      return platz < 0;
    });
  // Sicherheits-Nachblick Runde 5: Beginnt eine Steuer-Zeile in einem
  // mehrzeiligen Kommentar, der mitten in ihr schließt, liest der Arbeitsstand
  // die ganze Zeile und die Anzeige nur ihren Rest. Was in `eigene` übrig ist,
  // sind Filter, die der Arbeitsstand kennt und die Anzeige nicht zeigte
  // (`verdeckt`); sie dürfen auch nach dem Schreiben nicht dastehen. Zeigt die
  // Anzeige aus einem solchen Rest einen Eintrag, den der Arbeitsstand nicht
  // als Eintrag führt (`ohneEintrag`), kann kein Schreiben ihn halten.
  const zeilen = new Set(model.entries.map((entry) => entry.line));
  STAND.set(model, {
    view: model.view,
    query: model.query,
    gezeigt: {
      view: gezeigt.view,
      query: gezeigt.query,
      filter: fremd,
      verdeckt: eigene,
      ohneEintrag: model.sicht.some((zeile) => !zeilen.has(zeile)),
      fehler: gezeigt.errors.length,
    },
  });
  return model;
}

/**
 * Anzeige-Fassung eines Eintrags, wie sie beim Lesen des Arbeitsstands galt:
 * ohne private Kommentare. Für jeden Text, der außerhalb eines Eingabefelds
 * erscheint (Rückfrage, Fenster).
 *
 * @param {object} entry Eintrag aus schreibModell.
 * @returns {object|null} Die Anzeige-Fassung oder null (verborgen oder neu).
 */
export function gezeigterEintrag(entry) {
  const stand = entry ? STAND.get(entry) : null;
  return stand ? stand.gezeigt : null;
}

/**
 * Platz des Eintrags einer Tabellen-Zeile im Arbeitsstand.
 *
 * @param {object} model Arbeitsstand aus schreibModell, noch unverändert.
 * @param {number} anzeigeIdx Nummer der Tabellen-Zeile (data-ev-row).
 * @returns {number} Platz in model.entries oder -1.
 */
export function rohIndex(model, anzeigeIdx) {
  const line = model.sicht[anzeigeIdx];
  if (!line) return -1;
  return model.entries.findIndex((entry) => entry.line === line);
}

/**
 * Nummer der Tabellen-Zeile zu einem Eintrag des Arbeitsstands.
 *
 * @param {object} model Arbeitsstand aus schreibModell, noch unverändert.
 * @param {number} idx Platz in model.entries.
 * @returns {number} Nummer der Tabellen-Zeile oder -1 (verborgen).
 */
export function anzeigeIndex(model, idx) {
  const entry = model.entries[idx];
  return entry ? model.sicht.indexOf(entry.line) : -1;
}

const FELDER = ['line', 'date', 'end', 'text', 'category', 'notes', 'recurring', 'id'];

/**
 * Sagt, ob an der Dokument-Zeile noch derselbe Eintrag steht wie beim Öffnen
 * der Bearbeitung. Speichern schreibt nur dann.
 *
 * @param {object} a Eintrag vom Öffnen.
 * @param {object} b Eintrag aus dem Dokument von jetzt.
 * @returns {boolean}
 */
export function gleicherEintrag(a, b) {
  if (!a || !b) return false;
  const liste = (v) => (v || []).join(',');
  return (
    FELDER.every((feld) => a[feld] === b[feld]) &&
    liste(a.predecessors) === liste(b.predecessors) &&
    liste(a.successors) === liste(b.successors)
  );
}

/**
 * Kopie eines Eintrags als neuer Eintrag am Ende: ohne Kennung, Bezüge,
 * Vorspann und Kennzeichen.
 *
 * Die Kopie darf zeigen, was ihre Vorlage zeigt, und nicht mehr. Sie bekommt
 * deshalb als Stand die Anzeige-Fassung der Vorlage ohne Kennung und Bezüge;
 * daran misst sie die letzte Sperre. Ohne das gälte sie als neu und würde nur
 * an sich selbst gemessen: Beginnt die Dokument-Zeile der Vorlage in einem
 * Kommentar, der mitten in ihr schließt, stünde der bisher verborgene Anfang
 * der Zeile in der Kopie offen da (Sicherheits-Review Runde 4). Eine Vorlage
 * ohne Anzeige-Fassung lässt sich nicht kopieren (`kopieOhneVorlage`).
 *
 * @param {object} entry Vorlage.
 * @returns {object}
 */
export function kopieAlsNeu(entry) {
  const { lead: _lead, verborgen: _verborgen, ...rest } = entry;
  const kopie = { ...rest, id: null, predecessors: [], successors: [], line: 0 };
  const vorlage = gezeigterEintrag(entry);
  STAND.set(kopie, {
    roh: rohWerte(kopie),
    bezuege: rohBezuege(kopie),
    gezeigt: vorlage ? { ...vorlage, id: null, predecessors: [], successors: [] } : null,
    kopieOhneVorlage: !vorlage,
  });
  return kopie;
}

/**
 * Hängt einen neuen Eintrag an das Ende des Arbeitsstands. Wörtlich gehaltene
 * Zeilen am Ende des Blocks bleiben vor ihm stehen; stünde er vor ihnen,
 * geriete er in einen Kommentar, der dort schließt.
 *
 * @param {object} model Arbeitsstand.
 * @param {object} entry Der neue Eintrag.
 */
export function haengeAn(model, entry) {
  if (model.tail) {
    entry.lead = model.tail;
    delete model.tail;
  }
  model.entries.push(entry);
}

/**
 * Nimmt einen Eintrag aus dem Arbeitsstand. Die wörtlich gehaltenen Zeilen
 * vor ihm bleiben an ihrem Platz: Sie gehen an den nächsten Eintrag oder an
 * das Ende des Blocks. Sonst verlöre ein Kommentar mit dem Eintrag seinen
 * schließenden Marker.
 *
 * @param {object} model Arbeitsstand.
 * @param {number} idx Platz des Eintrags.
 */
export function entferneEintrag(model, idx) {
  const [weg] = model.entries.splice(idx, 1);
  if (!weg || !weg.lead) return;
  const nach = model.entries[idx];
  if (nach) nach.lead = [...weg.lead, ...(nach.lead || [])];
  else model.tail = [...weg.lead, ...(model.tail || [])];
}

// Anzeige-Fassung eines Teil-Stands, für sich allein geschrieben und gelesen:
// was die Anzeige zeigt, wenn keine Nachbar-Zeile hineinwirkt.
function allein(teil) {
  return parsePerspectiveEvents(ereignisRumpf(serializePerspectiveEvents(teil)));
}

// Geänderte Bezüge eines bestehenden Eintrags: Die Anzeige darf danach nur
// Bezüge zeigen, die sie vorher zeigte oder die das Schreiben eben gesetzt
// hat. Der Vergleich mit der eigenen Zeile für sich allein sagt bei einem
// geänderten Feld nichts, weil er das Geschriebene mit sich selbst vergleicht:
// Trägt die Zelle einen Kommentar mit Komma und löst ein Schreiben das Stück
// mit dem öffnenden Marker, stünde der Rest des Kommentars als Bezug in der
// Anzeige (Sicherheits-Review Runde 4).
function bezuegeGedeckt(entry, feld, vorher, gezeigt, roh) {
  const alt = vorher.bezuege[feld];
  const gesetzt = (entry[feld] || []).filter((ref) => !alt.includes(ref));
  const [neu] = allein({
    roh,
    entries: [{ date: entry.date, text: 'x', [feld]: gesetzt }],
  }).entries;
  const erlaubt = new Set([...(vorher.gezeigt[feld] || []), ...((neu && neu[feld]) || [])]);
  return (gezeigt || []).every((ref) => erlaubt.has(ref));
}

/**
 * Letzte Sperre vor dem Schreiben: Der neue Rumpf muss in der Anzeige genau
 * das zeigen, was der Arbeitsstand erwarten lässt. Trifft das nicht zu, hat
 * das Schreiben die Lage eines privaten Kommentars verschoben, und es wird
 * nicht geschrieben.
 *
 * Erwartet wird je sichtbarem Eintrag und je Feld: bei unverändertem rohen
 * Wert die Anzeige-Fassung von vor dem Schreiben, bei geändertem Wert und bei
 * einem neuen Eintrag die Anzeige-Fassung der eigenen Zeile für sich allein.
 * Eine Kopie gilt als unverändert gegenüber der Anzeige-Fassung ihrer Vorlage
 * (kopieAlsNeu). Geänderte Bezüge zeigen zusätzlich nur, was vorher gezeigt
 * war oder eben gesetzt wurde (bezuegeGedeckt).
 * Ansicht und Abfrage ebenso: unverändert gilt die Anzeige von vor dem
 * Schreiben, auch darin, ob es eine Abfrage gibt. Gespeicherte Filter gelten
 * je Zeile für sich allein, dazu die Filter, die nur die Anzeige liest
 * (schreibModell); verglichen wird ohne Reihenfolge, weil der Schreiber
 * Steuer-Zeilen nach oben setzt. Ein Filter, den die Anzeige vorher nicht
 * zeigte, darf auch danach nicht dastehen, und zeigte die Anzeige einen
 * Eintrag, den der Arbeitsstand nicht führt, wird nichts geschrieben
 * (Sicherheits-Nachblick Runde 5: Steuer-Zeile, die in einem Kommentar
 * beginnt). Zweitblick Runde 7: Abfrage und Filter
 * wurden am rohen Arbeitsstand gemessen, und ein Kommentar vor dem
 * Schlüsselwort sperrte jedes Schreiben des Blocks.
 * Ein verborgener Eintrag wird nicht erwartet; steht er in der neuen Anzeige,
 * stimmen Zahl oder Inhalt nicht mehr. Zweitblick Runde 6 und
 * Sicherheits-Review Runde 3: Der Vergleich allein von Zahl und Zeitpunkt
 * ließ ein Schreiben durch, das bei gleichem Zeitpunkt einen verborgenen
 * Eintrag zeigte, und wies eines ab, dessen Zeitpunkt-Zelle einen Kommentar
 * trägt.
 *
 * @param {object} model Arbeitsstand nach der Änderung.
 * @param {string} newBody Der daraus erzeugte Rumpf.
 * @returns {boolean}
 */
export function anzeigeGewahrt(model, newBody) {
  const ist = parsePerspectiveEvents(ereignisRumpf(newBody));
  const stand = STAND.get(model);
  if (stand && stand.gezeigt.ohneEintrag) return false;
  const roh = model.roh === true;
  const sichtbar = model.entries.filter((entry) => !entry.verborgen);
  const einzeln = allein({
    roh,
    entries: sichtbar.map(({ lead: _lead, ...rest }) => rest),
  }).entries;
  if (ist.entries.length !== sichtbar.length || einzeln.length !== sichtbar.length) return false;
  if (ist.errors.length !== (stand ? stand.gezeigt.fehler : 0)) return false;
  const eintraege = sichtbar.every((entry, i) => {
    const vorher = STAND.get(entry);
    if (vorher && vorher.kopieOhneVorlage) return false;
    return INHALT.every((feld) => {
      const unveraendert = vorher && vorher.gezeigt && kern(entry[feld]) === vorher.roh[feld];
      const soll = unveraendert ? vorher.gezeigt[feld] : einzeln[i][feld];
      if (kern(ist.entries[i][feld]) !== kern(soll)) return false;
      if (unveraendert || !BEZUEGE.includes(feld) || !vorher || !vorher.gezeigt) return true;
      return bezuegeGedeckt(entry, feld, vorher, ist.entries[i][feld], roh);
    });
  });
  if (!eintraege) return false;
  const vorgabe = (feld) =>
    stand && model[feld] === stand[feld]
      ? stand.gezeigt[feld]
      : allein({ roh, [feld]: model[feld], entries: [] })[feld];
  if (kern(ist.view) !== kern(vorgabe('view'))) return false;
  const abfrageWieZuvor = stand && model.query === stand.query;
  const ohneAbfrage = abfrageWieZuvor ? stand.gezeigt.query == null : model.query == null;
  if ((ist.query === null) !== ohneAbfrage) return false;
  if (kern(ist.query) !== kern(vorgabe('query'))) return false;
  // Ein Filter, den die Anzeige vorher nicht zeigte, wird auch danach nicht
  // erwartet; gezählt wird je Vorkommen.
  const verdeckt = [...(stand ? stand.gezeigt.verdeckt : [])];
  const erwartet = (model.savedFilters || []).filter((filter) => {
    const platz = verdeckt.indexOf(filterSicht(filter, true));
    if (platz >= 0) verdeckt.splice(platz, 1);
    return platz < 0;
  });
  const soll = [
    ...(stand ? stand.gezeigt.filter : []),
    ...erwartet.map((filter) => filterSicht(filter, roh)),
  ].sort();
  const istFilter = ist.savedFilters.map((filter) => JSON.stringify(filter)).sort();
  return JSON.stringify(istFilter) === JSON.stringify(soll);
}

// Das bisherige Auswahlfenster zeigt einen Bezug nach der Anzeige-Fassung,
// geschaltet wird er im Dokument. Lesen beide ihn verschieden (ein privater
// Kommentar in der Zelle der Bezüge oder der Kennung), träfe der Schalter
// etwas anderes als gezeigt (4T-003353).
export function bezugGleichGelesen(entry, other, kind) {
  const key = kind === 'predecessor' ? 'predecessors' : 'successors';
  const a = gezeigterEintrag(entry);
  const b = gezeigterEintrag(other);
  if (!a || !b) return false;
  const roh = Boolean(other.id) && entry[key].includes(other.id);
  return roh === (Boolean(b.id) && a[key].includes(b.id));
}
