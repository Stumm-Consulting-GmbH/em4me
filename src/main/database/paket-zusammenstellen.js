// 4T-002769 (Epic 3E-000269, Entwurf A1, A3, A4): der Inhalt des Pakets einer
// Datenbank, zusammengestellt, nicht geschrieben.
//
// Zuständigkeit in einem Satz: aus Index-Sicht und Platte die Dateien sammeln,
// die in das Paket gingen, und sie in die Gestalt bringen, die mitreisen darf.
// Dieses Modul schreibt nichts, weder ein Paket noch eine Datei des Erstellers;
// es gibt eine geordnete Liste zurück, die Prüfung und Schreiben übernehmen.
//
// **Was dazugehört** (A1, S1): der Steckbrief (seit Etappe 3 genau einer; ein
// Bereich mit mehreren wird mit `mehrereSteckbriefe` abgewiesen, statt still
// den ersten zu nehmen), je Tabelle die Kopf-Datei, ihre Folge-Segmente und
// ihre Karteikarten (`tabellen-dateien.js`), die Masken-Dateien und die
// Abfrage-Dateien aus den Marken des Index, danach die vom Ersteller gewählten
// weiteren Dokumente und Bilder. Jede Datei muss die Positiv-Liste bestehen
// (`darfInsPaket`); Betriebs-Dateien kommen so gar nicht erst in Frage.
//
// **Welche weiteren Dokumente zur Wahl stehen:** die Markdown-Dateien und
// Bilder des Index, die keine Datei der Datenbank sind und keine Marke der
// Datenbank tragen. Eine Datei mit Marke reist nur in ihrer Rolle oder gar
// nicht: ein zweiter Steckbrief trüge sonst die Zuordnung der Anmeldenamen an
// der Auslassung vorbei, eine zurückgebliebene Karteikarte Daten ohne Haken.
// Ein gewählter Pfad, der nicht in dieser Liste steht, wird abgewiesen.
//
// **Die Gestalt im Paket** (A3, A4): Der Steckbrief reist ohne die Zuordnung
// der Anmeldenamen (`steckbriefOhneZuordnung`). Eine Tabelle ohne Haken reist
// mit ihrer Kopf-Datei ohne Datensatz-Block, Teil-Zeile und `lastId`
// (`kopfDateiOhneDaten`) und ohne Folge-Segmente und Karteikarten; eine
// Tabelle mit Haken reist mit allen Dateien unverändert. Weist ein Baustein ab,
// bricht das Zusammenstellen mit seinem Code ab, statt ein Paket mit der Angabe
// zu liefern, die er hätte entfernen sollen.
//
// **Gelesen wird ohne Sperre der gespeicherte Stand**, wie beim Ausgeben als
// CSV-Datei; der Aufrufer reicht die Sicht ohne Puffer herein.
//
// **Die Änderungsbelege** (4T-002770, B1 bis B4, S4) reisen nach der Variante
// der Beschreibungs-Datei: `none` ohne jede Beleg-Datei, `full` je Tabelle mit
// Daten ihre vorhandenen Beleg-Dateien Byte für Byte, `anonymized` dieselben
// Dateien mit Platzhaltern statt der Namen von Personen und Rechnern
// (`beleg-platzhalter.js`, eine Zuordnung je Zusammenstellen). Eine Tabelle
// ohne Daten reist ohne jede Beleg-Datei, auch ohne die Definitions-Belege;
// die Schritte der Definition stehen in der Kopf-Datei und reisen immer.
//
// Fehler kommen als `{ ok: false, code, error, pfad }` und nie als Wurf; die
// Abweisung eines Bausteins trägt dessen Code und in `quelle` seinen Namen.
'use strict';

const path = require('node:path');

const { pathCompareKey } = require('../../shared/platform.js');
const {
  paketArtVon,
  darfInsPaket,
  ART_BILD,
} = require('../../shared/database/paket-positivliste.js');
const { kopfDateiOhneDaten } = require('../../shared/database/paket-tabelle-ohne-daten.js');
const { steckbriefOhneZuordnung } = require('../../shared/database/paket-steckbrief.js');
const {
  erstelleZuordnung,
  vergibPlatzhalter,
  ersetzeNamen,
} = require('../../shared/database/beleg-platzhalter.js');
const { AENDERUNGSBELEGE } = require('../../shared/paket/paket-beschreibung.js');
const { markierteDateien } = require('./table-catalog.js');
const { dateienDerTabelle, relativerPfad } = require('./tabellen-dateien.js');
const { KEIN_UTF8, istBearbeitbar } = require('../documents/text-bytes.js');

