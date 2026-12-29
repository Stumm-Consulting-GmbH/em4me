// 4T-002638 (Epic 3E-000268, Story 4S-001209, F9 A, S6, Schritte 2 bis 4): Der
// Wechsel der Ablage-Form einer Tabelle, Vorschau und Ausführung.
//
// **Kein zweiter Mechanismus.** Erlaubnis «Definition ändern», Sperre der
// Definition und der Beleg-Datei, Prüfung auf ungespeicherte Änderungen,
// Absichts-Protokoll und Definitions-Beleg kommen aus dem Schema-Auftrag des
// ersten Zug-Mitglieds: Die Ausführung ist ein Auftrag über `fuehreSchritteAus`,
// die Vorschau prüft dieselben Vorbedingungen über `vorpruefung`. Ein eigener
// Schreibweg entsteht nicht.
//
// **Was geschrieben wird.** Allein die Angabe `storage` im Dateikopf der
// Tabellen-Datei, zeilenweise wie die übrigen Handgriffe des geführten Wegs,
// dazu genau ein Definitions-Beleg mit demselben Eintrag, den das Speichern im
// Editor für dieselbe Änderung schreibt (`definitionsEintraege`). Datensätze
// bewegt der Wechsel nicht. In der Richtung Kartei nach Tabelle überträgt er im
// selben Auftrag die Belege der Karteikarten in die Beleg-Datei der Tabelle
// (`planeBelegUebertragung`, Schritt 7); die Karteikarten bleiben liegen.
//
// **Kein Schema-Schritt** (Schritt 4): Ein Schritt, der beim Empfänger einer
// Kopie die Form wechselt, ohne Daten zu bewegen, machte dort den Bestand
// unsichtbar. Der Schema-Stand bleibt unverändert, weil `fuehreSchritteAus` den
// Eintrag eines Schritts nicht selbst vornimmt.
//
// **Gilt die Vorschau noch?** Unter den Sperren wird mit derselben Zählung
// (`storage-form-count.js`) neu gezählt; weicht die Signatur von der gezeigten
// ab, ist nichts geschrieben, und die Antwort trägt die neuen Zahlen.
//
// Ohne Electron-Bezug; Schema-Auftrag, Sicht und Dateizugriff kommen als Nähte.
'use strict';

const { frischerDateizugriff } = require('../documents/frisch-lesen.js');
const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const {
  parseTableDefinition,
  istKarteiForm,
  istReservierterFeldName,
} = require('../../shared/database/table-definition.js');
const { DB_TABLE_KEY } = require('../../shared/database/behaelter.js');
const { abweisungZu, leseTabellenBestand } = require('./record-auftrag-bestand.js');
const { teilFehltLage } = require('./record-auftrag-teile.js');
const { definitionsEintraege, ANGABE_PRAEFIX } = require('./definitions-beleg.js');
const { RICHTUNGEN, zaehleAblageFormWechsel } = require('./storage-form-count.js');

const STORAGE_ANGABE = 'storage';
const ZIEL_WERT = Object.freeze({
  [RICHTUNGEN.zuTabelle]: 'table',
  [RICHTUNGEN.zuKartei]: 'cards',
});

// Sprachneutrale Codes; die übrigen Abweisungen sind die des Schema-Auftrags.
const WECHSEL_CODES = Object.freeze({
  erweiterungAus: 'schemaErweiterungAus',
  form: 'schemaAuftragUngueltig',
  tabelleUnbekannt: 'schemaTabelleUnbekannt',
  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 117).
  teilPasstNicht: 'schemaTeilPasstNicht',
  // 4T-003494.
  teilFehlt: 'schemaTeilFehlt',
  veraltet: 'ablageFormVorschauVeraltet',
  nichtSchreibbar: 'ablageFormNichtSchreibbar',
  belege: 'ablageFormBelegeNichtLesbar',
  feldReserviert: 'ablageFormFeldReserviert',
  unerwartet: 'schemaUnerwartet',
});

const BOM = new RegExp('^' + String.fromCharCode(0xfeff));

function ohneWagen(zeile) {
  return zeile.endsWith('\r') ? zeile.slice(0, -1) : zeile;
}

// Nachtrag vom 2026-12-23 (Regel aus Antwort 111 Punkt 3 «kein Erfolg ohne
// eingetragene Datensätze»): Der Wechsel bewegt keine Datensätze, sie folgen über das Ausgeben
// und Einlesen als CSV. Beides weist eine Tabelle ab, deren Feld wie die
// Kennungs-Spalte heißt (`csvKennungsSpalteBelegt`). Ein Wechsel ließe ihre
// Datensätze deshalb in der alten Form zurück; er wird unter derselben Bedingung
// abgewiesen, bevor etwas geschrieben ist.
function weiseReserviertesFeldAb(bestand) {
  const feld = bestand.fields.find((f) => istReservierterFeldName(f.name));
  return feld ? { ok: false, code: WECHSEL_CODES.feldReserviert, feld: feld.name } : null;
}

