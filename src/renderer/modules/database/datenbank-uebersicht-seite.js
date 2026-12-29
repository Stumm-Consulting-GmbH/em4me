// 4T-001759 (Epic 3E-000253): Die Übersichts-Seite der Datenbank — Steckbrief,
// Tabellen und Fehlerlagen an einer Stelle.
//
// **Vorbild ist die Seite der Bereichs-Statistik** (`area-stats-page.js`):
// System-Seite im Reiter-System, eine Instanz je Fenster, lesend, ohne
// Bearbeiten und ohne Sitzungs-Ablage. Die Zugänge sind dieselben drei —
// Ansichtsmenü, Kontextmenü des Bereichs-Panels und Kommando.
//
// **Registriert wird beim Laden des Moduls** und nicht über eine
// init-Funktion. Vorbild ist `settings-page.js`, das es seit jeher so hält; die
// beiden Nachbarn mit init-Funktion begründen sie mit ihren Import-Zyklen zu
// `tabs`/`views`, die hier keiner ist. Die Registrierung legt einen Eintrag in
// eine Karte, mehr nicht, und das Modul wird ohnehin von jedem der drei Zugänge
// importiert.
//
// **Die Daten kommen fertig aus dem einen Helfer** (`datenbank-bereich.js`).
// Die Seite baut keine zweite Auswertung: Steckbrief, Tabellen samt ihrer
// Feld-Zahl und die Fehlerlagen stehen im Überblick des Katalog-Kanals, und
// eine eigene Erhebung wäre eine zweite Quelle für dieselbe Aussage.
//
// **Die Fehlerlagen stehen hier im Klartext**, während der Einstellungs-Bereich
// aus 4T-001758 nur ihre Zahl nennt. Das ist die Arbeitsteilung aus jenem
// Vorgang: Die Kurzform sagt, DASS etwas nicht stimmt, diese Seite sagt, WAS.
// Den Satz zu einem Code baut seit 4T-001584 das Katalog-Modul, weil der
// Datensatz-Block dieselben Codes zeigt; diese Seite reicht allein ihr
// Übersetzungs-Werkzeug hinein.
'use strict';

import { intlLocale, t } from '../../i18n.js';
import { api } from '../app/api.js';
import { state } from '../app/app-state.js';
import {
  registerSystemPage,
  openSystemPage,
  findSystemTabAcrossPanes,
} from '../app/system-pages.js';
import { showStatusbarHint } from '../views/views.js';
// 4T-001761 (Epic 3E-000253): Der Schalt-Zustand der Erweiterung «Datenbank».
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import { datenbankAuskunft, verwirfDatenbankAuskunft } from './datenbank-bereich.js';
import { loeseBeschriftung } from '../../../shared/database/beschriftung.js';
import { hinweisSatz } from '../../../shared/database/table-hinweise.js';
import { wirksameRueckfallSprache } from '../../../shared/database/database-steckbrief.js';
// 4T-001939 (Epic 3E-000257, Bauplan B8): Die Neuanlage je Tabelle öffnet die
// Einzel-Maske mit der gezogenen Kennung.
import { neuerDatensatz } from './masken-seite.js';
// 4T-002389 (Epic 3E-000265, F4 A): «Neue Karteikarte» je Kartei-Tabelle.
import { neueKarteikarte } from './karteikarte-anlegen.js';
import { dateiName } from './masken-datei.js';
// 4T-001944 (Epic 3E-000257, Bauplan B4): Der Abschnitt der Konsistenz-Prüfung
// mit eigenem Zustand; die Seite reicht ihm allein ihr Neu-Zeichnen.
import {
  konsistenzKnopf,
  starteKonsistenzPruefung,
  verwirfKonsistenz,
  zeichneKonsistenz,
} from './konsistenz-abschnitt.js';
// 4T-001945 (Bauplan B3): Der Abschnitt «Verwendet von» mit eigenem Zustand.
import { verwendungKnopf, verwirfVerwendung, zeichneVerwendung } from './verwendung-abschnitt.js';
// 4T-002400 (Epic 3E-000267, F12 A): der Abschnitt «Änderungen der Definition».
import {
  definitionsBelegeKnopf,
  verwirfDefinitionsBelege,
  zeichneDefinitionsBelege,
} from './definitions-belege-abschnitt.js';
// 4T-002534 (F1 A): der Abschnitt «Felder» mit den Handgriffen des geführten Wegs.
import { felderKnopf, verwirfFelder, zeichneFelder } from './felder-abschnitt.js';
// 4T-002634 (F1 A): der Handgriff «Als CSV ausgeben…» je Tabelle.
import { csvExportKnopf } from './csv-export.js';
// 4T-002635 (F1 A): der Handgriff «CSV einlesen…» je Tabelle.
import { csvImportKnopf, setzeNachEinlesen } from './csv-import.js';
// 4T-002638 (F9 A): der Handgriff «Ablage-Form wechseln…» je Tabelle.
import { ablageFormKnopf } from './storage-form-switch.js';
// 4T-002769 (F9 A): der Handgriff «Datenbank als Paket ausgeben…» im Kopf.
import { paketExportKnopf } from './paket-export.js';
// 4T-002771 (E5, E7): «Paket einlesen…» im Kopf und die Hinweise zu liegengebliebenen Marken.
import { paketImportKnopf, einleseHinweise, setzeNachPaketEinlesen } from './paket-import.js';
// 4T-002540 (F12 A): Schema-Version im Steckbrief, Schema-Stand je Tabelle.
import { schemaVersionText, schemaStandKopf, schemaStandZelle } from './schema-stand-anzeige.js';
// 4T-002772 (E7): die Zeile zum eingelesenen Paket im Steckbrief.
import { paketHerkunftText } from './paket-herkunft-anzeige.js';
// 4T-002081 (Epic 3E-000259): Der Abschnitt «Abfragen» öffnet eine Abfrage-Datei
// wie jedes Dokument und nennt ihren Ordner relativ zur Wurzel des Bereichs.
import { openInPane } from '../tabs/tabs.js';
import { relativeDirFromRoot } from '../path-format.js';

