// IPC-Kanal-Gruppe Vorlagen: Liste und Inhalt des aufgeloesten Vorlagen-
// Ordners, die Ordner-Regel einer neu angelegten Datei, die Vorlagen-
// Konfiguration (global und je Bereich), die Ordner-Auswahl und die Anlage
// einer Datei aus einer Vorlage.
//
// Auszug aus main.js, 4T-001000 (Epic 3E-000196). Kanal-Gruppe: templates:*.
//
// 4T-002649 (Epic 3E-000416): Die globale Vorlagen-Konfiguration (Ordner und
// Ordner-Regeln) schreibt das Fenster über den eigenen Kanal
// templates:setGlobalConfig statt über den allgemeinen Einstellungs-Weg, der
// beide Schlüssel seither abweist (Klasse 3, app/settings-classes.js). Den
// Ordner prüft die Anmelde-Stelle vorher gegen die geschützten Ordner
// (Erklärung im Teil channel-declarations/templates.js, Umfang `bind`); der
// Handler prüft die Form.
//
// Eigener Zustand: keiner; die Aufloesung des Vorlagen-Ordners kommt als Dep,
// die reine Pfad- und Regel-Logik aus dem Vorlagen-Modul.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { isInsideArea, sanitizeNewFileName } = require('../area/area-path');
// 4T-002949 (Story 4S-001088): Eine Vorlage mit Tabellen-Definition ergibt
// eine neue Definition.
const { pruefeNeueDefinition } = require('../database/neue-definition');
const {
  EIGENE_QUELLE,
  findTemplateSource,
  normalizeTemplatesConfig,
  resolveTemplateFile,
  templateEntryFromRelPath,
  sortedTemplateEntries,
  matchFolderRule,
} = require('../documents/templates');
const { abschnittSetzen, inhaltsKennung } = require('../../shared/unbekannte-durchreichen');

// Die Regeln tragen keine eigene Kennung; zugeordnet wird über ihren Inhalt.
const regelKennung = inhaltsKennung((regel) => {
  const form = normalizeTemplatesConfig({ rules: [regel] });
  return form ? form.rules[0] : null;
});
// 4T-001456 (Epic 3E-000190): Qualifizierung der Vorlage einer Ordner-Regel.
const { splitAreaLink } = require('../../shared/area-link-syntax');
// 4T-003181: eine geteilte Vorlage ganz und ohne Zuordnungs-Zeile lesen.
const { leseEigenstaendig } = require('../documents/eigenstaendiger-text');
const { KEIN_UTF8, istBearbeitbar } = require('../documents/text-bytes');

// 4T-002649: Grenzen der globalen Konfiguration. Pfad-Länge wie die Kanäle des
// Workflow-Ordners; die Zahl der Regeln liegt weit über jedem Hand-Bestand.
const MAX_PATH = 4096;
const MAX_RULES = 1000;
const isTextUpTo = (v, max) => typeof v === 'string' && v.length <= max;

/**
 * Prüft die Form der globalen Vorlagen-Konfiguration aus dem Fenster.
 *
 * Ordner: leer (nicht festgelegt) oder ein absoluter Pfad. Regeln: eine Liste
 * von `{ folder, template }` mit Text-Feldern; die Vorlage ist nicht leer, der
 * Ordner darf leer sein (Wurzel-Regel). Gespeichert werden nur diese Felder,
 * getrimmt wie in der Einstellungs-Seite.
 *
 * @param {*} config
 * @returns {{ok: true, folder: string, rules: Array<{folder: string, template: string}>}|{ok: false, error: string}}
 */
function checkGlobalTemplatesConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { ok: false, error: 'invalid config' };
  }
  const folder = isTextUpTo(config.folder, MAX_PATH) ? config.folder.trim() : null;
  if (folder === null || (folder !== '' && !path.isAbsolute(folder))) {
    return { ok: false, error: 'invalid folder' };
  }
  const raw = config.rules === undefined ? [] : config.rules;
  if (!Array.isArray(raw) || raw.length > MAX_RULES) return { ok: false, error: 'invalid rules' };
  const rules = [];
  for (const r of raw) {
    const ok =
      r &&
      typeof r === 'object' &&
      !Array.isArray(r) &&
      isTextUpTo(r.folder, MAX_PATH) &&
      isTextUpTo(r.template, MAX_PATH) &&
      r.template.trim() !== '';
    if (!ok) return { ok: false, error: 'invalid rules' };
    rules.push({ folder: r.folder.trim(), template: r.template.trim() });
  }
  return { ok: true, folder, rules };
}

