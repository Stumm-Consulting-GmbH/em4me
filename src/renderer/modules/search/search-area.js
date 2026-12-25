// 4T-000616 (Epic 3E-000116): Der Bereich als dritter Lieferant der Raum-Suche.
//
// Anders als Handbuch und Einstellungen liefert dieser Lieferant keine Texte,
// sondern fertige Treffer: Die Dateien eines Bereichs liegen auf Platte, ihre
// Zahl ist unbegrenzt, und Dateizugriff gehört in den Hauptprozess. Gesucht
// wird deshalb dort (src/main/area/area-search.js), dieses Modul reicht den
// Suchauftrag hinüber und den Sprung zurück.
//
// Die offene Datei bekommt eine Sonderbehandlung: Ihr Editor-Stand wandert
// mit dem Auftrag hinüber, damit ungespeicherte Änderungen gefunden werden
// und der Sprung nicht an veralteten Stellen landet. Der Hauptprozess setzt
// sie als erste Gruppe und spart ihren Platten-Stand aus.
'use strict';

import { activeTab, getPaneEls, state } from '../app/app-state.js';
import { api } from '../app/api.js';
import { normalizeForCompare } from '../area.js';
import { openInPane } from '../tabs/tabs.js';
import {
  buildRegex,
  clearSearchHighlights,
  highlightInContainer,
  search,
  setCurrentMatch,
  performSourceSearch,
} from './search.js';
import {
  aktuellerRaumTreffer,
  indexInGruppe,
  raumIndex,
  registriereLieferant,
} from './search-run.js';
import {
  hebeFundstelleHervor,
  registriereMarkierWeg,
  registriereSprungWeg,
  rolleZumOrtInDerLeseAnsicht,
} from './search-jump.js';
import { stelleVon } from './search-fundstelle.js';

// Lauf-Kennung für den Hauptprozess. Sie erlaubt ihm, einen laufenden
// Vorrat-Aufbau abzubrechen, sobald eine jüngere Anfrage eintrifft; die
// Anzeige-Entscheidung trifft weiterhin search-run.js über seine eigene
// Generation.
let generation = 0;

// Die Datei, die die Trefferliste anführt: die, in der die Suche geöffnet
// wurde. Sie steht für die Dauer einer Such-Sitzung fest.
//
// Der naheliegende Weg wäre, immer die gerade offene Datei voranzustellen.
// Genau das war der Fehler des ersten Entwurfs: Nach einem Sprung wurde die
// Zieldatei zur offenen, wanderte an die Spitze, und ihr erster Treffer stand
// damit wieder auf Position 1. Der Zähler lief deshalb nie über die Datei
// hinaus — er zeigte „1 von 4" in drei verschiedenen Dateien —, und die Liste
// sortierte sich bei jedem Sprung neu.
let ankerPfad = null;

// Beim Schließen der Suchleiste endet die Such-Sitzung; die nächste bestimmt
// ihren Anker neu. Über ein Dokument-Ereignis statt eines Imports, weil
// search.js aus diesem Modul nicht importieren kann (Modul-Zyklus).
export function verwirfBereichsAnker() {
  ankerPfad = null;
}

document.addEventListener('scg:search-closed', verwirfBereichsAnker);

// Der aktive Reiter, sofern er ein Dokument mit Datei-Pfad ist. Handbuch-
// und System-Seiten haben keinen Pfad im Bereich und liefern nichts.
function aktivesDokument() {
  const tab = activeTab();
  if (!tab || !tab.path || tab.manualPage || tab.systemPage) return null;
  return tab;
}

// Lieferant: gibt ein fertiges Ergebnis zurück (die zweite zulässige Form,
// siehe search-run.js).
export async function bereichsTreffer(regex) {
  const leer = { treffer: [], gruppen: [], abgeschnitten: false };
  if (!state.areaPath || !regex) return leer;

  const tab = aktivesDokument();
  const aktiv =
    tab && typeof tab.content === 'string' ? { pfad: tab.path, text: tab.content } : null;
  // Erster Lauf der Such-Sitzung: Die offene Datei wird zum Anker und bleibt
  // es, auch wenn der Anwender danach in eine andere Datei springt.
  if (!ankerPfad && tab) ankerPfad = tab.path;

  try {
    const antwort = await api.searchArea({
      muster: regex.source,
      flags: regex.flags,
      aktiv,
      anker: ankerPfad,
      generation: ++generation,
    });
    if (!antwort) return leer;
    return {
      treffer: Array.isArray(antwort.treffer) ? antwort.treffer : [],
      gruppen: Array.isArray(antwort.gruppen) ? antwort.gruppen : [],
      abgeschnitten: !!antwort.abgeschnitten,
      vorratModus: antwort.vorratModus || null,
    };
  } catch {
    return leer;
  }
}

