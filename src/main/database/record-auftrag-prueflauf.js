// 4T-002635 (Epic 3E-000268, S4, S15): Die Prüf-Schritte eines Auftrags, EINMAL
// gebaut und von zwei Wegen gerufen: vom Auftrag der Schreib-Schnittstelle
// (`record-auftrag.js`) und von ihrem Prüf-Lauf.
//
// **Warum die Schritte hier stehen und nicht im Kern-Modul.** Der Prüf-Lauf
// beantwortet die Frage «würde dieser Auftrag abgewiesen, und woran?», ohne
// etwas zu schreiben. Eine zweite Fassung der Prüfungen für ihn liefe der des
// Auftrags früher oder später davon, und die Vorschau eines Einlesens sagte dann
// etwas anderes, als das Anwenden tut. Deshalb gibt es die Schritte nur hier:
// Annahme (Tor, Wurzel, Form), die Prüfungen vor der Sperre (Definitionen, Werte
// einer Karteikarte, Typ und Pflicht) und die Prüfungen des Vorbereitens bis vor
// das Ziehen der Vorgangs-Kennung (Definitions-Sperre, Bestand, Kennungen,
// Ziel-Dateien der Kartei, vorgefundener Stand, Pflicht am Ergebnis, Prüf-Naht).
//
// **Was der Prüf-Lauf anders macht, ist allein der Rahmen** (S15): Er nimmt keine
// Sperre, ruft die Klammer des Absichts-Protokolls nicht, zieht keinen Vorgang
// und schreibt nichts. Den Bestand liest er deshalb ohne Sperre; die Zusage
// «frisch unter der Sperre gelesen» gilt allein für das Anwenden, das dieselben
// Schritte unter der Sperre erneut fährt. Die Kennungen neuer Datensätze
// vergibt `loeseSchritte` allein im Speicher; verbraucht wird keine.
//
// **Den Blick auf hängende Aufträge fährt der Prüf-Lauf nicht.** Der
// Wiederanlauf, der ihn trägt, räumt ein liegendes Protokoll unter seiner
// Aufräum-Sperre auf und entsorgt verwaiste Schattenkopien; beides schreibt.
// Ein hängender Auftrag zeigt sich deshalb erst beim Anwenden.
'use strict';

const { LAGEN, befund, pruefeAuftragForm, pruefeWerte } = require('./record-auftrag-pruefung.js');
const {
  loeseTabelle,
  leseDefinition,
  leseTabellenBestand,
} = require('./record-auftrag-bestand.js');
// 4T-003494: das Anhalten, wenn einer geteilten Tabelle eine Datei fehlt.
const { anhaltendeAnweisungen } = require('./record-auftrag-teile.js');
const { loeseSchritte, pruefeAmStand } = require('./record-auftrag-plan.js');
// 4T-001926 (Epic 3E-000256, B3): die Ersetzungen der Prüf-Naht anwenden.
const { wendeErsetzungenAn } = require('./record-regeln.js');
// 4T-002389 (Epic 3E-000265): das zweite Schreib-Ziel, die Datei einer Karteikarte.
const { ergaenzeKarteiWerte, loeseKarteiZiele } = require('./record-auftrag-kartei.js');
// 4T-002534 (S2): keine Datensatz-Aufträge, solange die Definition gesperrt ist.
const { definitionGesperrt } = require('./record-auftrag-definition.js');

// Das Ergebnis eines abgewiesenen Auftrags. Der führende Code steht oben, damit
// ein Aufrufer ohne Durchsehen der Liste weiß, woran es lag; die Liste ordnet
// jeden Befund seiner Position im Auftrag zu (AK11).
function abgewiesen(lagen) {
  return { ok: false, code: lagen[0].code, error: lagen[0].error, lagen };
}

function abgewiesenMit(code, mehr) {
  return abgewiesen([befund(code, mehr)]);
}

function alsText(fehler) {
  return fehler && fehler.message ? fehler.message : String(fehler);
}

/**
 * Erzeugt die Prüf-Schritte eines Auftrags.
 *
 * @param {object} deps Nähte, dieselben wie die der Schreib-Schnittstelle.
 * @param {() => boolean} deps.torZu Ob die Erweiterung «database» aus ist.
 * @param {object} deps.fsp Dateizugriff.
 * @param {object} deps.sperrVerwaltung Die Sperr-Verwaltung; gefragt wird allein
 *   `lebendeSperren`, genommen wird nichts.
 * @param {Function|null} deps.pruefNaht Die Prüf-Naht oder `null`.
 * @param {(kontext: object) => {befunde: Array<object>, abweichungen: Map}} deps.pruefeStand
 *   Die Einhak-Stelle «Stand prüfen» der Schnittstelle.
 * @returns {{nimmAn: Function, pruefeVorSperre: Function, pruefeVorbereitung: Function,
 *   pruefeOhneSperre: Function}}
 */
