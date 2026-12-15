// 4T-002163 (Epic 3E-000149): Die Kanaele der beiden Ausgaben des Foliensatzes
// (Stories 4S-001054 und 4S-001057).
//
// **Warum eine eigene Kanal-Gruppe** (Schnitt-Grund wie bei canvas-import.js):
// Die Zustaendigkeit laesst sich in einem Satz sagen — den Foliensatz einer
// Praesentation als PDF drucken und als Ordner mit HTML-Seiten schreiben. Der
// Dokument-Export (dialogs.js) liest die Seiten-Einstellungen aus dem Speicher
// und schreibt genau eine Datei; beides gilt hier nicht.
//
//   presentationPdf:print       printToPDF im Folien-Format (pdf-options.js,
//                               folienPdfOptionen), ohne Rand; der Zielpfad
//                               kommt aus dem vorhandenen pdf:chooseTarget.
//   presentationHtml:chooseFolder  Ordner-Wahl nach dem Muster der Bereichs-
//                               und Demo-Dialoge (openDirectory,
//                               createDirectory).
//   presentationHtml:write      alle Seiten in den Ziel-Ordner, jede Datei ueber
//                               den einen Schreibweg, der ganz oder gar nicht
//                               wirkt (Muster html:write).
//
// **Ziel-Ordner** (Entscheidung der Sitzung vom 2026-10-09): Ist der gewaehlte
// Ordner leer, neu oder traegt er schon einen Foliensatz-Export (index.html und
// folie-001.html), entstehen die Seiten darin; sonst in einem Unterordner
// `<Name>-Folien`, den der Anzeige-Prozess vorschlaegt. So bleibt ein fremder
// Ordnerinhalt unangetastet.
//
// **Rückfrage vor dem Ersetzen** (4T-003134, Stories 4S-001057 und 4S-001085;
// gilt für diesen Kanal und für den Bilder-Export, der die Bausteine von hier
// bezieht): Trägt das Ziel, der gewählte Ordner oder sein Unterordner, schon
// einen früheren Export, fragt die Ordner-Wahl, ob er ersetzt werden soll;
// «Abbrechen» ist Vorgabe. Die Antwort «Ersetzen» merkt sich der Hauptprozess
// je Fenster und Ziel, und der Schreib-Kanal verbraucht sie. Ohne sie schreibt
// er in keinen früheren Export, auch nicht auf einen Auftrag hin, der die
// Ordner-Wahl umgeht; der Anzeige-Prozess kann das Ersetzen also nicht selbst
// freigeben. Nach dem vollständig gelungenen Schreiben entfernt der Kanal die
// überzähligen Folien-Dateien des früheren Exports: nur gewöhnliche Dateien
// unmittelbar im Ziel, deren Name genau die Form hat, die der Export selbst
// schreibt, und deren Nummer über der neuen Folienzahl liegt. Alles andere
// bleibt liegen.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { ersetzeDateiOderWirf } = require('../documents/atomic-write');
const { folienPdfOptionen } = require('../../shared/pdf-options');

