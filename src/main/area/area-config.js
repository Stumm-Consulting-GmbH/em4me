// Konfigurations-Sektionen der Bereichsdatei (Area_Settings.mdda): die neun
// strukturgleichen Leser samt der beiden Aufloeser fuer Anlagen und Vorlagen,
// dazu die Schreib-Wege der Start-Seite, der Bereichs-Verknuepfungen,
// (seit 4T-001588) der Kalender-Systeme und (seit 4T-001758) der
// Datenbank-Anzeige.
//
// Auszug aus main.js, 4T-000998 (Epic 3E-000196). Alle Leser teilen denselben
// Migrations-Lese-Pfad (readAreaSettingsRaw zieht eine vorhandene Alt-Datei
// .mddb still auf .mdda) und dieselbe Fehler-Regel: eine fehlende oder defekte
// Bereichsdatei wirkt wie "nicht konfiguriert" und wird nie ueberschrieben.
//
// Eigener Zustand: keiner. Die Factory-Form traegt die Naehte nach main.js.
// Die Bausteine aus src/main/documents/ (Container-Format, Selbst-Schreib-
// Merker, Anlagen- und Vorlagen-Kern) kommen bewusst als Deps und nicht per
// Require: documents/ importiert seinerseits aus area/ (templates.js ->
// area-path.js), und ein Require hier ergaebe einen Ordner-Zyklus
// (Entwicklungsrichtlinien §1).
//
// 4T-002946 (Weg W17): Dazu kommt der eine Schreiber der Bereichsdatei
// (`aendereBereichsEinstellungen`), über den alle zwölf Schreibstellen gehen,
// und der Platz für Vorgänge mit mehreren Schreibvorgängen
// (`imPlatzDerBereichsdatei`). Zwei Module aus documents/ kommen dafür per
// Require: die Schreib-Reihe und allein der Dateiname aus mdd-store.js. Beide
// importieren nichts aus area/, ein Datei-Zyklus entsteht nicht.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
// 4T-002946 (Weg W17): Die Schreib-Reihe statt des Ersetzens ohne Vergleich.
// schreib-reihe.js importiert nichts aus area/; kein Ordner-Zyklus.
const { imPlatz, mitErneutemVersuch, ersetzeVerglichen } = require('../documents/schreib-reihe');
// 4T-002946: allein der Dateiname für den Platz eines Vorgangs, der mehrere
// Schreibvorgänge klammert (imPlatzDerBereichsdatei). mdd-store.js importiert
// nichts aus area/; kein Datei-Zyklus (Vorbild calendar-epoch-scan.js).
const { MDDA_FILENAME } = require('../documents/mdd-store');
const { readAreaSettingsRaw } = require('./area-migration');
// 4T-001364 (Epic 3E-000171): Bereichs-Grenze der Start-Seiten-Aufloesung.
// area-path.js ist ein Blatt ohne Rueckimport aus area/ — kein Ordner-Zyklus.
const { isInsideArea } = require('./area-path');
// 4T-001450 (Epic 3E-000190): Verknuepfungs-Modell der Bereiche. area-links.js
// ist wie area-path.js ein Blatt ohne Rueckimport — kein Ordner-Zyklus.
const { normalizeAreaLinks } = require('./area-links');
// 4T-001588 (Epic 3E-000160): Normalisierung und Persistenz-Form der
// Kalender-Sektion fuer den hierher gezogenen Schreiber. shared/ importiert
// nicht aus area/ — kein Ordner-Zyklus.
const {
  normalizeCalendarConfig,
  configForPersist,
} = require('../../shared/calendar/calendar-config');
// 4T-002361 (Epic 3E-000371): Unbekannte Inhalte der Kalender-Sektion beim
// Schreiben durchreichen. Blatt in shared/ ohne Rueckimport — kein Zyklus.
const { unbekannteDurchreichen } = require('../../shared/calendar/calendar-passthrough');
const { abschnittSetzen } = require('../../shared/unbekannte-durchreichen');
// 4T-001457 (Epic 3E-000190): Aus-Zustand der Erweiterung area-links.
const { isExtensionEnabled } = require('../../shared/extensions/extensions-core');
// 4T-001787 (Epic 3E-000255, E9): Vorgabe und Gültigkeits-Regel des
// Sperr-Ordner-Namens. Die Regel liegt prozess-neutral daneben, weil die
// Eingabe-Prüfung der Einstellung dieselbe braucht.
// 4T-001795 (Epic 3E-000255, E9): dazu der Vorgabe-Name und die Regel selbst,
// weil der Schreibweg den gesetzten Namen gegen sie halten muss.
const {
  DEFAULT_LOCK_FOLDER_NAME,
  pruefeSperrOrdnerName,
  wirksamerSperrOrdnerName,
} = require('../../shared/database/lock-folder-name');

/**
 * Baut die Leser und Aufloeser der Bereichs-Konfiguration.
 *
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {() => object|null} deps.getStore Settings-Store (erst nach loadStore da).
 * @param {(win: object) => object|null} deps.areaOfWindow Bereichs-Bindung eines Fensters.
 * @param {Function} deps.markSelfWriting Eigenen Schreibvorgang merken.
 * @param {object} deps.mddStore Container-Format der Markdown-Data-Dateien.
 * @param {object} deps.attachmentPath Ablage-Kern der Anlagen.
 * @param {Function} deps.resolveTemplatesConfig Aufloesung der Vorlagen-Konfiguration.
 * @returns {object} Die Zugriffs-Funktionen der Bereichs-Konfiguration unter
 *   ihren bisherigen Namen.
 */
