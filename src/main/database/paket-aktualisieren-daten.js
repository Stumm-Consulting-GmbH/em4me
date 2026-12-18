// 4T-002929 (Epic 3E-000269, Entwurf E4, E5, E6 und E7): die Datensätze der
// neuen Tabellen einer Aktualisierung als zweiter Auftrag.
//
// Zuständigkeit in einem Satz: nach der Klammer der Aktualisierung die
// Datensätze aller neuen Tabellen als einen Auftrag an die geprüfte
// Schreib-Schnittstelle geben, mit einer Marke, die einen gescheiterten Schritt
// festhält, und den Handgriffen, ihn zu wiederholen oder zu verwerfen.
//
// **Ablauf** (E4, E5): Die Vorbereitung der Aktualisierung legt unter den
// Sperren nach dem Ziehen ihres Vorgangs die Marke an (`merkeVor`), sofern eine
// neue Tabelle Datensätze trägt. `umDieKlammer` führt die Klammer aus: Scheitert
// sie vor ihrer eigenen Marke, verschwindet die Marke; scheitert sie danach
// («teilweise geschrieben»), stellt der Wiederanlauf die Struktur fertig, und die
// Marke bleibt für die Datensätze stehen. Gelingt sie, werden die neuen Dateien im Index
// nachgetragen und die Datensätze geschrieben. Gelingen auch sie, verschwindet
// die Marke, sonst bleibt sie stehen, und die Tabellen stehen ohne Datensätze
// da. Die Aktualisierung gilt in beiden Fällen (`ok: true`); einen Rückweg gibt
// es nicht.
//
// **Marke**: am Ort der Einlese-Marke unter dem Präfix `aktualisieren-` mit der
// einzigen Phase `daten`; sie hält Paket, Vorgang und je neuer Tabelle Name,
// Pfad und Zahl der Datensätze fest, dazu die neuen Dateien und Ordner. Das
// Einlesen sieht sie nicht.
//
// **Handgriffe**: `trageDatenNach` schreibt die Datensätze erneut, nur mit
// derselben Paket-Kennung und demselben Stand, bei einer Marke, die nicht läuft,
// und über Tabellen ohne Datensatz; die Leere sichert gegen doppelte
// Datensätze. `verwirfDaten` entfernt die Marke, `offeneDaten` liefert die
// Übersicht. Die Oberfläche dazu gehört zu 4T-002775.
//
// **Ohne Datenschritt** (`ohneDatenSchritt`): Eine Aktualisierung ohne
// verdrahteten Datenschritt legt neue Tabellen ohne Datensätze nicht still an,
// sondern weist eine Lieferung ab, deren neue Tabellen Datensätze tragen, und
// zwar vor der Klammer (`vorab`). Einen Index-Nachtrag kennt sie nicht.
//
// Kein Electron. Geschrieben wird allein über die Schreib-Schnittstelle und
// die Marke.
'use strict';

const fsPromises = require('node:fs').promises;

const { leseTabellenBestand } = require('./record-auftrag-bestand.js');
const { LAGEN } = require('./record-auftrag-pruefung.js');
const {
  EINLESE_CODES,
  abweisung,
  anspruchAbgewiesen,
  absolut,
} = require('./paket-einlesen-codes.js');
const { AKTUALISIEREN_CODES } = require('./paket-aktualisieren-felder.js');
const {
  tabellenDateienFormGut,
  datensaetzeDerLieferung,
} = require('./paket-aktualisieren-neue-tabellen.js');

const istObjekt = (wert) => wert !== null && typeof wert === 'object' && !Array.isArray(wert);

function alsText(fehler) {
  return fehler && fehler.message ? fehler.message : String(fehler);
}

// Das Ergebnis je neuer Tabelle (E6): `angelegt` ist die Zahl der Datensätze,
// die stehen.
function mitAngelegt(tabellenAnlage, gelungen) {
  return (tabellenAnlage || []).map((t) => ({ ...t, angelegt: gelungen ? t.datensaetze : 0 }));
}

