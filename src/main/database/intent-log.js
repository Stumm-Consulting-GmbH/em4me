// 4T-001823 (Epic 3E-000254, E11.2 bis E11.5, Bauplan B1 bis B5): Die Klammer
// eines Auftrags über mehrere Dateien, das Absichts-Protokoll.
//
// **Ein Auftrag wirkt ganz oder gar nicht, auch über mehrere Dateien.** Schon
// eine einzige Datensatz-Änderung schreibt die Tabellen-Datei neu und fügt
// einen Beleg an ihre Beleg-Datei an. Nacheinander geschrieben, hinterließe ein
// Absturz zwischen beiden eine Änderung ohne Beleg, und bei mehreren Tabellen
// den Kopf ohne seine Positionen.
//
// **Vorbereiten statt Zurückrollen** (E11.3). Die fünf Schritte:
//
//   1. Alle Sperren nehmen, geordnet, über die eine Verwaltung des Prozesses.
//      Darunter bildet der Rückruf `vorbereiten` den Schreib-Plan (B5): Der
//      Bestand wird erst unter den Sperren gelesen, ein Plan kann also nicht
//      vor ihnen übergeben werden.
//   2. Alle neuen Fassungen als Schattenkopien schreiben und durchschreiben,
//      jede im Verzeichnis ihrer Zieldatei; keine Zieldatei wird berührt.
//   3. Das Protokoll exklusiv im Sperr-Ordner anlegen und durchschreiben.
//      **Sein vollständiges, durchgeschriebenes Vorliegen ist die Marke.**
//   4. Alle Umbenennungen, danach die Beleg-Texte anfügen.
//   5. Protokoll löschen, Sperren freigeben.
//
// Vor der Marke hat ein Abbruch nichts bewirkt: Es liegen höchstens
// Schattenkopien da, und die werden auf jedem geordneten Fehlerpfad entfernt.
// **Nach der Marke gibt es nur noch vorwärts** (AK10). Kein Pfad entfernt dann
// eine Schattenkopie oder setzt eine Zieldatei zurück; ein Fehler lässt
// Protokoll und Sperren stehen, und fertiggestellt wird im Wiederanlauf
// (4T-001824). Ein Undo-Protokoll müsste genau dann schreiben, wenn gerade
// etwas schiefgeht.
//
// 4T-001924 (Epic 3E-000254, Bauplan B1): **Eine anzulegende Datei.** Teilt die
// Schreib-Schnittstelle eine Tabelle, entsteht im selben Auftrag ein neues
// Folge-Segment. Die Schritte tragen das ohne Umbau: Die Schattenkopie entsteht
// neben einer Zieldatei, die es noch nicht gibt, das Umbenennen auf einen freien
// Namen ist der Normalfall, und der Wiederanlauf benennt um, ohne das Ziel zu
// lesen. **Was fehlte, war die Gegenrichtung:** Eine Datei, die zwischen Lesen und
// Marke auf anderem Weg entstanden ist, wäre sonst still überschrieben worden,
// weil ein gelesener Stand von `null` keine Prüfung auslöst. Ein Plan-Eintrag
// mit `anlegen: true` trägt deshalb `gelesen: null`, und unmittelbar vor der
// Marke wird für ihn geprüft, dass die Zieldatei **nicht** existiert; sonst
// scheitert der Auftrag wie bei einer Fremd-Änderung (Grund `exists`), ohne dass
// eine Zieldatei berührt ist. Jeder andere Eintrag trägt seinen gelesenen Stand
// als Text; ein fehlender wäre genau die Lücke, durch die still geschrieben würde.
//
// **Was dieses Modul nicht kennt:** Datensätze, Feld-Typen und Belege als
// Inhalt. Was in den Dateien steht, hat die Schreib-Schnittstelle bestimmt; hier
// kommen fertige Texte an. Ebenso wenig gibt es hier eine eigene
// Sperr-Verwaltung (sie kommt als Naht), eine eigene Namensform der
// Schattenkopien (B2, sie kommt vom gemeinsamen Schreibweg) oder ein eigenes
// Wiederhol-Fenster des Umbenennens (AK13).
//
// 4T-002874 (Epic 3E-000451, Weg W13): **Schritte 2 bis 4 laufen im Platz der
// Reihe je Datei** (src/main/documents/schreib-reihe.js), genommen nach
// `vorbereiten` über alle Zieldateien, die Dateien für den Papierkorb und die
// Beleg-Dateien in einem Aufruf. Vergleich und Umbenennen liegen damit im
// selben Platz, und kein anderer Schreibweg dieses Prozesses schreibt
// dazwischen (Konzept Schreib-Reihenfolge je Datei, Kapitel 4, Weg W13). Die
// feste Ordnung: erst die Sperren der Datenbank, dann der Platz, nie umgekehrt;
// im Platz wird keine Sperre der Datenbank genommen, nur zurückgegeben. Unter
// Windows hält der Auftrag im Platz zusätzlich die kurze Schreib-Sperre der
// Zieldateien, von vor den Schattenkopien bis nach dem letzten Umbenennen.
//
// **Das Tor der Erweiterung trägt nicht dieses Modul,** sondern die
// Schreib-Schnittstelle, die es ruft (E15.2). Der Nachweis des Aus-Zustands
// steht in `test/unit/db-sperren-belege-aus-zustand.test.js`.
'use strict';

