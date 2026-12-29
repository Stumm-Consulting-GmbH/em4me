// Plan des Speicherns an einem gelesenen Stand, Ankündigung des ersten Teilens,
// Antwort des Schreib-Bausteins, Rückfrage und Beleg einer geänderten
// Tabellen-Definition und Prüfung einer Karteikarte für die beiden Schreibwege
// Speichern und Speichern unter (src/main/ipc/files.js).
//
// Ausgelagert aus files.js beim Nachzug des Zug-Zweigs 3E-000406 auf das
// Release 1.164.0, damit der Kanal-Satz in seinem Zeilen-Budget bleibt: Beide
// Seiten der Zusammenführung brachten hier Funktion mit (der Zug die Rückfrage
// und den Beleg, der Integrationsstand das Schreiben über den Baustein). Fünf
// Funktionen sind unverändert verschoben; `frageDefinition` ist dabei an den
// Baustein angepasst (Vorab-Urteil, Angabe `gefragt`), und `vorlaufGilt` ist
// neu. Die Kanäle selbst bleiben in files.js.
// Eigener Zustand: keiner; jede Funktion arbeitet mit den übergebenen
// Abhängigkeiten.
'use strict';

const path = require('node:path');
const { KEIN_UTF8 } = require('../documents/text-bytes');
const selbstSchreib = require('../documents/self-write');
const { urteileDefinitionVorab } = require('../documents/schreib-reihe');
const { isInFolder, planeTeilung, fremdeTeilDatei } = require('../documents/document-parts-io');
const { abweisungsText, vergleicheDefinition } = require('../database/definitions-schutz');

/**
 * Erzeugt die Speicher-Wege der Kanäle `file:save` und `file:saveAs`.
 *
 * @param {object} deps
 * @param {Function} deps.areaOfWindow Bereich eines Fensters.
 * @param {object} deps.dialog Dialoge von Electron (Ankündigung des Teilens).
 * @param {Function} deps.tForWindow Übersetzung für ein Fenster.
 * @param {object} deps.saveGuard Stand-Prüfung vor dem Überschreiben.
 * @param {Function} [deps.speicherPruefung] Prüfung einer Karteikarte (4T-002404).
 * @param {Function} [deps.definitionsBeleg] Beleg einer geänderten Definition (4T-002400).
 * @param {Function} [deps.definitionsRueckfrage] Rückfrage bei geänderter Definition (4T-002539).
 * @returns {{pruefeUndPlane: Function, frageTeilung: Function, bausteinAntwort: Function,
 *   belegeDefinition: Function, frageDefinition: Function, vorlaufGilt: Function,
 *   pruefeKarteikarte: Function}}
 */
