// --- Link-Aktivierung und Render-Klick --------------------------------------
// 4T-000989 (Epic 3E-000196): aus views.js in den Ordner views/ ausgezogen.
// Gemeinsame Klick-Strecke von Render-Pane und Live-Modus: href aufloesen und
// oeffnen (Datei, Anlage, Bild, Handbuch-Seite, Tag) und Task-Status im
// Quelltext toggeln. Welche Datei ein Verweis meint, sagt seit 4T-002935 die
// gemeinsame Ziel-Suche des Hauptprozesses (`folgeVerweis`).
'use strict';

import { api } from '../app/api.js';
import { state } from '../app/app-state.js';
// 4T-001452 (Epic 3E-000190): Kuerzel eines Verknuepfungs-Links abtrennen —
// dieselbe Regel wie im Render-Pfad und in den drei uebrigen Parse-Stellen.
import { splitAreaLink } from '../../../shared/area-link-syntax.js';
// 4T-000365 (Epic 3E-000067): Klick-Pfad des Block-Metadaten-Indikators (oeffnet
// das Block-Eigenschaften-Panel mit dem Anker als Kontext).
import { openBlockPropsForAnchor } from '../properties/block-props-panel.js';
import { paneEditors } from '../editor/editor.js';
// 4T-000204: Toggle-Pfad der Status-Zeichen; seit 4T-000497 folgt der Klick
// der konfigurierten Toggling-Kette (gemeinsame Funktion beider Ansichten).
import { performStatusToggle, isBasicTaskChar } from '../task-states.js';
// 4T-000504 (Epic 3E-000096): Rueckschreib-Aktionen der Task-Abfrage-Treffer
// (Status-Toggle, Verschieben, Bearbeiten) — zentraler Klick-Dispatch.
import { handleTaskQueryAction } from '../task-query-actions.js';
// 4T-002040 (Epic 3E-000258): Datensatz-Treffer und -Verweise öffnen die Maske.
import { openRecordHit, recordHitOf } from '../query/record-hit-click.js';
import { activatePane, openInPane, weiseTextLueckeAb } from '../tabs/tabs.js';
// 4T-000213 (Epic 3E-000042): Handbuch-Link-Resolver — Links in Handbuch-Tabs
// loesen gegen die Seiten-Registry auf statt gegen das Dateisystem.
import { findManualTabAcrossPanes, openManualPage, resolveManualHref } from '../manual.js';
import { showAliasDialog } from '../dialogs/dialogs.js';
// 4T-001641 (Epic 3E-000297): der eine Weg ins Panel.
import { oeffnePanel } from '../sidebar-layout.js';
import { renderTags } from '../editor/autocomplete-help.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';

import {
  navigateToAnchorInPane,
  scrollToAnchorAfterOpen,
  scrollToLineAfterOpen,
  normalizedAnchorId,
  ankerAusMarkdownVerweis,
  sprungZielAusMarkdownVerweis,
  ueberschriftenZiel,
} from './anchor-navigation.js';
// 4T-003267: Reihenfolge der Anker-Kandidaten aus ihrer einen Quelle.
import { ankerKandidaten } from '../../../shared/markdown/slug.js';
import { invalidatePaneRenderCache, renderPaneContent } from './pane-render.js';
import { FREMDE_ZEILEN } from './scroll-sync.js';
import { showStatusbarHint } from './views.js';
// 4T-001870 (Epic 3E-000322): vergrößerte Darstellung eines Bildes.
import {
  imageFileSource,
  imageSourceBase,
  isImageDisplayed,
  openImageLightbox,
} from './image-lightbox.js';

