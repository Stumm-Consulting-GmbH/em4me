// 4T-002689 (Epic 3E-000415, Story 4S-001215): Der Schreibweg der Text-Befehle
// auf die Platte — für ein gewöhnliches wie für ein in Teile zerlegtes Dokument.
//
// **Warum ein eigener Weg.** Bis hierher las der Platten-Weg der Inhalts-Befehle
// allein die Kopf-Datei, roh, und schrieb sie zurück. In einem geteilten
// Dokument hängte `append` damit an das Ende des ERSTEN Teils, also mitten ins
// Dokument, und `insert` und `replace` fanden eine Stelle in einem späteren Teil
// nicht (Beleg im Task, 2026-11-14). Dieser Weg liest den zusammengesetzten
// Stand, wendet die Bearbeitung auf das ganze Dokument an und schreibt die Teile
// so, wie es das Speichern von Hand tut.
//
// **Dieselben Bausteine in derselben Reihenfolge wie `file:save`**
// (`src/main/ipc/files.js`), ohne jenes Modul anzufassen (technische Festlegung
// vom 2026-11-14): Stand mit den Teilen (`readStateForSave`), Sperre bei
// fehlenden Teilen, Teilungs-Planung (`planeTeilung`, seit 4T-003048 gemeinsam),
// Sicherung des alten Gesamt-Stands, wenn mehr als eine Datei geschrieben wird,
// Schreiben (`writeDocumentParts` oder die ganze Datei), Historie
// (`recordMddOnSave`). Dass beide Wege ein geteiltes Dokument gleich lesen und
// gleich schreiben, hält der Wächter-Prüffall in
// `test/unit/workflow-geteilte-dokumente.test.js` fest.
//
// **Reihe und Vergleich** (4T-002873, Epic 3E-000451, Weg W4 im Konzept
// «Schreib-Reihenfolge je Datei»): Lesen, Bearbeiten, Urteil der Datenbank und
// Schreiben laufen im Platz des Dokuments in der Schreib-Reihe
// (`inDerReihe`, `src/main/documents/schreib-reihe.js`); kein anderer Weg
// derselben Instanz, der über die Reihe schreibt, schreibt dazwischen. Vor dem
// Schreiben vergleicht der Baustein jede Datei mit dem gelesenen Stand, bei
// einem geteilten Dokument je Teil. Weicht der Stand ab, schreibt der Schritt
// nicht und endet mit `conflict`; ist die kurze Schreib-Sperre belegt, mit
// `busy`. Ein erneuter Versuch entfällt bewusst: Ein Workflow-Schritt plant auf
// dem Stand, den der Anwender beim Start vor Augen hatte (Konzept, Kapitel 3).
//
// **Bewusst NICHT übernommen** aus `file:save`:
//   - die Rückfrage beim ersten Teilen: Hebt ein Workflow ein gewöhnliches
//     Dokument erstmals über die Schwelle, wird es ungeteilt geschrieben, ohne
//     Frage und ohne Halt; geteilt wird beim nächsten Speichern von Hand mit der
//     gewohnten Rückfrage (Entscheidung des Auftraggebers vom 2026-11-14). Eine
//     Tabellen-Datei teilt der Weg wie das Speichern von Hand, dort fragt auch
//     der Editor nicht;
//   - die Prüfungen der Datenbank (Schutz der Definition, Prüfung einer
//     Karteikarte): An ihre Stelle tritt seit 4T-002690 das strengere Urteil
//     der Text-Befehle (`workflow-db-urteil.js`), hereingereicht als
//     `optionen.pruefe` und gerufen, bevor eine Datei geschrieben wird.
//
// **Lauf-Marke statt Selbst-Schreib-Marke** (4T-002461): Jede geschriebene
// Datei, auch jeder Teil und die Begleitdatei mit dem Katalog, bekommt vor dem
// Schreiben die Lauf-Marke über die Schreib-Marke der Bausteine. Die
// Selbst-Schreib-Marke bleibt aus, damit ein ungeändert geöffnetes Dokument in
// jedem Fenster neu lädt.
//
// **Zweiter Nutzer des Schreib-Schritts** (4T-002813): Das zeilen-genaue
// Rückschreiben der Aufgaben-Abfrage (`src/main/ipc/aufgaben-zeile-schreiben.js`)
// liest ein geteiltes Dokument über `liesStand` und schreibt es über
// `schreibeDokumentTeile`, dort ganz ohne Schreib-Marke. Die Marke reicht
// deshalb der Aufrufer herein; dieser Weg reicht die Lauf-Marke.
//
// **Meldung bei unveränderter Kopf-Datei** (4T-002812): Neu geladen wird über
// die Beobachtung der Kopf-Datei. Schreibt der Weg in einem geteilten Dokument
// nur Folgeteile, meldet er die Änderung deshalb selbst
// (`deps.meldeDateiAenderung`, Datei-Beobachtung).
//
// Eigener Zustand: keiner.
'use strict';