// 4T-001964: Vorgabe ist der frisch lesende Dateizugriff; unter einer Sperre
// liefert der Netzwerk-Client sonst den Stand vor dem Ersetzen durch einen
// anderen Rechner (Begründung in frisch-lesen.js).
const { frischerDateizugriff } = require('../documents/frisch-lesen.js');
const path = require('node:path');

const {
  benenneUmMitWiederholung,
  durchschreibeDatei,
  loeseSchattenkopie,
  pruefeVorgefundenenStand,
  raeumeSchattenkopien,
  schreibeSchattenkopie,
} = require('../documents/atomic-write.js');
const { herkunftsFelder } = require('../documents/mdd-herkunft.js');
const { ermittleHerkunft } = require('../herkunft.js');
const { zeitpunktAus } = require('../../shared/database/change-record.js');
const { schreibeExklusiv, sperrOrdnerPfad } = require('./lock-store.js');
const { belegPfadFuer } = require('./change-log.js');
const { pruefeVorbereitet, entsorgenDes, plaetzeDes } = require('./intent-plan.js');
const { inDerReihe, nimmSperrenImPlatz } = require('../documents/schreib-reihe.js');
const { LAGEN, befund } = require('./record-auftrag-pruefung.js');

// 4T-001823 (B4): Schema-Version des Protokolls. Ein Protokoll aus einer
// älteren Programm-Fassung bleibt damit erkennbar, statt stillschweigend
// fehlgedeutet zu werden.
const ABSICHT_SCHEMA_VERSION = 1;

// 4T-001823 (B4): `absicht-<Vorgangs-Kennung>.json`. Die Vorgangs-Kennung ist je
// Datenbank eindeutig und macht den Namen eindeutig je Auftrag; das Präfix
// unterscheidet das Protokoll von den Sperr-Dateien (Endung `.lock`) und von den
// beiseite gelegten Dateien des Ablösens, und der Wiederanlauf findet
// liegengebliebene Protokolle daran.
const ABSICHT_PRAEFIX = 'absicht-';
const ABSICHT_ENDUNG = '.json';

/**
 * Der Dateiname des Protokolls eines Auftrags.
 *
 * @param {number} vorgang Vorgangs-Kennung.
 * @returns {string}
 */
function protokollName(vorgang) {
  return `${ABSICHT_PRAEFIX}${vorgang}${ABSICHT_ENDUNG}`;
}

function alsText(fehler) {
  return fehler && fehler.message ? fehler.message : String(fehler);
}

// Der Grund eines Fehlschlags für die Lage: aus einem Ergebnis des Schreibwegs
// wie bisher `reason` oder der Text, aus einem geworfenen Fehler sein Code.
function grundVon(fehler) {
  if (fehler && !(fehler instanceof Error) && typeof fehler === 'object') {
    return fehler.reason || fehler.error || fehler.code || null;
  }
  return (fehler && fehler.code) || alsText(fehler);
}

// 4T-002853 (Review, Befund 3): Liest den Grund eines Wurfs, ohne selbst zu
// werfen. Geschützt sind damit die beiden letzten Fänge nach der Marke, das
// Zurückgeben der Sperren und `nachDerMarkeGeworfen`; wirft dort das Lesen,
// bekäme der Auftrag sonst eine falsche Lage. Die übrigen Fänge in `vollende`
// lesen den Grund bewusst ungeschützt: Ein Wurf beim Lesen landet in
// `nachDerMarkeGeworfen` und behält die Lage «teilweise geschrieben», nur mit
// dem allgemeinen Grund statt des genauen (Review Runde 2, Befund 5).
//
// 4T-003263: Geschützt sind ebenso alle Fänge bis zum Setzen der Marke. Dort
// verließe ein Wurf beim Lesen die Klammer, und der Aufrufer meldete «Sperre
// nicht erlangt», obwohl das Protokoll schon liegen kann.
function grundOhneWurf(lesen, fehler) {
  try {
    return lesen(fehler);
  } catch (lesefehler) {
    void lesefehler;
    return 'Grund des Fehlers nicht lesbar';
  }
}

// 4T-003263: Der Code eines Wurfs, ohne selbst zu werfen. `undefined` heißt
// «kein Code», `null` heißt «nicht lesbar»: Dann ist auch nicht bekannt, ob ein
// Protokoll gleichen Namens schon vorher da war.
function codeOhneWurf(fehler) {
  try {
    return (fehler && fehler.code) || undefined;
  } catch (lesefehler) {
    void lesefehler;
    return null;
  }
}

// 4T-002688: Die erwartete Zahl eines Beleg-Eintrags gilt nur als ganze Zahl ab 1.
function istErwartet(wert) {
  return Number.isSafeInteger(wert) && wert >= 1;
}

// Die Meldungs-Form der Schreib-Schnittstelle, damit ein Ergebnis dieses Moduls
// ohne Übersetzung durchgereicht werden kann.
function abgewiesen(lage) {
  return { ok: false, code: lage.code, error: lage.error, lagen: [lage] };
}