// --- Link-Aktivierung (gemeinsam fuer Render-Pane und Live-Modus) ----------
// 4T-000082 (Epic 3E-000014): Aus handleRenderedClick extrahierte Klick-Logik.
// Verarbeitet einen href ohne DOM-Bezug; isWikilink steuert den Alias-Fallback
// (relevant nur bei Wiki-Links, deren direkter Datei-Pfad nicht aufloesbar
// ist). Wird sowohl vom Render-Pane-Klick auf <a>-Elementen als auch vom
// Live-Modus-Klick auf cm-live-link/cm-live-wikilink-Decorations aufgerufen.
//
// 4T-002185 (Epic 3E-000261, F4 A): Seit der Navigation zwischen Masken ruft
// auch der Körper der Einzel-Maske hierher, mit `optionen.abfangen`. Das ist
// eine Funktion (Pfad) => Promise<boolean>, die jedes aufgelöste
// Markdown-Ziel unmittelbar vor dem Öffnen sieht; gibt sie true zurück, hat sie
// den Klick übernommen und es wird nichts geöffnet. Die Auflösung selbst
// (dokument-relativ, Unterseite, Index, Alias) bleibt damit die eine, die jeder
// Link der Anwendung nimmt, und wird für die Maske nicht nachgebaut.
// Seit 4T-002335 (Epic 3E-000264) reist als zweites Argument eine Hilfe
// `{ anker, datensatz }` mit, damit der Masken-Körper einen Datensatz-Verweis
// selbst in den Verlauf einreihen kann; `datensatz` fragt den Kanal erst beim
// Aufruf, und das Tor des Aus-Zustands bleibt in `datensatzZiel`.
//
// 4T-002333 (Epic 3E-000264, F2 A, T3): Ein Wiki-Verweis mit Anker auf einen
// Datensatz öffnet die Maske des Datensatzes statt der Tabellen-Datei; die
// Zeile erreicht der Handgriff der Maske (`database/masken-fehlt.js`).
// 4T-002406 (Epic 3E-000266, F7 A): Bei einer Karteikarte öffnet er über die
// Weiche hinter `openRecordHit` ihr Dokument (`database/karteikarte-ansichten.js`).
export async function activateLink(paneIdx, href, isWikilink, baseOverride, optionen = {}) {
  if (!href) return;
  const abfangen = optionen && typeof optionen.abfangen === 'function' ? optionen.abfangen : null;
  // Öffnet ein aufgelöstes Markdown-Ziel, sofern der Aufrufer es nicht übernimmt.
  const oeffneZiel = async (ziel, anker, sprung) => {
    // Die Hilfe trägt die Datensatz-Auflösung nur für Wiki-Verweise, wie der
    // Weg darunter: Ein Markdown-Link mit Anker bleibt überall ein Dokument.
    const hilfe = { anker, datensatz: isWikilink ? () => datensatzZiel(ziel, anker) : null };
    if (abfangen && (await abfangen(ziel, hilfe))) return;
    if (isWikilink && anker && openRecordHit(await datensatzZiel(ziel, anker))) return;
    // 4T-002641: Mit Anker geht das Ziel der gemerkten Lese-Stelle vor.
    const realPane = await openInPane(paneIdx, [ziel], { inheritGroup: true, zielFolgt: !!anker });
    if (anker) scrollToAnchorAfterOpen(realPane, sprung);
  };
  // 4T-002935 (Gruppe 8): Anker-Teil je Verweis-Art, siehe
  // `ankerAusMarkdownVerweis`.
  const ankerOf = (fragment) => (isWikilink ? fragment : ankerAusMarkdownVerweis(fragment));
  // 4T-003267: Wohin gesprungen wird. Ein Überschriften-Anker wird erst
  // wörtlich, dann als Slug gesucht (`ueberschriftenZiel`). Beim Wiki-Verweis kommt
  // die Roh-Kennung aus `data-anker` (`optionen.anker`); der Wert stammt aus dem
  // Dokument und zählt nur, wenn er zur Adresse gehört. Ein Anker hinter '^'
  // und ein Aufrufer ohne Roh-Kennung behalten den einen Wert der Adresse.
  const rohAnker = optionen && typeof optionen.anker === 'string' ? optionen.anker : '';
  const sprungOf = (fragment) => {
    if (!isWikilink) return sprungZielAusMarkdownVerweis(fragment);
    return ankerKandidaten(rohAnker).includes(fragment) ? ueberschriftenZiel(rohAnker) : fragment;
  };
  activatePane(paneIdx);

  if (/^https?:\/\//i.test(href)) {
    api.openExternal(href);
    return;
  }
  // 4T-000056: Klick auf einen Tag-Link (#tag:<name>) aktiviert den Tag in
  // der Tag-Sidebar (Sektion zeigen, Filter setzen).
  //
  // 4T-001641 (Epic 3E-000297): «Zeigen» ueber `oeffnePanel`. Der frueher hier
  // stehende Zweig sprang nur an, wenn die Sektion ausgeschaltet war — lag sie
  // eingeschaltet hinter Eigenschaften oder Block-Eigenschaften derselben
  // Gruppe, war der Filter gesetzt und der Klick fuer den Anwender wirkungslos.
  if (href.startsWith('#tag:')) {
    const tagName = decodeURIComponent(href.slice(5));
    await oeffnePanel('tags', paneIdx);
    state.tags.filterByPane[paneIdx] = tagName;
    renderTags(paneIdx);
    return;
  }
  if (href.startsWith('#')) {
    // 4T-000054: Anker im selben Dokument. K-02 (4T-000186): modusbewusst —
    // im Live-/Source-Modus wird die Heading- bzw. Block-Anker-Zeile im
    // Editor angesprungen statt ins unsichtbare Render-DOM zu scrollen.
    // 4T-002935 (Gruppe 8): Der Markdown-Verweis trägt den Anker roh, der
    // Wiki-Verweis schon so, wie Lese-Fläche und Text ihn kennen.
    navigateToAnchorInPane(paneIdx, sprungOf(href.slice(1)));
    return;
  }
  // 4T-002935 (Review Runde 2, Zweitblick Nr. 1): Ein Laufwerks-Pfad wie
  // `D:/a.md` oder `D:\a.md` (in der Ansicht `D:%5Ca.md`) ist kein Schema,
  // sondern ein Datei-Pfad. Er geht an die gemeinsame Ziel-Suche, die ihn
  // gegen die Grenze prüft und außerhalb mit Grund und Ausweg meldet, statt
  // dass der Klick hier still endet. Dasselbe gilt ohne Trenner (`D:a.md`):
  // Ein einzelner Buchstabe ist nie ein Schema, wie in area.js.
  if (/^[a-z]{2,}:/i.test(href)) {
    if (href.startsWith('mailto:')) api.openExternal(href);
    return;
  }
  // 4T-000054: Pfad und Anker trennen. Nach dem Oeffnen der Ziel-Datei
  // scrollen wir zum Anker (Heading-Slug oder Block-ID).
  const hashIdx = href.indexOf('#');
  const pathPart = hashIdx >= 0 ? href.slice(0, hashIdx) : href;
  const anchorPart = hashIdx >= 0 ? ankerOf(href.slice(hashIdx + 1)) : '';
  const sprung = anchorPart ? sprungOf(href.slice(hashIdx + 1)) : '';
  const pane = state.panes[paneIdx];
  if (!pane || pane.activeIndex < 0) return;
  const baseTab = pane.tabs[pane.activeIndex];
  // 4T-001452 (Epic 3E-000190): Verknuepfungs-Link ueber die Bereichs-Grenze.
  // Er biegt VOR der dokument-relativen Aufloesung ab, weil deren Basis der
  // Ordner der aktiven Datei ist — fuer ein Ziel in einem fremden Bereich die
  // falsche Basis. Danach muendet er in dieselbe Oeffnen-Strecke wie jeder
  // andere Link, damit Anker-Sprung und Tab-Gruppe sich nicht unterscheiden.
  const { prefix: areaPrefix, target: areaTarget } = splitAreaLink(pathPart);
  if (areaPrefix) {
    const treffer = await api.resolveAreaLink(areaPrefix, areaTarget);
    // Kein Eintrag, Ziel nicht gefunden oder Ablage-Ort getrennt: Der Link
    // bleibt unaufgeloest und es passiert nichts. Gekennzeichnet wird er vom
    // Linter (4T-001454) — zwei Anzeigen fuer denselben Sachverhalt waeren
    // eine zu viel.
    if (!treffer || !treffer.ok || !treffer.path) return;
    const zielPane = await openInPane(paneIdx, [treffer.path], {
      inheritGroup: true,
      ausserhalbErlaubt: true,
      zielFolgt: !!anchorPart,
    });
    if (anchorPart) scrollToAnchorAfterOpen(zielPane, sprung);
    return;
  }
  // 4T-000213: Handbuch-Tabs sind pfadlos — relative Links werden gegen die
  // Seiten-Registry aufgeloest (Ziel-Seite oeffnen bzw. aktivieren,
  // optional zum Anker scrollen), nicht gegen das Dateisystem. Nicht
  // registrierte Ziele bleiben bewusst wirkungslos.
  if (baseTab.manualPage && !baseOverride) {
    const hashIdxManual = href.indexOf('#');
    const manualPathPart = hashIdxManual >= 0 ? href.slice(0, hashIdxManual) : href;
    const manualAnchorPart = hashIdxManual >= 0 ? href.slice(hashIdxManual + 1) : '';
    const pageId = resolveManualHref(manualPathPart);
    if (pageId) {
      await openManualPage(pageId);
      if (manualAnchorPart) {
        const target = findManualTabAcrossPanes(pageId);
        if (target) scrollToAnchorAfterOpen(target.paneIdx, manualAnchorPart);
      }
    }
    return;
  }
  // R2-02 (4T-000174): Links in Markdown-Embeds loesen gegen die Embed-Datei
  // auf (baseOverride aus data-embed-base), nicht gegen den Pane-Tab.
  const basePath = baseOverride || baseTab.path;
  if (!basePath) return;
  // 4T-002935 (Epic 3E-000454): Welche Datei der Verweis meint, sagt die
  // gemeinsame Ziel-Suche des Hauptprozesses, dieselbe wie für Einbettung,
  // Anstreichung und Panel. Bis dahin stand hier eine eigene Kette aus
  // dokument-relativem Pfad (4T-000336), Unterseite (4T-000337), Index (B-13)
  // und Zweitname (4T-000050), die an fünf Stellen anders entschied.
  await folgeVerweis(paneIdx, basePath, pathPart, isWikilink ? 'name' : 'pfad', (ziel) =>
    oeffneZiel(ziel, anchorPart, sprung),
  );
}

