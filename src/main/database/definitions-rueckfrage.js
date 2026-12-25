// 4T-002539 (Epic 3E-000267, F2 A, F9 A, O6): Die Rückfrage beim Speichern einer
// im Text geänderten Tabellen-Definition.
//
// **Wo sie greift.** Das Speichern im Editor (`file:save`, auch unter neuem
// Namen über `file:saveAs`) ruft sie nach dem Schutz der Definition und vor dem
// Schreiben. Suchen und Ersetzen im Bereich (`areaReplace:run`) kann nicht je
// Datei fragen; es ruft sie mit `ohneFrage` und führt eine verschiebende
// Änderung unter «Nicht ersetzt».
//
// **Was sie entscheidet.** Unverändert ist die Definition, wenn der Vergleich
// des Schutzes (`vergleicheDefinition`) keine Änderung an `db-table` meldet;
// dann kehrt sie sofort zurück, ohne zu lesen, zu erkennen oder zu zählen.
// Sonst:
//   - im Hintergrund (automatisches Speichern) wird nicht geschrieben
//     (`zurueckhalten`): Eine Rückfrage, die mitten im Tippen aufspringt, wäre ein
//     Übergriff, und still gespeichert bliebe eine verschiebende Änderung ohne
//     Rückfrage (Entscheidung des Product Owners vom 2026-11-06, O6);
//   - verschiebt die Änderung Daten (`schema-text-erkennung.js`), fragt sie mit
//     den Wegen «Nur den Text speichern» und «Abbrechen»;
//   - trifft eine Regel der neuen Definition vorhandene Datensätze, nennt sie
//     deren Zahl aus der gemeinsamen Zählung (`schema-regel-wirkung.js`), im
//     selben Fenster wie die Verschiebung oder allein mit «Speichern» und
//     «Abbrechen» (F9 A);
//   - sonst speichert das Speichern ohne Rückfrage.
// 4T-002638: Wechselt die Änderung die Ablage-Form, fragt sie zuerst mit der
// Meldung des Handgriffs «Ablage-Form wechseln» (`storage-form-count.js`,
// `storage-form-message.js`), mit «Speichern» und «Abbrechen»; nach «Speichern»
// folgen die übrigen Rückfragen wie ohne Wechsel.
// Die Wege stehen als Liste, damit ein weiterer Weg vorn hinzukommen kann.
//
// **Teil B (E-D, E-E, O9, O16, O17).** Ist die verschiebende Änderung ausführbar
// (`schema-text-ausfuehrung.js`), steht «Als Schema-Änderung ausführen» vorn;
// sonst nennt die Meldung den Grund. Seit N2 (2026-11-06) ebenso in der Rückfrage
// wegen Regel-Wirkung, dort vor «Speichern» und ohne Grund-Satz. Wird gespeichert, ohne dass «Als
// Schema-Änderung ausführen» oder «Nur den Text speichern» gewählt wurde, trägt
// sie für jede erkannte Änderung der sechs Arten einen Schema-Schritt in den zu
// schreibenden Text ein, in der festen Reihenfolge der Erkennung
// (`trageSchemaSchritteEin`); lässt sich einer nicht eintragen, bleibt der Text
// ohne Schritt, und die Antwort sagt es (`ohneSchritt`).
//
// Im Aus-Zustand der Erweiterung «Datenbank» erkennt und fragt sie nichts.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const {
  parseTableDefinition,
  istKarteiForm,
} = require('../../shared/database/table-definition.js');
const { frischerDateizugriff } = require('../documents/frisch-lesen.js');
const { vergleicheDefinition } = require('./definitions-schutz.js');
const { erkenneTextAenderungen } = require('./schema-text-erkennung.js');
const { leseTabellenBestand } = require('./record-auftrag-bestand.js');
const { bestandNachPlan, regelwidrigeDatensaetze } = require('./schema-regel-wirkung.js');
const { tabellenName } = require('./table-catalog.js');
const { trageSchemaSchritteEin } = require('./schema-schritt-eintrag.js');
const { erzeugeTextAusfuehrung } = require('./schema-text-ausfuehrung.js');
// 4T-002638 (Schritt 5): die Zählung und die Meldung des Handgriffs «Ablage-Form wechseln».
const { zaehleAblageFormWechsel } = require('./storage-form-count.js');
const { ablageFormMeldung } = require('../../shared/database/storage-form-message.js');