function erzeugeSpeicherWege(deps) {
  const {
    areaOfWindow,
    dialog,
    tForWindow,
    saveGuard,
    speicherPruefung,
    definitionsBeleg,
    definitionsRueckfrage,
  } = deps;

  // 4T-002875: Prüfungen und Plan des Speicherns an einem gelesenen Stand, für
  // Vorlauf und Schreib-Abschnitt dieselben. Liefert `{ antwort }` bei einem
  // Halt, sonst den Plan samt der Angabe, ob das erste Teilen ansteht.
  async function pruefeUndPlane(stand, absolute, normalized, expected, owner) {
    // Ein Lesevorgang deckt alle Zwecke ab: Aenderungsprotokoll,
    // Konflikt-Pruefung, Sicherung der ueberschriebenen Fassung und seit
    // 4T-001291 (Epic 3E-000224) den Bestand der Teile eines geteilten
    // Dokuments. Ob ein Dokument geteilt ist, steht in seiner Datei; wer das
    // nicht liest, schriebe den zusammengesetzten Text in die Kopf-Datei.
    //
    // 4T-001292 (Epic 3E-000224): Fehlt ein Teil oder laesst er sich nicht
    // lesen, wird NICHT geschrieben. Ein Schreiben aus dem unvollstaendigen
    // Puffer verloere den fehlenden Teil endgueltig, und ein nur verspaetet
    // eintreffender Teil (Synchronisation) ergaebe hinterher einen Mischtext.
    // Die Sperre sitzt hier im Haupt-Prozess als zweite Linie hinter dem
    // Nur-Lese-Zustand des Reiters. 4T-002875: Ein unlesbarer Teil endet seither
    // ebenso und nicht mehr als roher Lesefehler.
    if (!stand.ok && stand.code === 'part-missing') {
      const fehlend = stand.fehlenderTeil !== undefined ? [stand.fehlenderTeil] : [];
      return { antwort: { ok: false, reason: 'partsMissing', fehlend } };
    }
    // 4T-003456 (Story 4S-001314): Die Datei oder einer ihrer Teile liesse sich
    // nicht unveraendert zurueckschreiben. Das gilt auch ohne `expected` und fuer
    // ein erzwungenes Speichern; keine Antwort des Anwenders erlaubt es.
    if (stand.reason === KEIN_UTF8) {
      return { antwort: bausteinAntwort(owner, { ...stand, pfad: stand.pfad || absolute }) };
    }
    // Laesst sich der Stand nicht lesen, obwohl er geprueft werden soll,
    // wird nicht blind geschrieben (eine fehlende Datei ist Neuanlage).
    if (!stand.ok && expected !== null && stand.code !== 'ENOENT') {
      return { antwort: { ok: false, code: stand.code || 'unknown', error: stand.error } };
    }
    if (stand.ok && stand.fehlend && stand.fehlend.length > 0) {
      // Nachtrag vom 2026-12-23 (Antwort 122): Reißt eine ausgelassene Datei die
      // Lücke, nennt die Meldung sie statt eines fehlenden Teils.
      const { fehlend } = stand;
      const ausgelassen = stand.ausgelassen.length > 0 ? stand.ausgelassen : undefined;
      return { antwort: { ok: false, reason: 'partsMissing', fehlend, ausgelassen } };
    }
    const previousText = stand.ok ? stand.text : null;
    // Bei einem geteilten Dokument ist der Vergleichsstand der
    // ZUSAMMENGESETZTE Stand aller Teile. Gegen die Kopf-Datei allein
    // verglichen meldete jedes Speichern einen Konflikt, den es nicht gibt.
    // Ohne `expected` meldet istKonflikt nie einen Konflikt. Seit 4T-002876
    // bringt deshalb auch das erzwungene Speichern nach dem Dialog den dort
    // gesehenen Stand mit; ohne ihn weist `file:save` ab.
    if (saveGuard.istKonflikt(previousText, expected)) {
      // 4T-002876: Der vorgefundene Stand geht mit; gegen ihn allein gilt
      // «Eigene Version behalten» (Plan-Punkt 6).
      return { antwort: { ok: false, reason: 'conflict', vorgefunden: previousText } };
    }
    const zielPfad = stand.ok && stand.headPath ? stand.headPath : absolute;
    // 4T-002811 (Epic 3E-000161): Geschrieben wird nur in den Ordner der
    // genannten Datei. Der Ziel-Pfad stammt aus der Zuordnungs-Zeile, also aus
    // Dokument-Inhalt; ohne diese Bindung schrieb eine präparierte Zeile das
    // Speichern in eine Datei außerhalb des Bereichs (Releases 1.126.0 bis
    // 1.161.0). Der Lese-Weg sichert das bereits selbst; dies ist die zweite Linie.
    if (!isInFolder(zielPfad, path.dirname(absolute))) {
      return { antwort: { ok: false, code: 'outside-folder', error: 'outside-folder' } };
    }
    // 4T-001550 Vorgaben je Text; 4T-003048 (Story 4S-000846, AK11): Träfe die
    // erste Teilung eine vorhandene Datei, die nicht zum Dokument gehört,
    // unterbleibt sie, ohne Frage, und die Antwort trägt den Grund für den
    // Hinweis wie bei «kein Schnittpunkt» (`planeTeilung` im Teile-Modul).
    const plan = await planeTeilung(zielPfad, normalized, {
      base: stand.ok ? stand.basisName : path.parse(absolute).name,
      bestand: stand.ok && stand.geteilt ? stand.teile : [],
    });
    if (plan.ok === false) {
      return { antwort: { ok: false, code: 'split-failed', error: plan.error } };
    }
    // Nachtrag vom 2026-12-23 (Antwort 122): Braucht ein schon geteiltes
    // Dokument einen weiteren Teil und trägt eine fremde Datei dessen Namen, endet
    // das Speichern hier, vor der Sicherung in der Historie und vor jedem
    // Schreiben. Der Schreiber selbst hielte ebenso an, aber erst danach.
    if (plan.geteilt && !plan.neuGeteilt) {
      const pfad = await fremdeTeilDatei(zielPfad, plan.teile, stand.teile || []);
      if (pfad) return { antwort: bausteinAntwort(owner, { code: 'fremde-datei', pfad }) };
    }
    // Das ERSTE Teilen einer Datei, die dem Anwender gehoert, wird angekuendigt,
    // mit «nur lesen» als Ausweg; weitere Teile kommen still dazu, weil er die
    // Teilung dann bereits angenommen hat (Entscheidung des Product Owners vom
    // 2026-08-31). 4T-001550: Bei der technischen Ablage entfaellt die Frage
    // (Auflage der Architektur), dort war die Datei nie sein Eigentum.
    const ersteTeilung = !!(plan.geteilt && plan.neuGeteilt && !plan.teilung.istTabelle);
    return { stand, zielPfad, plan, ersteTeilung, previousText };
  }

  // Ankuendigung des ersten Teilens (4T-001291, Auflage aus dem Epic).
  // Liefert 'split' oder 'readOnly'; Abbruch und Escape fallen bewusst auf
  // 'readOnly', weil die zurueckhaltende Antwort keine Dateien anlegt.
  async function frageTeilung(owner, filePath) {
    const t = (k) => tForWindow(owner, k);
    const result = await dialog.showMessageBox(owner || undefined, {
      type: 'info',
      title: t('split.announceTitle'),
      message: t('split.announceMessage'),
      detail: `${filePath}\n\n${t('split.announceDetail')}`,
      buttons: [t('split.btnSplit'), t('split.btnReadOnly')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    return result.response === 0 ? 'split' : 'readOnly';
  }

  // 4T-002875: Ein Ausgang des Schreib-Bausteins als Antwort beider Kanäle.
  // `conflict`, `busy` und `collision` behalten ihren `reason`, den der
  // Anzeige-Prozess auswertet. Eine Abweisung des Definitions-Schutzes
  // (4T-002310, seit 4T-002875 über die Einhänge-Stelle des Bausteins, je
  // Schreibvorgang einmal) antwortet wie bisher mit dem Satz samt Rolle und
  // Tabelle und dem Code des Urteils; der Satz steht zusätzlich in `satz`,
  // damit der Fehler-Dialog ihn zeigt statt eines Satzes zum Code.
  function bausteinAntwort(owner, ausgang) {
    if (ausgang.reason === 'definitionAbgewiesen') {
      const satz = abweisungsText(ausgang.urteil, (k) => tForWindow(owner, k));
      return { ok: false, code: ausgang.urteil.code, error: satz, satz };
    }
    if (['conflict', 'busy', 'collision'].includes(ausgang.reason)) {
      return { ok: false, reason: ausgang.reason, code: ausgang.reason };
    }
    // Nachtrag vom 2026-12-23 (Antwort 122): Der Satz nennt die Datei, die den
    // Namen des neuen Teils belegt, und den Ausweg.
    if (ausgang.code === 'fremde-datei') {
      const satz = tForWindow(owner, 'save.error.foreignPart').replace('{name}', () =>
        path.basename(ausgang.pfad || ''),
      );
      return { ok: false, code: ausgang.code, error: satz, satz, pfad: ausgang.pfad };
    }
    // 4T-003456: ohne `reason`, damit jeder Aufrufer den Fehler-Dialog mit dem
    // Satz zum Code zeigt (speicher-fehler-inhalt.js).
    if (ausgang.code === KEIN_UTF8) {
      return { ok: false, code: KEIN_UTF8, error: KEIN_UTF8, pfad: ausgang.pfad };
    }
    // Der Teile-Schreiber meldet ein Ziel außerhalb des Ordners nur in `error`
    // (`writeDocumentParts` in document-parts-io.js); hier wird es zum Code.
    const code =
      ausgang.code || (ausgang.error === 'outside-folder' ? 'outside-folder' : 'unknown');
    return { ok: false, code, error: ausgang.error };
  }

  // 4T-002400 (Epic 3E-000267, F2 A): Der Beleg einer geänderten Definition,
  // nach dem Schreiben und für beide Schreibwege dieser Gruppe. Er ändert den
  // Ausgang nie; zurück kommt allein ein Fehlschlag als Angabe für den Hinweis.
  // N4 (4T-002539): `regelwidrig`, die Zahl der Rückfrage, für den Umfang des Belegs.
  async function belegeDefinition(owner, pfad, alterText, neuerText, schritte, regelwidrig) {
    if (typeof definitionsBeleg !== 'function') return undefined;
    try {
      const bereich = areaOfWindow(owner);
      const ergebnis = await definitionsBeleg({
        pfad,
        bereichsWurzel: bereich ? bereich.rootPath : null,
        alterText,
        neuerText,
        schritte,
        regelwidrig,
      });
      return ergebnis && ergebnis.lage === 'fehlgeschlagen' ? 'fehlgeschlagen' : undefined;
    } catch (err) {
      console.warn('Beleg der Definition nicht möglich:', pfad, err);
      return 'fehlgeschlagen';
    }
  }

  // 4T-002539 (Epic 3E-000267, F2 A, O6): Die Rückfrage bei geänderter
  // Definition für beide Schreibwege dieser Gruppe. Liefert die Antwort, mit
  // der nicht geschrieben wird, oder den zu schreibenden Text samt den Nummern
  // eingetragener Schema-Schritte und den Angaben für das Ergebnis.
  // Teil B (E-D): Nach «Als Schema-Änderung ausführen» hat der Auftrag
  // geschrieben; die Antwort trägt den neuen Stand als `content`.
  //
  // Zug 3E-000406 beim Nachzug auf 1.164.0: Aufgerufen wird sie nur außerhalb
  // der Reihe, weil sie einen Dialog öffnet und der Schema-Auftrag dieselbe
  // Datei selbst über den Baustein schreibt. Zuerst urteilt derselbe
  // eingehängte Schutz vorab: Weist er die Änderung ab, wird nicht gefragt
  // (Akzeptanzkriterium 5 der Story); maßgeblich bleibt sein Urteil im
  // Baustein beim Schreiben. `gefragt` sagt dem Weg, dass die Antwort an den
  // gesehenen Stand gebunden ist.
  async function frageDefinition(owner, absolute, alterText, neuerText, opts) {
    if (!vergleicheDefinition(alterText, neuerText).tabelleGeaendert) return { text: neuerText };
    const bereich = areaOfWindow(owner);
    const bereichsWurzel = bereich ? bereich.rootPath : null;
    const abweisung = await urteileDefinitionVorab({
      pfad: absolute,
      alterText,
      neuerText,
      bereichsWurzel,
    });
    if (abweisung) return { antwort: bausteinAntwort(owner, abweisung) };
    if (typeof definitionsRueckfrage !== 'function') return { text: neuerText, gefragt: true };
    const urteil = await definitionsRueckfrage({
      pfad: absolute,
      bereichsWurzel,
      alterText,
      neuerText,
      hintergrund: !!(opts && opts.hintergrund),
      fenster: owner,
      // Teil B: Was der Schema-Auftrag in diese Datei schreibt, ist ein eigener Stand.
      merkeSchreiben: selbstSchreib.merke,
    });
    if (urteil.lage === 'zurueckhalten')
      return { antwort: { ok: false, reason: 'definitionPending' } };
    if (urteil.lage === 'abgebrochen')
      return { antwort: { ok: false, reason: 'definitionCanceled' } };
    // Zweitblick Runde 2 (2026-12-10): Der Satz der Abweisung steht auch in
    // `satz`, wie bei `bausteinAntwort`. Der Fehler-Dialog zeigt allein `satz`;
    // ohne ihn erschiene der allgemeine Satz zum unbekannten Fehler ohne Grund.
    if (urteil.lage === 'abgewiesen')
      return { antwort: { ok: false, error: urteil.fehler, satz: urteil.fehler } };
    if (urteil.lage === 'ausgefuehrt')
      return {
        antwort: { ok: true, path: absolute, content: urteil.content, definitionAusgefuehrt: true },
      };
    const angaben = {};
    if (urteil.nurText === true) angaben.definitionNurText = true;
    if (urteil.ohneSchritt === true) angaben.definitionOhneSchritt = true;
    const mitSchritten = typeof urteil.text === 'string' && Array.isArray(urteil.schritte);
    return mitSchritten
      ? {
          text: urteil.text,
          schritte: urteil.schritte,
          regelwidrig: urteil.regelwidrig,
          angaben,
          gefragt: true,
        }
      : { text: neuerText, angaben, gefragt: true };
  }

  // Zug 3E-000406, Zweitblick vom 2026-12-09 (Befunde 1 und 3): Gilt das
  // Ergebnis des Vorlaufs noch für den Stand, den die Reihe vorfindet? Bei
  // gleichem Stand immer. Hat der Vorlauf gefragt, gilt die Antwort nur für den
  // gesehenen Stand. Hat er nicht gefragt, weil die Definition gegen seinen
  // Stand unverändert war, gilt das nur, solange sie es auch gegen den
  // vorgefundenen ist; sonst schriebe der Weg eine geänderte Definition ohne
  // Rückfrage. Beide Stände müssen vom selben Leser stammen.
  function vorlaufGilt(gefragt, gesehen, vorgefunden, neuerText) {
    if (vorgefunden === gesehen) return true;
    if (gefragt) return false;
    return !vergleicheDefinition(vorgefunden, neuerText).tabelleGeaendert;
  }

  // 4T-002404 (Epic 3E-000266, S3): Die Prüfung einer Karteikarte nach dem
  // Schreiben, für beide Schreibwege dieser Gruppe wie der Schutz der
  // Definition. Sie ändert den Ausgang nie: Ihr Ergebnis ist eine Angabe im
  // Erfolgs-Ergebnis, `undefined` für jede Datei, die keine Karteikarte ist.
  async function pruefeKarteikarte(owner, pfad, text) {
    if (typeof speicherPruefung !== 'function') return undefined;
    try {
      const bereich = areaOfWindow(owner);
      const befunde = await speicherPruefung({
        pfad,
        text,
        fenster: owner,
        bereichsWurzel: bereich ? bereich.rootPath : null,
      });
      return Array.isArray(befunde) ? befunde : undefined;
    } catch (err) {
      // Die Datei ist geschrieben; ein Fehler der Prüfung macht daraus keinen
      // Fehlschlag des Speicherns.
      console.warn('Prüfung der Karteikarte nicht möglich:', pfad, err);
      return undefined;
    }
  }

  return {
    pruefeUndPlane,
    frageTeilung,
    bausteinAntwort,
    belegeDefinition,
    frageDefinition,
    vorlaufGilt,
    pruefeKarteikarte,
  };
}

/**
 * Hinweis für die Statusleiste nach dem Speichern: Das Dokument bleibt
 * ungeteilt, obwohl es über der Schwelle liegt, weil es keine Überschrift der
 * obersten zwei Ebenen hat, an der sich schneiden ließe (AK3, O5), oder weil
 * die erste Teilung eine vorhandene fremde Datei träfe (4T-003048). Jeder
 * andere Ausgang der Planung ergibt keinen Hinweis.
 */
function teilungsHinweis(plan) {
  const grund = plan.grund;
  return grund === 'kein-schnittpunkt' || grund === 'fremde-datei' ? grund : undefined;
}

/**
 * Antwort eines Speicher-Kanals auf einen unerwarteten Fehler: `error` ist der
 * rohe Text fürs Protokoll, `code` die Kennung, die der Fehler-Dialog in einen
 * Satz übersetzt. Aus files.js verlegt beim Nachzug vom 2026-12-21, damit der
 * Kanal-Satz in seinem Zeilen-Budget bleibt.
 *
 * @param {unknown} err
 * @returns {{ ok: false, error: string, code: string }}
 */
function fehlerAntwort(err) {
  return {
    ok: false,
    error: err && err.message ? err.message : String(err),
    code: err && typeof err.code === 'string' && err.code ? err.code : 'unknown',
  };
}

module.exports = { erzeugeSpeicherWege, teilungsHinweis, fehlerAntwort };
