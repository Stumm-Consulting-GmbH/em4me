// 4T-000433 (Epic 3E-000081): Journal-Kommandos und der gemeinsame Anlage-Pfad.
//
// Der EINE Öffnen-/Anlage-Weg der Journal-Einträge (Task-Vorgabe): Pfad über
// den Perioden-Kern auflösen → existiert die Datei, öffnen (Tab-Mechanik) →
// sonst anlegen: Vorlage des Journals anwenden (volle Platzhalter-Engine aus
// 3E-000080 inklusive Dialog-Kette; ohne Vorlage leerer Inhalt), Frontmatter-
// Datums-Properties setzen, Datei mit Ordner-Kette schreiben, öffnen.
// Kalender-Panel (4T-000434) und Navigations-Block (4T-000435) rufen denselben
// openJournalEntry-Pfad auf.
//
// Abbruch-Semantik wie bei den Vorlagen (3E-000080): der Abbruch irgendeines
// Platzhalter-Dialogs bricht das GESAMTE Anlegen ab — es entsteht keine
// Datei. Die Journal-Vorlage übersteuert eine gegebenenfalls greifende
// Ordner-Regel: der Anlage-Weg läuft über journals:createEntry und damit
// bewusst NICHT durch den Ordner-Regel-Trigger (Vorrang-Regel).
//
// Zeit-Bezug der Vorlage: die Datums-Platzhalter ({{date}}/{{time}}) werden
// am PERIODEN-START ausgewertet (nowMs = period.startMs) — {{date}} liefert
// im Journal-Eintrag das Perioden-Datum, nicht den Anwendungs-Zeitpunkt.
'use strict';

import { t, intlLocale } from '../../i18n.js';
import { api } from '../app/api.js';
import { state } from '../app/app-state.js';
import { openInPane } from '../tabs/tabs.js';
import { showStatusbarHint } from '../views/views.js';
// 4T-002949: der Grund, wenn das Recht «Definition ändern» fehlt.
import { grundDesEingriffs } from '../views/datenbank-abweisung.js';
import { showNameInputDialog } from '../dialogs/dialogs.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import {
  collectAnswers,
  jumpToOffsetInActiveTab,
  showTemplateError,
  showTemplateSelectDialog,
  templateDocumentContext,
} from '../templates.js';
import { analyzeTemplate, fillTemplate } from '../../../shared/template-engine.js';
// 4T-001407 (Epic 3E-000244): Zuordnung des Datei-Bestands zu den Perioden.
import { ordneEintraegeZu, ordnerPraefix } from '../../../shared/journal-nachpflege.js';
import { abweisungsText } from '../../../shared/database/abweisungs-text.js';
import {
  applyJournalProperties,
  isoDateToMs,
  journalProperties,
  msToIsoDate,
  periodAllowed,
  periodOf,
  resolveEntryPath,
} from '../../../shared/journal-core.js';

// --- Konfigurations-Zugriff ------------------------------------------------------

// Journal-Konfiguration des Bereichs, frisch pro Kommando (kein Cache; die
// Kommandos sind selten und der Stand damit immer aktuell). null = kein
// nutzbarer Zustand, der lokalisierte Hinweis ist dann bereits gezeigt.
async function journalsConfigOrHint() {
  let result;
  try {
    result = await api.journalsGetConfig();
  } catch {
    result = null;
  }
  if (!result || !result.ok) {
    showStatusbarHint('journal.readFailed', { duration: 3000, error: true });
    return null;
  }
  if (!result.hasArea) {
    showStatusbarHint('journal.noArea', { duration: 3500, error: true });
    return null;
  }
  if (!result.config || result.config.journals.length === 0) {
    showStatusbarHint('journal.noJournals', { duration: 3500, error: true });
    return null;
  }
  return result.config;
}