/** Die Rollen einer Datei im Paket. */
const PAKET_ROLLEN = Object.freeze({
  steckbrief: 'steckbrief',
  kopf: 'kopf',
  segment: 'segment',
  karteikarte: 'karteikarte',
  maske: 'maske',
  abfrage: 'abfrage',
  dokument: 'dokument',
  bild: 'bild',
  beleg: 'beleg',
});

// 4T-002770 (B1): die drei Varianten der Änderungsbelege mit Namen, in der
// Reihenfolge der Beschreibungs-Datei (`none`, `full`, `anonymized`).
const [BELEGE_OHNE, BELEGE_VOLL, BELEGE_ERSETZT] = AENDERUNGSBELEGE;
const BELEG_VARIANTEN = Object.freeze({
  ohne: BELEGE_OHNE,
  voll: BELEGE_VOLL,
  ersetzt: BELEGE_ERSETZT,
});

// Der Fehler-Katalog ist geschlossen. Der Text ist Entwickler-Text.
const FEHLER = Object.freeze({
  eingabe: 'Die Wahl hat nicht die verlangte Form.',
  keineSicht: 'Die Sicht des Bereichs ist nicht bereit.',
  keinSteckbrief: 'Der Bereich trägt keinen Steckbrief einer Datenbank.',
  mehrereSteckbriefe: 'Der Bereich trägt mehr als einen Steckbrief einer Datenbank.',
  rolleDoppelt: 'Eine Datei ist zugleich Steckbrief und Datei einer Tabelle.',
  tabelleUnbekannt: 'Eine gewählte Tabelle gehört nicht zur Datenbank.',
  weitererPfadUnbekannt: 'Ein gewählter Pfad steht nicht in der Liste der weiteren Dokumente.',
  positivListe: 'Eine Datei besteht die Positiv-Liste des Pakets nicht.',
  ausserhalb: 'Eine Datei liegt nicht im Bereich.',
  lesenFehlgeschlagen: 'Eine Datei ließ sich nicht lesen.',
  [KEIN_UTF8]: 'Eine Text-Datei liegt nicht in UTF-8 vor.',
});

function fehler(code, angaben = {}) {
  return { ok: false, code, error: FEHLER[code], pfad: null, ...angaben };
}

// Die Abweisung eines Bausteins: sein Code, sein Text, sein Name.
function bausteinFehler(quelle, ergebnis, pfad) {
  return { ok: false, code: ergebnis.code, error: ergebnis.error, quelle, pfad };
}

function alsText(err) {
  return err && err.message ? err.message : String(err);
}

async function lies(fsp, pfad, kodierung) {
  try {
    return { ok: true, daten: await fsp.readFile(pfad, kodierung) };
  } catch (err) {
    return { ok: false, grund: alsText(err) };
  }
}

// 4T-003456: Der Fehler zur ersten Text-Datei, die nicht in UTF-8 vorliegt, oder
// null. Ihr Text trüge im Paket Ersatzzeichen statt der Umlaute. Nur ein Text
// mit Ersatzzeichen wird dafür noch einmal als Bytes gelesen.
async function ohneUtf8(fsp, wurzel, dateien) {
  for (const { pfad, text } of dateien) {
    if (typeof text !== 'string' || !text.includes('\uFFFD')) continue;
    const roh = await lies(fsp, path.join(wurzel, pfad));
    if (!roh.ok) return fehler('lesenFehlgeschlagen', { pfad });
    if (!istBearbeitbar(Buffer.from(roh.daten))) return fehler(KEIN_UTF8, { pfad });
  }
  return null;
}

// Ein Eintrag mit absolutem und relativem Pfad, oder null außerhalb.
function stelle(wurzel, pfad) {
  const relativ = relativerPfad(wurzel, pfad);
  return relativ === null ? null : { pfad, relativ };
}