function alsText(fehler) {
  return fehler && fehler.message ? fehler.message : String(fehler);
}

/**
 * Setzt die Angabe der Ablage-Form im Behälter `db-table` des Dateikopfs,
 * zeilenweise. Fehlt die Angabe, kommt sie als erste Zeile des Behälters hinzu.
 * Gegenprobe am Parser: Danach ist genau diese Angabe geändert, und die Tabelle
 * liest sich in der Ziel-Form.
 *
 * @param {string} text Text der Tabellen-Datei.
 * @param {'table'|'cards'} wert Die neue Ablage-Form.
 * @returns {{ok: true, text: string}|{ok: false, code: string}}
 */
function setzeAblageFormImText(text, wert) {
  const nicht = { ok: false, code: WECHSEL_CODES.nichtSchreibbar };
  const quelle = String(text);
  const zeilen = quelle.split('\n');
  if (zeilen.length === 0 || ohneWagen(zeilen[0]).replace(BOM, '') !== '---') return nicht;
  let ende = -1;
  for (let i = 1; i < zeilen.length; i++)
    if (ohneWagen(zeilen[i]) === '---') {
      ende = i;
      break;
    }
  const behaelter = zeilen.findIndex(
    (z, i) => i < ende && new RegExp(`^${DB_TABLE_KEY}:\\s*(#.*)?$`).test(ohneWagen(z)),
  );
  if (ende < 0 || behaelter < 0) return nicht;
  let einzug = null;
  let stelle = -1;
  for (let i = behaelter + 1; i < ende; i++) {
    const z = ohneWagen(zeilen[i]);
    if (z.trim() === '') continue;
    if (!/^[ \t]/.test(z)) break;
    const eigener = /^[ \t]*/.exec(z)[0];
    if (einzug === null) einzug = eigener;
    if (eigener === einzug && new RegExp(`^\\s*${STORAGE_ANGABE}\\s*:`).test(z)) {
      stelle = i;
      break;
    }
  }
  if (einzug === null) return nicht;
  if (stelle >= 0) {
    const cr = zeilen[stelle].endsWith('\r') ? '\r' : '';
    zeilen[stelle] = `${einzug}${STORAGE_ANGABE}: ${wert}${cr}`;
  } else {
    const cr = zeilen[behaelter].endsWith('\r') ? '\r' : '';
    zeilen.splice(behaelter + 1, 0, `${einzug}${STORAGE_ANGABE}: ${wert}${cr}`);
  }
  const neu = zeilen.join('\n');
  const eintraege = definitionsEintraege(quelle, neu);
  const kopf = extractFrontmatter(neu);
  if (
    eintraege.length !== 1 ||
    eintraege[0].name !== `${ANGABE_PRAEFIX}${STORAGE_ANGABE}` ||
    kopf.parseError ||
    istKarteiForm(parseTableDefinition(kopf.data)) !== (wert === 'cards')
  )
    return nicht;
  return { ok: true, text: neu };
}

/**
 * Erzeugt Vorschau und Ausführung des Wechsels.
 *
 * @param {object} deps
 * @param {{vorpruefung: Function, fuehreSchritteAus: Function}} deps.schemaAuftrag
 *   **Pflicht.** Der Schema-Auftrag des geführten Wegs.
 * @param {(wurzel: string) => {status: string, sicht?: object}} [deps.tabellenSicht]
 *   Sicht des Bereichs, gespeicherter Stand; ohne sie bleiben die Zahlen des
 *   Index ohne Wert.
 * @param {object} [deps.fsp] Dateizugriff.
 * @returns {{vorschau: Function, fuehreAus: Function}}
 */