// Auswahl-Popup über Journale (Muster der select-Platzhalter-Liste).
// Anzeige-Label: Name, bei gesetztem Regal mit Regal-Zusatz; Duplikate
// werden über die id eindeutig gemacht (die Auswahl mappt über den Index
// des Labels). null = Abbruch. 4T-000434: exportiert — der Kalender-Klick
// nutzt dieselbe Auswahl bei mehreren Treffern.
export async function pickJournal(journals, title) {
  if (journals.length === 1) return journals[0];
  const labels = [];
  for (const journal of journals) {
    let label = journal.shelf ? `${journal.name} — ${journal.shelf}` : journal.name;
    if (labels.includes(label)) label = `${label} (${journal.id})`;
    labels.push(label);
  }
  const chosen = await showTemplateSelectDialog(title, labels);
  if (chosen === null || chosen === undefined) return null;
  const idx = labels.indexOf(chosen);
  return idx >= 0 ? journals[idx] : null;
}

// --- Anlage-Inhalt -----------------------------------------------------------------

// Inhalt eines neuen Eintrags: Journal-Vorlage lesen, analysieren, Dialog-
// Kette erheben und am Perioden-Start füllen; danach die Frontmatter-
// Datums-Properties setzen. relPath dient den {{title}}/{{folder}}-Werten.
// null = Abbruch oder Fehler (Hinweis ist gezeigt), sonst
// { text, cursorOffset } (Offset bereits um die Property-Injektion bereinigt).
async function buildEntryContent(journal, period, relPath) {
  let text = '';
  let cursorOffsets = [];
  if (journal.template) {
    let read;
    try {
      read = await api.templatesRead(journal.template);
    } catch {
      read = null;
    }
    if (!read || !read.ok) {
      // 4T-003456: Der Grund steht dabei, wenn die Vorlage nicht in UTF-8 vorliegt.
      const satz = read?.error === 'keinUtf8' ? 'templates.notUtf8' : 'journal.templateFailed';
      showStatusbarHint(satz, { duration: 3500, error: true });
      return null;
    }
    const analysis = analyzeTemplate(read.content);
    if (!analysis.ok) {
      showTemplateError(analysis.error);
      return null;
    }
    const answers = await collectAnswers(analysis.inputs);
    if (answers === null) return null; // Dialog-Abbruch: keine Datei
    const slash = relPath.lastIndexOf('/');
    const filled = fillTemplate(analysis, {
      // 4T-002347: {{file}} und {{area}} wie in jeder Vorlage.
      ...templateDocumentContext(),
      title: relPath.slice(slash + 1).replace(/\.md$/i, ''),
      folder: slash >= 0 ? relPath.slice(0, slash) : '',
      nowMs: period.startMs,
      // 4T-001057: Namens-Token (MMMM, EEEE …) folgen der Oberflächen-Sprache;
      // der Datums-Kontext bleibt der Perioden-Start des Eintrags.
      locale: intlLocale(),
      clipboard: typeof api.clipboardReadText === 'function' ? api.clipboardReadText() : '',
      answers,
    });
    if (!filled.ok) {
      showTemplateError(filled.error);
      return null;
    }
    text = filled.text;
    cursorOffsets = filled.cursorOffsets;
  }
  const withProps = applyJournalProperties(text, journal, period);
  // Die Property-Injektion ändert nur den Frontmatter-Kopf; Cursor-Ziele im
  // Body verschieben sich um die Längen-Differenz.
  const delta = withProps.length - text.length;
  const cursorOffset =
    cursorOffsets.length > 0
      ? Math.max(0, Math.min(cursorOffsets[0] + delta, withProps.length))
      : null;
  return { text: withProps, cursorOffset };
}

