// 4T-001526 (Epic 3E-000169): Der Lauf des bereichsweiten Ersetzens im
// Anzeige-Prozess.
//
// Verbindet die drei Teile, die vorher einzeln entstanden sind: die Auswahl der
// Trefferliste (4T-001525), die Schreib-Strecke im Hauptprozess (4T-001524) und
// die offenen Reiter dieses Fensters.
//
// **Der Auftrag wird geteilt, nicht verdoppelt** (Entscheidung E5). Eine Datei
// mit ungespeicherten Änderungen bekommt die Ersetzung auf ihren PUFFER, als
// eine Rückgängig-Einheit, und bleibt geändert; jede andere geht an den
// Hauptprozess und wird auf der Platte geschrieben. Verworfen wurde das Muster
// des Umbenennens (vorher speichern erzwingen), weil es den Anwender zu
// ungewollten Zwischenständen zwänge. Der Hauptprozess weist eine Datei mit
// abweichendem Puffer ohnehin ab (Grund «offen») — dieser Schnitt hier ist die
// Bedienung, jene Abweisung das Netz darunter.
//
// **Die Ersetzungs-Regel ist geteilt** (`shared/ersetzen-kern.js`): Puffer und
// Platte setzen an derselben Stelle dasselbe ein, sonst hinge das Ergebnis
// daran, ob eine Datei zufällig offen war.
//
// Muster für Puffer-Behandlung und Bericht ist durchgehend die
// Verweis-Nachführung (`modules/views/link-update.js`).
'use strict';

// History-Isolation, damit die programmatische Ersetzung eine eigene
// Rückgängig-Einheit bildet und nicht mit der letzten Nutzer-Eingabe
// verschmilzt (Muster 4T-000345).
import { isolateHistory } from '@codemirror/commands';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
import { state } from '../app/app-state.js';
import { normalizeForCompare } from '../area.js';
import { paneEditors } from '../editor/editor.js';
import { showLinkReportDialog } from '../dialogs/dialogs.js';
import { zeichneNachgeladenenReiter } from '../views/pane-render.js';
import { renderTabbar } from '../views/tabbar.js';
import { kommentarSchutzAus, wendeErsetzungenAn } from '../../../shared/ersetzen-kern.js';
import { kommentarSperre } from '../../../shared/markdown/plugins/comments-geleert.js';
// 4T-003046: meldet die Brücke als Code-Frage des Scanners an (comments-geleert.js).
import '../app/kommentar-code-frage.js';
import { uebernimmLeseZustand } from '../app/teil-zustand.js'; // 4T-003450
// 4T-001531 (Epic 3E-000175): Der Frontmatter-Weg der Tag-Umbenennung, geteilt
// mit dem Hauptprozess aus demselben Grund wie die Ersetzungs-Regel selbst.
import { benenneTagImFrontmatterUm } from '../../../shared/tag-erkennung.js';
import { ausgewaehlteFundstellen, zaehlForm } from './search-panel.js';

function gleicherPfad(a, b) {
  return !!a && !!b && normalizeForCompare(a) === normalizeForCompare(b);
}

// Alle Reiter dieses Fensters mit Datei-Pfad, samt ihrer Spalte und ihrem Rang
// darin. Handbuch- und System-Seiten haben keine Datei und bleiben draußen.
function offeneReiter() {
  const treffer = [];
  for (let p = 0; p < state.panes.length; p++) {
    const pane = state.panes[p];
    for (let i = 0; i < pane.tabs.length; i++) {
      const tab = pane.tabs[i];
      if (!tab.path || tab.manualPage || tab.systemPage) continue;
      treffer.push({ tab, paneIdx: p, aktiv: i === pane.activeIndex });
    }
  }
  return treffer;
}

// Eine Datei gilt als «im Puffer», sobald IRGENDEIN Reiter sie mit
// ungespeicherten Änderungen hält. Der Platten-Stand ist dann nicht der Stand,
// auf dem die Suche ihre Fundstellen ermittelt hat.
function istImPuffer(pfad) {
  return offeneReiter().some((r) => r.tab.dirty && gleicherPfad(r.tab.path, pfad));
}

