// 4T-002534 (Epic 3E-000267, S1, S2, S3, S10, S12, F1 A): Der Schema-Auftrag —
// der zweite Auftrags-Typ neben den Datensatz-Aufträgen der Schreib-Schnittstelle.
// Er ändert die Definition einer Tabelle und alle ihre Datensätze in einem Zug.
//
// **Ein Auftrag des Absichts-Protokolls** (S1): Tabellen-Datei, alle
// Folge-Segmente, in der Kartei-Form die betroffenen Karteikarten und die
// Beleg-Datei der Tabellen-Datei gehen als ein Plan an die Klammer
// (`intent-log.js`) und wirken ganz oder gar nicht, rein vorwärts (E11.3). Ein
// Abbruch nach der Marke wird im Wiederanlauf vollendet, wie bei jedem Auftrag.
//
// **Sperre** (S2). Genommen werden die Sperre der Definition und die der
// Beleg-Datei in der festen Ordnung; darunter wird nachgesehen, ob jemand eine
// Datensatz-Sperre der Tabelle hält. Dann beginnt die Änderung nicht, und die
// Antwort nennt Halter, Rechner und Zeitpunkt wie der Konflikt-Block der Maske.
// Solange die Definitions-Sperre liegt, weist die Schreib-Schnittstelle jeden
// Datensatz-Auftrag dieser Tabelle ab (`record-auftrag.js`, Sperr-Menge).
//
// **Erlaubnis** (S3): `define` über dieselbe Rechte-Funktion wie der Schutz der
// Definition und die Schreib-Schnittstelle, fail-closed.
//
// **Ungespeicherte Dateien** (F1 A, R8): Trägt eine Datei, die der Auftrag
// schreiben würde, ungespeicherte Änderungen in einem Editor, wird nicht
// ausgeführt, und die Antwort nennt die Datei. Die Auskunft kommt als Naht
// (Puffer des Index, Muster des Ersetzens im Bereich).
//
// **Vorschau** (S10): dieselbe Planung ohne Sperre und ohne Schreiben, mit der
// Zahl der Datensätze, den Dateien und der Prüfung mit `pruefeDatensatz` gegen
// die geänderte Definition. Gemeldet wird, wie viele Datensätze durch die
// Änderung neu regelwidrig würden. 4T-002536: Beim Typ-Wechsel nennt sie dazu die
// Zahl der im neuen Typ ungültigen Werte, gezählt aus denselben Befunden
// (`schema-typ-wechsel.js`); der Beleg trägt diese Zahl als Umfang. 4T-002537:
// Beim Löschen nennt sie die Zahl der gefüllten Werte, den Wegfall von Schlüssel
// und Anzeige-Form und jede Verwendung (`schema-loeschen.js`); der Beleg bewahrt
// die entfernten Werte (F8 B). 4T-002538 (F9 A): Die Zahl der neu regelwidrigen
// Datensätze kommt aus der einen gemeinsamen Zählung (`schema-regel-wirkung.js`),
// für jede Art; «Pflicht-Angabe setzen» (`schema-pflicht-plan.js`) schreibt allein
// die Definition, und sein Beleg trägt diese Zahl als Umfang.
//
// **Genau ein Definitions-Beleg** je Ausführung, gebaut vom gemeinsamen Erzeuger
// (`baueDefinitionsBeleg`), angefügt unter derselben Marke.
//
// **Naht des Schema-Schritts** (S12): Jede Art übergibt ihre Schritt-Beschreibung
// an `trageSchrittEin`; ohne Naht hat sie keine Wirkung. 4T-002540 (F10 A): Die
// Verdrahtung setzt `trageSchemaSchrittEin` (`schema-schritt-eintrag.js`) ein; der
// Schritt steht damit in der Tabellen-Datei, unter derselben Marke wie die
// übrigen Dateien, und seine Nummer im Beleg (S7).
//
// **Mehr-Schritt-Auftrag** (4T-002541, M3): `fuehreSchritteAus` führt einen Plan
// über mehrere Schritte unter denselben Vorbedingungen und Sperren als ein Auftrag
// aus; die Planung der Folge liegt im Migrations-Weg (`schema-migration.js`).
//
// **Naht für mehrere Tabellen** (4T-002773, E9): `naht` reicht Tor,
// Vorbedingungen, die Prüfungen je Tabelle, die Vorgangs-Kennung und die Klammer
// mit Warten an der Beleg-Sperre (`klammerMitWarten`) für die Aktualisierung
// eines Pakets heraus (`paket-aktualisieren.js`); `belegText` steht in der Ausfuhr.
//
// **Nicht hier:** Text-Arbeit (`schema-auftrag-plan.js`), Kanäle und Oberfläche.
// Das Ergebnis ist sprachneutral (Code mit Angaben).
'use strict';

const path = require('node:path');