export const DATENBANK_UEBERSICHT_PAGE_ID = 'database-overview';

// Seiten-Zustand: die geholte Auskunft und das Lade-Kennzeichen. Flüchtig, er
// überlebt das Schließen der Seite nicht (Muster der Bereichs-Statistik).
const seite = {
  container: null,
  daten: null,
  laden: false,
};

// --- Zugang ------------------------------------------------------------------

/**
 * Öffnet die Übersichts-Seite (Ansichtsmenü, Kontextmenü, Kommando).
 *
 * Ohne gebundenen Bereich bleibt es beim lokalisierten Hinweis statt einer
 * leeren Seite — dasselbe Wächter-Muster wie bei der Bereichs-Statistik, das
 * den Kürzel- und den Kontextmenü-Weg mit abdeckt.
 *
 * **Das Wurzel-Tor des Aus-Zustands** (4T-001761, Epic 3E-000253): Ist die
 * Erweiterung «Datenbank» abgeschaltet, kehrt die Funktion sofort zurück. Sie
 * steht bewusst HIER und nicht an den Zugängen: Alle vier — Ansichtsmenü,
 * Kommando-Palette, Kontextmenü des Bereichs-Panels und die Option «Übersicht
 * beim Öffnen des Bereichs zeigen» — laufen durch diese eine Tür, und vier
 * einzelne Tore wären vier Gelegenheiten, eines zu vergessen. Ohne Hinweis:
 * Eine abgeschaltete Funktion meldet sich nicht, sie ist nicht da.
 */
export function oeffneDatenbankUebersicht() {
  if (!isExtensionActive('database')) return;
  if (!state.areaPath) {
    showStatusbarHint('database.overview.noArea', { duration: 3000, error: true });
    return;
  }
  openSystemPage(DATENBANK_UEBERSICHT_PAGE_ID);
  void holeUndZeichne();
}

/**
 * Prüft die Konsistenz aller Tabellen und zeigt das Ergebnis in der Übersicht
 * (Kommando `database.checkConsistency`, 4T-001944). Öffnet die Seite über
 * dieselbe Tür wie jeder Zugang; bleibt sie zu (Aus-Zustand, kein Bereich),
 * wird nichts geprüft.
 */
export function pruefeKonsistenzAllerTabellen() {
  oeffneDatenbankUebersicht();
  if (!datenbankUebersichtOffen()) return;
  void starteKonsistenzPruefung(null, zeichneNeu);
}

/**
 * Ist die Seite in diesem Fenster offen? (Prüffälle und Fehlersuche.)
 *
 * @returns {boolean} true, wenn ein Reiter der Seite steht.
 */
export function datenbankUebersichtOffen() {
  return !!findSystemTabAcrossPanes(DATENBANK_UEBERSICHT_PAGE_ID);
}

// --- Öffnen beim Binden des Bereichs -----------------------------------------

// Der Bereich, dessen Auskunft noch aussteht. Solange er gesetzt ist, nimmt die
// Index-Meldung einen neuen Anlauf; eine bereite Antwort löscht ihn, und damit
// endet der Anlauf nach genau einer Entscheidung.
let wartetAufBereich = null;

/**
 * Zeigt die Übersicht, wenn der Anwender das für diesen Bereich eingestellt hat.
 *
 * Aufgerufen wird sie an genau zwei Stellen: im Bereichs-Wechsel-Zweig der
 * Fenster-Meldung (app-broadcasts.js) für jeden späteren Bindungs-Wechsel und
 * am Ende von `init()` für das frisch gestartete Fenster. Die zweite Stelle ist
 * nicht Bequemlichkeit, sondern Notwendigkeit: Ein neu erzeugtes Bereichs-
 * Fenster bekommt seine Fenster-Meldung im did-finish-load-Handler, also
 * WÄHREND die Sitzung noch wiederhergestellt wird — und die Wiederherstellung
 * baut die Spalten neu auf, sodass ein vorher geöffneter Reiter verschwände.
 *
 * **Der Index kann noch im Aufbau sein.** Dann ist «keine Datenbank» keine
 * Aussage über den Bestand, und die Seite bliebe zu Unrecht zu. Die Antwort
 * wird deshalb nicht als Nein gewertet, sondern der Bereich vorgemerkt; die
 * nächste Index-Meldung nimmt einen neuen Anlauf. Eine Schleife entsteht daraus
 * nicht, weil die Vormerkung mit der ersten bereiten Antwort fällt und jeder
 * Anlauf an die Meldung des Index gebunden ist.
 *
 * **Und die Auskunft wird immer geholt**, auch wenn die Option aus ist: Zwei
 * Verbraucher entscheiden synchron über sie (Kontextmenü des Bereichs-Panels
 * und die Bedingung des Menü-Zugangs), und sie können nicht warten. Der eine
 * Aufruf je Bindung ist der Preis dafür, dass beide beim ersten Klick eine
 * Antwort haben.
 *
 * **Und im Aus-Zustand entsteht gar keine Anfrage** (4T-001761, Epic
 * 3E-000253): Der Schalter wird VOR der Auskunft und vor dem Lesen der
 * Bereichs-Konfiguration geprüft. Das Wurzel-Tor in
 * `oeffneDatenbankUebersicht` allein verhinderte zwar das Öffnen, aber nicht
 * die beiden Anfragen davor, und eine abgeschaltete Erweiterung darf bei jedem
 * Binden eines Bereichs nichts kosten.
 *
 * **Die Option selbst bleibt stehen.** Sie liegt in der Bereichsdatei, wird
 * hier nur gelesen und beim Abschalten weder gelöscht noch umgeschrieben
 * (AK6); beim Wiedereinschalten wirkt sie beim nächsten Binden unverändert.
 *
 * @returns {Promise<void>}
 */