const MD_ENDUNG_RE = /\.(md|markdown|mdown|mkd)$/i;

/**
 * 4T-002935 (Epic 3E-000454): Ein Verweis-Ziel über die gemeinsame Ziel-Suche
 * finden und öffnen, für den Klick in Ansicht und Editor und für das Panel
 * «Ausgehende Verweise». Ein Markdown-Dokument öffnet `oeffne` (jeder Weg mit
 * seiner Behandlung des Ankers), jede andere Datei die Standardanwendung über
 * `oeffneAnlage`, mehrere Treffer legt der Auswahl-Dialog vor, und ein Ziel,
 * das es nicht gibt oder das außerhalb des Bereichs liegt, meldet die
 * Statusleiste, statt dass der Klick still verpufft.
 *
 * @param {number} paneIdx Spalte des Klicks.
 * @param {string} basePath Dokument, in dem der Verweis steht.
 * @param {string} ziel Geschriebenes Ziel ohne Anker.
 * @param {'name'|'pfad'} art Wiki-Verweis (`name`) oder Markdown-Verweis (`pfad`).
 * @param {(pfad: string) => Promise<unknown>} oeffne Öffnet ein Markdown-Dokument.
 */
export async function folgeVerweis(paneIdx, basePath, ziel, art, oeffne) {
  let antwort;
  try {
    antwort = await api.resolveEmbedTarget(basePath, ziel, `verweis-${art}`);
  } catch {
    antwort = null;
  }
  const weiter = (pfad) => (MD_ENDUNG_RE.test(pfad) ? oeffne(pfad) : oeffneAnlage(paneIdx, pfad));
  if (antwort && antwort.ok && antwort.path) {
    await weiter(antwort.path);
    return;
  }
  if (antwort && antwort.error === 'ambiguous' && Array.isArray(antwort.kandidaten)) {
    // 4T-003021: Der Satz des Fensters folgt dem, was die Treffer teilen.
    const wahl = await showAliasDialog(
      ziel.replace(MD_ENDUNG_RE, ''),
      antwort.kandidaten,
      antwort.viaAlias ? 'alias' : 'name',
    );
    if (wahl) await weiter(wahl);
    return;
  }
  // Antwort 5 der Steuerung vom 2026-11-27: Ohne Bereich endet die Grenze am
  // Ordner des Dokuments; die Meldung nennt den Grund und den Ausweg.
  if (antwort && antwort.error === 'outside document folder') {
    showStatusbarHint('outgoing.outsideDocumentFolder', { duration: 6000, error: true });
    return;
  }
  showStatusbarHint('outgoing.notOpenable', { duration: 2500, error: true });
}