const { frischerDateizugriff } = require('../documents/frisch-lesen.js');
const { herkunftsFelder } = require('../documents/mdd-herkunft.js');
const { ermittleHerkunft } = require('../herkunft.js');
const { zeitpunktAus } = require('../../shared/database/change-record.js');
const { pathCompareKey } = require('../../shared/platform.js');
const {
  ART_DATENSATZ,
  ART_DEFINITION,
  ART_CHANGE_LOG,
  loeseGegenstand,
} = require('./lock-store.js');
const { zieheVorgang, hebeVorgangMindestensAuf } = require('./vorgangs-kennung.js');
const { haengtNoch } = require('./intent-recovery.js');
const { abweisungZu, loeseTabelle, leseTabellenBestand } = require('./record-auftrag-bestand.js');
const { leseRechteAntwort } = require('./record-regeln.js');
const { istErlaubt, nameDerAngabe } = require('./record-regel-berechtigung.js');
const { baueDefinitionsBeleg } = require('./definitions-beleg.js');
const { SCHEMA_ARTEN, planeSchemaAenderung } = require('./schema-auftrag-plan.js');
// 4T-002535 (F5 A): das Nachziehen fremder Dateien beim Umbenennen.
const { planeNachziehen } = require('./schema-umbenennen.js');
// 4T-002536 (F7 A, S8): Typ wechseln, Ziel-Tabelle und Zahl der ungültigen Werte.
const { planeTypWechsel } = require('./schema-typ-wechsel-plan.js');
const { pruefeZiel, zaehleUngueltige } = require('./schema-typ-wechsel.js');
// 4T-002537 (F8 B, S5): Feld löschen und seine Verwendungen für die Vorschau.
const { planeLoeschen } = require('./schema-loeschen-plan.js');
const { verwendungenDesFeldes } = require('./schema-loeschen.js');
// 4T-002538 (F9 A, S10): die eine Zählung der neu regelwidrigen Datensätze und
// «Pflicht-Angabe setzen».
const { bestandNachPlan, regelwidrigeDatensaetze } = require('./schema-regel-wirkung.js');
const { planePflicht } = require('./schema-pflicht-plan.js');

const OPERATION_DEFINIEREN = 'define';

// Warten auf die Sperre der Beleg-Datei, die ein laufender Datensatz-Auftrag nur
// Sekundenbruchteile hält (Muster der Schreib-Schnittstelle); auf die Sperre der
// Definition wird nie gewartet, sie hält ein anderer Schema-Auftrag.
const WARTE_ABSTAENDE_MS = Object.freeze([10, 20, 40, 80, 160, 320, 640, 1000, 1000, 1000]);

function schlafe(ms) {
  return new Promise((fertig) => setTimeout(fertig, ms));
}

// Sprachneutrale Codes des Ablaufs; die der Planung stehen in `schema-auftrag-plan.js`.
const SCHEMA_CODES = Object.freeze({
  erweiterungAus: 'schemaErweiterungAus',
  form: 'schemaAuftragUngueltig',
  tabelleUnbekannt: 'schemaTabelleUnbekannt',
  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117):
  // eine Datei, die nur dem Namen nach zur Tabelle gehört, mit `datei`.
  teilPasstNicht: 'schemaTeilPasstNicht',
  nichtErlaubt: 'schemaNichtErlaubt',
  rechteNichtBestimmbar: 'schemaRechteNichtBestimmbar',
  ungespeichert: 'schemaDateiUngespeichert',
  // Ohne «sperr» im Code: Der Schlüssel des Textes trägt den Code, und Schlüssel
  // mit «sperr» gehören allein der Familie des Sperr-Ordners (Wächter in
  // `db-sperr-ordnername.test.js`).
  datensatzGesperrt: 'schemaDatensatzBelegt',
  gesperrt: 'schemaDefinitionBelegt',
  haengt: 'schemaAuftragHaengt',
  vorgangFehlt: 'schemaVorgangNichtGezogen',
  // 4T-002535: Ohne bereite Sicht des Bereichs kein Nachweis und kein Umbenennen.
  nachweisFehlt: 'schemaNachweisNichtBereit',
  unerwartet: 'schemaUnerwartet',
});

// 4T-002541: interne Antwort der Vorbereitung «nichts zu tun»; sie verlässt das
// Modul nie, `fuehreSchritteAus` macht daraus den Erfolg ohne Änderung.
const NICHTS = 'schemaNichtsZuTun';

function alsText(fehler) {
  return fehler && fehler.message ? fehler.message : String(fehler);
}

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

// Nacharbeit 4T-002534: die Angabe der Änderung am Beleg aus der
// Schritt-Beschreibung; das Hinzufügen trägt dort den neuen Eintrag.
function aenderungAus(beschreibung) {
  if (!beschreibung || !beschreibung.angaben) return undefined;
  const { feld, neu, reihenfolge } = beschreibung.angaben;
  // N4 (4T-002539): Das Umsortieren mit voller Reihenfolge (Text-Weg) hat kein
  // einzelnes Feld; die Felder mit geänderter Stelle sind die Einträge des Belegs.
  if (beschreibung.art === SCHEMA_ARTEN.verschieben && Array.isArray(reihenfolge))
    return { art: beschreibung.art };
  const name = feld && typeof feld === 'object' ? feld.name : feld;
  if (typeof name !== 'string') return undefined;
  if (beschreibung.art === SCHEMA_ARTEN.umbenennen)
    return { art: beschreibung.art, feld: name, neuerName: neu };
  return { art: beschreibung.art, feld: name };
}

// 4T-002539: der neue Text der Tabellen-Datei; ohne Änderung an ihr der gelesene.
function kopfTextVon(plan) {
  const kopf = plan.dateien.find((dt) => dt.rolle === 'kopf');
  return kopf ? kopf.neu : null;
}

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