export async function zeigeUebersichtBeimBinden() {
  const bereich = state.areaPath;
  wartetAufBereich = null;
  if (!isExtensionActive('database')) return;
  if (!bereich) return;
  const auskunft = await datenbankAuskunft();
  // Der Bereich kann während der Anfrage gewechselt haben; die Antwort gehört
  // dann zum alten und darf nichts mehr öffnen.
  if (state.areaPath !== bereich) return;
  if (auskunft.status !== 'ready') {
    wartetAufBereich = bereich;
    return;
  }
  if (!auskunft.istDatenbankBereich) return;
  let konfig;
  try {
    konfig = await api.getAreaDatabaseConfig();
  } catch {
    konfig = null;
  }
  if (state.areaPath !== bereich) return;
  if (!konfig || konfig.overviewOnOpen !== true) return;
  oeffneDatenbankUebersicht();
}

// Der Index meldet sein Fertigwerden und jede Änderung seines Bestands. Nur der
// vorgemerkte Fall geht diese Seite an; ohne Vormerkung tut die Meldung hier
// nichts, damit nicht jedes Speichern im Bereich eine Anfrage nach sich zieht.
if (typeof api.onBacklinksInvalidated === 'function') {
  api.onBacklinksInvalidated(() => {
    if (wartetAufBereich && wartetAufBereich === state.areaPath) void zeigeUebersichtBeimBinden();
  });
}

// --- Daten -------------------------------------------------------------------

// `frisch` verwirft die gehaltene Auskunft zuvor — der Weg des Knopfes
// «Aktualisieren». Beim Öffnen genügt der gehaltene Stand: Er wird bei jeder
// Änderung im Bereich ohnehin verworfen.
async function holeUndZeichne({ frisch = false } = {}) {
  if (seite.laden) return;
  seite.laden = true;
  if (frisch) verwirfDatenbankAuskunft();
  zeichne();
  const auskunft = await datenbankAuskunft();
  seite.laden = false;
  seite.daten = auskunft;
  zeichne();
}

// 4T-002635: Nach einem geglückten Einlesen einer CSV-Datei frischt sich die
// geöffnete Übersicht auf wie nach «Aktualisieren», gleich ob das Einlesen über
// den Handgriff, das Kommando oder das Datei-Menü gestartet wurde.
setzeNachEinlesen(() => {
  if (datenbankUebersichtOffen()) void holeUndZeichne({ frisch: true });
});
// 4T-002771: ebenso nach einem eingelesenen Paket und nach einem Handgriff zu einer Marke.
setzeNachPaketEinlesen(() => {
  if (datenbankUebersichtOffen()) void holeUndZeichne({ frisch: true });
});

// 4T-002529: Nach einem eigenen Handgriff, der Karteikarten anlegt oder
// aufnimmt, zeigt der gehaltene Stand die alte Zahl; `neuHolen` fragt neu. Die
// gehaltene Auskunft hat der Handgriff schon verworfen. Änderungen von außen
// lösen weiter keine Anfrage aus.
function zeichneNeu({ neuHolen = false } = {}) {
  if (neuHolen) void holeUndZeichne();
  else zeichne();
}

// --- Bausteine ---------------------------------------------------------------

