// 4T-002040 (Epic 3E-000258, Entscheidung F1 Option A): Klick auf einen
// Datensatz im Abfrage-Ergebnis. Das Modul beantwortet eine Frage: ob ein
// Klick einen Datensatz getroffen hat und wie daraus die Maske des Datensatzes
// wird. Es gilt für den Datensatz-Treffer selbst und für einen Datensatz-Verweis
// in einer Spalte; beide tragen dieselben Angaben am DOM
// (`display-list-table.js`):
//
//   data-fm-record-table  absoluter Pfad der Kopf-Datei der Tabelle
//   data-fm-record-id     Kennung des Datensatzes, etwa `r-00001`
//   data-fm-record-maske  (optional) Pfad der Maske, die der Klick öffnet
//
// 4T-002249 (Epic 3E-000262, F1 A): Die Zeile einer Listen-Maske trägt die
// dritte Angabe, wenn die Abfrage-Datei mit `form` eine Maske nennt
// (`database/listen-maske.js`); ohne sie öffnet der Klick wie bisher die
// Standard-Maske. Weil dort die ganze Zeile der Treffer ist, geht ein
// Datei-Link in einer ihrer Zellen dem Klick der Zeile vor.
//
// Bewusst **kein** `data-fm-path`: Der zentrale Treffer-Klick öffnete sonst das
// Tabellen-Dokument, und das ist nach F1 technische Ablage. Seit 4T-002333
// (Epic 3E-000264, F2 A) führt auch ein Verweis im Fließtext über `openRecordHit`
// in die Maske (`views/link-navigation.js`, `activateLink`); ein Datensatz hat
// damit überall dasselbe Klick-Ziel, und die Zeile in der Tabellen-Datei
// erreicht der Handgriff «Im Tabellen-Dokument zeigen» der Maske
// (`database/masken-fehlt.js`).
//
// **Warum ein Dokument-Ereignis statt eines Imports** (Muster
// `datensatz-zeilen-zugang.js`): Die beiden Klick-Handler, die dieses Modul
// rufen (`views/link-navigation.js` für Lese- und geteilte Ansicht,
// `live/live-interaction.js` für die Live-Ansicht), liegen in der eingefrorenen
// Bestands-Komponente des Ordner-Import-Wächters. Ein statischer Import der
// Masken-Seite von hier meldet der Wächter als neuen Datei-Zyklus über
// Ordner-Grenzen mit sieben Dateien außerhalb jener Komponente (am 2026-09-30
// gemessen), und die Verdrahtungs-Stelle `app-init.js`, über die der
// Zeilen-Zugang seine Einstiege bekommt, steht an ihrem eingefrorenen
// Größen-Wert.
// Die Masken-Seite hört dagegen seit 4T-001939 auf `scg:open-form` und ruft dort
// `oeffneMaske`, mit dem Tor des Aus-Zustands der Erweiterung «Datenbank» an
// seiner einen Stelle. Dieses Modul importiert deshalb nichts.
//
// 4T-002406 (Epic 3E-000266, F7 A): **Die Weiche der Kartei-Form.** Bei einer
// Karteikarte öffnet ein Klick auf den Datensatz das Dokument statt der
// Einzel-Maske. Ob ein Datensatz eine Karteikarte ist, weiß dieses Modul nicht;
// die Weiche meldet sich aus `database/karteikarte-ansichten.js` an
// (`setzeDatensatzWeiche`), aus demselben Grund wie das Dokument-Ereignis: kein
// Import von hier in die Datenbank-Module. Nicht über die Weiche gehen die
// Zeile einer Listen-Maske und des Positions-Bereichs: Beide sind der Weg in die
// Einzel-Maske und tragen dafür `data-fm-record-ziel="maske"` (`listen-maske.js`);
// ebenso ein Treffer, der eine bestimmte Maske nennt.
//
// 4T-003242 (Bündel 3E-000497, Entscheidung der Steuerung vom 2026-12-16): **Die
// Zeile der Tabelle über Datensätze ist selbst ein Treffer** (`markRecordRow`,
// gerufen aus `display-list-table.js`). Vorher trug allein der Verweis der
// Spalte «Datensatz» die Angaben, und ein Klick in jede andere Spalte fand
// keinen Treffer. Die Zeile geht über die Weiche der Kartei-Form wie jener
// Verweis. Zwei Regeln gelten allein für sie (`ROW_HIT`): Ein eigener
// Klick-Empfänger in der Zeile geht vor, und wer in der Zeile Text markiert hat,
// öffnet nichts.
'use strict';

const RECORD_HIT = '[data-fm-record-id]';
const FILE_HIT = '[data-fm-path]';
// 4T-002406: Ziel-Angabe eines Treffers, der immer die Einzel-Maske öffnet.
export const ZIEL_MASKE = 'maske';
// 4T-003242: Marke der Zeile einer Tabelle über Datensätze und die Elemente, die
// in einer solchen Zeile ihren eigenen Klick haben.
const ROW_HIT = 'perspective-query-record-row';
const EIGENER_KLICK = 'a[href], button, input, select, textarea, label';

// 4T-002406: die angemeldete Weiche oder null. Sie bekommt den Treffer und
// liefert true, wenn sie den Klick übernommen hat.
let datensatzWeiche = null;

/**
 * Meldet die Weiche der Kartei-Form an (4T-002406). Ohne Funktion wird sie
 * abgemeldet.
 *
 * @param {((hit: object) => boolean)|null} weiche
 */
export function setzeDatensatzWeiche(weiche) {
  datensatzWeiche = typeof weiche === 'function' ? weiche : null;
}

