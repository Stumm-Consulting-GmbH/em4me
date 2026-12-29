// Schreibweg des Block-Eigenschaften-Panels: Feld-Zeilen auslesen,
// Debounce-Save und Flush.
// 4T-000979 (Epic 3E-000196): Auszug aus block-props-panel.js. Liegt unterhalb des
// Feld-Aufbaus (block-props-fields), weil jeder Feld-Hook den Debounce-Save
// auslöst; die umgekehrte Richtung gibt es nicht (Muster properties-save).
'use strict';

import { api } from '../app/api.js';
import { getPaneEls, state } from '../app/app-state.js';
import { verfolgeSchreiben } from '../app/letzte-eingaben.js';
import { pathCompareKey } from '../../../shared/platform.js';
import { fieldDefinitionHint } from '../../../shared/property-profiles.js';
import { isValidBlockAnchorId } from '../../../shared/block-anchors.js';
import { applyFieldHint, defaultValueForType } from './properties-types.js';
import { activePathForPane, activeTabForPane, isReadOnlyForPane } from './block-props-context.js';
// 4T-001185 (Epic 3E-000221): Marke der abgeleiteten Felder aus dem gemeinsamen
// Modul beider Panels.
import { istAbgeleitetesFeld } from './properties-neue-typen.js';
// 4T-001185: Nachzug der abgeleiteten Werte nach einer Aenderung (Begruendung
// an der Funktion).
import { aktualisiereAbgeleiteteFelder } from './properties-abgeleitet.js';
// 4T-001187 (Epic 3E-000221): Auslese der gestapelten Bedienung, gemeinsam mit dem
// Dokument-Panel.
import { OBJECT_TYPES } from '../../../shared/property-profiles.js';
import { leseObjektWert } from './properties-objekt-felder.js';
import { extractFromValueEl } from './properties-typ-werte.js';
import { meldeSchreibFehlschlag, schreibenGelungen } from '../schreib-meldung.js';

// Liest den Wert einer Feld-Zeile passend zum Typ aus dem DOM.
export function extractRowValue(fieldEl, type) {
  const valueEl = fieldEl.querySelector('.properties-field-value');
  if (!valueEl) return defaultValueForType(type);
  // 4T-001187 (Epic 3E-000221, E11): gestapelte Objekt-Bedienung — ZUERST, aus
  // demselben Grund wie im Dokument-Panel: Die Zweige darunter suchen in die
  // Tiefe der Wert-Zelle und fänden sonst die Bedienelemente der Kind-Felder
  // (Begründung an `extractFromValueEl` in properties-typ-werte.js).
  if (OBJECT_TYPES.includes(type)) {
    const def = fieldEl._profileDef || null;
    const kinder = def && Array.isArray(def.fields) ? def.fields : [];
    if (kinder.length === 0) return defaultValueForType(type);
    return leseObjektWert(valueEl, def, (zelle, name) => {
      const kindDef = kinder.find((k) => k && k.name === name) || null;
      return kindDef ? extractFromValueEl(zelle, kindDef.type, kindDef) : undefined;
    });
  }
  // 4T-000449: Auswahl-Liste eines Wertebereichs-Felds (Einfach-Auswahl).
  const select = valueEl.querySelector('select.properties-field-value-select');
  if (select) {
    if (type === 'number') {
      const n = parseFloat(select.value);
      return Number.isFinite(n) ? n : 0;
    }
    return select.value;
  }
  // 4T-001156 (Epic 3E-000219): Zyklus-Knopf und Chips-Leiste vor der
  // Typ-Verzweigung, weil beide seit der Entkopplung an jedem Typ hängen
  // können; gleiche Reihenfolge wie in extractFieldValue des Dokument-Panels.
  const zyklus = valueEl.querySelector('button.properties-field-value-cycle');
  if (zyklus) return zyklus.dataset.value || '';
  const chipListe = valueEl.querySelector('.properties-field-multistring');
  if (chipListe) {
    const pills = chipListe.querySelectorAll('.properties-field-multistring-pill');
    return Array.from(pills)
      .map((p) => p.dataset.value)
      .filter((v) => v != null && v !== '');
  }
  if (type === 'string' || type === 'date' || type === 'link' || type === 'time') {
    const input = valueEl.querySelector('input');
    return input ? input.value : '';
  }
  if (type === 'multiline') {
    const ta = valueEl.querySelector('textarea');
    return ta ? ta.value : '';
  }
  if (type === 'number') {
    const input = valueEl.querySelector('input');
    const n = input ? parseFloat(input.value) : NaN;
    return Number.isFinite(n) ? n : 0;
  }
  if (type === 'boolean') {
    const cb = valueEl.querySelector('input[type=checkbox]');
    return cb ? !!cb.checked : false;
  }
  if (type === 'multistring') {
    const pills = valueEl.querySelectorAll('.properties-field-multistring-pill');
    return Array.from(pills)
      .map((p) => p.dataset.value)
      .filter((v) => v != null && v !== '');
  }
  return defaultValueForType(type);
}