const PRAEFIX = 'database.textChange.';
const WEGE = Object.freeze({
  ausfuehren: 'ausfuehren',
  nurText: 'nurText',
  speichern: 'speichern',
  abbrechen: 'abbrechen',
});

// N3: der Bestand allein mit seiner Kopf-Datei, die den zusammengesetzten Text trägt.
function nurKopf(bestand) {
  const kopf = bestand.dateien.find((d) => d.kopf);
  const geteilt = bestand.dateien.some((d) => !d.kopf && d.karteikarte !== true);
  return geteilt && kopf ? { ...bestand, dateien: [kopf] } : bestand;
}

// E-E: die Schritte der erkannten Änderungen im zu schreibenden Text, ganz oder gar nicht.
// N4: mit der Zahl der Regel-Wirkung, sofern bestimmt, für den Umfang des Belegs.
function mitSchritten(text, erkennung, regel) {
  const liste = erkennung && Array.isArray(erkennung.aenderungen) ? erkennung.aenderungen : [];
  if (liste.length === 0 || typeof text !== 'string') return { lage: 'frei' };
  const eingetragen = trageSchemaSchritteEin(text, liste);
  if (!eingetragen.ok) return { lage: 'frei', ohneSchritt: true };
  const frei = { lage: 'frei', text: eingetragen.text, schritte: eingetragen.schritte };
  return typeof regel === 'number' ? { ...frei, regelwidrig: regel } : frei;
}

// N4: genau eine erkannte Änderung, und sie setzt die Pflicht-Angabe.
function alleinPflicht(erkennung) {
  const liste = erkennung && Array.isArray(erkennung.aenderungen) ? erkennung.aenderungen : [];
  return liste.length === 1 && liste[0].art === 'setRequired';
}

function ersetze(text, werte) {
  let s = String(text);
  for (const [name, wert] of Object.entries(werte || {}))
    s = s.split(`{${name}}`).join(String(wert == null ? '' : wert));
  return s;
}

// Eine Zeile je erkannter Änderung, mit den Feld-Namen.
function aenderungsZeile(aenderung, t) {
  const a = aenderung.angaben || {};
  const werte =
    aenderung.art === 'addField'
      ? { feld: a.feld && a.feld.name }
      : aenderung.art === 'moveField'
        ? { reihenfolge: (a.reihenfolge || []).join(', ') }
        : a;
  return `- ${ersetze(t(`${PRAEFIX}change.${aenderung.art}`), werte)}`;
}

/**
 * Baut die Rückfrage der Verdrahtung.
 *
 * @param {object} deps Nähte.
 * @param {(pfad: string, bereichsWurzel: string|null) => {status: string,
 *   sicht?: object, meta?: object}} deps.tabellenSicht Die Sicht ohne Puffer.
 * @param {() => boolean} deps.erweiterungAktiv Schalter der Erweiterung «Datenbank».
 * @param {(fenster: object|null, optionen: object) => Promise<{response: number}>}
 *   deps.frage Das Meldungs-Fenster (`dialog.showMessageBox`).
 * @param {(fenster: object|null, key: string) => string} deps.t Übersetzung im Fenster.
 * @param {object} [deps.fsp] Dateizugriff für den Bestand der Tabelle.
 * @param {{vorschau: Function, fuehreAus: Function}} [deps.schemaAuftrag] Teil B:
 *   der Schema-Auftrag für «Als Schema-Änderung ausführen»; ohne ihn kein solcher Weg.
 * @returns {(auftrag: {pfad: string, bereichsWurzel?: string|null, alterText:
 *   string|null, neuerText: string, hintergrund?: boolean, ohneFrage?: boolean,
 *   fenster?: object|null, schreibText?: string}) => Promise<{lage: string,
 *   nurText?: boolean, text?: string, schritte?: number[], ohneSchritt?: boolean,
 *   content?: string}>} Lagen: `frei` (speichern; mit `nurText` nach dieser Wahl,
 *   sonst mit `text` und `schritte`, wenn Schema-Schritte eingetragen sind, dazu nach
 *   N4 `regelwidrig`, sofern gezählt, oder `ohneSchritt`), `zurueckhalten`, `abgebrochen`, `ausgefuehrt` (mit `content`,
 *   dem neuen Stand der Datei), `abgewiesen` (mit `fehler`, dem Satz der Abweisung)
 *   und, mit `ohneFrage`, `verschiebend` sowie `ablageForm` (4T-002638).
 */