const {
  inDerReihe,
  ersetzeVerglichen,
  schluesselFuer,
  mitBegleitdatei,
} = require('../documents/schreib-reihe');
const { merkeLaufStand } = require('../documents/self-write');
const { KEIN_UTF8, istBearbeitbar } = require('../documents/text-bytes');
const { sicherungsGrund } = require('../documents/mdd-history');
// Zweitblick Runde 1, Befund 1: Ein unverändert geöffnetes Fenster folgt dem
// geschriebenen Stand (Puffer-Overlay-Schicht).
const { folgePlattenStand } = require('../index/overlay.js');
const fs = require('node:fs/promises');
const {
  readAssembledDocument,
  readStateForSave,
  writeDocumentParts,
  planeTeilung,
  fremdeTeilDatei,
} = require('../documents/document-parts-io');
const {
  readPartLine,
  writePartLine,
  baseBasenameOf,
  isBlankPartBase,
  FIRST_PART_INDEX,
} = require('../../shared/document-parts');
const path = require('node:path');
const { pathCompareKey } = require('../../shared/platform.js');
const { resolveAreaPath } = require('./workflow-area-path.js');
const { assembleParts } = require('../../shared/document-assembly');
const { applyContentEdit } = require('../../shared/workflows/workflow-edit.js');

// Byte-Order-Zeichen, als Code gebildet, damit es nicht unsichtbar im Quelltext steht.
const BOM = String.fromCharCode(0xfeff);

function fehlschlag(code, detail = {}) {
  return { ok: false, code, detail };
}

function fehlerCode(err) {
  return err && err.code ? err.code : null;
}

// --- Grenze des Bereichs für Pfade aus Dokument-Inhalt ------------------------
//
// Sicherheits-Review, Runde 1 (blockierend): Der Grundname in der
// Zuordnungs-Zeile `doc-part` ist Dokument-Inhalt. Der Lese-Weg der Teile bildet
// daraus den Pfad der Kopf-Datei (`path.join(dir, base + ext)`), und ein
// Grundname mit `../`, Rückstrich oder Laufwerk führte aus dem Bereich heraus;
// ebenso ein Teil, der als Verweis nach außen zeigt. Deshalb gilt hier, BEVOR
// der Lese-Weg der Teile läuft: Kopf-Datei, Teile und Begleitdatei liegen im
// Ordner der genannten Datei, der Grundname ist ein blanker Name, und jede
// vorhandene Datei des Dokuments besteht dieselbe Prüfung wie ein genannter
// Schritt-Pfad (`resolveAreaPath`: Text, Innerhalb-Prüfung, echter Ort). Nach
// dem Lesen werden die gelieferten Pfade erneut gegen den Ordner gehalten, vor
// dem Schreiben jeder Ziel-Pfad. Fehlschlag ist `outsideArea`.

// Ein blanker Datei-Name nach der Regel des Lese-Wegs der Teile
// (`isBlankPartBase` in src/shared/document-parts.js, 4T-002811): kein Trenner,
// kein Laufwerk, kein Punkt-Segment, keine Steuerzeichen, kein reservierter
// Geräte-Name, unter Windows kein Doppelpunkt. Bis 4T-002811 stand hier eine
// eigene, etwas weitere Fassung; beide Wege prüfen seither nach einer Regel.
const blankerName = isBlankPartBase;

function gleicherOrdner(a, b) {
  return pathCompareKey(path.dirname(path.resolve(a))) === pathCompareKey(path.resolve(b));
}

// Derselbe Weg wie für einen genannten Schritt-Pfad (`workflow-area-path.js`).
async function imBereich(root, abs) {
  const rel = path.relative(path.resolve(root || ''), abs);
  if (rel === '' || path.isAbsolute(rel)) return false;
  return (await resolveAreaPath(root, rel.split(path.sep).join('/'))).ok;
}

/**
 * Prüft die Datei-Menge eines möglicherweise geteilten Dokuments gegen die
 * Grenze, bevor etwas davon gelesen wird.
 *
 * @param {string} root Wurzel des Bereichs.
 * @param {string} abs genannte, bereits gegen die Wurzel geprüfte Datei.
 * @param {string} anzeige Pfad für den Satz eines Halts.
 * @returns {Promise<{ok: true, dir: string}|{ok: false, code: string, detail: object}>}
 */
async function pruefeDokumentOrt(root, abs, anzeige) {
  const ausserhalb = fehlschlag('outsideArea', { path: anzeige });
  const dir = path.dirname(abs);
  if (!(await imBereich(root, abs))) return ausserhalb;
  let inhalt;
  try {
    inhalt = ohneBom(await fs.readFile(abs, 'utf8')).replace(/\r\n/g, '\n');
  } catch {
    return { ok: true, dir };
  }
  const info = readPartLine(inhalt);
  if (!info) return { ok: true, dir };
  if (!blankerName(info.base)) return ausserhalb;
  // Kopf, Teile und Begleitdatei tragen den Grundnamen der Zeile oder den der
  // genannten Datei (Rückfall des Lese-Wegs, wenn der Grundname ins Leere zeigt).
  const grundnamen = [info.base, baseBasenameOf(path.parse(abs).name)].map((p) =>
    pathCompareKey(p),
  );
  let namen;
  try {
    namen = await fs.readdir(dir);
  } catch {
    return ausserhalb;
  }
  const eigeneEndung = (path.extname(abs) || '.md').toLowerCase();
  for (const name of namen) {
    if (!gehoertZumDokument(name, grundnamen, eigeneEndung)) continue;
    if (!(await imBereich(root, path.join(dir, name)))) return ausserhalb;
  }
  return { ok: true, dir };
}

// Endungs-Liste wie im Lese-Weg der Teile (`document-parts-io.js`).
const MD_ENDUNG_RE = /\.(md|markdown|mdown|mkd)$/i;

