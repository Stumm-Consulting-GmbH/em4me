// 4T-003181 (Epic 3E-000492): Was «Speichern unter» an seinem Ziel vorfindet.
//
// Bis hierher schrieb `file:saveAs` den Text des Reiters unbesehen in die
// gewählte Datei. Bei einem geteilten Dokument trägt dieser Text die
// Zuordnungs-Zeile der Kopf-Datei; die «Kopie» war damit ein Zeiger auf das
// Original, und das nächste Speichern überschrieb es. Umgekehrt ersetzte der
// Weg ohne Rückfrage zur Sache eine Datei, die Teil eines ANDEREN geteilten
// Dokuments ist, und zerstörte es damit.
//
// Dieses Modul beantwortet die Sachfrage vor dem Schreiben, das Kanal-Modul
// `files.js` verdrahtet die Antwort. Es reicht außerdem die Tafel der
// Datei-Arten des Speichern-Dialogs an `files.js` weiter und bestimmt die
// Vorbelegung des Dialogs (aus `files.js` geschnitten, als beide Seiten des
// Nachzugs vom 2026-12-21 dort Funktion mitbrachten).
'use strict';

const path = require('node:path');
const { pathCompareKey } = require('../../shared/platform');
const { isInsideArea } = require('../area/area-path');
const { kopfVon, ohneZuordnung } = require('../documents/eigenstaendiger-text');

// 4T-001805: Die Datei-Arten des Speichern-Dialogs stehen in
// documents/datei-arten.js (4T-003204); dieses Modul reicht sie an files.js weiter.
const { DATEI_ARTEN } = require('../documents/datei-arten');

/**
 * Ordnet das gewählte Ziel ein.
 *
 * `quellPfad` ist der Pfad des Dokuments, das gespeichert wird (der Vorschlag
 * des Aufrufers), `inhalt` sein Text. Liefert
 *   - `{ art:'eigen' }`: Das Ziel ist eine Datei DESSELBEN geteilten Dokuments
 *     (Kopf-Datei oder Folgeteil). Der Vorgang ist dann ein Speichern und läuft
 *     vollständig über dessen Weg, samt Abgleich und Zerlegung;
 *   - `{ art:'fremd' }`: Das Ziel ist Teil eines anderen geteilten Dokuments.
 *     Geschrieben wird nicht, gleich ob der eigene Text geteilt ist: Eine
 *     einzelne ersetzte Teil-Datei zerstört das andere Dokument;
 *   - `{ art:'frei', text, geaendert }`: jedes andere Ziel. `text` ist der zu
 *     schreibende Text mit einheitlichen Zeilenenden und OHNE Zuordnungs-Zeile,
 *     `geaendert` sagt, ob eine Zeile entfernt wurde. Ein ungeteilter Text
 *     kommt unverändert zurück.
 *
 * `grenze` trägt die Prüfungen des Kanals für die Quelle (siehe `quelleLesbar`).
 */
async function bestimmeZiel(quellPfad, absolute, inhalt, grenze) {
  const zielKopf = await kopfVon(absolute);
  if (zielKopf) {
    const quelle = typeof quellPfad === 'string' && quellPfad ? path.resolve(quellPfad) : null;
    const quellKopf = quelle && (await quelleLesbar(quelle, grenze)) ? await kopfVon(quelle) : null;
    const eigen = !!quellKopf && pathCompareKey(quellKopf) === pathCompareKey(zielKopf);
    return { art: eigen ? 'eigen' : 'fremd' };
  }
  const normalisiert = String(inhalt || '').replace(/\r\n?/g, '\n');
  const text = ohneZuordnung(normalisiert);
  return { art: 'frei', text, geaendert: text !== normalisiert };
}

/**
 * Darf der Hauptprozess die Quelle lesen? Ihren Pfad nennt das Anzeige-Fenster
 * (Sicherheits-Review des Bündels 3E-000492, Runde 1, Hinweis 1): Gelesen wird
 * sie deshalb nur innerhalb der Lese-Grenze des Fensters, derselben wie bei
 * `file:read`, und nicht in einem geschützten Ordner. Sonst gilt sie als
 * unbekannt, und ein Ziel in einem geteilten Dokument ist dann «fremd»:
 * Geschrieben wird nicht. Ohne Grenz-Prüfung wird nicht gelesen.
 *
 * @param {string} quelle Absoluter Pfad der Quelle.
 * @param {{owner: object|null, liegtInLeseGrenze: Function, checkTarget?: Function}} [grenze]
 *   `checkTarget` aus `channel-guard.js`; fehlt es, entfällt nur diese Prüfung
 *   (wie in `protected-dialog-target.js`, für Prüffälle ohne die Verdrahtung).
 * @returns {Promise<boolean>}
 */
async function quelleLesbar(quelle, grenze) {
  const { owner = null, liegtInLeseGrenze, checkTarget } = grenze || {};
  if (typeof liegtInLeseGrenze !== 'function') return false;
  if (!(await liegtInLeseGrenze(owner, quelle))) return false;
  return typeof checkTarget !== 'function' || !(await checkTarget('file:saveAs', quelle, 'read'));
}

/**
 * Meldet dem Anwender, dass das gewählte Ziel zu einem anderen geteilten
 * Dokument gehört. Der Aufrufer öffnet danach den Dialog erneut, wie an der
 * Bereichs-Grenze.
 */
async function meldeFremdesDokument({ dialog, owner, tForWindow, ziel }) {
  await dialog.showMessageBox(owner || undefined, {
    type: 'warning',
    title: tForWindow(owner, 'save.saveAsTitle'),
    message: tForWindow(owner, 'statusbar.saveAsForeignSplit'),
    detail: ziel,
    buttons: ['OK'],
  });
}

/**
 * Vorbelegung des Speichern-Dialogs. Ohne Bereich der Vorschlag des Fensters
 * oder `unbenannt` (lokalisierter Stamm samt Endung der Datei-Art); in einer
 * Bereichs-App liegt sie im Bereich, ein Vorschlag außerhalb behält nur seinen
 * Dateinamen (4T-000323). Fehlt der Ordner des Bereichs, liegt sie im
 * Ersatz-Ordner der Grenze, ebenfalls nur mit dem Dateinamen (4T-003204).
 */
function vorbelegung({ area, grenze, suggestedPath, unbenannt }) {
  const vorschlag = suggestedPath || unbenannt;
  if (!area) return vorschlag;
  if (grenze.fehlt()) return path.join(grenze.ordner(), path.basename(vorschlag));
  if (!suggestedPath) return path.join(area.rootPath, unbenannt);
  if (isInsideArea(area.rootPath, suggestedPath)) return suggestedPath;
  return path.join(area.rootPath, path.basename(suggestedPath));
}

module.exports = { DATEI_ARTEN, bestimmeZiel, meldeFremdesDokument, vorbelegung };
