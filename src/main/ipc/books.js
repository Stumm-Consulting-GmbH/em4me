// IPC-Kanal-Gruppe Buecher: Zustand des aktiven Buches, Oeffnen und Anlegen,
// Kapitel als Reiter, Struktur-Pflege des Kapitel-Baums, das physische
// Verschieben einer Kapitel-Datei und die Reparatur fehlender Kapitel.
//
// Auszug aus main.js, 4T-001000 (Epic 3E-000196). Kanal-Gruppe: books:*.
//
// Eigener Zustand: keiner; die Buch-Applikationen und die Umbenennen-Kaskade
// kommen als Deps. Die Block-Helfer moveBookChapterFile und
// reassignBookChapter bedienen je zwei Kanaele (Dialog-Weg und Pfad-Weg).
'use strict';

const path = require('node:path');
// 4T-002889 (Story 4S-001102): Schutz der Definition beim Verschieben einer
// Kapitel-Datei, die eine Datenbank beschreibt.
const { eingriffsAbweisung } = require('../database/eingriffs-schutz');
const books = require('../books/books');
// 4T-002068 (Epic 3E-000344): Regal eines Buches für die Grenze des Titelbilds.
const { shelfDirOfBook } = require('../books/shelves');
const { isInsideArea } = require('../area/area-path');
// 4T-001789 (Epic 3E-000255): Die Fehlschlag-Kennungen des Mitziehens erreichen
// den Anwender auch auf diesem Bedienweg.
const { BEGLEIT_CODES } = require('../documents/companion-files');
const { zielPruefungAlsArt } = require('./protected-dialog-target.js');
// 4T-003216: Das Verschieben einer Kapitel-Datei nimmt die Folgeteile mit.
const { createRenameCascade } = require('../documents/rename-cascade');

/**
 * Registriert die Buch-Kanaele.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {object} deps.dialog Electron-Dialog-Modul.
 * @param {(event: object) => object|null} deps.senderWindow Fenster des Absenders.
 * @param {(win: object, key: string) => string} deps.tForWindow Uebersetzung im Fenster-Kontext.
 * @param {(channel: string, ...args: any[]) => void} deps.broadcast Meldung an alle Fenster.
 * @param {(win: object) => number|null} deps.appIdOfWindow Applikation eines Fensters.
 * @param {Map} deps.activeBooks Aktives Buch je Applikation.
 * @param {Function} deps.bookPayloadFor Zustands-Paket des aktiven Buches.
 * @param {Function} deps.sendBookState Zustand an alle Fenster der Applikation melden.
 * @param {Function} deps.openBookApp Buch als eigene Applikation oeffnen.
 * @param {Function} deps.closeActiveBook Bindung des aktiven Buches loesen.
 * @param {Function} deps.reportNotABook Hinweis auf einen Ordner ohne Buch.
 * @param {Function} deps.openBookDialog "Buch oeffnen…" mit Ordner-Dialog.
 * @param {Function} deps.createBookDialog "Neues Buch…" mit Ordner- und Namens-Dialog.
 * @param {Function} deps.renameSingleFile Physische Umbenennung samt Nachzug.
 * @param {Function} deps.renamesFromPairs Umbenennungs-Paare fuer die Meldung.
 * @param {Function} deps.applyLinkUpdatesForRename Eingehende Links nachfuehren.
 */