// Sicherheits-Review, Runde 2 (Hinweis 2): Zum Dokument gehören die Namen, die
// der Lese-Weg der Teile öffnet: Kopf-Datei und Teile mit Markdown-Endung und
// die Begleitdatei `.mdd`, je mit dem Grundnamen. Runde 3 (Hinweis): dazu die
// Endung der genannten Datei, denn fehlt eine Kopf-Datei mit Markdown-Endung,
// bildet der Lese-Weg den Kopf-Pfad mit ihr (ein Ziel `notiz.txt` führt auf
// `<Grundname>.txt`). Eine fremde Nachbar-Datei mit demselben Namens-Anfang
// (`Bericht.alt.md`, `Bericht.assets`) gehört nicht dazu und hält ein
// gewöhnliches geteiltes Dokument nicht an.
function gehoertZumDokument(name, grundnamen, eigeneEndung) {
  const teile = path.parse(name);
  const endung = teile.ext.toLowerCase();
  if (endung !== '.mdd' && endung !== eigeneEndung && !MD_ENDUNG_RE.test(name)) return false;
  return (
    grundnamen.includes(pathCompareKey(teile.name)) ||
    grundnamen.includes(pathCompareKey(baseBasenameOf(teile.name)))
  );
}

// Nach dem Lesen: Kopf-Datei und jeder gelesene Teil liegen im geprüften Ordner
// und bestehen die Prüfung des echten Orts. Sicherheits-Review, Runde 2
// (Hinweis 1): Die Prüfung vor dem Lesen hängt am Namens-Vergleich; diese hier
// prüft jeden Pfad, den der Lese-Weg wirklich geliefert hat, unabhängig davon,
// wie das Datei-System Namen gleichsetzt, bevor ein Inhalt an den Aufrufer geht.
async function standImOrdner(root, stand, dir) {
  const pfade = [stand.headPath, ...(stand.teile || []).map((t) => t.pfad)].filter(Boolean);
  for (const p of pfade) {
    if (!gleicherOrdner(p, dir) || !(await imBereich(root, p))) return false;
  }
  return true;
}

// 4T-003456 (Story 4S-001314): Eine Datei, die nicht in UTF-8 vorliegt, hält den
// Schritt an. Betrifft es einen Folgeteil, nennt der Satz dessen Datei.
function fehlschlagKeinUtf8(root, stand, anzeige) {
  const genannt = path.basename(anzeige) === path.basename(stand.pfad);
  const betroffen = path.relative(root, stand.pfad).split(path.sep).join('/');
  return fehlschlag(KEIN_UTF8, { path: genannt ? anzeige : betroffen });
}

// Der Stand vor der Bearbeitung, mit der Sperre bei fehlenden Teilen. Ein Teil,
// der laut Dateinamen oder Katalog fehlt oder sich nicht lesen lässt, hält den
// Lauf an: Ein Schreiben aus dem unvollständigen Stand verlöre ihn endgültig,
// genau wie beim Speichern aus dem Editor.
async function liesStand(root, ziel) {
  const anzeige = typeof ziel.rel === 'string' ? ziel.rel : ziel.abs;
  // Sicherheits-Review, Runde 1: die Grenze im Baustein selbst, damit kein
  // Aufrufer sie vergessen kann (Abschnitt «Grenze des Bereichs» oben).
  const ort = await pruefeDokumentOrt(root, ziel.abs, anzeige);
  if (!ort.ok) return ort;
  const stand = await readStateForSave(ziel.abs);
  if (!stand.ok && stand.code === 'part-missing') {
    return fehlschlag('partsMissing', { path: anzeige, teile: String(stand.fehlenderTeil) });
  }
  if (stand.reason === KEIN_UTF8) return fehlschlagKeinUtf8(root, stand, anzeige);
  if (!stand.ok) return fehlschlag('targetMissing', { path: anzeige, fsCode: stand.code || null });
  if (stand.fehlend.length > 0) {
    return fehlschlag('partsMissing', { path: anzeige, teile: stand.fehlend.join(', ') });
  }
  if (!(await standImOrdner(root, stand, ort.dir))) {
    return fehlschlag('outsideArea', { path: anzeige });
  }
  return { ...stand, ordner: ort.dir };
}

/**
 * Der Pfad, unter dem die Anwendung ein Dokument führt (Zweitblick, Runde 1):
 * bei einem Folgeteil eines geteilten Dokuments die Kopf-Datei, sonst der Pfad
 * selbst. Ein Fenster hält ein geteiltes Dokument immer unter dem Pfad der
 * Kopf-Datei (Lese-Weg `file:read`); wer mit dem Pfad eines Folgeteils nach
 * dem Besitzer eines ungespeicherten Stands fragt, fände ihn nicht.
 *
 * Der Regelfall kostet ein Lesen der genannten Datei: Ohne Zuordnungs-Zeile
 * oder mit Position 1 ist sie selbst die Kopf-Datei. Nur ein Folgeteil wird
 * über den Lese-Weg der Teile aufgelöst, ohne den Katalog zu schreiben.
 *
 * Sicherheits-Review, Runde 1: Vor jedem Lesen prüft `pruefeDokumentOrt` die
 * Datei-Menge des Dokuments gegen den Ordner und die Bereichs-Wurzel, danach
 * wird der aufgelöste Kopf-Pfad selbst noch einmal geprüft.
 *
 * @param {string} root Wurzel des Bereichs.
 * @param {string} abs absoluter Pfad einer vorhandenen, gegen die Wurzel geprüften Datei.
 * @param {string} anzeige Pfad für den Satz eines Halts.
 * @returns {Promise<{ok: true, kopf: string}|{ok: false, code: string, detail: object}>}
 *   bei einem Lesefehler `kopf` gleich `abs`; Code `outsideArea`.
 */