// --- Markierung und Sprung --------------------------------------------------

// Zeigt der Reiter den Editor? Dieselbe Unterscheidung wie in
// determineSearchScope; im Bearbeiten-Modus markiert der Decorations-Weg, in
// der Lese-Ansicht der DOM-Weg.
function zeigtEditor(tab) {
  return (
    !!tab && (tab.viewMode === 'source' || tab.viewMode === 'split' || tab.viewMode === 'live')
  );
}

// Markiert die Treffer der offenen Datei und hebt den gesuchten hervor.
//
// Der Kern der Entscheidung des Product Owners vom 2026-07-29: Der
// Bereichs-Raum ERSETZT die gewohnte Markierung im Dokument nicht, er ergänzt
// sie um die Liste. Ohne diesen Schritt verschwänden beim Tippen die Treffer
// aus dem Text, und die Suche fühlte sich im Editor grundlegend anders an als
// bisher.
//
// 4T-002107: `bewegen` trennt den Sprung von der bloßen Markierung, wie es B-10
// (4T-000904) für die Dokument-Suche festgelegt hat: Eine Neu-Ermittlung
// bewegt weder Schreibmarke noch Bildlauf. Als registrierter Markier-Weg läuft
// diese Funktion nach JEDEM Bereichs-Suchlauf — nach dem Tippen in der
// Suchleiste und nach jedem Nachziehen, auch dem der Vorschau-Pipeline im
// geteilten Modus. Bis hierher setzte sie im Editor dabei die Schreibmarke auf
// den aktuellen Treffer: gemessen am 2026-10-03, bei offener Bereichs-Suche
// landete getippter Text mitten im Treffer («Erster erminQuittentreffer»), in
// Quellcode und Geteilt. Nur der Sprung (springeZuBereichsDatei) bewegt.
//
// 4T-003193: Der Sprung übergibt seinen Treffer (`ziel`), statt ihn aus dem
// gemeinsamen Zeiger zu lesen; ein Ergebnis, das während des Öffnens eintrifft,
// kann den Zeiger inzwischen bewegt haben. Zurück kommt in der Lese-Ansicht der
// Ort der Fundstelle (Marke oder nächstliegende sichtbare Stelle), sonst null.
function markiereOffeneDatei({ bewegen = false, ziel = null } = {}) {
  const tab = aktivesDokument();
  if (!tab) return null;
  let regex;
  try {
    regex = buildRegex(search.query, search.useRegex, search.caseSensitive);
  } catch {
    return null;
  }

  // Gehört der aktive Treffer zu DIESER Datei, wird er hervorgehoben; sonst
  // werden nur die Fundstellen markiert.
  const treffer = trefferDerDatei(tab, ziel || aktuellerRaumTreffer());
  const nummer = treffer && treffer === aktuellerRaumTreffer() ? indexInGruppe(raumIndex()) : -1;

  if (zeigtEditor(tab)) {
    // performSourceSearch füllt search.matches aus dem Editor-Dokument und
    // setzt die Decorations; danach genügt das Umsetzen des aktiven Treffers.
    performSourceSearch(regex, -1);
    // 4T-001609: Die STELLE bestimmt den Treffer, nicht mehr seine
    // Ordnungszahl. Beide Wege stimmten überein, solange die Trefferliste des
    // Bereichs dieselbe Menge zählte wie das geöffnete Dokument. Seit der
    // Datensatz-Block aus dem Suchraum genommen ist, tut sie das nicht mehr:
    // In einem Tabellen-Dokument mit Prosa hinter dem Datenblock zählt die
    // Liste weniger Fundstellen, und das Abzählen landete auf der falschen.
    const idx = trefferIndexNachStelle(tab, treffer);
    if (idx >= 0) setCurrentMatch(idx, bewegen);
    else if (nummer >= 0 && nummer < search.matches.length) setCurrentMatch(nummer, bewegen);
    return null;
  }

  const els = getPaneEls(state.activePaneIndex);
  if (!els || !els.renderedHtml) return null;
  const marks = highlightInContainer(els.renderedHtml, regex);
  // 4T-001609: In der Lese-Ansicht gibt es keine Offsets, sondern DOM-Marken.
  // Gezählt werden deshalb nur die Marken AUSSERHALB des gerenderten
  // Datensatz-Blocks; damit misst die Anzeige wieder dieselbe Menge wie die
  // Trefferliste. Markiert bleiben alle, denn die Dokument-Suche selbst ist von
  // der Grenze des Bereichs-Suchraums nicht betroffen.
  // 4T-003193: Auch hier bestimmt die STELLE die Marke. Abgezählt wird nur noch
  // innerhalb des Blocks der Quellzeile (search-fundstelle.js); über die ganze Seite
  // zählte der Quelltext mehr als die Seite zeigt (Verweis-Ziel, Bildpfad,
  // ausgeblendeter Dateikopf) oder in anderer Reihenfolge (Fußnote), und der
  // Klick hob den Nachbarn hervor.
  const kennung = treffer ? treffer.sprung.kennung : null;
  return hebeFundstelleHervor(
    els.renderedHtml,
    marks,
    treffer,
    (t) => t.sprung && t.sprung.kennung === kennung,
    tab.content,
    zaehlbareMarken(marks),
  );
}