/**
 * Registriert die Vorlagen-Kanaele.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {object} deps.dialog Electron-Dialog-Modul.
 * @param {(event: object) => object|null} deps.senderWindow Fenster des Absenders.
 * @param {(win: object) => object|null} deps.areaOfWindow Bereichs-Bindung eines Fensters.
 * @param {(win: object, key: string) => string} deps.tForWindow Uebersetzung im Fenster-Kontext.
 * @param {() => object|null} deps.getStore Einstellungs-Speicher (steht bei der Registrierung fest).
 * @param {Function} deps.aendereBereichsEinstellungen Der eine Schreiber der Bereichsdatei
 *   (4T-002946, Weg W17; area/area-config.js).
 * @param {(p: string) => boolean} deps.isMarkdownPath Markdown-Erkennung am Pfad.
 * @param {number} deps.MAX_EMBED_BYTES Groessen-Limit fuer gelesenen Markdown-Text.
 * @param {Function} deps.readAreaTemplatesConfig Vorlagen-Sektion der Bereichsdatei lesen.
 * @param {Function} deps.resolveTemplatesForWindow Vorlagen-Ordner eines Fensters aufloesen.
 * @param {{ensureIndexForDemand: Function}} [deps.backlinks] Index-Modul; stößt
 *   das Einlesen für die Prüfung einer neuen Definition an (4T-003401).
 */
