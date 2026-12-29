// 4T-002773 (Epic 3E-000269, Entwurf E3, E7, E9, E10, E11): Die Aktualisierung
// eines eingelesenen Pakets als **ein** Auftrag des Absichts-Protokolls über
// alle Tabellen der Merk-Datei.
//
// Zuständigkeit in einem Satz: die Lage aus Merk-Datei, neu gelieferter Fassung
// und Bestand des Empfängers bestimmen (`paket-aktualisieren-plan.js`), als
// Vorschau mit Signatur ausgeben und beim Anwenden unter den Sperren neu planen
// und ganz oder gar nicht schreiben.
//
// **Sperren** (E9): Definition und Beleg-Datei jeder Tabelle der Merk-Datei,
// auch der ohne Änderung, damit zwei Aktualisierungen desselben Bereichs sich
// hintereinander reihen. Gewartet wird allein an einer belegten Beleg-Sperre, in
// den Abständen des Schema-Auftrags (`klammerMitWarten` seiner Naht).
//
// **Je Tabelle dieselben Prüfungen wie der Mehr-Schritt-Weg**, herausgereicht vom
// Schema-Auftrag und nicht verdoppelt: Erlaubnis «Definition ändern», keine
// offene Sperre eines Datensatzes, kein hängender Auftrag, keine ungespeicherte
// Änderung an einer Datei des Plans. Die Vorgangs-Kennung zieht ebenfalls die
// Naht des Schema-Auftrags. 3E-000269 (Review): Die Erlaubnis gilt nicht nur an
// den geänderten Tabellen, sondern an jeder Tabelle des Bereichs, weil die
// Aktualisierung den Steckbrief der Datenbank ändert und jede Änderung des
// Steckbriefs sie an allen Tabellen verlangt (`definitions-schutz.js`); geprüft
// wird, bevor etwas geplant ist.
//
// **Planung je Tabelle** über den Migrations-Weg (`planeFolge`): Quelle ist die
// Schritt-Liste des Empfängers samt den neuen Schritten der Lage, fortlaufend
// nummeriert. Die Herkunft ist keine Schritt-Art: Setzen an einem verbundenen
// Feld und Entfernen (E5.6, E7) sind je eine eigene Änderung der Definition mit
// eigenem Definitions-Beleg unter demselben Vorgang.
//
// **Angaben ohne Schritt und Rollen** (4T-002774, E4, E5, E7): Nach der
// Herkunft plant `paket-aktualisieren-angaben-plan.js` die Angaben je Tabelle
// der Lage mit Bestand, je Änderung mit eigenem Definitions-Beleg; eine Tabelle,
// die allein ihre Angaben ändert, ist damit ebenfalls geändert. Die Rollen
// werden nur verglichen, wenn die Lieferung einen Steckbrief trägt und beim
// Empfänger genau einer liegt; er geht ohne Beleg in den Plan, gedeckt von der
// Erlaubnis «Definition ändern» an jeder Tabelle des Bereichs, die jede
// Aktualisierung verlangt (siehe oben). Die Signatur deckt dazu, was
// der Vergleich liest: den Behälter jeder Kopf-Datei und die Rollen des
// Steckbriefs, beide gelesen und nicht als Text, damit eine bloße
// Umformatierung nicht abweist.
//
// **Merk-Datei** (E3): Sie geht mit ihrem gelesenen Stand in den Plan; die
// Klammer weist ab, wenn sie sich seit dem Lesen geändert hat. Ihr neuer Stand
// entsteht zuletzt, nachdem alle Anteile geplant sind, und steht am Ende des
// Plans. Die Naht `anteile` ist der Ort für die Anteile von 4T-002774.
//
// **Masken und Abfrage-Dateien** (4T-002774, E6): `paket-aktualisieren-dateien.js`
// bestimmt je Datei den Ausgang, plant Ersetzen und Kopien als Dateien des
// Auftrags und schreibt die Standard-Maske einer Tabelle fest, wenn eine Kopie
// sie sonst still ablöste. Das Ergebnis heißt `paketDateien`, weil `dateien`
// die Klammer mit den geschriebenen Dateien belegt.
//
// **Ablage-Form und Tabellen** (E10): Die Ablage-Form einer Tabelle wechselt nie;
// eine Abweichung nennt der Bericht der Lage. Entfernte und beim Empfänger
// fehlende Tabellen stehen allein mit ihrem Namen im Ergebnis und werden nicht
// geschrieben.
//
// **Neue Tabellen** (4T-002929, E3): Eine Tabelle, die erst die neue Fassung
// bringt, entsteht in derselben Klammer: unter Sperren an Definition und
// Beleg-Datei, mit der Erlaubnis «Definieren» an ihrem Namen wie beim Speichern
// im Editor, mit dem Zähler über den mitgebrachten Vorgangs-Kennungen, als neue
// Dateien samt Anker-Belegen, Ordnern und Eintrag in der Merk-Datei. Die
// Planung steht in `paket-aktualisieren-neue-tabellen.js`.
//
// **Nicht hier:** Kanal, Verdrahtung und Texte. Das Ergebnis ist sprachneutral.
'use strict';