function erzeugeAuftragsPruefung({ torZu, fsp, sperrVerwaltung, pruefNaht, pruefeStand }) {
  // Tor, Wurzel und Form: `{ok: true, anweisungen}` oder die Abweisung.
  function nimmAn(bereichsWurzel, auftrag) {
    if (torZu()) return abgewiesenMit(LAGEN.erweiterungAus);
    if (typeof bereichsWurzel !== 'string' || bereichsWurzel === '')
      return abgewiesenMit(LAGEN.wurzelFehlt);
    const form = pruefeAuftragForm(auftrag);
    if (!form.ok) return abgewiesen(form.lagen);
    return { ok: true, anweisungen: form.anweisungen };
  }

  // Die Tabellen eines Auftrags auflösen und ihre Definition lesen — vor dem
  // Nehmen der Sperren, weil Typ- und Pflicht-Prüfung nach B2 davor laufen und
  // dafür nur Auftrag und Definition brauchen.
  async function leseDefinitionen(bereichsWurzel, anweisungen) {
    const definitionen = new Map();
    const gescheitert = new Set();
    const lagen = [];
    for (const anweisung of anweisungen) {
      const tabelle = anweisung.tabelle;
      if (definitionen.has(tabelle) || gescheitert.has(tabelle)) continue;
      const aufgeloest = loeseTabelle(bereichsWurzel, tabelle);
      if (!aufgeloest.ok) {
        gescheitert.add(tabelle);
        lagen.push({ ...aufgeloest.lage, position: anweisung.position });
        continue;
      }
      const gelesen = await leseDefinition(fsp, aufgeloest.pfad, tabelle);
      if (!gelesen.ok) {
        gescheitert.add(tabelle);
        lagen.push({ ...gelesen.lage, position: anweisung.position });
        continue;
      }
      definitionen.set(tabelle, gelesen);
    }
    return { lagen, definitionen };
  }

  // Der Bestand aller berührten Tabellen. Im Auftrag FRISCH unter der Sperre
  // gelesen (B3), im Prüf-Lauf ohne Sperre (S15).
  async function leseBestaende(bereichsWurzel, anweisungen) {
    const bestaende = new Map();
    for (const anweisung of anweisungen) {
      if (bestaende.has(anweisung.tabelle)) continue;
      const aufgeloest = loeseTabelle(bereichsWurzel, anweisung.tabelle);
      if (!aufgeloest.ok)
        return { ok: false, lagen: [{ ...aufgeloest.lage, position: anweisung.position }] };
      const gelesen = await leseTabellenBestand(fsp, aufgeloest.pfad, anweisung.tabelle);
      if (!gelesen.ok)
        return { ok: false, lagen: [{ ...gelesen.lage, position: anweisung.position }] };
      bestaende.set(anweisung.tabelle, gelesen);
    }
    return { ok: true, bestaende };
  }

  /**
   * Die Prüfungen vor der Sperre: Definitionen, Werte eines Kartei-Anlegens und
   * Typ und Pflicht nach Auftrag und Definition (E22.3, AK3). Hart und
   * vollständig: Bei irgendeinem Befund wird nichts geschrieben.
   *
   * @returns {Promise<object|null>} Die Abweisung oder `null`.
   */
  async function pruefeVorSperre(bereichsWurzel, anweisungen) {
    const definitionen = await leseDefinitionen(bereichsWurzel, anweisungen);
    if (definitionen.lagen.length > 0) return abgewiesen(definitionen.lagen);
    // 4T-002389: die Werte eines Anlegens in einer Kartei-Tabelle, vor Typ und Pflicht.
    const kartei = await ergaenzeKarteiWerte(
      anweisungen,
      definitionen.definitionen,
      bereichsWurzel,
      fsp,
    );
    if (kartei.length > 0) return abgewiesen(kartei);
    const befunde = pruefeWerte(anweisungen, definitionen.definitionen);
    if (befunde.length > 0) return abgewiesen(befunde);
    return null;
  }

  /**
   * Die Prüfungen des Vorbereitens bis vor das Ziehen der Vorgangs-Kennung.
   *
   * @param {string} bereichsWurzel Wurzelpfad des Bereichs.
   * @param {Array<object>} anweisungen Die angenommenen Anweisungen.
   * @param {{automatisch?: boolean}} [optionen] `automatisch` für den Auftrag
   *   eines Workflows (4T-003494): Er hält bei jeder fehlenden Datei an.
   * @returns {Promise<object>} Die Abweisung oder `{ok: true, bestaende,
   *   schritte, staende, abweichungen}` für den Schreib-Plan.
   */
  async function pruefeVorbereitung(bereichsWurzel, anweisungen, { automatisch = false } = {}) {
    // 4T-002534: im Auftrag unter der Sperre der Beleg-Datei, vor jedem Lesen.
    const definition = await definitionGesperrt(sperrVerwaltung, bereichsWurzel, anweisungen);
    if (definition !== null) return abgewiesen([definition]);
    const gelesen = await leseBestaende(bereichsWurzel, anweisungen);
    if (!gelesen.ok) return abgewiesen(gelesen.lagen);
    const bestaende = gelesen.bestaende;
    // 4T-003494: vor Kennungen und Stand-Vergleich. Ein Datensatz aus der
    // fehlenden Datei erschiene dort als gelöscht und ließe sich erzwingen.
    const angehalten = anhaltendeAnweisungen(anweisungen, bestaende, automatisch);
    if (angehalten.length > 0) return abgewiesen(angehalten);

    const aufgeloest = loeseSchritte(anweisungen, bestaende);
    if (!aufgeloest.ok) return abgewiesen(aufgeloest.lagen);
    const { schritte, staende } = aufgeloest;
    // 4T-002389: die Ziel-Dateien der Schritte in Kartei-Tabellen.
    const karteiZiele = await loeseKarteiZiele(schritte, bereichsWurzel, fsp);
    if (karteiZiele.length > 0) return abgewiesen(karteiZiele);

    // 4T-001822 (Epic 3E-000254, Nachschärfung): Der vorgefundene Stand wird
    // VOR der Pflicht-Angabe am Ergebnis geprüft. Hat jemand ein Pflicht-Feld
    // von Hand geleert, ist das zuerst eine Fremd-Änderung, über die der
    // Anwender entscheiden muss; in umgekehrter Reihenfolge erführe er nur
    // «Pflicht-Angabe fehlt» und nicht, dass die Datei anders ist als gelesen.
    // Nach einem Erzwingen prüft die Pflicht-Prüfung danach das Ergebnis, und
    // ein leer bleibendes Pflicht-Feld weist weiterhin ab (E22.6).
    const stand = pruefeStand({ schritte, bestaende });
    if (stand.befunde.length > 0) return abgewiesen(stand.befunde);

    // Die Pflicht-Angaben am RESULTIERENDEN Datensatz (E22.8): Sie brauchen den
    // vorgefundenen Stand und können deshalb erst hier laufen. 4T-002668: Davor
    // steht die Prüfung, dass der Auftrag nicht in das Feld der Kennung schreibt.
    const amErgebnis = pruefeAmStand(schritte);
    if (amErgebnis.length > 0) return abgewiesen(amErgebnis);

    if (pruefNaht !== null) {
      // 4T-001926 (Epic 3E-000256, B4): Die Bereichs-Wurzel reist mit, weil die
      // Regel-Module mit ihr die Tabellen-Sicht des Bereichs erfragen.
      const geprueft = await pruefNaht({ bereichsWurzel, anweisungen, schritte, bestaende });
      let befunde = geprueft && Array.isArray(geprueft.befunde) ? geprueft.befunde : [];
      // 4T-001926 (B3, AK4): Die Ersetzungen der Naht wirken auf die Werte vor
      // dem Schreib-Plan. Der Vergleich des vorgefundenen Stands ist bereits
      // gelaufen und bleibt unberührt; eine unzulässige Ersetzung weist ab wie
      // ein Befund der Naht, und dann wird keine angewendet.
      if (befunde.length === 0)
        befunde = wendeErsetzungenAn(anweisungen, geprueft && geprueft.ersetzungen);
      // Der Befund der Naht reist als Ganzes mit, unter dem Lage-Code dieser
      // Schnittstelle: Was die Naht gefunden hat, gehört ihr, und ein
      // Überschreiben ihres eigenen Codes nähme der Meldung ihren Gegenstand.
      if (befunde.length > 0)
        return abgewiesen(
          befunde.map((eintrag) => ({
            ...befund(LAGEN.pruefBefund, {
              position: eintrag && eintrag.position,
              tabelle: eintrag && eintrag.tabelle,
              id: eintrag && eintrag.id,
            }),
            naht: eintrag,
          })),
        );
    }
    return { ok: true, bestaende, schritte, staende, abweichungen: stand.abweichungen };
  }

  /**
   * Der Prüf-Lauf (S4, S15): derselbe Weg wie ein Auftrag bis vor das Ziehen
   * der Vorgangs-Kennung, ohne Sperre, ohne Klammer und ohne Schreiben. Wirft
   * nie; ein unerwarteter Bruch bekommt die Lage `auftragUnerwarteterFehler`.
   *
   * @param {string} bereichsWurzel Wurzelpfad des Bereichs.
   * @param {object} auftrag Derselbe Auftrag wie für `fuehreAuftragAus`.
   * @returns {Promise<object>} Die Abweisung `{ok: false, code, error, lagen}`
   *   oder `{ok: true, ohneBefund: true, lagen: []}`.
   */
  async function pruefeOhneSperre(bereichsWurzel, auftrag) {
    try {
      const angenommen = nimmAn(bereichsWurzel, auftrag);
      if (!angenommen.ok) return angenommen;
      const { anweisungen } = angenommen;
      const vorSperre = await pruefeVorSperre(bereichsWurzel, anweisungen);
      if (vorSperre !== null) return vorSperre;
      const vorbereitet = await pruefeVorbereitung(bereichsWurzel, anweisungen);
      if (!vorbereitet.ok) return vorbereitet;
      return { ok: true, ohneBefund: true, lagen: [] };
    } catch (err) {
      return abgewiesenMit(LAGEN.unerwartet, { grund: alsText(err) });
    }
  }

  return { nimmAn, pruefeVorSperre, pruefeVorbereitung, pruefeOhneSperre };
}

module.exports = { abgewiesen, abgewiesenMit, erzeugeAuftragsPruefung };