// 4T-001406 (Epic 3E-000244): Nachpflege beim Öffnen. Ein bestehender Eintrag
// bekommt fehlende Journal-Eigenschaften ergänzt; vorhandene bleiben unberührt
// (Architekturentscheidung AE2 des Epics). Der Weg ist bewusst still: Er meldet
// weder Erfolg noch Misserfolg, weil der Anwender einen Eintrag öffnen wollte
// und keine Pflege-Aktion angestoßen hat.
//
// ZWEI Schutz-Bedingungen, beide aus der Vorsicht gegenüber fremden Dateien:
// Erstens ergänzt die Pflege keinen Eintrag, den ein Fenster mit
// ungespeicherten Änderungen hält; sonst schriebe sie unter dem Editor-Stand
// weg. Zweitens läuft sie VOR dem Öffnen, damit der Anwender den fertigen Stand
// sieht.
//
// 4T-002899: Die erste Bedingung prüft der Hauptprozess, weil nur er alle
// Fenster kennt. Die frühere Prüfung hier («in keinem Reiter offen») sah allein
// die Reiter dieses Fensters und entfällt. Das Fenster nennt dem Kanal
// stattdessen seine ungespeichert geänderten Reiter, weil es seinen Stand
// sofort kennt und der Hauptprozess erst rund 0,3 Sekunden nach der Eingabe.
// Ein unverändert offener Eintrag wird ergänzt, und jedes andere Fenster, das
// ihn zeigt, lädt still nach. Dieses Fenster erhält keine Meldung (Merker mit
// seiner Kennung) und lädt einen hier offenen Reiter selbst nach, BEVOR es ihn
// zeigt; eine Eingabe danach trifft so den neuen Stand und keinen Konflikt-Dialog.
async function pflegeEigenschaftenNach(journal, period, relPath, absPath) {
  try {
    if (typeof api.journalsErgaenzeProperties !== 'function') return;
    const ergebnis = await api.journalsErgaenzeProperties(
      relPath,
      journalProperties(journal, period),
      ungespeicherteReiter(),
    );
    if (!ergebnis || !ergebnis.ok || !ergebnis.geaendert || !absPath) return;
    const { reiterFuerPfad } = await import('../tabs/tab-ersetzen.js');
    if (!reiterFuerPfad(absPath)) return;
    const { reloadFile } = await import('../views/pane-render.js');
    await reloadFile(absPath);
  } catch {
    // Die Pflege ist eine Zugabe zum Öffnen; ihr Fehlschlag darf das Öffnen
    // nicht verhindern und den Anwender nicht behelligen.
  }
}

// --- 4T-002738 (Epic 3E-000396): Übertrag offener Aufgaben ----------------------------

// Das Sprung-Ziel der Vorlage ist am Text VOR dem Übertrag gerechnet. Jede
// Einfügung an einer Stelle bis einschließlich des Sprung-Ziels schiebt es um
// ihre Länge nach hinten; spätere Einfügungen lassen es stehen. `einfuegungen`
// ist die Liste { offset, laenge } aus der Antwort des Kanals.
export function verschiebeSprungZiel(cursorOffset, einfuegungen) {
  if (typeof cursorOffset !== 'number' || !Number.isFinite(cursorOffset)) return cursorOffset;
  let summe = 0;
  for (const e of Array.isArray(einfuegungen) ? einfuegungen : []) {
    if (!e || !Number.isFinite(e.offset) || !Number.isFinite(e.laenge)) continue;
    if (e.offset <= cursorOffset) summe += e.laenge;
  }
  return cursorOffset + summe;
}