function erzeugeDefinitionsRueckfrage({
  tabellenSicht,
  erweiterungAktiv,
  frage,
  t,
  fsp,
  schemaAuftrag,
}) {
  if (typeof frage !== 'function' || typeof t !== 'function')
    throw new TypeError('erzeugeDefinitionsRueckfrage: frage und t sind Pflicht');
  const zugriff = fsp || frischerDateizugriff;
  const ausfuehrung = erzeugeTextAusfuehrung({ schemaAuftrag, frage, t, fsp: zugriff });

  // Die Lage der Sicht und die Wurzel des Bereichs der Datei.
  function lageVon(pfad, bereichsWurzel) {
    const lage = (typeof tabellenSicht === 'function' && tabellenSicht(pfad, bereichsWurzel)) || {};
    const wurzel = lage.meta && typeof lage.meta.wurzel === 'string' ? lage.meta.wurzel : null;
    return { lage, wurzel: wurzel || bereichsWurzel };
  }

  // Die Zahl der Datensätze, die unter der neuen Definition neu eine Regel
  // verletzen; null, wenn sie sich nicht bestimmen lässt.
  // N4: `zusammengesetzt` falsch, wenn `neuerText` allein der Text der Kopf-Datei
  // ist (Ersetzen im Bereich je physischer Datei).
  async function regelWirkung(pfad, bereichsWurzel, neuerText, zusammengesetzt = true) {
    try {
      const definition = parseTableDefinition(extractFrontmatter(neuerText).data);
      if (!definition.istTabelle) return null;
      const bestand = await leseTabellenBestand(zugriff, pfad, tabellenName(pfad), {
        nurLesen: true,
      });
      if (!bestand.ok) return null;
      const { lage, wurzel } = lageVon(pfad, bereichsWurzel);
      const sicht = lage.status === 'ready' ? lage.sicht || null : null;
      const plan = {
        dateien: [{ pfad, neu: neuerText }],
        definition,
        kartei: istKarteiForm(definition),
      };
      const wirkung = await regelwidrigeDatensaetze({
        bereichsWurzel: wurzel,
        sicht,
        fsp: zugriff,
        vorher: bestand,
        // N3: Bei einer geteilten Tabelle ist `neuerText` der zusammengesetzte Stand
        // aller Teile (Lese-Weg des Speicherns); er steht allein für den ganzen
        // Bestand, sonst zählten die Datensätze der Folge-Segmente doppelt und in
        // ihrem alten Stand.
        nachher: bestandNachPlan(zusammengesetzt ? nurKopf(bestand) : bestand, plan),
      });
      return wirkung.zahl;
    } catch (err) {
      console.warn('Wirkung der geänderten Definition nicht bestimmbar:', pfad, err);
      return null;
    }
  }

  // 4T-002638 (Schritt 5): Die Zahlen der Rückfrage bei geänderter Ablage-Form aus
  // derselben Zählung wie die Vorschau des Handgriffs, am gespeicherten Bestand;
  // null, wenn sie sich nicht bestimmen lassen.
  async function ablageFormZahlen(pfad, bereichsWurzel) {
    try {
      const bestand = await leseTabellenBestand(zugriff, pfad, tabellenName(pfad), {
        nurLesen: true,
      });
      if (!bestand.ok) return null;
      const { lage } = lageVon(pfad, bereichsWurzel);
      const sicht = lage.status === 'ready' ? lage.sicht || null : null;
      const gezaehlt = await zaehleAblageFormWechsel({ bestand, sicht, fsp: zugriff });
      return gezaehlt.ok ? gezaehlt.zahlen : null;
    } catch (err) {
      console.warn('Folgen des Wechsels der Ablage-Form nicht bestimmbar:', pfad, err);
      return null;
    }
  }

  // Die Rückfrage bei geänderter Ablage-Form: dieselbe Meldung wie der Handgriff,
  // dazu der Satz, dass dieser Weg die Belege nicht überträgt. Liefert den
  // gewählten Weg: Nach «Speichern» läuft das Speichern weiter wie ohne diese
  // Rückfrage, samt einer Rückfrage wegen Verschiebung oder Regel-Wirkung, und
  // schreibt danach denselben Definitions-Beleg; «Abbrechen» speichert nicht.
  async function frageAblageForm(fenster, auftrag, erkennung) {
    const tt = (key) => t(fenster, key);
    const zahlen = (await ablageFormZahlen(auftrag.pfad, auftrag.bereichsWurzel)) || {
      richtung: erkennung.ablageForm.neu === 'tabelle' ? 'zuTabelle' : 'zuKartei',
    };
    const meldung = ablageFormMeldung(zahlen, tt, {
      tabelle: tabellenName(auftrag.pfad),
      textWeg: true,
    });
    const wege = [WEGE.speichern, WEGE.abbrechen];
    const antwort = await frage(fenster, {
      type: 'warning',
      title: tt(`${PRAEFIX}title`),
      message: meldung.nachricht,
      detail: meldung.zeilen.join('\n'),
      buttons: wege.map((w) => tt(`${PRAEFIX}weg.${w}`)),
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    return wege[antwort && Number.isInteger(antwort.response) ? antwort.response : -1];
  }

  async function stelleFrage(fenster, auftrag, erkennung, regel) {
    const { pfad } = auftrag;
    const tt = (key) => t(fenster, key);
    const verschiebend = !!(erkennung && erkennung.verschiebend);
    // E-D: die Ausführbarkeit; null, wenn der Weg nicht angeboten wird. N2 vom
    // 2026-11-06: auch in der Rückfrage wegen Regel-Wirkung (etwa die fehlende
    // Zelle eines am Ende ergänzten Feldes, die der Auftrag mitschreibt).
    const pruefung = erkennung
      ? await ausfuehrung.pruefe({
          ...auftrag,
          wurzel: lageVon(pfad, auftrag.bereichsWurzel).wurzel,
          erkennung,
        })
      : null;
    const ausfuehrbar = !!(pruefung && pruefung.ok);
    const zeilen = [];
    if (verschiebend) {
      zeilen.push(tt(`${PRAEFIX}changesHeading`));
      for (const a of erkennung.aenderungen) zeilen.push(aenderungsZeile(a, tt));
      if (erkennung.sonstige) zeilen.push(`- ${tt(`${PRAEFIX}change.sonstige`)}`);
    }
    if (regel > 0)
      zeilen.push(
        ersetze(tt(`${PRAEFIX}ruleImpact.${regel === 1 ? 'one' : 'other'}`), { n: regel }),
      );
    // N2: Ohne Verschiebung erscheint der Hinweis nur bei ausführbarer Änderung, ohne Grund-Satz.
    if (!verschiebend && ausfuehrbar) zeilen.push('', tt(`${PRAEFIX}executeNote`));
    if (verschiebend) {
      zeilen.push('');
      if (ausfuehrbar) zeilen.push(tt(`${PRAEFIX}executeNote`));
      else if (pruefung) zeilen.push(ausfuehrung.grundText(fenster, pruefung));
      zeilen.push(tt(`${PRAEFIX}textOnlyNote`));
    }
    const wege = [
      ...(ausfuehrbar ? [WEGE.ausfuehren] : []),
      verschiebend ? WEGE.nurText : WEGE.speichern,
      WEGE.abbrechen,
    ];
    const abbrechen = wege.indexOf(WEGE.abbrechen);
    const antwort = await frage(fenster, {
      type: 'warning',
      title: tt(`${PRAEFIX}title`),
      message: ersetze(tt(`${PRAEFIX}${verschiebend ? 'verschiebend' : 'regel'}`), {
        tabelle: tabellenName(pfad),
      }),
      detail: zeilen.join('\n'),
      buttons: wege.map((w) => tt(`${PRAEFIX}weg.${w}`)),
      defaultId: abbrechen,
      cancelId: abbrechen,
      noLink: true,
    });
    const gewaehlt = wege[antwort && Number.isInteger(antwort.response) ? antwort.response : -1];
    if (gewaehlt === WEGE.nurText) return { lage: 'frei', nurText: true };
    if (gewaehlt === WEGE.speichern) return mitSchritten(auftrag.schreibText, erkennung, regel);
    if (gewaehlt === WEGE.ausfuehren)
      return ausfuehrung.fuehreAus(
        fenster,
        pruefung,
        aenderungsZeile(pruefung.aenderung, tt).slice(2),
      );
    return { lage: 'abgebrochen' };
  }

  return async function frageDefinitionsAenderung({
    pfad,
    bereichsWurzel = null,
    alterText,
    neuerText,
    hintergrund = false,
    ohneFrage = false,
    fenster = null,
    schreibText,
    merkeSchreiben,
  }) {
    if (typeof erweiterungAktiv === 'function' && !erweiterungAktiv()) return { lage: 'frei' };
    if (!vergleicheDefinition(alterText, neuerText).tabelleGeaendert) return { lage: 'frei' };
    if (hintergrund) return { lage: 'zurueckhalten' };
    const erkennung = erkenneTextAenderungen(alterText, neuerText);
    // E-E: Die Schritte kommen in den Text, der geschrieben wird; das Ersetzen
    // im Bereich reicht ihn mit seinen Zeilen-Enden, das Speichern den neuen Text.
    const zuSchreiben = typeof schreibText === 'string' ? schreibText : neuerText;
    if (ohneFrage) {
      // 4T-002638 (Schritt 5, Nachbesserung): Eine geänderte Ablage-Form ersetzt das
      // Ersetzen im Bereich ebenso nicht, mit eigener Lage und eigenem Grund unter
      // «Nicht ersetzt»; trifft sie mit einer verschiebenden Änderung zusammen,
      // gilt deren Lage.
      if (erkennung && erkennung.verschiebend) return { lage: 'verschiebend' };
      if (erkennung && erkennung.ablageForm) return { lage: 'ablageForm' };
      // N4: Die Zahl für den Beleg wird nur gezählt, wo sie im Beleg steht.
      const zahl = alleinPflicht(erkennung)
        ? await regelWirkung(pfad, bereichsWurzel, neuerText, false)
        : null;
      return mitSchritten(zuSchreiben, erkennung, zahl);
    }
    // 4T-002638 (Schritt 5): Eine geänderte Ablage-Form fragt mit der Meldung des
    // Handgriffs, vor jeder anderen Rückfrage.
    if (
      erkennung &&
      erkennung.ablageForm &&
      (await frageAblageForm(fenster, { pfad, bereichsWurzel }, erkennung)) !== WEGE.speichern
    )
      return { lage: 'abgebrochen' };
    const regel =
      typeof alterText === 'string' ? await regelWirkung(pfad, bereichsWurzel, neuerText) : null;
    if (!(erkennung && erkennung.verschiebend) && !(regel > 0))
      return mitSchritten(zuSchreiben, erkennung, regel);
    const auftrag = {
      pfad,
      bereichsWurzel,
      alterText,
      neuerText,
      schreibText: zuSchreiben,
      merkeSchreiben,
    };
    return stelleFrage(fenster, auftrag, erkennung, regel);
  };
}

module.exports = { erzeugeDefinitionsRueckfrage, RUECKFRAGE_WEGE: WEGE };