// Baut das values-Objekt aus den Feld-Zeilen (leere Schluessel uebersprungen).
function readValuesFromDom(els) {
  const out = {};
  const rows = els.blockPropsFields.querySelectorAll('.properties-field');
  for (const row of rows) {
    // 4T-001185 (Epic 3E-000221, E1): Ein abgeleitetes Feld geht nie in die
    // Begleitdatei. Dieselbe Regel wie im Dokument-Schreibweg und aus
    // demselben Grund: Der Wert hat keinen Ursprung in den Daten, er wird
    // gerechnet. Ohne diese Zeile schriebe das blosse Anzeigen eines Blocks
    // seine abgeleiteten Felder als gewoehnliche Werte fest.
    if (istAbgeleitetesFeld(row)) continue;
    const keyInput = row.querySelector('.properties-field-key');
    const typeSelect = row.querySelector('.properties-field-type');
    const key = ((keyInput && keyInput.value) || '').trim();
    if (!key) continue;
    // 4T-001187 (Epic 3E-000221): Der Typ kommt aus `dataset.currentType`, wie im
    // Dokument-Schreibweg seit 4T-000448 — und aus einem Grund, der hier erst
    // mit den Objekt-Typen sichtbar wurde: Ein Typ, den der Wechsler nicht
    // als Option führt (weil er nicht wählbar ist), lässt sich an ihm auch
    // nicht setzen; `select.value` fällt dann still auf die erste Option
    // zurück. Der Datensatz an der Zeile trägt den Typ verlässlich.
    const type = row.dataset.currentType || (typeSelect ? typeSelect.value : 'string') || 'string';
    out[key] = extractRowValue(row, type);
  }
  return out;
}

// --- Laufende Schreib-Aufträge -----------------------------------------------

// 4T-003455 (Epic 3E-000500): Aufträge mit den Werten eines Blocks, deren
// Antwort aussteht, in der Reihenfolge ihres Beginns. Solange es sie gibt, sind
// das Lesen der Begleitdatei und die Nachricht über geänderte Daten womöglich
// älter als das, was der Anwender eingegeben hat. `hinfaellig` ist ein Auftrag,
// der gescheitert ist oder den ein späterer mit Erfolg überholt hat.
let auftraege = [];

function beginneAuftrag(path, anchorId, values) {
  const auftrag = { datei: pathCompareKey(path), anchorId, values, hinfaellig: false };
  auftraege.push(auftrag);
  return auftrag;
}

function beendeAuftrag(auftrag, gelungen) {
  if (gelungen) {
    // Ein überholter Auftrag steht nicht mehr in der Liste; seine späte Antwort
    // sagt nichts über die jüngeren.
    for (const a of auftraege.slice(0, Math.max(0, auftraege.indexOf(auftrag)))) {
      if (a.datei === auftrag.datei && a.anchorId === auftrag.anchorId) a.hinfaellig = true;
    }
  } else {
    auftrag.hinfaellig = true;
  }
  auftraege = auftraege.filter((a) => a !== auftrag && !a.hinfaellig);
}

/** Aufträge für dieses Dokument, deren Antwort noch aussteht. */
export function laufendeAuftraege(path) {
  const datei = pathCompareKey(path);
  return auftraege.filter((a) => a.datei === datei);
}