// Meldung zur Antwort des Kanals: { key, text, error, duration } oder null (keine
// Meldung). `vonHand` unterscheidet den Befehl vom selbsttätigen Übertrag beim
// Anlegen; «kein früherer Eintrag», «nichts offen» und «Aufgaben-Funktionen aus»
// meldet nur der Befehl (V15). Ohne Antwort (Fehler im Aufruf) gilt «fehlgeschlagen».
export function uebertragMeldung(antwort, journal, vonHand) {
  const a = antwort && typeof antwort === 'object' ? antwort : { ok: false };
  const fuelle = (key, werte = {}) => {
    let text = t(key);
    for (const [name, wert] of Object.entries(werte)) {
      text = text.split(`{${name}}`).join(String(wert));
    }
    return text;
  };
  // AUSLEGUNG: Erfolg und die Hinweise mit Handlungs-Aufforderung stehen so
  // lange wie das Ergebnis des Nachtragens (6000), die übrigen wie die
  // bestehenden Journal-Hinweise (3500).
  const meldung = (key, werte, error, duration = 3500) => ({
    key,
    text: fuelle(key, werte),
    error,
    duration,
  });
  if (a.ok === true) {
    if (!(a.anzahl > 0)) return null;
    return meldung('journal.carryOver.done', { count: a.anzahl, entry: a.quelle }, false, 6000);
  }
  switch (a.grund) {
    case 'kein-frueherer-eintrag':
      return vonHand ? meldung('journal.carryOver.noPrevious', {}, false) : null;
    case 'nichts-offen':
      return vonHand ? meldung('journal.carryOver.nothingOpen', { entry: a.quelle }, false) : null;
    case 'erweiterung-aus':
      return vonHand ? meldung('journal.carryOver.tasksOff', {}, true) : null;
    case 'abschnitt-fehlt':
      return meldung(
        'journal.carryOver.sectionMissing',
        { section: (journal && journal.carryOverSection) || '', entry: a.quelle },
        true,
      );
    case 'ungespeichert':
      return meldung('journal.carryOver.unsaved', { entry: a.eintrag }, true, 6000);
    case 'geaendert':
      // 4T-002948: «belegt» und der dritte Zusammenstoß des Schreib-Bausteins
      // bekommen die gemeinsamen Sätze des Speicherns.
      if (a.code === 'busy') return meldung('save.writeBusy', {}, true, 6000);
      if (a.code === 'collision') return meldung('save.writeCollision', {}, true, 6000);
      return meldung('journal.carryOver.changed', {}, true, 6000);
    // 4T-003456: Der genannte Eintrag liegt nicht in UTF-8 vor.
    case 'keinUtf8':
      return meldung('save.notUtf8File', { name: a.eintrag }, true, 8000);
    case 'zu-gross':
      return meldung('journal.carryOver.tooLarge', {}, true);
    case 'zu-viele-dateien':
      return meldung('journal.carryOver.tooManyFiles', {}, true);
    case 'schreibfehler':
      // 4T-002948: Das Ziel blieb nach dem Fehler an der Quelle stehen; die
      // Aufgaben stehen in beiden Einträgen. Trug es vor der Rücknahme einen
      // fremden Stand, sagt der Satz das; sonst scheiterte die Rücknahme selbst,
      // oder der Stand des Ziels war danach nicht lesbar. Ist das Ziel
      // verschwunden, fehlt `zielZurueck`, und es gilt der allgemeine Satz.
      if (a.zielFremdGeaendert === true) {
        return meldung('journal.carryOver.targetKept', {}, true, 8000);
      }
      if (a.zielZurueck === false) {
        return meldung('journal.carryOver.targetNotReverted', {}, true, 8000);
      }
      return meldung('journal.carryOver.failed', {}, true);
    default:
      return meldung('journal.carryOver.failed', {}, true);
  }
}

// Absolute Pfade aller ungespeichert geänderten Reiter DIESES Fensters, über
// alle Spalten, aktive wie inaktive Reiter. Das Fenster kennt seinen Stand
// sofort, der Hauptprozess erst rund 0,3 Sekunden nach der Eingabe (V8).
function ungespeicherteReiter() {
  const pfade = [];
  for (const pane of state.panes || []) {
    for (const tab of (pane && pane.tabs) || []) {
      if (tab && tab.path && tab.dirty && !pfade.includes(tab.path)) pfade.push(tab.path);
    }
  }
  return pfade;
}