// 4T-002333 (Epic 3E-000264, T3): Ob ein aufgelöstes Ziel mit Anker ein
// Datensatz ist, sagt der Haupt-Prozess (`database:verweisZiel`, dort auch das
// Tor des Aus-Zustands); die Anzeige fragt nur bei eingeschalteter Erweiterung.
// Fehlt die Brücke, wirft der Kanal oder antwortet er ohne Tabelle und
// Kennung, bleibt es beim Öffnen der Datei. Liefert die Angaben für
// `openRecordHit` oder null.
async function datensatzZiel(zielPfad, anker) {
  if (!isExtensionActive('database') || typeof api.databaseVerweisZiel !== 'function') return null;
  try {
    const antwort = await api.databaseVerweisZiel({ zielPfad, anker });
    if (!antwort || !antwort.tabelle || !antwort.kennung) return null;
    return { path: antwort.tabelle, id: antwort.kennung };
  } catch {
    return null;
  }
}

// 4T-000790 (Epic 3E-000125): Bild-Quelle aus dem Dokument (relativer Pfad) gegen
// die aktive Datei aufloesen und oeffnen. Gemeinsame Strecke der Schaltfläche
// «Im Standardprogramm öffnen» der Bild-Vergrößerung (bis 4T-001870 der
// Render-Klick) und des Editor-Doppelklicks.
//
// 4T-001925: `basisPfad` ist die Datei, in der das Bild geschrieben steht, wenn
// das nicht das offene Dokument ist — ein Bild in einer eingebetteten Notiz
// eines anderen Ordners wurde bis dahin gegen den falschen Ordner aufgelöst.
// Die Grenze des Öffnens bleibt die des offenen Dokuments (`oeffneAnlage`).
export async function oeffneBildAusQuelle(paneIdx, quelle, basisPfad) {
  const pane = state.panes[paneIdx];
  const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
  if (!tab || !tab.path) return false;
  let dekodiert = quelle;
  try {
    dekodiert = decodeURI(quelle);
  } catch {
    /* literales '%' im Namen: unkodiert weiterverwenden */
  }
  const absolut = await api.resolveLink(basisPfad || tab.path, dekodiert);
  if (!absolut) return false;
  return oeffneAnlage(paneIdx, absolut);
}