const path = require('node:path');

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { DB_TABLE_KEY } = require('../../shared/database/behaelter.js');
const {
  DB_ORIGIN_PACKAGE,
  istKarteiForm,
  parseTableDefinition,
} = require('../../shared/database/table-definition.js');
const { schemaStandVon } = require('../../shared/database/schema-schritte.js');
const { ART_DEFINITION, ART_CHANGE_LOG } = require('./lock-store.js');
const { loeseTabelle, leseTabellenBestand } = require('./record-auftrag-bestand.js');
const { teilFehltLage } = require('./record-auftrag-teile.js');
const { bestandNachPlan } = require('./schema-regel-wirkung.js');
const { ZIEL_CODES, pruefeZiel } = require('./schema-typ-wechsel.js');
const { PLAN_CODES } = require('./schema-auftrag-plan.js');
const { uebersetze, planeArt } = require('./schema-migration-plan.js');
const { planeFolge } = require('./schema-migration.js');
const { definitionsEintraege } = require('./definitions-beleg.js');
const { stabil } = require('./definitions-schutz.js');
const { markierteDateien } = require('./table-catalog.js');
const { LAGEN } = require('./record-auftrag-pruefung.js');
const { SCHEMA_CODES, belegText } = require('./schema-auftrag.js');
const { EINLESE_CODES, sha256 } = require('./paket-einlesen-plan.js');
const {
  MERK_DATEI_NAME,
  ZEILEN_ZUSTAENDE,
  rollenFuerMerk,
} = require('./paket-einlesen-herkunft.js');
const { leseMerkStand, neueMerkDatei, pfadDerTabelle } = require('./paket-merkdatei.js');
const { planeAktualisierung } = require('./paket-aktualisieren-plan.js');
const { AKTUALISIEREN_CODES, gleich } = require('./paket-aktualisieren-felder.js');
const { wahlKarte, planeAngaben, planeRollen } = require('./paket-aktualisieren-angaben-plan.js');
const dateienAnteil = require('./paket-aktualisieren-dateien.js');
const { herkunftImText } = require('./paket-aktualisieren-herkunft-text.js');
const neueTabellenAnteil = require('./paket-aktualisieren-neue-tabellen.js');
const { ohneDatenSchritt } = require('./paket-aktualisieren-daten.js');

const ABLAGE_FORMEN = Object.freeze(['table', 'cards']);

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