// 4T-001609: Die Marken, die die Trefferliste des Bereichs mitzählt.
//
// Der gerenderte Datensatz-Block trägt den Container `div.perspective-records`.
// Seine Fundstellen stehen nicht in der Bereichs-Trefferliste, dürfen die
// Zählung also nicht verschieben. Ein Dokument ohne solchen Block kostet nichts:
// Dann trifft das `closest` nie, und die Liste ist dieselbe.
const RECORDS_SEL = '.perspective-records';

export function zaehlbareMarken(marks) {
  const liste = Array.isArray(marks) ? marks : [];
  return liste.filter((m) => !(m && typeof m.closest === 'function' && m.closest(RECORDS_SEL)));
}

// 4T-001609: Der Index der Fundstelle im Editor-Dokument, die zum Bereichs-Treffer
// gehört — bestimmt über Zeile und Spalte statt über die Ordnungszahl.
//
// Zeile und Spalte überstehen den Suchraum-Schnitt unverändert, weil er Zeilen
// nur leert und keine entfernt; der Zeichen-Offset tut es nicht und steht bei
// einer bereinigten Datei deshalb auf `null` (siehe area-search.js). Gerechnet
// wird gegen den Inhalt des Reiters, also gegen dasselbe Dokument, das der
// Editor zeigt.
//
// Liefert -1, wenn keine Fundstelle an der Stelle liegt; der Aufrufer fällt dann
// auf das bisherige Abzählen zurück, statt gar nicht zu markieren.
export function trefferIndexNachStelle(tab, treffer) {
  const sprung = treffer && treffer.sprung;
  if (!sprung || typeof sprung.zeile !== 'number' || typeof sprung.spalte !== 'number') return -1;
  const text = tab && typeof tab.content === 'string' ? tab.content : null;
  if (text === null) return -1;
  let off = 0;
  for (let i = 0; i < sprung.zeile; i++) {
    const nl = text.indexOf('\n', off);
    if (nl < 0) return -1;
    off = nl + 1;
  }
  const stelle = off + sprung.spalte;
  const genau = search.matches.findIndex((m) => m && m.from === stelle);
  if (genau >= 0) return genau;
  // 4T-003193: Ein neuer Begriff trifft dieselbe Stelle an anderer Spalte
  // («probe» in «Suchprobe»); sie bleibt die angesprungene.
  const ende = off + stelleVon(treffer).ende;
  return search.matches.findIndex((m) => m && m.from < ende && m.to > stelle);
}