function createAreaConfig(deps) {
  const { getStore, areaOfWindow, markSelfWriting, mddStore, attachmentPath } = deps;
  const { resolveTemplatesConfig, normalizeTemplatesConfig } = deps;
  // 4T-002946 (Weg W17): der eine Schreiber der Bereichsdatei, gebaut mit den
  // Nähten der Fabrik; Vertrag im Kommentar an erzeugeBereichsEinstellungsSchreiber.
  const aendereBereichsEinstellungen = erzeugeBereichsEinstellungsSchreiber({
    mddStore,
    markSelfWriting,
  });

  // 4T-000332: Bereichs-Default aus der Bereichsdatei Area_Settings.mdda im
  // Bereichs-Wurzelordner. undefined = kein Default gesetzt (erben); eine
  // defekte Bereichsdatei wirkt wie nicht gesetzt (und wird nie ueberschrieben,
  // der Schreib-Pfad in history:setAreaDefault lehnt dann ab). 4T-000352 (Epic
  // 3E-000064): das Lesen migriert eine vorhandene Alt-Datei .mddb still auf .mdda.
  async function readAreaHistoryDefault(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return undefined;
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return undefined;
    const value = parsed.container.settings.history;
    return typeof value === 'boolean' ? value : undefined;
  }

  // 4T-000424 (Epic 3E-000080): templates-Sektion der Bereichsdatei lesen.
  // undefined = keine Sektion oder Bereichsdatei fehlt/ist defekt (wirkt wie
  // nicht konfiguriert; die Normalisierung uebernimmt resolveTemplatesConfig).
  // Das Lesen laeuft ueber denselben Migrations-Pfad wie der Historien-Default.
  async function readAreaTemplatesConfig(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return undefined;
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return undefined;
    return parsed.container.settings.templates;
  }

  // 4T-000787 (Epic 3E-000125): attachments-Sektion der Bereichsdatei lesen.
  // undefined = keine Sektion oder Bereichsdatei fehlt/ist defekt; das wirkt wie
  // "Wie allgemein" und faellt damit auf die globale Einstellung zurueck.
  // Gleicher Migrations-Lese-Pfad wie templates-Sektion und Historien-Default.
  async function readAreaAttachmentsConfig(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return undefined;
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return undefined;
    return parsed.container.settings.attachments;
  }

  // 4T-000787: wirksame Anlagen-Konfiguration eines Fensters. Die Bereichs-Sektion
  // uebersteuert die globale; fehlt sie oder traegt sie keine Form, gilt die
  // globale ("Wie allgemein"). Der zentrale Bereichs-Ordner ist nur mit
  // gebundenem Bereich sinnvoll und wird ohne ihn verworfen, damit eine aus einem
  // anderen Fenster stammende Einstellung hier nicht ins Leere laeuft.
  async function resolveAttachmentsConfig(area) {
    const store = getStore();
    const global = {
      form: store ? store.get('attachments.form') : null,
      ordnername: store ? store.get('attachments.folder') : null,
    };
    let wirksam = global;
    if (area) {
      const bereich = await readAreaAttachmentsConfig(area.rootPath);
      if (bereich && typeof bereich.form === 'string' && bereich.form !== '') {
        wirksam = { form: bereich.form, ordnername: bereich.ordnername || global.ordnername };
      }
    }
    const normalisiert = attachmentPath.normalisiereAnlagenKonfig(wirksam);
    if (!area && normalisiert.form === 'bereich') {
      return { form: attachmentPath.STANDARD_FORM, ordnername: normalisiert.ordnername };
    }
    return normalisiert;
  }

  // 4T-000787 (Epic 3E-000125): Dateiname einer mitgebrachten Anlage. Der Renderer
  // darf den Namen vorgeben (File.name der Zwischenablage bzw. des Ziehens);
  // faellt er aus, dient der Basisname des Quell-Pfads als Rueckfall. Liefert
  // null, wenn beides unbrauchbar ist — dann erzeugt der Aufrufer einen Namen.
  function bereinigterQuellName(vorschlag, quellPfad) {
    return (
      attachmentPath.bereinigeDateinamen(vorschlag) ||
      attachmentPath.bereinigeDateinamen(quellPfad) ||
      null
    );
  }

  // 4T-000431 (Epic 3E-000081): journals-Sektion der Bereichsdatei lesen.
  // undefined = keine Sektion oder Bereichsdatei fehlt/ist defekt (wirkt wie
  // nicht konfiguriert; die Normalisierung uebernimmt normalizeJournalsConfig).
  // Gleicher Migrations-Lese-Pfad wie Historien-Default und templates-Sektion;
  // eine defekte Bereichsdatei setzt nur die Journal-Funktion aus.
  async function readAreaJournalsConfig(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return undefined;
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return undefined;
    return parsed.container.settings.journals;
  }

  // 4T-000446 (Epic 3E-000083): propertyProfiles-Sektion der Bereichsdatei lesen.
  // undefined = keine Sektion oder Bereichsdatei fehlt/ist defekt (wirkt wie
  // nicht konfiguriert; die Normalisierung übernimmt normalizeProfilesConfig).
  // Gleicher Migrations-Lese-Pfad wie Historien-Default und templates-Sektion;
  // eine defekte Bereichsdatei setzt nur die Profil-Funktion aus.
  async function readAreaProfilesConfig(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return undefined;
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return undefined;
    return parsed.container.settings.propertyProfiles;
  }

  // 4T-000543 (Epic 3E-000097): calendarSystems-Sektion der Bereichsdatei lesen.
  // undefined = keine Sektion oder Bereichsdatei fehlt/ist defekt (wirkt wie
  // nicht konfiguriert; die Normalisierung uebernimmt normalizeCalendarConfig).
  // Gleicher Migrations-Lese-Pfad wie Historien-Default und templates-Sektion;
  // eine defekte Bereichsdatei setzt nur die Kalender-Funktion aus.
  async function readAreaCalendarConfig(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return undefined;
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return undefined;
    return parsed.container.settings.calendarSystems;
  }

  // 4T-001588 (Epic 3E-000160): calendarSystems-Sektion SCHREIBEN. Der Rumpf
  // ist unveraendert aus dem Handler calendar:setAreaConfig hierher gewandert
  // (src/main/ipc/area-features.js:85-121) und hat seither zwei Aufrufer: jenen
  // Handler und das Einlesen einer Austausch-Datei, das im Hauptprozess
  // schreibt. Ein zweiter Schreibweg fuer dieselbe Sektion waere ein
  // Doppel-Mechanismus ohne gemeinsame Heimat; die Zusicherung des Tasks lautet
  // ausdruecklich "kein zweiter Schreibweg".
  //
  // Muster der Schwester-Schreiber eine Ebene tiefer (writeAreaStartPage,
  // writeAreaLinks): Die Bereichsdatei entsteht erst beim ersten tatsaechlichen
  // Setzen, eine defekte Bereichsdatei wird nie ueberschrieben, und unbekannte
  // Sektionen ueberleben, weil der ganze Container gelesen und
  // zurueckgeschrieben wird. Die Meldung an die Fenster bleibt beim Aufrufer:
  // Der Handler kennt seinen Bereich, dieses Modul kennt keine Fenster.
  //
  // 4T-000747: Abgeleitete Zeitrechnungen bleiben in ihrer kurzen Form
  // erhalten; die aufgeloeste Abschrift wuerde die Verbindung zum Bezug kappen.
  // Eigenstaendige Kalender werden weiter normalisiert abgelegt.
  //
  // 4T-002946 (Weg W17): Lesen, Vergleichen und Schreiben über den einen
  // Schreiber; hier steht nur noch die Änderung am übergebenen Behälter.
  async function writeAreaCalendarConfig(rootPath, config) {
    try {
      const normalized = normalizeCalendarConfig(config);
      const ergebnis = await aendereBereichsEinstellungen(rootPath, (container, { neu }) => {
        // 4T-002361: Was diese Fassung im alten Stand nicht darstellt (Zeitrechnung
        // oder Feld einer neueren Fassung), hat die Oberfläche nie gesehen; es
        // bleibt deshalb stehen, statt mit der Sektion still ersetzt zu werden.
        const persistable = unbekannteDurchreichen(
          container.settings.calendarSystems,
          configForPersist(config, normalized),
        );
        if (persistable) container.settings.calendarSystems = persistable;
        else delete container.settings.calendarSystems;
        if (neu && !normalized) return null; // nichts gesetzt und keine Datei: nichts anzulegen
        return container;
      });
      if (!ergebnis.ok) return ergebnis;
      return { ok: true, config: ergebnis.geschrieben ? normalized : null };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  // 4T-000625 (Epic 3E-000119): sidebarLayouts-Sektion der Bereichsdatei lesen
  // (Bereichs-Varianten der Sidebar). undefined = keine Sektion oder
  // Bereichsdatei fehlt/ist defekt (wirkt wie keine Bereichs-Varianten);
  // die Normalisierung übernimmt normalizeSidebarVariantList.
  async function readAreaSidebarVariantsConfig(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return undefined;
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return undefined;
    return parsed.container.settings.sidebarLayouts;
  }

  // 4T-000611 (Epic 3E-000115): bookmarks-Sektion der Bereichsdatei lesen
  // (Bereichs-Lesezeichen). undefined = keine Sektion oder Bereichsdatei
  // fehlt/ist defekt (wirkt wie keine Bereichs-Lesezeichen); die
  // Sanitisierung uebernimmt normalizeBookmarksTree. Gleicher Migrations-
  // Lese-Pfad wie die uebrigen Sektionen.
  async function readAreaBookmarksConfig(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return undefined;
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return undefined;
    return parsed.container.settings.bookmarks;
  }

  // 4T-001364 (Epic 3E-000171): startPage-Sektion der Bereichsdatei lesen
  // (Start-Seite des Bereichs). undefined = keine Sektion oder Bereichsdatei
  // fehlt/ist defekt (wirkt wie keine Start-Seite). Gleicher Migrations-Lese-
  // Pfad wie die uebrigen Sektionen.
  //
  // Der Wert ist ein WURZEL-RELATIVER Pfad, kein absoluter: Die Bereichsdatei
  // wandert mit dem Ordner, ein absoluter Pfad ueberlebte den Umzug des
  // Bereichs nicht (Invariante I2 der Ablage-Regel; Entscheidung in 4T-001363,
  // gleiche Ueberlegung wie bei den wurzel-relativen Schluesseln des
  // Bereichs-Index-Cache). Nicht-String-Werte wirken wie nicht gesetzt.
  async function readAreaStartPage(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return undefined;
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return undefined;
    const value = parsed.container.settings.startPage;
    return typeof value === 'string' && value ? value : undefined;
  }

  // 4T-001364: Start-Seite eines Bereichs als absoluten Pfad aufloesen, aber nur
  // wenn sie noch existiert und innerhalb der Bereichs-Grenze liegt. null =
  // keine Festlegung; { path, missing: true } = Festlegung zeigt ins Leere.
  //
  // Die Unterscheidung traegt die Entscheidung aus 4T-001363: Eine ungueltige
  // Festlegung darf das Oeffnen NIE verhindern, der Anwender wird nur
  // hingewiesen. Deshalb liefert der Aufloeser den Fehlerfall als Wert und
  // wirft nicht.
  async function resolveAreaStartPage(rootPath) {
    const relative = await readAreaStartPage(rootPath);
    if (relative === undefined) return null;
    const absolute = path.resolve(rootPath, relative);
    // Bereichs-Grenze: eine Festlegung, die aus dem Bereich hinauszeigt, gilt
    // als ungueltig (harte Bereichsgrenzen, 4S-000252).
    if (!isInsideArea(rootPath, absolute)) return { path: absolute, missing: true };
    try {
      const stat = await fs.stat(absolute);
      if (!stat.isFile()) return { path: absolute, missing: true };
    } catch {
      return { path: absolute, missing: true };
    }
    return { path: absolute, missing: false };
  }

  // 4T-001364: Start-Seiten-Festlegung schreiben oder entfernen (relative = null).
  // Erwartet einen bereits wurzel-relativen Pfad mit POSIX-Trennern.
  //
  // Muster history:setAreaDefault: Die Bereichsdatei entsteht erst beim ersten
  // tatsaechlichen Setzen, eine defekte Bereichsdatei wird nie ueberschrieben.
  // Die Funktion liegt hier und nicht im IPC-Handler, weil sie zwei Aufrufer
  // hat — das Setzen durch den Anwender und die Nachfuehrung beim Umbenennen.
  //
  // 4T-002946 (Weg W17): über den einen Schreiber; ein Fehlschlag außer der
  // defekten Datei wird wie bisher geworfen (wirfOderDefekt).
  async function writeAreaStartPage(rootPath, relative) {
    const ergebnis = await aendereBereichsEinstellungen(rootPath, (container, { neu }) => {
      if (relative) container.settings.startPage = relative;
      else delete container.settings.startPage;
      if (neu && !relative) return null; // nichts anzulegen
      return container;
    });
    if (!ergebnis.ok) return wirfOderDefekt(ergebnis);
    return { ok: true };
  }

  // 4T-001364: absoluten Pfad in die gespeicherte Form bringen (wurzel-relativ,
  // POSIX-Trenner). Liefert null, wenn der Pfad ausserhalb des Bereichs liegt.
  function startPageRelative(rootPath, absolutePath) {
    const absolute = path.resolve(absolutePath);
    if (!isInsideArea(rootPath, absolute)) return null;
    return path.relative(rootPath, absolute).split(path.sep).join('/');
  }

  // 4T-001758 (Epic 3E-000253): database-Sektion der Bereichsdatei lesen. Sie
  // traegt heute genau eine Angabe, den Schalter «Uebersicht beim Oeffnen des
  // Bereichs zeigen». undefined = keine Sektion oder Bereichsdatei fehlt/ist
  // defekt; das wirkt wie «nicht gesetzt» und damit wie «nicht zeigen».
  // Gleicher Migrations-Lese-Pfad wie die uebrigen Sektionen.
  //
  // **Die Bereichs-ART steht hier bewusst NICHT.** Ob ein Bereich eine
  // Datenbank fuehrt, sagt allein der Steckbrief im Bestand (Entscheidung des
  // Product Owners vom 2026-09-15); eine zweite Erklaerung in der Bereichsdatei
  // koennte ihm widersprechen. Diese Sektion traegt nur, was der Anwender
  // ueber die ANZEIGE entscheidet.
  async function readAreaDatabaseConfig(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return undefined;
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return undefined;
    return parsed.container.settings.database;
  }

  // 4T-001758: Datenbank-Sektion schreiben. Muster writeAreaStartPage: Die
  // Bereichsdatei entsteht erst beim ersten tatsaechlichen Setzen, eine defekte
  // wird nie ueberschrieben, unbekannte Sektionen ueberleben (der ganze
  // Container wird gelesen und zurueckgeschrieben), und der Vorgabewert
  // entfernt die Sektion, statt sie als leeres Feld stehen zu lassen.
  //
  // 4T-001787 (Epic 3E-000255, E9): **Der eingestellte Name des Sperr-Ordners
  // überlebt das Zurückschreiben der übrigen Angaben.** Die Sektion wird hier
  // aus ihren Feldern neu gebildet, und die heutige Oberfläche schickt allein
  // den Anzeige-Schalter; ohne diese Bewahrung setzte jedes Umschalten der
  // Anzeige den Ordnernamen zurück, und die laufenden Sperren lägen danach in
  // einem Ordner, den niemand mehr sucht. Der wirksame Name wird dabei **nicht**
  // geschrieben: Die Vorgabe bleibt abwesend, statt sich als Angabe in die
  // Bereichsdatei zu setzen.
  //
  // 4T-001795 (Epic 3E-000255, Bauplan N4): **Gesetzt** wird der Name allein
  // über den ausdruecklichen dritten Parameter und niemals ueber ein Feld im
  // Konfigurations-Objekt. Der Grund ist die Umbenennung: Der Ordner und die
  // Angabe gehoeren zusammen, und ein Aufrufer, der den Namen beilaeufig im
  // Konfigurations-Objekt mitschickte, setzte die Angabe an der Umbenennung
  // vorbei — die laufenden Sperren laegen danach im alten Ordner, den niemand
  // mehr sucht. Wer den Namen setzen will, nimmt deshalb den Vorgang in
  // database/lock-folder-rename.js, und der reicht ihn hier herein.
  //
  // **Der Vorgabe-Name entfernt die Angabe** (AK4), statt sie als Feld stehen
  // zu lassen: Sie besagt dann nichts, was die Normalisierung nicht ohnehin
  // ergaebe, und eine Bereichsdatei ohne Inhalt entsteht gar nicht erst. Ein
  // unzulaessiger Name wirkt genauso, weil das Zuruecklesen ihn ebenfalls auf
  // die Vorgabe fuehrt; gehalten wird die Regel aber schon eine Stufe frueher,
  // im Vorgang der Umbenennung.
  //
  // @param {object} [optionen] `{ sperrOrdnerName }` setzt den Ordnernamen.
  //
  // 4T-002946 (Weg W17): über den einen Schreiber. Der bewahrte Ordnername
  // kommt aus dem frisch gelesenen Behälter jedes Versuchs, nicht aus einem
  // Stand von vorher.
  async function writeAreaDatabaseConfig(rootPath, config, optionen) {
    const normalisiert = normalisiereDatenbankKonfig(config);
    const ergebnis = await aendereBereichsEinstellungen(rootPath, (container, { neu }) => {
      const bestehend = container.settings.database;
      const bewahrterOrdner =
        bestehend && typeof bestehend === 'object' && typeof bestehend.lockFolderName === 'string'
          ? bestehend.lockFolderName
          : null;
      const sektion = {};
      if (normalisiert.overviewOnOpen === true) sektion.overviewOnOpen = true;
      const ordner = gesetzterSperrOrdner(optionen, bewahrterOrdner);
      if (ordner !== null) sektion.lockFolderName = ordner;
      // 4T-002528: Was diese Fassung in der Sektion nicht kennt, bleibt stehen.
      const abgelegt = abschnittSetzen(
        container.settings,
        'database',
        sektion,
        normalisiereDatenbankKonfig,
      );
      const leer = abgelegt === null || Object.keys(abgelegt).length === 0;
      if (leer) delete container.settings.database;
      if (neu && leer) return null; // nichts anzulegen
      return container;
    });
    if (!ergebnis.ok) return wirfOderDefekt(ergebnis);
    return { ok: true };
  }

  // 4T-001450 (Epic 3E-000190): areaLinks-Sektion der Bereichsdatei lesen
  // (Verknuepfungen zu anderen Bereichen). Liefert stets eine LISTE, nie
  // undefined: Eine fehlende Sektion, eine fehlende oder defekte Bereichsdatei
  // und eine Sektion ohne einen einzigen gueltigen Eintrag sind fuer den
  // Aufrufer derselbe Fall — "dieser Bereich ist mit keinem anderen
  // verknuepft". Gleicher Migrations-Lese-Pfad wie die uebrigen Sektionen.
  //
  // Anders als die uebrigen Leser gibt dieser den Rohwert NICHT weiter,
  // sondern normalisiert ihn hier: Die Sektion ist eine Liste, und ein
  // einzelner defekter Eintrag darf die uebrigen nicht mitreissen (Details und
  // Verwerfungs-Regeln in area-links.js). Die eigene Wurzel geht als selfRoot
  // mit, damit die Verknuepfung eines Bereichs mit sich selbst gar nicht erst
  // entsteht.
  async function readAreaLinks(rootPath) {
    const raw = await readAreaSettingsRaw({
      mddaPath: path.join(rootPath, mddStore.MDDA_FILENAME),
      mddbPath: path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME),
      readFile: (p) => fs.readFile(p, 'utf8'),
      rename: (from, to) => fs.rename(from, to),
      markSelfWriting,
    });
    if (raw === undefined) return [];
    const parsed = mddStore.parseSettingsContainer(raw);
    if (!parsed.ok) return [];
    return normalizeAreaLinks(parsed.container.settings.areaLinks, { selfRoot: rootPath });
  }

  // 4T-001450: Verknuepfungen eines Bereichs schreiben. Die Liste wird vor dem
  // Schreiben normalisiert; eine leere Liste entfernt die Sektion, statt sie
  // als leeres Feld stehen zu lassen (Muster writeAreaStartPage mit null).
  //
  // Muster history:setAreaDefault: Die Bereichsdatei entsteht erst beim ersten
  // tatsaechlichen Setzen, eine defekte Bereichsdatei wird nie ueberschrieben,
  // und unbekannte Sektionen ueberleben, weil der ganze Container gelesen und
  // zurueckgeschrieben wird.
  async function writeAreaLinks(rootPath, links) {
    const eintraege = normalizeAreaLinks(links, { selfRoot: rootPath });
    // 4T-002946 (Weg W17): über den einen Schreiber, wie die Schwester-Schreiber
    // der Start-Seite und der Datenbank-Sektion.
    const ergebnis = await aendereBereichsEinstellungen(rootPath, (container, { neu }) => {
      // 4T-002528: Was diese Fassung nicht kennt, bleibt stehen; ein Eintrag
      // ist an seinem Kürzel kenntlich.
      abschnittSetzen(
        container.settings,
        'areaLinks',
        eintraege,
        (wert) => normalizeAreaLinks(wert, { selfRoot: rootPath }),
        { kennung: (e) => (e && typeof e.prefix === 'string' ? e.prefix.trim() : '') },
      );
      if (neu && eintraege.length === 0) return null; // nichts anzulegen
      return container;
    });
    if (!ergebnis.ok) return wirfOderDefekt(ergebnis);
    return { ok: true };
  }

  // 4T-001456 (Epic 3E-000190): Vorlagen-Ordner der verknuepften Bereiche
  // sammeln — die Kette der Architekturentscheidung 4.
  //
  // Der Ordner eines verknuepften Bereichs steht in DESSEN Bereichsdatei und
  // nicht in unserer: Der zentrale Bereich bestimmt selbst, wo seine Vorlagen
  // liegen. Ein verknuepfter Bereich ohne eigene Vorlagen-Sektion steuert
  // deshalb nichts bei, und das ist kein Fehler, sondern der Normalfall eines
  // Bereichs, der keine Vorlagen fuehrt.
  //
  // Gelesen wird nur bei gesetztem Opt-in: Eine Verknuepfung ohne es kostet
  // keinen Datei-Zugriff und aendert den wirksamen Vorlagen-Satz nicht.
  async function verknuepfteVorlagenQuellen(areaRootPath) {
    // 4T-001457 (Epic 3E-000190): Im Aus-Zustand bleibt die Kette der eigene
    // Ordner allein — eine abgeschaltete Verknuepfung traegt auch keine
    // Vorlagen bei.
    const store = getStore();
    if (!isExtensionEnabled('area-links', store ? store.get('extensions.disabled') : null)) {
      return [];
    }
    let links;
    try {
      links = await readAreaLinks(areaRootPath);
    } catch {
      return [];
    }
    const quellen = [];
    for (const link of links) {
      if (!link.templates) continue;
      let fremdeConfig;
      try {
        fremdeConfig = await readAreaTemplatesConfig(link.path);
      } catch {
        continue; // nicht erreichbarer oder defekter Bereich: still uebergehen
      }
      const normalisiert = normalizeTemplatesConfig(fremdeConfig);
      if (!normalisiert || !normalisiert.folder) continue;
      quellen.push({
        prefix: link.prefix,
        folder: path.resolve(link.path, normalisiert.folder),
        name: path.basename(link.path),
      });
    }
    return quellen;
  }

  // 4T-000424: wirksame Vorlagen-Konfiguration eines Fensters. Bereichs-Sektion
  // (falls das Fenster einen Bereich hat) uebersteuert die globalen
  // Einstellungs-Werte vollstaendig; Details in src/main/documents/templates.js.
  // 4T-001456: dazu die Kette der verknuepften Quellen.
  async function resolveTemplatesForWindow(win, mitVerknuepften = true) {
    const store = getStore();
    const area = areaOfWindow(win);
    const areaConfig = area ? await readAreaTemplatesConfig(area.rootPath) : undefined;
    const linkedSources =
      area && mitVerknuepften ? await verknuepfteVorlagenQuellen(area.rootPath) : [];
    return resolveTemplatesConfig({
      areaRootPath: area ? area.rootPath : null,
      areaConfig,
      globalConfig: {
        folder: store ? store.get('templates.folder') : null,
        rules: store ? store.get('templates.rules') : null,
      },
      linkedSources,
    });
  }

  // 4T-002082 (Epic 3E-000259, Festlegungen 16 bis 19): der Vorlagen-Ordner,
  // den eine Abfrage ausschließt. Es ist der EIGENE Ordner der Kette (Bereich vor
  // global, samt Unterordnern); die Ordner verknüpfter Bereiche zählen nicht,
  // weil sie außerhalb des Suchraums liegen, und werden deshalb gar nicht erst
  // gelesen. Im Aus-Zustand der Erweiterung «Vorlagen» gibt es keinen Ordner,
  // weil die Anwendung dann nichts als Vorlage behandelt.
  //
  // Gelesen wird je Aufruf frisch, wie bei der Vorlagen-Auswahl: Die
  // Bereichsdatei ist klein, und ein Zwischenwert müsste den Wechsel des
  // Ordners, der Erweiterung und der Bereichsdatei von außen erkennen, um nie
  // veraltet zu antworten.
  async function resolveQueryTemplatesFolder(win) {
    const store = getStore();
    if (!isExtensionEnabled('templates', store ? store.get('extensions.disabled') : [])) {
      return null;
    }
    return (await resolveTemplatesForWindow(win, false)).folder;
  }

  return {
    readAreaHistoryDefault,
    readAreaTemplatesConfig,
    readAreaAttachmentsConfig,
    resolveAttachmentsConfig,
    bereinigterQuellName,
    readAreaJournalsConfig,
    readAreaProfilesConfig,
    readAreaCalendarConfig,
    writeAreaCalendarConfig,
    readAreaSidebarVariantsConfig,
    readAreaBookmarksConfig,
    readAreaStartPage,
    resolveAreaStartPage,
    writeAreaStartPage,
    startPageRelative,
    readAreaDatabaseConfig,
    writeAreaDatabaseConfig,
    normalisiereDatenbankKonfig,
    readAreaLinks,
    writeAreaLinks,
    aendereBereichsEinstellungen,
    resolveTemplatesForWindow,
    resolveQueryTemplatesFolder,
  };
}

// 4T-001758 (Epic 3E-000253): Wirksamer Stand der Datenbank-Sektion, immer ein
// Objekt. Eine fehlende Sektion, eine fehlende oder defekte Bereichsdatei und
// ein unbrauchbarer Wert sind fuer den Aufrufer derselbe Fall: nichts gesetzt.
// Der Schalter ist aus, solange ihn niemand eingeschaltet hat — eine
// Uebersicht, die sich ungefragt vor das Dokument des Anwenders schiebt,
// waere die falsche Vorgabe.
//
// 4T-001787 (Epic 3E-000255, E9): Hier kommt der Name des Sperr-Ordners hinzu,
// und zwar als **wirksamer** Name. Das ist die Stelle, an der jeder Leser
// denselben Ordner bekommt; ohne sie baute sich jeder seine eigene
// Rückfall-Regel, und zwei Leser desselben Bereichs zeigten auf zwei Ordner.
// Eine fehlende, leere oder nach der Regel unzulässige Angabe ergibt deshalb
// die Vorgabe und niemals einen Fehler.
//
// **Die Funktion steht auf Modul-Ebene und UNTERHALB der Fabrik.** Auf
// Modul-Ebene, weil sie rein ist und keine Fabrik-Abhängigkeit braucht: Der
// Sperr-Speicher und der Bereichs-Watcher erreichen sie so ohne Umweg über eine
// gebaute Fabrik. Unterhalb, weil der Vertrags-Wächter der IPC-Deps den
// Rückgabe-Block der Fabrik am ersten `return {` auf zwei Leerzeichen
// Einrückung sucht; eine Funktion darüber schöbe ihm ihren eigenen unter
// (belegt am 2026-09-19: fünf falsche D1-Befunde). Die Fabrik reicht sie
// unverändert weiter, damit ihre bisherigen Aufrufer unberührt bleiben.
function normalisiereDatenbankKonfig(roh) {
  const gesetzt = roh && typeof roh === 'object' && !Array.isArray(roh) ? roh : {};
  return {
    overviewOnOpen: gesetzt.overviewOnOpen === true,
    lockFolderName: wirksamerSperrOrdnerName(gesetzt.lockFolderName),
  };
}

// 4T-001795 (Epic 3E-000255, Bauplan N4): Welcher Ordnername in die Sektion
// geschrieben wird — der ausdruecklich gesetzte, sonst der bewahrte. `null`
// heisst «keine Angabe», und das ist der Zustand, den der Vorgabe-Name
// herstellt.
//
// **Die Funktion steht wie ihre Nachbarin UNTERHALB der Fabrik**, aus demselben
// Grund: Der Vertrags-Waechter der IPC-Deps sucht den Rueckgabe-Block der
// Fabrik am ersten `return {` auf zwei Leerzeichen Einrueckung, und eine
// Funktion darueber schoebe ihm ihren eigenen unter.
function gesetzterSperrOrdner(optionen, bewahrt) {
  const gesetzt = optionen && typeof optionen === 'object' ? optionen : null;
  if (!gesetzt || !('sperrOrdnerName' in gesetzt)) return bewahrt;
  const geprueft = pruefeSperrOrdnerName(gesetzt.sperrOrdnerName);
  if (!geprueft.ok || geprueft.name === DEFAULT_LOCK_FOLDER_NAME) return null;
  return geprueft.name;
}

// 4T-002946 (Weg W17): Der eine Schreiber der Bereichsdatei
// (`Area_Settings.mdda`). Jede Stelle, die eine Sektion setzt oder entfernt,
// gibt nur noch ihre Änderung hierher; Lesen, Vergleichen und Schreiben stehen
// damit an genau einer Stelle.
//
// **Ablauf.** Der Schreiber nimmt den Platz der Bereichsdatei mit `imPlatz`
// (`src/main/documents/schreib-reihe.js`), damit ein Aufrufer, der diesen
// Platz schon hält, eintreten kann, etwa der Vorgang des Sperr-Ordners in
// `area:setDatabaseConfig`. Im Platz liest er den Behälter über
// `readAreaSettingsRaw`, ruft `aendere(container, { neu })` am frischen Stand,
// legt das Ergebnis aus und schreibt es mit `ersetzeVerglichen` gegen den
// gelesenen Rohstand, in `mitErneutemVersuch` mit drei Versuchen. Schreibt ein
// Weg ohne Reihe dazwischen, löst der Vergleich einen neuen Versuch am neuen
// Stand aus; nach dem dritten Zusammenstoß lautet der Ausgang `collision`.
//
// **Auflage 1 der Steuerung.** `aendere` kann bei einem erneuten Versuch noch
// einmal laufen. Es arbeitet deshalb nur am übergebenen Behälter und hat keine
// Wirkung nach außen: kein Schreiben, kein Rundruf an Fenster, kein Zustand im
// Speicher. Jede Folge nach außen steht beim Aufrufer hinter dem gelungenen
// Schreiben (`geschrieben: true`) und tritt dort genau einmal ein.
//
// **Vertrag von `aendere`.** Rückgabe `null` heißt «nichts zu schreiben»
// (Vorbild `aendereVerzeichnis` in draft-cache.js); so bleibt «nichts
// anzulegen» erhalten, wenn `neu` gilt und die Änderung nichts setzt. Ein
// Objekt mit `ok: false` bricht ab und ist das Ergebnis. Sonst liefert es den
// zu schreibenden Behälter. `neu` gilt nur, wenn weder `.mdda` noch die
// Alt-Datei `.mddb` besteht.
//
// **Alt-Datei (AK6).** Besteht nur die `.mddb` und scheitert ihr Umbenennen,
// ist ihr Inhalt der Ausgangsstand; die neue `.mdda` trägt danach die alten
// Angaben samt Änderung, statt sie mit einem leeren Behälter zu verlieren.
//
// **Erwarteter Stand.** Verglichen wird gegen den Rohtext, wenn die `.mdda`
// gelesen oder die Alt-Datei auf sie umbenannt wurde. Fehlt die `.mdda`, ist
// der erwartete Stand die leere Zeichenkette: Eine fehlende Datei ist beim
// Vergleich nie ein Konflikt (`pruefeVorgefundenenStand` in atomic-write.js),
// die Neuanlage gelingt also, und eine inzwischen fremd angelegte Datei mit
// Inhalt weicht ab und wird neu gelesen statt still überschrieben.
//
// **Fehler.** Eine defekte Bereichsdatei wird nie überschrieben
// (`{ ok: false, code: 'defekt', error: 'mdda defekt: …' }`). Ein Lesefehler
// der `.mdda` außer «fehlt» bricht ab, bevor eine Alt-Datei über eine nur
// unlesbare `.mdda` gezogen würde. `collision`, `busy` und
// `definitionAbgewiesen` (mit `urteil`) kommen als `code` mit gleichlautendem
// `error`, ein Schreibfehler mit dem Code des Dateisystems.
//
// Die Funktion steht wie ihre Nachbarn unterhalb der Fabrik (Vertrags-Wächter
// der IPC-Deps); die Fabrik baut sie mit ihren Nähten, und ein Dienst, der
// ohne die Verdrahtung entsteht, baut sie hier mit seinen eigenen.
//
// @param {{mddStore: object, markSelfWriting?: Function}} naehte
// @returns {(rootPath: string, aendere: Function) => Promise<object>}
//   `{ ok: true, geschrieben, container }` oder ein Ausgang mit `ok: false`.
function erzeugeBereichsEinstellungsSchreiber({ mddStore, markSelfWriting }) {
  return async function aendereBereichsEinstellungen(rootPath, aendere) {
    if (typeof rootPath !== 'string' || rootPath === '') {
      throw new TypeError('aendereBereichsEinstellungen: rootPath fehlt');
    }
    if (typeof aendere !== 'function') {
      throw new TypeError('aendereBereichsEinstellungen: aendere ist kein Rückruf');
    }
    const mddaPath = path.join(rootPath, mddStore.MDDA_FILENAME);
    const mddbPath = path.join(rootPath, mddStore.LEGACY_MDDB_FILENAME);
    const ausgang = await imPlatz(mddaPath, () =>
      mitErneutemVersuch({
        lesen: () => liesBereichsdatei(mddaPath, mddbPath, markSelfWriting),
        planen: (stand) => planeBereichsdatei(stand, aendere, mddStore),
        schreiben: async (plan, stand) => {
          const ergebnis = await ersetzeVerglichen(mddaPath, plan.text, {
            erwartet: stand.erwartet,
            markSelfWriting,
          });
          return ergebnis && ergebnis.ok === true
            ? { ok: true, geschrieben: true, container: plan.container }
            : ergebnis;
        },
        versuche: 3,
      }),
    );
    return bereichsdateiErgebnis(ausgang);
  };
}

// 4T-002946: Liest den Rohstand über den Migrations-Lese-Pfad und merkt sich,
// woher er kam. `readAreaSettingsRaw` schluckt jeden Lesefehler der `.mdda`;
// ein anderer als «fehlt» wird hier festgehalten, und die Alt-Datei wird dann
// gar nicht erst gelesen, damit kein Umbenennen über eine nur unlesbare
// `.mdda` geht.
async function liesBereichsdatei(mddaPath, mddbPath, markSelfWriting) {
  let mddaFehler = null;
  let quelle = null;
  let umbenannt = false;
  const readFile = async (p) => {
    if (p === mddaPath) {
      try {
        const text = await fs.readFile(p, 'utf8');
        quelle = 'mdda';
        return text;
      } catch (err) {
        if (!err || err.code !== 'ENOENT') mddaFehler = err || new Error('Lesefehler');
        throw err;
      }
    }
    if (mddaFehler) throw mddaFehler;
    const text = await fs.readFile(p, 'utf8');
    quelle = 'mddb';
    return text;
  };
  const rename = async (von, nach) => {
    await fs.rename(von, nach);
    umbenannt = true;
  };
  const raw = await readAreaSettingsRaw({ mddaPath, mddbPath, readFile, rename, markSelfWriting });
  if (mddaFehler) {
    return {
      ok: false,
      code: mddaFehler.code,
      error: mddaFehler.message ? mddaFehler.message : String(mddaFehler),
    };
  }
  if (raw === undefined) return { ok: true, raw: null, erwartet: '', neu: true };
  const liegtAlsMdda = quelle === 'mdda' || (quelle === 'mddb' && umbenannt);
  return { ok: true, raw, erwartet: liegtAlsMdda ? raw : '', neu: false };
}

// 4T-002946: Legt den Stand aus und lässt die Änderung daran laufen. Eine
// defekte Datei endet hier, bevor `aendere` läuft.
async function planeBereichsdatei(stand, aendere, mddStore) {
  if (!stand.ok) return stand;
  let container = mddStore.emptySettingsContainer();
  if (!stand.neu) {
    const parsed = mddStore.parseSettingsContainer(stand.raw);
    if (!parsed.ok) return { ok: false, code: 'defekt', error: `mdda defekt: ${parsed.error}` };
    container = parsed.container;
  }
  const geaendert = await aendere(container, { neu: stand.neu });
  if (geaendert === null) return { ok: false, unveraendert: true, container };
  if (geaendert && geaendert.ok === false) return geaendert;
  if (!geaendert || typeof geaendert !== 'object' || Array.isArray(geaendert)) {
    throw new TypeError('aendereBereichsEinstellungen: aendere liefert keinen Behälter');
  }
  return { container: geaendert, text: mddStore.serializeContainer(geaendert) };
}

// 4T-002946: Die Ausgänge des Bausteins auf die Form des Schreibers.
function bereichsdateiErgebnis(ausgang) {
  if (ausgang && ausgang.ok === true) return ausgang;
  if (ausgang && ausgang.unveraendert === true) {
    return { ok: true, geschrieben: false, container: ausgang.container };
  }
  const reason = ausgang && ausgang.reason;
  if (['collision', 'busy', 'keinUtf8'].includes(reason))
    return { ok: false, code: reason, error: reason };
  if (reason === 'definitionAbgewiesen') {
    return { ok: false, code: reason, error: reason, urteil: ausgang.urteil };
  }
  return ausgang;
}

// 4T-002946: Der Platz der Bereichsdatei für einen Vorgang, der mehrere
// Schreibvorgänge an ihr zusammenhalten muss (area:setDatabaseConfig: die
// Umbenennung des Sperr-Ordners samt erstem Schreiben und das zweite
// Schreiben). Der Schreiber tritt in den gehaltenen Platz ein, ein anderer
// Schreiber derselben Datei wartet bis zum Ende von `arbeit`. Derselbe
// Schlüssel wie im Schreiber: die `.mdda` im Wurzelordner des Bereichs.
//
// @param {string} rootPath Wurzelpfad des Bereichs.
// @param {() => Promise<any>} arbeit Der geklammerte Vorgang.
// @returns {Promise<any>} Ergebnis von `arbeit`.
function imPlatzDerBereichsdatei(rootPath, arbeit) {
  if (typeof rootPath !== 'string' || rootPath === '') {
    throw new TypeError('imPlatzDerBereichsdatei: rootPath fehlt');
  }
  return imPlatz(path.join(rootPath, MDDA_FILENAME), arbeit);
}

// 4T-002946: Für die Schreibwege, die heute bei einem Ein- oder Ausgabefehler
// werfen. Die defekte Bereichsdatei bleibt dort wie bisher ein Rückgabewert
// `{ ok: false, error }`; jeder andere Fehlschlag des Schreibers wird zu einem
// geworfenen Fehler mit `code`, wie ihn `ersetzeDateiOderWirf` warf.
function wirfOderDefekt(ergebnis) {
  if (ergebnis.code === 'defekt') return { ok: false, error: ergebnis.error };
  const fehler = new Error(ergebnis.error || 'write-failed');
  if (ergebnis.code) fehler.code = ergebnis.code;
  throw fehler;
}

// 4T-001787 (Epic 3E-000255, E9): normalisiereDatenbankKonfig steht zusaetzlich
// als Modul-Export bereit. Der Sperr-Speicher und der Bereichs-Watcher brauchen
// den wirksamen Ordnernamen, und beide sollen ihn aus DIESER einen Regel
// bekommen statt aus einer nachgebauten.
// 4T-002946: dazu der Bau des Schreibers für Dienste ohne die Verdrahtung und
// der Platz der Bereichsdatei für geklammerte Vorgänge.
module.exports = {
  createAreaConfig,
  normalisiereDatenbankKonfig,
  erzeugeBereichsEinstellungsSchreiber,
  imPlatzDerBereichsdatei,
};