function registerBooksIpc(handle, deps) {
  const {
    dialog,
    senderWindow,
    tForWindow,
    broadcast,
    appIdOfWindow,
    activeBooks,
    bookPayloadFor,
    sendBookState,
    openBookApp,
    closeActiveBook,
    reportNotABook,
    openBookDialog,
    createBookDialog,
    renameSingleFile,
    renamesFromPairs,
    applyLinkUpdatesForRename,
    // 4T-002827: Pruefung eines im Dialog gewaehlten Ziels gegen die
    // geschuetzten Ordner (channel-guard.js).
    checkTarget,
    areaOfWindow,
    eingriffsSchutz,
  } = deps;
  // 4T-003216: dieselbe Kaskade wie das Umbenennen (`ipc/rename.js`); ein
  // Aufrufer, der sie schon gebaut hat, gibt sie als `cascade` herein.
  const kaskade =
    deps.cascade ||
    createRenameCascade({
      subpages: deps.subpages,
      isMarkdownPath: deps.isMarkdownPath,
      renameSingleFile,
      // Die Meldung an das eigene Buch schickt der Kanal unten selbst
      // (sendBookState); die Meldung an weitere betroffene Bücher ist Zugabe.
      sendBookStateForDirs: deps.sendBookStateForDirs || (async () => {}),
      renamesFromPairs,
      applyLinkUpdatesForRename,
      broadcast,
    });

  // --- 4T-000843 (Epic 3E-000147): Buecher ----------------------------------------
  // Ein Namensraum `books` in der Preload-API; alle Handler beziehen sich auf
  // das aktive Buch der APPLIKATION des aufrufenden Fensters.

  // Zustand des aktiven Buches (Inhaltsverzeichnis-Panel, Lesefuehrung).
  handle('books:getState', (event) => bookPayloadFor(appIdOfWindow(senderWindow(event))));

  // --- 4T-001885 (Epic 3E-000189): Die eigenen Angaben des Buches ---------------
  //
  // Titel, Autor, Beschreibung und Titelbild aus dem Frontmatter der Buch-Datei
  // — dieselbe Stelle, aus der die Regal-Ansicht sie liest, und dieselbe, in die
  // der Eigenschaften-Editor schreibt. Der Einstellungs-Abschnitt bearbeitet sie,
  // er verlegt sie nicht (Story 4S-000994, AK6).
  //
  // Beide Kanaele beziehen sich wie alle uebrigen auf das aktive Buch der
  // APPLIKATION des aufrufenden Fensters. Damit haengt der Abschnitt an der
  // Bindung des Fensters und nicht am sichtbaren Dokument (AK13).
  //
  // 4T-002068 (Epic 3E-000344): Die Auskunft, ob das Titelbild gefunden ist,
  // gilt mit derselben Grenze wie die Regal-Ansicht: der Regal-Ordner, wenn das
  // Buch in einem Regal liegt, sonst der Buch-Ordner.
  handle('books:getInfo', async (event) => {
    const appId = appIdOfWindow(senderWindow(event));
    const bookDir = appId != null ? activeBooks.get(appId) : null;
    if (!bookDir) return { ok: false, error: 'no-book' };
    const regal = await shelfDirOfBook(bookDir);
    return books.readBookInfo(bookDir, regal || undefined);
  });

  // Rein schreibend auf die Buch-Datei; kein Zustands-Broadcast noetig, weil
  // der Kapitel-Baum unberuehrt bleibt. Ein offener Reiter der Buch-Datei zieht
  // ueber den Datei-Watcher nach wie bei jeder Aenderung von aussen.
  handle('books:setInfo', (event, werte) => {
    const appId = appIdOfWindow(senderWindow(event));
    const bookDir = appId != null ? activeBooks.get(appId) : null;
    if (!bookDir) return { ok: false, error: 'no-book' };
    return books.writeBookInfo(bookDir, werte);
  });

  // "Buch oeffnen…" mit Ordner-Dialog (identische Strecke wie der
  // Menue-Eintrag; der Menue-Klick ruft dieselbe Funktion).
  handle('books:openDialog', (event) => openBookDialog(senderWindow(event)));

  // "Neues Buch…": Eltern-Ordner und Name in einem Dialog, danach Anlage und
  // Oeffnen.
  handle('books:createDialog', (event) => createBookDialog(senderWindow(event), { checkTarget }));

  // "Buch schliessen": loest die Bindung, die Reiter bleiben offen.
  handle('books:close', (event) => closeActiveBook(appIdOfWindow(senderWindow(event))));

  // Direkter Pfad-Einstieg ohne Dialog (Muster area:openPath und
  // demoArea:createAt): identische Strecke ab der Ordner-Wahl, damit beide
  // Wege ohne den nativen Dialog automatisiert pruefbar sind.
  handle('books:openPath', async (event, bookDir) => {
    if (typeof bookDir !== 'string' || !bookDir) return { ok: false, error: 'invalid path' };
    const owner = senderWindow(event);
    const opened = await openBookApp(bookDir, owner);
    if (!opened.ok && (opened.error === 'no-book' || opened.error === 'invalid')) {
      await reportNotABook(owner, bookDir, opened.error);
    }
    return opened;
  });

  handle('books:createAt', async (event, params) => {
    const owner = senderWindow(event);
    const parentDir = params && typeof params.parentDir === 'string' ? params.parentDir : '';
    const name = params && typeof params.name === 'string' ? params.name : '';
    if (!parentDir) return { ok: false, error: 'invalid path' };
    const created = await books.createBook(parentDir, name);
    if (!created.ok) return created;
    return openBookApp(created.bookDir, owner);
  });

  // Kapitel als Reiter oeffnen (Klick im Inhaltsverzeichnis). Der Pfad ist
  // buch-relativ; die Aufloesung bleibt im Main, damit der Renderer den
  // Buch-Ordner nicht selbst zusammensetzt und kein Pfad-Ausbruch entsteht.
  handle('books:openChapter', async (event, relPath) => {
    const owner = senderWindow(event);
    const appId = appIdOfWindow(owner);
    const bookDir = appId != null ? activeBooks.get(appId) : null;
    if (!bookDir) return { ok: false, error: 'no-book' };
    if (typeof relPath !== 'string' || relPath === '') return { ok: false, error: 'invalid-path' };
    const target = path.resolve(bookDir, relPath);
    // Zweite Linie gegen Ausbrueche ('../'): die Kapitel-Datei liegt immer
    // im Buch-Ordner. isInsideArea ist die eine Innerhalb-Pruefung der App
    // und entscheidet hier ueber denselben Vergleich.
    if (!isInsideArea(bookDir, target)) return { ok: false, error: 'outside-book' };
    if (!owner || owner.isDestroyed()) return { ok: false, error: 'no-window' };
    // Derselbe Kanal wie Explorer-Doppelklick: der Renderer oeffnet in der
    // aktiven Pane und zieht seine Bereichs-Grenze wie bei jeder Datei.
    owner.webContents.send('file:openExternal', [target]);
    return { ok: true, path: target };
  });

  // --- 4T-000845 (Story 4S-000754): Struktur-Pflege des Kapitel-Baums -------------
  // Beide Handler aendern ausschliesslich die Deklaration in der Begleitdatei;
  // keine Kapitel-Datei wird bewegt oder umbenannt. Nach einer erfolgreichen
  // Aenderung meldet sendBookState den frisch von der Platte gelesenen Zustand
  // an alle Fenster der Applikation — der Renderer haelt keinen eigenen Baum.

  // EINE Baum-Operation je Aufruf (Drag-and-Drop-Ablage, Tastatur-Geste,
  // Ein- und Aushaengen). Eine abgelehnte Operation schreibt nichts und
  // liefert die Fehler-Kennung des Kern-Moduls zur Uebersetzung im Renderer.
  handle('books:applyTreeOp', async (event, op) => {
    const appId = appIdOfWindow(senderWindow(event));
    const bookDir = appId != null ? activeBooks.get(appId) : null;
    if (!bookDir) return { ok: false, error: 'no-book' };
    const result = await books.applyTreeOp(bookDir, op);
    if (!result.ok) return { ok: false, error: result.error };
    await sendBookState(appId);
    return { ok: true };
  });

  // --- 4T-000847 (Story 4S-000756): Kapitel-Datei physisch verschieben -----------
  //
  // Die Bewegung läuft über DIESELBE Strecke wie das Umbenennen: für die
  // bestehende Kaskade ist ein Verschieben ein Pfadwechsel. renameSingleFile
  // bewegt die Datei samt Watcher, Begleit-.mdd, offenen Historien-Paketen und
  // Zuletzt-Liste und führt dabei den Kapitel-Baum-Eintrag nach;
  // applyLinkUpdatesForRename schreibt anschließend die eingehenden Links um
  // (4T-000345). Ein zweiter Rewrite-Weg entsteht dadurch nicht.
  // 4T-003216: Seither läuft sie über die Kaskade selbst (`rename-cascade.js`),
  // damit die Folgeteile eines geteilten Kapitels mitziehen; bis dahin bewegte
  // der Kanal allein die Kopf-Datei.
  //
  // Ergebnis { ok: true, relPath, path, linkUpdate } bzw.
  // { ok: false, error } mit den Kennungen aus books.planChapterFileMove plus
  // 'no-book', 'canceled', 'failed' und den Abweisungen der Ziel-Prüfung
  // 'protectedFolder' und 'targetUnchecked'; übersetzt wird erst im Renderer.
  async function moveBookChapterFile(event, relPath, targetDir) {
    const owner = senderWindow(event);
    const appId = appIdOfWindow(owner);
    const bookDir = appId != null ? activeBooks.get(appId) : null;
    if (!bookDir) return { ok: false, error: 'no-book' };
    const plan = await books.planChapterFileMove(bookDir, relPath, targetDir);
    if (!plan.ok) return { ok: false, error: plan.error };
    // Zusatzpunkt zu 4T-002654 (Befund vom 2026-11-22, Entscheidung der
    // Steuerung vom 2026-12-05): Liegt das Buch selbst in einem geschützten
    // Ordner oder enthält es einen, könnte das Verschieben dort anlegen oder
    // entfernen. Geprüft werden deshalb vor dem Bewegen die Quelle (sie
    // verschwindet, Umfang Schreiben) und das Ziel (Umfang Anlegen); die
    // Abweisung kommt als Fehler-Art zurück wie bei den übrigen Buch-Kanälen.
    // 4T-003216: Die Folgeteile eines geteilten Kapitels ziehen mit. Die Paare
    // bildet die Kaskade des Umbenennens, hier ohne die Unterseiten: Sie bleiben
    // beim Verschieben eines Kapitels an ihrem Ort, wie es das Handbuch
    // beschreibt (von der Steuerung entschieden am 2026-12-16).
    const pairs = await kaskade.cascadePairs(plan.sourcePath, plan.targetPath, {
      subpages: false,
    });
    const pruefeQuelle = zielPruefungAlsArt(checkTarget, 'books:moveChapterFile', 'write');
    const pruefeZiel = zielPruefungAlsArt(checkTarget, 'books:moveChapterFile', 'create');
    if (pruefeQuelle && pruefeZiel) {
      for (const pair of pairs) {
        const abweisung = (await pruefeQuelle(pair.from)) || (await pruefeZiel(pair.to));
        if (abweisung) return { ok: false, error: abweisung };
      }
    }
    // 4T-002889: Vor der Bewegung das Recht «Definition ändern», wenn die
    // Kapitel-Datei eine Tabelle oder einen Steckbrief trägt. Eine Abweisung
    // lässt die Datei an ihrem Ort. 4T-003216: geprüft wird jede Datei der
    // Kaskade, wie beim Umbenennen von Hand.
    if (eingriffsSchutz) {
      const area = typeof areaOfWindow === 'function' ? areaOfWindow(owner) : null;
      const urteil = await eingriffsSchutz.pruefeDateien({
        pfade: pairs.map((p) => p.from),
        bereichsWurzel: area ? area.rootPath : null,
      });
      if (urteil.abgewiesen) return eingriffsAbweisung(urteil, (k) => tForWindow(owner, k));
    }
    // Die Kaskade prüft alle Ziele vor der ersten Bewegung (auch auf verwaiste
    // Teile gleichen Namens im Ziel-Ordner), bewegt je Datei über
    // renameSingleFile, zieht die Zuordnungs-Zeilen nach und führt die
    // eingehenden Links samt Rundmeldung nach.
    const moved = await kaskade.runCascade(owner, pairs, { anchorNew: plan.targetPath });
    if (!moved.ok) {
      // 4T-003024: Ziel belegt oder nach der Prüfung des Plans entstanden,
      // nichts bewegt. 4T-003216, Nachtrag vom 2026-12-23: Belegt ein übrig
      // gebliebener Teil eines früher geteilten Dokuments den Namen, geht die
      // Datei mit, damit die Meldung sie nennt.
      if (moved.code === 'exists') {
        if (!moved.orphanPart) return { ok: false, error: 'exists' };
        return { ok: false, error: 'exists', orphanPart: true, conflictPath: moved.conflictPath };
      }
      // Nachtrag vom 2026-12-23 (Antwort 122): Eine Datei mit dem Namen eines
      // Teils bliebe zurück; nichts bewegt, das Buch-Panel nennt sie.
      if (moved.code === 'partForeign') {
        return { ok: false, error: moved.code, ausgelassen: moved.ausgelassen };
      }
      // 4T-001789 (Epic 3E-000255): Der Code des Mitziehens wird als `error`
      // durchgereicht, damit das Buch-Panel denselben Text zeigt wie der
      // Umbenennen-Dialog; alles Uebrige bleibt beim allgemeinen 'failed'.
      if (BEGLEIT_CODES.includes(moved.code)) {
        return {
          ok: false,
          error: moved.code,
          detail: moved.error,
          ...(moved.companionPath ? { companionPath: moved.companionPath } : {}),
          ...(moved.from ? { from: moved.from, to: moved.to } : {}),
        };
      }
      // Ein Teilfehler mitten in der Kaskade: Der Baum-Eintrag der bereits
      // bewegten Dateien ist nachgezogen, der Zustand geht deshalb hinaus.
      if (moved.renamedCount > 0) await sendBookState(appId);
      return { ok: false, error: 'failed', detail: moved.error };
    }
    const linkUpdate = moved.linkUpdate;
    // Der Baum-Nachzug hängt an renameSingleFile; eine nicht eingehängte
    // Datei bleibt nicht eingehängt und meldet dort keinen Buch-Ordner. Der
    // Zustand geht trotzdem raus, weil sich ihr Pfad im Abschnitt „nicht
    // eingehängt" geändert hat.
    await sendBookState(appId);
    return { ok: true, relPath: plan.newRelPath, path: plan.targetPath, linkUpdate };
  }

  // Ziel-Ordner über den nativen Ordner-Dialog wählen. Der Dialog startet im
  // Buch-Ordner; ein Ziel außerhalb weist planChapterFileMove ab (AK4).
  handle('books:moveChapterFile', async (event, relPath) => {
    const owner = senderWindow(event);
    const appId = appIdOfWindow(owner);
    const bookDir = appId != null ? activeBooks.get(appId) : null;
    if (!bookDir) return { ok: false, error: 'no-book' };
    const result = await dialog.showOpenDialog(owner || undefined, {
      title: tForWindow(owner, 'book.moveDialogTitle'),
      defaultPath: bookDir,
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    return moveBookChapterFile(event, relPath, result.filePaths[0]);
  });

  // Dialogfreier Pfad-Einstieg (Muster books:openPath und demoArea:createAt):
  // identische Strecke ab der Ordner-Wahl, damit das Verschieben ohne den
  // nativen Dialog automatisiert prüfbar ist.
  handle('books:moveChapterFileTo', (event, params) =>
    moveBookChapterFile(
      event,
      params && typeof params.relPath === 'string' ? params.relPath : '',
      params && typeof params.targetDir === 'string' ? params.targetDir : '',
    ),
  );

  // --- 4T-000848 (Story 4S-000757): Reparatur fehlender Kapitel -------------------
  //
  // Beide Handler aendern hoechstens die Deklaration; keine Datei wird bewegt,
  // angelegt oder geloescht. Der Suchraum und die Grenze des Ziels sind der
  // Buch-Ordner (wie beim Verschiebe-Weg), und ein Vorschlag wird nie von
  // selbst ausgefuehrt: books.suggestMissingChapters liefert nur Funde, die
  // Zuordnung ist ein eigener Aufruf aus dem Panel (Epic-Entscheidung 6).

  // Namensgleiche Dateien an anderer Stelle des Buch-Ordners (Vorschlags-Liste
  // des Panels). Rein lesend, deshalb ohne Zustands-Meldung.
  handle('books:suggestMissing', async (event, missingPath) => {
    const appId = appIdOfWindow(senderWindow(event));
    const bookDir = appId != null ? activeBooks.get(appId) : null;
    if (!bookDir) return { ok: false, error: 'no-book' };
    return books.suggestMissingChapters(bookDir, missingPath);
  });

  // Eine Zuordnung; `newPath` kommt buch-relativ (angenommener Vorschlag) oder
  // absolut (Datei-Dialog). Nach Erfolg meldet sendBookState den frisch
  // gelesenen Zustand, womit die Zeile ihre Fehl-Markierung verliert.
  async function reassignBookChapter(event, missingPath, newPath) {
    const appId = appIdOfWindow(senderWindow(event));
    const bookDir = appId != null ? activeBooks.get(appId) : null;
    if (!bookDir) return { ok: false, error: 'no-book' };
    const result = await books.reassignChapter(bookDir, missingPath, newPath);
    if (!result.ok) return { ok: false, error: result.error };
    await sendBookState(appId);
    return { ok: true, relPath: result.relPath };
  }

  handle('books:reassignChapter', (event, params) =>
    reassignBookChapter(
      event,
      params && typeof params.missingPath === 'string' ? params.missingPath : '',
      params && typeof params.newPath === 'string' ? params.newPath : '',
    ),
  );

  // Datei-Wahl ueber den nativen Dialog, wenn es keinen namensgleichen Fund
  // gibt. Der Dialog startet im Buch-Ordner und filtert auf Markdown; die
  // Grenze zieht books.reassignChapter unabhaengig davon nach (der Dialog
  // liesse ein Ziel ausserhalb zu).
  handle('books:reassignChapterDialog', async (event, missingPath) => {
    const owner = senderWindow(event);
    const appId = appIdOfWindow(owner);
    const bookDir = appId != null ? activeBooks.get(appId) : null;
    if (!bookDir) return { ok: false, error: 'no-book' };
    const result = await dialog.showOpenDialog(owner || undefined, {
      title: tForWindow(owner, 'book.reassignDialogTitle'),
      defaultPath: bookDir,
      properties: ['openFile'],
      filters: [
        {
          name: tForWindow(owner, 'dialog.filterMarkdown'),
          extensions: ['md', 'markdown', 'mdown', 'mkd'],
        },
      ],
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    return reassignBookChapter(event, missingPath, result.filePaths[0]);
  });

  // "Neues Kapitel": legt die leere Markdown-Datei an und haengt sie ein.
  // `parentPath` ist buch-relativ (null = oberste Ebene) und bestimmt zugleich
  // den Ordner der neuen Datei.
  handle('books:createChapter', async (event, params) => {
    const appId = appIdOfWindow(senderWindow(event));
    const bookDir = appId != null ? activeBooks.get(appId) : null;
    if (!bookDir) return { ok: false, error: 'no-book' };
    const parentPath = params && typeof params.parentPath === 'string' ? params.parentPath : null;
    const name = params && typeof params.name === 'string' ? params.name : '';
    const result = await books.createChapter(bookDir, parentPath, name);
    if (!result.ok) return { ok: false, error: result.error };
    await sendBookState(appId);
    return { ok: true, relPath: result.relPath, path: result.path };
  });
}

module.exports = { registerBooksIpc };