// Alle Pfade, die der Index als Markdown-Datei oder als übrige Datei führt.
function pfadeDerSicht(sicht) {
  const pfade = new Set(sicht.files instanceof Map ? sicht.files.keys() : []);
  for (const menge of sicht.assetNameMap instanceof Map ? sicht.assetNameMap.values() : [])
    for (const pfad of menge) pfade.add(pfad);
  return [...pfade];
}

// Die weiteren Dokumente und Bilder: ohne Marke, keine Datei der Datenbank,
// im Bereich, und nach der Positiv-Liste zugelassen.
function weitereDateien(wurzel, sicht, belegt) {
  const marken = sicht.dbKindsPerFile instanceof Map ? sicht.dbKindsPerFile : new Map();
  const liste = [];
  for (const pfad of pfadeDerSicht(sicht)) {
    if (belegt.has(vergleichsSchluessel(pfad))) continue;
    const eigene = marken.get(pfad);
    if (Array.isArray(eigene) && eigene.length > 0) continue;
    const ort = stelle(wurzel, pfad);
    if (ort === null || !darfInsPaket(ort.relativ)) continue;
    const art = paketArtVon(ort.relativ) === ART_BILD ? PAKET_ROLLEN.bild : PAKET_ROLLEN.dokument;
    liste.push({ ...ort, rolle: art });
  }
  liste.sort((a, b) => (a.relativ < b.relativ ? -1 : a.relativ > b.relativ ? 1 : 0));
  return liste;
}

function vergleichsSchluessel(pfad) {
  return pathCompareKey(path.resolve(pfad));
}

/**
 * Sammelt die Dateien der Datenbank je Rolle und die weiteren Dokumente, die
 * zur Wahl stehen. Liest, schreibt nicht.
 *
 * @param {object} p Parameter.
 * @param {object} p.fsp Dateizugriff mit `readFile` und `stat`; **Pflicht**.
 * @param {string} p.wurzel Bereichs-Wurzel.
 * @param {object|null} p.sicht Die Sicht des Bereichs-Index ohne Puffer.
 * @returns {Promise<object>} `{ok: true, steckbrief: {pfad, relativ}, tabellen:
 *   Array<object>, masken: Array<{pfad, relativ}>, abfragen: Array<{pfad,
 *   relativ}>, weitere: Array<{pfad, relativ, rolle}>}`; je Tabelle das
 *   Ergebnis von `dateienDerTabelle`, nach Pfad der Kopf-Datei geordnet.
 */
async function sammleDatenbank({ fsp, wurzel, sicht }) {
  if (!fsp || typeof fsp.readFile !== 'function' || typeof fsp.stat !== 'function')
    throw new TypeError('sammleDatenbank: fsp ist Pflicht und muss readFile und stat tragen');
  if (typeof wurzel !== 'string' || wurzel === '')
    throw new TypeError('sammleDatenbank: wurzel ist Pflicht');
  if (!sicht || typeof sicht !== 'object') return fehler('keineSicht');

  const marken = markierteDateien(sicht);
  if (marken.steckbriefe.length === 0) return fehler('keinSteckbrief');
  // Etappe 3 (Entscheidung der steuernden Sitzung): Mehr als ein Steckbrief
  // wird abgewiesen, statt still den ersten zu nehmen; welcher gemeint ist,
  // entscheidet der Ersteller. Die Pfade aller Steckbriefe, relativ, wo sie im
  // Bereich liegen.
  if (marken.steckbriefe.length > 1)
    return fehler('mehrereSteckbriefe', {
      pfade: marken.steckbriefe.map((p) => relativerPfad(wurzel, p) || p),
    });
  const steckbrief = stelle(wurzel, marken.steckbriefe[0]);
  if (steckbrief === null) return fehler('ausserhalb', { pfad: marken.steckbriefe[0] });

  const belegt = new Set([vergleichsSchluessel(steckbrief.pfad)]);
  const tabellen = [];
  for (const kopf of marken.tabellen) {
    const dateien = await dateienDerTabelle({ fsp, wurzel, kopf });
    if (!dateien.ok) return bausteinFehler('dateienDerTabelle', dateien, dateien.pfad);
    for (const datei of [dateien.kopf, ...dateien.segmente, ...dateien.karteikarten]) {
      if (belegt.has(vergleichsSchluessel(datei.pfad)))
        return fehler('rolleDoppelt', { pfad: datei.pfad });
      belegt.add(vergleichsSchluessel(datei.pfad));
    }
    tabellen.push(dateien);
  }

  // Masken und Abfrage-Dateien; eine Datei, die schon eine Rolle hat, reist in
  // dieser, nicht zweimal.
  const gruppe = (pfade) => {
    const liste = [];
    for (const pfad of pfade) {
      if (belegt.has(vergleichsSchluessel(pfad))) continue;
      const ort = stelle(wurzel, pfad);
      if (ort === null) return { fehler: pfad };
      belegt.add(vergleichsSchluessel(pfad));
      liste.push(ort);
    }
    return { liste };
  };
  const masken = gruppe(marken.masken);
  if (masken.fehler) return fehler('ausserhalb', { pfad: masken.fehler });
  const abfragen = gruppe(marken.abfragen);
  if (abfragen.fehler) return fehler('ausserhalb', { pfad: abfragen.fehler });

  return {
    ok: true,
    steckbrief,
    tabellen,
    masken: masken.liste,
    abfragen: abfragen.liste,
    weitere: weitereDateien(wurzel, sicht, belegt),
  };
}