// Anzeigename einer Datei im Bericht: der Dateiname ohne Pfad, wie in der
// Verweis-Nachführung. Der volle Pfad stünde in der Zeile und machte die Liste
// unlesbar; die Trefferliste daneben zeigt ohnehin den Bereichs-Pfad.
function anzeigeName(pfad) {
  return api.basename(pfad);
}

// 4T-003046 (Sicherheits-Review, Runde 2, Befund 1): Derselbe Schutz wie auf
// der Platte (area-replace.js). Die Fundstellen des einfachen Ersetzens stammen
// aus dem Text ohne private Kommentare; gesucht wird deshalb im Text mit
// geleerten Kommentaren, und Kommentar-Zeichen im Treffer bleiben stehen. Die
// bereinigte Fassung kommt aus dem Zerleger der Anzeige über die Brücke, wie
// beim Quelltext-Export. Tag-Umbenennung und Kalender-Werte ermitteln ihre
// Fundstellen im rohen Text und bleiben ohne Schutz, wie auf der Platte.
//
// 4T-003138: Wie auf der Platte sind auch die Zeilenumbrüche gesperrt, die in
// einem Kommentar liegen (`kommentarSperre`).
function kommentarSchutz(text, ziel, tag) {
  if (Array.isArray(ziel.ersetzungen) || tag) return {};
  const { leer, umbrueche } = kommentarSperre(text, rumpfUeberBruecke);
  return kommentarSchutzAus(text, leer, umbrueche);
}

// Die bereinigte Fassung des Rumpfs aus dem Zerleger der Anzeige, oder null.
// Anders als beim Quelltext-Export gibt es hier keinen Rückfall auf die Regel
// des Fließtexts (Sicherheits-Review zu 4T-003046, Runde 3, Hinweis 1): Er ließe
// Kommentare in den Rümpfen der Sonder-Blöcke ungeschützt. Mit null leert der
// Kern den ganzen Rumpf, die sichere Seite; das Ersetzen meldet die Datei dann,
// statt in ihr zu schreiben.
function rumpfUeberBruecke(rumpf) {
  const bruecke = typeof window !== 'undefined' && window ? window.api : null;
  if (!bruecke || typeof bruecke.quelltextOhneKommentare !== 'function') return null;
  const frei = bruecke.quelltextOhneKommentare(rumpf);
  return typeof frei === 'string' ? frei : null;
}

/**
 * Ersetzt in den offenen, geänderten Reitern auf deren Puffer.
 *
 * Der Puffer wird frisch geprüft: Hat der Anwender seit dem Suchlauf getippt,
 * passen die Offsets nicht mehr, und die Datei wird gemeldet statt geraten.
 */
