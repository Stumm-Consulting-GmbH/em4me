// IPC-Kanal-Gruppe Dateien: Oeffnen-Dialog, Lesen, Link-Aufloesung,
// Existenz- und Zeitstempel-Abfragen, Ende der Beobachtung sowie die beiden
// Schreib-Wege (Speichern und Speichern unter).
//
// Auszug aus main.js, 4T-000999 (Epic 3E-000196). Kanal-Gruppe: file:*.
//
// Eigener Zustand: keiner. Electron-Werte kommen ueber das Deps-Objekt, damit
// das Modul zur Lade-Zeit ohne Electron ladbar bleibt.
'use strict';

const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { isInsideArea } = require('../area/area-path');
const { bereichFehltFuer, speichernUnterGrenze } = require('../area/bereichs-wurzel');
const { darfBereichLesen } = require('../area/area-link-resolve');
// 4T-002069: Schalter der Erweiterung area-links an der Lese-Grenze.
const { isExtensionEnabled } = require('../../shared/extensions/extensions-core');
const selbstSchreib = require('../documents/self-write');
// 4T-002875 (Epic 3E-000451): Speichern und Speichern unter schreiben über
// den Baustein der Schreib-Reihe (Wege W1 und W2 der Tafel im Konzept
// «Schreib-Reihenfolge je Datei»).
const {
  inDerReihe,
  mitBegleitdatei,
  ersetzeVerglichen,
  mitErneutemVersuch,
} = require('../documents/schreib-reihe');
const { readDiskState } = require('../documents/save-guard');
const { sichereVorDemSchreiben } = require('../documents/mdd-history');
const { KEIN_UTF8, liesZumAnzeigen } = require('../documents/text-bytes');
// Dieselbe Bestimmung der Plätze eines Dokuments und desselben gelesenen
// Inhalts je Datei wie der Schreibweg der Workflows (4T-002873).
const { fehlendePlaetze, gelesenerInhalt } = require('../workflows/workflow-platten-schreibweg');
// 4T-001290 (Epic 3E-000224): Zusammensetzen geteilter Dokumente beim Lesen.
// 4T-001291: Zerlegen beim Schreiben.
const {
  readAssembledDocument,
  readStateForSave,
  writeDocumentParts,
  rejoinDocument,
  isInFolder, // 4T-002811: Bindung an den Ordner der geöffneten Datei
} = require('../documents/document-parts-io');
const { ueberSchwelle } = require('../../shared/document-split');
// 4T-001550: Schwelle, Lese-Hilfe und Ankuendigung je nach Art der Datei.
const { teilungsOptionen } = require('../documents/teilungs-optionen');
const { assembleParts } = require('../../shared/document-assembly');
// Zug 3E-000406, Nachzug auf 1.164.0: Plan des Speicherns, Teilungs-Frage,
// Antwort des Bausteins, Rückfrage und Beleg einer geänderten Definition und
// Prüfung der Karteikarte im Nachbar-Modul.
const { erzeugeSpeicherWege, teilungsHinweis, fehlerAntwort } = require('./files-speichern');
const { weiseGeschuetztesZielAb } = require('./protected-dialog-target');
// 4T-003181: Tafel der Datei-Arten und Einordnung des Ziels von «Speichern unter».
const {
  DATEI_ARTEN,
  bestimmeZiel,
  meldeFremdesDokument,
  vorbelegung,
} = require('./speichern-unter-ziel');

// 4T-000947: dieselbe Instanz wie in der Verdrahtung (Modul-Singleton ueber den
// Require-Cache).
const markSelfWriting = selbstSchreib.merke;

/**
 * Registriert die Datei-Kanaele.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {object} deps.dialog Electron-Dialog-Modul.
 * @param {(event: object) => object|null} deps.senderWindow Fenster des Absenders.
 * @param {(win: object) => object|null} deps.areaOfWindow Bereichs-Bindung eines Fensters.
 * @param {(win: object, key: string) => string} deps.tForWindow Uebersetzung im Fenster-Kontext.
 * @param {(p: string) => boolean} deps.isMddPath Erkennung der Markdown-Data-Dateien.
 * @param {(p: string) => boolean} deps.isMarkdownPath Markdown-Endungs-Pruefung.
 * @param {Function} deps.watchFile Beobachtung anlegen.
 * @param {Function} deps.unwatchFile Beobachtung freigeben.
 * @param {Function} deps.resolveHistoryFor Aufloesung der Historisierungs-Schaltung.
 * @param {Function} deps.recordMddExternalOnOpen Hash-Abgleich beim Oeffnen.
 * @param {Function} deps.recordMddOnSave Protokollierung einer Speicherung.
 * @param {object} deps.saveGuard Stand-Pruefung vor dem Ueberschreiben.
 * @param {(filePath: string) => void} deps.pushRecent Eintrag in die Zuletzt-Liste.
 * @param {Function} deps.readAreaLinks Leser der Verknuepfungen eines Bereichs.
 * @param {() => object|null} deps.getStore Einstellungs-Speicher (Schalter der Erweiterungen).
 * @param {Function} [deps.speicherPruefung] Prüfung einer Karteikarte (4T-002404).
 * @param {Function} [deps.definitionsBeleg] Beleg einer geänderten Definition (4T-002400).
 * @param {Function} [deps.definitionsRueckfrage] Rückfrage bei geänderter Definition (4T-002539).
 */
