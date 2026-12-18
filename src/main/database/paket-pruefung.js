// 4T-002769 (Epic 3E-000269, Entwurf A7, S3): die Prüfung des Paket-Inhalts
// vor dem Schreiben.
//
// Zuständigkeit in einem Satz: sagen, ob ein Empfänger den zusammengestellten
// Inhalt einlesen könnte, bevor eine Paket-Datei entsteht. Geprüft wird, was
// in das Paket ginge, nicht was auf der Platte liegt.
//
// **Zwei Teile, zwei Folgen.** Zuerst die Grenzen des Pakets aus dem
// Archiv-Baustein (`pruefeListe` in `paket-inhalt.js`: Zahl der Dateien,
// Größe je Datei und gesamt, Regeln der Pfade, Eindeutigkeit); ein Verstoß ist
// eine harte Abweisung, weil das Schreiben ihn ohnehin abwiese. Danach die
// bestehende Konsistenz-Prüfung (`pruefeKonsistenz`) über genau diesen Inhalt;
// ihre Befunde sind Auskunft, über die der Ersteller entscheidet (A7). Die
// Grenze der fertigen Paket-Datei selbst lässt sich erst beim Schreiben messen.
//
// **Wie die Konsistenz-Prüfung allein den Inhalt sieht, ohne Eingriff in sie.**
// Sie bekommt ihre beiden Zugänge von außen, und beide werden hier aus dem
// Inhalt gebaut: eine Sicht, deren Dateien und Marken allein die
// Markdown-Dateien des Inhalts sind (die Marken aus ihren Texten gelesen,
// nicht aus dem Index), und ein Dateizugriff, der die Texte aus dem Speicher
// liefert und für jede andere Datei «nicht vorhanden» meldet. Die Dateien
// liegen dabei an ihren Pfaden unter der Bereichs-Wurzel. Eine Tabelle ohne
// mitreisende Daten ist damit leer, und ein Verweis einer Tabelle mit Daten
// auf sie fällt als fehlendes Ziel auf.
//
// **Auch die Verzeichnisse kommen aus dem Inhalt** (4T-002771, E3): Der
// Bestand einer Tabelle sucht ihre Folge-Segmente (`scanOwnParts`) und ihre
// Karteikarten (`leseKarteikarten`) über den Verzeichnis-Zugang des
// hereingereichten Zugriffs (`liesVerzeichnis`), nie über die Platte. Beim
// Einlesen ist die Platte des Empfängers gar nicht gemeint, und beim Ausgeben
// zeigt sie Karteikarten, die ohne Daten nicht mitreisen.
//
// Die Profil-Felder der Karteikarten werden nicht gelesen (ihr Befund ist ein
// Hinweis, kein Schaden); den Vorlagen-Ordner reicht der Aufrufer herein.
//
// Liest nur, schreibt nie.
'use strict';

