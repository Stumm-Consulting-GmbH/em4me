// Link-Update beim Umbenennen und Verschieben: Suchraum-Scan, Vorschau
// (Dry-Run) und das Anwenden der Umschreibungen auf die eingehenden Links,
// dazu die physische Umbenennung einer einzelnen Datei samt Nachzug.
//
// Auszug aus main.js, 4T-000998 (Epic 3E-000196). Der Rewrite-Kern selbst liegt
// unveraendert in shared/link-rewrite.js; hier bleiben Suchraum, Datei-I/O
// und die Kopplung an die Dokument-Historie. 4T-000999 (Epic 3E-000196) hat
// renameSingleFile aus dem IPC-Block nachgezogen: die Funktion hat zwei
// Aufrufer (Umbenennen-Kaskade und das Verschieben einer Kapitel-Datei) und
// gehoert deshalb in ein Logik-Modul, nicht in ein ipc-Modul.
//
// Eigener Zustand: keiner.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { inDerReihe, mitErneutemVersuch, ersetzeVerglichen } = require('./schreib-reihe');
// 4T-001789 (Epic 3E-000255): Das Mitziehen der Begleit-Dateien ist eine
// Mechanik ueber eine Liste und liegt deshalb in einem eigenen Modul.
const { pruefeBegleitZiele, bewegeMitBegleitDateien } = require('./companion-files');
const { computeLinkRewrites } = require('../../shared/link-rewrite');
// 4T-003143 (Epic 3E-000488): Schlüssel-Bildung wie im Rewrite-Kern, für die
// Auskunft über gleichnamige Dateien.
const { toPosix, dateiSchluessel } = require('../../shared/link-rewrite-pfad');
const { normalizeNameKey } = require('../../shared/markdown/link-scan');
const { isInsideArea } = require('../area/area-path');
// 4T-003231: Der Nachzug fragt die Ziel-Suche des Öffnens und den Index.
const { sucheVerweisZiel } = require('../index/ziel-aufloesung');
const backlinks = require('../backlinks');
const { resolveRootInfo } = require('../index/store');
const subpages = require('../../shared/subpages');
const selbstSchreib = require('./self-write');
// 4T-002460 (Epic 3E-000367): Sammelstelle des Ereignis-Prüfers der Workflows.
const { meldeWorkflowEreignis } = require('../checks/workflow-event-check');
// 4T-002641 (Epic 3E-000397): Ablage der Lese-Positionen (Modul-Singleton).
const lesePositionen = require('../lese-positionen');

// 4T-000947: dieselbe Instanz wie in der Verdrahtung (Modul-Singleton ueber den
// Require-Cache).
const markSelfWriting = selbstSchreib.merke;

// 4T-003231: So lange wartet die Auskunft des Öffnens auf einen Index im Aufbau.
const INDEX_FRIST_MS = 3000;

/**
 * Baut die Link-Update-Strecke.
 *
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {(win: object) => object|null} deps.areaOfWindow Bereichs-Bindung eines Fensters.
 * @param {(p: string) => boolean} deps.isMarkdownPath Markdown-Endungs-Pruefung.
 * @param {Function} deps.resolveHistoryFor Aufloesung der Historisierungs-Schaltung.
 * @param {Function} deps.readPreviousTextFor Datei-Stand vor dem Ueberschreiben.
 * @param {Function} deps.recordMddOnSave Protokollierung einer Speicherung.
 * @param {Function} deps.moveWatchEntry Beobachtung ueber eine Bewegung mitfuehren.
 * @param {(p: string) => string} deps.mddKeyOf Schluessel eines Dokuments.
 * @param {Map} deps.mddOpenPackets Offene Historien-Pakete je Dokument.
 * @param {Set} deps.mddSuspendedPaths Ausgesetzte Protokollierung je Dokument.
 * @param {() => object|null} deps.getStore Einstellungs-Speicher (Zuletzt-Liste).
 * @param {() => void} deps.applyMenuToAllWindows Menues aller Fenster neu bauen.
 * @param {(channel: string, ...args: any[]) => void} deps.broadcast Meldung an alle Fenster.
 * @param {object} deps.books Datei-Ebene des Buches (Nachtrag im Kapitel-Baum).
 * @param {(oldPath: string, newPath: string) => Promise<void>} deps.followAreaStartPage Nachtrag der Start-Seite.
 * @param {(oldPath: string, newPath: string) => Promise<*>} [deps.followWorkflowBindings]
 *   Nachtrag der Belegungen eines Workflows (Tastenkürzel und Plätze).
 * @returns {object} Scan-, Vorschau-, Anwendungs- und Umbenennen-Funktionen.
 */
