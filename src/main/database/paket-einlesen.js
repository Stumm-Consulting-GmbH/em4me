// 4T-002771 (Epic 3E-000269, Entwurf E1, E5, E6): das Einlesen eines Pakets.
//
// Zuständigkeit in einem Satz: ein Paket in einen Bereich ohne Datenbank
// einlesen, in drei Schritten mit einer Marke dazwischen, und die Handgriffe
// zu einer liegengebliebenen Marke anbieten. Den Plan bildet
// `paket-einlesen-plan.js`, die Marke führt `paket-einlesen-marke.js`.
//
// **Die drei Schritte** (E1): Zuerst legt eine Klammer alle Dateien der
// Struktur an, nur neu und nie über einer vorhandenen, der Steckbrief noch ohne
// Rollen. Dann kommen die Datensätze als ein Auftrag über alle Tabellen an die
// geprüfte Schreib-Schnittstelle, mit ihren mitgebrachten Kennungen. Zuletzt
// ersetzt eine Klammer den Steckbrief durch den des Pakets, damit die Rollen
// erst gelten, wenn die Daten stehen: Struktur, dann Daten, zuletzt die Rechte.
//
// **Der Rückweg** (E6): Scheitert der zweite Schritt, gehen die Dateien des
// ersten in den Papierkorb, soweit ihr Inhalt noch dem angelegten gleicht; eine
// geänderte Datei bleibt und wird genannt. Für Texte vergleicht die Klammer den
// Stand unmittelbar vor ihrer Marke; für Bilder vergleicht dieser Ablauf die
// Prüfsumme unmittelbar davor, weil die Klammer nur Texte vergleicht.
//
// Kein Electron: Index, Papierkorb, Schnittstelle und Dateizugriff sind Nähte.
'use strict';

const fsPromises = require('node:fs/promises');

const { lesePaketDatei } = require('../paket/paket-datei.js');
const { zeitpunktAus } = require('../../shared/database/change-record.js');
const { steckbriefOhneRollen } = require('../../shared/paket/einlese-texte.js');
const { ermittleHerkunft } = require('../herkunft.js');
const { herkunftsFelder } = require('../documents/mdd-herkunft.js');
const { ART_DEFINITION } = require('./lock-store.js');
const { relativerPfad } = require('./tabellen-dateien.js');
const { zieheVorgang, hebeVorgangMindestensAuf } = require('./vorgangs-kennung.js');
const { PHASEN } = require('./paket-einlesen-marke.js');
const { EINLESE_CODES, bildePlan, sha256, absolut } = require('./paket-einlesen-plan.js');
const { anspruchAbgewiesen } = require('./paket-einlesen-codes.js');
const { vervollstaendige } = require('./paket-einlesen-herkunft.js');

/** Wartezeiten bei belegter Sperre, wie die Schreib-Schnittstelle. */
const WARTE_ABSTAENDE_MS = Object.freeze([10, 20, 40, 80, 160, 320, 640, 1000, 1000, 1000]);

function abweisung(code, angaben = {}) {
  return { ok: false, code, ...angaben };
}

function alsText(fehler) {
  return fehler && fehler.message ? fehler.message : String(fehler);
}

// Ein Pfad relativ zur Bereichs-Wurzel, mit Schrägstrich; sonst unverändert.
function relativZu(wurzel, pfad) {
  return relativerPfad(wurzel, pfad) || String(pfad);
}

// 4T-002772: Die Merk-Datei `Area_Package.mdda` ist ein Text wie Dokument und
// Beleg-Datei.
function istText(pfad) {
  return /\.(md|mddl|mdda)$/i.test(pfad);
}