// Nur diese Namen schreibt der Kanal: die Startseite und die Folien-Seiten.
const SEITEN_NAME = /^(index|folie-\d{3,})\.html$/;
// Zeichen, die in einem Ordnernamen unter Windows nicht stehen duerfen.
const VERBOTEN = /[\\/:*?"<>|]/g;

/**
 * Bereinigt den vorgeschlagenen Unterordner-Namen.
 *
 * @param {unknown} name
 * @param {string} ersatz Name, wenn nichts uebrig bleibt.
 * @returns {string}
 */
function sichererOrdnerName(name, ersatz) {
  const roh = typeof name === 'string' ? name : '';
  const sauber = roh
    .replace(VERBOTEN, '_')
    .replace(/[. ]+$/, '')
    .trim();
  return sauber && sauber !== '.' && sauber !== '..' ? sauber : ersatz;
}

/**
 * Der Ordner, in den die Seiten geschrieben werden.
 *
 * @param {string} gewaehlt Der gewaehlte Ordner.
 * @param {string} unterordner Der bereinigte Name fuer den Unterordner.
 * @param {{readdir: Function}} [dateisystem] fuer Tests.
 * @returns {Promise<string>}
 */
async function zielOrdner(gewaehlt, unterordner, dateisystem = fs) {
  return (await beurteileZiel(gewaehlt, unterordner, KENN_DATEIEN, dateisystem)).ziel;
}

/** Kenn-Dateien eines früheren HTML-Exports. */
const KENN_DATEIEN = Object.freeze(['index.html', 'folie-001.html']);

/** Der Datei-Name der Seite einer Folie (0-basiert), wie der Anzeige-Prozess ihn bildet. */
function seitenName(index) {
  return `folie-${String(index + 1).padStart(3, '0')}.html`;
}

/**
 * Das Ziel eines Exports und ob dort schon ein früherer Export liegt.
 *
 * Fehlt der gewählte Ordner oder ist er leer, ist er das Ziel. Trägt er alle
 * Kenn-Dateien, ist er das Ziel und ein früherer Export. Sonst ist das Ziel
 * der Unterordner, und ein früherer Export liegt vor, wenn dieser besteht und
 * alle Kenn-Dateien trägt.
 *
 * @param {string} gewaehlt Der gewählte Ordner.
 * @param {string} unterordner Der bereinigte Name für den Unterordner.
 * @param {ReadonlyArray<string>} kennDateien Kenn-Dateien des Export-Wegs.
 * @param {{readdir: Function}} [dateisystem] für Tests.
 * @returns {Promise<{ziel: string, frueher: boolean}>}
 */
async function beurteileZiel(gewaehlt, unterordner, kennDateien, dateisystem = fs) {
  const liste = async (ordner) => {
    try {
      return await dateisystem.readdir(ordner);
    } catch (err) {
      if (err && err.code === 'ENOENT') return null;
      throw err;
    }
  };
  const traegtExport = (eintraege) => kennDateien.every((name) => eintraege.includes(name));
  const oben = await liste(gewaehlt);
  if (!oben || oben.length === 0) return { ziel: gewaehlt, frueher: false };
  if (traegtExport(oben)) return { ziel: gewaehlt, frueher: true };
  const ziel = path.join(gewaehlt, unterordner);
  const unten = await liste(ziel);
  return { ziel, frueher: Boolean(unten) && traegtExport(unten) };
}

/**
 * Merker der bestätigten Ziele, je Kanal-Gruppe ein eigener: Die Bestätigung
 * des einen Export-Wegs trägt im anderen nicht.
 *
 * @returns {{merke: (fenster: object|null, ziel: string) => void,
 *   einloesen: (fenster: object|null) => string|null}}
 */
function erzeugeBestaetigungen() {
  const bestaetigt = new WeakMap();
  return {
    merke(fenster, ziel) {
      if (fenster && typeof fenster === 'object') bestaetigt.set(fenster, ziel);
    },
    // Liefert das bestätigte Ziel des Fensters und vergisst es: Eine
    // Bestätigung gilt für genau einen Schreib-Auftrag.
    einloesen(fenster) {
      if (!fenster || typeof fenster !== 'object') return null;
      const ziel = bestaetigt.get(fenster) || null;
      bestaetigt.delete(fenster);
      return ziel;
    },
  };
}

/**
 * Die Rückfrage vor dem Ersetzen eines früheren Exports (Muster
 * locales:confirmReplace). «Abbrechen» ist Vorgabe und Antwort auf Escape:
 * Der Weg entfernt Dateien im Ordner des Anwenders.
 *
 * @param {object} angaben
 * @param {object} angaben.dialog Electron-Dialog-Modul.
 * @param {object|null} angaben.owner Fenster des Absenders.
 * @param {(win: object, key: string) => string} angaben.tForWindow
 * @param {string} angaben.ziel Vollständiger Pfad des Ziels.
 * @param {'Bilder'|'Html'} angaben.art Export-Weg, wählt Meldung und Detail.
 * @returns {Promise<boolean>} true bei «Ersetzen».
 */
async function frageErsetzen({ dialog, owner, tForWindow, ziel, art }) {
  const t = (k) => tForWindow(owner, `presentation.export.${k}`);
  const result = await dialog.showMessageBox(owner || undefined, {
    type: 'question',
    title: t('ersetzenTitel'),
    message: t(`ersetzen${art}Meldung`).replace('{ordner}', () => ziel),
    detail: t(`ersetzen${art}Detail`),
    buttons: [t('ersetzenKnopf'), t('ersetzenAbbrechen')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  return Boolean(result) && result.response === 0;
}

/**
 * Der Teil der Ordner-Wahl nach dem Dialog, für beide Export-Wege: beurteilt
 * das Ziel, fragt bei einem früheren Export und merkt die Antwort «Ersetzen».
 * Eine frühere Bestätigung des Fensters verfällt in jedem Fall.
 *
 * @param {object} angaben
 * @param {object} angaben.dialog
 * @param {object|null} angaben.owner
 * @param {(win: object, key: string) => string} angaben.tForWindow
 * @param {{merke: Function, einloesen: Function}} angaben.bestaetigungen
 * @param {string} angaben.gewaehlt Der gewählte Ordner, aufgelöst.
 * @param {unknown} angaben.unterordner Vorschlag des Anzeige-Prozesses.
 * @param {ReadonlyArray<string>} angaben.kennDateien
 * @param {'Bilder'|'Html'} angaben.art
 * @returns {Promise<boolean>} false, wenn der Anwender die Rückfrage abbricht.
 */
async function klaereErsetzen(angaben) {
  const { dialog, owner, tForWindow, bestaetigungen, gewaehlt, kennDateien, art } = angaben;
  bestaetigungen.einloesen(owner);
  const name = sichererOrdnerName(
    angaben.unterordner,
    tForWindow(owner, 'presentation.export.ordnerOhneName'),
  );
  let urteil;
  try {
    urteil = await beurteileZiel(gewaehlt, name, kennDateien);
  } catch {
    // Der Ordner lässt sich nicht lesen: keine Rückfrage, nichts gemerkt. Den
    // Fehlschlag meldet der Schreib-Kanal, der dasselbe liest.
    return true;
  }
  if (!urteil.frueher) return true;
  if (!(await frageErsetzen({ dialog, owner, tForWindow, ziel: urteil.ziel, art }))) return false;
  bestaetigungen.merke(owner, urteil.ziel);
  return true;
}

/**
 * Entfernt die überzähligen Folien-Dateien eines früheren Exports: gewöhnliche
 * Dateien unmittelbar in `ziel`, deren Name genau die Form des Exports hat und
 * deren Nummer über `anzahl` liegt. Die Namen kommen allein aus der
 * Verzeichnis-Liste; Unterordner, Verknüpfungen und jede andere Datei bleiben.
 *
 * @param {string} ziel Ordner des Exports.
 * @param {number} anzahl Zahl der Folien des neuen Exports.
 * @param {(index: number) => string} form Datei-Name einer Folie (0-basiert).
 * @param {{readdir: Function, lstat: Function, unlink: Function}} [dateisystem] für Tests.
 * @returns {Promise<number>} Zahl der entfernten Dateien.
 */
async function entferneUeberzaehlige(ziel, anzahl, form, dateisystem = fs) {
  const eintraege = await dateisystem.readdir(ziel, { withFileTypes: true });
  let entfernt = 0;
  for (const eintrag of eintraege) {
    if (!eintrag.isFile()) continue;
    const treffer = /^folie-(\d+)\./.exec(eintrag.name);
    if (!treffer) continue;
    const nummer = Number(treffer[1]);
    if (!Number.isSafeInteger(nummer) || nummer <= anzahl) continue;
    if (form(nummer - 1) !== eintrag.name) continue;
    const pfad = path.join(ziel, eintrag.name);
    // Zwischen Liste und Entfernen kann der Eintrag getauscht worden sein.
    if (!(await dateisystem.lstat(pfad)).isFile()) continue;
    await dateisystem.unlink(pfad);
    entfernt += 1;
  }
  return entfernt;
}

/**
 * Registriert die Kanaele der Foliensatz-Ausgaben.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion aus main.js.
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {object} deps.app Electron-App-Objekt.
 * @param {object} deps.dialog Electron-Dialog-Modul.
 * @param {(event: object) => object|null} deps.senderWindow Fenster des Absenders.
 * @param {(win: object, key: string) => string} deps.tForWindow Uebersetzung im Fenster-Kontext.
 * @param {object} [deps.logger] Vorgabe console.
 */
function registerPresentationExportIpc(handle, deps) {
  const { app, dialog, senderWindow, tForWindow, logger = console } = deps;
  const bestaetigungen = erzeugeBestaetigungen();

  // Wie pdf:print, aber im Folien-Format und ohne die Seiten-Einstellungen
  // des Dokument-Exports. Der Fenster-Hintergrund wird fuer die Druck-Dauer
  // weiss gestellt, aus demselben Grund wie dort (sonst ein dunkler Grund
  // unter jeder Seite im dunklen Farbschema).
  handle('presentationPdf:print', async (event, targetPath, size) => {
    if (typeof targetPath !== 'string' || !targetPath) {
      return { ok: false, error: 'presentationPdf:print ohne Pfad aufgerufen' };
    }
    const owner = senderWindow(event);
    if (!owner || owner.isDestroyed()) {
      return { ok: false, error: 'Fenster nicht mehr verfuegbar' };
    }
    const savedBackgroundColor = owner.getBackgroundColor();
    try {
      owner.setBackgroundColor('#ffffff');
      const buffer = await owner.webContents.printToPDF(
        folienPdfOptionen(typeof size === 'string' ? size : null),
      );
      const absolute = path.resolve(targetPath);
      await ersetzeDateiOderWirf(absolute, buffer);
      return { ok: true, path: absolute };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    } finally {
      if (!owner.isDestroyed() && savedBackgroundColor) {
        owner.setBackgroundColor(savedBackgroundColor);
      }
    }
  });

  // Ordner-Wahl. Vorgabe ist der Ordner des Dokuments; ein pfadloses Dokument
  // beginnt im Home-Verzeichnis.
  handle('presentationHtml:chooseFolder', async (event, params) => {
    const owner = senderWindow(event);
    // 4T-003134 (Epic 3E-000488): Jede neue Ordner-Wahl verwirft die alte
    // Bestätigung des Fensters, auch wenn der Anwender den Dialog abbricht.
    bestaetigungen.einloesen(owner);
    const vorgabe =
      params && typeof params.suggestedDir === 'string' && params.suggestedDir
        ? params.suggestedDir
        : app.getPath('home');
    const result = await dialog.showOpenDialog(owner || undefined, {
      title: tForWindow(owner, 'presentation.export.ordnerDialogTitel'),
      defaultPath: vorgabe,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const gewaehlt = path.resolve(result.filePaths[0]);
    const weiter = await klaereErsetzen({
      dialog,
      owner,
      tForWindow,
      bestaetigungen,
      gewaehlt,
      unterordner: params && params.unterordner,
      kennDateien: KENN_DATEIEN,
      art: 'Html',
    });
    return weiter ? { ok: true, path: gewaehlt } : { ok: false, canceled: true };
  });

  handle('presentationHtml:write', async (event, gewaehlt, unterordner, dateien) => {
    // Zuerst geholt, damit die Bestätigung in jedem Ausgang verbraucht ist.
    const owner = senderWindow(event);
    const bestaetigt = bestaetigungen.einloesen(owner);
    if (typeof gewaehlt !== 'string' || !gewaehlt) {
      return { ok: false, error: 'presentationHtml:write ohne Ordner aufgerufen' };
    }
    if (!Array.isArray(dateien) || dateien.length === 0) {
      return { ok: false, error: 'presentationHtml:write ohne Seiten aufgerufen' };
    }
    for (const datei of dateien) {
      if (
        !datei ||
        typeof datei.name !== 'string' ||
        !SEITEN_NAME.test(datei.name) ||
        typeof datei.text !== 'string'
      ) {
        return { ok: false, error: 'presentationHtml:write mit ungueltiger Seite aufgerufen' };
      }
    }
    try {
      const name = sichererOrdnerName(
        unterordner,
        tForWindow(owner, 'presentation.export.ordnerOhneName'),
      );
      const { ziel, frueher } = await beurteileZiel(path.resolve(gewaehlt), name, KENN_DATEIEN);
      if (frueher && bestaetigt !== ziel) {
        // Ein früherer Export wird nur nach der Rückfrage der Ordner-Wahl ersetzt.
        logger.warn('HTML-Export: Ersetzen eines früheren Exports ohne Bestätigung abgewiesen');
        return { ok: false, error: tForWindow(owner, 'presentation.export.pptxGrund.schreiben') };
      }
      await fs.mkdir(ziel, { recursive: true });
      for (const datei of dateien) {
        await ersetzeDateiOderWirf(path.join(ziel, datei.name), datei.text);
      }
      // Erst nach dem vollständig gelungenen Schreiben: Ein Fehlschlag davor
      // lässt den früheren Export bis auf die schon ersetzten Seiten stehen.
      if (frueher) {
        const nummern = dateien.map((d) => Number((/^folie-(\d+)\./.exec(d.name) || [0, 0])[1]));
        await entferneUeberzaehlige(ziel, Math.max(0, ...nummern), seitenName);
      }
      return { ok: true, path: ziel, name: path.basename(ziel) };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
}

module.exports = {
  registerPresentationExportIpc,
  zielOrdner,
  sichererOrdnerName,
  beurteileZiel,
  erzeugeBestaetigungen,
  klaereErsetzen,
  entferneUeberzaehlige,
  seitenName,
};