async function kopfPfadVon(root, abs, anzeige) {
  const ort = await pruefeDokumentOrt(root, abs, anzeige);
  if (!ort.ok) return ort;
  let inhalt;
  try {
    inhalt = ohneBom(await fs.readFile(abs, 'utf8')).replace(/\r\n/g, '\n');
  } catch {
    return { ok: true, kopf: abs };
  }
  const info = readPartLine(inhalt);
  if (!info || info.index === FIRST_PART_INDEX) return { ok: true, kopf: abs };
  const doc = await readAssembledDocument(abs, inhalt, { ohneKatalog: true });
  const kopf = doc.ok && typeof doc.path === 'string' ? doc.path : abs;
  if (kopf === abs) return { ok: true, kopf };
  // Die Kopf-Datei trägt ihre eigene Zuordnungs-Zeile; sie wird wie die
  // genannte Datei geprüft, bevor ein Aufrufer sie liest oder schreibt.
  if (!gleicherOrdner(kopf, ort.dir)) return fehlschlag('outsideArea', { path: anzeige });
  const kopfOrt = await pruefeDokumentOrt(root, kopf, anzeige);
  return kopfOrt.ok ? { ok: true, kopf } : kopfOrt;
}

/**
 * Der Stand eines Fensters, der einem Lauf vor der Platte gilt (4T-003185,
 * Epic 3E-000492): allein der ungespeicherte. Ein unverändert geöffnetes
 * Fenster meldet seinen Stand zwar auch, er kann aber hinter der Platte
 * zurückliegen, solange das Fenster nicht neu geladen hat; ein Schritt setzte
 * dann einen überholten Text ein oder fand eine Aufgabe nicht. Kennt der
 * Aufrufer nur `bufferTextFor` (die Auskünfte der Datenbank), bleibt es bei
 * jedem gemeldeten Stand.
 *
 * @param {object|null} backlinks Index mit `ungespeicherterTextFor` oder `bufferTextFor`.
 * @param {string} pfad absoluter Pfad.
 * @returns {string|null} der Text, oder null, wenn die Platte gilt.
 */
function fensterStandFuerLauf(backlinks, pfad) {
  if (!backlinks) return null;
  if (typeof backlinks.ungespeicherterTextFor === 'function') {
    return backlinks.ungespeicherterTextFor(pfad);
  }
  return typeof backlinks.bufferTextFor === 'function' ? backlinks.bufferTextFor(pfad) : null;
}

/**
 * Ein Dokument so, wie die Anwendung es führt (Zweitblick, Runden 1 und 2): der
 * Pfad der Kopf-Datei und der Text des ganzen Dokuments, also der
 * ungespeicherte Stand eines Fensters, sonst bei einem geteilten Dokument der
 * zusammengesetzte Stand aller Teile (samt Zuordnungs-Zeile im Dateikopf, wie
 * ihn der Editor zeigt) und bei einem ungeteilten die Datei roh, nur ohne
 * Byte-Order-Zeichen, wie vor 4T-002689. Fehlt ein Teil, hält der Schritt an.
 *
 * @param {object} backlinks Index mit `ungespeicherterTextFor` oder `bufferTextFor`.
 * @param {string} root Wurzel des Bereichs.
 * @param {string} abs absoluter Pfad, auch eines Folgeteils.
 * @param {string} anzeige Pfad für den Satz eines Halts.
 * @param {string} fehlt Code, wenn sich die Datei nicht lesen lässt.
 * @returns {Promise<{ok: true, kopf: string, text: string}|{ok: false, code: string, detail: object}>}
 */
async function liesDokument(backlinks, root, abs, anzeige, fehlt) {
  const aufgeloest = await kopfPfadVon(root, abs, anzeige);
  if (!aufgeloest.ok) return aufgeloest;
  const kopf = aufgeloest.kopf;
  const puffer = fensterStandFuerLauf(backlinks, kopf);
  if (typeof puffer === 'string') return { ok: true, kopf, text: ohneBom(puffer) };
  let bytes;
  try {
    bytes = await fs.readFile(kopf);
  } catch (err) {
    return fehlschlag(fehlt, { path: anzeige, fsCode: fehlerCode(err) });
  }
  // 4T-003456: auch als Quelle nicht; ihr Text trüge Ersatzzeichen in ein
  // anderes Dokument.
  if (!istBearbeitbar(bytes)) return fehlschlag(KEIN_UTF8, { path: anzeige });
  const roh = ohneBom(bytes.toString('utf8'));
  if (!readPartLine(roh)) return { ok: true, kopf, text: roh };
  const stand = await readStateForSave(kopf);
  if (!stand.ok && stand.code === 'part-missing') {
    return fehlschlag('partsMissing', { path: anzeige, teile: String(stand.fehlenderTeil) });
  }
  if (stand.reason === KEIN_UTF8) return fehlschlagKeinUtf8(root, stand, anzeige);
  if (!stand.ok) return fehlschlag(fehlt, { path: anzeige, fsCode: stand.code || null });
  if (stand.fehlend.length > 0) {
    return fehlschlag('partsMissing', { path: anzeige, teile: stand.fehlend.join(', ') });
  }
  if (!(await standImOrdner(root, stand, path.dirname(kopf)))) {
    return fehlschlag('outsideArea', { path: anzeige });
  }
  return { ok: true, kopf, text: stand.text };
}