function createLinkUpdate(deps) {
  const {
    areaOfWindow,
    isMarkdownPath,
    resolveHistoryFor,
    readPreviousTextFor,
    recordMddOnSave,
    moveWatchEntry,
    mddKeyOf,
    mddOpenPackets,
    mddSuspendedPaths,
    getStore,
    applyMenuToAllWindows,
    broadcast,
    books,
    // 4T-001364 (Epic 3E-000171): Nachtrag der Start-Seiten-Festlegung.
    followAreaStartPage,
    // 4T-002364 (Epic 3E-000184): Nachtrag der Belegungen eines Workflows.
    followWorkflowBindings,
  } = deps;

  // 4T-000345 (Epic 3E-000062): Suchraum fuer das Link-Update beim Umbenennen. In
  // einer Bereichs-App der gesamte Bereichs-Baum (ohne Tiefen-Grenze), sonst der
  // Ordner der Ankerdatei plus zwei Unterordner-Ebenen wie der Backlinks-Scan.
  // Ignore-Regeln (node_modules, Punkt-Ordner) identisch. Der Index-Vorfilter als
  // Beschleunigung folgt mit dem bereichsweiten Index (4T-000347); hier deckt der
  // Voll-Scan den Suchraum verlaesslich ab.
  //
  // 4T-003143 (Epic 3E-000488): Der Durchlauf steht seither in
  // `sammleDateienImSuchraum` und nimmt eine Auswahl-Funktion über den
  // Dateinamen; derselbe Suchraum trägt die Auskunft über gleichnamige Dateien.
  function collectMarkdownFilesInScope(owner, anchorAbsolute) {
    return sammleDateienImSuchraum(owner, anchorAbsolute, isMarkdownPath);
  }

  async function sammleDateienImSuchraum(owner, anchorAbsolute, nimmt) {
    const area = areaOfWindow(owner);
    let rootDir;
    let maxDepth;
    if (area && area.rootPath && isInsideArea(area.rootPath, anchorAbsolute)) {
      rootDir = area.rootPath;
      maxDepth = Infinity;
    } else {
      rootDir = path.dirname(anchorAbsolute);
      maxDepth = 2;
    }
    const out = [];
    const queue = [{ dir: rootDir, depth: 0 }];
    while (queue.length > 0) {
      const { dir, depth } = queue.shift();
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
          if (depth < maxDepth) queue.push({ dir: full, depth: depth + 1 });
        } else if (entry.isFile() && nimmt(entry.name)) {
          out.push(full);
        }
      }
    }
    return out;
  }

  // 4T-003143 (Epic 3E-000488): Auskunft für den Weg der Bild-Angaben im
  // Rewrite-Kern. Ein Verweis wie `![[bild.png]]` nennt nur einen Namen; ob er
  // das umbenannte Bild meint, hängt davon ab, welche Dateien sonst so heißen
  // und wo der Bereich endet. Beides kennt allein der Hauptprozess: Er sammelt
  // im Suchraum die Dateien, die den alten Dateinamen eines Paares tragen, ohne
  // die alten Pfade selbst (in der Vorschau liegen die Dateien noch dort), und
  // nennt die Bereichs-Wurzel des Fensters. Bei reinen Markdown-Paaren entsteht
  // keine Auskunft und kein zweiter Durchlauf: Dokumente findet der Kern über
  // den Namen ohne Endung, der Weg der Bild-Angaben greift dort nicht.
  async function nachzugAuskunft(owner, anker, pairs) {
    const schluessel = (p) => normalizeNameKey(toPosix(p));
    const namen = new Set(
      pairs.filter((p) => !isMarkdownPath(p.from)).map((p) => schluessel(path.basename(p.from))),
    );
    if (namen.size === 0) return null;
    const alte = new Set(pairs.map((p) => schluessel(p.from)));
    const funde = await sammleDateienImSuchraum(owner, anker, (name) =>
      namen.has(schluessel(name)),
    );
    const area = owner ? areaOfWindow(owner) : null;
    return {
      bereichsWurzel: (area && area.rootPath) || null,
      gleichnamige: funde.filter((f) => !alte.has(schluessel(f))),
    };
  }

  // 4T-003231: Auskunft, welche Datei ein Wiki-Name ohne Endung **vor** der
  // Bewegung öffnet. Der Kern schreibt einen solchen Namen für eine Datei, die
  // kein Dokument ist, nur um, wenn das Öffnen genau sie wählt; die Rangfolge
  // (Dokument vor anderer Datei, Dateiname vor Zweitname, Mehrdeutigkeit) wird
  // dafür nicht nachgebaut, sondern bei der Ziel-Suche des Klicks erfragt
  // (`sucheVerweisZiel`, dieselbe Funktion wie im Kanal `embed:resolveTarget`).
  //
  // Ablauf: Der Kern nennt je Dokument des Suchraums die Namen, die eine
  // Auskunft brauchen (`fragen`), gelesen am Stand der Platte und, wo ein
  // Fenster einen ungespeicherten Stand gemeldet hat, auch an diesem. Je Name
  // antwortet die Ziel-Suche; festgehalten wird nur, was auf den alten Pfad
  // eines Paares ohne Markdown-Endung führt. Die Namens-Suche braucht den
  // Index: Er wird je Dokument angefordert, wie es der Klick tut (ohne Bereich
  // hat jeder Ordner seine eigene Wurzel), und insgesamt höchstens
  // `INDEX_FRIST_MS` abgewartet. Steht er dann nicht, bleiben die Verweise
  // dieses Dokuments stehen, statt auf Verdacht umgeschrieben zu werden, und
  // das Protokoll nennt es. Halter ist das Fenster; ohne Fenster ein eigener
  // Halter, der nach der Auskunft wieder freigegeben wird.
  //
  // Muss vor der Bewegung laufen (`anker` ist der alte Pfad der Hauptdatei);
  // danach läge die Datei nicht mehr dort, wo das Öffnen sie findet. Bei reinen
  // Markdown-Paaren entsteht keine Auskunft (`null`) und kein Durchlauf.
  //
  // 4T-003402 (Nachtrag Fehler-Release 2): Die Vorsicht bleibt, das Schweigen
  // nicht. Die Auskunft gibt neben `oeffnet` die Zahl der übersprungenen
  // Dokumente (`uebersprungen`) und das erste davon (`erstesUebersprungen`,
  // sonst `null`) zurück; der Nachzug reicht beides als `ohneIndex` an
  // Umbenennen von Hand, Buch und Workflow weiter, die es dem Anwender nennen.
  async function oeffnenAuskunft(owner, pairs, anker) {
    const alte = new Set(
      pairs.filter((p) => !isMarkdownPath(p.from)).map((p) => dateiSchluessel(p.from)),
    );
    if (alte.size === 0) return null;
    const renames = renamesFromPairs(pairs);
    const area = owner ? areaOfWindow(owner) : null;
    const areaRoot = (area && area.rootPath) || null;
    const zielImIndex = (...args) => backlinks.zielImIndex(...args);
    const fenster = owner && owner.webContents ? owner.webContents.id : null;
    const halter = fenster === null ? 'nachzug:demand' : `${fenster}:demand`;
    const wurzeln = new Set();
    const frist = Date.now() + INDEX_FRIST_MS;
    const indexBereit = async (filePath) => {
      const { root } = resolveRootInfo(filePath, areaRoot);
      if (root && !wurzeln.has(root)) {
        wurzeln.add(root);
        backlinks.ensureIndexForDemand(filePath, halter, areaRoot);
      }
      while (zielImIndex(filePath, 'x', areaRoot).status === 'indexing' && Date.now() < frist) {
        await new Promise((weiter) => setTimeout(weiter, 25));
      }
      return zielImIndex(filePath, 'x', areaRoot).status === 'ready';
    };
    const oeffnet = [];
    const ohneIndex = [];
    try {
      for (const filePath of await collectMarkdownFilesInScope(owner, anker)) {
        const fragen = [];
        const puffer = backlinks.bufferTextFor(filePath);
        const texte = [];
        if (puffer !== null) texte.push(puffer);
        try {
          texte.push(await fs.readFile(filePath, 'utf8'));
        } catch {
          /* Lesefehler: Die Datei stellt keine Frage und zieht nicht nach. */
        }
        for (const text of texte)
          computeLinkRewrites(text, { renames, contextPath: filePath, fragen });
        const namen = new Set(fragen);
        if (namen.size === 0) continue;
        if (!(await indexBereit(filePath))) {
          ohneIndex.push(filePath);
          continue;
        }
        for (const name of namen) {
          const ziel = await sucheVerweisZiel({
            basePath: filePath,
            ziel: name,
            art: 'name',
            areaRoot,
            subpages,
            zielImIndex,
          });
          if (ziel.ok && alte.has(dateiSchluessel(ziel.path))) {
            oeffnet.push([filePath, name, ziel.path]);
          }
        }
      }
    } finally {
      if (fenster === null) for (const wurzel of wurzeln) backlinks.releaseRoot(wurzel, halter);
    }
    if (ohneIndex.length > 0) {
      console.warn(
        '[link-update] Index nicht bereit, Verweise ohne Endung bleiben stehen:',
        ohneIndex.length,
        'Datei(en), zuerst',
        ohneIndex[0],
      );
    }
    return {
      oeffnet,
      uebersprungen: ohneIndex.length,
      erstesUebersprungen: ohneIndex.length > 0 ? ohneIndex[0] : null,
    };
  }

  // 4T-003402 (Nachtrag Fehler-Release 2): Die Auskunft des Öffnens kommt als
  // Ergebnis von `oeffnenAuskunft` oder, wie bis hierher, als bloße Liste.
  function oeffnetAus(auskunft) {
    if (Array.isArray(auskunft)) return auskunft;
    return auskunft && Array.isArray(auskunft.oeffnet) ? auskunft.oeffnet : [];
  }

  // 4T-003402: die übersprungenen Dokumente für das Ergebnis des Nachzugs, oder
  // `null`, wenn keines übersprungen ist.
  function ohneIndexAus(auskunft) {
    if (!auskunft || Array.isArray(auskunft) || !(auskunft.uebersprungen > 0)) return null;
    return { anzahl: auskunft.uebersprungen, erstes: auskunft.erstesUebersprungen };
  }

  // 4T-000345 (Epic 3E-000062): Rename-Paare (from/to absolut) in die renames-Form des
  // Rewrite-Kerns bringen (logischer Basename ohne Endung plus absolute Pfade).
  function renamesFromPairs(pairs) {
    return pairs.map((p) => ({
      oldBase: path.parse(p.from).name,
      newBase: path.parse(p.to).name,
      oldAbs: p.from,
      newAbs: p.to,
    }));
  }

  // 4T-000345 (Epic 3E-000062): eingehende Links auf alle umbenannten Dateien (pairs)
  // im Suchraum anpassen. Pro Kandidat frisch geparst; EOL/BOM des Original-Stands
  // bleiben erhalten (kein stilles Normalisieren fremder Dateien). Historisierung
  // wie beim regulaeren Speichern (Aufloesung Datei > Bereich > App), previousText
  // und newText LF-normalisiert symmetrisch zu file:read. Ein Fehler pro Datei
  // stoppt den Lauf nicht (Best-Effort, der Linter bleibt das Netz). `anchorNew`
  // ist der neue Pfad der Hauptdatei (Suchraum-Anker). Liefert
  // { updated:[{path,count}], failed:[{path,error}] }, bei einem Paar ohne
  // Markdown-Endung dazu `auskunft` (4T-003143) für die Rundmeldung an die
  // Fenster, deren ungespeicherte Dokumente mit derselben Auskunft nachziehen.
  // 4T-003231: `oeffnet` ist die vor der Bewegung erhobene Auskunft des Öffnens
  // (`oeffnenAuskunft`); sie reist in `auskunft` mit. Fehlt sie, zieht ein
  // Wiki-Name ohne Endung für eine Datei ohne Markdown-Endung nicht nach.
  // 4T-003402 (Nachtrag Fehler-Release 2): Hat die Auskunft Dokumente ohne
  // bereiten Index übersprungen, trägt das Ergebnis `ohneIndex`
  // ({ anzahl, erstes }); es reist mit `updated` und `failed` zum Aufrufer.
  //
  // 4T-002879 (Weg W8): Lesen, Umschreiben und Schreiben je Datei laufen im
  // Platz der Datei über `mitErneutemVersuch`; weicht der Stand vor dem
  // Schreiben ab, schreibt der Weg am frisch gelesenen Stand erneut um,
  // höchstens dreimal. Ein Ausgang des Bausteins (`collision`, `busy`,
  // `definitionAbgewiesen`) steht in `failed` mit `error` und `code`, eine
  // Abweisung dazu mit `urteil`
  // (4T-002906, Festlegung 3). Die Wurzel für den Definitions-Schutz ist die des
  // Fensters, wie beim Speichern.
  async function applyLinkUpdatesForRename(owner, pairs, anchorNew, oeffnet) {
    const renames = renamesFromPairs(pairs);
    const candidates = await collectMarkdownFilesInScope(owner, anchorNew);
    const auskunft = await nachzugAuskunft(owner, anchorNew, pairs);
    if (auskunft) auskunft.oeffnet = oeffnetAus(oeffnet);
    const ohneIndex = ohneIndexAus(oeffnet);
    const area = owner ? areaOfWindow(owner) : null;
    const bereichsWurzel = (area && area.rootPath) || null;
    const updated = [];
    const failed = [];
    for (const filePath of candidates) {
      let ausgang;
      try {
        ausgang = await inDerReihe(filePath, () =>
          mitErneutemVersuch({
            lesen: () => fs.readFile(filePath, 'utf8'),
            planen: (raw) => planeVerweise(raw, renames, filePath, auskunft),
            schreiben: (plan) => schreibeVerweise(owner, filePath, plan, bereichsWurzel),
          }),
        );
      } catch (err) {
        failed.push({ path: filePath, error: err && err.message ? err.message : String(err) });
        continue;
      }
      if (ausgang.unveraendert) continue;
      if (ausgang.ok === false) {
        const grund = ausgang.reason || ausgang.error || 'write-failed';
        const eintrag = { path: filePath, error: String(grund), code: ausgang.reason || null };
        if (ausgang.urteil) eintrag.urteil = ausgang.urteil;
        failed.push(eintrag);
        continue;
      }
      updated.push({ path: filePath, count: ausgang.count });
    }
    const ergebnis = ohneIndex ? { updated, failed, ohneIndex } : { updated, failed };
    return auskunft ? { ...ergebnis, auskunft } : ergebnis;
  }

  // Plant das Umschreiben am gelesenen Stand; ohne Änderung bleibt die Datei
  // unberührt.
  function planeVerweise(raw, renames, filePath, auskunft) {
    const result = computeLinkRewrites(raw, { renames, contextPath: filePath, ...auskunft });
    if (!result.changed) return { ok: false, unveraendert: true };
    // 4T-000847 (Epic 3E-000147): Ein Rewrite, der denselben Text ergibt, ist
    // keine Änderung. Beim reinen Umbenennen kam der Fall nicht vor (der
    // Basename ändert sich immer); das physische Verschieben einer
    // Kapitel-Datei lässt ihn genau eintreten, weil der Basename bleibt.
    // Ohne diesen Halt würde jede Datei mit einem Wiki-Link auf die bewegte
    // Datei unverändert neu geschrieben und historisiert.
    if (result.newContent === raw) return { ok: false, unveraendert: true };
    return { text: result.newContent, roh: raw, count: result.hits.length };
  }

  // Schreibt über den Baustein und protokolliert danach wie das Speichern. Der
  // Vor-Stand der Historie ist der gelesene Stand, gegen den der Baustein
  // vergleicht.
  async function schreibeVerweise(owner, filePath, plan, bereichsWurzel) {
    const recordHistory = (await resolveHistoryFor(owner, filePath, plan.text)).effective;
    const previousText = recordHistory ? await readPreviousTextFor(filePath) : null;
    const ergebnis = await ersetzeVerglichen(filePath, plan.text, {
      erwartet: plan.roh,
      markSelfWriting,
      bereichsWurzel,
    });
    if (!ergebnis || ergebnis.ok === false) return ergebnis;
    if (recordHistory) {
      const newTextNorm = plan.text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
      await recordMddOnSave(owner, filePath, previousText, newTextNorm);
    }
    return { ok: true, count: plan.count };
  }

  // 4T-000345 (Epic 3E-000062): Dry-Run fuer die Vorschau (4T-000346). Ermittelt pro
  // Kandidat die Trefferzahl ohne zu schreiben. `pairs` sind die geplanten
  // Umbenennungen; die alten Dateien existieren zum Vorschau-Zeitpunkt noch,
  // deshalb ist der Suchraum-Anker der alte Pfad.
  async function computeLinkUpdatePreview(owner, pairs, anchorAbsolute) {
    const renames = renamesFromPairs(pairs);
    const candidates = await collectMarkdownFilesInScope(owner, anchorAbsolute);
    const auskunft = await nachzugAuskunft(owner, anchorAbsolute, pairs);
    // 4T-003231: In der Vorschau liegen die Dateien noch am alten Ort; die
    // Auskunft des Öffnens entsteht deshalb hier selbst.
    if (auskunft) {
      auskunft.oeffnet = oeffnetAus(await oeffnenAuskunft(owner, pairs, anchorAbsolute));
    }
    const items = [];
    for (const filePath of candidates) {
      try {
        const raw = await fs.readFile(filePath, 'utf8');
        const result = computeLinkRewrites(raw, { renames, contextPath: filePath, ...auskunft });
        if (result.changed) items.push({ path: filePath, count: result.hits.length });
      } catch {
        /* Lesefehler ueberspringen; die Vorschau ist Best-Effort */
      }
    }
    return items;
  }

  /**
   * Eine Datei physisch umbenennen bzw. verschieben und die main-seitigen
   * Konsumenten nachziehen: Beobachtung, Begleit-Dateien, offene
   * Historien-Pakete samt Suspend-Markierung, Zuletzt-Liste und der Eintrag
   * im Kapitel-Baum eines Buches. Der Broadcast 'file:renamed' erreicht alle
   * Fenster. 4T-000999: aus dem IPC-Block herausgeloest; die Semantik ist
   * unveraendert.
   *
   * 4T-001789 (Epic 3E-000255): Die Bewegung selbst liegt jetzt in
   * companion-files.js und umfasst die Hauptdatei samt ihren Begleit-Dateien.
   * Alles Weitere dieser Funktion laeuft unveraendert und nur nach gelungener
   * Bewegung.
   *
   * @param {string} absolute Bisheriger Pfad.
   * @param {string} newPath Neuer Pfad.
   * @param {object} [opts]
   * @param {number[]} [opts.abstaende] Auslegung des Wiederhol-Fensters der
   *   Bewegung, wie bei `ersetzeDatei`. Fuer Pruefaelle, damit der
   *   Ausschoepfungs-Fall keine echte Zeit verwartet.
   * @returns {Promise<object>} { ok: true, bookDir } bzw. { ok: false, error }
   *   mit `code` 'companion', 'companion-exists' oder 'companion-rollback',
   *   wo eine Begleit-Datei den Fehlschlag verursacht hat.
   */
  async function renameSingleFile(absolute, newPath, opts = {}) {
    // 4T-001789: Vorab-Prüfung VOR jeder Bewegung. Läge am Zielnamen bereits
    // eine Beleg-Datei, überschriebe das Mitziehen sie kommentarlos; geprüft
    // wird deshalb, bevor auch nur die Beobachtung angefasst wird.
    const vorab = await pruefeBegleitZiele(absolute, newPath);
    if (!vorab.ok) return vorab;
    // 4T-000998: Die Beobachtung reist ueber moveWatchEntry mit; die Semantik
    // ist unveraendert (Watcher der alten Datei VOR dem Rename schliessen,
    // damit kein unlink-Event ('file:removed') die Tabs als fehlend markiert;
    // die Owner danach auf den neuen Pfad ummelden, bei einem Fehler zurueck
    // auf den alten). Bis dahin griff dieser Block selbst in die watchers-Map.
    // 4T-001789: Die Rücknahme einer halb vollzogenen Bewegung läuft IM Rückruf
    // und damit vor dieser Ummeldung: Ein zurückgenommener Zustand behält so
    // seine Beobachtung auf dem alten Pfad.
    //
    // Der eine Sonderfall ist die endgültig gescheiterte Rücknahme. Die
    // Rücknahme läuft rückwärts und bricht am ersten Fehlschlag ab; die
    // Hauptdatei ist ihr letzter Schritt und liegt dann in jedem Fall unter
    // dem NEUEN Pfad. Bliebe die Anwendung beim alten, hielte sie eine Datei
    // für geöffnet, die es dort nicht mehr gibt, und das nächste Speichern
    // legte unter dem alten Namen eine zweite an. Beobachtung, Historien-Pakete,
    // Zuletzt-Liste und Rundruf folgen deshalb der Wirklichkeit, und der
    // Fehlschlag wird danach trotzdem gemeldet.
    let ruecknahmeGescheitert = null;
    const bewegt = await moveWatchEntry(absolute, newPath, async () => {
      const ergebnis = await bewegeMitBegleitDateien(absolute, newPath, {
        abstaende: opts.abstaende,
      });
      if (!ergebnis.ok && ergebnis.code === 'companion-rollback') {
        ruecknahmeGescheitert = ergebnis;
        return { ok: true };
      }
      return ergebnis;
    });
    if (!bewegt.ok) return bewegt;
    // Offene Historien-Pakete und Suspend-Markierung auf den neuen Pfad.
    const oldKey = mddKeyOf(absolute);
    const newKey = mddKeyOf(newPath);
    if (mddOpenPackets.has(oldKey)) {
      mddOpenPackets.set(newKey, mddOpenPackets.get(oldKey));
      mddOpenPackets.delete(oldKey);
    }
    if (mddSuspendedPaths.has(oldKey)) {
      mddSuspendedPaths.delete(oldKey);
      mddSuspendedPaths.add(newKey);
    }
    // Recent-Files-Eintrag ersetzen (Position bleibt erhalten).
    // 4T-000999: Der Speicher entsteht erst mit loadStore, diese Fabrik aber
    // schon beim Programmstart — deshalb der Getter statt eines Werts.
    const store = getStore();
    if (store) {
      const recent = store.get('recentFiles', []);
      if (recent.includes(absolute)) {
        store.set(
          'recentFiles',
          recent.map((p) => (p === absolute ? newPath : p)),
        );
        applyMenuToAllWindows();
      }
    }
    // 4T-002641 (Epic 3E-000397, V5): Die gemerkte Lese-Position zieht mit,
    // auch wenn die Datei in keinem Fenster offen ist; jede Datei einer
    // Kaskade läuft hier einzeln durch. Ein Fehler lässt die bereits
    // vollzogene Bewegung nie scheitern.
    try {
      lesePositionen.benenneUm(absolute, newPath);
    } catch (err) {
      console.warn('Lese-Positionen: Umbenennen nicht nachgezogen:', absolute, err && err.message);
    }
    broadcast('file:renamed', { oldPath: absolute, newPath });
    // 4T-002460 (Epic 3E-000367, 3a): Quelle des Ereignisses `file-moved`. Jede
    // Bewegung der Anwendung läuft hier durch (Umbenennen samt Kaskade,
    // Verschieben eines Kapitels, Befehle `rename` und `move` eines Workflows);
    // was ein Workflow-Lauf bewegt, filtert der Ketten-Schutz aus 4T-002461:
    // Im Lauf-Zusammenhang eines Schritts trägt die Meldung das Kennzeichen
    // `lauf` (documents/self-write.js, Abschnitt «Lauf-Marke», Form 2).
    meldeWorkflowEreignis({
      type: 'file-moved',
      path: newPath,
      from: absolute,
      ...(selbstSchreib.istImWorkflowLauf() ? { lauf: true } : {}),
    });
    // 4T-000847 (Epic 3E-000147, Story 4S-000756): Ist die bewegte Datei Kapitel
    // eines Buches, fährt ihr Eintrag im Kapitel-Baum mit — beim Umbenennen
    // wie beim Verschieben, und unabhängig davon, ob das Buch gerade
    // geöffnet ist (die Zugehörigkeit hängt an der Begleitdatei, nicht am
    // Sitzungs-Zustand). Best-Effort nach vollzogener Bewegung: ein Fehler
    // hier lässt die Umbenennung nicht scheitern, sie ist bereits geschehen.
    // Den Zustands-Broadcast setzt der Aufrufer über sendBookStateForDirs,
    // damit eine Kaskade ihn einmal statt je Datei auslöst.
    let bookDir = null;
    try {
      const followed = await books.followChapterFileMove(absolute, newPath);
      if (followed.ok && followed.changed) bookDir = followed.bookDir;
      else if (!followed.ok) {
        console.error('[book-chapter] Nachtrag im Kapitel-Baum abgelehnt:', followed.error);
      }
    } catch (err) {
      console.error(
        '[book-chapter] Nachtrag im Kapitel-Baum fehlgeschlagen:',
        err && err.message ? err.message : err,
      );
    }
    // 4T-001364 (Epic 3E-000171): Ist die bewegte Datei die Start-Seite ihres
    // Bereichs, faehrt die Festlegung mit — gleiches Best-Effort-Muster wie der
    // Kapitel-Baum darueber. Eine eigene Nachfuehrungs-Mechanik entsteht dafuer
    // bewusst nicht (Entscheidung aus 4T-001363): Schlaegt der Nachtrag fehl,
    // faengt der Ungueltig-Fall beim naechsten Oeffnen den Rest ab.
    try {
      if (followAreaStartPage) await followAreaStartPage(absolute, newPath);
    } catch (err) {
      console.error(
        '[start-page] Nachtrag der Start-Seiten-Festlegung fehlgeschlagen:',
        err && err.message ? err.message : err,
      );
    }
    // 4T-002364 (Epic 3E-000184): Ist die bewegte Datei ein Workflow des
    // Workflow-Ordners, ziehen sein Tastenkürzel und seine Plätze unter die neue
    // Kommando-Kennung mit (workflows/workflow-binding-follow.js). Gleiches
    // Best-Effort-Muster: Die Bewegung ist geschehen und scheitert hieran nicht.
    try {
      if (followWorkflowBindings) await followWorkflowBindings(absolute, newPath);
    } catch (err) {
      console.error(
        '[workflow-belegung] Nachtrag der Belegungen fehlgeschlagen:',
        err && err.message ? err.message : err,
      );
    }
    // 4T-001789: Die Datei liegt am neuen Pfad und ist nachgezogen; gemeldet
    // wird trotzdem der Fehlschlag, denn ihre Beleg-Datei liegt noch am alten.
    if (ruecknahmeGescheitert) return { ...ruecknahmeGescheitert, bookDir };
    return { ok: true, bookDir };
  }

  return {
    collectMarkdownFilesInScope,
    renamesFromPairs,
    applyLinkUpdatesForRename,
    oeffnenAuskunft,
    computeLinkUpdatePreview,
    renameSingleFile,
  };
}

module.exports = { createLinkUpdate };