function registerFilesIpc(handle, deps) {
  const {
    dialog,
    senderWindow,
    areaOfWindow,
    tForWindow,
    isMddPath,
    isMarkdownPath,
    watchFile,
    unwatchFile,
    resolveHistoryFor,
    recordMddExternalOnOpen,
    recordMddOnSave,
    saveGuard,
    pushRecent,
    // 4T-001452 (Epic 3E-000190): Verknuepfungen des Bereichs fuer die benannte
    // Ausnahme der Bereichsgrenze.
    readAreaLinks,
    // 4T-002069: Einstellungs-Speicher fuer den Schalter der Erweiterung.
    getStore,
    speicherPruefung,
    definitionsBeleg,
    definitionsRueckfrage,
    // 4T-002827: Pruefung des im Dialog gewaehlten Ziels gegen die
    // geschuetzten Ordner (channel-guard.js).
    checkTarget,
    // 4T-003204: Zustellung einer Datei an eine Applikation ohne Bereich
    // (Muster «Dateien von außen», startup.js). Spät gebunden, deshalb eine
    // Funktion, die einen ungesetzten Zustand aushält.
    oeffneOhneBereich,
  } = deps;

  const {
    pruefeUndPlane,
    frageTeilung,
    bausteinAntwort,
    belegeDefinition,
    frageDefinition,
    vorlaufGilt,
    pruefeKarteikarte,
  } = erzeugeSpeicherWege({
    areaOfWindow,
    dialog,
    tForWindow,
    saveGuard,
    speicherPruefung,
    definitionsBeleg,
    definitionsRueckfrage,
  });

  // 4T-002069: Die Ausnahme der verknuepften Bereiche gilt nur bei
  // eingeschalteter Erweiterung (Muster verknuepfungenAktiv in areas.js).
  const verknuepfungenAktiv = () => {
    const store = typeof getStore === 'function' ? getStore() : null;
    return isExtensionEnabled('area-links', store ? store.get('extensions.disabled') : null);
  };

  // Die Lese-Grenze eines Fensters: im gebundenen Bereich dessen Wurzel samt den
  // verknüpften Bereichen, ohne Bereich keine. `file:read` und der vorgefundene
  // Stand eines Zusammenstoßes beim Speichern prüfen gegen dieselbe.
  async function liegtInLeseGrenze(owner, pfad) {
    const area = areaOfWindow(owner);
    return !area || darfBereichLesen(area.rootPath, pfad, readAreaLinks, verknuepfungenAktiv);
  }

  handle('file:openDialog', async (event) => {
    const owner = senderWindow(event);
    // 4T-000323 (Epic 3E-000058): in Bereichs-Apps startet der Dialog im Bereich;
    // die Vorbelegung allein ist keine Grenze — nach der Auswahl wird geprueft
    // und ausserhalb liegende Auswahl mit Meldung abgewiesen.
    const area = areaOfWindow(owner);
    // M-09 (4T-000185): Titel und Filter-Namen lokalisiert (vorher
    // hartkodiert deutsch in allen Sprachen).
    const result = await dialog.showOpenDialog(owner || undefined, {
      title: tForWindow(owner, 'open.dialogTitle'),
      defaultPath: area ? area.rootPath : undefined,
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: tForWindow(owner, 'dialog.filterMarkdown'),
          extensions: ['md', 'markdown', 'mdown', 'mkd'],
        },
        { name: tForWindow(owner, 'dialog.filterAll'), extensions: ['*'] },
      ],
    });
    if (result.canceled) return [];
    if (area) {
      const rejected = result.filePaths.filter((p) => !isInsideArea(area.rootPath, p));
      if (rejected.length > 0) {
        await dialog.showMessageBox(owner || undefined, {
          type: 'warning',
          title: tForWindow(owner, 'area.outsideTitle'),
          message: tForWindow(owner, 'area.outsideOpenMessage'),
          detail: rejected.join('\n'),
          buttons: ['OK'],
        });
      }
      return result.filePaths.filter((p) => isInsideArea(area.rootPath, p));
    }
    return result.filePaths;
  });

  handle('file:read', async (event, filePath) => {
    // W-01 (4T-000309): defensiver Typ-Guard und {ok,error}-Rueckgabe statt
    // Exception ueber die IPC-Grenze (Entwicklungsrichtlinien §3).
    if (typeof filePath !== 'string' || !filePath) {
      return { ok: false, error: 'invalid path' };
    }
    // 4T-000331 (Epic 3E-000060): Markdown-Data-Dateien (.mdd/.mdda/.mddb) sind keine
    // Dokumente — Direkt-Oeffnen wird abgelehnt. Autoritative zweite Linie
    // hinter dem Renderer-Hinweis in openInPane.
    if (isMddPath(filePath)) {
      return { ok: false, error: 'mdd-file' };
    }
    // 4T-000323 (Epic 3E-000058): harte Bereichs-Grenze als zweite Linie hinter
    // den UI-Pfaden. 4T-001452 (Epic 3E-000190): mit der benannten Ausnahme der
    // verknuepften Bereiche; Begruendung und Fail-closed-Regel stehen im Kern.
    // 4T-002069: im Aus-Zustand der Erweiterung ohne diese Ausnahme.
    if (!(await liegtInLeseGrenze(senderWindow(event), filePath))) {
      return { ok: false, error: 'outside-area' };
    }
    try {
      const absolute = path.resolve(filePath);
      // M-04 (4T-000173): UTF-8-BOM entfernen. markdown-it normalisiert kein
      // BOM — ein '# Heading' in Zeile 1 wuerde nicht als Heading erkannt,
      // und die Frontmatter-Erkennung ('---' an Zeilenanfang) schluege fehl.
      // 4T-000069 (Epic 3E-000012): Zeilenenden auf LF normalisieren, damit der
      // Lese-Pfad symmetrisch zu file:save ist (das ebenfalls CRLF zu LF
      // konvertiert). Hintergrund: CodeMirror normalisiert beim
      // EditorState.create() intern auf LF, und der dirty-Flag-Vergleich
      // gegen tab.originalContent schlug bei CRLF-Dateien sonst sofort an —
      // selbst ohne User-Aenderung wurde der Tab als geaendert markiert.
      // 4T-003050 (Epic 3E-000463): auch das einzelne Wagenruecklauf-Zeichen,
      // denn CodeMirror trennt Zeilen auch dort; sonst galt eine solche Datei
      // nach dem Oeffnen als geaendert.
      const { text: content, bearbeitbar } = await liesZumAnzeigen(absolute);
      // 4T-001290 (Epic 3E-000224): Ist das Dokument geteilt, wird es HIER zu
      // einem Dokument zusammengesetzt. Dies ist die einzige Lese-Stelle der
      // Anwendung; alles dahinter — Editor, Historie, Beobachtung, Suche —
      // sieht deshalb nur ein vollstaendiges Dokument und muss von Teilen
      // nichts wissen. Genau das ist die zugesicherte Unsichtbarkeit. Ein
      // ungeteiltes Dokument nimmt den schnellen Weg und kostet nichts.
      const doc = await readAssembledDocument(absolute, content, { markSelfWriting });
      if (!doc.ok) {
        return { ok: false, error: doc.error };
      }
      // Wurde ein FOLGETEIL geoeffnet, ist der Pfad der der Kopf-Datei: Ein
      // Reiter auf einem Bruchstueck waere das Gegenteil der Zusicherung.
      const { path: docPath, text: docText } = doc;
      // 4T-002811 (Epic 3E-000161): Die Kopf-Datei liegt immer im Ordner der
      // geöffneten Datei. Der Lese-Weg sichert das bereits selbst, bevor er
      // liest oder den Katalog schreibt; diese Prüfung kommt erst danach und
      // verhindert nur, dass ein abweichender docPath an den Editor geht, denn
      // geprüft wurde oben allein der genannte Pfad, nicht docPath.
      if (!isInFolder(docPath, path.dirname(absolute))) {
        return { ok: false, error: 'outside-area' };
      }
      // Kein pushRecent hier — file:read deckt auch passive Pfade ab
      // (Sitzungs-Restore, Auto-Reload). Aktives Oeffnen meldet sich separat
      // ueber recent:push aus dem Renderer.
      watchFile(docPath, event.sender.id);
      // 4T-000331 (Epic 3E-000060): Hash-Abgleich beim Oeffnen — Fremd-
      // Aenderungen landen sofort als external-Paket in der .mdd.
      // Fire-and-forget: das Oeffnen wartet nicht auf die Historie.
      // 4T-003456: nicht fuer eine Datei ohne UTF-8; ihr Text traegt
      // Ersatzzeichen und waere als Fassung in der Historie falsch.
      const keinUtf8 = !bearbeitbar || (doc.keinUtf8 || []).length > 0;
      const readOwner = senderWindow(event);
      void (async () => {
        const resolved = await resolveHistoryFor(readOwner, docPath, docText);
        if (resolved.effective && !keinUtf8)
          await recordMddExternalOnOpen(readOwner, docPath, docText);
      })();
      // 4T-001292: Fehlt ein Teil, oeffnet das Dokument NUR LESEND und nennt die
      // fehlenden Positionen. Der Anwender sieht damit, dass er ein
      // unvollstaendiges Dokument vor sich hat, statt es fuer ein kuerzeres zu
      // halten; Speichern sperrt zusaetzlich der Schreib-Weg selbst.
      const fehlend = Array.isArray(doc.fehlend) ? doc.fehlend : [];
      return {
        ok: true,
        path: docPath,
        content: docText,
        // 4T-003456 (Story 4S-001314): Eine Datei, die nicht in UTF-8 vorliegt,
        // oeffnet nur lesend; dieser Grund geht einem fehlenden Teil vor.
        nurLesen: keinUtf8 ? KEIN_UTF8 : fehlend.length > 0 ? 'partsMissing' : undefined,
        fehlend: fehlend.length > 0 ? fehlend : undefined,
        // Nachtrag vom 2026-12-23 (Antwort 122): Dateien, die nur so heißen.
        ausgelassen: doc.ausgelassen.length > 0 ? doc.ausgelassen : undefined,
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  handle('file:resolveLink', async (_event, basePath, target) => {
    // M-05 (4T-000173): defensive Behandlung. decodeURI wirft bei '%' im
    // Link (URIError), path.dirname(null) bei pfadlosem Tab (TypeError);
    // beides liess den Klick mit unhandled rejection verpuffen. Muster
    // analog zum Schwester-Handler embed:read: validieren, try/catch,
    // bei Fehler null.
    if (!basePath || typeof basePath !== 'string') return null;
    if (!target || typeof target !== 'string') return null;
    if (/^[a-z]+:\/\//i.test(target)) return null;
    try {
      const decoded = decodeURI(target.split('#')[0]);
      if (!decoded) return null;
      return path.resolve(path.dirname(basePath), decoded);
    } catch {
      return null;
    }
  });

  handle('file:isMarkdown', (_event, p) => isMarkdownPath(p));

  handle('file:exists', async (_event, p) => {
    try {
      await fs.access(p);
      return true;
    } catch {
      return false;
    }
  });

  // 4T-000604 (Epic 3E-000113): Dateisystem-Zeitstempel für die Automatik der
  // created/updated-Frontmatter-Felder. fs.stat gibt es nur im Main, der
  // Speicher-Hook läuft im Renderer. birthtimeMs ist auf manchen Dateisystemen
  // 0 oder fehlt; dann dient ctimeMs als Näherung, und der Aufrufer fällt
  // notfalls auf den Speicherzeitpunkt zurück.
  handle('file:getTimes', async (_event, p) => {
    try {
      const st = await fs.stat(p);
      return { birthtimeMs: st.birthtimeMs || st.ctimeMs || 0, mtimeMs: st.mtimeMs || 0 };
    } catch {
      return null;
    }
  });

  handle('file:unwatch', async (event, p) => {
    await unwatchFile(p, event.sender.id);
  });

  // Datei speichern (Inhalt nach UTF-8/LF, kein BOM). Markiert den Pfad als
  // Eigen-Schreibvorgang, damit der Watcher nicht meldet.
  // 4T-000945 (Story 4S-000786): opts = { expected, force }. Die beiden Angaben
  // sind unabhaengig und lassen sich kombinieren:
  //   `expected` — Stand, den der Aufrufer zuletzt gelesen oder geschrieben
  //     hat. Weicht die Datei davon ab, wird NICHT geschrieben, sondern der
  //     Konflikt gemeldet. Fehlt die Angabe, bleibt das Verhalten unveraendert;
  //     das haelt Aufrufer entkoppelt, die keinen Stand fuehren.
  //   `force` — beim Schreiben die ueberschriebene Fassung sichern, auch bei
  //     abgeschalteter Historie.
  // Beides zusammen ist der vorentschiedene Fall: Der Anwender hat im
  // Nachlade-Dialog «eigene behalten» gewaehlt; dann wird gegen genau den
  // Stand geprueft, gegen den er entschieden hat, und dabei gesichert.
  //
  // 4T-002875 (Epic 3E-000451, Weg W1): zwei Abschnitte. Der VORLAUF liegt
  // außerhalb der Schreib-Reihe und darf fragen: Er liest, vergleicht, plant
  // die Zerlegung und stellt beim ersten Teilen die Teilungs-Frage. Der
  // SCHREIB-ABSCHNITT läuft im Platz des Dokuments (`inDerReihe`) und fragt
  // nichts: Er liest neu, vergleicht erneut gegen `expected` und schreibt über
  // den Baustein mit Vergleich je Datei unmittelbar davor. Was ein anderer Weg
  // schreibt, während die Teilungs-Frage offen ist, wird so als Konflikt
  // gemeldet statt überschrieben (Verlust-Fall V2), und die offene Frage hält
  // keinen anderen Weg auf (Konzept «Schreib-Reihenfolge je Datei», Kapitel 3).
  //
  // Jeder Fehlschlag trägt einen Code (`code`, sonst `reason`), den der
  // Fehler-Dialog in einen Satz übersetzt; `error` bleibt der rohe Text fürs
  // Protokoll (Plan-Punkt 11).
  // 4T-003181: benannt, weil «Speichern unter» auf eine Datei desselben
  // geteilten Dokuments genau diesen Weg geht.
  handle('file:save', speichere);
  async function speichere(event, filePath, content, opts) {
    // W-02 (4T-000309): Typ-Guard und {ok,error}-Rueckgabe statt throw ueber die
    // IPC-Grenze (Entwicklungsrichtlinien §3).
    if (typeof filePath !== 'string' || !filePath) {
      return { ok: false, error: 'file:save ohne Pfad aufgerufen', code: 'invalid-path' };
    }
    try {
      const absolute = path.resolve(filePath);
      const normalized = String(content || '').replace(/\r\n?/g, '\n');
      const expected = opts && typeof opts.expected === 'string' ? opts.expected : null;
      const force = !!(opts && opts.force);
      // 4T-002876 (Epic 3E-000451, Plan-Punkt 8): Erzwungen wird nur gegen
      // einen Bezugs-Stand. Ohne ihn überschriebe das Speichern jeden Stand der
      // Datei, auch einen, den der Anwender nie gesehen hat. Über die heutigen
      // Bedien-Wege kommt kein solcher Aufruf an; das ist die innere Sicherung.
      if (force && expected === null) {
        return { ok: false, code: 'force-ohne-stand', error: 'force-ohne-stand' };
      }
      const owner = senderWindow(event);
      // 4T-003204 (Bündel 3E-000494): Fehlt der Ordner des gebundenen Bereichs
      // oder ist er nicht erreichbar, wird nichts geschrieben, und der eigene
      // Code führt im Anzeige-Prozess zum Dialog mit dem Ausweg. Geprüft wird
      // bei jedem Aufruf neu und vor dem Vorlauf, der sonst mit einem anderen
      // Ausgang antwortete. Das Hintergrund-Speichern bekommt denselben Code
      // und zeigt keinen Dialog.
      if (await bereichFehltFuer(areaOfWindow(owner), absolute)) {
        return { ok: false, code: 'bereichFehlt', error: 'bereichFehlt' };
      }
      // 4T-000331 (Epic 3E-000060): Basis fuer das Aenderungsprotokoll VOR dem
      // Ueberschreiben lesen (nur bei aktiver Historisierung; Aufloesung
      // Datei > Bereich > App aus 4T-000332).
      const recordHistory = (await resolveHistoryFor(owner, absolute, normalized)).effective;
      const standVorher = await readStateForSave(absolute);
      const vorpruefung = await pruefeUndPlane(standVorher, absolute, normalized, expected, owner);
      if (vorpruefung.antwort) return mitVorgefundenemStand(vorpruefung.antwort, absolute, owner);
      // 4T-002539 (Epic 3E-000267, F2 A, O6): Rückfrage bei geänderter Definition,
      // im Hintergrund Zurückhalten; nach der Erlaubnis, vor jedem Schreiben. Zug
      // 3E-000406 beim Nachzug auf 1.164.0: Sie fragt im Vorlauf, außerhalb der
      // Reihe, wie die Teilungs-Frage (Entwurf im Zug-Epic).
      const rueckfrage = await frageDefinition(
        owner,
        absolute,
        vorpruefung.previousText,
        normalized,
        opts,
      );
      if (rueckfrage.antwort) return rueckfrage.antwort;
      // Teil B (E-E): der Text samt eingetragenen Schema-Schritten; geplant wird
      // die Zerlegung dieses Texts, am selben gelesenen Stand.
      const text = rueckfrage.text;
      const vorlauf =
        text === normalized
          ? vorpruefung
          : await pruefeUndPlane(standVorher, absolute, text, expected, owner);
      if (vorlauf.antwort) return mitVorgefundenemStand(vorlauf.antwort, absolute, owner);
      if (vorlauf.ersteTeilung) {
        // Im Hintergrund wird NICHT gefragt und nicht geteilt. Ein Fenster,
        // das ungefragt aufspringt, waehrend der Anwender in einer anderen
        // Datei tippt, waere ein Uebergriff — dieselbe Ueberlegung, aus der
        // das Hintergrund-Speichern schon den Konflikt-Dialog unterlaesst
        // (performAutoSave in views.js). Nichts geht verloren: Der Reiter
        // bleibt geaendert, und beim Speichern von Hand kommt die Frage.
        if (opts && opts.hintergrund) return { ok: false, reason: 'splitPending' };
        const wahl = await frageTeilung(owner, absolute);
        if (wahl !== 'split') return { ok: false, reason: 'readOnly' };
      }
      const bereich = areaOfWindow(owner);
      const auftrag = {
        owner,
        absolute,
        normalized: text,
        expected,
        force,
        recordHistory,
        ersteTeilung: vorlauf.ersteTeilung,
        // Die Antwort auf die Rückfrage gilt für den Stand, den sie gesehen hat.
        definitionGefragt: rueckfrage.gefragt === true,
        gefragterStand: vorpruefung.previousText,
        bereichsWurzel: bereich ? bereich.rootPath : null,
        // 4T-002891 (Epic 3E-000454): Kennung des speichernden Fensters für den
        // Merker eigener Schreibvorgänge (documents/file-watching.js).
        fensterKennung: event && event.sender ? event.sender.id : null,
        // 4T-003504: «Ohne Sicherung speichern» ist eine Antwort des Anwenders
        // im Dialog; im Hintergrund hat ihn niemand gefragt, dort gilt sie nie.
        ohneSicherung: !!opts && opts.ohneSicherung === true && opts.hintergrund !== true,
      };
      // Der Platz entsteht aus dem Namen der genannten Datei samt ihrer
      // Begleitdatei, in die Sicherung und Historie schreiben. Liegen Dateien
      // des Dokuments in einem weiteren Platz (Zuordnungs-Zeile mit anderem
      // Grundnamen), läuft eine zweite Runde mit allen Plätzen; Muster
      // `schreibeBearbeitung` in workflows/workflow-platten-schreibweg.js.
      const eigene = mitBegleitdatei(absolute);
      let ergebnis = await inDerReihe(eigene, () => speichereImPlatz(auftrag, eigene));
      if (ergebnis.weitere) {
        const alle = [...eigene, ...ergebnis.weitere];
        ergebnis = await inDerReihe(alle, () => speichereImPlatz(auftrag, alle));
        // Die Datei-Menge hat sich zwischen beiden Runden geändert.
        if (ergebnis.weitere) {
          return mitVorgefundenemStand({ ok: false, reason: 'conflict' }, absolute, owner);
        }
      }
      if (!ergebnis.ok) return mitVorgefundenemStand(ergebnis, absolute, owner);
      const { zielPfad, geschriebenerText, previousText, plan } = ergebnis;
      // `gesichert` sagt dem Aufrufer, ob wirklich eine fremde Fassung
      // ueberschrieben und dabei weggelegt wurde. Nur dann ist der Hinweis
      // auf die Historie wahr; bei unveraenderter Datei waere er eine
      // Behauptung ohne Gegenstand. 4T-003504: Die Auskunft stammt aus der
      // gelungenen Sicherung vor dem Schreiben, nie aus einer Annahme.
      const gesichert = ergebnis.gesichert === true;
      // 4T-002404 (Epic 3E-000266): die Befunde einer Karteikarte, gemeldet und
      // nie abgewiesen; geschrieben ist an dieser Stelle bereits. Sie läuft nach
      // dem Platz, weil sie nur liest (4T-002875, Plan-Punkt 8).
      const karteiBefunde = await pruefeKarteikarte(owner, zielPfad, geschriebenerText);
      // 4T-002400: der Beleg einer geänderten Definition; geschrieben ist bereits.
      // 4T-002539 (S7): aus dem Stand vor dem Eintrag der Schritte, mit ihren Nummern.
      // Zug 3E-000406: nach dem Platz, weil der Beleg seine Vorgangs-Kennung
      // über den Baustein zieht (Platz der Zähler-Datei); aus dem Platz heraus
      // wäre das ein Wiedereintritt. Die Beleg-Datei selbst wird angefügt.
      const belegDefinition = await belegeDefinition(
        owner,
        zielPfad,
        previousText,
        rueckfrage.schritte ? normalized : geschriebenerText,
        rueckfrage.schritte,
        rueckfrage.regelwidrig,
      );
      return {
        ok: true,
        path: zielPfad,
        gesichert,
        karteiBefunde,
        definitionsBeleg: belegDefinition,
        ...rueckfrage.angaben,
        geteilt: !!plan.geteilt,
        // Der tatsaechlich geschriebene Gesamt-Stand, wenn er vom Puffer
        // abweicht; sonst nichts, damit der Regelfall nichts uebertraegt.
        content: geschriebenerText === normalized ? undefined : geschriebenerText,
        // Hinweis fuer die Statusleiste: Das Dokument ist ueber der Schwelle,
        // hat aber keine Ueberschrift der obersten zwei Ebenen, an der sich
        // schneiden liesse (AK3, O5). Es bleibt ungeteilt.
        // 4T-003048: ebenso, wenn die erste Teilung eine fremde Datei träfe.
        hinweis: teilungsHinweis(plan),
        hinweisDatei: plan.fremdeDatei,
      };
    } catch (err) {
      return fehlerAntwort(err);
    }
  }

  // 4T-002876 (Epic 3E-000451, Plan-Punkt 6): Ein Zusammenstoß trägt den
  // vorgefundenen, zusammengesetzten Stand. Wählt der Anwender im Konflikt-Dialog
  // die eigene Fassung, speichert der Anzeige-Prozess nur gegen genau diesen
  // Stand; ist danach etwas dazugekommen, kommt der Dialog erneut. Wo der
  // Zusammenstoß ohne gelesenen Text entstand (Datei-Menge oder Teilungs-Antwort
  // geändert, Vergleich im Baustein), wird der Stand hier gelesen. Lässt er sich
  // nicht lesen, fehlt die Angabe, und ein erzwungenes Speichern wird abgewiesen
  // (Plan-Punkt 8), statt blind zu schreiben.
  //
  // Herausgegeben wird der Stand nur, wenn das Fenster die Datei auch über
  // `file:read` lesen dürfte (Runde 3 des Sicherheits-Reviews, Befund 1): keine
  // Begleitdatei der Historie und, im gebundenen Bereich, nur innerhalb der
  // Bereichs-Grenze samt der verknüpften Bereiche. Sonst wäre ein Speichern mit
  // falscher Erwartung ein Lese-Weg um diese Grenze herum. Ohne den Stand weist
  // das erzwungene Speichern ab, wie bei einem nicht lesbaren Stand.
  async function mitVorgefundenemStand(antwort, absolute, owner) {
    if (!antwort || antwort.reason !== 'conflict') return antwort;
    if (isMddPath(absolute) || !(await liegtInLeseGrenze(owner, absolute))) {
      const { vorgefunden: _entfaellt, ...ohneStand } = antwort;
      return ohneStand;
    }
    if (typeof antwort.vorgefunden === 'string') return antwort;
    const stand = await readStateForSave(absolute);
    return stand.ok && typeof stand.text === 'string'
      ? { ...antwort, vorgefunden: stand.text }
      : antwort;
  }

  // 4T-002875: der Schreib-Abschnitt im gehaltenen Platz, ohne Bedienung.
  // Liefert `{ weitere }`, wenn Dateien des Dokuments außerhalb der gehaltenen
  // Plätze liegen; dann ist nichts geschehen.
  async function speichereImPlatz(auftrag, gehaltenePfade) {
    const { owner, absolute, normalized, expected, force, recordHistory, bereichsWurzel } = auftrag;
    // 4T-002891 (Epic 3E-000454): Der Merker eigener Schreibvorgänge nimmt die
    // Kennung des speichernden Fensters mit. Die Datei-Beobachtung unterdrückt
    // den Stand dann nur für dieses Fenster; die anderen Fenster derselben
    // Datei erfahren, dass hier gespeichert wurde (documents/file-watching.js).
    const merkeFuerFenster = (pfad, inhalt) =>
      markSelfWriting(pfad, inhalt, auftrag.fensterKennung);
    const stand = await readStateForSave(absolute);
    const weitere = await fehlendePlaetze(stand.ok ? stand : {}, absolute, gehaltenePfade);
    if (weitere.length > 0) return { weitere };
    // Erneut verglichen: Hat ein anderer Weg die Datei während der
    // Teilungs-Frage geändert, endet das Speichern hier mit `conflict`, und der
    // Anwender sieht den Konflikt-Dialog (AK3).
    const lage = await pruefeUndPlane(stand, absolute, normalized, expected, owner);
    if (lage.antwort) return lage.antwort;
    // Hat sich die Antwort auf «erstes Teilen?» seit dem Vorlauf geändert, gilt
    // die Antwort des Anwenders nicht für diesen Stand. Das kann nur ohne
    // `expected` geschehen; mit ihm hätte der Vergleich schon angehalten.
    if (lage.ersteTeilung !== auftrag.ersteTeilung) return { ok: false, reason: 'conflict' };
    // Zug 3E-000406 beim Nachzug auf 1.164.0: Ebenso gilt die Antwort auf die
    // Rückfrage zur geänderten Definition nur für den Stand, den sie gesehen hat,
    // und ein Vorlauf ohne Rückfrage nur, solange auch hier keine fällig wäre.
    const { definitionGefragt, gefragterStand } = auftrag;
    if (!vorlaufGilt(definitionGefragt, gefragterStand, lage.previousText, normalized)) {
      return { ok: false, reason: 'conflict' };
    }
    const { zielPfad, plan, previousText } = lage;
    let geschriebenerText = normalized;
    // 4T-003504: Vor dem ersten Schreiben wird der Stand gesichert, den das
    // Schreiben unwiederbringlich ersetzt, auch bei abgeschalteter
    // Historisierung: beim erzwungenen Überschreiben einer fremden Fassung und
    // wenn das Schreiben mehr als eine Datei berührt (es gibt keine
    // Reihenfolge, die zwei Dateien atomar schreibt, AK6). Gelingt die
    // Sicherung nicht, wird nicht geschrieben (`sichereVorDemSchreiben`).
    const vor = await sichereVorDemSchreiben(recordMddOnSave, auftrag, lage);
    if (vor.antwort) return vor.antwort;
    if (plan.geteilt) {
      // Vergleich je Teil gegen den eben gelesenen Inhalt (AK1).
      const res = await writeDocumentParts(zielPfad, plan.teile, {
        markSelfWriting: merkeFuerFenster,
        vergleich: stand.ok ? stand.teile || [] : [],
        bereichsWurzel,
      });
      if (!res.ok) return bausteinAntwort(owner, res);
      // Der geschriebene Stand ist nicht der Puffer: Beim ersten Teilen
      // bekommt die Kopf-Datei ihre Zuordnungs-Zeile, das Dokument ist also
      // um diese Zeile laenger. Der Aufrufer muss den Stand uebernehmen,
      // sonst meldet das naechste Speichern einen Konflikt gegen sich selbst.
      geschriebenerText = assembleParts(
        plan.teile.map((t) => ({ index: t.index, content: t.text })),
      ).text;
    } else {
      // Erwartet ist der eben gelesene Inhalt der Datei; eine fehlende Datei
      // ist eine Neuanlage, und eine inzwischen angelegte gilt als Zusammenstoß.
      const res = await ersetzeVerglichen(zielPfad, normalized, {
        erwartet: stand.ok ? gelesenerInhalt(stand, zielPfad) : '',
        markSelfWriting: merkeFuerFenster,
        bereichsWurzel,
      });
      if (!res.ok) return bausteinAntwort(owner, res);
    }
    // Beim erzwungenen Schreiben wird die ueberschriebene fremde Fassung
    // auch dann in die Historie gelegt, wenn diese abgeschaltet ist (ab Werk
    // ist sie das). Ohne .mdd legt recordSave einen Anker mit genau diesem
    // Stand an; die Fassung ist damit ueber die Historien-Ansicht abrufbar,
    // und aus einer Entscheidung unter Druck wird eine umkehrbare. 4T-003447:
    // auch dann, wenn die Anwendung sie eben selbst geschrieben hat.
    // 4T-003504: Wer ohne Sicherung speichert, bekommt keine Begleitdatei
    // gegen seinen Willen; dann protokolliert nur die eingeschaltete Historie.
    const angaben = { vorstandErhalten: force };
    if (recordHistory || (force && !auftrag.ohneSicherung))
      await recordMddOnSave(owner, zielPfad, previousText, geschriebenerText, angaben);
    return { ok: true, zielPfad, geschriebenerText, previousText, plan, gesichert: vor.gesichert };
  }

  // 4T-001293 (Epic 3E-000224): Die Teile eines Dokuments wieder vereinen.
  // Ausschliesslich auf ausdrueckliche Aktion des Anwenders (O9); es gibt
  // keinen Weg hierher, den nicht er selbst ausloest.
  handle('parts:rejoin', async (event, filePath) => {
    if (typeof filePath !== 'string' || !filePath) {
      return { ok: false, error: 'parts:rejoin ohne Pfad aufgerufen' };
    }
    const ownerArea = areaOfWindow(senderWindow(event));
    if (ownerArea && !isInsideArea(ownerArea.rootPath, filePath)) {
      return { ok: false, error: 'outside-area' };
    }
    const absolute = path.resolve(filePath);
    const stand = await readStateForSave(absolute);
    if (!stand.ok) return { ok: false, error: stand.error, code: stand.code };
    if (!stand.geteilt) return { ok: false, code: 'not-split' };
    if (stand.fehlend && stand.fehlend.length > 0) {
      return { ok: false, code: 'parts-missing', fehlend: stand.fehlend };
    }
    const anzahl = stand.teile.length - 1;
    // Der Befehl loescht Dateien und wird deshalb immer bestaetigt. Liegt das
    // Ergebnis ueber der Schwelle, kommt die Warnung hinzu, die AK4 verlangt —
    // und ihr eigentlicher Inhalt ist nicht die Groesse, sondern die Folge:
    // Der Schreib-Weg teilt das Dokument beim naechsten Speichern sofort
    // wieder. Ohne diesen Satz waere der Befehl fuer den Anwender wirkungslos
    // und unerklaerlich.
    // 4T-001550: an der Schwelle gemessen, die fuer DIESE Datei gilt.
    const zuGross = ueberSchwelle(stand.text, teilungsOptionen(stand.text).schwelle);
    const owner = senderWindow(event);
    const t = (k) => tForWindow(owner, k);
    const antwort = await dialog.showMessageBox(owner || undefined, {
      type: zuGross ? 'warning' : 'question',
      title: t('rejoin.title'),
      message: t('rejoin.message').replace('{n}', String(anzahl)),
      detail: zuGross ? t('rejoin.detailTooLarge') : t('rejoin.detail'),
      buttons: [t('rejoin.confirm'), t('rejoin.cancel')],
      defaultId: zuGross ? 1 : 0,
      cancelId: 1,
      noLink: true,
    });
    if (antwort.response !== 0) return { ok: false, code: 'canceled' };
    // 4T-002876 (Weg W3): Ein Ausgang des Schreib-Bausteins antwortet wie beim
    // Speichern; eine Abweisung des Definitions-Schutzes mit ihrem Satz.
    const ergebnis = await rejoinDocument(absolute, {
      markSelfWriting,
      bereichsWurzel: ownerArea ? ownerArea.rootPath : null,
    });
    return !ergebnis.ok && ergebnis.reason ? bausteinAntwort(owner, ergebnis) : ergebnis;
  });

  // Speichern unter: OS-Dialog, dann schreiben. Returnt den gewaehlten Pfad
  // oder null, wenn der Nutzer abgebrochen hat.
  //
  // 4T-001805 (Epic 3E-000292): Der dritte Parameter waehlt die DATEI-ART aus
  // der Tafel darueber. Er ist eine Kennung und keine Dialog-Beschreibung: Ein
  // Anzeige-Prozess, der Filter-Listen selbst zusammenstellte, koennte den
  // Speichern-Dialog beliebig umdeuten; so bleibt die Menge der moeglichen
  // Dialoge im Hauptprozess abgezaehlt. Ohne den Parameter verhaelt sich der
  // Kanal unveraendert.
  //
  // 4T-003181 (Epic 3E-000492): Vor dem Schreiben wird das Ziel eingeordnet
  // (`bestimmeZiel`). Eine Datei desselben geteilten Dokuments wird über den
  // Weg des Speicherns geschrieben, mit `opts.expected` als zuletzt gelesenem
  // Stand; eine Datei eines anderen geteilten Dokuments wird nicht ersetzt;
  // an jedes andere Ziel geht der Text ohne Zuordnungs-Zeile, und die Antwort
  // trägt ihn dann als `content` zurück, wie beim Speichern.
  handle('file:saveAs', async (event, suggestedPath, content, dateiArt, opts) => {
    const owner = senderWindow(event);
    const art = DATEI_ARTEN[dateiArt] || DATEI_ARTEN.markdown;
    // 4T-000323 (Epic 3E-000058): in Bereichs-Apps liegt die Vorbelegung im
    // Bereich; ein Ziel ausserhalb wird gemeldet und der Dialog erneut
    // geoeffnet (harte Grenze auch beim Speichern).
    const area = areaOfWindow(owner);
    // 4T-003204 (Bündel 3E-000494): Fehlt der Ordner des Bereichs, gilt die
    // Grenze für diesen Aufruf nicht, damit der Text einen Ort findet; sie ist
    // die eine benannte Ausnahme der Bereichs-Grenze (4S-000252, AK8). Das Ziel
    // bestimmt allein der Datei-Dialog des Systems; aus dem Vorschlag des
    // Fensters zählt nur der Dateiname (Einzelheiten in area/bereichs-wurzel.js).
    const grenze = await speichernUnterGrenze(area);
    const unbenannt = `${tForWindow(owner, 'save.untitled')}.${art.endung}`;
    let defaultPath = vorbelegung({ area, grenze, suggestedPath, unbenannt });
    for (;;) {
      const dlgResult = await dialog.showSaveDialog(owner || undefined, {
        title: tForWindow(owner, 'save.saveAsTitle'),
        defaultPath,
        // M-09 (4T-000185): Filter-Namen lokalisiert.
        filters: [
          {
            name: tForWindow(owner, art.filterKey),
            extensions: art.endungen,
          },
          { name: tForWindow(owner, 'dialog.filterAll'), extensions: ['*'] },
        ],
      });
      // W-03 (4T-000309): Abbruch als {ok:false, canceled} statt null; Schreib-
      // fehler als {ok:false, error} statt throw (Entwicklungsrichtlinien §3).
      if (dlgResult.canceled || !dlgResult.filePath) return { ok: false, canceled: true };
      const absolute = path.resolve(dlgResult.filePath);
      // 4T-003204: Ein Ziel außerhalb nur, solange die Wurzel jetzt noch fehlt;
      // ist sie während des offenen Dialogs zurückgekehrt, gilt die Grenze.
      const ausserhalb = await grenze.ausserhalbErlaubt(absolute);
      if (area && !ausserhalb && !isInsideArea(area.rootPath, absolute)) {
        await dialog.showMessageBox(owner || undefined, {
          type: 'warning',
          title: tForWindow(owner, 'area.outsideTitle'),
          message: tForWindow(owner, 'area.outsideSaveMessage'),
          detail: absolute,
          buttons: ['OK'],
        });
        defaultPath = path.join(area.rootPath, path.basename(absolute));
        continue;
      }
      // 4T-002827 (Epic 3E-000416): Ein Ziel in einem geschuetzten Ordner wird
      // gemeldet und der Dialog erneut geoeffnet, wie an der Bereichs-Grenze.
      const geschuetzt = await weiseGeschuetztesZielAb({
        checkTarget,
        dialog,
        owner,
        tForWindow,
        kanal: 'file:saveAs',
        ziel: absolute,
        umfang: 'write',
      });
      if (geschuetzt) {
        // Review-Befund Z3 vom 2026-11-22: Ohne Bereich schlägt der Dialog den
        // Benutzerordner vor. Ein bloßer Dateiname führte in den abgewiesenen
        // Ordner zurück, weil der Dialog (portabel: die Hülle in
        // app/portabler-betrieb.js) den zuletzt gewählten Ordner einsetzt.
        // 4T-003204: bei fehlender Wurzel der Ersatz-Ordner statt der Wurzel.
        defaultPath = path.join(grenze.ordner() || os.homedir(), path.basename(absolute));
        continue;
      }
      try {
        const quellGrenze = { owner, liegtInLeseGrenze, checkTarget };
        const lage = await bestimmeZiel(suggestedPath, absolute, content, quellGrenze);
        if (lage.art === 'fremd') {
          await meldeFremdesDokument({ dialog, owner, tForWindow, ziel: absolute });
          continue;
        }
        if (lage.art === 'eigen') {
          const antwort = await speichere(event, absolute, content, opts);
          return antwort.ok ? antwort : { ...antwort, eigenesZiel: true, pfad: absolute };
        }
        const normalized = lage.text;
        // 4T-002875 (Epic 3E-000451, Weg W2): Geschrieben wird im Platz des
        // Ziels über den Baustein, verglichen gegen den eben gelesenen Inhalt.
        // Der Anwender hat im Dialog entschieden, die Datei zu ersetzen, ohne
        // ihren Inhalt zu sehen; ein Zusammenstoß ändert diese Entscheidung
        // nicht. Er wird deshalb wie bei den mechanischen Wegen behandelt:
        // neu lesen, erneut schreiben, nach drei Zusammenstößen `collision`
        // (Plan-Punkt 6, von der Steuerung angenommen am 2026-11-26).
        //
        // 4T-002310 (Epic 3E-000263): Der Schutz der Definition läuft im
        // Baustein. Ist das Ziel eine bestehende Datei, gilt ihr gespeicherter
        // Stand als alter Stand; eine neue Datei hat keinen, und eine neue
        // Definition darin verlangt `define`.
        //
        // 4T-002539: dieselbe Rückfrage wie beim Speichern, gegen den Stand des
        // Ziels; Zug 3E-000406: im Vorlauf, außerhalb der Reihe. Hat sie
        // gefragt, gilt die Antwort nur für den gesehenen Stand; ein seither
        // geänderter Stand endet als Zusammenstoß statt in einem stillen
        // weiteren Versuch. Gelesen wird mit dem Leser der Versuche: Dieser Weg
        // ersetzt genau die gewählte Datei, und der Baustein urteilt gegen
        // ihren Inhalt. Der zusammengesetzte Stand eines geteilten Dokuments
        // gliche ihm nie, und jede Rückfrage endete im Zusammenstoß (Zweitblick
        // vom 2026-12-09, Befund 1). Ein Lesefehler fällt hier auf «kein Stand».
        const ziel = await readDiskState(absolute);
        // 4T-003456: Eine vorhandene Datei, die sich nicht unverändert
        // zurückschreiben ließe, wird nicht ersetzt; abgewiesen vor jeder Rückfrage.
        if (ziel.reason === KEIN_UTF8) return bausteinAntwort(owner, { ...ziel, pfad: absolute });
        const alterText = ziel.ok ? ziel.text : null;
        const rueckfrage = await frageDefinition(owner, absolute, alterText, normalized);
        // Ein Fehlschlag mit Satz für den Fehler-Dialog trägt das Ziel wie die
        // Ausgänge des Bausteins; Abbrechen und Zurückhalten bleiben ohne.
        if (rueckfrage.antwort) {
          const a = rueckfrage.antwort;
          return a.ok === false && !a.reason ? { ...a, pfad: absolute } : a;
        }
        // Teil B (E-E): der Text samt eingetragenen Schema-Schritten geht als `content` zurück.
        const text = rueckfrage.text;
        let ueberschrieben = null;
        const ausgang = await inDerReihe(mitBegleitdatei(absolute), () =>
          mitErneutemVersuch({
            lesen: () => readDiskState(absolute),
            planen: async (stand) => {
              if (!stand.ok && stand.code !== 'ENOENT') return stand;
              const vorgefunden = stand.ok ? stand.text : null;
              if (!vorlaufGilt(rueckfrage.gefragt === true, alterText, vorgefunden, text)) {
                return { ok: false, reason: 'collision' };
              }
              // 4T-000331 (Epic 3E-000060): Protokoll-Basis vor dem
              // Ueberschreiben. 4T-001805: Ein Austausch-Erzeugnis bekommt
              // beides nicht — die Begleitdatei der Historie waere ein zweites
              // Erzeugnis neben einer Datei, die die Anwendung nie wieder liest,
              // und der Eintrag in «Zuletzt geoeffnet» fuehrte auf eine Datei,
              // die kein Dokument ist.
              const recordHistory =
                art.historie && (await resolveHistoryFor(owner, absolute, text)).effective;
              return { recordHistory, previousText: stand.ok ? stand.text : null };
            },
            schreiben: async (plan, stand) => {
              const res = await ersetzeVerglichen(absolute, text, {
                erwartet: stand.ok ? stand.text : '',
                markSelfWriting,
                // 4T-003204: Ein Ziel außerhalb des fehlenden Bereichs hat keine
                // Bereichs-Wurzel.
                bereichsWurzel: ausserhalb ? null : area ? area.rootPath : null,
              });
              if (!res.ok) return res;
              ueberschrieben = plan.previousText;
              if (plan.recordHistory) {
                await recordMddOnSave(owner, absolute, plan.previousText, text);
              }
              return { ok: true };
            },
          }),
        );
        if (!ausgang.ok) return { ...bausteinAntwort(owner, ausgang), pfad: absolute };
        if (art.zuletzt) pushRecent(absolute);
        if (ausserhalb) {
          // 4T-003204 (Entscheidung zu T4): Die neue Datei öffnet sich in einer
          // Applikation ohne Bereich, nur bei der Dokument-Art, nie bei einem
          // Austausch-Erzeugnis. Der Reiter im Bereichs-Fenster behält seinen
          // Pfad; der Anzeige-Prozess erkennt den Fall am Merkmal. Ein Ziel
          // außerhalb ist keine Karteikarte dieses Bereichs; die Prüfung entfällt.
          if (art === DATEI_ARTEN.markdown && typeof oeffneOhneBereich === 'function') {
            oeffneOhneBereich([absolute]);
          }
          return { ok: true, path: absolute, ausserhalbBereich: true };
        }
        // 4T-002404: dieselbe Meldung wie beim Speichern (Begründung dort).
        const karteiBefunde = await pruefeKarteikarte(owner, absolute, text);
        // 4T-002400: derselbe Beleg wie beim Speichern, gegen den überschriebenen
        // Stand des Ziels; nach der Reihe (Begründung beim Speichern).
        const belegDefinition = await belegeDefinition(
          owner,
          absolute,
          ueberschrieben,
          normalized,
          rueckfrage.schritte,
          rueckfrage.regelwidrig,
        );
        // 4T-003181: Der geschriebene Text geht zurück, wenn er vom Puffer
        // abweicht, weil die Zuordnungs-Zeile eines geteilten Dokuments entfernt
        // wurde (`lage.geaendert`) oder Schema-Schritte eingetragen sind.
        return {
          ok: true,
          path: absolute,
          karteiBefunde,
          definitionsBeleg: belegDefinition,
          ...rueckfrage.angaben,
          content: lage.geaendert || text !== normalized ? text : undefined,
        };
      } catch (err) {
        return { ...fehlerAntwort(err), pfad: absolute };
      }
    }
  });
}

module.exports = { registerFilesIpc };