// Ruft den Kanal des Übertrags und zeigt die Meldung. Wirft nie: Ein Fehler wird
// zur Antwort «fehlgeschlagen», damit der Aufrufer weiterarbeiten kann.
async function uebertrageUndMelde(journal, periodStartMs, vonHand) {
  let antwort;
  try {
    antwort = await api.journalsUebertrageAufgaben(
      journal.id,
      periodStartMs,
      ungespeicherteReiter(),
    );
  } catch {
    antwort = null;
  }
  try {
    const m = uebertragMeldung(antwort, journal, vonHand);
    if (m) showStatusbarHint(m.key, { duration: m.duration, error: m.error, text: m.text });
  } catch {
    // Die Meldung ist eine Zugabe; ihr Fehlschlag ändert am Ergebnis nichts.
  }
  return antwort && typeof antwort === 'object' ? antwort : { ok: false };
}

// Selbsttätiger Übertrag beim Anlegen (V13, J1 = A): Schalter des Journals an,
// Erweiterung «Journale» aktiv und der Eintrag gehört zur laufenden Periode.
function uebertraegtBeimAnlegen(journal, period) {
  if (journal.carryOverAuto !== true || !isExtensionActive('journals')) return false;
  const laufend = periodOf(Date.now(), journal.granularity);
  return !!laufend && laufend.startMs === period.startMs;
}

// --- Der gemeinsame Öffnen-/Anlage-Pfad ----------------------------------------------

// Öffnet den Eintrag eines Journals für eine Periode bzw. legt ihn an.
// Liefert true, wenn ein Tab geöffnet wurde. Alle Journal-Einstiege
// (Kommandos, Kalender-Klick, Navigations-Block) laufen hier durch.
// 4T-000631 (Epic 3E-000102): inheritGroup setzen NUR die Dokument-Klick-
// Aufrufer (Navigations-Block); Kalender-Panel und Kommandos bleiben
// ungruppiert — ein Flag am Wrapper selbst würde sie falsch eingruppieren.
// 4T-001311 (Epic 3E-000235): `imSelbenReiter` zeigt den Eintrag im Reiter von
// `quellPfad`, statt einen weiteren zu oeffnen — das Blaettern mit den Pfeilen
// des Navigations-Blocks. Ohne einen passenden Quell-Reiter (etwa aus einer
// Vorschau-Flaeche heraus) faellt der Weg auf das gewohnte Oeffnen zurueck.
export async function openJournalEntry(
  journal,
  period,
  { inheritGroup = false, imSelbenReiter = false, quellPfad = null, ohneUebertrag = false } = {},
) {
  // Zeigt den Eintrag: im vorhandenen Reiter oder in einem neuen. Liefert
  // false, wenn der Nutzer den Wechsel abgebrochen hat.
  const zeige = async (pfad) => {
    if (imSelbenReiter) {
      const { ersetzeTabDurchDatei, reiterFuerPfad } = await import('../tabs/tab-ersetzen.js');
      const stelle = reiterFuerPfad(quellPfad);
      if (stelle) return await ersetzeTabDurchDatei(stelle.paneIdx, stelle.tabIdx, pfad);
    }
    await openInPane(state.activePaneIndex, [pfad], { inheritGroup });
    return true;
  };
  if (!period || !periodAllowed(journal, period)) {
    showStatusbarHint('journal.outOfRange', { duration: 3500, error: true });
    return false;
  }
  const resolved = resolveEntryPath(journal, period);
  if (!resolved.ok) {
    showStatusbarHint('journal.badPattern', { duration: 3500, error: true });
    return false;
  }
  let stat;
  try {
    stat = await api.journalsStatEntry(resolved.relPath);
  } catch {
    stat = null;
  }
  if (!stat || !stat.ok) {
    showStatusbarHint('journal.createFailed', { duration: 3500, error: true });
    return false;
  }
  if (stat.exists) {
    await pflegeEigenschaftenNach(journal, period, resolved.relPath, stat.path);
    return await zeige(stat.path);
  }
  const content = await buildEntryContent(journal, period, resolved.relPath);
  if (content === null) return false;
  let created;
  try {
    created = await api.journalsCreateEntry(resolved.relPath, content.text);
  } catch {
    created = null;
  }
  if (!created || !created.ok) {
    // 4T-002949: fehlt das Recht «Definition ändern», steht der Grund da.
    const recht = grundDesEingriffs(created);
    if (recht) showStatusbarHint(null, { text: recht, duration: 4000, error: true });
    else showStatusbarHint('journal.createFailed', { duration: 3500, error: true });
    return false;
  }
  // 4T-002738 (Epic 3E-000396): Übertrag offener Aufgaben VOR dem Zeigen, damit
  // der Anwender den fertigen Eintrag sieht. Nur bei wirklich neu entstandener
  // Datei; `ohneUebertrag` setzt der Befehl von Hand, der danach selbst überträgt.
  // Eine Ablehnung oder ein Fehler des Kanals verhindert das Öffnen nie.
  let cursorOffset = content.cursorOffset;
  if (!created.existed && !ohneUebertrag && uebertraegtBeimAnlegen(journal, period)) {
    const antwort = await uebertrageUndMelde(journal, period.startMs, false);
    if (antwort.ok === true)
      cursorOffset = verschiebeSprungZiel(cursorOffset, antwort.einfuegungen);
  }
  if (!(await zeige(created.path))) return false;
  // Race (existed): Datei war inzwischen da — nur öffnen, kein Cursor-Sprung.
  if (!created.existed && cursorOffset !== null) {
    jumpToOffsetInActiveTab(cursorOffset);
  }
  return true;
}