/**
 * Erzeugt die Klammer des Absichts-Protokolls.
 *
 * **Eine Instanz je Prozess, mit der einen Sperr-Verwaltung des Prozesses**
 * (Verdrahtung in `src/main/app/wiring.js`).
 *
 * @param {object} deps Nähte.
 * @param {object} deps.sperrVerwaltung **Pflicht.** Die Sperr-Verwaltung des
 *   Prozesses mit `nimmGeordnet` und `gibZurueck`.
 * @param {(rootPath: string) => Promise<object|undefined>} deps.leseKonfig
 *   **Pflicht.** Der Leser der Bereichs-Konfiguration, aus dem der Sperr-Ordner
 *   als Ort des Protokolls bestimmt wird.
 * @param {object} [deps.fsp] Dateizugriff für Protokoll und Belege.
 * @param {() => string} [deps.jetzt] Zeitpunkt, falls `vorbereiten` keinen liefert.
 * @param {() => object} [deps.herkunft] Herkunft, falls `vorbereiten` keine liefert.
 * @param {(pfad: string) => Promise<void>} [deps.durchschreiben] Durchschreiben
 *   auf den Datenträger (B1); im Betrieb immer die Vorgabe.
 * @param {Function} [deps.benenneUm] Umbenennen; Vorgabe ist die gemessene
 *   Wiederhol-Schleife des gemeinsamen Schreibwegs (AK13).
 * @param {number[]} [deps.abstaende] Wiederhol-Fenster des Umbenennens; ohne
 *   Angabe gilt das gemessene des Schreibwegs.
 * @param {(pfad: string) => Promise<object>} [deps.papierkorb] 4T-002389: eine
 *   Datei samt Pflicht-Begleit-Dateien in den Papierkorb (`verschiebeInPapierkorb`
 *   aus `src/main/documents/papierkorb.js`). Ohne sie wird ein Plan mit Dateien
 *   für den Papierkorb vor der Marke abgewiesen, nie auf Löschen ausgewichen.
 * @returns {{fuehreAuftragDurch: Function, laeuft: Function}} `laeuft` seit
 *   4T-001824 (Register der laufenden Vorgänge).
 */