function ersetzeInPuffern(ziele, opts) {
  const geaendert = [];
  const veraendert = [];
  const erledigt = new Set();
  const tag = opts && opts.tag && opts.tag.alt && opts.tag.neu ? opts.tag : null;
  for (const { tab, paneIdx, aktiv } of offeneReiter()) {
    const ziel = ziele.find((z) => gleicherPfad(z.pfad, tab.path));
    if (!ziel) continue;
    // 4T-002003 (Epic 3E-000307): Ein Ziel kann je Fundstelle einen eigenen
    // Ersetzungs-Text tragen (`ersetzungen`, gleiche Länge wie `offsets`) — der
    // Kalender-Schutz schreibt jeden Wert anders um. Ohne sie gilt die eine
    // Ersetzung des Laufs wie bisher.
    const optionen = { ...opts, ...kommentarSchutz(tab.content, ziel, tag) };
    const gewirkt = Array.isArray(ziel.ersetzungen)
      ? wendeErsetzungenAn(tab.content, ziel.offsets, optionen, ziel.ersetzungen)
      : wendeErsetzungenAn(tab.content, ziel.offsets, optionen);
    if (!gewirkt.ok) {
      if (!erledigt.has(ziel.pfad)) veraendert.push(ziel.pfad);
      erledigt.add(ziel.pfad);
      continue;
    }
    // 4T-001531 (Epic 3E-000175): Der Frontmatter-Anteil einer Tag-Umbenennung,
    // auf demselben Weg wie im Hauptprozess und in derselben Reihenfolge —
    // erst die Offsets, dann das Feld. Ein offener Reiter soll dasselbe
    // Ergebnis tragen wie die Datei daneben, die gerade nicht offen war.
    let text = gewirkt.text;
    let anzahl = gewirkt.anzahl;
    if (tag && ziel.frontmatter && ziel.frontmatter.length > 0) {
      const imFeld = benenneTagImFrontmatterUm(text, {
        alt: tag.alt,
        neu: tag.neu,
        indizes: ziel.frontmatter,
        schreibe: api.writeFrontmatter,
      });
      if (!imFeld.ok) {
        if (!erledigt.has(ziel.pfad)) veraendert.push(ziel.pfad);
        erledigt.add(ziel.pfad);
        continue;
      }
      text = imFeld.text;
      anzahl += imFeld.anzahl;
    }
    if (text === tab.content) continue;
    const view = paneEditors[paneIdx];
    if (aktiv && view) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        annotations: isolateHistory.of('full'),
      });
    } else {
      // Nicht sichtbarer Reiter: nur den Puffer setzen; der Doc-Aufbau beim
      // Aktivieren (syncEditorForPane) nutzt tab.content.
      tab.content = text;
    }
    if (!erledigt.has(ziel.pfad)) {
      geaendert.push({ pfad: ziel.pfad, anzahl, imPuffer: true });
      erledigt.add(ziel.pfad);
    }
    renderTabbar(paneIdx);
  }
  return { geaendert, veraendert };
}

// Offene, NICHT geänderte Reiter auf geschriebene Dateien laden den neuen
// Platten-Stand nach (AK4). Ohne diesen Schritt zeigte ein offener Reiter den
// Stand von vorher, während die Datei daneben längst anders aussieht.
async function ladeGeschriebeneNach(geschrieben) {
  const pfade = geschrieben.map((g) => g.pfad);
  for (const { tab, paneIdx, aktiv } of offeneReiter()) {
    if (tab.dirty) continue;
    if (!pfade.some((p) => gleicherPfad(p, tab.path))) continue;
    try {
      const daten = await api.readFile(tab.path);
      if (!daten || !daten.ok) continue;
      tab.content = daten.content;
      tab.originalContent = daten.content;
      tab.dirty = false;
      uebernimmLeseZustand(tab, daten); // 4T-003450
      if (aktiv) {
        zeichneNachgeladenenReiter(paneIdx);
      }
      renderTabbar(paneIdx);
    } catch {
      /* Lesefehler: Reiter unveraendert lassen, der Bericht nennt die Datei */
    }
  }
}

// Der Grund eines Fehlschlags als Satz. Die Kennungen kommen aus dem
// Hauptprozess (4T-001524) und aus dem Puffer-Weg; ein unbekannter Grund wird
// wörtlich gezeigt, statt still zu verschwinden.
// 4T-002003: exportiert für den Bericht des Kalender-Schutzes, der dieselben
// Gründe nennt und sie nicht ein zweites Mal übersetzen soll.
// 4T-002113: `eigene` ist der Schlüssel-Vorsatz eines Aufrufers mit eigenem
// Wortlaut für einzelne Gründe (Tag-Umbenennung); was er nicht kennt, kommt
// wie bisher aus den Gründen des Ersetzens.
// 4T-002878: «belegt» aus der kurzen Schreib-Sperre trägt den gemeinsamen Satz
// des Schreib-Bausteins (4T-002871) und keinen eigenen der Strecke.
export function grundText(grund, eigene = null) {
  if (grund === 'belegt') return t('save.writeBusy');
  if (grund === 'keinUtf8') return t('save.notUtf8'); // 4T-003456: ebenso
  if (eigene) {
    const eigenerSchluessel = `${eigene}${grund}`;
    const eigenerText = t(eigenerSchluessel);
    if (eigenerText !== eigenerSchluessel) return eigenerText;
  }
  const schluessel = `areaReplace.reason.${grund}`;
  const text = t(schluessel);
  return text === schluessel ? grund : text;
}