// 4T-001925: dasselbe für ein angezeigtes Bild-Element — Quelle und Bezugs-Datei
// kommen aus dem Element. Ein Bild ohne eigene Datei (Netz, Daten-Quelle)
// öffnet nichts und liefert false.
export function oeffneBildDesElements(paneIdx, img) {
  const quelle = imageFileSource(img);
  if (!quelle) return Promise.resolve(false);
  return oeffneBildAusQuelle(paneIdx, quelle, imageSourceBase(img));
}

// 4T-000790 (Epic 3E-000125): Anlage oeffnen und einen Misserfolg sichtbar machen.
// Gemeinsame Strecke von Link-Klick, Bild-Klick und Wiki-Embed, damit die
// Meldungen und die Grenzen nicht dreimal ausgelegt werden.
export async function oeffneAnlage(paneIdx, absolutePfad) {
  const pane = state.panes[paneIdx];
  const tab = pane && pane.activeIndex >= 0 ? pane.tabs[pane.activeIndex] : null;
  let ergebnis;
  try {
    ergebnis = await api.openAttachment({
      pfad: absolutePfad,
      dokumentPfad: (tab && tab.path) || '',
    });
  } catch (err) {
    ergebnis = { ok: false, error: (err && err.message) || String(err) };
  }
  if (ergebnis && ergebnis.ok) return true;
  // Ein vom Anwender abgebrochener Bestaetigungs-Dialog ist kein Fehler und
  // bekommt deshalb keine Meldung.
  const grund = ergebnis && ergebnis.error;
  if (grund === 'abgebrochen') return false;
  const key =
    grund === 'ausserhalb-der-wurzel'
      ? 'attachments.open.outsideRoot'
      : grund === 'nicht-gefunden' || grund === 'kein-file'
        ? 'attachments.open.notFound'
        : 'attachments.open.failed';
  showStatusbarHint(key, { error: true, duration: 4000 });
  return false;
}