// Prüft die Wahl des Erstellers auf ihre Form.
function wahlLesbar({ tabellenMitDaten, weitere, aenderungsbelege }) {
  const textListe = (wert) => Array.isArray(wert) && wert.every((t) => typeof t === 'string');
  return (
    textListe(tabellenMitDaten) && textListe(weitere) && AENDERUNGSBELEGE.includes(aenderungsbelege)
  );
}

// 4T-002770 (B2): die vorhandenen Beleg-Dateien einer Tabelle mit Daten, in der
// Reihenfolge von `dateienDerTabelle`, als Bytes. Sie stehen nicht in der
// Signatur: Sie entstehen nur zusammen mit einer Änderung an den Daten.
async function belegDateien(fsp, tabelle) {
  const liste = [];
  for (const beleg of tabelle.belege) {
    if (!beleg.vorhanden) continue;
    const gelesen = await lies(fsp, beleg.pfad);
    if (!gelesen.ok)
      return {
        fehler: fehler('lesenFehlgeschlagen', { pfad: beleg.relativ, grund: gelesen.grund }),
      };
    liste.push({
      pfad: beleg.relativ,
      bytes: new Uint8Array(gelesen.daten),
      rolle: PAKET_ROLLEN.beleg,
    });
  }
  return { liste };
}

// 4T-002770 (B4): Platzhalter statt der Namen, mit einer Zuordnung für alle
// Beleg-Dateien dieses Zusammenstellens. Erst werden alle Namen vergeben, dann
// ersetzt, damit die Prüfung auf Namen außerhalb der Zellen jeder Datei alle
// Namen des Ausgebens kennt. Die Zuordnung verlässt diese Funktion nur mit
// ihren Zahlen und wird danach verworfen (F4 A).
function ersetzeBelegNamen(eintraege) {
  const zuordnung = erstelleZuordnung();
  const texte = eintraege.map((e) => Buffer.from(e.bytes).toString('utf8'));
  for (let i = 0; i < eintraege.length; i += 1) {
    const vergeben = vergibPlatzhalter(texte[i], zuordnung);
    if (!vergeben.ok)
      return { fehler: bausteinFehler('ersetzeNamen', vergeben, eintraege[i].pfad) };
  }
  for (let i = 0; i < eintraege.length; i += 1) {
    const ersetzt = ersetzeNamen(texte[i], zuordnung);
    if (!ersetzt.ok) return { fehler: bausteinFehler('ersetzeNamen', ersetzt, eintraege[i].pfad) };
    delete eintraege[i].bytes;
    eintraege[i].text = ersetzt.text;
  }
  return { zahlen: zuordnung.zahlen() };
}

// Ein Text-Eintrag; jede Datei besteht vorher die Positiv-Liste.
function textEintrag(relativ, text, rolle, belegeReisenMit) {
  if (!darfInsPaket(relativ, { belegeReisenMit })) return null;
  return { pfad: relativ, text, rolle };
}