// Der Anfüge-Text des Definitions-Belegs eines geplanten Schritts; 4T-002541:
// derselbe für den geführten Weg und jeden Schritt des Migrations-Wegs (M6).
function belegText(plan, { vorgang, zeitpunkt, wer, ungueltig, regelwidrig, schritt }) {
  return baueDefinitionsBeleg({
    eintraege: plan.eintraege,
    vorgang,
    zeitpunkt,
    herkunft: herkunftsFelder(wer),
    datensaetze: plan.geschriebeneDatensaetze > 0 ? plan.geschriebeneDatensaetze : undefined,
    vorgaben: plan.vorgaben,
    ungueltig,
    typen: plan.typWechsel ? { alt: plan.typWechsel.alt, neu: plan.typWechsel.neu } : undefined,
    // 4T-002537 (F8 B): die entfernten Werte je Datensatz und ihre Zahl.
    entfernteWerte: plan.entfernteWerte,
    entfernt: plan.loeschen ? plan.loeschen.werte : undefined,
    // 4T-002538 (F9 A): die Zahl der dadurch regelwidrigen Datensätze.
    regelwidrig,
    // 4T-002540 (S7): die Nummer des eingetragenen Schema-Schritts.
    schritt,
    // Nacharbeit 4T-002534: Art des Auftrags und betroffenes Feld für die Liste.
    aenderung: aenderungAus(plan.beschreibung),
  }).text;
}

/**
 * Erzeugt den Schema-Auftrag.
 *
 * @param {object} deps Nähte.
 * @param {object} deps.sperrVerwaltung **Pflicht.** Die eine Sperr-Verwaltung des Prozesses.
 * @param {{fuehreAuftragDurch: Function}} deps.absichtsProtokoll **Pflicht.** Die Klammer.
 * @param {{raeumeAuf: Function}} deps.wiederanlauf **Pflicht.** Der Wiederanlauf.
 * @param {() => boolean} deps.erweiterungAktiv Tor der Erweiterung «database»; fehlt
 *   es, gilt sie als aus.
 * @param {(wurzel: string) => Promise<object>} deps.rechteFuer Die Rechte-Funktion;
 *   fehlt sie, wird abgewiesen (fail-closed).
 * @param {(absPfad: string) => boolean} deps.ungespeichert Trägt die Datei
 *   ungespeicherte Änderungen in einem Editor? Fehlt die Naht, gilt jede Datei als
 *   ungespeichert (fail-closed).
 * @param {(wurzel: string) => {status: string, sicht?: object}} [deps.tabellenSicht]
 *   Sicht des Bereichs für die Verweis-Prüfung der Vorschau.
 * @param {(text: string, beschreibung: object) => string} [deps.trageSchrittEin]
 *   S12: Naht des Schema-Schritts; ohne sie bleibt der Text unverändert.
 * @param {object} [deps.fsp] Dateizugriff.
 * @param {() => string} [deps.jetzt] Zeitpunkt, UTC.
 * @param {() => object} [deps.herkunft] Benutzer und Rechner.
 * @param {number[]} [deps.warteAbstaende] Wartezeiten an der Sperre der Beleg-Datei.
 * @returns {{vorschau: Function, fuehreAus: Function}}
 */