function el(tag, className, text) {
  const knoten = document.createElement(tag);
  if (className) knoten.className = className;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

function abschnitt(wurzel, titelKey) {
  const block = el('section', 'db-overview-section');
  block.appendChild(el('h4', 'db-overview-section-title', t(titelKey)));
  wurzel.appendChild(block);
  return block;
}

// Eine lesende Zeile aus Beschriftung und Wert. Kein Eingabefeld, auch kein
// deaktiviertes: Hier wird nichts bearbeitet (Linie aus 4T-001758).
function auskunftsZeile(block, labelKey, wert) {
  const zeile = el('div', 'db-overview-row');
  zeile.appendChild(el('span', 'db-overview-row-label', t(labelKey)));
  zeile.appendChild(el('span', 'db-overview-row-value', wert));
  block.appendChild(zeile);
}

// Name und Beschreibung aus dem Steckbrief, in der Sprache des Anwenders.
// Dieselbe Auflösung wie im Einstellungs-Bereich, über dieselbe Funktion des
// gemeinsamen Beschriftungs-Moduls.
function steckbriefTexte(steckbrief) {
  if (!steckbrief) return { name: null, beschreibung: null };
  const sprache = intlLocale();
  const rueckfall = wirksameRueckfallSprache(steckbrief);
  return {
    name: loeseBeschriftung(steckbrief.name, sprache, rueckfall),
    beschreibung: loeseBeschriftung(steckbrief.description, sprache, rueckfall),
  };
}

// --- Fehlerlagen im Klartext -------------------------------------------------

/**
 * Lokalisierter Satz zu einer Fehlerlage.
 *
 * **Gebaut wird er im Katalog-Modul** (4T-001584) und nicht mehr hier: Seit der
 * Datensatz-Block dieselben Codes als Sätze zeigt, übersetzen zwei Anzeigen
 * denselben Vorrat, und zwei Bauer hießen früher oder später zwei
 * Formulierungen. Diese Seite reicht allein ihr Übersetzungs-Werkzeug hinein.
 *
 * **Der Vorrat kennt seit demselben Vorgang keine Ausnahme mehr.** Er umfasst
 * jeden Code des Katalogs, auch die Befunde am Datensatz-Block; ein Prüffall
 * hält ihn gegen die fünf Sprachfassungen und meldet jeden Code, der künftig
 * ohne Satz dazukäme.
 *
 * @param {object} hinweis Hinweis in der Gestalt aus table-hinweise.js.
 * @returns {string} Der Satz in der Sprache der Oberfläche.
 */
export function hinweisText(hinweis) {
  return hinweisSatz(hinweis, t);
}

// Alle Fehlerlagen der Datenbank in einer Liste: erst die am Steckbrief, dann
// die je Tabelle mit ihrem Tabellen-Namen davor. Eine Tabelle mit fehlerhafter
// Definition steht damit MIT ihrem Befund da und fehlt nicht einfach — die
// Linie des Katalogs, hier bis zur Anzeige durchgezogen.
function fehlerZeilen(daten) {
  const zeilen = [];
  for (const hinweis of daten.hints || [])
    zeilen.push({ quelle: null, text: hinweisText(hinweis) });
  for (const tabelle of daten.tabellen || []) {
    for (const hinweis of tabelle.hints || [])
      zeilen.push({ quelle: tabelle.name, text: hinweisText(hinweis) });
  }
  // 4T-001943 (Bauplan B2): Befunde an Masken-Dateien, benannt nach der Datei,
  // weil eine Maske ohne geltende Zuordnung keine Tabellen-Zeile hat.
  for (const maske of daten.masken || []) {
    for (const hinweis of maske.hints || [])
      zeilen.push({ quelle: dateiName(maske.path), text: hinweisText(hinweis) });
  }
  // 4T-002081: Befunde an Abfrage-Dateien, ebenso benannt nach der Datei.
  for (const abfrage of daten.abfragen || []) {
    for (const hinweis of abfrage.hints || [])
      zeilen.push({ quelle: dateiName(abfrage.path), text: hinweisText(hinweis) });
  }
  return zeilen;
}

// --- Seiten-Aufbau -----------------------------------------------------------

function zeichne() {
  const container = seite.container;
  if (!container || !container.isConnected) return;
  container.innerHTML = '';
  const wurzel = el('div', 'db-overview-page');

  const kopf = el('div', 'db-overview-head');
  kopf.appendChild(el('h3', 'db-overview-heading', seitenTitel()));
  const knopf = el('button', 'db-overview-refresh', t('database.overview.refresh'));
  knopf.type = 'button';
  knopf.disabled = seite.laden;
  knopf.addEventListener('click', () => void holeUndZeichne({ frisch: true }));
  kopf.appendChild(knopf);
  // 4T-001944 (Bauplan B4): die Prüfung aller Tabellen, nur in einer Datenbank.
  // 4T-002769 (F9 A): daneben das Ausgeben als Paket, einmal je Datenbank.
  if (seite.daten && seite.daten.istDatenbankBereich)
    kopf.append(
      konsistenzKnopf({
        tabelle: null,
        textKey: 'database.konsistenz.action',
        className: 'db-overview-check',
        zeichneNeu,
      }),
      paketExportKnopf(),
    );
  // 4T-002771 (E7): «Paket einlesen…» auch in einem Bereich ohne Datenbank.
  if (seite.daten) kopf.appendChild(paketImportKnopf());
  wurzel.appendChild(kopf);

  if (seite.laden) wurzel.appendChild(el('p', 'db-overview-note', t('database.overview.loading')));
  const daten = seite.daten;
  // 4T-002771 (E5, AK7): liegengebliebene Marken eines Einlesens vor allem anderen.
  const marken = einleseHinweise(daten);
  if (marken) wurzel.appendChild(marken);
  if (daten && !daten.istDatenbankBereich) {
    // Zwei Lagen, zwei Sätze: Der Index im Aufbau ist ein Wartezustand, ein
    // Bereich ohne Steckbrief eine Auskunft. Beide als «keine Datenbank» zu
    // zeigen, hieße dem Anwender sagen, es gebe hier nichts, während gerade
    // noch gesucht wird.
    const key =
      daten.status === 'indexing' ? 'database.overview.indexing' : 'database.overview.noDatabase';
    wurzel.appendChild(el('p', 'db-overview-note db-overview-empty', t(key)));
  } else if (daten) {
    zeichneAbschnitte(wurzel, daten);
  }
  container.appendChild(wurzel);
}

// Der Titel trägt den Namen der Datenbank, sobald er bekannt ist, sonst den des
// Bereichs: Der Anwender erkennt an ihm, worüber die Seite spricht.
function seitenTitel() {
  const name = seite.daten ? steckbriefTexte(seite.daten.steckbrief).name : null;
  const zusatz = name || state.areaName;
  return zusatz
    ? `${t('database.overview.pageTitle')} — ${zusatz}`
    : t('database.overview.pageTitle');
}

function zeichneAbschnitte(wurzel, daten) {
  const steckbrief = abschnitt(wurzel, 'database.overview.section.profile');
  const texte = steckbriefTexte(daten.steckbrief);
  auskunftsZeile(steckbrief, 'database.overview.name', texte.name || t('database.overview.noName'));
  auskunftsZeile(
    steckbrief,
    'database.overview.description',
    texte.beschreibung || t('database.overview.noDescription'),
  );
  auskunftsZeile(
    steckbrief,
    'database.overview.schemaVersion',
    schemaVersionText(daten.steckbrief),
  );
  // 4T-002772 (E7): das eingelesene Paket, aus der Merk-Datei des Bereichs.
  const herkunft = paketHerkunftText(daten);
  if (herkunft) auskunftsZeile(steckbrief, 'database.paketHerkunft.label', herkunft);
  // 4T-002308 (Epic 3E-000263, Story-AK1): die eigene Rolle samt Anmeldename,
  // unmittelbar vor den Rollen; ohne Auskunft dazu keine Zeile.
  if (daten.eigeneRolle)
    auskunftsZeile(steckbrief, 'database.overview.ownRole', eigeneRolleText(daten.eigeneRolle));
  // 4T-002307 (Epic 3E-000263, Story-AK1): die Rollen unter Name und Beschreibung.
  zeichneRollen(steckbrief, daten.steckbrief);

  const tabellen = abschnitt(wurzel, 'database.overview.section.tables');
  zeichneTabellen(tabellen, daten.tabellen || [], hatRollen(daten.steckbrief));
  // 4T-001945 (Bauplan B3): die Verwendung einer Tabelle unter der Tabellen-Liste.
  zeichneVerwendung(wurzel);
  // 4T-002400 (F12 A): die Definitions-Belege einer Tabelle, ebenda.
  zeichneDefinitionsBelege(wurzel);
  // 4T-002534 (F1 A): die Felder einer Tabelle, ebenda.
  zeichneFelder(wurzel);

  // 4T-002081: die Abfrage-Dateien des Bereichs, vor den Fehlerlagen, unter
  // denen ihre Befunde stehen.
  const abfragen = abschnitt(wurzel, 'database.overview.section.queries');
  zeichneAbfragen(abfragen, daten.abfragen || [], daten.wurzel || state.areaPath);

  const fehler = abschnitt(wurzel, 'database.overview.section.issues');
  zeichneFehler(fehler, fehlerZeilen(daten));

  // 4T-001944 (Bauplan B4): das Ergebnis der Prüfung unter den Fehlerlagen; die
  // Meldungs-Texte der Prüfregeln in der Sprache des Anwenders.
  zeichneKonsistenz(wurzel, {
    sprache: intlLocale(),
    rueckfallSprache: wirksameRueckfallSprache(daten.steckbrief),
  });
}

// 4T-002308 (Epic 3E-000263, Story-AK1, S3): Die eigene Rolle in Worten, mit
// dem Anmeldenamen wörtlich, unter dem sie ermittelt wurde: Er ist der Schlüssel
// der Zuordnung, und nur wer ihn genau sieht, kann ihn genau eintragen. Ohne
// Rollen oder ohne Zuordnung und Vorgabe-Rolle ist alles erlaubt; die
// Vorgabe-Rolle sagt, dass sie eine ist. Ersetzt wird über eine Funktion, damit
// ein `$` im Namen nicht als Ersetzungs-Muster gilt.
function eigeneRolleText(eigene) {
  const name =
    typeof eigene.anmeldename === 'string' && eigene.anmeldename !== '' ? eigene.anmeldename : '—';
  if (typeof eigene.rolle !== 'string' || eigene.quelle === 'alles')
    return t('database.overview.ownRoleAll').replace('{name}', () => name);
  const schluessel =
    eigene.quelle === 'vorgabe'
      ? 'database.overview.ownRoleDefault'
      : 'database.overview.ownRoleValue';
  return t(schluessel)
    .replace('{rolle}', () => eigene.rolle)
    .replace('{name}', () => name);
}

// 4T-002307 (Epic 3E-000263, Story-AK1, S3): Die Rollen des Steckbriefs, eine
// Zeile je Rolle in der Form der Angaben darüber: der Rollen-Name, dann je
// Tabelle die erlaubten Operationen. Die Operationen heißen wie die Handgriffe
// der Listen-Maske (`abfrageArt`), dazu «Definition ändern» für `define`.
// Eine Rolle mit Hinweis kommt hier nicht an: Sie gilt als nicht gesetzt und
// steht mit ihrem Hinweis unter den Fehlerlagen. Ohne Rollen kein Abschnitt,
// denn eine Datenbank ohne Rollen verhält sich wie bisher.
function zeichneRollen(block, steckbrief) {
  const rollen = steckbrief && steckbrief.rollen;
  const namen = rollen && typeof rollen === 'object' ? Object.keys(rollen) : [];
  if (namen.length === 0) return;
  const liste = abschnitt(block, 'database.overview.rolesTitle');
  for (const name of namen) {
    const zeile = el('div', 'db-overview-row');
    zeile.appendChild(el('span', 'db-overview-row-label', name));
    zeile.appendChild(el('span', 'db-overview-row-value', erlaubnisText(rollen[name])));
    liste.appendChild(zeile);
  }
}

// Die Erlaubnisse einer Rolle in Worten: `alle` als ein Wort, sonst je Tabelle
// ihre Operationen, «alle Tabellen» zuerst; eine Rolle ohne Erlaubnis sagt es.
function erlaubnisText(rolle) {
  if (rolle && rolle.alle === true) return t('database.overview.rolesAll');
  const teile = [];
  if (rolle && Array.isArray(rolle.alleTabellen))
    teile.push(`${t('database.overview.rolesAllTables')}: ${operationenText(rolle.alleTabellen)}`);
  for (const [tabelle, ops] of Object.entries((rolle && rolle.operationen) || {}))
    teile.push(`${tabelle}: ${operationenText(ops)}`);
  return teile.length > 0 ? teile.join('; ') : t('database.overview.rolesNone');
}

function operationenText(ops) {
  if (!Array.isArray(ops) || ops.length === 0) return t('database.overview.rolesNone');
  return ops.map((op) => t(`database.overview.allow.${op}`)).join(', ');
}

function hatRollen(steckbrief) {
  const rollen = steckbrief && steckbrief.rollen;
  return !!rollen && typeof rollen === 'object' && Object.keys(rollen).length > 0;
}

// 4T-002311 (E12.4): Die Erlaubnisse der eigenen Rolle an einer Tabelle in
// Worten, in der Reihenfolge der Operationen; alle vier als «alles», keine als
// «keine Erlaubnis». Ohne Erlaubnis-Menge null, dann keine Zeile.
const OPERATIONEN = ['create', 'update', 'delete', 'define'];
function tabellenRechteText(rechte) {
  if (!rechte || typeof rechte !== 'object') return null;
  const erlaubt = OPERATIONEN.filter((op) => rechte[op] === true);
  let werte = operationenText(erlaubt);
  if (erlaubt.length === OPERATIONEN.length) werte = t('database.overview.rolesAll');
  return t('database.overview.tableRights').replace('{erlaubnisse}', () => werte);
}

function zeichneTabellen(block, liste, mitRechten = false) {
  if (liste.length === 0) {
    block.appendChild(el('p', 'db-overview-empty', t('database.overview.noTables')));
    return;
  }
  const tabelle = el('table', 'db-overview-table');
  const kopf = document.createElement('thead');
  const kopfZeile = document.createElement('tr');
  kopfZeile.appendChild(el('th', null, t('database.overview.col.table')));
  // 4T-002386 (Epic 3E-000265, F2 A): die Ablage-Form, vor der Zahl der Felder.
  kopfZeile.appendChild(el('th', null, t('database.overview.col.storage')));
  kopfZeile.appendChild(el('th', null, t('database.overview.col.fields')));
  kopfZeile.appendChild(schemaStandKopf());
  // 4T-001943 (Bauplan B2): die geltende Masken-Datei der Tabelle, leer bei der
  // erzeugten Maske. Seit 4T-002184 die Standard-Maske und die Zahl der weiteren.
  kopfZeile.appendChild(el('th', null, t('database.overview.col.form')));
  // 4T-002407 (Epic 3E-000266, F6 A): die Sichten der Tabelle.
  kopfZeile.appendChild(el('th', null, t('database.overview.col.views')));
  // 4T-001939 (Bauplan B8): Die Spalte der Aktion bleibt ohne Überschrift, wie
  // die Aktions-Spalte des Datensatz-Blocks; ein erfundenes Wort wäre Lärm.
  const aktionKopf = el('th', 'db-overview-table-action-head');
  aktionKopf.setAttribute('aria-hidden', 'true');
  kopfZeile.appendChild(aktionKopf);
  kopf.appendChild(kopfZeile);
  tabelle.appendChild(kopf);
  const koerper = document.createElement('tbody');
  for (const eintrag of liste) {
    const zeile = document.createElement('tr');
    const name = zeile.appendChild(el('td', 'db-overview-table-name', eintrag.name));
    // 4T-002311: die Erlaubnisse der eigenen Rolle, nur bei einer Datenbank mit Rollen.
    const rechteText = mitRechten ? tabellenRechteText(eintrag.rechte) : null;
    if (rechteText) name.appendChild(el('div', 'db-overview-table-rights', rechteText));
    zeile.appendChild(ablageZelle(eintrag));
    zeile.appendChild(el('td', 'db-overview-table-fields', String(eintrag.felder || 0)));
    zeile.appendChild(schemaStandZelle(eintrag));
    zeile.appendChild(maskenZelle(eintrag));
    zeile.appendChild(sichtenZelle(eintrag));
    zeile.appendChild(neuZelle(eintrag));
    koerper.appendChild(zeile);
  }
  tabelle.appendChild(koerper);
  block.appendChild(tabelle);
}

// 4T-002386 (Epic 3E-000265, F2 A; AK3): Die Ablage-Form der Tabelle in Worten,
// als eigene Spalte nach dem Muster der übrigen, weil die Übersicht eine
// Tabelle mit Spaltenköpfen ist. Gelesen wird das Feld `storage` des
// Katalog-Eintrags; jeder andere Wert als `'cards'`, auch ein fehlendes Feld,
// ist die Tabellen-Form, wie in der Definition. Eine Kartei-Tabelle trägt
// hinter dem Wort die Zahl ihrer Karteikarten, als Zusatz in der Gestalt der
// Zahl weiterer Masken; eine Tabelle in Tabellen-Form bekommt keine Zahl, weil
// die Übersicht ihre Datensätze nicht zählt.
//
// 4T-002387 (Schritt 2): Die Zahl kommt als Feld `karteikarten` aus dem Kanal
// der Übersicht, der sie im Index zählt; ein fehlendes Feld ergibt 0. Ein
// Datensatz-Block im Körper einer Kartei-Tabelle zählt nie mit, denn seine
// Zeilen sind keine Datensätze (4T-002386, Schritt 4).
function ablageZelle(eintrag) {
  const kartei = eintrag.storage === 'cards';
  const wort = kartei ? 'database.overview.storage.cards' : 'database.overview.storage.table';
  const zelle = el('td', 'db-overview-table-storage', t(wort));
  if (!kartei) return zelle;
  const zahl = Number.isInteger(eintrag.karteikarten) ? eintrag.karteikarten : 0;
  const text =
    zahl === 1
      ? t('database.overview.cardCountOne')
      : t('database.overview.cardCount').replace('{count}', String(zahl));
  zelle.appendChild(el('span', 'db-overview-card-count', text));
  return zelle;
}

// 4T-002184 (Epic 3E-000261, Story-AK4): Die Standard-Maske der Tabelle beim
// Datei-Namen, dahinter die Zahl ihrer weiteren Masken-Dateien, sofern es welche
// gibt. Leer bei der erzeugten Maske, wie bis dahin.
function maskenZelle(eintrag) {
  const zelle = el('td', 'db-overview-table-form');
  if (typeof eintrag.maske !== 'string') return zelle;
  zelle.appendChild(document.createTextNode(dateiName(eintrag.maske)));
  const alle = Array.isArray(eintrag.maskenPfade) ? eintrag.maskenPfade.length : 1;
  if (alle > 1) {
    const text = t('database.overview.formMore').replace('{count}', String(alle - 1));
    zelle.appendChild(el('span', 'db-overview-form-more', text));
  }
  return zelle;
}

// 4T-002407 (Epic 3E-000266, F6 A; AK2): Die Sichten der Tabelle in der
// Reihenfolge der Angabe `views`, eine zugeordnete beim Datei-Namen ihrer
// Abfrage-Datei, eine ohne Abfrage-Datei mit der geschriebenen Angabe und
// eigener Klasse; ihr Befund steht unter den Fehlerlagen. Leer ohne Angabe.
function sichtenZelle(eintrag) {
  const zelle = el('td', 'db-overview-table-views');
  const sichten = Array.isArray(eintrag.sichten) ? eintrag.sichten : [];
  sichten.forEach((sicht, i) => {
    if (i > 0) zelle.appendChild(document.createTextNode(', '));
    const fehlt = typeof sicht.path !== 'string';
    const name = fehlt ? sicht.name : dateiName(sicht.path);
    zelle.appendChild(
      el('span', fehlt ? 'db-overview-view db-overview-view-missing' : 'db-overview-view', name),
    );
  });
  return zelle;
}

// 4T-001939 (Epic 3E-000257, Bauplan B8): Die Aktion «Neuer Datensatz» je
// Tabelle. Eine Tabelle ohne Pfad bekommt die leere Zelle; sie wäre ein Knopf,
// der nichts eröffnen kann.
function neuZelle(eintrag) {
  const zelle = el('td', 'db-overview-table-action');
  if (!eintrag || typeof eintrag.path !== 'string' || eintrag.path === '') return zelle;
  // 4T-002311 (E12.4): ohne `create` der eigenen Rolle kein «Neuer Datensatz»;
  // ohne Erlaubnis-Menge wie ohne Rollen.
  if (!(eintrag.rechte && eintrag.rechte.create === false)) {
    // 4T-002389 (Steuer-Sitzung zu Schnitt 1): Eine Kartei-Tabelle legt ihre
    // Datensätze als Karteikarten an; dort steht allein «Neue Karteikarte», und
    // «Neuer Datensatz» wird nicht gezeichnet statt mit einer Meldung zu enden.
    if (eintrag.storage !== 'cards') {
      const knopf = el('button', 'db-overview-new-record', t('records.newButton'));
      knopf.type = 'button';
      knopf.addEventListener('click', () => void neuerDatensatz(eintrag.path));
      zelle.appendChild(knopf);
    } else {
      const karte = el('button', 'db-overview-new-card', t('database.card.new'));
      karte.type = 'button';
      karte.addEventListener(
        'click',
        () => void neueKarteikarte(eintrag.path, { nachher: () => zeichneNeu({ neuHolen: true }) }),
      );
      zelle.appendChild(karte);
    }
  }
  // 4T-001944 (Bauplan B4): die Prüfung dieser einen Tabelle.
  zelle.appendChild(
    konsistenzKnopf({
      tabelle: eintrag.path,
      textKey: 'database.konsistenz.actionTable',
      className: 'db-overview-check-table',
      zeichneNeu,
    }),
  );
  // 4T-001945 (Bauplan B3): die Verwendung dieser Tabelle, auf Anforderung gelesen.
  zelle.appendChild(verwendungKnopf({ eintrag, zeichneNeu: zeichne }));
  // 4T-002400 (F12 A): die Änderungen der Definition dieser Tabelle.
  zelle.appendChild(definitionsBelegeKnopf({ eintrag, zeichneNeu: zeichne }));
  // 4T-002534 (F1 A): die Felder dieser Tabelle mit ihren Handgriffen.
  const felder = felderKnopf({ eintrag, zeichneNeu: zeichne });
  if (felder) zelle.appendChild(felder);
  const csv = csvExportKnopf({ eintrag });
  if (csv) zelle.appendChild(csv);
  // 4T-002635 (F1 A): «CSV einlesen…»; aufgefrischt wird über `setzeNachEinlesen` unten.
  const einlesen = csvImportKnopf({ eintrag });
  if (einlesen) zelle.appendChild(einlesen);
  // 4T-002638 (F9 A): «Ablage-Form wechseln…»; danach frischt sich die Übersicht auf.
  const nachWechsel = () => {
    verwirfDefinitionsBelege();
    void holeUndZeichne({ frisch: true });
  };
  const wechsel = ablageFormKnopf({ eintrag, nachWechsel });
  if (wechsel) zelle.appendChild(wechsel);
  return zelle;
}

// 4T-002081 (Epic 3E-000259, Festlegung 14): Die Abfrage-Dateien mit Name,
// Ort und der Aktion «Öffnen». Der Ort ist der Ordner relativ zur Wurzel des
// Bereichs, weil zwei Abfrage-Dateien desselben Namens in verschiedenen Ordnern
// liegen dürfen; eine Datei in der Wurzel trägt deren Bezeichnung statt einer
// leeren Zelle. Eine Datei mit Befund steht hier ebenso und trägt ihren Befund
// unter den Fehlerlagen: Sie bleibt ein Dokument, das sich öffnen lässt.
function zeichneAbfragen(block, liste, wurzelPfad) {
  if (liste.length === 0) {
    block.appendChild(el('p', 'db-overview-empty', t('database.overview.noQueries')));
    return;
  }
  const tabelle = el('table', 'db-overview-table db-overview-queries');
  const kopf = document.createElement('thead');
  const kopfZeile = document.createElement('tr');
  kopfZeile.appendChild(el('th', null, t('database.overview.col.query')));
  // 4T-002248 (Epic 3E-000262, F1 A): die Art der Abfrage-Datei.
  kopfZeile.appendChild(el('th', null, t('database.overview.col.queryKind')));
  kopfZeile.appendChild(el('th', null, t('database.overview.col.location')));
  const aktionKopf = el('th', 'db-overview-table-action-head');
  aktionKopf.setAttribute('aria-hidden', 'true');
  kopfZeile.appendChild(aktionKopf);
  kopf.appendChild(kopfZeile);
  tabelle.appendChild(kopf);
  const koerper = document.createElement('tbody');
  for (const eintrag of liste) {
    const zeile = document.createElement('tr');
    zeile.appendChild(el('td', 'db-overview-query-name', eintrag.name));
    zeile.appendChild(el('td', 'db-overview-query-kind', abfrageArt(eintrag)));
    const ordner = relativeDirFromRoot(wurzelPfad, eintrag.path);
    const ort = ordner || t('database.overview.queryRoot');
    zeile.appendChild(el('td', 'db-overview-query-location', ort));
    const zelle = el('td', 'db-overview-table-action');
    const knopf = el('button', 'db-overview-query-open', t('database.overview.queryOpen'));
    knopf.type = 'button';
    knopf.title = eintrag.path;
    knopf.addEventListener('click', () => void openInPane(state.activePaneIndex, [eintrag.path]));
    zelle.appendChild(knopf);
    zeile.appendChild(zelle);
    koerper.appendChild(zeile);
  }
  tabelle.appendChild(koerper);
  block.appendChild(tabelle);
}

// 4T-002248 (Epic 3E-000262, F1 A; AK3): Die Art einer Abfrage-Datei in
// Worten. Eine Listen-Maske nennt ihre erlaubten Handgriffe in der Reihenfolge
// der Datei, weil der Autor sie so liest; eine bearbeitbar erklärte Datei ohne
// Handgriff sagt ausdrücklich «nur lesen», statt eine leere Aufzählung zu
// zeigen. Ein Handgriff, den der Katalog nicht kennt, kommt hier nicht an: Er
// ist mit Hinweis entfallen und steht unter den Fehlerlagen.
function abfrageArt(eintrag) {
  if (!eintrag || eintrag.editable !== true) return t('database.overview.queryPlain');
  const allow = Array.isArray(eintrag.allow) ? eintrag.allow : [];
  if (allow.length === 0) return t('database.overview.queryListLesend');
  const worte = allow.map((wort) => t(`database.overview.allow.${wort}`)).join(', ');
  return `${t('database.overview.queryList')}: ${worte}`;
}

function zeichneFehler(block, zeilen) {
  if (zeilen.length === 0) {
    block.appendChild(el('p', 'db-overview-empty', t('database.overview.noIssues')));
    return;
  }
  const liste = el('ul', 'db-overview-issues');
  for (const zeile of zeilen) {
    const punkt = el('li', 'db-overview-issue');
    if (zeile.quelle) punkt.appendChild(el('span', 'db-overview-issue-source', zeile.quelle));
    punkt.appendChild(el('span', 'db-overview-issue-text', zeile.text));
    liste.appendChild(punkt);
  }
  block.appendChild(liste);
}

// --- Registrierung -----------------------------------------------------------

registerSystemPage({
  id: DATENBANK_UEBERSICHT_PAGE_ID,
  titleKey: 'database.overview.pageTitle',
  // Dynamischer Reiter-Titel «Datenbank: <Name>» (Muster der Bereichs-
  // Statistik); der titleKey bleibt der Rückfall ohne bekannten Namen.
  title() {
    const name = seite.daten ? steckbriefTexte(seite.daten.steckbrief).name : null;
    const zusatz = name || state.areaName;
    return zusatz
      ? `${t('database.overview.pageTitle')}: ${zusatz}`
      : t('database.overview.pageTitle');
  },
  onOpen() {
    // Frischer Seiten-Zustand je Neu-Öffnen (Muster der Einstellungs-Seite).
    seite.daten = null;
    verwirfKonsistenz();
    verwirfVerwendung();
    verwirfDefinitionsBelege();
    verwirfFelder();
  },
  mount(container) {
    seite.container = container;
    zeichne();
    if (!seite.daten && !seite.laden) void holeUndZeichne();
  },
  onClose() {
    seite.container = null;
  },
});