function erzeugeAbsichtsProtokoll(deps) {
  const d = deps && typeof deps === 'object' ? deps : {};
  const sperrVerwaltung = d.sperrVerwaltung;
  if (
    !sperrVerwaltung ||
    typeof sperrVerwaltung.nimmGeordnet !== 'function' ||
    typeof sperrVerwaltung.gibZurueck !== 'function'
  ) {
    throw new TypeError(
      'erzeugeAbsichtsProtokoll: sperrVerwaltung ist Pflicht und muss nimmGeordnet und gibZurueck tragen',
    );
  }
  // Fail-closed wie der Sperr-Speicher: Ohne den Leser ist der Sperr-Ordner
  // nicht bestimmbar, und ein Rückfall auf den Vorgabe-Namen legte das
  // Protokoll neben die Sperren statt zu ihnen.
  if (typeof d.leseKonfig !== 'function') {
    throw new TypeError('erzeugeAbsichtsProtokoll: leseKonfig ist Pflicht');
  }
  for (const naht of ['durchschreiben', 'benenneUm', 'jetzt', 'herkunft', 'papierkorb']) {
    if (d[naht] !== undefined && typeof d[naht] !== 'function') {
      throw new TypeError(`erzeugeAbsichtsProtokoll: ${naht} ist kein Rückruf`);
    }
  }
  if (d.abstaende !== undefined && !Array.isArray(d.abstaende)) {
    throw new TypeError('erzeugeAbsichtsProtokoll: abstaende ist keine Liste von Wartezeiten');
  }
  const leseKonfig = d.leseKonfig;
  const fsp = d.fsp || frischerDateizugriff;
  const jetzt = d.jetzt || (() => zeitpunktAus(new Date()));
  const herkunft = d.herkunft || ermittleHerkunft;
  const durchschreiben = d.durchschreiben || durchschreibeDatei;
  const benenneUm = d.benenneUm || benenneUmMitWiederholung;
  const abstaende = d.abstaende;
  const papierkorb = d.papierkorb || null;

  // 4T-001824 (Nachschärfung, Befund 2): Die Vorgänge, die DIESE Klammer gerade
  // fährt. Eingetragen wird, sobald die Vorgangs-Kennung feststeht, also schon
  // vor dem Anlegen des Protokolls: Ein vollständig geschriebenes, aber noch
  // nicht durchgeschriebenes Protokoll ist bereits lesbar, und der Wiederanlauf
  // dieses Prozesses darf es dann nicht für die Hinterlassenschaft eines
  // gescheiterten Laufs halten. Ausgetragen wird im `finally` des Einstiegs.
  const laufend = new Set();

  // --- Schritt 1 und 5: Sperren -------------------------------------------------------

  // 4T-001823 (Nachschärfung): Zurückgegeben wird über den Rückweg der
  // Verwaltung selbst, in umgekehrter Reihenfolge des Nehmens. Eine eigene
  // Fassung dieser Regel gibt es hier nicht; `mitSperren` taugt nicht, weil es
  // auch nach der Marke freigäbe.
  function gibZurueck(bereichsWurzel, genommen) {
    return sperrVerwaltung.gibZurueck(bereichsWurzel, genommen);
  }

  // --- Vor der Marke: Schritte 2 und 3 ------------------------------------------------

  // Entfernt die Schattenkopien eines abgebrochenen Auftrags. Gerufen wird das
  // **ausschließlich** vor der Marke; danach wäre es ein Zurückrollen.
  async function entferneSchattenkopien(umbenennungen) {
    for (const { von } of umbenennungen) {
      try {
        await fsp.unlink(von);
      } catch (err) {
        // Schon fort oder nicht entfernbar: Eine liegengebliebene Schattenkopie
        // hat nichts bewirkt und wird am Namensmuster wiedergefunden
        // (`raeumeSchattenkopien`); sie ist kein Grund, den eigentlichen
        // Fehlschlag zu verdecken.
        void err;
      }
      loeseSchattenkopie(von);
    }
  }

  // Zieht ein Protokoll zurück, dessen Anlegen oder Durchschreiben gescheitert
  // ist. Die Marke gilt erst als gesetzt, wenn das Protokoll durchgeschrieben
  // ist (AK5); bis dahin darf es fort. Liefert, ob es sicher nicht mehr da ist.
  async function zieheProtokollZurueck(protokoll) {
    try {
      await fsp.unlink(protokoll);
      return true;
    } catch (err) {
      return codeOhneWurf(err) === 'ENOENT';
    }
  }

  // 4T-003263: Liegt nach einem gescheiterten Anlegen sicher keine eigene Marke?
  // Ein fremdes Protokoll gleichen Namens wird nie angefasst; ein eigenes, das
  // halb entstanden sein kann, wird zurückgezogen. Lässt sich der Code des
  // Fehlers nicht lesen, ist beides möglich: Dann wird nichts entfernt, und nur
  // ein nachweislich fehlendes Protokoll gilt als «keine Marke».
  async function ohneEigeneMarke(protokoll, err) {
    const code = codeOhneWurf(err);
    if (protokoll === undefined || code === 'EEXIST') return true;
    if (code !== null) return zieheProtokollZurueck(protokoll);
    try {
      await fsp.lstat(protokoll);
      return false;
    } catch (lesefehler) {
      return codeOhneWurf(lesefehler) === 'ENOENT';
    }
  }

  // Schritt 2 samt der Stand-Prüfung. Liefert `null` oder die Angaben der Lage,
  // an der es scheiterte; die bis dahin geschriebenen Schattenkopien stehen in
  // jedem Fall in `umbenennungen`, damit sie entfernt werden können.
  async function schreibeSchattenkopien(plan, umbenennungen) {
    // Jede neue Fassung als Schattenkopie im Verzeichnis ihrer Zieldatei,
    // durchgeschrieben (B1, B2).
    for (const eintrag of plan.dateien) {
      // 4T-001823 (Nachschärfung): mit der Marke der Absichts-Schattenkopien,
      // die kein Aufräumen anfasst; ein Wiederanlauf braucht sie.
      const geschrieben = await schreibeSchattenkopie(eintrag.pfad, eintrag.neu, {
        durchschreiben,
        marke: 'absicht',
      });
      if (!geschrieben.ok) {
        if (geschrieben.schatten) umbenennungen.push({ von: geschrieben.schatten });
        return { tabelle: eintrag.tabelle, datei: eintrag.pfad, grund: grundVon(geschrieben) };
      }
      umbenennungen.push({
        von: geschrieben.schatten,
        nach: eintrag.pfad,
        tabelle: eintrag.tabelle,
      });
    }

    // Die Zieldateien tragen noch den gelesenen Stand. Die Sperren reihen nur
    // die Schreiber dieser Anwendung; wer die Tabellen-Datei zwischen Lesen und
    // Marke auf anderem Weg gespeichert hat, würde sonst still überschrieben.
    // Geprüft wird so spät wie möglich, also unmittelbar vor der Marke, mit
    // derselben Prüfung, die der gemeinsame Schreibweg beim Ersetzen fährt.
    //
    // 4T-001924 (B1): Eine anzulegende Datei hat keinen gelesenen Stand; für sie
    // gilt die Gegenrichtung, sie darf noch nicht da sein.
    for (const eintrag of plan.dateien) {
      const stand =
        eintrag.anlegen === true
          ? await pruefeNochNichtDa(eintrag.pfad)
          : // 4T-003456: gelesen wird auch ohne erwarteten Stand, damit eine Datei
            // ohne UTF-8 in jedem Fall anhält (Grund `keinUtf8`).
            await pruefeVorgefundenenStand(eintrag.pfad, eintrag.gelesen, { lesen: true });
      if (!stand.ok)
        return { tabelle: eintrag.tabelle, datei: eintrag.pfad, grund: grundVon(stand) };
    }
    // 4T-002389 (Schritt 4): Eine Karteikarte, die in den Papierkorb geht, trägt
    // noch den gelesenen Stand; eine zwischendurch von Hand geänderte ginge sonst
    // mit einem Lösch-Beleg, der ihren letzten Stand nicht kennt.
    for (const eintrag of entsorgenDes(plan)) {
      if (eintrag.gelesen === null) continue;
      const stand = await pruefeVorgefundenenStand(eintrag.pfad, eintrag.gelesen);
      if (!stand.ok) return { datei: eintrag.pfad, grund: grundVon(stand) };
    }
    return null;
  }

  // 4T-001924 (B1): Existiert die Zieldatei einer anzulegenden Datei schon? Dann
  // hat sie jemand zwischen Lesen und Marke angelegt, etwa ein zweiter Auftrag,
  // der dieselbe Tabelle geteilt hat, und das Umbenennen überschriebe sie still.
  // Gefragt wird nach dem Eintrag selbst (`lstat`), weil das Umbenennen den
  // Eintrag ersetzt und nicht das, worauf er zeigt. Ein anderer Fehler als
  // «nicht da» heißt, dass nicht geprüft werden kann, und dann wird nicht blind
  // geschrieben.
  async function pruefeNochNichtDa(pfad) {
    try {
      await fsp.lstat(pfad);
    } catch (err) {
      if (err && err.code === 'ENOENT') return { ok: true };
      return { ok: false, reason: grundVon(err) };
    }
    return { ok: false, reason: 'exists' };
  }

  // Schritte 2 und 3. Liefert entweder die gesetzte Marke oder ein fertiges
  // Ergebnis; im zweiten Fall ist keine Zieldatei berührt, und die Sperren gibt
  // der Aufrufer frei, außer das Ergebnis sagt `sperrenHalten`.
  async function setzeMarke(bereichsWurzel, genommen, vorbereitet) {
    const { plan, vorgang } = vorbereitet;
    const umbenennungen = [];
    const scheitern = async (mehr, code = LAGEN.schreibenFehlgeschlagen) => {
      await entferneSchattenkopien(umbenennungen);
      return { ok: false, ergebnis: abgewiesen(befund(code, mehr)) };
    };

    let belege;
    let inhalt;
    // 4T-002389 (Schritt 4): ohne Papierkorb kein Löschen einer Karteikarte, und
    // kein Ausweichen auf endgültiges Entfernen; entschieden vor der Marke.
    if (entsorgenDes(plan).length > 0 && papierkorb === null)
      return scheitern({ grund: 'papierkorbFehlt' }, LAGEN.unerwartet);
    try {
      const fehlschlag = await schreibeSchattenkopien(plan, umbenennungen);
      if (fehlschlag !== null) return scheitern(fehlschlag);

      // Das Protokoll. Die Belege tragen den fertigen Anfüge-Text, weil ein
      // Wiederanlauf ihn sonst aus Angaben neu bauen müsste, die mit dem
      // abgestürzten Prozess verloren sind (B4).
      //
      // 4T-002390 (Epic 3E-000265, S4): Der Pfad ist der der Beleg-Datei neben
      // ihrer Bezugs-Datei, in der Kartei-Form also neben der Karteikarte. Das
      // Protokoll führt ihn je Beleg ausdrücklich; der Wiederanlauf liest und
      // ergänzt deshalb ohne eigene Regel genau diese Datei, und ein zweiter
      // Protokoll-Eintrag für die Karteikarte entsteht nicht.
      //
      // 4T-002688: `erwartet` (freigestellt, ganze Zahl ab 1) ist die Zahl der
      // intakten Belege mit diesen Kennungen, die nach dem Anfügen in der
      // Beleg-Datei stehen; der Übertrag ohne Löschen setzt sie. Ein Eintrag
      // ohne gültige Angabe bleibt im Protokoll, wie er war.
      belege = plan.belege.map((eintrag) => ({
        pfad: belegPfadFuer(eintrag.bezugsPfad || eintrag.tabellenPfad),
        text: eintrag.text,
        tx: eintrag.angaben.vorgang,
        id: eintrag.angaben.id,
        ...(istErwartet(eintrag.angaben.erwartet) ? { erwartet: eintrag.angaben.erwartet } : {}),
        tabelle: eintrag.tabelle,
      }));
      const wer = vorbereitet.herkunft === undefined ? herkunft() : vorbereitet.herkunft;
      inhalt = {
        schemaVersion: ABSICHT_SCHEMA_VERSION,
        vorgang,
        zeitpunkt: typeof vorbereitet.zeitpunkt === 'string' ? vorbereitet.zeitpunkt : jetzt(),
        halter: { ...herkunftsFelder(wer), pid: process.pid },
        umbenennungen: umbenennungen.map(({ von, nach }) => ({ von, nach })),
        belege: belege.map(({ pfad, text, tx, id, erwartet }) =>
          erwartet === undefined ? { pfad, text, tx, id } : { pfad, text, tx, id, erwartet },
        ),
        // 4T-002389 (Schritt 4): freigestellt, damit ein Protokoll ohne Löschen
        // einer Karteikarte unverändert aussieht wie bisher (Schema-Version 1).
        ...(entsorgenDes(plan).length > 0
          ? { entsorgen: entsorgenDes(plan).map((e) => e.pfad) }
          : {}),
        sperren: genommen,
      };
    } catch (err) {
      // Ein Bruch vor der Marke, den keine benannte Lage beschreibt: Noch ist
      // keine Zieldatei berührt.
      return scheitern({ grund: grundOhneWurf(alsText, err) }, LAGEN.unerwartet);
    }

    // Schritt 3: das Protokoll, exklusiv angelegt und durchgeschrieben (B3).
    let protokoll;
    try {
      protokoll = path.join(
        await sperrOrdnerPfad(bereichsWurzel, { leseKonfig }),
        protokollName(vorgang),
      );
      await schreibeExklusiv(fsp, protokoll, `${JSON.stringify(inhalt, null, 2)}\n`);
    } catch (err) {
      if (!(await ohneEigeneMarke(protokoll, err)))
        return { ok: false, sperrenHalten: true, ergebnis: liegenGeblieben(protokoll, err) };
      return scheitern({ datei: protokoll || null, grund: grundOhneWurf(grundVon, err) });
    }
    try {
      await durchschreiben(protokoll);
    } catch (err) {
      if (!(await zieheProtokollZurueck(protokoll))) {
        return { ok: false, sperrenHalten: true, ergebnis: liegenGeblieben(protokoll, err) };
      }
      return scheitern({ datei: protokoll, grund: grundOhneWurf(grundVon, err) });
    }
    return { ok: true, protokoll, umbenennungen, belege, entsorgen: inhalt.entsorgen || [] };
  }

  // Ein Protokoll, das sich nach einem Fehlschlag nicht zurückziehen ließ, kann
  // vollständig daliegen und ist dann eine Marke. Es bleibt samt Schattenkopien
  // und Sperren stehen; das ist dieselbe Lage wie ein Fehler nach der Marke.
  function liegenGeblieben(protokoll, err) {
    return abgewiesen(
      befund(LAGEN.teilweiseGeschrieben, {
        grundCode: LAGEN.schreibenFehlgeschlagen,
        datei: protokoll,
        grund: grundOhneWurf(grundVon, err),
        geschriebeneDateien: [],
        angefuegteBelege: [],
        protokoll,
      }),
    );
  }

  // --- Nach der Marke: Schritte 4 und 5, nur vorwärts ---------------------------------

  // Keine Zeile hier entfernt eine Schattenkopie, stellt eine Zieldatei wieder
  // her oder schreibt einen alten Stand zurück (AK10; Quelltext-Wächter in
  // `test/unit/db-intent-log.test.js`). Ein Fehler lässt alles stehen, was der
  // Wiederanlauf braucht: Protokoll, übrige Schattenkopien und Sperren.
  //
  // 4T-002874: `nachUmbenennen` gibt die kurze Schreib-Sperre der Zieldateien
  // frei, sobald die letzte umbenannt ist; die Belege brauchen sie nicht. Gehen
  // Dateien in den Papierkorb, erst nach dem Entsorgen (mehrfach aufrufbar).
  //
  // 4T-002853 (Review, Befund 2): `fortschritt` gehört dem Aufrufer, damit ein
  // Wurf aus diesem Schritt noch nennen kann, was bereits steht.
  async function vollende(
    bereichsWurzel,
    genommen,
    vorbereitet,
    marke,
    fortschritt,
    nachUmbenennen,
  ) {
    const { dateien, angefuegt } = fortschritt;
    const entsorgt = [];
    const steht = (grundCode, mehr) =>
      abgewiesen(
        befund(LAGEN.teilweiseGeschrieben, {
          ...mehr,
          grundCode,
          geschriebeneDateien: [...dateien],
          angefuegteBelege: [...angefuegt],
          protokoll: marke.protokoll,
        }),
      );

    // Schritt 4: umbenennen, danach anfügen.
    for (const { von, nach, tabelle } of marke.umbenennungen) {
      try {
        await benenneUm(von, nach, { abstaende });
      } catch (err) {
        return steht(LAGEN.schreibenFehlgeschlagen, { tabelle, datei: nach, grund: grundVon(err) });
      }
      loeseSchattenkopie(von);
      dateien.push(nach);
    }
    if (marke.entsorgen.length === 0) nachUmbenennen();
    for (const { pfad, text, tabelle } of marke.belege) {
      try {
        // Derselbe eine Anfüge-Aufruf wie `schreibeBeleg` (E10.7): kein Lesen,
        // kein Öffnen und Suchen davor.
        await fsp.appendFile(pfad, text, 'utf8');
      } catch (err) {
        return steht(LAGEN.belegFehlgeschlagen, { tabelle, datei: pfad, grund: grundVon(err) });
      }
      angefuegt.push(pfad);
    }
    // 4T-002389 (Schritt 4, F6 B): nach dem Anfügen der Belege die Dateien in den
    // Papierkorb, in der Reihenfolge des Plans (Karteikarte, dann ihre
    // Beleg-Datei). Eine schon fortgegangene Datei ist erledigt; eine
    // liegengebliebene Begleit-Datei ist hier ein Fehlschlag, weil eine neue
    // Karteikarte gleichen Namens sonst die alte Kette fortsetzte.
    for (const pfad of marke.entsorgen) {
      const fort = await entsorgeDatei(papierkorb, fsp, pfad);
      if (!fort.ok) return steht(LAGEN.schreibenFehlgeschlagen, { datei: pfad, grund: fort.grund });
      entsorgt.push(pfad);
    }
    nachUmbenennen();

    // Schritt 5: Ein Protokoll, das nicht fort ist, ist weiterhin eine Marke;
    // dann bleiben auch die Sperren, damit der Wiederanlauf weiß, was er
    // freizugeben hat.
    try {
      await fsp.unlink(marke.protokoll);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') {
        return steht(LAGEN.schreibenFehlgeschlagen, {
          datei: marke.protokoll,
          grund: grundVon(err),
        });
      }
    }
    // 4T-002853: Ab hier ist der Auftrag vollständig geschrieben und das
    // Protokoll fort. Ein Wurf beim Zurückgeben macht ihn nicht ungeschehen; er
    // wird als Hinweis gemeldet, nie als Fehlschlag des Auftrags. Ein
    // Fehlschlag, der als Ergebnis kommt, blieb schon bisher folgenlos.
    let sperrenNichtZurueck = null;
    try {
      await gibZurueck(bereichsWurzel, genommen);
    } catch (err) {
      sperrenNichtZurueck = { grund: grundOhneWurf(grundVon, err) };
    }
    return {
      ok: true,
      vorgang: vorbereitet.vorgang,
      dateien,
      belege: angefuegt,
      // 4T-002389: die Dateien, die in den Papierkorb gegangen sind.
      entsorgt,
      protokoll: null,
      ...(sperrenNichtZurueck ? { sperrenNichtZurueck } : {}),
      ergebnis: vorbereitet.ergebnis,
    };
  }

  // 4T-002853: Ein Wurf aus `vollende`, solange das Protokoll noch liegt. Er
  // ist ein Fehler nach der Marke wie jeder andere: Protokoll, übrige
  // Schattenkopien und Sperren bleiben für den Wiederanlauf stehen, und die
  // Antwort sagt «teilweise geschrieben» statt «Sperre nicht erlangt», mit dem,
  // was bis zum Wurf bereits steht.
  function nachDerMarkeGeworfen(marke, err, fortschritt) {
    return abgewiesen(
      befund(LAGEN.teilweiseGeschrieben, {
        grundCode: LAGEN.unerwartet,
        grund: grundOhneWurf(alsText, err),
        geschriebeneDateien: [...fortschritt.dateien],
        angefuegteBelege: [...fortschritt.angefuegt],
        protokoll: marke.protokoll,
      }),
    );
  }

  // --- Nach Schritt 5: Aufräumen in den Verzeichnissen ---------------------------------

  // 4T-001823 (Nachschärfung): die Gelegenheit zum Aufräumen, die auch der
  // gemeinsame Schreibweg nach jedem Ersetzen nutzt, einmal je Verzeichnis der
  // umbenannten Zieldateien und mit dessen Drossel. Entfernt werden dabei nur
  // gewöhnliche, zurückgebliebene Schattenkopien, nie die eines Auftrags. Ein
  // Fehler ist folgenlos, weil der Auftrag an dieser Stelle bereits gelungen ist.
  async function raeumeVerzeichnisseAuf(dateien) {
    for (const verzeichnis of new Set(dateien.map((pfad) => path.dirname(pfad)))) {
      try {
        await raeumeSchattenkopien(verzeichnis);
      } catch (err) {
        void err;
      }
    }
  }

  // --- Im Platz der Reihe: Schritte 2 bis 5 (4T-002874) ---------------------------------

  // Läuft im Platz aller Dateien des Auftrags. Unter Windows zuerst die kurze
  // Schreib-Sperre der Zieldateien; ist sie belegt, ist nichts geschrieben und
  // keine Marke gesetzt, und der Auftrag meldet «nicht genommen» wie bei einer
  // belegten Beleg-Sperre, damit die Schnittstelle den ganzen Vorgang
  // wiederholt. Freigegeben wird nach dem letzten Umbenennen, spätestens beim
  // Verlassen, auch bei Abbruch. Dateien für den Papierkorb stehen mit unter der
  // Sperre, weil auch sie verglichen und danach verschoben werden (Zweitblick,
  // Befund 2); dann wird sie erst nach dem Entsorgen frei.
  async function schreibeImPlatz(bereichsWurzel, gehalten, vorbereitet) {
    const ziele = [
      ...vorbereitet.plan.dateien.map((e) => e.pfad),
      ...entsorgenDes(vorbereitet.plan).map((e) => e.pfad),
    ];
    let sperre = { ok: true, freigeben: () => {} };
    if (ziele.length > 0) {
      try {
        sperre = await nimmSperrenImPlatz(ziele);
      } catch (err) {
        await gibZurueck(bereichsWurzel, gehalten);
        return abgewiesen(befund(LAGEN.unerwartet, { grund: grundOhneWurf(alsText, err) }));
      }
    }
    if (!sperre.ok) {
      await gibZurueck(bereichsWurzel, gehalten);
      return {
        ok: true,
        nichtGenommen: true,
        schreibSperreBelegt: true,
        konflikt: null,
        gegenstand: null,
      };
    }
    try {
      const marke = await setzeMarke(bereichsWurzel, gehalten, vorbereitet);
      if (!marke.ok) {
        if (!marke.sperrenHalten) await gibZurueck(bereichsWurzel, gehalten);
        return marke.ergebnis;
      }
      // 4T-002853: Ab der Marke verlässt kein Wurf diese Klammer; er wäre beim
      // Aufrufer nicht mehr von einem Bruch vor der Marke zu unterscheiden.
      const fortschritt = { dateien: [], angefuegt: [] };
      try {
        return await vollende(
          bereichsWurzel,
          gehalten,
          vorbereitet,
          marke,
          fortschritt,
          sperre.freigeben,
        );
      } catch (err) {
        return nachDerMarkeGeworfen(marke, err, fortschritt);
      }
    } finally {
      sperre.freigeben();
    }
  }

  // --- Der Einstieg -------------------------------------------------------------------

  /**
   * Führt einen Auftrag ganz oder gar nicht aus (B5).
   *
   * @param {object} auftrag
   * @param {string} auftrag.bereichsWurzel Wurzelpfad des Bereichs.
   * @param {Array<object>} auftrag.sperren Die Sperr-Gegenstände des Auftrags.
   * @param {() => Promise<object>} auftrag.vorbereiten Läuft unter den Sperren;
   *   liefert `{ok: true, plan, vorgang, zeitpunkt, herkunft, ergebnis}` oder
   *   eine Abweisung, die unverändert zurückkommt. Jede Datei des Plans trägt
   *   `{pfad, tabelle, gelesen, neu}`, eine anzulegende dazu `anlegen: true`
   *   und `gelesen: null` (4T-001924).
   * @returns {Promise<object>} `{ok: true, vorgang, dateien, belege, protokoll:
   *   null, ergebnis}`, dazu `sperrenNichtZurueck: {grund}`, wenn das
   *   Zurückgeben der Sperren nach dem vollständigen Schreiben warf
   *   (4T-002853); bei belegter Sperre `{ok: true, nichtGenommen: true,
   *   konflikt, gegenstand}`, bei belegter kurzer Schreib-Sperre (4T-002874)
   *   dazu `schreibSperreBelegt: true` und beide Angaben `null`; sonst eine
   *   Abweisung in der Meldungs-Form der
   *   Schreib-Schnittstelle, nach der Marke mit der Lage «teilweise
   *   geschrieben» und dem Pfad des stehen gebliebenen Protokolls.
   */
  async function fuehreAuftragDurch({ bereichsWurzel, sperren, vorbereiten }) {
    if (typeof vorbereiten !== 'function') {
      throw new TypeError('fuehreAuftragDurch: vorbereiten ist kein Rückruf');
    }

    // Schritt 1: alle Sperren, bevor irgendetwas gelesen oder geschrieben ist.
    const genommen = await sperrVerwaltung.nimmGeordnet(bereichsWurzel, sperren);
    if (!genommen.ok) return genommen;
    if (!genommen.gehalten) {
      return {
        ok: true,
        nichtGenommen: true,
        konflikt: genommen.konflikt,
        gegenstand: genommen.gegenstand,
      };
    }
    const gehalten = genommen.genommen;

    let vorbereitet;
    try {
      vorbereitet = await vorbereiten();
      if (vorbereitet && vorbereitet.ok === true) pruefeVorbereitet(vorbereitet);
    } catch (err) {
      await gibZurueck(bereichsWurzel, gehalten);
      throw err;
    }
    // Eine Abweisung aus der Vorbereitung: Nichts ist geschrieben.
    if (!vorbereitet || vorbereitet.ok !== true) {
      await gibZurueck(bereichsWurzel, gehalten);
      return vorbereitet;
    }

    // Ein Auftrag, der nichts ändert, braucht keine Marke: Es gibt nichts, was
    // ganz oder gar nicht wirken könnte. 4T-002771: Ein Plan allein mit Dateien
    // für den Papierkorb (der Rückweg eines Einlesens) ändert etwas.
    if (
      vorbereitet.plan.dateien.length === 0 &&
      vorbereitet.plan.belege.length === 0 &&
      entsorgenDes(vorbereitet.plan).length === 0
    ) {
      await gibZurueck(bereichsWurzel, gehalten);
      return {
        ok: true,
        vorgang: vorbereitet.vorgang,
        dateien: [],
        belege: [],
        protokoll: null,
        ergebnis: vorbereitet.ergebnis,
      };
    }

    // 4T-001824 (Befund 2): von hier bis zum Ende von Schritt 5 im Register der
    // laufenden Vorgänge, auch wenn ein Schritt wirft.
    const kennung = String(vorbereitet.vorgang);
    laufend.add(kennung);
    try {
      // 4T-002874 (W13): Schritte 2 bis 5 im einen Platz aller Dateien des
      // Auftrags; das Aufräumen der Verzeichnisse liegt danach. Wirft die Reihe,
      // bevor die Arbeit begonnen hat, etwa weil der Auftrag aus einem Platz
      // heraus gerufen wurde, sind die Sperren hier zurückzugeben.
      let begonnen = false;
      let ergebnis;
      try {
        ergebnis = await inDerReihe(plaetzeDes(vorbereitet.plan), () => {
          begonnen = true;
          return schreibeImPlatz(bereichsWurzel, gehalten, vorbereitet);
        });
      } catch (err) {
        if (!begonnen) await gibZurueck(bereichsWurzel, gehalten);
        throw err;
      }
      if (ergebnis.ok && ergebnis.nichtGenommen !== true)
        await raeumeVerzeichnisseAuf(ergebnis.dateien);
      return ergebnis;
    } finally {
      laufend.delete(kennung);
    }
  }

  /**
   * Fährt diese Klammer den Vorgang gerade (4T-001824, Befund 2)?
   *
   * Der Wiederanlauf desselben Prozesses fragt das, bevor er die Sperren eines
   * Protokolls, dessen Halter dieser Prozess ist, als Hinterlassenschaft eines
   * gescheiterten Laufs zurückgibt.
   *
   * @param {number|string} vorgang Vorgangs-Kennung.
   * @returns {boolean}
   */
  function laeuft(vorgang) {
    return laufend.has(String(vorgang));
  }

  return { fuehreAuftragDurch, laeuft };
}