// Die Klammer ist nach ihrer eigenen Marke gescheitert: Ihr Protokoll steht,
// und der Wiederanlauf stellt die Struktur nur vorwärts fertig.
function nachDerMarke(r) {
  const lagen = r && Array.isArray(r.lagen) ? r.lagen : [];
  return (
    !!r &&
    (r.code === LAGEN.teilweiseGeschrieben ||
      lagen.some((l) => l && l.code === LAGEN.teilweiseGeschrieben))
  );
}

/**
 * Die Aktualisierung ohne verdrahteten Datenschritt: Sie läuft wie bisher,
 * weist aber eine Lieferung ab, deren neue Tabellen Datensätze tragen.
 */
const ohneDatenSchritt = Object.freeze({
  // Vor der Klammer, damit kein Zähler und kein Vorgang angefasst ist.
  vorab(neu) {
    return neu && neu.anweisungen.length > 0
      ? abweisung(AKTUALISIEREN_CODES.ohneDatenSchritt)
      : null;
  },
  async merkeVor(_wurzel, { neu }) {
    if (neu.anweisungen.length === 0) return { ok: true, gelesen: null };
    return abweisung(AKTUALISIEREN_CODES.ohneDatenSchritt);
  },
  async umDieKlammer(_wurzel, _zustand, klammer) {
    const r = await klammer();
    if (!r || r.ok !== true) return r;
    return { ...r, tabellenAnlage: mitAngelegt(r.tabellenAnlage, true), daten: null };
  },
});

/**
 * Erzeugt den Datenschritt der Aktualisierung.
 *
 * @param {object} deps
 * @param {{fuehreAuftragAus: Function}} deps.schreibSchnittstelle **Pflicht.**
 * @param {(wurzel: string, pfade: string[]) => boolean} deps.trageNach **Pflicht.**
 *   Nachtragen im Index (`backlinks.trageDateienNach`), mit absoluten Pfaden.
 * @param {object} deps.marken **Pflicht.** `erzeugeMarken` mit `ARTEN.aktualisieren`.
 * @param {object} [deps.fsp] Dateizugriff für den Bestand der Tabellen.
 * @returns {{merkeVor: Function, umDieKlammer: Function, trageDatenNach: Function,
 *   verwirfDaten: Function, offeneDaten: Function}}
 */