/**
 * Der Text einer Quelle (`from-file`) als ganzes Dokument, ohne Zuordnungs-Zeile
 * (Zweitblick, Runde 1, Befund 2). Eine ungeteilte Quelle kommt wortgleich an
 * (Runde 2, Befund 1).
 *
 * @param {object} backlinks Index mit `ungespeicherterTextFor` oder `bufferTextFor`.
 * @param {string} root Wurzel des Bereichs.
 * @param {string} abs absoluter Pfad der Quelle.
 * @param {string} anzeige Pfad für den Satz eines Halts.
 * @returns {Promise<{ok: true, text: string}|{ok: false, code: string, detail: object}>}
 *   Codes `partsMissing`, `sourceMissing`, `outsideArea`.
 */
async function liesQuelle(backlinks, root, abs, anzeige) {
  const dokument = await liesDokument(backlinks, root, abs, anzeige, 'sourceMissing');
  if (!dokument.ok) return dokument;
  return { ok: true, text: ohneZuordnung(dokument.text) };
}

// Der zusammengesetzte Stand trägt die Zuordnungs-Zeile der Kopf-Datei im
// Dateikopf, auch im Puffer eines Fensters. In einen anderen Text eingesetzt
// gehört sie nicht dorthin: Stünde sie am Anfang des Ziels, gälte dieses als
// Teil eines fremden Dokuments. Entfernt wird sie wie beim Wiedervereinen;
// ein Dateikopf, der nur sie trug, entfällt dabei ganz.
//
// Zweitblick, Runde 2: Nur ein Text MIT Zuordnungs-Zeile wird bereinigt, jeder
// andere geht unverändert durch; `writePartLine` gibt den Dateikopf über die
// YAML-Bibliothek neu aus (Leerraum und Listen-Einrückung normalisiert, ein
// Dateikopf aus Kommentaren entfällt), und das darf eine Quelle ohne Teilung
// nie treffen. Bei einer geteilten Quelle bleibt diese Normalisierung als
// benannte offene Stelle (Kapitel «Lösung» des Tasks).
function ohneZuordnung(text) {
  if (!readPartLine(text)) return text;
  const ohne = writePartLine(text, null);
  return ohne.ok ? ohne.text : text;
}

function ohneBom(text) {
  return text.startsWith(BOM) ? text.slice(BOM.length) : text;
}

// 4T-002873: der gelesene Inhalt der Datei unter `pfad`, wie der Baustein ihn
// vergleicht. Ein ungeteiltes Dokument trägt sich selbst als einzigen Teil.
// Ein Dokument, das bisher geteilt war und nun in einer Datei steht, vergleicht
// die Kopf-Datei mit ihrem eigenen gelesenen Inhalt, nicht mit dem Gesamt-Stand.
function gelesenerInhalt(stand, pfad) {
  const schluessel = pathCompareKey(path.resolve(pfad));
  const teil = (stand.teile || []).find(
    (t) => t && typeof t.pfad === 'string' && pathCompareKey(path.resolve(t.pfad)) === schluessel,
  );
  if (teil && typeof teil.content === 'string') return teil.content;
  return stand.geteilt ? '' : stand.text;
}

// Ein Ausgang des Bausteins (`conflict`, `busy`, `definitionAbgewiesen`) als
// Fehler, damit er durch den Schreib-Schritt bis zum Weg kommt.
function bausteinFehler(ausgang) {
  return Object.assign(new Error(String(ausgang.reason)), { baustein: ausgang });
}

// 4T-003197 (Story 4S-000846, AK12): der Grund, den der Anwender erfährt, wenn
// ein großes Dokument ungeteilt geschrieben wurde. «Kein Schnittpunkt» gilt für
// jedes Dokument. Eine fremde Datei zählt nur bei einer Tabellen-Datei: Ein
// gewöhnliches Dokument teilt dieser Weg beim ersten Mal nie, die fremde Datei
// verhindert dort nichts.
function ungeteiltGrund(plan) {
  if (plan.geteilt) return null;
  if (plan.grund === 'kein-schnittpunkt') return plan.grund;
  if (plan.grund === 'fremde-datei' && plan.teilung.istTabelle) return plan.grund;
  return null;
}