/**
 * Setzt in einen gelesenen oder gemeldeten Datenstand die Werte ein, die gerade
 * geschrieben werden.
 *
 * @param {string} path Dokument, zu dem der Stand gehört.
 * @param {object} blockData Der Stand; er bleibt unverändert.
 * @param {object[]} [vorDemLesen] Aufträge, die beim Beginn des Lesens liefen;
 *   endet einer währenddessen, kennt der gelesene Stand ihn womöglich nicht.
 */
export function mitLaufendenAuftraegen(path, blockData, vorDemLesen = []) {
  const daten = { ...(blockData || {}) };
  for (const a of new Set([...vorDemLesen, ...laufendeAuftraege(path)])) {
    if (a.hinfaellig) continue;
    if (Object.keys(a.values).length === 0) delete daten[a.anchorId];
    else daten[a.anchorId] = { values: a.values, updated: null };
  }
  return daten;
}

// --- Speichern (Debounce + Flush) -------------------------------------------

// 4T-003455: Reiter und Block, zu denen die gezeigten Felder je Spalte gehören.
// Der aktive Reiter und der aktive Anker taugen dafür nicht: Beide wechseln,
// bevor die Felder neu gebaut sind, und eine Eingabe dazwischen landete sonst
// am falschen Block.
const felderVon = [null, null];

export function merkeFelderVon(paneIdx, tab, anchorId) {
  felderVon[paneIdx] = { tab, anchorId };
}

/**
 * Entfernt die gezeigten Felder. Der einzige Weg dafür: Ein angewähltes Feld
 * meldet seine Eingabe beim Entfernen noch einmal mit `change`. Gälte die
 * Zugehörigkeit dann noch, schriebe das Speichern die nachfolgenden Felder an
 * den verlassenen Block. Eine wartende Eingabe sichert der Aufrufer vorher.
 */
export function leereFelder(paneIdx, els) {
  felderVon[paneIdx] = null;
  els.blockPropsFields.innerHTML = '';
}

/** Ob die gezeigten Felder zum aktiven Dokument der Spalte gehören. */
export function felderVomAktivenReiter(paneIdx) {
  const von = felderVon[paneIdx];
  return !!von && von.tab === activeTabForPane(paneIdx);
}

// 4T-002575 (Bündel 3E-000494): Ohne Edit-Modus und in Lese-Ansichten plant
// keine Feld-Eingabe ein Speichern ein. Eine vorher eingeplante Eingabe holt
// flushPendingSave dagegen weiter nach, damit nichts verloren geht, was mit
// eingeschaltetem Edit-Modus getippt wurde.
export function scheduleSaveBlockProps(paneIdx) {
  const von = felderVon[paneIdx];
  if (!von || isReadOnlyForPane(paneIdx)) return;
  const timers = state.blockProps.saveTimers;
  if (timers[paneIdx]) clearTimeout(timers[paneIdx]);
  state.blockProps.saveContext[paneIdx] = {
    path: (von.tab && von.tab.path) || null,
    anchorId: von.anchorId,
  };
  timers[paneIdx] = setTimeout(() => {
    timers[paneIdx] = null;
    saveBlockProps(paneIdx, state.blockProps.saveContext[paneIdx]);
  }, 500);
}

export function flushPendingSave(paneIdx) {
  const timers = state.blockProps.saveTimers;
  if (!timers[paneIdx]) return;
  clearTimeout(timers[paneIdx]);
  timers[paneIdx] = null;
  saveBlockProps(paneIdx, state.blockProps.saveContext[paneIdx]);
}