// Der Treffer, sofern er in der offenen Datei liegt. Die
// Gruppen-Kennung ist wurzel-relativ, die Sprung-Kennung absolut; verglichen
// wird über die absolute, weil sie im Reiter unmittelbar vorliegt.
//
// Normalisiert verglichen: Der eine Pfad kommt über die Prozess-Grenze aus
// dem Verzeichnis-Scan, der andere aus dem geöffneten Reiter. Trenner und
// Schreibweise können sich unterscheiden, und ein Zeichen-genauer Vergleich
// scheiterte dann still — die Fundstelle bliebe unmarkiert, ohne Fehler.
function trefferDerDatei(tab, aktuell) {
  if (!aktuell || !aktuell.sprung || !aktuell.sprung.kennung) return null;
  return normalizeForCompare(aktuell.sprung.kennung) === normalizeForCompare(tab.path)
    ? aktuell
    : null;
}

// Sprung zu einem Treffer: Zieldatei öffnen (ein bereits offener Reiter wird
// aktiviert), auf ihren Inhalt warten, dann markieren.
async function springeZuBereichsDatei(treffer) {
  const pfad = treffer && treffer.sprung ? treffer.sprung.kennung : null;
  if (!pfad) return;

  // Alte Markierungen der zuvor gezeigten Datei entfernen, sonst stehen zwei
  // Sätze im DOM und der Zähler der Pane wäre zu hoch (Muster Handbuch-Sprung).
  clearSearchHighlights();
  // 4T-002641: Der Treffer ist das Ziel; die Lese-Stelle wird nicht gelesen.
  await openInPane(state.activePaneIndex, [pfad], { zielFolgt: true });
  await warteAufInhalt(pfad);
  scrolleZumOrt(markiereOffeneDatei({ bewegen: true, ziel: treffer }));
  await halteSprungImEditor();
}

// 4T-002107: Das Aktivieren des Ziel-Reiters stellt die gemerkte Roll-Lage des
// Editors im nächsten Bild-Takt wieder her (renderPaneContent in
// views/pane-render.js) und setzt den eben gerollten Sprung damit zurück —
// gemessen am 2026-10-03: Schreibmarke auf dem Treffer, Ansicht oben. Bis
// hierher glich das der Markier-Weg nach dem Nachziehen aus, weil er bei jedem
// Lauf rollte; seit er es nicht mehr tut (B-10), rollt der Sprung nach diesem
// Bild-Takt selbst noch einmal. Hat das Nachziehen die Treffer inzwischen neu
// aufgebaut, lag die Wiederherstellung schon vor dem Sprung, und es bleibt
// nichts zu tun. Die Lese-Ansicht hat ihren eigenen Weg (4T-002099).
async function halteSprungImEditor() {
  if (!zeigtEditor(aktivesDokument())) return;
  const idx = search.currentIndex;
  const ziel = search.matches[idx];
  if (!ziel || typeof ziel.from !== 'number') return;
  await new Promise((r) => requestAnimationFrame(() => r()));
  if (search.matches[idx] === ziel) setCurrentMatch(idx, true);
}

// Wartet, bis der Reiter der Zieldatei aktiv ist und Inhalt trägt. Das Öffnen
// stößt das Rendern an, ohne es abzuwarten.
async function warteAufInhalt(pfad, versuche = 60) {
  for (let i = 0; i < versuche; i++) {
    const tab = activeTab();
    if (tab && tab.path === pfad && typeof tab.content === 'string' && tab.content !== '') return;
    await new Promise((r) => requestAnimationFrame(() => r()));
  }
}

// 4T-002099: Über den gemeinsamen Weg des Raum-Sprungs, der die erreichte
// Lage zugleich als gemerkte Lese-Lage einträgt; sonst setzte die
// Wiederherstellung beim Aktivieren des Ziel-Reiters sie wieder zurück
// (Begründung am Helfer in search-jump.js).
//
// 4T-003193: Ohne Marke geht es an die nächstliegende sichtbare Stelle, und
// nichts ist hervorgehoben (Entscheidung der Steuerung vom 2026-12-16).
function scrolleZumOrt(ort) {
  const tab = aktivesDokument();
  if (!ort || !tab || zeigtEditor(tab)) return; // Editor scrollt über setCurrentMatch
  rolleZumOrtInDerLeseAnsicht(ort);
}

registriereLieferant('area', bereichsTreffer);
registriereSprungWeg('area', springeZuBereichsDatei);
registriereMarkierWeg('area', markiereOffeneDatei);