const path = require('node:path');

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { datenbankMarken } = require('../../shared/database/behaelter.js');
const {
  paketArtVon,
  paketEndungen,
  ART_MARKDOWN,
} = require('../../shared/database/paket-positivliste.js');
const { pruefeListe, normalisiereEndungen } = require('../../shared/paket/paket-inhalt.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { pruefeKonsistenz } = require('./konsistenz-pruefung.js');
const { relativerPfad } = require('./tabellen-dateien.js');

/** Höchstens so viele Befunde je Tabelle gehen in das Ergebnis. */
const MAX_BEFUNDE_JE_TABELLE = 10;

const UTF8 = new TextEncoder();

// Der Fehler-Katalog ist geschlossen. Der Text ist Entwickler-Text.
const FEHLER = Object.freeze({
  eingabe: 'Der Inhalt hat nicht die verlangte Form.',
  grenzen: 'Der Inhalt verletzt eine Grenze des Pakets.',
});

function nichtVorhanden(pfad) {
  const err = new Error(`ENOENT: im Paket nicht vorhanden, ${pfad}`);
  err.code = 'ENOENT';
  return err;
}

function schluessel(pfad) {
  return pathCompareKey(path.resolve(pfad));
}

// Ein Eintrag hat einen Pfad und genau eines von Text und Bytes.
function eintragLesbar(e) {
  if (!e || typeof e !== 'object' || typeof e.pfad !== 'string') return false;
  return typeof e.text === 'string' ? e.bytes === undefined : e.bytes instanceof Uint8Array;
}

function groesseVon(e) {
  return typeof e.text === 'string' ? UTF8.encode(e.text).length : e.bytes.length;
}

/**
 * Die Grenzen des Pakets für diesen Inhalt (E5, E7 des Archiv-Bausteins).
 * Zugelassen sind die Endungen der festen Liste der Positiv-Liste
 * (`paketEndungen`), dieselben, mit denen das Schreiben die Paket-Datei baut;
 * eine Datei mit einer anderen Endung ist eine Verletzung der Grenzen.
 *
 * @param {Array<object>} dateien Die Einträge aus `stellePaketZusammen`.
 * @param {{belegeReisenMit?: boolean}} [angaben] Ob die Änderungsbelege mitreisen.
 * @returns {null|{grund: string, einzelheit: string}}
 */
function pruefeGrenzen(dateien, angaben) {
  const abweisung = pruefeListe(
    dateien.map((e) => ({ pfad: e.pfad, groesse: groesseVon(e) })),
    normalisiereEndungen([...paketEndungen(angaben)]),
  );
  return abweisung ? { grund: abweisung.grund, einzelheit: abweisung.einzelheit } : null;
}

/**
 * Sicht und Dateizugriff, die allein den Inhalt kennen.
 *
 * @param {string} wurzel Bereichs-Wurzel.
 * @param {Array<object>} dateien Die Einträge aus `stellePaketZusammen`.
 * @returns {{sicht: {files: Map, dbKindsPerFile: Map}, fsp: {readFile: Function,
 *   stat: Function, liesVerzeichnis: Function}}}
 */
function zugangZumInhalt(wurzel, dateien) {
  const texte = new Map();
  const files = new Map();
  const dbKindsPerFile = new Map();
  const verzeichnisse = verzeichnisseDes(wurzel, dateien);
  for (const e of dateien) {
    if (typeof e.text !== 'string' || paketArtVon(e.pfad) !== ART_MARKDOWN) continue;
    const absolut = path.join(path.resolve(wurzel), ...e.pfad.split('/'));
    texte.set(schluessel(absolut), e.text);
    files.set(absolut, []);
    const text = e.text.charCodeAt(0) === 0xfeff ? e.text.slice(1) : e.text;
    const marken = datenbankMarken(extractFrontmatter(text).data);
    if (marken.length > 0) dbKindsPerFile.set(absolut, marken);
  }
  const text = (pfad) => {
    const gefunden = texte.get(schluessel(pfad));
    if (gefunden === undefined) throw nichtVorhanden(pfad);
    return gefunden;
  };
  const fsp = {
    async readFile(pfad, kodierung) {
      const gefunden = text(pfad);
      return kodierung ? gefunden : Buffer.from(gefunden, 'utf8');
    },
    async stat(pfad) {
      const gefunden = text(pfad);
      return { mtimeMs: 0, size: UTF8.encode(gefunden).length, isFile: () => true };
    },
    // In der Form von `fs.readdir(ordner, { withFileTypes: true })`; ein
    // Ordner, den der Inhalt nicht kennt, fehlt wie auf der Platte.
    async liesVerzeichnis(ordner) {
      const eintraege = verzeichnisse.get(schluessel(ordner));
      if (eintraege === undefined) throw nichtVorhanden(ordner);
      return [...eintraege.values()].map(({ name, ordner: istOrdner }) => ({
        name,
        isFile: () => !istOrdner,
        isDirectory: () => istOrdner,
      }));
    },
  };
  return { sicht: { files, dbKindsPerFile }, fsp };
}

// Die Verzeichnisse des Inhalts: je Ordner unter der Bereichs-Wurzel seine
// Dateien und Unterordner, nach Namen. Die Wurzel selbst ist immer da.
function verzeichnisseDes(wurzel, dateien) {
  const basis = path.resolve(wurzel);
  const verzeichnisse = new Map([[schluessel(basis), new Map()]]);
  for (const e of dateien) {
    const teile = e.pfad.split('/');
    let ordner = basis;
    teile.forEach((name, i) => {
      if (!verzeichnisse.has(schluessel(ordner))) verzeichnisse.set(schluessel(ordner), new Map());
      const istOrdner = i < teile.length - 1;
      verzeichnisse.get(schluessel(ordner)).set(name, { name, ordner: istOrdner });
      ordner = path.join(ordner, name);
    });
  }
  return verzeichnisse;
}

// Der Befund mit Pfaden relativ zur Bereichs-Wurzel.
function relativ(wurzel, b) {
  const umrechnen = (p) => (typeof p === 'string' ? relativerPfad(wurzel, p) || p : p);
  return { ...b, pfad: umrechnen(b.pfad), datei: umrechnen(b.datei) };
}

// Ordnet die Befunde ihren Tabellen zu: über die Kopf-Datei, sonst über einen
// eindeutigen Tabellen-Namen; was keiner Tabelle gehört, steht unter «übrige».
function ordneZu(wurzel, ergebnis, mitDaten) {
  const zeilen = ergebnis.tabellen.map((t) => ({
    name: t.name,
    pfad: relativerPfad(wurzel, t.pfad),
    mitDaten: mitDaten.has(schluessel(t.pfad)),
    datensaetze: t.datensaetze,
    regelwidrig: 0,
    befundeGesamt: 0,
    befunde: [],
    datensaetzeMitBefund: new Set(),
  }));
  const jeKopf = new Map(ergebnis.tabellen.map((t, i) => [schluessel(t.pfad), zeilen[i]]));
  const uebrige = { befundeGesamt: 0, befunde: [] };
  for (const b of ergebnis.befunde) {
    let zeile = typeof b.pfad === 'string' ? jeKopf.get(schluessel(b.pfad)) : undefined;
    if (zeile === undefined && typeof b.tabelle === 'string') {
      const gleich = zeilen.filter((z) => z.name === b.tabelle);
      if (gleich.length === 1) zeile = gleich[0];
    }
    const ziel = zeile || uebrige;
    ziel.befundeGesamt += 1;
    if (ziel.befunde.length < MAX_BEFUNDE_JE_TABELLE) ziel.befunde.push(relativ(wurzel, b));
    if (zeile && typeof b.id === 'string') zeile.datensaetzeMitBefund.add(`${b.datei}\n${b.id}`);
  }
  for (const zeile of zeilen) {
    zeile.regelwidrig = zeile.datensaetzeMitBefund.size;
    delete zeile.datensaetzeMitBefund;
  }
  return { tabellen: zeilen, uebrige };
}

/**
 * Prüft den zusammengestellten Inhalt vor dem Schreiben (A7).
 *
 * @param {object} p Parameter.
 * @param {string} p.wurzel Bereichs-Wurzel.
 * @param {Array<object>} p.dateien Die Einträge aus `stellePaketZusammen`.
 * @param {string[]} [p.tabellenMitDaten] Wie beim Zusammenstellen; nur für die
 *   Angabe `mitDaten` je Tabelle.
 * @param {string|null} [p.vorlagenOrdner] Wirksamer Vorlagen-Ordner des Fensters.
 * @param {boolean} [p.belegeReisenMit] Ob die Änderungsbelege mitreisen; wählt
 *   die feste Liste der Endungen für die Grenzen. Heute immer false.
 * @returns {Promise<{ok: true, regelwidrig: number, befundeGesamt: number,
 *   tabellen: Array<object>, uebrige: object, dauerMs: number}
 *   |{ok: false, code: string, error: string, grund?: string, einzelheit?: string}>}
 *   Je Tabelle `{name, pfad, mitDaten, datensaetze, regelwidrig, befundeGesamt,
 *   befunde}` mit höchstens `MAX_BEFUNDE_JE_TABELLE` Befunden.
 */
async function pruefePaketInhalt({
  wurzel,
  dateien,
  tabellenMitDaten = [],
  vorlagenOrdner = null,
  belegeReisenMit = false,
}) {
  if (typeof wurzel !== 'string' || wurzel === '' || !Array.isArray(dateien))
    return { ok: false, code: 'eingabe', error: FEHLER.eingabe };
  if (!dateien.every(eintragLesbar) || !Array.isArray(tabellenMitDaten))
    return { ok: false, code: 'eingabe', error: FEHLER.eingabe };
  if (typeof belegeReisenMit !== 'boolean')
    return { ok: false, code: 'eingabe', error: FEHLER.eingabe };

  const grenze = pruefeGrenzen(dateien, { belegeReisenMit });
  if (grenze) return { ok: false, code: 'grenzen', error: FEHLER.grenzen, ...grenze };

  const { sicht, fsp } = zugangZumInhalt(wurzel, dateien);
  const ergebnis = await pruefeKonsistenz({ fsp, wurzel, sicht, vorlagenOrdner });
  const mitDaten = new Set(tabellenMitDaten.map((t) => schluessel(path.resolve(wurzel, t))));
  const zugeordnet = ordneZu(wurzel, ergebnis, mitDaten);
  return {
    ok: true,
    regelwidrig: zugeordnet.tabellen.reduce((summe, t) => summe + t.regelwidrig, 0),
    befundeGesamt: ergebnis.befunde.length,
    ...zugeordnet,
    dauerMs: ergebnis.dauerMs,
  };
}

module.exports = {
  MAX_BEFUNDE_JE_TABELLE,
  FEHLER,
  FEHLER_CODES: Object.freeze(Object.keys(FEHLER)),
  pruefeGrenzen,
  zugangZumInhalt,
  pruefePaketInhalt,
};