function erzeugeDatenSchritt(deps) {
  const d = istObjekt(deps) ? deps : {};
  for (const naht of ['schreibSchnittstelle', 'marken']) {
    if (!istObjekt(d[naht])) throw new TypeError(`erzeugeDatenSchritt: ${naht} fehlt`);
  }
  if (typeof d.trageNach !== 'function')
    throw new TypeError('erzeugeDatenSchritt: trageNach fehlt');
  const fsp = d.fsp || fsPromises;
  const { marken } = d;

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

  // Index nachtragen, dann alle Datensätze als ein Auftrag; null, wenn alle stehen.
  async function schreibe(wurzel, marke, anweisungen) {
    if (!trageNach(wurzel, marke.dateien))
      return { grund: EINLESE_CODES.indexNichtBereit, lagen: [] };
    let r;
    try {
      r = await d.schreibSchnittstelle.fuehreAuftragAus(wurzel, { anweisungen });
    } catch (err) {
      r = { ok: false, code: 'unerwartet', lagen: [{ grund: alsText(err) }] };
    }
    if (r && r.ok === true) return null;
    return { grund: (r && r.code) || 'unerwartet', lagen: (r && r.lagen) || [] };
  }

  /**
   * Legt unter den Sperren der Aktualisierung die Marke an, wenn eine neue
   * Tabelle Datensätze trägt (E5), und vermerkt den Vorgang als laufend.
   *
   * @param {string} wurzel
   * @param {{vorgang: number, zeitpunkt: string, lieferung: object, neu: object}} p
   * @returns {Promise<{ok: true, gelesen: object|null}|{ok: false, code: string}>}
   */
  async function merkeVor(wurzel, { vorgang, zeitpunkt, lieferung, neu }) {
    if (neu.anweisungen.length === 0) return { ok: true, gelesen: null };
    const { id, revision, name } = lieferung.beschreibung;
    const angelegt = await marken.legeAn(wurzel, {
      vorgang,
      zeitpunkt,
      phase: 'daten',
      paket: { name: typeof name === 'string' ? name : null, kennung: id, stand: revision },
      tabellen: neu.tabellen.map((t) => ({
        name: t.name,
        pfad: t.pfad,
        datensaetze: t.datensaetze,
      })),
      dateien: neu.dateien.map((x) => x.pfad),
      ordner: neu.ordner,
    });
    if (!angelegt.ok)
      return abweisung(EINLESE_CODES.markeFehlgeschlagen, { grund: angelegt.grund });
    marken.beginne(vorgang);
    return {
      ok: true,
      gelesen: { pfad: angelegt.pfad, text: angelegt.text, marke: angelegt.marke },
    };
  }

  /**
   * Führt die Klammer der Aktualisierung aus und danach die Datensätze (E4, E6).
   *
   * @param {string} wurzel
   * @param {{marke: object|null, neu: object|null}} zustand Von der Vorbereitung
   *   gefüllt: die Marke (`merkeVor`) und die Planung der neuen Tabellen.
   * @param {() => Promise<object>} klammer
   * @returns {Promise<object>} Das Ergebnis der Klammer; bei Erfolg ergänzt um
   *   `angelegt` je Eintrag von `tabellenAnlage` und `daten`, das null ist, wenn
   *   alle Datensätze stehen, sonst `{vorgang, grund, lagen}`; ohne Datensätze
   *   und mit misslungenem Index-Nachtrag dazu `indexNachgetragen: false`. Ist
   *   die Klammer nach ihrer Marke gescheitert, bleibt ihr Ergebnis (`ok:
   *   false`), ergänzt um `daten`, und die Marke steht.
   */
  async function umDieKlammer(wurzel, zustand, klammer) {
    try {
      const r = await klammer();
      if (!r || r.ok !== true) {
        // Nach der Marke der Klammer: Die Struktur entsteht im Wiederanlauf,
        // die Datensätze bleiben über die Marke nachtragbar (wie beim Einlesen).
        if (zustand.marke && nachDerMarke(r)) {
          const { vorgang } = zustand.marke.marke;
          return { ...r, daten: { vorgang, grund: r.code, lagen: r.lagen || [] } };
        }
        if (zustand.marke) await marken.entferne(zustand.marke);
        return r;
      }
      if (!zustand.marke) {
        const pfade = zustand.neu ? zustand.neu.dateien.map((x) => x.pfad) : [];
        const im = pfade.length === 0 || trageNach(wurzel, pfade);
        return {
          ...r,
          tabellenAnlage: mitAngelegt(r.tabellenAnlage, true),
          daten: null,
          ...(im ? {} : { indexNachgetragen: false }),
        };
      }
      const { marke } = zustand.marke;
      const fehlt = await schreibe(wurzel, marke, zustand.neu.anweisungen);
      if (fehlt === null) await marken.entferne(zustand.marke);
      return {
        ...r,
        tabellenAnlage: mitAngelegt(r.tabellenAnlage, fehlt === null),
        daten: fehlt === null ? null : { vorgang: marke.vorgang, ...fehlt },
      };
    } finally {
      if (zustand.marke) marken.beende(zustand.marke.marke.vorgang);
    }
  }

  // --- Handgriffe (E5) --------------------------------------------------------------------

  async function alsHandgriff(wurzel, vorgang, arbeit) {
    const gelesen = typeof wurzel === 'string' ? await marken.lies(wurzel, vorgang) : null;
    if (gelesen === null) return abweisung(EINLESE_CODES.markeUnbekannt);
    if (await marken.laeuft(gelesen)) return abweisung(EINLESE_CODES.einlesenLaeuft);
    const beansprucht = await marken.beanspruche(gelesen);
    if (!beansprucht.ok) return anspruchAbgewiesen(beansprucht);
    try {
      return await arbeit(beansprucht);
    } finally {
      marken.beende(vorgang);
    }
  }

  // Jede Tabelle der Marke steht und trägt keinen Datensatz.
  async function leer(wurzel, tabellen) {
    for (const t of tabellen) {
      const bestand = await leseTabellenBestand(fsp, absolut(wurzel, t.pfad), t.pfad);
      if (!bestand.ok) return abweisung(EINLESE_CODES.datenAbgewiesen, { lagen: [bestand.lage] });
      if (bestand.dateien.some((x) => x.records.size > 0))
        return abweisung(AKTUALISIEREN_CODES.datenTabelleNichtLeer, { tabelle: t.name });
    }
    return null;
  }

  /**
   * «Datensätze erneut schreiben» zu einer stehenden Marke.
   *
   * @param {{wurzel: string, vorgang: number, lieferung: object,
   *   vorlagenOrdner?: string|null}} p Die Lieferung derselben Fassung.
   * @returns {Promise<object>} `{ok: true, tabellen: [{name, pfad, datensaetze,
   *   angelegt}]}`, `{ok: false, code: 'datenAbgewiesen', grund, lagen}` bei
   *   erneutem Scheitern (die Marke bleibt) oder eine Abweisung.
   */
  function trageDatenNach({ wurzel, vorgang, lieferung, vorlagenOrdner = null }) {
    return alsHandgriff(wurzel, vorgang, async (gelesen) => {
      const { marke } = gelesen;
      const form =
        istObjekt(lieferung) &&
        istObjekt(lieferung.beschreibung) &&
        Array.isArray(lieferung.beschreibung.files) &&
        istObjekt(lieferung.tabellen) &&
        Object.values(lieferung.tabellen).every(istObjekt) &&
        tabellenDateienFormGut(lieferung);
      if (!form) return abweisung(AKTUALISIEREN_CODES.datenAnderesPaket);
      const { id, revision } = lieferung.beschreibung;
      if (id !== marke.paket.kennung || revision !== marke.paket.stand)
        return abweisung(AKTUALISIEREN_CODES.datenAnderesPaket);
      const geplant = await datensaetzeDerLieferung(
        lieferung,
        marke.tabellen,
        wurzel,
        vorlagenOrdner,
      );
      if (!geplant.ok) return geplant;
      const nichtLeer = await leer(wurzel, marke.tabellen);
      if (nichtLeer) return nichtLeer;
      const fehlt = await schreibe(wurzel, marke, geplant.anweisungen);
      if (fehlt !== null) return abweisung(EINLESE_CODES.datenAbgewiesen, fehlt);
      await marken.entferne(gelesen);
      return { ok: true, tabellen: marke.tabellen.map((t) => ({ ...t, angelegt: t.datensaetze })) };
    });
  }

  /** «Hinweis entfernen»: die Marke allein; die Tabellen bleiben ohne Datensätze. */
  function verwirfDaten({ wurzel, vorgang }) {
    return alsHandgriff(wurzel, vorgang, async (gelesen) => {
      const fort = await marken.entferne(gelesen);
      return fort.ok
        ? { ok: true }
        : abweisung(EINLESE_CODES.markeUnbekannt, { grund: fort.grund });
    });
  }

  /**
   * Die offenen Marken des Bereichs für die Übersicht.
   *
   * @returns {Promise<Array<{vorgang: number, paket: object|null, zeitpunkt:
   *   string|null, tabellen: Array<object>, laeuft: boolean, unlesbar: boolean}>>}
   */
  async function offeneDaten(wurzel) {
    const alle = await marken.alle(wurzel);
    return alle.map((m) => ({
      vorgang: m.vorgang,
      paket: m.marke ? m.marke.paket : null,
      zeitpunkt: m.marke ? m.marke.zeitpunkt || null : null,
      tabellen: m.marke && Array.isArray(m.marke.tabellen) ? m.marke.tabellen : [],
      laeuft: m.laeuft === true,
      unlesbar: m.unlesbar === true,
    }));
  }

  return { merkeVor, umDieKlammer, trageDatenNach, verwirfDaten, offeneDaten };
}

module.exports = { ohneDatenSchritt, erzeugeDatenSchritt };