/**
 * Stellt den Inhalt des Pakets zusammen (A1, A3, A4), ohne zu schreiben.
 *
 * @param {object} p Parameter.
 * @param {object} p.fsp Dateizugriff mit `readFile` und `stat`; **Pflicht**.
 * @param {string} p.wurzel Bereichs-Wurzel.
 * @param {object|null} p.sicht Die Sicht des Bereichs-Index ohne Puffer.
 * @param {string[]} [p.tabellenMitDaten] Kopf-Dateien der Tabellen, deren Daten
 *   mitreisen, relativ zur Bereichs-Wurzel; ohne Angabe keine.
 * @param {string[]} [p.weitere] Die gewählten weiteren Dokumente und Bilder,
 *   relativ zur Bereichs-Wurzel; ohne Angabe keine.
 * @param {string} [p.aenderungsbelege] Variante der Änderungsbelege aus
 *   `AENDERUNGSBELEGE` (4T-002770); ohne Angabe `none`.
 * @returns {Promise<{ok: true, dateien: Array<{pfad: string, text?: string,
 *   bytes?: Uint8Array, rolle: string}>, zaehlung: {tabellenMitDaten: number,
 *   tabellenOhneDaten: number, datensaetze: number, weitereDokumente: number,
 *   bilder: number, belegDateien: number}, platzhalter: {personen: number,
 *   rechner: number}|null}|{ok: false, code: string, error: string,
 *   pfad: string|null}>}
 *   `pfad` eines Eintrags ist relativ zur Bereichs-Wurzel mit Schrägstrich;
 *   Markdown trägt `text`, ein Bild `bytes`, eine Beleg-Datei beim Weg `full`
 *   `bytes` und beim Weg `anonymized` `text`. `platzhalter` nennt allein beim
 *   Weg `anonymized` die Zahl der ersetzten Personen und Rechner.
 */