function erzeugeSchemaAuftrag(deps) {
  const d = istObjekt(deps) ? deps : {};
  const verwaltung = d.sperrVerwaltung;
  if (
    !verwaltung ||
    typeof verwaltung.lebendeSperren !== 'function' ||
    typeof verwaltung.zaehlerSperreFuer !== 'function'
  )
    throw new TypeError('erzeugeSchemaAuftrag: sperrVerwaltung ist Pflicht');
  if (!d.absichtsProtokoll || typeof d.absichtsProtokoll.fuehreAuftragDurch !== 'function')
    throw new TypeError('erzeugeSchemaAuftrag: absichtsProtokoll ist Pflicht');
  if (!d.wiederanlauf || typeof d.wiederanlauf.raeumeAuf !== 'function')
    throw new TypeError('erzeugeSchemaAuftrag: wiederanlauf ist Pflicht');
  const tor = typeof d.erweiterungAktiv === 'function' ? d.erweiterungAktiv : () => false;
  const ungespeichert = typeof d.ungespeichert === 'function' ? d.ungespeichert : () => true;
  const fsp = d.fsp || frischerDateizugriff;
  const jetzt = typeof d.jetzt === 'function' ? d.jetzt : () => zeitpunktAus(new Date());
  const herkunft = typeof d.herkunft === 'function' ? d.herkunft : ermittleHerkunft;
  const warteAbstaende = Array.isArray(d.warteAbstaende) ? d.warteAbstaende : WARTE_ABSTAENDE_MS;
  const trageSchrittEin = typeof d.trageSchrittEin === 'function' ? d.trageSchrittEin : null;

  // Form, Tor, Bereich und Erlaubnis; liefert die aufgelöste Tabelle oder die Abweisung.
  // 4T-002541: Der Mehr-Schritt-Auftrag trägt statt eines Schritts den Planer.
  async function vorbedingungen(bereichsWurzel, auftrag, mitPlaner = false) {
    if (tor() !== true) return abgewiesen(SCHEMA_CODES.erweiterungAus);
    if (typeof bereichsWurzel !== 'string' || bereichsWurzel === '')
      return abgewiesen(SCHEMA_CODES.form);
    const inhalt = mitPlaner
      ? istObjekt(auftrag) && typeof auftrag.plane === 'function'
      : istObjekt(auftrag) && istObjekt(auftrag.schritt);
    if (!inhalt || typeof auftrag.tabelle !== 'string') return abgewiesen(SCHEMA_CODES.form);
    const tabelle = auftrag.tabelle.trim();
    const aufgeloest = loeseTabelle(bereichsWurzel, tabelle);
    if (!aufgeloest.ok) return abgewiesen(SCHEMA_CODES.tabelleUnbekannt, { tabelle });
    if (typeof d.rechteFuer !== 'function')
      return abgewiesen(SCHEMA_CODES.rechteNichtBestimmbar, { tabelle });
    const name = nameDerAngabe(bereichsWurzel, tabelle);
    let rechte;
    try {
      // Mit dem Namen der eigenen Tabelle, wie der Schutz der Definition fragt.
      rechte = leseRechteAntwort(await d.rechteFuer(bereichsWurzel, { zusatzNamen: [name] }));
    } catch (err) {
      return abgewiesen(SCHEMA_CODES.rechteNichtBestimmbar, { tabelle, grund: alsText(err) });
    }
    if (!rechte.bestimmt)
      return abgewiesen(SCHEMA_CODES.rechteNichtBestimmbar, { tabelle, grund: rechte.grund });
    if (!istErlaubt(rechte, name, OPERATION_DEFINIEREN))
      return abgewiesen(SCHEMA_CODES.nichtErlaubt, { tabelle: name, rolle: rechte.rolle });
    return { ok: true, tabelle, pfad: aufgeloest.pfad, name };
  }

  const sichtDes = (wurzel) =>
    typeof d.tabellenSicht === 'function' ? d.tabellenSicht(wurzel) : null;

  // Die Vorgangs-Kennung unter der Zähler-Sperre; eine Stelle für alle Wege.
  const ziehe = (wurzel) =>
    zieheVorgang(wurzel, { mitSperre: verwaltung.zaehlerSperreFuer(wurzel), fsp });

  // Prüfung gegen die geänderte Definition (S10, F9 A): die eine Zählung der neu
  // regelwidrigen Datensätze, vorher und nachher mit derselben Sicht.
  function pruefeGegenPlan(bereichsWurzel, bestand, plan) {
    const antwort = sichtDes(bereichsWurzel);
    const sicht = antwort && antwort.status === 'ready' ? antwort.sicht : null;
    return regelwidrigeDatensaetze({
      bereichsWurzel,
      sicht,
      fsp,
      vorher: bestand,
      nachher: bestandNachPlan(bestand, plan),
    });
  }

  // Lesen und Planen; dieselbe Folge in Vorschau und Ausführung.
  // 4T-002537: `mitVerwendungen` holt beim Löschen den Nachweis für die Vorschau.
  // 4T-002539 (E-D): `ersetzt` ist die eine Datei, deren ungespeicherter Stand
  // bewusst ersetzt wird (Text-Weg «Als Schema-Änderung ausführen»); für jede
  // andere Datei gilt die Abweisung bei ungespeichertem Stand unverändert.
  async function plane(bereichsWurzel, ziel, auftrag, mitVerwendungen = false, ersetzt = null) {
    const bestand = await leseTabellenBestand(fsp, ziel.pfad, ziel.tabelle);
    if (!bestand.ok) return abweisungZu(bestand.lage, ziel.tabelle, SCHEMA_CODES);
    // 4T-002536: Der Typ-Wechsel schreibt allein die Definition; ein neuer
    // Datensatz-Verweis braucht eine Ziel-Tabelle, die im Bereich steht.
    const typWechsel = auftrag.schritt.art === SCHEMA_ARTEN.typWechsel;
    const loeschen = auftrag.schritt.art === SCHEMA_ARTEN.loeschen;
    const plan = typWechsel
      ? planeTypWechsel({ bestand, schritt: auftrag.schritt })
      : loeschen
        ? planeLoeschen({ bestand, schritt: auftrag.schritt })
        : auftrag.schritt.art === SCHEMA_ARTEN.pflicht
          ? planePflicht({ bestand, schritt: auftrag.schritt })
          : planeSchemaAenderung({
              bestand,
              schritt: auftrag.schritt,
              vorgabeUebernehmen: auftrag.vorgabeUebernehmen === true,
            });
    if (!plan.ok) return plan;
    const ohneZiel = typWechsel ? pruefeZiel(sichtDes(bereichsWurzel), plan.typWechsel.ziel) : null;
    if (ohneZiel !== null) return ohneZiel;
    // 4T-002535: Beim Umbenennen kommen die Stellen fremder Dateien hinzu; der
    // Nachweis braucht die Sicht des Bereichs und läuft ohne sie nicht.
    if (auftrag.schritt.art === SCHEMA_ARTEN.umbenennen) {
      const antwort = sichtDes(bereichsWurzel);
      if (!antwort || antwort.status !== 'ready' || !antwort.sicht)
        return abgewiesen(SCHEMA_CODES.nachweisFehlt);
      const { feld, neu } = plan.beschreibung.angaben;
      const nach = await planeNachziehen({
        fsp,
        wurzel: bereichsWurzel,
        sicht: antwort.sicht,
        kopf: ziel.pfad,
        alt: feld,
        neu,
        plan,
      });
      if (!nach.ok) return nach;
      plan.nachziehen = nach;
    }
    if (loeschen && mitVerwendungen) {
      const antwort = sichtDes(bereichsWurzel);
      if (!antwort || antwort.status !== 'ready' || !antwort.sicht)
        return abgewiesen(SCHEMA_CODES.nachweisFehlt);
      const v = await verwendungenDesFeldes({
        fsp,
        wurzel: bereichsWurzel,
        sicht: antwort.sicht,
        kopf: ziel.pfad,
        feld: plan.loeschen.feld,
      });
      if (!v.ok) return v;
      // Dieselbe Gestalt wie die Stellen des Umbenennens; geschrieben wird hier keine.
      plan.nachziehen = v;
    }
    const frei = typeof ersetzt === 'string' ? pathCompareKey(path.resolve(ersetzt)) : null;
    const offen = plan.dateien
      .map((dt) => dt.pfad)
      .filter((p) => ungespeichert(p) === true && pathCompareKey(p) !== frei);
    if (offen.length > 0) return abgewiesen(SCHEMA_CODES.ungespeichert, { dateien: offen });
    return { ok: true, bestand, plan };
  }

  /**
   * Die Vorschau eines Schema-Auftrags; sie schreibt nichts und nimmt keine Sperre.
   *
   * @param {string} bereichsWurzel Wurzel des Bereichs.
   * @param {{tabelle: string, schritt: object, vorgabeUebernehmen?: boolean}} auftrag
   * @returns {Promise<object>} `{ok: true, datensaetze, dateien, vorgabeAngebot,
   *   neuRegelwidrig, beschreibung}` oder eine Abweisung.
   */
  async function vorschau(bereichsWurzel, auftrag, optionen = {}) {
    try {
      const ziel = await vorbedingungen(bereichsWurzel, auftrag);
      if (!ziel.ok) return ziel;
      const ersetzt = optionen && optionen.ersetzt;
      const geplant = await plane(bereichsWurzel, ziel, auftrag, true, ersetzt);
      if (!geplant.ok) return geplant;
      const { bestand, plan } = geplant;
      const wirkung = await pruefeGegenPlan(bereichsWurzel, bestand, plan);
      const neuRegelwidrig = wirkung.zahl;
      return {
        ok: true,
        tabelle: ziel.name,
        kartei: plan.kartei,
        datensaetze: plan.datensaetze,
        geschriebeneDatensaetze: plan.geschriebeneDatensaetze,
        dateien: plan.dateien.map((dt) => path.relative(bereichsWurzel, dt.pfad)),
        vorgabeAngebot: plan.vorgabeAngebot,
        vorgaben: plan.vorgaben,
        neuRegelwidrig,
        beschreibung: plan.beschreibung,
        // 4T-002535: die Stellen des Umbenennens und die Zahl der Karteikarten.
        ...(plan.nachziehen
          ? {
              fundstellen: plan.nachziehen.fundstellen,
              moeglicheFundstellen: plan.nachziehen.moeglich,
              unlesbar: plan.nachziehen.unlesbar,
              karteikarten: plan.dateien.filter((dt) => dt.rolle === 'karte').length,
            }
          : {}),
        // 4T-002536 (F7 A): Feld, Typen, entfallende Angaben und die Zahlen.
        ...(plan.typWechsel
          ? {
              typWechsel: {
                ...plan.typWechsel,
                ...zaehleUngueltige(wirkung.befunde.nachher, plan.typWechsel.feld),
              },
            }
          : {}),
        // 4T-002537 (F8 B, S5): Feld, Zahl der gefüllten Werte, Wegfall von
        // Schlüssel und Anzeige-Form und die entfallenden Angaben der Definition.
        ...(plan.loeschen ? { loeschen: plan.loeschen } : {}),
        // 4T-002538 (F9 A): das Feld der Pflicht-Angabe; die Zahl ist `neuRegelwidrig`.
        ...(plan.pflicht ? { pflicht: plan.pflicht } : {}),
        // 4T-002539 (E-D): der geplante Text der Tabellen-Datei für den Vergleich
        // mit dem Editor; nur auf dem Text-Weg, der Kanal gibt ihn nicht weiter.
        ...(ersetzt ? { kopfText: kopfTextVon(plan) } : {}),
      };
    } catch (err) {
      return abgewiesen(SCHEMA_CODES.unerwartet, { grund: alsText(err) });
    }
  }

  // Hält jemand (auch dieser Prozess) eine Datensatz-Sperre der Tabelle?
  async function datensatzSperre(bereichsWurzel, tabelle) {
    const eigene = loeseGegenstand(bereichsWurzel, { art: ART_CHANGE_LOG, tabelle });
    const liste = await verwaltung.lebendeSperren(bereichsWurzel);
    if (!liste.ok) return abgewiesen(SCHEMA_CODES.gesperrt, { grund: liste.code });
    for (const sperre of liste.sperren) {
      if (!sperre.gegenstand || sperre.gegenstand.art !== ART_DATENSATZ) continue;
      const g = loeseGegenstand(bereichsWurzel, sperre.gegenstand);
      if (!g.ok || !eigene.ok || g.schluessel !== eigene.schluessel) continue;
      const { benutzer, rechner, zeitpunkt } = sperre.konflikt || {};
      return abgewiesen(SCHEMA_CODES.datensatzGesperrt, {
        kennung: g.kennung || null,
        konflikt: {
          benutzer: benutzer || null,
          rechner: rechner || null,
          zeitpunkt: zeitpunkt || null,
        },
      });
    }
    return null;
  }

  // Ein liegengebliebener Auftrag, der diese Tabelle nennt, hält den neuen auf
  // (Muster der Schreib-Schnittstelle, B4).
  async function pruefeHaengende(bereichsWurzel, ziel) {
    const lauf = await d.wiederanlauf.raeumeAuf(bereichsWurzel, {
      verzeichnisse: [path.dirname(ziel.pfad)],
    });
    if (!lauf || lauf.ok !== true)
      return abgewiesen(SCHEMA_CODES.unerwartet, { grund: lauf && lauf.code });
    const schluessel = pathCompareKey(ziel.pfad);
    for (const ergebnis of lauf.ergebnisse || []) {
      if (!haengtNoch(ergebnis)) continue;
      const betroffen = (ergebnis.tabellen || []).some(
        (t) => pathCompareKey(path.resolve(bereichsWurzel, t)) === schluessel,
      );
      if (betroffen) return abgewiesen(SCHEMA_CODES.haengt, { vorgang: ergebnis.vorgang });
    }
    return null;
  }

  async function bereiteVor(bereichsWurzel, ziel, auftrag, optionen) {
    const ersetzt = optionen && optionen.ersetzt;
    const gesperrt = await datensatzSperre(bereichsWurzel, ziel.tabelle);
    if (gesperrt !== null) return gesperrt;
    const geplant = await plane(bereichsWurzel, ziel, auftrag, false, ersetzt);
    if (!geplant.ok) return geplant;
    const { plan } = geplant;
    // 4T-002536, 4T-002538: Die Zahlen werden unter der Sperre neu gezählt, mit
    // derselben Zählung wie in der Vorschau.
    const wirkung =
      plan.typWechsel || plan.pflicht
        ? await pruefeGegenPlan(bereichsWurzel, geplant.bestand, plan)
        : null;
    const ungueltig = plan.typWechsel
      ? zaehleUngueltige(wirkung.befunde.nachher, plan.typWechsel.feld).ungueltig
      : undefined;
    const regelwidrig = plan.pflicht ? wirkung.zahl : undefined;
    const kopf = plan.dateien.find((dt) => dt.rolle === 'kopf');
    // 4T-002540 (F10 A, S7): Die Naht trägt den Schritt in den neuen Text der
    // Tabellen-Datei ein und nennt seine Nummer für den Beleg. Eine Naht, die nur
    // Text liefert, trägt keine Nummer; eine Abweisung hält den Auftrag an, bevor
    // etwas geschrieben ist.
    let schritt;
    if (trageSchrittEin !== null && kopf) {
      const eingetragen = trageSchrittEin(kopf.neu, plan.beschreibung);
      if (typeof eingetragen === 'string') kopf.neu = eingetragen;
      else if (eingetragen && eingetragen.ok === true) {
        kopf.neu = eingetragen.text;
        schritt = eingetragen.schritt;
      } else return abgewiesen((eingetragen && eingetragen.code) || SCHEMA_CODES.unerwartet);
    }
    // 4T-002539 (E-D): Der Stand, der die ersetzte Datei gleich trägt, gilt als
    // eigener Schreibvorgang; sonst meldete die Beobachtung des Editors ihn als
    // fremde Änderung an einem noch geänderten Reiter.
    if (kopf && typeof ersetzt === 'string' && optionen && typeof optionen.merke === 'function')
      optionen.merke(kopf.pfad, kopf.neu);
    const gezogen = await ziehe(bereichsWurzel);
    if (!gezogen.ok) return abgewiesen(SCHEMA_CODES.vorgangFehlt, { grund: gezogen.code });
    const zeitpunkt = jetzt();
    const wer = herkunft();
    const text = belegText(plan, {
      vorgang: gezogen.vorgang,
      zeitpunkt,
      wer,
      ungueltig,
      regelwidrig,
      schritt,
    });
    return {
      ok: true,
      vorgang: gezogen.vorgang,
      zeitpunkt,
      herkunft: wer,
      plan: {
        dateien: plan.dateien.map((dt) => ({
          pfad: dt.pfad,
          tabelle: ziel.tabelle,
          gelesen: dt.gelesen,
          neu: dt.neu,
        })),
        belege: [
          {
            tabelle: ziel.tabelle,
            tabellenPfad: ziel.pfad,
            text,
            angaben: { vorgang: gezogen.vorgang, id: null },
          },
        ],
      },
      ergebnis: {
        datensaetze: plan.datensaetze,
        geschriebeneDatensaetze: plan.geschriebeneDatensaetze,
        vorgaben: plan.vorgaben,
        beschreibung: plan.beschreibung,
        ...(ungueltig !== undefined ? { ungueltig } : {}),
        ...(plan.loeschen ? { entfernt: plan.loeschen.werte } : {}),
        ...(regelwidrig !== undefined ? { regelwidrig } : {}),
        ...(schritt !== undefined ? { schritt } : {}),
      },
    };
  }

  /**
   * Führt einen Schema-Auftrag aus, ganz oder gar nicht.
   *
   * @param {string} bereichsWurzel Wurzel des Bereichs.
   * @param {{tabelle: string, schritt: object, vorgabeUebernehmen?: boolean}} auftrag
   * @returns {Promise<object>} `{ok: true, vorgang, dateien, datensaetze, vorgaben,
   *   beschreibung}`, dazu `sperrenNichtZurueck: {grund}`, wenn die Sperren nach
   *   dem Schreiben nicht zurückgegeben werden konnten (4T-002853), oder eine
   *   Abweisung.
   */
  async function fuehreAus(bereichsWurzel, auftrag, optionen = {}) {
    try {
      const ziel = await vorbedingungen(bereichsWurzel, auftrag);
      if (!ziel.ok) return ziel;
      return await unterSperren(bereichsWurzel, ziel, () =>
        bereiteVor(bereichsWurzel, ziel, auftrag, optionen),
      );
    } catch (err) {
      return abgewiesen(SCHEMA_CODES.unerwartet, { grund: alsText(err) });
    }
  }

  // Liegengebliebene Aufträge, Sperren der Definition und der Beleg-Datei (mit
  // Warten an der zweiten), dann die Klammer; dieselbe Folge für beide Wege.
  async function unterSperren(bereichsWurzel, ziel, vorbereiten) {
    const haengt = await pruefeHaengende(bereichsWurzel, ziel);
    if (haengt !== null) return haengt;
    const sperren = [
      { art: ART_DEFINITION, tabelle: ziel.tabelle },
      { art: ART_CHANGE_LOG, tabelle: ziel.tabelle },
    ];
    return klammerMitWarten(bereichsWurzel, sperren, vorbereiten);
  }

  // 4T-002773 (Etappe 4, E9): die Klammer unter einer beliebigen Sperr-Liste.
  // Gewartet wird in den Abständen `warteAbstaende`, solange allein eine Sperre
  // der Beleg-Datei nicht genommen ist; herausgelöst aus `unterSperren`, ohne
  // Änderung des Verhaltens, damit ein Auftrag über mehrere Tabellen dieselbe
  // Folge nimmt.
  async function klammerMitWarten(bereichsWurzel, sperren, vorbereiten) {
    let ergebnis;
    for (let versuch = 0; ; versuch += 1) {
      ergebnis = await d.absichtsProtokoll.fuehreAuftragDurch({
        bereichsWurzel,
        sperren,
        vorbereiten,
      });
      const anBeleg =
        ergebnis &&
        ergebnis.nichtGenommen === true &&
        ergebnis.gegenstand &&
        ergebnis.gegenstand.art === ART_CHANGE_LOG;
      if (!anBeleg || versuch >= warteAbstaende.length) break;
      await schlafe(warteAbstaende[versuch]);
    }
    if (ergebnis && ergebnis.nichtGenommen === true)
      return abgewiesen(SCHEMA_CODES.gesperrt, {
        gegenstand: ergebnis.gegenstand || null,
        konflikt: ergebnis.konflikt || null,
      });
    if (!ergebnis || ergebnis.ok !== true) return ergebnis || abgewiesen(SCHEMA_CODES.unerwartet);
    return {
      ok: true,
      vorgang: ergebnis.vorgang,
      dateien: ergebnis.dateien,
      ...ergebnis.ergebnis,
      // 4T-002853 (Review, Befund 1): der Hinweis der Klammer, wie beim
      // Datensatz-Auftrag.
      ...(ergebnis.sperrenNichtZurueck
        ? { sperrenNichtZurueck: ergebnis.sperrenNichtZurueck }
        : {}),
    };
  }

  // 4T-002541 (M3, M6): Vorbereitung eines Mehr-Schritt-Plans unter den Sperren.
  // Der Planer bekommt den frisch gelesenen Bestand und liefert die neuen Texte je
  // Datei und je Schritt dessen Plan; daraus entstehen ein Vorgang und je Schritt
  // ein Definitions-Beleg, alle unter derselben Marke.
  async function bereiteSchritteVor(bereichsWurzel, ziel, plane) {
    const gesperrt = await datensatzSperre(bereichsWurzel, ziel.tabelle);
    if (gesperrt !== null) return gesperrt;
    const bestand = await leseTabellenBestand(fsp, ziel.pfad, ziel.tabelle);
    if (!bestand.ok) return abweisungZu(bestand.lage, ziel.tabelle, SCHEMA_CODES);
    const geplant = await plane(bestand, {
      sicht: sichtDes(bereichsWurzel),
      zaehle: (vorher, plan) => pruefeGegenPlan(bereichsWurzel, vorher, plan),
    });
    if (!geplant || geplant.ok !== true) return geplant || abgewiesen(SCHEMA_CODES.unerwartet);
    // Nichts zu tun: keine Marke, kein Vorgang (die Klammer verlangt sonst einen).
    if (geplant.dateien.length === 0)
      return { ok: false, code: NICHTS, ergebnis: geplant.ergebnis };
    const offen = geplant.dateien.map((dt) => dt.pfad).filter((p) => ungespeichert(p) === true);
    if (offen.length > 0) return abgewiesen(SCHEMA_CODES.ungespeichert, { dateien: offen });
    const gezogen = await ziehe(bereichsWurzel);
    if (!gezogen.ok) return abgewiesen(SCHEMA_CODES.vorgangFehlt, { grund: gezogen.code });
    const zeitpunkt = jetzt();
    const wer = herkunft();
    const angaben = { vorgang: gezogen.vorgang, id: null };
    // 4T-002638 (Schritt 7): Zusätzliche Beleg-Einträge des Planers, etwa der
    // Übertrag der Belege beim Wechsel der Ablage-Form, stehen vor den
    // Definitions-Belegen, damit die älteren Belege in der Datei vorn stehen.
    const belege = [];
    if (Array.isArray(geplant.belege)) for (const eintrag of geplant.belege) belege.push(eintrag);
    for (const s of geplant.schritte)
      belege.push({
        tabelle: ziel.tabelle,
        tabellenPfad: ziel.pfad,
        text: belegText(s.plan, { ...s, vorgang: gezogen.vorgang, zeitpunkt, wer }),
        angaben: { ...angaben },
      });
    return {
      ok: true,
      vorgang: gezogen.vorgang,
      zeitpunkt,
      herkunft: wer,
      plan: {
        dateien: geplant.dateien.map((dt) => ({ ...dt, tabelle: ziel.tabelle })),
        belege,
      },
      ergebnis: geplant.ergebnis,
    };
  }

  /**
   * 4T-002541 (M3): Führt einen fertig zu planenden Mehr-Schritt-Auftrag aus, ganz
   * oder gar nicht, mit denselben Vorbedingungen, Sperren und Abweisungen wie
   * `fuehreAus`. Ohne Aufrufer im Programm; genutzt vom Migrations-Weg.
   *
   * @param {string} bereichsWurzel Wurzel des Bereichs.
   * @param {{tabelle: string, plane: Function}} auftrag `plane(bestand, hilfen)`
   *   liefert `{ok: true, dateien: Array<{pfad, gelesen, neu, rolle}>, schritte:
   *   Array<{plan, schritt, ungueltig?, regelwidrig?}>, ergebnis, belege?}` oder eine
   *   Abweisung; `hilfen` trägt `sicht` und `zaehle(bestand, plan)`. 4T-002638:
   *   `belege` sind zusätzliche Einträge in der Gestalt von `plan.belege` der Klammer.
   * @returns {Promise<object>} `{ok: true, vorgang, dateien, ...ergebnis}`; ohne
   *   Änderung `vorgang: null` und `dateien: []`; sonst eine Abweisung.
   */
  async function fuehreSchritteAus(bereichsWurzel, auftrag) {
    try {
      const ziel = await vorbedingungen(bereichsWurzel, auftrag, true);
      if (!ziel.ok) return ziel;
      const ergebnis = await unterSperren(bereichsWurzel, ziel, () =>
        bereiteSchritteVor(bereichsWurzel, ziel, auftrag.plane),
      );
      if (ergebnis && ergebnis.code === NICHTS)
        return { ok: true, vorgang: null, dateien: [], ...ergebnis.ergebnis };
      return ergebnis;
    } catch (err) {
      return abgewiesen(SCHEMA_CODES.unerwartet, { grund: alsText(err) });
    }
  }

  /**
   * 4T-002638 (F9 A): Die Vorbedingungen eines Auftrags an eine Tabelle ohne
   * Planung, Sperre und Schreiben, für die Vorschau eines eigenen Wegs auf
   * `fuehreSchritteAus`: Tor, Form, Bereich, Erlaubnis «Definition ändern» und
   * ungespeicherte Änderungen der Tabellen-Datei, mit denselben Abweisungen.
   *
   * @param {string} bereichsWurzel Wurzel des Bereichs.
   * @param {string} tabelle Pfad der Tabellen-Datei, relativ oder absolut.
   * @returns {Promise<{ok: true, tabelle: string, pfad: string, name: string}|object>}
   */
  async function vorpruefung(bereichsWurzel, tabelle) {
    try {
      const ziel = await vorbedingungen(bereichsWurzel, { tabelle, plane: () => null }, true);
      if (!ziel.ok) return ziel;
      if (ungespeichert(ziel.pfad) === true)
        return abgewiesen(SCHEMA_CODES.ungespeichert, { dateien: [ziel.pfad] });
      return ziel;
    } catch (err) {
      return abgewiesen(SCHEMA_CODES.unerwartet, { grund: alsText(err) });
    }
  }

  // 4T-002773 (Etappe 4, E9): die Nähte für einen Auftrag über mehrere Tabellen
  // (Aktualisierung eines Pakets), herausgereicht statt verdoppelt: Tor,
  // Vorbedingungen je Tabelle, die Prüfungen je Tabelle, die Vorgangs-Kennung
  // und die Klammer mit Warten an der Beleg-Sperre.
  const naht = Object.freeze({
    aktiv: () => tor() === true,
    vorbedingungen: (wurzel, tabelle) =>
      vorbedingungen(wurzel, { tabelle, plane: () => null }, true),
    datensatzSperre,
    pruefeHaengende,
    sichtDes,
    pruefeGegenPlan,
    offen: (pfade) => pfade.filter((p) => ungespeichert(p) === true),
    vorgang: ziehe,
    // 4T-002929 (E3): der Zähler über die Kennungen mitgebrachter Belege, wie beim Einlesen.
    hebe: (wurzel, mindestens) =>
      hebeVorgangMindestensAuf(wurzel, mindestens, {
        mitSperre: verwaltung.zaehlerSperreFuer(wurzel),
        fsp,
      }),
    jetzt,
    herkunft,
    fsp,
    klammerMitWarten,
  });

  return { vorschau, fuehreAus, fuehreSchritteAus, vorpruefung, naht };
}

module.exports = { SCHEMA_CODES, OPERATION_DEFINIEREN, belegText, erzeugeSchemaAuftrag };
