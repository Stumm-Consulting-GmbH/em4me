// Datei-Watching mit Refcounting ueber Fenster-IDs: Beobachtung anlegen und
// freigeben, Rueckfall auf den Abfrage-Betrieb bei Netz-Freigaben und der
// Umzug einer Beobachtung beim Umbenennen bzw. Verschieben.
//
// Auszug aus main.js, 4T-000998 (Epic 3E-000196).
//
// Eigentuemer-Zustand dieses Moduls:
//   watchers : Map<filePath, { watcher, owners: Set<webContents.id>, polling }>
//
// Fremder Zustand (die Fenster-Registry) kommt als Getter, weil die
// Fenster-Verwaltung ihrerseits unwatchAllForOwner braucht.
'use strict';

const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const chokidar = require('chokidar');
const netzPfade = require('./network-paths');
const selbstSchreib = require('./self-write');
const { pathCompareKey } = require('../../shared/platform.js');

// 4T-000947: dieselbe Instanz wie in der Verdrahtung (Modul-Singleton ueber den
// Require-Cache). Seit 4T-002891 (Epic 3E-000454) der eigene Stand samt
// speicherndem Fenster statt nur der Ja-Nein-Auskunft.
const eigenerStand = selbstSchreib.eigenerStand;

// 4T-002891: Grund, den eine Meldung 'file:changed' an ein Fenster mitgibt,
// wenn die Datei in einem anderen Fenster derselben Anwendung gespeichert wurde.
const GRUND_ANDERES_FENSTER = 'anderesFenster';

// 4T-002932 AK6 (Fehler 4 der Abnahme vom 2026-11-28): Die Bibliothek meldet
// eine Änderung nur, wenn die Änderungszeit von der zuletzt gesehenen abweicht
// (Datei-Ereignisse) oder jünger ist (Abfrage-Betrieb), im Abfrage-Betrieb auch
// bei anderer Größe. Eine Kopie von außen, die die Änderungszeit ihrer Quelle
// mitnimmt, fiel damit durch, und das Fenster zeigte weiter den alten Stand.
// Seither entscheidet der Inhalt: Jedes Ereignis der Bibliothek, auch das rohe
// vor ihrem Zeit-Filter, stößt eine Prüfung an, und gemeldet wird, wenn die
// Prüfsumme des Inhalts von der zuletzt gesehenen abweicht. Das rohe Ereignis
// wartet länger als die Bibliothek bis zum Abschluss des Schreibens
// (`awaitWriteFinish` unten), damit sie den gewöhnlichen Fall zuerst meldet;
// derselbe Inhalt geht danach kein zweites Mal hinaus.
const ROH_NACHLAUF_MS = 400;

/**
 * Prüfsumme des Datei-Inhalts, null, wenn die Datei nicht lesbar ist.
 *
 * @param {string} filePath Pfad der Datei.
 * @returns {Promise<string|null>} SHA-256 als Hex-Text.
 */
async function inhaltsKennung(filePath) {
  try {
    const inhalt = await fsp.readFile(filePath);
    return crypto.createHash('sha256').update(inhalt).digest('hex');
  } catch {
    return null;
  }
}

// 4T-002932 AK6: Ein geschlossener Beobachter löst keine Prüfung mehr aus.
function stoppeNachlauf(entry) {
  if (entry && entry.rohTimer) clearTimeout(entry.rohTimer);
  if (entry) entry.rohTimer = null;
}

/**
 * Baut die Datei-Beobachtung.
 *
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {() => Map} deps.windows Fenster-Registry (Ziel der Meldungen).
 * @returns {object} Beobachtungs-API dieses Moduls.
 */