/**
 * Erzeugt das Einlesen.
 *
 * @param {object} deps
 * @param {{fuehreAuftragDurch: Function}} deps.absichtsProtokoll **Pflicht.** Die Klammer.
 * @param {{fuehreAuftragAus: Function}} deps.schreibSchnittstelle **Pflicht.**
 * @param {{zaehlerSperreFuer: Function}} deps.sperrVerwaltung **Pflicht.**
 * @param {object} deps.marken **Pflicht.** Ergebnis von `erzeugeMarken`.
 * @param {(wurzel: string) => {status: string, sicht: object|null}} deps.tabellenSicht
 *   **Pflicht.** Sicht des gespeicherten Stands.
 * @param {(wurzel: string, pfade: string[]) => boolean} deps.trageNach **Pflicht.**
 *   Nachtragen im Index (`backlinks.trageDateienNach`).
 * @param {Function} [deps.liesPaket] `lesePaketDatei`.
 * @param {object} [deps.fsp] Dateizugriff (`readFile`, `lstat`, `realpath`, `mkdir`, `rmdir`).
 * @param {() => string} [deps.jetzt] Zeitpunkt in UTC.
 * @param {() => object} [deps.herkunft]
 * @param {number[]} [deps.warteAbstaende]
 * @param {(ms: number) => Promise<void>} [deps.schlafe]
 * @returns {object}
 */