// 4T-002738 (Epic 3E-000396): Befehl «Offene Aufgaben in den aktuellen
// Journal-Eintrag übertragen» (V14). Auswahl unter allen Journalen (J2 = A),
// Eintrag der laufenden Periode öffnen oder anlegen, dabei ohne selbsttätigen
// Übertrag, dann übertragen; arbeitet unabhängig vom Schalter (J1 = A).
export async function uebertrageOffeneAufgaben() {
  const config = await journalsConfigOrHint();
  if (!config) return;
  const journal = await pickJournal(config.journals, t('journal.pick.title'));
  if (!journal) return;
  const period = periodOf(Date.now(), journal.granularity);
  if (!(await openJournalEntry(journal, period, { ohneUebertrag: true }))) return;
  await uebertrageUndMelde(journal, period.startMs, true);
}

// --- 4T-001407 (Epic 3E-000244): Massen-Nachpflege eines ganzen Journals ------------

// „Journal-Eigenschaften nachtragen": alle vorhandenen Einträge EINES Journals
// auf den vollständigen Eigenschaften-Satz bringen. Der Ablauf ist dreistufig —
// Journal wählen, Vorschau mit Zahlen bestätigen, ausführen und melden —, weil
// der Lauf viele Dateien des Anwenders auf einmal ändert und nicht
// zurückgenommen werden kann. Es gilt dieselbe Ergänzungs-Regel wie beim Öffnen
// (AE2 des Epics): vorhandene Werte bleiben stehen.
export async function trageJournalEigenschaftenNach() {
  const config = await journalsConfigOrHint();
  if (!config) return;
  if (config.journals.length === 0) {
    showStatusbarHint('journal.noJournals', { duration: 3500, error: true });
    return;
  }
  const journal = await pickJournal(config.journals, t('journal.nachtragen.pick'));
  if (!journal) return;

  // Schritt 1: den Datei-Bestand unter dem statischen Ordner-Präfix holen und
  // den Perioden des Journals zuordnen. Fremde Dateien im selben Ordner bleiben
  // dabei liegen und zählen nicht mit.
  let scan;
  try {
    scan = await api.journalsScanEintraege(ordnerPraefix(journal));
  } catch {
    scan = null;
  }
  if (!scan || !scan.ok) {
    showStatusbarHint('journal.nachtragen.failed', { duration: 3500, error: true });
    return;
  }
  const { treffer } = ordneEintraegeZu(journal, scan.relPaths);
  if (treffer.length === 0) {
    showStatusbarHint('journal.nachtragen.keine', { duration: 3500 });
    return;
  }
  const eintraege = treffer.map((t2) => ({
    relPath: t2.relPath,
    properties: journalProperties(journal, t2.period),
  }));

  // Schritt 2: Vorschau und Bestätigung. Die Zahl der wirklich zu ändernden
  // Einträge steht erst nach dem Lesen fest; genannt wird deshalb die Zahl der
  // geprüften Einträge und, als Obergrenze, dieselbe Zahl als „zu ändern".
  let bestaetigt;
  try {
    bestaetigt = await api.journalsConfirmNachtragen({
      journal: journal.name || journal.id,
      geprueft: eintraege.length,
      zuAendern: eintraege.length,
    });
  } catch {
    bestaetigt = false;
  }
  if (!bestaetigt) return;

  // Schritt 3: ausführen und das Ergebnis melden.
  let ergebnis;
  try {
    // 4T-002899: samt den ungespeichert geänderten Reitern dieses Fensters.
    ergebnis = await api.journalsErgaenzePropertiesBatch(eintraege, ungespeicherteReiter());
  } catch {
    ergebnis = null;
  }
  if (!ergebnis || !ergebnis.ok) {
    showStatusbarHint('journal.nachtragen.failed', { duration: 3500, error: true });
    return;
  }
  // showStatusbarHint kennt keine Platzhalter, aber einen fertigen Text; die
  // Ersetzung läuft deshalb hier.
  const meldung = t('journal.nachtragen.fertig')
    .replace('{geaendert}', String(ergebnis.geaendert))
    .replace('{unveraendert}', String(ergebnis.unveraendert))
    .replace('{fehler}', String(ergebnis.fehler));
  const text = [
    meldung,
    ...ungespeichertSaetze(ergebnis.ungespeichert),
    ...abweisungsSaetze(ergebnis.abgewiesen),
    ...keinUtf8Saetze(ergebnis.keinUtf8),
  ].join(' ');
  showStatusbarHint('journal.nachtragen.fertig', {
    duration: 6000,
    error: ergebnis.fehler > 0,
    text,
  });
}