/**
 * 4T-002389 (Schritt 4): Eine Datei in den Papierkorb, wenn sie noch da ist.
 *
 * Geteilt mit dem Wiederanlauf (`intent-recovery.js`), damit beide denselben
 * Maßstab für «erledigt» haben: Eine fehlende Datei ist fortgegangen.
 *
 * @param {(pfad: string) => Promise<object>} papierkorb Die Naht des Papierkorbs.
 * @param {object} fsp Dateizugriff mit `lstat`.
 * @param {string} pfad Die Datei.
 * @returns {Promise<{ok: true, uebersprungen: boolean}|{ok: false, grund: string}>}
 */
async function entsorgeDatei(papierkorb, fsp, pfad) {
  try {
    await fsp.lstat(pfad);
  } catch (err) {
    if (err && err.code === 'ENOENT') return { ok: true, uebersprungen: true };
    return { ok: false, grund: grundVon(err) };
  }
  if (typeof papierkorb !== 'function') return { ok: false, grund: 'papierkorbFehlt' };
  let ergebnis;
  try {
    ergebnis = await papierkorb(pfad);
  } catch (err) {
    return { ok: false, grund: grundVon(err) };
  }
  if (!ergebnis || ergebnis.ok !== true)
    return { ok: false, grund: (ergebnis && ergebnis.error) || 'papierkorb' };
  if (Array.isArray(ergebnis.companionLeft) && ergebnis.companionLeft.length > 0)
    return { ok: false, grund: 'companionLeft' };
  return { ok: true, uebersprungen: false };
}

module.exports = {
  ABSICHT_SCHEMA_VERSION,
  ABSICHT_PRAEFIX,
  protokollName,
  entsorgeDatei,
  erzeugeAbsichtsProtokoll,
};