function erzeugeEinlesen(deps) {
  const d = deps && typeof deps === 'object' ? deps : {};
  for (const naht of ['absichtsProtokoll', 'schreibSchnittstelle', 'sperrVerwaltung', 'marken']) {
    if (!d[naht] || typeof d[naht] !== 'object')
      throw new TypeError(`erzeugeEinlesen: ${naht} fehlt`);
  }
  for (const naht of ['tabellenSicht', 'trageNach']) {
    if (typeof d[naht] !== 'function') throw new TypeError(`erzeugeEinlesen: ${naht} fehlt`);
  }
  const fsp = d.fsp || fsPromises;
  const liesPaket = d.liesPaket || lesePaketDatei;
  const jetzt = d.jetzt || (() => zeitpunktAus(new Date()));
  const herkunft = d.herkunft || ermittleHerkunft;
  const abstaende = Array.isArray(d.warteAbstaende) ? d.warteAbstaende : WARTE_ABSTAENDE_MS;
  const schlafe = d.schlafe || ((ms) => new Promise((fertig) => setTimeout(fertig, ms)));
  const { marken } = d;

  // Wiederholt einen Lauf, solange eine Sperre belegt ist, in den Abständen.
  async function wiederhole(lauf) {
    for (let versuch = 0; ; versuch += 1) {
      const ergebnis = await lauf();
      if (!ergebnis || ergebnis.nichtGenommen !== true || versuch >= abstaende.length)
        return ergebnis;
      await schlafe(abstaende[versuch]);
    }
  }

  function zaehlerNaht(wurzel) {
    const naht = d.sperrVerwaltung.zaehlerSperreFuer(wurzel);
    return (arbeit) => wiederhole(() => naht(arbeit));
  }

  async function neuerVorgang(wurzel) {
    const gezogen = await zieheVorgang(wurzel, { mitSperre: zaehlerNaht(wurzel) });
    return gezogen.ok ? gezogen.vorgang : null;
  }

  // Eine Klammer mit einem fertigen Plan; eine belegte Sperre wird abgewartet.
  async function klammer(wurzel, { vorgang, sperren = [], dateien = [], entsorgen }) {
    const plan = { dateien, belege: [], ...(entsorgen ? { entsorgen } : {}) };
    const vorbereiten = async () => ({
      ok: true,
      vorgang,
      zeitpunkt: jetzt(),
      herkunft: herkunft(),
      plan,
      ergebnis: null,
    });
    try {
      const ergebnis = await wiederhole(() =>
        d.absichtsProtokoll.fuehreAuftragDurch({ bereichsWurzel: wurzel, sperren, vorbereiten }),
      );
      if (ergebnis && ergebnis.nichtGenommen === true)
        return { ok: false, code: 'gesperrt', lagen: [], gegenstand: ergebnis.gegenstand };
      return ergebnis;
    } catch (err) {
      return { ok: false, code: 'unerwartet', lagen: [{ grund: alsText(err) }] };
    }
  }

  function trageNach(wurzel, relativePfade) {
    try {
      return (
        d.trageNach(
          wurzel,
          relativePfade.map((p) => absolut(wurzel, p)),
        ) === true
      );
    } catch {
      return false;
    }
  }

  // --- Vorschau ---------------------------------------------------------------------------

  /**
   * Vorschau und Plan, ohne zu schreiben (E3).
   *
   * @param {{wurzel: string, paketPfad: string, vorlagenOrdner?: string|null}} p
   * @returns {Promise<{ok: true, vorschau: object, plan: object}|{ok: false, code: string}>}
   */
  async function plane({ wurzel, paketPfad, vorlagenOrdner = null }) {
    let gesehen;
    try {
      gesehen = d.tabellenSicht(wurzel);
    } catch {
      gesehen = null;
    }
    if (!gesehen || gesehen.status !== 'ready' || !gesehen.sicht)
      return abweisung(EINLESE_CODES.indexNichtBereit, { status: gesehen ? gesehen.status : null });
    const vorhandeneMarken = await marken.alle(wurzel);
    return bildePlan({
      wurzel,
      paketPfad,
      liesPaket,
      sicht: gesehen.sicht,
      marken: vorhandeneMarken,
      vorlagenOrdner,
      fsp,
    });
  }

  // --- Rückweg ----------------------------------------------------------------------------

  // Entfernt die leeren angelegten Ordner, von tief nach flach.
  async function entferneOrdner(wurzel, ordner) {
    const sortiert = [...ordner].sort((a, b) => b.split('/').length - a.split('/').length);
    for (const o of sortiert) {
      try {
        await fsp.rmdir(absolut(wurzel, o));
      } catch (err) {
        // Nicht leer oder schon fort: Der Ordner bleibt, wie er ist.
        void err;
      }
    }
  }

  // Der Rückweg zu einer gelesenen Marke (E6).
  async function rueckweg(wurzel, gelesen) {
    const { marke } = gelesen;
    const entsorgen = [];
    const verblieben = [];
    for (const datei of marke.dateien) {
      const pfad = absolut(wurzel, datei.pfad);
      let daten;
      try {
        daten = await fsp.readFile(pfad);
      } catch (err) {
        if (err && err.code === 'ENOENT') continue;
        verblieben.push({ pfad: datei.pfad, grund: (err && err.code) || alsText(err) });
        continue;
      }
      if (sha256(daten) !== datei.sha256) {
        verblieben.push({ pfad: datei.pfad, grund: 'geaendert' });
        continue;
      }
      // Ein Text wird von der Klammer unmittelbar vor ihrer Marke noch einmal
      // verglichen; ein Bild nur hier, unmittelbar davor.
      entsorgen.push({
        pfad,
        gelesen: istText(datei.pfad) ? Buffer.from(daten).toString('utf8') : null,
      });
    }
    if (entsorgen.length > 0) {
      const vorgang = await neuerVorgang(wurzel);
      if (vorgang === null)
        return abweisung(EINLESE_CODES.rueckwegUnvollstaendig, {
          verblieben: marke.dateien.map((x) => ({ pfad: x.pfad, grund: 'zaehler' })),
        });
      const entsorgt = await klammer(wurzel, { vorgang, entsorgen });
      if (!entsorgt || entsorgt.ok !== true) {
        const lagen = (entsorgt && entsorgt.lagen) || [];
        return abweisung(EINLESE_CODES.rueckwegUnvollstaendig, {
          verblieben: [
            ...verblieben,
            ...entsorgen.map((e) => ({ pfad: relativZu(wurzel, e.pfad), grund: 'papierkorb' })),
          ],
          lagen,
        });
      }
    }
    await entferneOrdner(wurzel, marke.ordner);
    trageNach(
      wurzel,
      marke.dateien.map((x) => x.pfad),
    );
    if (verblieben.length > 0)
      return abweisung(EINLESE_CODES.rueckwegUnvollstaendig, { verblieben });
    const fort = await marken.entferne(gelesen);
    if (!fort.ok)
      return abweisung(EINLESE_CODES.rueckwegUnvollstaendig, { verblieben: [], marke: false });
    return { ok: true, entfernt: marke.dateien.map((x) => x.pfad) };
  }

  // --- Dritter Schritt -------------------------------------------------------------------

  // Ersetzt den Steckbrief des ersten Schritts durch den des Pakets.
  async function setzeRollenAus(wurzel, gelesen) {
    const { marke } = gelesen;
    const ohne = steckbriefOhneRollen(marke.steckbrief);
    if (!ohne.ok) return abweisung(EINLESE_CODES.rollenNichtGesetzt, { grund: ohne.code });
    const vorgang = await neuerVorgang(wurzel);
    if (vorgang === null) return abweisung(EINLESE_CODES.rollenNichtGesetzt, { grund: 'zaehler' });
    const ersetzt = await klammer(wurzel, {
      vorgang,
      dateien: [
        {
          pfad: absolut(wurzel, marke.steckbriefPfad),
          tabelle: marke.steckbriefPfad,
          gelesen: ohne.text,
          neu: marke.steckbrief,
        },
      ],
    });
    if (!ersetzt || ersetzt.ok !== true) {
      const lagen = (ersetzt && ersetzt.lagen) || [];
      const geaendert = lagen.some((l) => l && l.grund === 'conflict');
      return abweisung(
        geaendert ? EINLESE_CODES.steckbriefGeaendert : EINLESE_CODES.rollenNichtGesetzt,
        { lagen },
      );
    }
    trageNach(wurzel, [marke.steckbriefPfad]);
    return { ok: true };
  }

  // --- Anwenden ---------------------------------------------------------------------------

  // Erster Schritt: Ordner und Dateien der Struktur. Liefert die Marke oder eine
  // fertige Abweisung; im zweiten Fall ist nichts mehr da, was angelegt wurde.
  async function legeStrukturAn(wurzel, plan, vorgang) {
    const angelegt = await marken.legeAn(wurzel, {
      vorgang,
      zeitpunkt: jetzt(),
      phase: PHASEN.struktur,
      paket: { name: plan.paket.name, kennung: plan.paket.kennung, stand: plan.paket.stand },
      ordner: plan.ordner,
      dateien: plan.dateien.map((x) => ({ pfad: x.pfad, sha256: sha256(x.inhalt) })),
      steckbriefPfad: plan.steckbrief.pfad,
      steckbrief: plan.steckbrief.text,
    });
    if (!angelegt.ok)
      return abweisung(EINLESE_CODES.markeFehlgeschlagen, { grund: angelegt.grund });
    const gelesen = { pfad: angelegt.pfad, text: angelegt.text, marke: angelegt.marke };

    for (const ordner of plan.ordner) {
      try {
        await fsp.mkdir(absolut(wurzel, ordner));
      } catch (err) {
        if (!err || err.code !== 'EEXIST') {
          await entferneOrdner(wurzel, plan.ordner);
          await marken.entferne(gelesen);
          return abweisung(EINLESE_CODES.strukturFehlgeschlagen, {
            lagen: [{ datei: ordner, grund: (err && err.code) || alsText(err) }],
          });
        }
      }
    }
    const sperren = plan.tabellen.map((t) => ({ art: ART_DEFINITION, tabelle: t.pfad }));
    const geschrieben = await klammer(wurzel, {
      vorgang,
      sperren,
      dateien: plan.dateien.map((x) => ({
        pfad: absolut(wurzel, x.pfad),
        tabelle: x.pfad,
        gelesen: null,
        neu: x.inhalt,
        anlegen: true,
      })),
    });
    if (geschrieben && geschrieben.ok === true) return { ok: true, gelesen };
    const lagen = (geschrieben && geschrieben.lagen) || [];
    const vorhanden = lagen.filter((l) => l && l.grund === 'exists');
    if (vorhanden.length > 0) {
      // Vor der Marke der Klammer gescheitert: keine Zieldatei berührt.
      await entferneOrdner(wurzel, plan.ordner);
      await marken.entferne(gelesen);
      return abweisung(EINLESE_CODES.nameVorhanden, {
        faelle: vorhanden.map((l) => ({ pfad: relativZu(wurzel, l.datei), vorhanden: [] })),
      });
    }
    const zurueck = await rueckweg(wurzel, gelesen);
    return abweisung(EINLESE_CODES.strukturFehlgeschlagen, { lagen, rueckweg: zurueck });
  }

  /**
   * Wendet ein Einlesen an (E1). Plant neu und weist bei geändertem Stand ab.
   *
   * @param {{wurzel: string, paketPfad: string, signatur: string,
   *   vorlagenOrdner?: string|null}} p
   * @returns {Promise<object>} Bei Erfolg der Bericht `{ok: true, vorgang,
   *   dateien, tabellen, rollenGesetzt}`.
   */
  async function wende({ wurzel, paketPfad, signatur, vorlagenOrdner = null }) {
    const geplant = await plane({ wurzel, paketPfad, vorlagenOrdner });
    if (!geplant.ok) return geplant;
    if (geplant.vorschau.signatur !== signatur)
      return abweisung(EINLESE_CODES.standGeaendert, { vorschau: geplant.vorschau });
    let { plan } = geplant;

    // Der Zähler steht vor jeder Vorgangs-Kennung dieses Einlesens über allen
    // mitgebrachten.
    if (plan.hoechsterVorgang !== null) {
      const gehoben = await hebeVorgangMindestensAuf(wurzel, plan.hoechsterVorgang, {
        mitSperre: zaehlerNaht(wurzel),
      });
      if (!gehoben.ok)
        return abweisung(EINLESE_CODES.zaehlerFehlgeschlagen, { grund: gehoben.code });
    }
    const vorgang = await neuerVorgang(wurzel);
    if (vorgang === null) return abweisung(EINLESE_CODES.zaehlerFehlgeschlagen, {});
    // 4T-002772 (E5, E6): Anker-Belege und Merk-Datei bekommen ihren Inhalt mit
    // der Kennung dieses Vorgangs und der Identität des Empfängers, bevor die
    // Marke die Prüfsummen festhält.
    try {
      const angaben = { paket: plan.paket, vorgang, zeitpunkt: jetzt() };
      angaben.herkunft = herkunftsFelder(herkunft());
      plan = { ...plan, dateien: vervollstaendige(plan.dateien, angaben) };
    } catch (err) {
      return abweisung(EINLESE_CODES.strukturFehlgeschlagen, { lagen: [{ grund: alsText(err) }] });
    }

    marken.beginne(vorgang);
    try {
      const struktur = await legeStrukturAn(wurzel, plan, vorgang);
      if (!struktur.ok) return struktur;
      let { gelesen } = struktur;

      if (
        !trageNach(
          wurzel,
          plan.dateien.map((x) => x.pfad),
        )
      ) {
        const zurueck = await rueckweg(wurzel, gelesen);
        return abweisung(EINLESE_CODES.indexNichtBereit, { rueckweg: zurueck });
      }

      let ausgefuehrt = { ok: true, dateien: [], belege: [] };
      if (plan.anweisungen.length > 0) {
        try {
          ausgefuehrt = await d.schreibSchnittstelle.fuehreAuftragAus(wurzel, {
            anweisungen: plan.anweisungen,
          });
        } catch (err) {
          ausgefuehrt = { ok: false, code: 'unerwartet', lagen: [{ grund: alsText(err) }] };
        }
        if (!ausgefuehrt || ausgefuehrt.ok !== true) {
          const zurueck = await rueckweg(wurzel, gelesen);
          return abweisung(EINLESE_CODES.datenAbgewiesen, {
            grund: ausgefuehrt ? ausgefuehrt.code : null,
            lagen: (ausgefuehrt && ausgefuehrt.lagen) || [],
            rueckweg: zurueck,
          });
        }
      }

      const fortgeschrieben = await marken.schreibeFort(gelesen, { phase: PHASEN.rollen });
      if (fortgeschrieben.ok) gelesen = fortgeschrieben;
      if (plan.rollenSetzen) {
        const rollen = await setzeRollenAus(wurzel, gelesen);
        if (!rollen.ok) return { ...rollen, vorgang };
      }
      await marken.entferne(gelesen);

      const dateien = new Set(plan.dateien.map((x) => x.pfad));
      for (const p of [...(ausgefuehrt.dateien || []), ...(ausgefuehrt.belege || [])])
        dateien.add(relativZu(wurzel, p));
      return {
        ok: true,
        vorgang,
        dateien: [...dateien].sort(),
        tabellen: plan.tabellen,
        rollenGesetzt: plan.rollenSetzen,
      };
    } finally {
      marken.beende(vorgang);
    }
  }

  // --- Handgriffe der Übersicht (E5) ------------------------------------------------------

  // Die Marke eines Vorgangs, wenn auf ihr ein Handgriff stehen darf.
  async function markeFuerHandgriff(wurzel, vorgang, phase) {
    const gelesen = await marken.lies(wurzel, vorgang);
    if (gelesen === null) return abweisung(EINLESE_CODES.markeUnbekannt);
    if (await marken.laeuft(gelesen)) return abweisung(EINLESE_CODES.einlesenLaeuft);
    if (phase !== null && gelesen.marke.phase !== phase)
      return abweisung(EINLESE_CODES.markeUnbekannt, { phase: gelesen.marke.phase });
    return { ok: true, gelesen };
  }

  async function alsHandgriff(wurzel, vorgang, phase, arbeit) {
    const gefunden = await markeFuerHandgriff(wurzel, vorgang, phase);
    if (!gefunden.ok) return gefunden;
    const beansprucht = await marken.beanspruche(gefunden.gelesen);
    if (!beansprucht.ok) return anspruchAbgewiesen(beansprucht);
    try {
      return await arbeit(beansprucht);
    } finally {
      marken.beende(vorgang);
    }
  }

  /** «Einlesen zurücknehmen» zu einer Marke der Phase `struktur`. */
  function nimmZurueck({ wurzel, vorgang }) {
    return alsHandgriff(wurzel, vorgang, PHASEN.struktur, (gelesen) => rueckweg(wurzel, gelesen));
  }

  /** «Rollen des Pakets setzen» zu einer Marke der Phase `rollen`. */
  function setzeRollen({ wurzel, vorgang }) {
    return alsHandgriff(wurzel, vorgang, PHASEN.rollen, async (gelesen) => {
      const gesetzt = await setzeRollenAus(wurzel, gelesen);
      if (!gesetzt.ok) return gesetzt;
      await marken.entferne(gelesen);
      return { ok: true };
    });
  }

  /** «Hinweis entfernen»: die Marke allein, nichts sonst. */
  function verwirf({ wurzel, vorgang }) {
    return alsHandgriff(wurzel, vorgang, null, async (gelesen) => {
      const fort = await marken.entferne(gelesen);
      return fort.ok
        ? { ok: true }
        : abweisung(EINLESE_CODES.markeUnbekannt, { grund: fort.grund });
    });
  }

  /**
   * Die Marken des Bereichs für die Übersicht, ohne Inhalt der Dateien.
   *
   * @returns {Promise<Array<{vorgang: number, phase: string|null, paket: object|null,
   *   zeitpunkt: string|null, laeuft: boolean, unlesbar: boolean}>>}
   */
  async function markenFuerUebersicht(wurzel) {
    const alle = await marken.alle(wurzel);
    return alle.map((m) => ({
      vorgang: m.vorgang,
      phase: m.marke ? m.marke.phase : null,
      paket: m.marke ? m.marke.paket : null,
      zeitpunkt: m.marke ? m.marke.zeitpunkt || null : null,
      laeuft: m.laeuft === true,
      unlesbar: m.unlesbar === true,
    }));
  }

  return { plane, wende, nimmZurueck, setzeRollen, verwirf, markenFuerUebersicht };
}

module.exports = { WARTE_ABSTAENDE_MS, erzeugeEinlesen };