async function stellePaketZusammen({
  fsp,
  wurzel,
  sicht,
  tabellenMitDaten = [],
  weitere = [],
  aenderungsbelege = BELEGE_OHNE,
}) {
  if (!wahlLesbar({ tabellenMitDaten, weitere, aenderungsbelege })) return fehler('eingabe');
  // Die Positiv-Liste lässt `.mddl` nur bei einer Variante mit Änderungsbelegen zu.
  const belegeReisenMit = aenderungsbelege !== BELEGE_OHNE;
  const db = await sammleDatenbank({ fsp, wurzel, sicht });
  if (!db.ok) return db;

  const tabelleJeSchluessel = new Map(
    db.tabellen.map((t) => [vergleichsSchluessel(t.kopf.pfad), t]),
  );
  const mitDaten = new Set();
  for (const angabe of tabellenMitDaten) {
    const schluessel = vergleichsSchluessel(path.resolve(wurzel, angabe));
    if (!tabelleJeSchluessel.has(schluessel)) return fehler('tabelleUnbekannt', { pfad: angabe });
    mitDaten.add(schluessel);
  }
  const weitereJeSchluessel = new Map(db.weitere.map((w) => [vergleichsSchluessel(w.pfad), w]));
  const gewaehlt = new Set();
  for (const angabe of weitere) {
    if (!darfInsPaket(angabe, { belegeReisenMit })) return fehler('positivListe', { pfad: angabe });
    const schluessel = vergleichsSchluessel(path.resolve(wurzel, angabe));
    if (!weitereJeSchluessel.has(schluessel))
      return fehler('weitererPfadUnbekannt', { pfad: angabe });
    gewaehlt.add(schluessel);
  }

  const dateien = [];
  const neu = (relativ, text, rolle) => {
    const e = textEintrag(relativ, text, rolle, belegeReisenMit);
    if (e !== null) dateien.push(e);
    return e !== null;
  };

  // Der Steckbrief, ohne die Zuordnung der Anmeldenamen.
  const gelesen = await lies(fsp, db.steckbrief.pfad, 'utf8');
  if (!gelesen.ok)
    return fehler('lesenFehlgeschlagen', { pfad: db.steckbrief.relativ, grund: gelesen.grund });
  const ohne = steckbriefOhneZuordnung(String(gelesen.daten));
  if (!ohne.ok) return bausteinFehler('steckbriefOhneZuordnung', ohne, db.steckbrief.relativ);
  if (!neu(db.steckbrief.relativ, ohne.text, PAKET_ROLLEN.steckbrief))
    return fehler('positivListe', { pfad: db.steckbrief.relativ });

  // Die Tabellen in der Ordnung ihrer Kopf-Dateien.
  const zaehlung = { tabellenMitDaten: 0, tabellenOhneDaten: 0, datensaetze: 0 };
  const belege = [];
  for (const tabelle of db.tabellen) {
    if (mitDaten.has(vergleichsSchluessel(tabelle.kopf.pfad))) {
      zaehlung.tabellenMitDaten += 1;
      zaehlung.datensaetze += tabelle.datensaetze;
      for (const datei of [tabelle.kopf, ...tabelle.segmente, ...tabelle.karteikarten])
        if (!neu(datei.relativ, datei.text, datei.rolle))
          return fehler('positivListe', { pfad: datei.relativ });
      if (!belegeReisenMit) continue;
      const eigene = await belegDateien(fsp, tabelle);
      if (eigene.fehler) return eigene.fehler;
      for (const eintrag of eigene.liste) {
        if (!darfInsPaket(eintrag.pfad, { belegeReisenMit }))
          return fehler('positivListe', { pfad: eintrag.pfad });
        dateien.push(eintrag);
        belege.push(eintrag);
      }
      continue;
    }
    zaehlung.tabellenOhneDaten += 1;
    const leer = kopfDateiOhneDaten(tabelle.kopf.text);
    if (!leer.ok) return bausteinFehler('kopfDateiOhneDaten', leer, tabelle.kopf.relativ);
    if (!neu(tabelle.kopf.relativ, leer.text, PAKET_ROLLEN.kopf))
      return fehler('positivListe', { pfad: tabelle.kopf.relativ });
  }

  // Beim Weg `anonymized` tragen die Beleg-Dateien Platzhalter statt der Namen.
  let platzhalter = null;
  if (aenderungsbelege === BELEGE_ERSETZT) {
    const ersetzt = ersetzeBelegNamen(belege);
    if (ersetzt.fehler) return ersetzt.fehler;
    platzhalter = ersetzt.zahlen;
  }

  // Masken und Abfrage-Dateien, unverändert.
  for (const [liste, rolle] of [
    [db.masken, PAKET_ROLLEN.maske],
    [db.abfragen, PAKET_ROLLEN.abfrage],
  ]) {
    for (const ort of liste) {
      const text = await lies(fsp, ort.pfad, 'utf8');
      if (!text.ok) return fehler('lesenFehlgeschlagen', { pfad: ort.relativ, grund: text.grund });
      if (!neu(ort.relativ, String(text.daten), rolle))
        return fehler('positivListe', { pfad: ort.relativ });
    }
  }

  // Die gewählten weiteren Dokumente und Bilder, in der Ordnung der Liste.
  let weitereDokumente = 0;
  let bilder = 0;
  for (const ort of db.weitere) {
    if (!gewaehlt.has(vergleichsSchluessel(ort.pfad))) continue;
    const bild = ort.rolle === PAKET_ROLLEN.bild;
    const inhalt = await lies(fsp, ort.pfad, bild ? undefined : 'utf8');
    if (!inhalt.ok)
      return fehler('lesenFehlgeschlagen', { pfad: ort.relativ, grund: inhalt.grund });
    if (bild) {
      if (!darfInsPaket(ort.relativ, { belegeReisenMit }))
        return fehler('positivListe', { pfad: ort.relativ });
      dateien.push({ pfad: ort.relativ, bytes: new Uint8Array(inhalt.daten), rolle: ort.rolle });
      bilder += 1;
    } else {
      if (!neu(ort.relativ, String(inhalt.daten), ort.rolle))
        return fehler('positivListe', { pfad: ort.relativ });
      weitereDokumente += 1;
    }
  }

  const fremd = await ohneUtf8(fsp, wurzel, dateien);
  if (fremd) return fremd;

  return {
    ok: true,
    dateien,
    zaehlung: { ...zaehlung, weitereDokumente, bilder, belegDateien: belege.length },
    platzhalter,
  };
}

module.exports = {
  PAKET_ROLLEN,
  BELEG_VARIANTEN,
  FEHLER,
  FEHLER_CODES: Object.freeze(Object.keys(FEHLER)),
  sammleDatenbank,
  stellePaketZusammen,
};