function erzeugeAblageFormWechsel(deps) {
  const d = deps && typeof deps === 'object' ? deps : {};
  const auftrag = d.schemaAuftrag;
  if (
    !auftrag ||
    typeof auftrag.vorpruefung !== 'function' ||
    typeof auftrag.fuehreSchritteAus !== 'function'
  )
    throw new TypeError('erzeugeAblageFormWechsel: schemaAuftrag ist Pflicht');
  const fsp = d.fsp || frischerDateizugriff;
  const sichtDes = (antwort) =>
    antwort && antwort.status === 'ready' && antwort.sicht ? antwort.sicht : null;

  async function zaehle(bestand, sicht) {
    const gezaehlt = await zaehleAblageFormWechsel({ bestand, sicht, fsp });
    if (!gezaehlt.ok) return { ok: false, code: WECHSEL_CODES.belege };
    return gezaehlt;
  }

  /**
   * Die Vorschau; sie schreibt nichts und nimmt keine Sperre.
   *
   * @param {string} bereichsWurzel Wurzel des Bereichs.
   * @param {string} tabelle Pfad der Tabellen-Datei.
   * @returns {Promise<object>} `{ok: true, tabelle, richtung, datensaetze, verluste,
   *   belegeKarteikarten, belege, signatur}` oder eine Abweisung `{ok: false, code}`,
   *   beim reservierten Feld-Namen mit `feld`.
   */
  async function vorschau(bereichsWurzel, tabelle) {
    try {
      const ziel = await auftrag.vorpruefung(bereichsWurzel, tabelle);
      if (!ziel.ok) return ziel;
      const bestand = await leseTabellenBestand(fsp, ziel.pfad, ziel.tabelle);
      if (!bestand.ok) return abweisungZu(bestand.lage, ziel.tabelle, WECHSEL_CODES);
      const unvollstaendig = teilFehltLage(bestand);
      if (unvollstaendig !== null) return abweisungZu(unvollstaendig, ziel.tabelle, WECHSEL_CODES);
      const reserviert = weiseReserviertesFeldAb(bestand);
      if (reserviert) return reserviert;
      const kopf = bestand.dateien.find((datei) => datei.kopf);
      const gezaehlt = await zaehle(
        bestand,
        sichtDes(typeof d.tabellenSicht === 'function' ? d.tabellenSicht(bereichsWurzel) : null),
      );
      if (!gezaehlt.ok) return gezaehlt;
      const probe = setzeAblageFormImText(kopf.text, ZIEL_WERT[gezaehlt.zahlen.richtung]);
      if (!probe.ok) return probe;
      return { ok: true, tabelle: ziel.name, ...gezaehlt.zahlen, signatur: gezaehlt.signatur };
    } catch (err) {
      return { ok: false, code: WECHSEL_CODES.unerwartet, grund: alsText(err) };
    }
  }

  /**
   * Die Ausführung, ganz oder gar nicht, unter den Sperren des Schema-Auftrags.
   *
   * @param {string} bereichsWurzel Wurzel des Bereichs.
   * @param {{tabelle: string, signatur: string}} angaben Die Tabelle und die
   *   Signatur der gezeigten Vorschau.
   * @returns {Promise<object>} `{ok: true, vorgang, dateien, richtung, datensaetze,
   *   belegeKarteikarten, belege}`; bei veralteter Vorschau `{ok: false, code:
   *   'ablageFormVorschauVeraltet', vorschau}` mit den neuen Zahlen; sonst eine
   *   Abweisung des Schema-Auftrags.
   */
  async function fuehreAus(bereichsWurzel, angaben) {
    const a = angaben && typeof angaben === 'object' ? angaben : {};
    if (typeof a.tabelle !== 'string' || typeof a.signatur !== 'string' || a.signatur === '')
      return { ok: false, code: WECHSEL_CODES.form };
    try {
      return await auftrag.fuehreSchritteAus(bereichsWurzel, {
        tabelle: a.tabelle,
        plane: async (bestand, hilfen) => {
          // Auch hier, damit ein Aufruf ohne Vorschau nicht durchkommt.
          const reserviert = weiseReserviertesFeldAb(bestand);
          if (reserviert) return reserviert;
          const gezaehlt = await zaehle(bestand, sichtDes(hilfen && hilfen.sicht));
          if (!gezaehlt.ok) return gezaehlt;
          if (gezaehlt.signatur !== a.signatur)
            return {
              ok: false,
              code: WECHSEL_CODES.veraltet,
              vorschau: { ...gezaehlt.zahlen, signatur: gezaehlt.signatur },
            };
          const kopf = bestand.dateien.find((datei) => datei.kopf);
          const neu = setzeAblageFormImText(kopf.text, ZIEL_WERT[gezaehlt.zahlen.richtung]);
          if (!neu.ok) return neu;
          const eintraege = definitionsEintraege(kopf.text, neu.text);
          return {
            ok: true,
            dateien: [{ pfad: kopf.pfad, gelesen: kopf.text, neu: neu.text, rolle: 'kopf' }],
            schritte: [{ plan: { eintraege, geschriebeneDatensaetze: 0 } }],
            belege: gezaehlt.uebertrag ? gezaehlt.uebertrag.belege : [],
            ergebnis: {
              richtung: gezaehlt.zahlen.richtung,
              datensaetze: gezaehlt.zahlen.datensaetze,
              belegeKarteikarten: gezaehlt.zahlen.belegeKarteikarten,
              belege: gezaehlt.zahlen.belege,
            },
          };
        },
      });
    } catch (err) {
      return { ok: false, code: WECHSEL_CODES.unerwartet, grund: alsText(err) };
    }
  }

  return { vorschau, fuehreAus };
}

module.exports = { WECHSEL_CODES, setzeAblageFormImText, erzeugeAblageFormWechsel };