// --- Render-Klick (Markdown-Links) ------------------------------------------
// Duenner Wrapper um activateLink: extrahiert href und Wikilink-Flag aus
// dem <a>-Element des Render-Panes.
export async function handleRenderedClick(e, paneIdx) {
  // K-11 (4T-000186): Task-Checkbox-Klick im Render-Pane — toggelt den
  // Marker im Quelltext (Paritaet zum Live-Modus-Task-Toggle).
  if (e.target instanceof HTMLInputElement && e.target.type === 'checkbox') {
    toggleTaskFromRendered(paneIdx, e.target);
    return;
  }
  // 4T-000204: Klick auf eine erweiterte Status-Box — gleiche Mechanik,
  // Semantik: erweiterter Status wird abgeschlossen (`[x]`).
  const stateBox = e.target instanceof Element ? e.target.closest('.task-state-box') : null;
  if (stateBox) {
    toggleTaskFromRendered(paneIdx, stateBox);
    return;
  }
  // 4T-000355 (Epic 3E-000065): Klick auf einen Frontmatter-Abfrage-Eintrag öffnet
  // die exakte Zieldatei über den absoluten Index-Pfad (data-fm-path), ohne
  // erneute Namensauflösung. Vor der generischen <a>-Behandlung, weil die
  // Einträge selbst <a href="#"> sind. 4T-000409 (Epic 3E-000077): Block-Treffer
  // tragen zusätzlich data-fm-anchor ('^id') — nach dem Öffnen springt die
  // bestehende Anker-Mechanik zum Block (modusbewusst, wie der Wiki-Link).
  // 4T-000504 (Epic 3E-000096): Rueckschreib-Aktionen der Task-Treffer (Status-
  // Toggle, Verschieben, Bearbeiten) — vor dem Treffer-Link, weil die
  // Aktions-Elemente innerhalb desselben Listen-Eintrags liegen.
  if (handleTaskQueryAction(e.target, paneIdx)) {
    e.preventDefault();
    return;
  }
  // 4T-002040 (Epic 3E-000258, F1 Option A): Ein Datensatz-Treffer und ein
  // Datensatz-Verweis in einer Spalte öffnen die Maske des Datensatzes. Sie
  // tragen kein data-fm-path und sind zugleich <a href="#">; der Zweig steht
  // deshalb vor der generischen <a>-Behandlung und verbraucht den Klick auch
  // dann, wenn die Maske nichts öffnet (Aus-Zustand, fehlende Angabe).
  const recordHit = recordHitOf(e.target);
  if (recordHit) {
    e.preventDefault();
    activatePane(paneIdx);
    openRecordHit(recordHit);
    return;
  }
  const fmItem = e.target instanceof Element ? e.target.closest('[data-fm-path]') : null;
  if (fmItem && fmItem.dataset.fmPath) {
    e.preventDefault();
    activatePane(paneIdx);
    const fmAnchor = fmItem.dataset.fmAnchor || '';
    // 4T-000502 (Epic 3E-000096): Task-Treffer tragen die Quell-Zeile — nach dem
    // Öffnen springt der modusbewusste Zeilen-Sprung dorthin.
    const fmLine = parseInt(fmItem.dataset.fmLine || '', 10);
    // 4T-000631 (Epic 3E-000102): Abfrage-Treffer-Klick im Dokument erbt die Gruppe.
    const realPane = await openInPane(paneIdx, [fmItem.dataset.fmPath], {
      inheritGroup: true,
      zielFolgt: !!fmAnchor || Number.isFinite(fmLine),
    });
    if (fmAnchor) scrollToAnchorAfterOpen(realPane, normalizedAnchorId(fmAnchor));
    else if (Number.isFinite(fmLine)) scrollToLineAfterOpen(realPane, fmLine);
    return;
  }
  // 4T-000365 (Epic 3E-000067): Klick auf den Block-Metadaten-Indikator öffnet das
  // Panel „Block-Eigenschaften" mit dem Anker als Kontext (vor der generischen
  // <a>-Behandlung — der Indikator ist ein <button>, kein Link).
  const metaInd = e.target instanceof Element ? e.target.closest('.block-meta-indicator') : null;
  if (metaInd && metaInd.dataset.anchorId) {
    e.preventDefault();
    openBlockPropsForAnchor(paneIdx, metaInd.dataset.anchorId);
    return;
  }
  // 4T-001870 (Epic 3E-000322): Der einfache Klick auf ein angezeigtes Bild
  // öffnet die vergrößerte Darstellung (Entscheidung des Product Owners vom
  // 2026-09-21; sie ändert die Festlegung vom 2026-07-29, nach der dieser Klick
  // das Standardprogramm öffnete). Der Weg dorthin liegt jetzt auf der
  // Schaltfläche der Vergrößerung und bleibt derselbe: `oeffneBildAusQuelle`
  // mit Grenz-Prüfung, Rückfrage und Meldungen. Eine Zusatz-Taste ändert
  // daran nichts (E13 des Epics).
  //
  // Der Zweig steht vor dem Verweis-Zweig, damit ein Bild, das selbst als
  // Verweis gesetzt ist, die Vergrößerung öffnet (Vorrang wie bisher). Ein
  // Bild, das die Ansicht nicht anzeigt, fällt dagegen hindurch: ohne
  // Reaktion, innerhalb eines Verweises folgt der Klick dem Verweis (E9).
  //
  // Der Pfad kommt aus dem Quelltext-Attribut, nicht aus `src`: Dort steht nach
  // der Auflösung eine Daten-Adresse, aus der sich kein Pfad mehr ableiten
  // lässt. Ein Bild ohne dieses Attribut hat keine eigene Datei und bekommt
  // die Vergrößerung ohne Schaltfläche ins Standardprogramm (E14).
  if (e.target instanceof HTMLImageElement && isImageDisplayed(e.target)) {
    e.preventDefault();
    const img = e.target;
    openImageLightbox(img, {
      onOpenExternal: imageFileSource(img) ? () => oeffneBildDesElements(paneIdx, img) : null,
    });
    return;
  }
  const a = e.target.closest('a');
  if (!a) return;
  const href = a.getAttribute('href');
  if (!href) return;
  e.preventDefault();
  // R2-02 (4T-000174): Klicks innerhalb eines Markdown-Embeds tragen die
  // Embed-Datei als Resolve-Basis (data-embed-base am Embed-Body).
  const embedBody = a.closest('.wiki-embed-md-body');
  const baseOverride =
    embedBody && embedBody.dataset.embedBase ? embedBody.dataset.embedBase : null;
  // 4T-003267: die Roh-Kennung des Ankers reist mit (`data-anker`).
  await activateLink(paneIdx, href, a.classList.contains('wikilink'), baseOverride, {
    anker: a.getAttribute('data-anker'),
  });
}

