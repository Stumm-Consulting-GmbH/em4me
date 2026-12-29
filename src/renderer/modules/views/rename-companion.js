// 4T-001789 (Epic 3E-000255): Die Meldung der drei Begleit-Fehlschläge des
// Umbenennens, an einer Stelle für alle drei Bedienwege.
//
// Das Mitziehen der Änderungsbelege kann auf drei Wegen ausgelöst werden:
// Umbenennen-Dialog, Titel-Zeile und Verschieben im Buch. Alle drei zeigen
// denselben Sachverhalt und müssen denselben Text zeigen; drei Kopien der
// Zuordnung liefen früher oder später auseinander, und die abweichende Stelle
// meldete sich nicht, sie zeigte nur einen anderen Text.
//
// Die Platzhalter tragen Dateinamen OHNE Ordner: Der Anwender kennt seine
// Datei am Namen, und ein vollständiger Pfad sprengte die Hinweis-Fläche.
//
// 4T-003216, Nachtrag vom 2026-12-23: Hier steht auch der Satz, wenn ein übrig
// gebliebener Teil eines früher geteilten Dokuments den Ziel-Namen belegt; er
// erscheint auf denselben drei Bedienwegen.
'use strict';

import { t } from '../../i18n.js';

import { api } from '../app/api.js';
import { namenListe, zuordnungsZusatz } from '../app/teil-zustand.js';

// Die Rollback-Meldung steht länger, weil sie zwei Namen trägt, die der
// Anwender abschreiben muss.
const DAUER_MS = 4000;
const RUECKNAHME_DAUER_MS = 8000;
// Dateinamen und ein Ausweg, der im Dateimanager zu gehen ist.
const FREMDE_TEILE_DAUER_MS = 15000;
// 4T-003216, Nachtrag: Der Satz zum übrig gebliebenen Teil trägt einen Namen
// und einen Ausweg; er steht so lange wie die Rollback-Meldung.
const TEIL_DAUER_MS = 8000;

function nurName(pfad) {
  if (typeof pfad !== 'string' || pfad === '') return '';
  return api.basename(pfad);
}

/**
 * Text und Anzeigedauer zu einer Begleit-Fehlschlag-Kennung.
 *
 * @param {string|undefined} code Kennung aus dem Hauptprozess.
 * @param {object} [felder] Ergebnis-Objekt mit companionPath bzw. from/to.
 * @returns {{text: string, dauerMs: number}|null} null, wenn die Kennung keine
 *   Begleit-Kennung ist; dann gilt die bisherige Behandlung des Aufrufers.
 */
export function begleitFehlerMeldung(code, felder = {}) {
  if (code === 'companion') {
    return { text: t('rename.companionFailed'), dauerMs: DAUER_MS };
  }
  if (code === 'companion-exists') {
    return {
      text: t('rename.companionExists').replace('{name}', nurName(felder.companionPath)),
      dauerMs: DAUER_MS,
    };
  }
  if (code === 'companion-rollback') {
    return {
      text: t('rename.companionRollbackFailed')
        .replace('{from}', nurName(felder.from))
        .replace('{to}', nurName(felder.to)),
      dauerMs: RUECKNAHME_DAUER_MS,
    };
  }
  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 122): Eine
  // Datei mit dem Namen eines Teils bliebe zurück; nichts ist bewegt.
  if (code === 'partForeign') {
    const ausgelassen = Array.isArray(felder.ausgelassen) ? felder.ausgelassen : [];
    return {
      text:
        t('rename.foreignPart').replace('{dateien}', () => namenListe(ausgelassen, nurName)) +
        zuordnungsZusatz(ausgelassen, t, nurName),
      dauerMs: FREMDE_TEILE_DAUER_MS,
    };
  }
  // 4T-003456: Kopf-Datei oder Teil liegt nicht in UTF-8 vor; nichts ist bewegt.
  if (code === 'partNotUtf8') {
    const ausgelassen = Array.isArray(felder.ausgelassen) ? felder.ausgelassen : [];
    return {
      text: t('rename.partNotUtf8').replace('{dateien}', () => namenListe(ausgelassen, nurName)),
      dauerMs: FREMDE_TEILE_DAUER_MS,
    };
  }
  return null;
}

/**
 * 4T-003216, Nachtrag vom 2026-12-23 (Meldung 33, Fund 4): Belegt ein übrig
 * gebliebener Teil eines früher geteilten Dokuments den Ziel-Namen, sieht der
 * Name im Fenster frei aus; der gewöhnliche Satz «existiert bereits» führte in
 * die Irre. Die Meldung nennt die störende Datei, für dieselben drei Bedienwege
 * wie die Begleit-Fehlschläge.
 *
 * @param {object|null|undefined} ergebnis Ergebnis aus dem Hauptprozess.
 * @returns {{text: string, dauerMs: number}|null} null, wenn kein übrig
 *   gebliebener Teil den Namen belegt; dann gilt die bisherige Behandlung.
 */
export function verwaisterTeilMeldung(ergebnis) {
  if (!ergebnis || ergebnis.orphanPart !== true) return null;
  return {
    text: t('rename.orphanPartExists').replace('{name}', nurName(ergebnis.conflictPath)),
    dauerMs: TEIL_DAUER_MS,
  };
}
