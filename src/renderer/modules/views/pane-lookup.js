// 4T-002021 (Epic 3E-000192): Der Weg von einem Element der gerenderten
// Ansicht zu seiner Spalte und zum geöffneten Dokument darin.
//
// Herausgelöst aus der Kontext-Auflösung des Grid-Editors der Datentabelle
// (perspective-datatable-editor.js, resolveContext), weil der Schritt der
// Diagramme denselben Weg braucht: Er liest den Editor-Puffer des geöffneten
// Dokuments, zu dem ein gerendertes Diagramm gehört. Eine zweite Fassung des
// Weges wäre eine zweite Stelle, an der über dieselbe Frage entschieden wird.
//
// Bewusst ohne Import: Der Zustand der Spalten kommt als Parameter. Das Modul
// gehört damit zu keinem Import-Zyklus des Anzeige-Prozesses, und beide
// Verbraucher können es laden, ohne ihre Ordner enger zu koppeln.
'use strict';

/**
 * Nummer der Spalte, in deren gerenderter Ansicht das Element steht.
 *
 * @param {Element} el Element innerhalb einer `.pane-group`
 * @returns {number} Spalten-Nummer, -1 außerhalb jeder Spalte
 */
export function renderedPaneIndex(el) {
  const group = el && el.closest ? el.closest('.pane-group') : null;
  const idx = group ? parseInt(group.dataset.pane, 10) : -1;
  return Number.isFinite(idx) && idx >= 0 ? idx : -1;
}

/**
 * Das geöffnete Dokument einer Spalte.
 *
 * @param {Array} panes Spalten-Zustand (`state.panes`)
 * @param {number} paneIdx Spalten-Nummer
 * @returns {object|null} Zustand des geöffneten Dokuments der Spalte
 */
export function activeTabOfPane(panes, paneIdx) {
  const pane = Array.isArray(panes) && paneIdx >= 0 ? panes[paneIdx] : null;
  return pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] || null : null;
}

const EINSCHUB = 'blockquote, .callout:not([data-callout-container]), li, dd, .perspective-script';

/**
 * Steht die Anzeige eines Blocks in einem Zitat, einem Hinweis-Kasten der
 * Zitat-Schreibweise, einem Listenpunkt (auch einer Fußnote), einer
 * Begriffs-Erklärung oder der Ausgabe eines Skript-Blocks?
 *
 * 4T-003397: Der Zeilen-Scan der bedienbaren Blöcke liest dort den Inhalt nicht
 * so, wie die Anzeige ihn trägt: Hinter dem Zitat-Zeichen findet er den Block
 * gar nicht, im Listenpunkt mit der Einrückung jeder Zeile. Ein wortgleicher
 * Block, den er findet, ist deshalb nie der bediente, sondern ein anderer mit
 * gleichem Inhalt außerhalb. Wer außerhalb des Live-Modus zurückschreibt, weist
 * eine solche Anzeige ab, statt den anderen Block zu ändern. Den Kasten aus
 * `::: typ` liest der Scan dagegen wie jeden Block außerhalb: Er trägt die Marke
 * data-callout-container (callouts.js) und zählt nicht als Einschub. Ein Kasten
 * ohne Marke gilt als Zitat-Schreibweise und damit als Einschub. Die Ausgabe
 * eines Skript-Blocks (`.perspective-script`) steht gar nicht im Dokument. Ihr
 * Markdown ist ein eigener Text mit eigener Zeilen-Zählung, dessen Öffner-Zeile
 * zufällig die eines wortgleichen Blocks im Dokument sein kann; aus einzelnen
 * Elementen gebaut trägt ein Raster keinen Quelltext und gliche einem leeren.
 *
 * @param {Element} el Anzeige des Blocks
 * @returns {boolean} true im Zitat, Kasten der Zitat-Schreibweise, Listenpunkt, in Begriffs-Erklärung oder Skript-Ausgabe
 */
function blockImEinschub(el) {
  return !!(el && el.closest && el.closest(EINSCHUB));
}

/**
 * Wählt außerhalb des Live-Modus den Block im Quelltext, den eine bediente
 * Anzeige beschreibt, oder keinen (4T-003397). Gemeinsame Regel für Datentabelle
 * und Ereignis-Block.
 *
 * Wortgleich heißt: Der Inhalt des Blocks ist der Inhalt der Anzeige ohne ihr
 * letztes Zeilenende; ein Block ohne Schließ-Zeile trägt es im Scan selbst.
 *
 * 1. Im Einschub (blockImEinschub) keinen: Dort kennt der Scan den bedienten
 *    Block nicht, ein wortgleicher wäre ein anderer.
 * 2. Genau ein wortgleicher Block: dieser, wenn er an der Öffner-Zeile steht,
 *    die die Anzeige trägt (`data-dt-line-start`, `data-ev-line-start`).
 *    Abseits dieser Zeile zählt er nur, wenn ihn auch die Fassung 1.166.1
 *    gewählt hätte, und nie bei Leerzeile am Schluss. 1.166.1 überging ein
 *    Zeilenende am Schluss und nahm den Block mit der laufenden Nummer der
 *    Anzeige, sonst den einzigen gleichen. Ohne diese Grenze träfe ein Block,
 *    den der Scan nicht wortgleich sieht (um ein bis drei Leerzeichen
 *    eingerückt, oder ohne Schließ-Zeile in einem Behälter), einen anderen
 *    Block gleichen Inhalts, wo 1.166.1 abwies.
 * 3. Mehrere wortgleiche: der Block mit der laufenden Nummer der Anzeige, bei
 *    Leerzeile am Schluss keiner.
 *
 * @param {Element} el Anzeige des Blocks
 * @param {string} quelle Inhalt, den die Anzeige trägt, mit `\n` als Zeilenende
 * @param {object[]} bloecke alle Blöcke der Art aus dem Zeilen-Scan des Dokuments
 * @param {number} nummer laufende Nummer der Anzeige unter den Blöcken ihrer Art
 * @param {number} zeilen Zeilenzahl des Dokuments
 * @returns {object|null} Block des Zeilen-Scans oder null
 */
export function waehleBlock(el, quelle, bloecke, nummer, zeilen) {
  if (blockImEinschub(el)) return null;
  const kurz = quelle.replace(/\n$/, '');
  const gleich = (f) => f.body === kurz || (f.closeLine > zeilen && f.body === quelle);
  const treffer = bloecke.filter(gleich);
  const leer = /\n\n$/.test(quelle);
  const nachNummer = bloecke[nummer];
  if (treffer.length !== 1) return !leer && treffer.includes(nachNummer) ? nachNummer : null;
  const zeile = Number(el.dataset.dtLineStart || el.dataset.evLineStart);
  if (treffer[0].openLine === zeile) return treffer[0];
  if (leer) return null;
  const wie1661 = (f) => f.body.replace(/\n$/, '') === kurz;
  if (nachNummer && wie1661(nachNummer)) return nachNummer === treffer[0] ? nachNummer : null;
  return bloecke.filter(wie1661).length === 1 ? treffer[0] : null;
}