function registerTemplatesIpc(handle, deps) {
  const {
    dialog,
    senderWindow,
    areaOfWindow,
    tForWindow,
    getStore,
    // 4T-002946 (Weg W17): der eine Schreiber der Bereichsdatei.
    aendereBereichsEinstellungen,
    isMarkdownPath,
    MAX_EMBED_BYTES,
    readAreaTemplatesConfig,
    resolveTemplatesForWindow,
    definitionsSchutz,
    backlinks,
  } = deps;
  // 4T-000999: registerIpc laeuft nach loadStore, der Speicher steht also fest.
  // Der Bezeichner bleibt `store`, damit die Handler-Rumpfe unveraendert sind.
  const store = getStore();
  // 4T-003401 (Nachtrag Fehler-Release 2): Der Anstoß des Einlesens für die
  // Prüfung einer neuen Definition, im Namen des Fensters wie die übrigen
  // Bedarfs-Wege (Halter `<Fenster>:demand`, beim Schließen des Fensters
  // freigegeben). Ohne Index-Modul oder ohne Absender wird nicht angestoßen.
  const indexAnstoss = (event, pfad, bereichsWurzel) =>
    backlinks && typeof backlinks.ensureIndexForDemand === 'function' && event && event.sender
      ? () => backlinks.ensureIndexForDemand(pfad, `${event.sender.id}:demand`, bereichsWurzel)
      : undefined;

  // --- 4T-000424 (Epic 3E-000080): Vorlagen-Quellen und Datenpfad -----------------

  // Vorlagen-Liste des aufgeloesten Ordners (Bereich vor global), inklusive
  // Unterordnern. Kein Watcher und kein Cache (Epic-Entscheidung): die Liste
  // wird bei jedem Oeffnen des Auswahl-Popups frisch gelesen. source 'none'
  // bzw. folder null melden dem Renderer den unkonfigurierten Zustand
  // (lokalisierter Hinweis statt leerer Liste); missing = Ordner konfiguriert,
  // aber nicht lesbar. Lese-Fehler einzelner Unterordner werden toleriert
  // (Entwicklungsrichtlinien: Fehler pro Knoten).
  handle('templates:list', async (event) => {
    const resolved = await resolveTemplatesForWindow(senderWindow(event));
    const quellen = resolved.sources || [];
    if (quellen.length === 0) {
      return { ok: true, source: resolved.source, folder: null, missing: false, templates: [] };
    }
    // 4T-001456 (Epic 3E-000190): jede Quelle der Kette wird gelesen, und jeder
    // Eintrag traegt den Schluessel seiner Quelle. Das Paar aus Quelle und
    // relativem Pfad spricht eine Vorlage eindeutig an — gleichnamige Vorlagen
    // zweier Quellen kollidieren deshalb nicht, sie stehen nebeneinander.
    // 'missing' meldet weiterhin den Fall, dass die EIGENE Quelle konfiguriert,
    // aber nicht lesbar ist; eine unlesbare verknuepfte Quelle entfaellt still,
    // weil ein getrenntes Laufwerk kein Fehler des eigenen Bereichs ist.
    const entries = [];
    let missing = false;
    for (const quelle of quellen) {
      const queue = [quelle.folder];
      while (queue.length > 0) {
        const dir = queue.shift();
        let dirents;
        try {
          dirents = await fs.readdir(dir, { withFileTypes: true });
        } catch {
          if (dir === quelle.folder && quelle.key === EIGENE_QUELLE) missing = true;
          continue;
        }
        for (const entry of dirents) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
            queue.push(full);
          } else if (entry.isFile() && isMarkdownPath(entry.name)) {
            const eintrag = templateEntryFromRelPath(path.relative(quelle.folder, full));
            eintrag.sourceKey = quelle.key;
            eintrag.sourceName = quelle.name;
            entries.push(eintrag);
          }
        }
      }
    }
    return {
      ok: true,
      source: resolved.source,
      folder: resolved.folder,
      sources: quellen.map((q) => ({ key: q.key, name: q.name })),
      missing,
      templates: sortedTemplateEntries(entries),
    };
  });

  // Vorlagen-Inhalt lesen. relPath ist der Listen-Eintrag relativ zum
  // Vorlagen-Ordner; die Aufloesung laeuft frisch pro Aufruf und bleibt ueber
  // resolveTemplateFile innerhalb des konfigurierten Ordners (Pfad-
  // Normalisierung gegen '..'-Ausbrueche). BOM-/LF-Normalisierung symmetrisch
  // zu file:read; Groessen-Limit wie embed:read (Vorlagen sind Markdown-Text).
  handle('templates:read', async (event, params) => {
    const resolved = await resolveTemplatesForWindow(senderWindow(event));
    // 4T-001456: Aufgeloest wird gegen die BENANNTE Quelle; ohne Schluessel
    // gilt die erste der Kette. Die Einschliessung bleibt unveraendert — sie
    // gilt jetzt je Quelle statt fuer einen einzigen Ordner.
    const quelle = findTemplateSource(resolved.sources, params && params.sourceKey);
    if (!quelle) return { ok: false, error: 'no-folder' };
    const abs = resolveTemplateFile(quelle.folder, params && params.relPath);
    if (!abs) return { ok: false, error: 'outside-folder' };
    try {
      const stat = await fs.stat(abs);
      if (stat.size > MAX_EMBED_BYTES) return { ok: false, error: 'too-large' };
      // 4T-003181 (Epic 3E-000492): Ist die Vorlage ein geteiltes Dokument,
      // gilt ihr ganzer Text aus allen Teilen, und die Zuordnungs-Zeile bleibt
      // zurück. Mit der Zeile wäre die neue Datei ein Zeiger auf die Vorlage
      // gewesen: Sie hätte beim Öffnen die Vorlage gezeigt und sie beim
      // Speichern überschrieben. Fehlt ein Teil, entsteht keine neue Datei.
      const ganz = await leseEigenstaendig(abs);
      if (!ganz.ok) return { ok: false, error: ganz.code || ganz.error };
      if (ganz.geteilt) {
        // Die Grenze gilt in Bytes, wie oben `stat.size` der ungeteilten Datei;
        // die Länge in Zeichen läge bei Umlauten und anderen Mehrbyte-Zeichen
        // darunter.
        if (Buffer.byteLength(ganz.text, 'utf8') > MAX_EMBED_BYTES) {
          return { ok: false, error: 'too-large' };
        }
        return { ok: true, path: abs, content: ganz.text };
      }
      // 4T-003456 (Story 4S-001314): Aus einer Vorlage, die nicht in UTF-8
      // vorliegt, entsteht keine Datei; ihr Text trüge Ersatzzeichen hinein.
      const bytes = await fs.readFile(abs);
      if (!istBearbeitbar(bytes)) return { ok: false, error: KEIN_UTF8 };
      const raw = bytes.toString('utf8');
      return { ok: true, path: abs, content: raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n') };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  // 4T-000427 (Epic 3E-000080): Ordner-Regel für eine neu angelegte Datei
  // auflösen (tiefster Treffer gewinnt, Vorlagen-Ordner ausgenommen; Kern in
  // src/main/documents/templates.js). Der Renderer ruft das nach jeder Datei-Anlage
  // über die App auf und wendet die gemeldete Vorlage an; extern angelegte
  // Dateien durchlaufen den Trigger nicht (dokumentierte Grenze des Epics).
  handle('templates:ruleFor', async (event, params) => {
    const filePath = params && params.filePath;
    if (typeof filePath !== 'string' || !filePath) return { ok: false, error: 'invalid path' };
    const resolved = await resolveTemplatesForWindow(senderWindow(event));
    const template = matchFolderRule({
      filePath,
      rules: resolved.rules,
      baseDir: resolved.baseDir,
      templatesFolder: resolved.folder,
    });
    // 4T-001456 (Epic 3E-000190): Eine Ordner-Regel benennt ihre Vorlage ueber
    // den Namen und braucht deshalb als einzige eine Rangfolge. Sie darf die
    // Quelle qualifizieren ('@kuerzel:Pfad'); ohne Qualifizierung gilt die
    // erste Quelle der Kette. Aufgeteilt wird hier, damit der Renderer die
    // Vorlage unveraendert ueber templates:read holen kann.
    const geteilt = splitAreaLink(template || '');
    return {
      ok: true,
      template: template ? geteilt.target : null,
      sourceKey: template && geteilt.prefix ? geteilt.prefix : EIGENE_QUELLE,
    };
  });

  // 4T-000428 (Epic 3E-000080): Konfigurations-Stand fuer den Einstellungs-
  // Bereich "Vorlagen": globale Werte (Store) und Bereichs-Sektion
  // (Bereichsdatei), beide normalisiert; hasArea/areaName steuern die
  // Bereichs-Gruppe der UI.
  handle('templates:getConfig', async (event) => {
    const area = areaOfWindow(senderWindow(event));
    const areaConfig = area ? await readAreaTemplatesConfig(area.rootPath) : undefined;
    return {
      ok: true,
      hasArea: !!area,
      areaName: area ? area.name : null,
      global: normalizeTemplatesConfig({
        folder: store ? store.get('templates.folder') : null,
        rules: store ? store.get('templates.rules') : null,
      }),
      area: normalizeTemplatesConfig(areaConfig),
    };
  });

  // 4T-002649 (Epic 3E-000416): globale Konfiguration schreiben, Ordner und
  // Regeln zusammen (Muster attachments:setGlobalConfig). Bis hierher schrieb
  // das Fenster die beiden Schlüssel über settings:set ohne jede Prüfung.
  handle('templates:setGlobalConfig', async (_event, config) => {
    if (!store) return { ok: false, error: 'no store' };
    const checked = checkGlobalTemplatesConfig(config);
    if (!checked.ok) return { ok: false, error: checked.error };
    store.set('templates.folder', checked.folder);
    store.set('templates.rules', checked.rules);
    return { ok: true };
  });

  // 4T-000428: templates-Sektion der Bereichsdatei schreiben (config = Objekt)
  // bzw. entfernen (config = null). Muster history:setAreaDefault: die
  // Bereichsdatei entsteht erst beim ersten tatsaechlichen Setzen, eine
  // defekte Bereichsdatei wird nie ueberschrieben.
  handle('templates:setAreaConfig', async (event, config) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area' };
    try {
      // 4T-002946 (Weg W17): Lesen, Vergleichen und Schreiben über den einen
      // Schreiber; hier steht nur die Änderung am übergebenen Behälter, ohne
      // Wirkung nach außen.
      const normalized = normalizeTemplatesConfig(config);
      const ergebnis = await aendereBereichsEinstellungen(area.rootPath, (container, { neu }) => {
        // 4T-002528: Was diese Fassung im Abschnitt nicht kennt, bleibt stehen.
        abschnittSetzen(container.settings, 'templates', normalized, normalizeTemplatesConfig, {
          kennung: regelKennung,
        });
        if (neu && !normalized) return null; // nichts gesetzt und keine Datei: nichts anzulegen
        return container;
      });
      if (!ergebnis.ok) return ergebnis;
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  // 4T-000428: Ordner-Auswahl fuer den Einstellungs-Bereich (globaler bzw.
  // Bereichs-Vorlagen-Ordner). 4T-000426 (Befund der Release-Test-Iteration):
  // purpose 'target' nutzt denselben Dialog als Zielordner-Fallback von
  // "Neue Datei aus Vorlage" im Fenster ohne Datei-/Bereichs-Kontext.
  handle('templates:chooseFolder', async (event, params) => {
    const owner = senderWindow(event);
    // 4T-001455 (Epic 3E-000190): Zuordnung statt Ternaer — der Kanal waehlt
    // seinen Titel nach dem Zweck und traegt seit 4T-000426 ohnehin mehr als
    // den Vorlagen-Fall. Ein unbekannter Zweck faellt auf den Vorlagen-Titel.
    const TITEL_JE_ZWECK = {
      target: 'templates.newFile.chooseTargetTitle',
      areaLink: 'settings.areaLinks.chooseFolderTitle',
      // 4T-002355 (Epic 3E-000184): der Workflow-Ordner der Einstellungen.
      workflows: 'settings.workflows.chooseFolderTitle',
    };
    const titleKey =
      TITEL_JE_ZWECK[params && params.purpose] || 'settings.templates.chooseFolderTitle';
    const result = await dialog.showOpenDialog(owner || undefined, {
      title: tForWindow(owner, titleKey),
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    return { ok: true, path: result.filePaths[0] };
  });

  // 4T-000426 (Epic 3E-000080): "Neue Datei aus Vorlage" — legt die Datei mit
  // dem bereits gefuellten Vorlagen-Inhalt an (Platzhalter-Dialoge laufen im
  // Renderer VOR der Anlage; Abbruch dort erzeugt keine Datei). Bewusst
  // getrennt von area:createFile: dieser Pfad triggert keine Ordner-Regel
  // (expliziter Vorlagen-Weg hat Vorrang, 4T-000427) und funktioniert auch in
  // Fenstern ohne Bereich (Zielordner = Ordner der aktiven Datei). Mit
  // Bereich gilt die harte Bereichs-Grenze. Namens-Validierung ueber
  // sanitizeNewFileName (die Unterseiten-Form U+2215 passiert sie);
  // bestehende Dateien werden nicht ueberschrieben ('wx').
  //
  // 4T-002949 (Story 4S-001088): Trägt der gefüllte Inhalt eine
  // Tabellen-Definition oder einen Steckbrief, verlangt die Anlage «Definition
  // ändern» wie ihr erstes Speichern. Ohne Bereich urteilt der Schutz am Ordner
  // der neuen Datei.
  handle('templates:createFile', async (event, params) => {
    const fenster = senderWindow(event);
    const area = areaOfWindow(fenster);
    const dirPath = params && params.dirPath;
    const fileName = sanitizeNewFileName(params && params.name);
    const content = typeof (params && params.content) === 'string' ? params.content : '';
    if (!fileName) return { ok: false, error: 'invalid name' };
    if (typeof dirPath !== 'string' || !dirPath) return { ok: false, error: 'invalid dir' };
    if (area && !isInsideArea(area.rootPath, dirPath)) return { ok: false, error: 'outside-area' };
    const target = path.join(dirPath, fileName);
    if (area && !isInsideArea(area.rootPath, target)) return { ok: false, error: 'outside-area' };
    try {
      const bereichsWurzel = area ? area.rootPath : null;
      const recht = await pruefeNeueDefinition({
        schutz: definitionsSchutz,
        pfad: target,
        text: content,
        bereichsWurzel,
        t: (k) => tForWindow(fenster, k),
        // 4T-003401 (Nachtrag Fehler-Release 2): Fehlt der Index, stößt die
        // Prüfung das Einlesen an derselben Wurzel an, an der der Schutz fragt
        // (Bereich, sonst Ordner der neuen Datei), und wartet begrenzt.
        indexAnstossen: indexAnstoss(event, target, bereichsWurzel),
      });
      if (recht) return recht;
      await fs.writeFile(target, content, { encoding: 'utf8', flag: 'wx' });
      return { ok: true, path: target };
    } catch (err) {
      if (err && err.code === 'EEXIST') return { ok: false, error: 'exists' };
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
}

module.exports = { registerTemplatesIpc };