async function saveBlockProps(paneIdx, ctx) {
  if (!ctx || !ctx.path || !isValidBlockAnchorId(ctx.anchorId)) return;
  const els = getPaneEls(paneIdx);
  if (!els || !els.blockPropsFields) return;
  const values = readValuesFromDom(els);
  // 4T-000449: weiche Hinweise der definierten Felder live nachziehen
  // (gleiche Regel wie im Properties-Editor, ohne DOM-Neuaufbau).
  for (const row of els.blockPropsFields.querySelectorAll('.properties-field')) {
    const def = row._profileDef;
    if (!def) continue;
    const type = row.dataset.currentType || 'string';
    applyFieldHint(
      row.querySelector('.properties-field-hint'),
      def,
      fieldDefinitionHint(def, extractRowValue(row, type)),
    );
  }
  // 4T-001185 (Epic 3E-000221, E1): Die abgeleiteten Werte haengen an den eben
  // geaenderten Feldern und werden deshalb hier nachgezogen — nur ihre
  // Anzeigen, ohne DOM-Neuaufbau, aus demselben Grund wie der Hinweis-Nachzug
  // darueber. Im Dokument-Panel uebernimmt das der ohnehin folgende Render.
  aktualisiereAbgeleiteteFelder(els.blockPropsFields, {
    aufloesung: state.properties.profileByPane[paneIdx],
    werte: values,
  });

  // Lokalen Datenstand optimistisch nachziehen (Broadcast-Echo-Abgleich).
  // 4T-003455: nur, solange die Spalte das Dokument der Felder zeigt.
  const store = state.blockProps.dataByPane[paneIdx];
  if (store && felderVomAktivenReiter(paneIdx)) {
    if (Object.keys(values).length === 0) delete store[ctx.anchorId];
    else store[ctx.anchorId] = { values, updated: null };
  }
  const ok = await schreibeBlockWerte(paneIdx, ctx.path, ctx.anchorId, values);
  // 4T-003135: Nach einem Fehlschlag zeigt das Panel wieder, was gespeichert
  // ist; eine laufende Eingabe bleibt stehen (Regel im Panel-Kern).
  if (!ok) saveHooks.nachFehlschlag(paneIdx);
}

// 4T-003135 (Epic 3E-000488): Rückweg in den Panel-Kern nach einem
// gescheiterten Speichern der Feld-Eingabe (Muster setBlockPropsViewHooks in
// block-props-anchors.js; dieses Modul liegt unterhalb des Kerns).
let saveHooks = { nachFehlschlag: () => {} };

export function setBlockPropsSaveHooks(hooks) {
  saveHooks = { ...saveHooks, ...(hooks || {}) };
}

// 4T-003135: Gemeinsamer Schreib-Aufruf aller fünf Schreib-Stellen des Panels
// (Feld-Eingabe, Komplett-Übernahme, Umbenennen, Zuordnen, Löschen). Wertet
// die Antwort aus, meldet einen Fehlschlag mit Grund in der Statusleiste und
// nimmt den vorab nachgezogenen Datenstand zurück, indem er die Begleitdatei
// frisch liest. Gibt zurück, ob geschrieben wurde.
export async function schreibeBlockDaten(paneIdx, path, aufruf, stellenKey, werte = null) {
  const anchorId = werte && werte.anchorId;
  const auftrag = werte && beginneAuftrag(path, anchorId, werte.values);
  let antwort;
  try {
    // 4T-003458: Das Schließen des Fensters wartet auf diesen Auftrag. Trägt er
    // Werte eines Blocks (`werte`), fragt es nach, wenn er scheitert; er ist
    // dann für sich wiederholbar.
    antwort = await verfolgeSchreiben(
      aufruf,
      anchorId && {
        schluessel: `block ${pathCompareKey(path)} ${anchorId}`,
        titelKey: 'blockProps.title',
        pfad: path,
      },
    );
  } catch {
    antwort = null;
  }
  const gelungen = schreibenGelungen(antwort);
  if (auftrag) beendeAuftrag(auftrag, gelungen);
  if (gelungen) return true;
  meldeSchreibFehlschlag(stellenKey, antwort);
  let gelesen;
  try {
    gelesen = await api.readBlockData(path);
  } catch {
    gelesen = null;
  }
  // Nur, wenn die Spalte noch dasselbe Dokument zeigt. Eine nicht lesbare
  // Begleitdatei ergibt den leeren Stand, wie beim Laden des Panels.
  if (activePathForPane(paneIdx) === path) {
    state.blockProps.dataByPane[paneIdx] = mitLaufendenAuftraegen(
      path,
      gelesen && gelesen.ok && gelesen.blockData,
    );
  }
  return false;
}

/** Schreibt die Werte eines Blocks als Ganzes; gibt zurück, ob es gelang. */
export function schreibeBlockWerte(paneIdx, path, anchorId, values) {
  return schreibeBlockDaten(
    paneIdx,
    path,
    () => api.writeBlockData(path, anchorId, values),
    'blockProps.saveFailed',
    { anchorId, values },
  );
}