/**
 * Teilung planen und die Dateien eines Dokuments schreiben, wie das Speichern
 * von Hand: Grenz-Prüfung jedes Ziel-Pfads, Sicherung des alten Gesamt-Stands
 * bei mehr als einer Datei, dann die Teile. Wirft bei einem Schreibfehler,
 * an der Grenze mit `grenze: true`.
 *
 * 4T-002813: herausgelöst, damit auch das zeilen-genaue Rückschreiben der
 * Aufgaben-Abfrage (`src/main/ipc/aufgaben-zeile-schreiben.js`) ein geteiltes
 * Dokument auf demselben Weg schreibt. Die Schreib-Marke reicht der Aufrufer
 * herein: der Lauf eines Workflows die Lauf-Marke, das Rückschreiben keine.
 *
 * @param {{root: string, owner: object, bereichsWurzel?: string|null}} ctx
 *   Wurzel des Bereichs und Fenster; `bereichsWurzel` ist die Wurzel für den
 *   Definitions-Schutz. Der Lauf eines Workflows setzt sie nicht und bekommt
 *   im Baustein den innersten offenen Bereich (4T-002878, Runde 3).
 * @param {object} stand Stand aus `liesStand`, mit `ordner`.
 * @param {string} zielPfad Pfad der Kopf-Datei.
 * @param {string} neu neuer Gesamt-Stand mit LF.
 * @param {boolean} recordHistory ob die Historie den Schreibvorgang aufnimmt.
 * 4T-002873: Der Schritt schreibt über den Baustein der Schreib-Reihe und
 * vergleicht jede Datei vorher mit dem gelesenen Stand (`stand.teile`); der
 * Aufruf muss im Platz des Dokuments laufen. Meldet der Baustein einen Ausgang
 * wie `conflict`, wirft die Funktion mit dem Feld `baustein` (Ausgang samt
 * `pfad`), ohne geschrieben zu haben. Seit 4T-002877 schreiben beide Aufrufer
 * so; den Schalter `verglichen` gibt es nicht mehr.
 *
 * @param {{recordMddOnSave: Function, markSelfWriting?: Function}} wege
 * @returns {Promise<{text: string, kopfGeschrieben: boolean, grund?: string}>}
 *   geschriebener Gesamt-Stand und ob die Kopf-Datei darunter war; `grund`
 *   (4T-003197) nur, wenn das Dokument deshalb ungeteilt blieb, siehe
 *   `ungeteiltGrund`.
 */
async function schreibeDokumentTeile(ctx, stand, zielPfad, neu, recordHistory, wege) {
  const { recordMddOnSave, markSelfWriting } = wege;
  const owner = ctx.owner;
  // 4T-003048 (Story 4S-000846, AK11): Träfe die erste Teilung eine vorhandene
  // Datei, die nicht zum Dokument gehört, plant `planeTeilung` ungeteilt, wie
  // für `file:save`.
  const plan = await planeTeilung(zielPfad, neu, {
    base: stand.basisName,
    bestand: stand.geteilt ? stand.teile : [],
  });
  if (plan.ok === false) throw new Error(plan.error);
  // Erstes Teilen eines gewöhnlichen Dokuments: ungeteilt weiter (siehe Kopf).
  const teilen = plan.geteilt && !(plan.neuGeteilt && !plan.teilung.istTabelle);
  if (!teilen) {
    const ergebnis = await ersetzeVerglichen(zielPfad, neu, {
      erwartet: gelesenerInhalt(stand, zielPfad),
      markSelfWriting,
      bereichsWurzel: ctx.bereichsWurzel,
    });
    if (!ergebnis.ok) throw bausteinFehler({ ...ergebnis, pfad: zielPfad });
    const grund = ungeteiltGrund(plan);
    return grund
      ? { text: neu, kopfGeschrieben: true, grund }
      : { text: neu, kopfGeschrieben: true };
  }
  // Sicherheits-Review, Runde 1: Jede Datei, die gleich geschrieben wird, liegt
  // im geprüften Ordner und besteht die Prüfung eines Schritt-Pfads. Die
  // Prüfung steht vor dem Sicherungs-Eintrag darunter, damit ein Halt an der
  // Grenze auch die Begleitdatei unverändert lässt (Zweitblick des Epics).
  const ext = path.extname(zielPfad) || '.md';
  for (const teil of plan.teile) {
    const p = teil.pfad || path.join(path.dirname(zielPfad), `${teil.basename}${ext}`);
    const zulaessig =
      blankerName(path.basename(p)) &&
      gleicherOrdner(p, stand.ordner) &&
      (await imBereich(ctx.root, p));
    if (!zulaessig) throw Object.assign(new Error('outsideArea'), { grenze: true });
  }
  // Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 122): Trägt
  // eine fremde Datei den Namen eines neuen Teils, endet der Weg hier; auch
  // diese Prüfung steht vor dem Sicherungs-Eintrag, damit nichts geschrieben ist.
  const belegt = await fremdeTeilDatei(zielPfad, plan.teile, stand.teile || []);
  if (belegt) {
    throw Object.assign(new Error('fremde-datei'), { code: 'fremde-datei', pfad: belegt });
  }
  // Berührt das Schreiben mehr als eine Datei, liegt der alte Gesamt-Stand
  // vorher in der Historie, auch bei abgeschalteter Historisierung — wie in
  // `file:save`: Zwei Dateien lassen sich nicht in einem Zug schreiben.
  // 4T-003504: Gelingt die Sicherung nicht, wird kein Teil geschrieben, gleich
  // ob die Historie eingeschaltet ist; der Weg endet mit dem Grund.
  const mehrDateien = plan.teile.filter((t) => t.geaendert).length > 1;
  if (mehrDateien) {
    const angaben = { trotzAussetzen: true };
    const sicherung = await recordMddOnSave(owner, zielPfad, stand.text, stand.text, angaben);
    if (!sicherung || sicherung.ok !== true) {
      const grund = sicherungsGrund(sicherung);
      throw Object.assign(new Error(`backupFailed-${grund}`), { sicherung: true, grund });
    }
  }
  const res = await writeDocumentParts(zielPfad, plan.teile, {
    markSelfWriting,
    vergleich: stand.teile || [],
    bereichsWurzel: ctx.bereichsWurzel,
  });
  if (!res.ok && res.reason) throw bausteinFehler(res);
  if (!res.ok) throw Object.assign(new Error(res.error), { code: res.code, pfad: res.pfad });
  const kopf = pathCompareKey(zielPfad);
  return {
    text: assembleParts(plan.teile.map((t) => ({ index: t.index, content: t.text }))).text,
    kopfGeschrieben: (res.geschrieben || []).some((p) => pathCompareKey(p) === kopf),
  };
}