// 4T-002899: Einträge, die ein Fenster mit ungespeicherten Änderungen hält, hat
// der Lauf nicht geändert. Sie bekommen einen eigenen Satz mit ihrer Zahl und
// zählen nicht zu «übersprungen»: Die Meldung gälte sonst als Fehler, und der
// Anwender erführe den Grund nicht. Ohne solche Einträge entfällt der Satz.
export function ungespeichertSaetze(ungespeichert) {
  const anzahl = Array.isArray(ungespeichert) ? ungespeichert.length : 0;
  if (anzahl === 0) return [];
  const vorlage = t(
    anzahl === 1
      ? 'journal.nachtragen.ungespeichert.one'
      : 'journal.nachtragen.ungespeichert.other',
  );
  return [vorlage.replace('{anzahl}', String(anzahl))];
}

// 4T-002879 (Festlegung 3 aus 4T-002906): Das Ergebnis nennt die Dateien, die
// der Definitions-Schutz abgewiesen hat, mit dem Satz des Speicherns (Rolle und
// Tabelle) und dem Pfad im Bereich; höchstens drei, damit die Statusleiste
// lesbar bleibt. Die Zahl aller übersprungenen steht schon in der Meldung.
export function abweisungsSaetze(abgewiesen) {
  if (!Array.isArray(abgewiesen)) return [];
  return abgewiesen
    .slice(0, 3)
    .map((eintrag) => `${abweisungsText(eintrag.urteil || {}, t)} (${eintrag.relPath})`);
}

// 4T-003456 (Story 4S-001314, AK5): Ein Eintrag, der nicht in UTF-8 vorliegt,
// bleibt unverändert und wird genannt; wie oben höchstens drei.
export function keinUtf8Saetze(pfade) {
  if (!Array.isArray(pfade)) return [];
  return pfade.slice(0, 3).map((pfad) => t('save.notUtf8File').replace('{name}', () => pfad));
}