// K-11 (4T-000186): Klick auf eine Task-Checkbox im Render-Pane. Das <li>
// traegt die Quell-Zeile (sourceLineMapper); dort wird der Marker
// `[ ]`/`[x]` im Editor-Doc getoggelt. Der UpdateListener pflegt danach
// tab.content, Dirty-Flag und (im Split) die Vorschau; das native
// Checkbox-Visual toggelt der Browser selbst — DOM und Quelle bleiben
// damit auch ohne Re-Render des Reading-Panes synchron.
export function toggleTaskFromRendered(paneIdx, checkboxEl) {
  // Checkboxen in Markdown-Embeds und in der Ausgabe eines Skript-Blocks
  // bleiben passiv: Ihre data-source-line zählt nicht die Zeilen des aktiven
  // Dokuments, der Klick schriebe in eine fremde Zeile.
  if (checkboxEl.closest(FREMDE_ZEILEN)) return;
  // 4T-000213: im read-only Handbuch-Tab bleibt der Status-Klick inert
  // (EditorState.readOnly blockiert programmatische Dispatches nicht).
  const paneForGuard = state.panes[paneIdx];
  const tabForGuard =
    paneForGuard && paneForGuard.activeIndex >= 0
      ? paneForGuard.tabs[paneForGuard.activeIndex]
      : null;
  if (tabForGuard && tabForGuard.manualPage) return;
  // 4T-003450: Der Browser hat das Kästchen schon umgeschaltet; das
  // Neuzeichnen stellt den Stand des Textes wieder her.
  if (weiseTextLueckeAb(tabForGuard)) {
    invalidatePaneRenderCache();
    renderPaneContent(paneIdx);
    return;
  }
  const li = checkboxEl.closest('li[data-source-line]');
  const view = paneEditors[paneIdx];
  if (!li || !view) return;
  const ln = parseInt(li.dataset.sourceLine, 10);
  // 4T-000497: der Klick folgt der konfigurierten Toggling-Kette (Basis
  // `[ ]` <-> `[x]` fest, erweiterte Status auf ihr Folge-Symbol); der
  // Dispatch samt Undo-Haertung (4T-000484) liegt in performStatusToggle.
  const toggle = performStatusToggle(view, ln);
  if (!toggle) return;
  // 4T-000204: sobald eine Status-Box beteiligt ist (Quelle oder Ziel),
  // aendert sich die Darstellung (Box <-> Checkbox bzw. Glyph/Farbe);
  // anders als beim nativen Checkbox-Visual (K-11) muss das Reading-Pane
  // dann neu rendern. renderPaneContent stellt die Scroll-Position aus
  // tab.scrollRen wieder her.
  // 4T-002194: Ebenso, sobald der Wechsel mehr als das Zeichen geschrieben
  // hat (`ergaenzt`: Erledigt- oder Abgebrochen-Datum, neue Zeile einer
  // Wiederholung). Das native Kästchen deckt nur das Zeichen; ohne
  // Neuzeichnen fehlte das Abzeichen des Erledigt-Datums bis zum nächsten
  // Ansichts-Wechsel, und die neue Zeile einer Wiederholung blieb unsichtbar.
  if (toggle.ergaenzt || !isBasicTaskChar(toggle.fromChar) || !isBasicTaskChar(toggle.toChar)) {
    renderPaneContent(paneIdx);
  }
}