// 4T-002873: der Pfad für den Satz eines Halts, in der Form des Workflows:
// die genannte Datei unter ihrem Pfad im Schritt, eine andere Datei desselben
// Dokuments mit ihrem Namen im selben Ordner.
function anzeigePfad(ziel, pfad) {
  if (typeof ziel.rel !== 'string') return pfad;
  const genannt = pathCompareKey(path.resolve(ziel.abs));
  if (pathCompareKey(path.resolve(pfad)) === genannt) return ziel.rel;
  const ordner = path.posix.dirname(ziel.rel.split(path.sep).join('/'));
  return ordner === '.' ? path.basename(pfad) : `${ordner}/${path.basename(pfad)}`;
}

// 4T-002873: Dateien des Dokuments, deren Platz die laufende Arbeit nicht
// hält: Kopf-Datei, gelesene Teile und der Grundname, unter dem neue Teile
// entstünden. Geliefert wird je fehlendem Platz ein Pfad.
async function fehlendePlaetze(stand, abs, gehaltenePfade) {
  const gehalten = new Set(await Promise.all(gehaltenePfade.map((p) => schluesselFuer(p))));
  const kopf = stand.headPath || abs;
  // Dazu die Begleitdatei der Kopf-Datei, in die Historie und Teil-Katalog
  // schreiben (`mitBegleitdatei` in schreib-reihe.js).
  const kandidaten = [
    ...mitBegleitdatei(kopf),
    ...(stand.teile || []).map((t) => t && t.pfad).filter(Boolean),
  ];
  if (stand.basisName) {
    kandidaten.push(
      path.join(path.dirname(kopf), `${stand.basisName}${path.extname(kopf) || '.md'}`),
    );
  }
  const fehlend = new Map();
  for (const p of kandidaten) {
    const s = await schluesselFuer(p);
    if (!gehalten.has(s) && !fehlend.has(s)) fehlend.set(s, p);
  }
  return [...fehlend.values()];
}

// 4T-002873: Ausgang des Bausteins als Fehlschlag des Schritts. Den
// Definitions-Schutz trifft ein Workflow praktisch nie, weil das Urteil der
// Datenbank vorher anhält (4T-002906, Plan-Punkt 6); kommt es doch dazu, steht
// der Satz des Urteils, kein eigener Wortlaut (4T-002906, Festlegung 2).
function ausgangAlsFehlschlag(ausgang, ziel, zielPfad) {
  const anzeige = anzeigePfad(ziel, ausgang.pfad || zielPfad);
  if (['conflict', 'busy', KEIN_UTF8].includes(ausgang.reason)) {
    return fehlschlag(ausgang.reason, { path: anzeige });
  }
  if (ausgang.reason === 'definitionAbgewiesen') {
    const urteil = ausgang.urteil || {};
    if (urteil.art === 'steckbrief') return fehlschlag('dbProfileByText', { path: anzeige });
    return fehlschlag('dbStructureByText', {
      path: anzeige,
      table: urteil.tabelle || path.basename(zielPfad),
    });
  }
  return fehlschlag('writeFailed', { fsCode: ausgang.code || null });
}

/**
 * Baut den Schreibweg der Text-Befehle auf die Platte.
 *
 * @param {object} deps
 * @param {Function} deps.resolveHistoryFor Auflösung der Historisierungs-Schaltung.
 * @param {Function} deps.recordMddOnSave Historien-Paket beim Speichern schreiben.
 * @param {(pfad: string) => number} [deps.meldeDateiAenderung] 4T-002812: Meldung
 *   an die Fenster, die das Dokument beobachten, wenn die Kopf-Datei unverändert
 *   blieb (Datei-Beobachtung, `file-watching.js`).
 * @returns {{schreibeBearbeitung: Function}}
 */