// --- Kommandos ---------------------------------------------------------------------

// „Heutiger Journal-Eintrag": Tages-Journale des Bereichs; bei mehreren
// Auswahl-Popup (Task-Vorgabe).
export async function openTodayJournalEntry() {
  const config = await journalsConfigOrHint();
  if (!config) return;
  const dayJournals = config.journals.filter((j) => j.granularity === 'day');
  if (dayJournals.length === 0) {
    showStatusbarHint('journal.noDayJournals', { duration: 3500, error: true });
    return;
  }
  const journal = await pickJournal(dayJournals, t('journal.pick.title'));
  if (!journal) return;
  await openJournalEntry(journal, periodOf(Date.now(), 'day'));
}

// 4T-001958 (Epic 3E-000319): Die Tages-Journale des Bereichs, still
// abgefragt — ohne Bereich, ohne Journal oder bei einem Lesefehler eine leere
// Liste und **kein** Hinweis. Die Kanban-Tafel fragt damit bei jedem Zeichnen,
// ob ihr Datum auf eine Tagesnotiz verweisen kann; ein Hinweis bei jeder
// Zeichnung wäre ein Fehlalarm. Dieselbe stille Abfrage wie im Kalender-Panel
// (`openForGranularity`); `journalsConfigOrHint` bleibt für die Kommandos,
// die ihren Hinweis brauchen, unverändert.
export async function tagesJournaleStill() {
  // 4T-002893 (Epic 3E-000454): Im Aus-Zustand der Erweiterung gibt es keine
  // Tagesnotiz; das Karten-Datum bleibt Text, und der Weg legt nichts an.
  if (!isExtensionActive('journals')) return [];
  let result;
  try {
    result = await api.journalsGetConfig();
  } catch {
    result = null;
  }
  const config = result && result.ok && result.hasArea ? result.config : null;
  const journale = config && Array.isArray(config.journals) ? config.journals : [];
  return journale.filter((j) => j.granularity === 'day');
}

// 4T-001958: Der Journal-Eintrag eines Kalendertags (`YYYY-MM-DD`), der Weg des
// Karten-Datums der Kanban-Tafel. Nach dem Vorbild des Tages-Klicks im
// Kalender-Panel: stille Abfrage, bei mehreren Tages-Journalen die Auswahl,
// dann der gemeinsame Öffnen-/Anlage-Pfad. Ohne Tages-Journal geschieht still
// nichts — die Tafel bietet den Klick dann gar nicht erst an.
export async function oeffneTagesnotiz(datum) {
  const dateMs = isoDateToMs(String(datum || '').trim());
  if (dateMs === null) return false;
  const journale = await tagesJournaleStill();
  if (journale.length === 0) return false;
  const journal = await pickJournal(journale, t('journal.pick.title'));
  if (!journal) return false;
  return await openJournalEntry(journal, periodOf(dateMs, 'day'));
}

// „Journal-Eintrag für Datum…": Datums-Dialog (ISO-Form), dann Journal-
// Auswahl über alle Journale des Bereichs; die Periode ist die des
// gewählten Datums in der Granularität des Journals.
export async function openJournalEntryForDate() {
  const config = await journalsConfigOrHint();
  if (!config) return;
  const value = await showNameInputDialog({
    title: t('journal.datePicker.title'),
    description: t('journal.datePicker.description'),
    initialValue: msToIsoDate(Date.now()),
    okLabel: t('dialog.ok'),
    validate: (v) =>
      isoDateToMs(String(v || '').trim()) === null ? 'journal.datePicker.invalid' : null,
  });
  if (!value) return;
  const dateMs = isoDateToMs(String(value).trim());
  if (dateMs === null) return;
  const journal = await pickJournal(config.journals, t('journal.pick.title'));
  if (!journal) return;
  await openJournalEntry(journal, periodOf(dateMs, journal.granularity));
}