// 4T-002113: Die Schlüssel des Berichts je Aufrufer. Die Tag-Umbenennung geht
// durch dieselbe Tür wie das Ersetzen im Bereich und bekam bis hierher auch
// dessen Bericht: Überschrift «Ersetzen im Bereich», Abschnitt «Nicht ersetzt»,
// Grund «hier wird nicht ersetzt». Erkannt wird sie an `opts.tag`, das nur sie
// setzt (tag-umbenennen.js). Die übrigen Texte des Berichts sprechen nicht vom
// Ersetzen und bleiben gemeinsam.
export function berichtSchluessel(opts) {
  const umbenennung = !!(opts && opts.tag && opts.tag.alt && opts.tag.neu);
  return umbenennung
    ? {
        titel: 'tagRename.report.title',
        nichtGeaendert: 'tagRename.report.failed',
        gruende: 'tagRename.reason.',
      }
    : {
        titel: 'areaReplace.report.title',
        nichtGeaendert: 'areaReplace.report.failed',
        gruende: null,
      };
}

// 4T-002107: Die Zahl der Fundstellen einer Datei im Bericht, mit Einzahl bei
// einer; der Bestands-Schlüssel bleibt die Mehrzahl («1 Fundstellen» vorher).
export function fundstellenText(anzahl) {
  const schluessel = anzahl === 1 ? 'areaReplace.hitsOne' : 'areaReplace.hits';
  return t(schluessel).replace('{n}', String(anzahl));
}

// 4T-002107: Der Hinweis nach «Alle ersetzen» im Bereich. Er steht hier und
// nicht in search.js, weil er zum Lauf gehört und search.js ihn mit dem Lauf
// zusammen zur Laufzeit holt (Form-Wahl: zaehlForm in search-panel.js).
export function ersetztHinweis(stellen, dateien) {
  const schluessel = zaehlForm(stellen, dateien, {
    eins: 'areaReplace.countOne',
    vieleInEiner: 'areaReplace.countManyInOne',
    viele: 'areaReplace.count',
  });
  return t(schluessel).replace('{n}', String(stellen)).replace('{d}', String(dateien));
}

function zeigeBericht({ geaendert, fehlgeschlagen, veraendert }, opts) {
  const schluessel = berichtSchluessel(opts);
  const geaendertZeilen = geaendert.map((g) => ({
    text: anzeigeName(g.pfad),
    detail:
      fundstellenText(g.anzahl) +
      (g.imPuffer ? ` · ${t('areaReplace.inBuffer')}` : '') +
      (g.ohneSchritt ? ` · ${t('areaReplace.noSchemaStep')}` : ''),
  }));
  const fehlerZeilen = fehlgeschlagen.map((f) => ({
    text: anzeigeName(f.pfad),
    detail: grundText(f.grund, schluessel.gruende),
  }));
  const veraendertZeilen = veraendert.map((p) => ({ text: anzeigeName(p) }));
  return showLinkReportDialog({
    title: t(schluessel.titel),
    sections: [
      {
        title: t('areaReplace.report.changed'),
        rows: geaendertZeilen,
        emptyText: t('areaReplace.report.empty'),
      },
      {
        title: t(schluessel.nichtGeaendert),
        rows: fehlerZeilen,
        emptyText: t('areaReplace.report.empty'),
      },
      {
        title: t('areaReplace.report.stale'),
        rows: veraendertZeilen,
        emptyText: t('areaReplace.report.empty'),
      },
    ],
    okLabel: t('dialog.ok'),
  });
}