function createPlattenSchreibweg({ resolveHistoryFor, recordMddOnSave, meldeDateiAenderung }) {
  /**
   * Wendet eine fertige Bearbeitung über die Platte auf ein Dokument an.
   *
   * @param {object} ctx Lauf-Kontext mit `owner`.
   * @param {{abs: string, rel?: string}} ziel geprüftes Ziel des Schritts.
   * @param {object} edit Bearbeitung für `applyContentEdit`.
   * @param {{pruefe?: (pfad: string, alt: string, neu: string) => Promise<object>}} [optionen]
   *   4T-002690: das Urteil der Datenbank, gerufen mit dem zusammengesetzten
   *   Stand vor und nach der Bearbeitung, bevor eine Datei geschrieben wird;
   *   ein Fehlschlag daraus beendet den Schritt ohne Schreiben.
   * @returns {Promise<object>} `{ ok: true, effect }` oder `{ ok: false, code, detail }`;
   *   eigene Codes `partsMissing`, `targetMissing`, `writeFailed`, `conflict`
   *   und `busy` (4T-002873), bei einer Abweisung des Definitions-Schutzes die
   *   Codes des Urteils der Datenbank.
   */
  async function schreibeBearbeitung(ctx, ziel, edit, optionen = {}) {
    // 4T-002873: Der Platz entsteht aus dem Namen der genannten Datei; ein
    // Folgeteil teilt ihn mit seiner Kopf-Datei. Nur wenn die Zuordnungs-Zeile
    // einen anderen Grundnamen trägt als die Dateinamen, liegen Dateien des
    // Dokuments in einem weiteren Platz. Dann läuft eine zweite Runde mit allen
    // Plätzen, in der neu gelesen wird.
    // Mit dem Platz der Begleitdatei, in die die Historie schreibt
    // (`mitBegleitdatei`); für ein Markdown-Ziel ist es derselbe.
    const eigene = mitBegleitdatei(ziel.abs);
    const erste = await inDerReihe(eigene, () =>
      bearbeiteImPlatz(ctx, ziel, edit, optionen, eigene),
    );
    if (!erste.weitere) return erste;
    const alle = [...eigene, ...erste.weitere];
    const zweite = await inDerReihe(alle, () => bearbeiteImPlatz(ctx, ziel, edit, optionen, alle));
    if (!zweite.weitere) return zweite;
    // Die Datei-Menge hat sich zwischen beiden Runden geändert.
    return fehlschlag('conflict', { path: anzeigePfad(ziel, ziel.abs) });
  }

  // Der Ablauf im gehaltenen Platz. Liefert `{ weitere }`, wenn Dateien des
  // Dokuments außerhalb der gehaltenen Plätze liegen; dann ist nichts geschehen.
  async function bearbeiteImPlatz(ctx, ziel, edit, optionen, gehaltenePfade) {
    const stand = await liesStand(ctx.root, ziel);
    if (!stand.ok) return stand;
    const weitere = await fehlendePlaetze(stand, ziel.abs, gehaltenePfade);
    if (weitere.length > 0) return { weitere };
    const ergebnis = applyContentEdit(stand.text, edit);
    if (!ergebnis.ok) return fehlschlag(ergebnis.code);
    // Der Kopf-Pfad, nicht der genannte: Ein Folgeteil als Ziel meint das ganze
    // Dokument, wie beim Öffnen im Editor.
    const zielPfad = stand.headPath || ziel.abs;
    if (!ergebnis.changed) {
      return { ok: true, effect: { kind: 'unchanged', paths: [zielPfad], via: 'disk' } };
    }
    // Zeilenenden wie `file:save`: Der Stand ist bereits LF, ein eingesetzter
    // Text aus einer Quelle muss es nicht sein.
    const neu = ergebnis.text.replace(/\r\n/g, '\n');
    // 4T-002690: Das Urteil sieht genau den Stand, der geschrieben würde.
    if (typeof optionen.pruefe === 'function') {
      const urteil = await optionen.pruefe(zielPfad, stand.text, neu);
      if (!urteil.ok) return urteil;
    }
    let grund;
    try {
      const recordHistory = (await resolveHistoryFor(ctx.owner, zielPfad, neu)).effective;
      const geschrieben = await schreibeDokumentTeile(ctx, stand, zielPfad, neu, recordHistory, {
        recordMddOnSave,
        markSelfWriting: merkeLaufStand,
      });
      if (recordHistory) await recordMddOnSave(ctx.owner, zielPfad, stand.text, geschrieben.text);
      // 4T-002812: Blieb die Kopf-Datei unverändert, meldet die Beobachtung
      // nichts; die Fenster erfahren die Änderung von hier (Kopf oben).
      if (!geschrieben.kopfGeschrieben && typeof meldeDateiAenderung === 'function') {
        meldeDateiAenderung(zielPfad);
      }
      // Zweitblick Runde 1, Befund 1: Ein unverändert geöffnetes Fenster folgt
      // sofort, damit der nächste Schritt den geschriebenen Stand liest.
      folgePlattenStand(zielPfad, geschrieben.text);
      grund = geschrieben.grund || null;
    } catch (err) {
      if (err && err.grenze) return fehlschlag('outsideArea', { path: ziel.rel || zielPfad });
      if (err && err.baustein) return ausgangAlsFehlschlag(err.baustein, ziel, zielPfad);
      // 4T-003504: Die Sicherung vor dem Schreiben mehrerer Teile gelang nicht.
      if (err && err.sicherung) {
        return fehlschlag(`backupFailed-${err.grund}`, { path: ziel.rel || zielPfad });
      }
      // Nachtrag vom 2026-12-23 (Antwort 122): Ein weiterer Teil bräuchte den
      // Namen einer fremden Datei; der Satz nennt sie, geschrieben ist nichts.
      if (err && err.code === 'fremde-datei' && err.pfad) {
        return fehlschlag('partNameTaken', { teile: path.basename(err.pfad) });
      }
      return fehlschlag('writeFailed', { fsCode: fehlerCode(err) });
    }
    const effect = { kind: 'edited', paths: [zielPfad], via: 'disk' };
    // 4T-003197: Das Dokument blieb ungeteilt; die Anzeige nennt den Grund.
    if (grund) effect.hinweis = grund;
    return { ok: true, effect };
  }

  return { schreibeBearbeitung };
}

// 4T-002813: `liesStand` und `schreibeDokumentTeile` auch für das zeilen-genaue
// Rückschreiben der Aufgaben-Abfrage (`src/main/ipc/aufgaben-zeile-schreiben.js`),
// seit 4T-002877 dort auch `fehlendePlaetze`; seit 4T-002875 `fehlendePlaetze`
// und `gelesenerInhalt` auch für das Speichern (`src/main/ipc/files.js`).
module.exports = {
  createPlattenSchreibweg,
  fehlendePlaetze,
  fensterStandFuerLauf,
  gelesenerInhalt,
  kopfPfadVon,
  liesDokument,
  liesQuelle,
  liesStand,
  schreibeDokumentTeile,
};