/**
 * Der Datensatz unter dem Ziel eines Klicks, oder null, wenn der Klick keinen
 * Datensatz der Abfrage-Ausgabe getroffen hat.
 *
 * @param {EventTarget|null} target
 * @returns {{ path: string, id: string, maske: string|null }|null} Tabellen-Pfad
 *   und Kennung, beide leer, wenn das getroffene Element sie nicht vollständig
 *   trägt; dazu die genannte Maske oder null (4T-002249).
 */
export function recordHitOf(target) {
  if (!target || typeof target.closest !== 'function') return null;
  const el = target.closest(RECORD_HIT);
  if (!el) return null;
  // 4T-002249: Ein Datei-Link innerhalb des Treffers ist ein eigener Treffer.
  const datei = target.closest(FILE_HIT);
  if (datei && datei !== el && el.contains(datei)) return null;
  if (el.classList.contains(ROW_HIT)) {
    // 4T-003242: Verweis, Knopf und Eingabe-Element behalten ihre Wirkung.
    const eigener = target.closest(EIGENER_KLICK);
    if (eigener && el.contains(eigener)) return null;
    if (textMarkiert(el)) return null;
  }
  const hit = {
    path: el.dataset.fmRecordTable || '',
    id: el.dataset.fmRecordId || '',
    maske: el.dataset.fmRecordMaske || null,
  };
  // 4T-002406: nur an der Zeile einer Listen-Maske gesetzt.
  if (el.dataset.fmRecordZiel === ZIEL_MASKE) hit.ziel = ZIEL_MASKE;
  return hit;
}

// 4T-003242: Hat der Anwender in der Zeile Text markiert (Ziehen mit der Maus)?
// Der Klick am Ende des Ziehens gilt dann der Markierung und nicht dem
// Datensatz. Gefragt wird nur außerhalb des Editors: In der Live-Ansicht wirkt
// schon der Maus-Druck (`live/live-interaction.js`), zu dem es noch keine
// gezogene Markierung gibt; eine ältere Auswahl des Editors zählte dort falsch.
function textMarkiert(zeile) {
  if (zeile.closest('.cm-editor') || typeof window.getSelection !== 'function') return false;
  const auswahl = window.getSelection();
  if (!auswahl || auswahl.isCollapsed || auswahl.rangeCount === 0) return false;
  return auswahl.getRangeAt(0).intersectsNode(zeile);
}

/**
 * Öffnet die Maske eines getroffenen Datensatzes. Ohne Tabellen-Pfad oder ohne
 * Kennung geschieht nichts; ohne Kennung öffnete die Masken-Seite sonst eine
 * Neuanlage.
 *
 * 4T-002249: Nennt der Treffer eine Maske, reist sie als `maske` mit; die
 * Masken-Seite nimmt Pfad oder Namen einer Masken-Datei der Tabelle. Ohne sie
 * bleibt das Ereignis, wie es war.
 *
 * 4T-002406: Vorher fragt die angemeldete Weiche der Kartei-Form; übernimmt
 * sie, öffnet sie das Dokument der Karteikarte oder fällt selbst auf die Maske
 * zurück.
 *
 * @param {{ path: string, id: string, maske?: string|null }|null} hit Ergebnis von
 *   `recordHitOf`.
 * @returns {boolean} true, wenn die Maske angefordert wurde.
 */
export function openRecordHit(hit) {
  if (!hit || !hit.path || !hit.id) return false;
  // 4T-002406 (F7 A): Die Weiche entscheidet zwischen Dokument und Maske; eine
  // Zeile der Listen-Maske und ein Treffer mit genannter Maske gehen nie dorthin.
  const zurMaske = hit.ziel === ZIEL_MASKE || (typeof hit.maske === 'string' && hit.maske);
  if (!zurMaske && datensatzWeiche && datensatzWeiche(hit) === true) return true;
  const detail = { filePath: hit.path, recordId: hit.id };
  if (typeof hit.maske === 'string' && hit.maske) detail.maske = hit.maske;
  document.dispatchEvent(new CustomEvent('scg:open-form', { detail }));
  return true;
}

/**
 * Setzt die Angaben eines Datensatz-Klicks an ein Element. Der Titel nennt den
 * Datensatz in der Schreibweise eines Verweises im Fließtext (`Tabelle#^r-00042`).
 *
 * @param {HTMLElement} el
 * @param {{ path?: string, table?: string, id?: string }} record
 */
export function markRecordHit(el, record) {
  const id = (record && record.id) || '';
  el.dataset.fmRecordId = id;
  if (record && typeof record.path === 'string' && record.path) {
    el.dataset.fmRecordTable = record.path;
  }
  if (record && record.table && id) el.title = `${record.table}#^${id}`;
}

/**
 * 4T-003242: Macht die Zeile einer Tabelle über Datensätze zum Treffer, damit
 * ein Klick in jede ihrer Spalten den Datensatz öffnet. Ohne Kennung oder ohne
 * Tabellen-Pfad bleibt die Zeile unberührt, weil es kein Klick-Ziel gibt; sie
 * zeigt dann auch keinen Zeiger. Bewusst ohne Titel an der Zeile: Er läge über
 * jeder Zelle, und den Datensatz nennt schon der Verweis der ersten Spalte.
 *
 * @param {HTMLTableRowElement} tr
 * @param {{ kind?: string, path?: string, id?: string }} origin Herkunft der Zeile.
 */
export function markRecordRow(tr, origin) {
  if (!origin || origin.kind !== 'record' || !origin.id) return;
  if (typeof origin.path !== 'string' || !origin.path) return;
  markRecordHit(tr, { path: origin.path, id: origin.id });
  tr.classList.add(ROW_HIT);
}