/**
 * Führt das bereichsweite Ersetzen an vorgegebenen Zielen aus.
 *
 * 4T-002003 (Epic 3E-000307): Herausgelöst aus `ersetzeAuswahlImBereich`, weil
 * ein zweiter Aufrufer seine Ziele nicht aus der Trefferliste bezieht: Der
 * Schutz gespeicherter Kalender-Werte ermittelt sie selbst und schreibt über
 * dieselbe Tür, samt Puffer-Schnitt, Nachladen offener Reiter und
 * Historien-Sicherung im Hauptprozess. Er führt mehrere Läufe nacheinander
 * und zeigt am Ende EINEN eigenen Bericht; deshalb lässt sich der Bericht hier
 * abschalten, und das Ergebnis kommt in jedem Fall zurück.
 *
 * @param {Array<{pfad: string, offsets: number[], ersetzungen?: string[]}>} ziele
 *   Datei-Pfade mit den Datei-Offsets der Fundstellen; optional je Fundstelle
 *   der eigene Ersetzungs-Text. Die Ziele reisen unverändert zum Hauptprozess
 *   bzw. auf den Puffer.
 * @param {object} opts muster, flags, ersetzung, regexModus. Bei einer
 *   Tag-Umbenennung (4T-001531) zusätzlich `tag` mit altem und neuem Namen;
 *   `opts` reist als Ganzes zum Hauptprozess, ein weiterer Schnitt entstünde
 *   sonst allein aus dieser Ergänzung.
 * @param {{zeigen?: boolean}} [bericht] `zeigen: false` unterdrückt den
 *   Bericht dieses Laufs; ohne Angabe wird er gezeigt.
 * @returns {Promise<{geaendert: Array, fehlgeschlagen: Array, veraendert: string[]}>}
 */
export async function ersetzeZieleImBereich(ziele, opts, bericht = {}) {
  const liste = Array.isArray(ziele) ? ziele : [];

  // Der Schnitt zwischen Puffer und Platte. Er läuft VOR dem Auftrag, damit
  // der Hauptprozess die Puffer-Dateien gar nicht erst als «offen» abweisen
  // muss — die Abweisung bleibt das Netz für alles, was hier durchrutscht.
  const imPuffer = liste.filter((z) => istImPuffer(z.pfad));
  const anPlatte = liste.filter((z) => !istImPuffer(z.pfad));

  let antwort = { geaendert: [], fehlgeschlagen: [], veraendert: [] };
  if (anPlatte.length > 0) {
    try {
      const roh = await api.replaceInArea({ ...opts, dateien: anPlatte });
      if (roh) {
        antwort = {
          geaendert: Array.isArray(roh.geaendert) ? roh.geaendert : [],
          fehlgeschlagen: Array.isArray(roh.fehlgeschlagen) ? roh.fehlgeschlagen : [],
          veraendert: Array.isArray(roh.veraendert) ? roh.veraendert : [],
        };
      }
    } catch (err) {
      // Ein Fehlschlag der Brücke betrifft den ganzen Platten-Anteil; er wird
      // benannt, statt als «nichts passiert» zu erscheinen.
      antwort.fehlgeschlagen = anPlatte.map((z) => ({
        pfad: z.pfad,
        grund: 'kanal',
        detail: err && err.message ? err.message : String(err),
      }));
    }
  }

  const puffer = ersetzeInPuffern(imPuffer, opts);
  await ladeGeschriebeneNach(antwort.geaendert);

  const ergebnis = {
    geaendert: [...antwort.geaendert, ...puffer.geaendert],
    fehlgeschlagen: antwort.fehlgeschlagen,
    veraendert: [...antwort.veraendert, ...puffer.veraendert],
  };
  if (!bericht || bericht.zeigen !== false) await zeigeBericht(ergebnis, opts);
  return ergebnis;
}

/**
 * Führt das bereichsweite Ersetzen über die Auswahl der Trefferliste aus.
 *
 * @param {object} opts Wie bei `ersetzeZieleImBereich`.
 * @returns {Promise<object|null>} Das zusammengeführte Ergebnis, oder null,
 *   wenn nichts ausgewählt war.
 */
export async function ersetzeAuswahlImBereich(opts) {
  const auswahl = ausgewaehlteFundstellen();
  if (auswahl.length === 0) return null;
  return ersetzeZieleImBereich(auswahl, opts);
}