function alsText(fehler) {
  return fehler && fehler.message ? fehler.message : String(fehler);
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

// Die Prüf-Naht der Lage (E5.8, E6) für eine Tabelle: Übersetzung und Planung
// der Art wie im Migrations-Weg, auf dem fortgeschriebenen Bestand. `probe`
// fragt nur und schreibt den Bestand nicht fort.
function pruefNaht(bestand, sicht) {
  let aktuell = bestand;
  return (schritt, optionen) => {
    const uebersetzt = uebersetze(schritt, aktuell.fields);
    if (!uebersetzt.ok) return { ok: false, grund: uebersetzt.grund };
    const plan = planeArt(aktuell, uebersetzt.schritt, schritt.fillDefault === true);
    if (!plan.ok) return { ok: false, grund: plan };
    const ohneZiel = plan.typWechsel ? pruefeZiel(sicht, plan.typWechsel.ziel) : null;
    if (ohneZiel !== null) return { ok: false, grund: ohneZiel };
    if (!(optionen && optionen.probe === true)) aktuell = bestandNachPlan(aktuell, plan);
    return { ok: true, entfallen: plan.typWechsel ? plan.typWechsel.entfallen : [] };
  };
}

// Der gelesene Behälter `db-table` eines Textes, sonst null.
function behaelterIn(text) {
  const daten = extractFrontmatter(text).data;
  return istObjekt(daten) && daten[DB_TABLE_KEY] !== undefined ? daten[DB_TABLE_KEY] : null;
}

// Ändert die Lage einer Tabelle die Definition?
function geaendert(t) {
  return t.schritte.length > 0 || t.herkunftEntfernen.length > 0;
}

// Das Ergebnis der Lage ohne die Zuordnung, die allein die Merk-Datei braucht.
function ergebnisDer(lage) {
  const tabellen = {};
  for (const [name, t] of Object.entries(lage.tabellen))
    tabellen[name] = {
      schritte: t.schritte,
      herkunftEntfernen: t.herkunftEntfernen,
      meldungen: t.meldungen,
      bericht: t.bericht,
    };
  return {
    tabellen,
    meldungen: lage.meldungen,
    neueTabellen: lage.neueTabellen,
    entfernteTabellen: lage.entfernteTabellen,
    fehlendeTabellen: lage.fehlendeTabellen,
  };
}

/**
 * Erzeugt die Aktualisierung eines Pakets über dem Schema-Auftrag.
 *
 * @param {object} deps
 * @param {{naht: object}} deps.schemaAuftrag **Pflicht.** Der Schema-Auftrag mit
 *   seiner Naht für mehrere Tabellen.
 * @param {(kontext: object) => Promise<object>} [deps.anteile] Naht für weitere
 *   Anteile (4T-002774). Läuft unter den Sperren, nach der Planung der Schritte
 *   und vor dem Ziehen des Vorgangs, mit `{bereichsWurzel, merk, lieferung, lage}`
 *   (`merk` die gesehene Merk-Datei). Liefert `{ok: true, dateien?, belege?,
 *   merkTabellen?}` oder eine Abweisung: `dateien` in der Gestalt der Klammer,
 *   `belege` mit `{tabelle, tabellenPfad, bezugsPfad?, text}`, wobei `text` eine
 *   Funktion von `{vorgang, zeitpunkt, wer}` ist, `merkTabellen` je Name ein
 *   Eintrag der neuen Merk-Datei oder null zum Entfernen.
 * @param {object} [deps.daten] Der Datenschritt (`erzeugeDatenSchritt`, 4T-002929
 *   E4, E5). Ohne ihn weist das Anwenden neue Tabellen mit Datensätzen ab.
 * @returns {{vorschau: Function, wende: Function}}
 */
function erzeugePaketAktualisierung(deps) {
  const auftrag = deps && deps.schemaAuftrag;
  const n = auftrag && auftrag.naht;
  if (!istObjekt(n) || typeof n.klammerMitWarten !== 'function')
    throw new TypeError('erzeugePaketAktualisierung: schemaAuftrag mit Naht ist Pflicht');
  const anteile = typeof deps.anteile === 'function' ? deps.anteile : null;
  const daten = istObjekt(deps.daten) ? deps.daten : ohneDatenSchritt;

  // Tor und Form des Auftrags; null, wenn beides stimmt.
  function formFehler(wurzel, a, mitSignatur) {
    if (!n.aktiv()) return abgewiesen(SCHEMA_CODES.erweiterungAus);
    const l = istObjekt(a) ? a.lieferung : null;
    const p = istObjekt(l) ? l.beschreibung : null;
    const gut =
      typeof wurzel === 'string' &&
      wurzel !== '' &&
      istObjekt(p) &&
      typeof p.id === 'string' &&
      Number.isSafeInteger(p.revision) &&
      Array.isArray(p.files) &&
      istObjekt(l.tabellen) &&
      Object.values(l.tabellen).every(
        (t) => istObjekt(t) && ABLAGE_FORMEN.includes(t.storage) && istObjekt(t.behaelter),
      ) &&
      (l.steckbrief === undefined ||
        (istObjekt(l.steckbrief) && typeof l.steckbrief.text === 'string')) &&
      (a.wahl === undefined || Array.isArray(a.wahl)) &&
      (a.vorlagenOrdner === undefined ||
        a.vorlagenOrdner === null ||
        typeof a.vorlagenOrdner === 'string') &&
      dateienAnteil.dateienFormGut(l, a.wahl) &&
      neueTabellenAnteil.tabellenDateienFormGut(l) &&
      (!mitSignatur || typeof a.signatur === 'string');
    return gut ? null : abgewiesen(SCHEMA_CODES.form);
  }

  // Der Steckbrief des Empfängers für den Rollen-Vergleich (E7): null ohne
  // gelieferten Steckbrief oder ohne genau einen im Bereich.
  async function steckbriefDes(antwort, lieferung) {
    if (!istObjekt(lieferung.steckbrief)) return { ok: true, steckbrief: null };
    const sicht = antwort && antwort.status === 'ready' ? antwort.sicht : null;
    if (!sicht || !(sicht.dbKindsPerFile instanceof Map))
      return abgewiesen(ZIEL_CODES.bereichNichtBereit);
    const pfade = [...sicht.dbKindsPerFile.entries()]
      .filter(([, arten]) => Array.isArray(arten) && arten.includes('database'))
      .map(([pfad]) => pfad);
    if (pfade.length !== 1) return { ok: true, steckbrief: null };
    const text = String(await n.fsp.readFile(pfade[0], 'utf8'));
    return { ok: true, steckbrief: { pfad: pfade[0], text } };
  }

  // Merk-Datei, Tabellen und Lage; dieselbe Folge in Vorschau und Anwenden.
  // Die Signatur entsteht aus der Lage ohne Wahl, damit die Wahl zur Vorschau passt,
  // und aus dem, was der Vergleich der Angaben und Rollen liest (4T-002774).
  async function bestimme(wurzel, lieferung, wahl, vorlagenOrdner = null) {
    const merk = await leseMerkStand(wurzel, { fsp: n.fsp });
    if (!merk.zuordnung) return abgewiesen(AKTUALISIEREN_CODES.ohneZuordnung);
    const tabellen = {};
    for (const name of Object.keys(merk.zuordnung)) {
      const rel = pfadDerTabelle(merk.inhalt, name);
      const ziel = rel === null ? { ok: false } : loeseTabelle(wurzel, rel);
      if (!ziel.ok) return abgewiesen(SCHEMA_CODES.tabelleUnbekannt, { tabelle: name });
      tabellen[name] = { name, rel, pfad: ziel.pfad, bestand: null };
    }
    const empfaenger = {};
    for (const name of Object.keys(lieferung.tabellen)) {
      const t = tabellen[name];
      if (!t) continue;
      const bestand = await leseTabellenBestand(n.fsp, t.pfad, t.rel);
      // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117).
      if (!bestand.ok && bestand.lage.code === LAGEN.teilPasstNicht)
        return abgewiesen(SCHEMA_CODES.teilPasstNicht, {
          tabelle: name,
          datei: bestand.lage.datei,
        });
      if (!bestand.ok) continue;
      // 4T-003494: Vorschau und Anwenden halten vor dem ersten Schritt an, statt
      // eine Tabelle mit fehlender Datei zu übergehen.
      const unvollstaendig = teilFehltLage(bestand);
      if (unvollstaendig !== null)
        return abgewiesen(SCHEMA_CODES.teilFehlt, { tabelle: name, datei: unvollstaendig.datei });
      t.bestand = bestand;
      const storage = istKarteiForm(bestand.definition) ? 'cards' : 'table';
      empfaenger[name] = { storage, definition: bestand.definition };
    }
    const sicht = n.sichtDes(wurzel);
    const eingabe = {
      merk,
      paket: { kennung: lieferung.beschreibung.id, stand: lieferung.beschreibung.revision },
      tabellen: lieferung.tabellen,
      empfaenger,
      pruefe: (name) => pruefNaht(tabellen[name].bestand, sicht),
    };
    const ohneWahl = planeAktualisierung(eingabe);
    if (!ohneWahl.ok) return ohneWahl;
    const s = await steckbriefDes(sicht, lieferung);
    if (!s.ok) return s;
    // Masken und Abfrage-Dateien (E6); ihre Wahlen gehen nicht in die Planung der Schritte.
    const d = await dateienAnteil.lageDerDateien({
      fsp: n.fsp,
      wurzel,
      merk,
      lieferung,
      wahl,
      sicht,
      tabellen,
    });
    if (!d.ok) return d;
    // 4T-002929 (E2): die neuen Tabellen mit den Bausteinen des Einlesens.
    const neu = await neueTabellenAnteil.planeNeueTabellen({
      fsp: n.fsp,
      wurzel,
      antwort: sicht,
      lieferung,
      neue: ohneWahl.neueTabellen,
      vorlagenOrdner,
    });
    if (!neu.ok) return neu;
    const koepfe = {};
    for (const [name, t] of Object.entries(tabellen))
      if (t.bestand)
        koepfe[name] = stabil(behaelterIn(t.bestand.dateien.find((dt) => dt.kopf).text));
    const signatur = sha256(
      JSON.stringify({
        merk: merk.text,
        lieferung,
        lage: ohneWahl,
        koepfe,
        dateien: d.signatur,
        neu: neu.signatur,
        rollen: s.steckbrief && stabil(rollenFuerMerk(extractFrontmatter(s.steckbrief.text).data)),
      }),
    );
    const zuSchritten = (wahl || []).filter((w) => istObjekt(w) && typeof w.tabelle === 'string');
    const lage =
      zuSchritten.length > 0 ? planeAktualisierung({ ...eingabe, wahl: zuSchritten }) : ohneWahl;
    if (!lage.ok) return lage;
    const karte = wahlKarte(wahl);
    return {
      ok: true,
      merk,
      tabellen,
      lage,
      signatur,
      sicht,
      steckbrief: s.steckbrief,
      karte,
      dateien: d,
      neu,
    };
  }

  // Die Hilfen des Migrations-Wegs, gleich in Vorschau und Anwenden.
  const hilfenDer = (wurzel, b) => ({
    sicht: b.sicht,
    zaehle: (vorher, plan) => n.pruefeGegenPlan(wurzel, vorher, plan),
  });

  // 3E-000269 (Review): Die Aktualisierung ändert den Steckbrief der Datenbank
  // und verlangt deshalb wie jede Steckbrief-Änderung (`definitions-schutz.js`)
  // die Erlaubnis «Definition ändern» an jeder Tabelle des Bereichs, nicht allein
  // an den geänderten, und «Definieren» am Namen jeder neuen Tabelle. Die Menge
  // ist die des Schutzes: jede Tabelle der Sicht, dazu die Tabellen der
  // Merk-Datei mit Bestand, falls die Sicht sie noch nicht trägt. Ohne bereite
  // Sicht ist die Menge nicht bestimmbar, und es wird abgewiesen. Reihenfolge:
  // zuerst die Tabellen der Merk-Datei, danach die übrigen nach ihrem Pfad,
  // zuletzt die neuen, damit die Meldung bei gleichem Stand dieselbe nennt.
  async function erlaubnis(wurzel, b) {
    const antwort = b.sicht;
    if (!antwort || antwort.status !== 'ready' || !antwort.sicht)
      return abgewiesen(ZIEL_CODES.bereichNichtBereit);
    const angaben = [];
    const gesehen = new Set();
    const dazu = (angabe) => {
      const schluessel = path.resolve(wurzel, angabe);
      if (gesehen.has(schluessel)) return;
      gesehen.add(schluessel);
      angaben.push(angabe);
    };
    for (const t of Object.values(b.tabellen)) if (t.bestand) dazu(t.rel);
    for (const pfad of markierteDateien(antwort.sicht).tabellen) dazu(pfad);
    // 4T-002929 (E3): Die Auflösung einer neuen Tabelle verlangt allein Lage im
    // Bereich und Endung, nicht, dass die Datei besteht.
    for (const t of b.neu.tabellen) dazu(t.pfad);
    for (const angabe of angaben) {
      const ziel = await n.vorbedingungen(wurzel, angabe);
      if (!ziel.ok) return ziel;
    }
    return null;
  }

  // Die Rollen am Steckbrief des Empfängers (E7); ohne Steckbrief kein Vergleich.
  function planeRollenDer(b, lieferung) {
    if (b.steckbrief === null) return { ok: true, ergebnis: null, datei: null, merk: null };
    const s = b.steckbrief;
    const geliefert = lieferung.steckbrief.text;
    const r = planeRollen({ text: s.text, basis: b.merk.rollen, geliefert, wahl: b.karte });
    if (!r.ok) return r;
    return {
      ok: true,
      ergebnis: r.ergebnis,
      datei:
        r.text === s.text ? null : { pfad: s.pfad, tabelle: null, gelesen: s.text, neu: r.text },
      merk: rollenFuerMerk(extractFrontmatter(geliefert).data),
    };
  }

  // Plant jede Tabelle der Lage mit Bestand und die Rollen, gleich in Vorschau
  // und Anwenden. 3E-000269 (Review): Die Erlaubnis gilt vor jeder Planung für
  // jede Tabelle des Bereichs und jede neue (`erlaubnis`).
  async function planeAlle(wurzel, b, lieferung) {
    const verboten = await erlaubnis(wurzel, b);
    if (verboten) return verboten;
    const namen = Object.keys(b.lage.tabellen).filter((name) => b.tabellen[name].bestand);
    const hilfen = hilfenDer(wurzel, b);
    const geplant = {};
    const angaben = {};
    for (const name of namen) {
      const g = await planeTabelle(b, lieferung, name, hilfen);
      if (!g.ok) return { ...g, tabelle: name };
      if (geaendert(b.lage.tabellen[name]) || g.dateien.length > 0) geplant[name] = g;
      angaben[name] = g.angaben;
    }
    const rollen = planeRollenDer(b, lieferung);
    if (!rollen.ok) return rollen;
    return { ok: true, geplant, angaben, rollen };
  }

  // Die Angaben je Tabelle mit Bestand, auch ohne Änderung (eine Angabe, die
  // bleibt, wird gemeldet), und die Rollen im Ergebnis.
  function angabenDer(wurzel, b, p) {
    const dateien = dateienAnteil.ergebnisDerDateien(wurzel, b.dateien, p.geplant);
    return { angaben: p.angaben, rollen: p.rollen.ergebnis, ...dateien };
  }

  /**
   * Die Vorschau; sie schreibt nichts und nimmt keine Sperre.
   *
   * @param {string} bereichsWurzel Wurzel des Bereichs.
   * @param {{lieferung: {beschreibung: object, tabellen: Object<string, {storage:
   *   string, behaelter: object, dateien?: Array<{pfad: string, text: string}>}>},
   *   wahl?: Array<object>, vorlagenOrdner?: string|null}} a `beschreibung` die
   *   Angaben der neuen Fassung (`id`, `revision`, `name`, `version`, `created`,
   *   `program`, `files`), `tabellen` je Name der Merk-Datei die Ablage-Form und
   *   der gelieferte Behälter, bei einer neuen Tabelle Pflicht dazu `dateien` ihre
   *   Dateien im Paket (4T-002929), `steckbrief` (wahlfrei) `{text}` des
   *   gelieferten Steckbriefs, `dateien` (wahlfrei) `[{pfad, text}]` die
   *   gelieferten Masken und Abfragen (4T-002774); in `wahl` gilt `{datei, wahl}`
   *   je Datei mit Wahl; `vorlagenOrdner` der wirksame Vorlagen-Ordner.
   * @returns {Promise<object>} `{ok: true, signatur, tabellen, meldungen,
   *   neueTabellen, entfernteTabellen, fehlendeTabellen, angaben, rollen,
   *   paketDateien, standardMasken, tabellenAnlage, eingelesen}` oder eine Abweisung;
   *   `rollen` null ohne Vergleich, `paketDateien` je Masken- und Abfrage-Datei ihr
   *   Ausgang (E6), `tabellenAnlage` je neuer Tabelle `{name, pfad, storage,
   *   datensaetze}`, `eingelesen` `{stand}` der Stand laut Merk-Datei (4T-002775).
   */
  async function vorschau(bereichsWurzel, a) {
    try {
      const form = formFehler(bereichsWurzel, a, false);
      if (form) return form;
      const b = await bestimme(bereichsWurzel, a.lieferung, a.wahl, a.vorlagenOrdner);
      if (!b.ok) return b;
      // Festlegung 9 (4T-002773, AK8): dieselbe Planung wie beim Anwenden, im
      // Speicher, damit ein Halt des Migrations-Wegs schon hier entsteht.
      const p = await planeAlle(bereichsWurzel, b, a.lieferung);
      if (!p.ok) return p;
      return {
        ok: true,
        signatur: b.signatur,
        ...ergebnisDer(b.lage),
        ...angabenDer(bereichsWurzel, b, p),
        tabellenAnlage: b.neu.tabellen,
        // Der eingelesene Stand aus der Merk-Datei, für die Vorschau (4T-002775).
        eingelesen: { stand: b.merk.paket ? b.merk.paket.revision : null },
      };
    } catch (err) {
      return abgewiesen(SCHEMA_CODES.unerwartet, { grund: alsText(err) });
    }
  }

  // Die Dateien und Beleg-Bauer einer Tabelle: die Schritte über den
  // Migrations-Weg, danach je Herkunft und je Änderung der Angaben eine eigene
  // Änderung der Definition.
  async function planeTabelle(b, lieferung, name, hilfen) {
    const t = b.tabellen[name];
    const eintrag = b.lage.tabellen[name];
    const def = t.bestand.definition;
    const stand = schemaStandVon(def);
    const bisher = Array.isArray(def.schemaSteps) ? def.schemaSteps : [];
    const quelle = [...bisher, ...eintrag.schritte.map((s, i) => ({ ...s, n: stand + i + 1 }))];
    const folge = await planeFolge(t.bestand, quelle, hilfen);
    if (!folge.ok) return folge;
    const dateien = folge.dateien.map((dt) => ({ ...dt }));
    let kopf = dateien.find((dt) => dt.rolle === 'kopf');
    if (!kopf) {
      const k = t.bestand.dateien.find((dt) => dt.kopf === true);
      kopf = { pfad: k.pfad, gelesen: k.text, neu: k.text, rolle: 'kopf' };
      dateien.push(kopf);
    }
    const bau = (plan, s) => ({
      tabelle: t.rel,
      tabellenPfad: t.pfad,
      text: (a) =>
        belegText(plan, { ...s, vorgang: a.vorgang, zeitpunkt: a.zeitpunkt, wer: a.wer }),
    });
    const belege = folge.schritte.map((s) => bau(s.plan, s));
    // Herkunft (E5.7, E7): jedes verbundene Feld trägt sie, jedes vom Ersteller
    // entfernte verliert sie; je Feld eine Änderung mit eigenem Beleg.
    const felder = parseTableDefinition(extractFrontmatter(kopf.neu).data).fields;
    const setzen = [];
    for (const z of eintrag.zuordnung.fields) {
      if (z.state !== ZEILEN_ZUSTAENDE.linked) continue;
      const f = felder.find((x) => gleich(x.name, z.local));
      if (!f) return abgewiesen(PLAN_CODES.definitionNichtZeilenweise, { feld: z.local });
      if (f.origin !== DB_ORIGIN_PACKAGE) setzen.push(f.name);
    }
    const aenderungen = [
      ...setzen.map((feld) => [feld, true]),
      ...eintrag.herkunftEntfernen.map((feld) => [feld, false]),
    ];
    for (const [feld, wert] of aenderungen) {
      const vorher = kopf.neu;
      const neu = herkunftImText(vorher, feld, wert);
      if (!neu.ok) return neu;
      kopf.neu = neu.text;
      belege.push(bau({ eintraege: definitionsEintraege(vorher, neu.text) }, {}));
    }
    // Angaben ohne Schritt (4T-002774, E4, E5) am Text nach der Herkunft.
    const gesehen = b.merk.inhalt.tables[name];
    const angaben = planeAngaben({
      text: kopf.neu,
      tabelle: name,
      basis: istObjekt(gesehen) && istObjekt(gesehen.definition) ? gesehen.definition : null,
      gesehen: b.merk.zuordnung[name],
      fortgeschrieben: eintrag.zuordnung,
      neu: lieferung.tabellen[name].behaelter,
      wahl: b.karte,
    });
    if (!angaben.ok) return { ...angaben, tabelle: name };
    kopf.neu = angaben.text;
    for (const x of angaben.aenderungen)
      belege.push(bau({ eintraege: definitionsEintraege(x.vorher, x.nachher) }, {}));
    const fest = dateienAnteil.festschreibung(kopf.neu, name, b.dateien.standard[name]);
    if (!fest.ok) return { ...fest, tabelle: name };
    if (fest.bericht)
      belege.push(bau({ eintraege: definitionsEintraege(kopf.neu, fest.text) }, {}));
    kopf.neu = fest.text;
    return {
      ok: true,
      dateien: dateien
        .filter((dt) => dt.neu !== dt.gelesen)
        .map((dt) => ({ pfad: dt.pfad, tabelle: t.rel, gelesen: dt.gelesen, neu: dt.neu })),
      belege,
      angewandt: folge.ergebnis.angewandt,
      herkunft: { gesetzt: setzen, entfernt: [...eintrag.herkunftEntfernen] },
      angaben: angaben.ergebnis,
      standardMaske: fest.bericht,
    };
  }

  // Unter den Sperren: neu bestimmen, gegen die Vorschau halten, je Tabelle
  // prüfen und planen, Anteile, Vorgang, Belege und zuletzt die Merk-Datei.
  async function bereiteVor(wurzel, a, zustand) {
    const b = await bestimme(wurzel, a.lieferung, a.wahl, a.vorlagenOrdner);
    if (!b.ok) return b;
    if (b.signatur !== a.signatur) return abgewiesen(EINLESE_CODES.standGeaendert);
    zustand.neu = b.neu;
    const p = await planeAlle(wurzel, b, a.lieferung);
    if (!p.ok) return p;
    for (const name of Object.keys(p.geplant)) {
      const belegt = await n.datensatzSperre(wurzel, b.tabellen[name].rel);
      if (belegt !== null) return belegt;
    }
    const dateien = [];
    const bauer = [];
    const tabellen = {};
    for (const [name, geplant] of Object.entries(p.geplant)) {
      // 4T-002854: Schleife statt Spreizung; die Dateien des Plans wachsen mit den
      // Karteikarten beim Empfänger, nicht mit dem Paket.
      for (const datei of geplant.dateien) dateien.push(datei);
      bauer.push(...geplant.belege);
      tabellen[name] = { angewandt: geplant.angewandt, herkunft: geplant.herkunft };
    }
    if (p.rollen.datei) dateien.push(p.rollen.datei);
    dateien.push(...dateienAnteil.dateienDesPlans(b.dateien));
    let mehr = { ...b.neu.merk };
    if (anteile !== null) {
      const anteil = await anteile({
        bereichsWurzel: wurzel,
        merk: b.merk,
        lieferung: a.lieferung,
        lage: b.lage,
      });
      if (!anteil || anteil.ok !== true) return anteil || abgewiesen(SCHEMA_CODES.unerwartet);
      if (Array.isArray(anteil.dateien)) dateien.push(...anteil.dateien);
      if (Array.isArray(anteil.belege)) bauer.push(...anteil.belege);
      if (istObjekt(anteil.merkTabellen)) mehr = { ...mehr, ...anteil.merkTabellen };
    }
    const merkPfad = path.join(path.resolve(wurzel), MERK_DATEI_NAME);
    const neuePfade = neueTabellenAnteil.zieleDerAnlage(wurzel, b.neu).map((t) => t.pfad);
    const offen = n.offen([...dateien.map((dt) => dt.pfad), ...neuePfade, merkPfad]);
    if (offen.length > 0) return abgewiesen(SCHEMA_CODES.ungespeichert, { dateien: offen });
    const gehoben = await neueTabellenAnteil.hebeZaehler(n, wurzel, b.neu);
    if (gehoben) return gehoben;
    const gezogen = await n.vorgang(wurzel);
    if (!gezogen.ok) return abgewiesen(SCHEMA_CODES.vorgangFehlt, { grund: gezogen.code });
    const zeitpunkt = n.jetzt();
    const wer = n.herkunft();
    const angaben = { vorgang: gezogen.vorgang, zeitpunkt, wer };
    // 3E-000269 (Review): Belege, Dateien der neuen Tabellen und die neue
    // Merk-Datei entstehen vor der Marke; wirft einer dieser Schritte, bleibt
    // keine Marke ohne Lauf zurück.
    const belege = bauer.map((x) => {
      const beleg = {
        tabelle: x.tabelle,
        tabellenPfad: x.tabellenPfad,
        text: x.text(angaben),
        angaben: { vorgang: gezogen.vorgang, id: null },
      };
      if (x.bezugsPfad !== undefined) beleg.bezugsPfad = x.bezugsPfad;
      return beleg;
    });
    // 4T-002929 (E3): die Dateien der neuen Tabellen, nie über einer vorhandenen.
    dateien.push(...neueTabellenAnteil.dateienDerAnlage(wurzel, b.neu, a.lieferung, angaben));
    // E3: die neue Merk-Datei am Ende des Plans, mit ihrem gelesenen Stand.
    dateien.push({
      pfad: merkPfad,
      tabelle: null,
      gelesen: b.merk.text,
      neu: neueMerkDatei(b.merk, a.lieferung, b.lage, mehr, p.rollen.merk, {
        zeitpunkt,
        vorgang: gezogen.vorgang,
      }),
    });
    // 4T-002929 (E5): die Marke des Datenschritts, bevor etwas geschrieben ist.
    const marke = await daten.merkeVor(wurzel, { ...angaben, lieferung: a.lieferung, neu: b.neu });
    if (!marke.ok) return marke;
    zustand.marke = marke.gelesen;
    // Das Absichts-Protokoll legt keine Ordner an (E6): zuletzt, unter den Sperren.
    const ordner = await dateienAnteil.legeOrdnerAn(
      n.fsp,
      wurzel,
      neueTabellenAnteil.ordnerDerAnlage(b.dateien.ordner, b.neu),
      zustand.ordner,
    );
    if (!ordner.ok) return ordner;
    return {
      ok: true,
      vorgang: gezogen.vorgang,
      zeitpunkt,
      herkunft: wer,
      plan: { dateien, belege },
      ergebnis: {
        ...ergebnisDer(b.lage),
        ...angabenDer(wurzel, b, p),
        angewandt: tabellen,
        tabellenAnlage: b.neu.tabellen,
      },
    };
  }

  /**
   * Wendet die Aktualisierung an, ganz oder gar nicht (E9).
   *
   * @param {string} bereichsWurzel Wurzel des Bereichs.
   * @param {{lieferung: object, signatur: string, wahl?: Array<{tabelle: string,
   *   row: number|null, aspekt: string, wahl: string}>, vorlagenOrdner?:
   *   string|null}} a Wie bei `vorschau`,
   *   dazu die Signatur der Vorschau; fehlt eine Meldung in `wahl`, gilt «nicht
   *   übernehmen».
   * @returns {Promise<object>} `{ok: true, vorgang, dateien, tabellen, meldungen,
   *   neueTabellen, entfernteTabellen, fehlendeTabellen, angaben, rollen,
   *   paketDateien, standardMasken, angewandt, tabellenAnlage}` oder eine
   *   Abweisung; jede Abweisung entsteht, bevor etwas geschrieben ist, außer
   *   «teilweise geschrieben» der Klammer, die der Wiederanlauf fertigstellt.
   *   `tabellenAnlage` je neuer Tabelle wie in der Vorschau, dazu `angelegt`;
   *   ihre Struktur steht danach beim Empfänger (4T-002929, E3), ihre Datensätze
   *   kommen im zweiten Auftrag, und `daten` ist null, wenn sie stehen, sonst
   *   `{vorgang, grund, lagen}` (E4, E6), auch an «teilweise geschrieben».
   */
  async function wende(bereichsWurzel, a) {
    try {
      const form = formFehler(bereichsWurzel, a, true);
      if (form) return form;
      const vorab = await bestimme(bereichsWurzel, a.lieferung, a.wahl, a.vorlagenOrdner);
      if (!vorab.ok) return vorab;
      const ohneDaten = typeof daten.vorab === 'function' ? daten.vorab(vorab.neu) : null;
      if (ohneDaten) return ohneDaten;
      const sperren = [];
      // 4T-002929 (E3): dieselbe Prüfung und dieselben Sperren je neuer Tabelle.
      const neue = neueTabellenAnteil.zieleDerAnlage(bereichsWurzel, vorab.neu);
      for (const t of [...Object.values(vorab.tabellen), ...neue]) {
        const haengt = await n.pruefeHaengende(bereichsWurzel, t);
        if (haengt !== null) return haengt;
        sperren.push(
          { art: ART_DEFINITION, tabelle: t.rel },
          { art: ART_CHANGE_LOG, tabelle: t.rel },
        );
      }
      // E4: nach der Klammer die Datensätze der neuen Tabellen (Datenschritt).
      const zustand = { ordner: [], marke: null, neu: null };
      const r = await daten.umDieKlammer(bereichsWurzel, zustand, () =>
        n.klammerMitWarten(bereichsWurzel, sperren, () => bereiteVor(bereichsWurzel, a, zustand)),
      );
      if (!r.ok) await dateienAnteil.entferneOrdner(n.fsp, bereichsWurzel, zustand.ordner);
      return neueTabellenAnteil.ergebnisDerAnlage(bereichsWurzel, vorab.neu, r);
    } catch (err) {
      return abgewiesen(SCHEMA_CODES.unerwartet, { grund: alsText(err) });
    }
  }

  return { vorschau, wende };
}

module.exports = { erzeugePaketAktualisierung, herkunftImText };