function createFileWatching(deps) {
  const { windows } = deps;

  // File-Watcher pro Datei mit Refcounting ueber Fenster-IDs.
  //   filePath -> { watcher, owners: Set<webContents.id> }
  const watchers = new Map();

  function watchFile(filePath, ownerId) {
    let entry = watchers.get(filePath);
    if (!entry) {
      // 4T-000946 (Story 4S-000005): Auf Netz-Freigaben kommen die nativen
      // Datei-Ereignisse unzuverlaessig; dort laeuft die Beobachtung im
      // Abfrage-Betrieb. Lokale Pfade behalten die nativen Ereignisse.
      const watcher = chokidar.watch(filePath, {
        awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 },
        ignoreInitial: true,
        ...netzPfade.watchOptionenFuer(filePath),
      });
      entry = {
        watcher,
        owners: new Set(),
        polling: !!netzPfade.istNetzPfad(filePath),
        // 4T-002932 AK6: zuletzt gesehener Inhalt, Kette der Prüfungen und
        // Nachlauf des rohen Ereignisses.
        kennung: inhaltsKennung(filePath),
        pruefung: Promise.resolve(),
        rohTimer: null,
      };
      watchers.set(filePath, entry);
      const eintrag = entry;

      // 4T-002932 AK6: Gemeldet wird, wenn der Inhalt von dem zuletzt
      // gesehenen abweicht. Die Prüfungen laufen nacheinander, damit Bibliothek
      // und rohes Ereignis denselben Inhalt nicht beide melden.
      // Ein gescheitertes Glied wird am Kettenende gefangen und protokolliert;
      // ohne den Fang liefe die abgelehnte Kette in die Auffang-Ebene des
      // Haupt-Prozesses, die das Programm beendet (Zweitblick, Behebungen der
      // Abnahme 001, Runde 1, Nr. 1). Als gesehen gilt ein Inhalt erst nach
      // gelungener Meldung; scheitert sie, meldet die nächste Prüfung ihn
      // erneut (Runde 2, Nr. 1).
      const pruefe = () => {
        eintrag.pruefung = eintrag.pruefung
          .then(async () => {
            if (watchers.get(filePath) !== eintrag) return;
            const vorher = await eintrag.kennung;
            const jetzt = await inhaltsKennung(filePath);
            if (jetzt === null || jetzt === vorher) return;
            await melde();
            eintrag.kennung = jetzt;
          })
          .catch((err) => {
            console.warn('Datei-Beobachtung: Prüfung gescheitert:', filePath, err && err.message);
          });
        return eintrag.pruefung;
      };
      watcher.on('change', pruefe);
      watcher.on('raw', (ereignis) => {
        if (ereignis !== 'change' && ereignis !== 'rename') return;
        clearTimeout(eintrag.rohTimer);
        eintrag.rohTimer = setTimeout(pruefe, ROH_NACHLAUF_MS);
      });

      const melde = async () => {
        // Eigene Schreibvorgaenge nicht als externer Change melden; eine
        // abweichende (echte externe) Aenderung im Self-Writing-Fenster
        // wird durchgelassen (M-15, 4T-000173).
        //
        // 4T-002891 (Epic 3E-000454, Entscheidung des Auftraggebers «102 A»):
        // Hat ein Fenster gespeichert, gilt die Unterdrueckung nur fuer dieses
        // Fenster. Die uebrigen Fenster derselben Datei gehen den Weg einer
        // fremden Aenderung (unveraendert: still nachladen; geaendert: sofort
        // der Konflikt-Dialog), mit dem Grund «anderes Fenster» fuer den Satz
        // im Dialog. Vorher erfuhren sie nichts und zeigten weiter den alten
        // Stand. Ein eigener Stand ohne Fenster bleibt fuer alle unterdrueckt.
        const eigen = await eigenerStand(filePath);
        if (eigen && eigen.fenster == null) return;
        for (const id of eintrag.owners) {
          if (eigen && id === eigen.fenster) continue;
          const win = windows().get(id);
          if (!win || win.isDestroyed()) continue;
          if (eigen)
            win.webContents.send('file:changed', filePath, { grund: GRUND_ANDERES_FENSTER });
          else win.webContents.send('file:changed', filePath);
        }
      };
      watcher.on('unlink', () => {
        for (const id of entry.owners) {
          const win = windows().get(id);
          if (win && !win.isDestroyed()) win.webContents.send('file:removed', filePath);
        }
      });
      // W-04 (4T-000309): Watcher-Fehler behandeln (z.B. wegfallendes Netz-
      // laufwerk). Ohne Handler wuerde chokidars EventEmitter ein unbehandeltes
      // 'error'-Event werfen und koennte den Main-Prozess abbrechen; backlinks.js
      // behandelt denselben Fall bereits (B-21).
      watcher.on('error', (err) => {
        console.warn('Datei-Watcher-Fehler:', filePath, err && err.message);
        stoppeNachlauf(eintrag);
        try {
          watcher.close();
        } catch {
          /* ignore */
        }
        watchers.delete(filePath);
      });
    }
    entry.owners.add(ownerId);
    // Die Laufwerks-Liste wird nachgelagert ermittelt und liegt beim ersten
    // Oeffnen womoeglich noch nicht vor. Wer auf einem gemappten Netzlaufwerk
    // liegt, wird deshalb nachtraeglich umgestellt, sobald sie da ist — sonst
    // haette die Zusage von der Startreihenfolge abgehangen.
    netzPfade.beiErmittlung(() => stelleAufAbfrageUmFallsNoetig(filePath));
  }

  // Setzt einen bereits laufenden Beobachter neu auf, wenn sich herausstellt,
  // dass sein Pfad auf einer Netz-Freigabe liegt. Die Besitzer bleiben erhalten.
  function stelleAufAbfrageUmFallsNoetig(filePath) {
    const entry = watchers.get(filePath);
    if (!entry || entry.polling) return;
    if (!netzPfade.istNetzPfad(filePath)) return;
    const owners = entry.owners;
    stoppeNachlauf(entry);
    try {
      entry.watcher.close();
    } catch {
      /* ein nicht schliessbarer Beobachter darf die Umstellung nicht verhindern */
    }
    watchers.delete(filePath);
    const ersterOwner = owners.values().next().value;
    if (ersterOwner === undefined) return;
    watchFile(filePath, ersterOwner);
    const neu = watchers.get(filePath);
    if (neu) for (const id of owners) neu.owners.add(id);
  }

  async function unwatchFile(filePath, ownerId) {
    const entry = watchers.get(filePath);
    if (!entry) return;
    entry.owners.delete(ownerId);
    if (entry.owners.size === 0) {
      stoppeNachlauf(entry);
      await entry.watcher.close();
      watchers.delete(filePath);
      // 4T-000947: Mit dem Ende der Beobachtung wird der gemerkte Eigen-Stand
      // gegenstandslos — es kommt keine Meldung mehr, die er einordnen koennte.
      selbstSchreib.vergiss(filePath);
    }
  }

  async function unwatchAllForOwner(ownerId) {
    const toClose = [];
    for (const [p, entry] of watchers.entries()) {
      if (entry.owners.has(ownerId)) {
        entry.owners.delete(ownerId);
        if (entry.owners.size === 0) toClose.push(p);
      }
    }
    for (const p of toClose) {
      const entry = watchers.get(p);
      if (entry) {
        stoppeNachlauf(entry);
        await entry.watcher.close();
        watchers.delete(p);
        selbstSchreib.vergiss(p);
      }
    }
  }

  async function unwatchAll() {
    for (const [p, entry] of watchers.entries()) {
      stoppeNachlauf(entry);
      await entry.watcher.close();
      selbstSchreib.vergiss(p);
    }
    watchers.clear();
  }

  /**
   * Beobachtung einer Datei ueber eine Bewegung hinweg mitfuehren.
   *
   * Der Beobachter der alten Datei wird VOR der Bewegung geschlossen, damit
   * kein unlink-Ereignis ('file:removed') die Tabs als fehlend markiert; die
   * Besitzer werden danach auf den neuen Pfad umgemeldet. Scheitert die
   * Bewegung, kommt die alte Beobachtung zurueck und der Zustand bleibt
   * konsistent. 4T-000998: aus dem IPC-Block herausgeloest, der bis dahin selbst
   * in die watchers-Map griff; die Semantik ist unveraendert.
   *
   * @param {string} oldPath Bisheriger Pfad.
   * @param {string} newPath Neuer Pfad.
   * @param {() => Promise<{ok: boolean}>} performMove Die eigentliche Bewegung.
   * @returns {Promise<object>} Ergebnis von performMove, unveraendert.
   */
  async function moveWatchEntry(oldPath, newPath, performMove) {
    const watchEntry = watchers.get(oldPath);
    const watchOwners = watchEntry ? [...watchEntry.owners] : [];
    if (watchEntry) {
      stoppeNachlauf(watchEntry);
      try {
        await watchEntry.watcher.close();
      } catch {
        /* ignore */
      }
      watchers.delete(oldPath);
    }
    const result = await performMove();
    if (!result.ok) {
      for (const id of watchOwners) watchFile(oldPath, id);
      return result;
    }
    for (const id of watchOwners) watchFile(newPath, id);
    return result;
  }

  /**
   * Meldet eine Änderung eines beobachteten Dokuments, die die Beobachtung
   * selbst nicht sieht, an alle Fenster, die es beobachten (4T-002812,
   * Epic 3E-000444).
   *
   * Beobachtet wird je Dokument allein der Pfad, unter dem es geöffnet ist,
   * bei einem geteilten Dokument also die Kopf-Datei. Schreibt ein Text-Befehl
   * nur einen Folgeteil, bleibt die Kopf-Datei unverändert, und ohne diese
   * Meldung zeigte ein unverändert geöffnetes Dokument weiter den alten Stand.
   * Es geht dieselbe Meldung hinaus wie bei einer Änderung der Kopf-Datei
   * ('file:changed'), mit dem Pfad der Beobachtung, unter dem das Fenster den
   * Reiter führt; ein ungespeicherter Reiter fragt dort wie gewohnt nach.
   *
   * @param {string} filePath Pfad der Kopf-Datei; Schreibweise wie der Index.
   * @returns {number} Zahl der benachrichtigten Fenster.
   */
  function meldeDateiAenderung(filePath) {
    if (typeof filePath !== 'string' || !filePath) return 0;
    let pfad = watchers.has(filePath) ? filePath : null;
    if (!pfad) {
      const gesucht = pathCompareKey(filePath);
      for (const p of watchers.keys()) if (pathCompareKey(p) === gesucht) pfad = p;
    }
    const entry = pfad ? watchers.get(pfad) : null;
    if (!entry) return 0;
    let gemeldet = 0;
    for (const id of entry.owners) {
      const win = windows().get(id);
      if (win && !win.isDestroyed()) {
        win.webContents.send('file:changed', pfad);
        gemeldet += 1;
      }
    }
    return gemeldet;
  }

  return {
    watchFile,
    unwatchFile,
    unwatchAllForOwner,
    unwatchAll,
    moveWatchEntry,
    meldeDateiAenderung,
  };
}

module.exports = { createFileWatching };
