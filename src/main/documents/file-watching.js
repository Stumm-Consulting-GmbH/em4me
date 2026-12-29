// Datei-Watching mit Refcounting ueber Fenster-IDs: Beobachtung anlegen und
// freigeben, Rueckfall auf den Abfrage-Betrieb bei Netz-Freigaben und der
// Umzug einer Beobachtung beim Umbenennen bzw. Verschieben.
//
// Auszug aus main.js, 4T-000998 (Epic 3E-000196).
//
// Eigentuemer-Zustand dieses Moduls:
//   watchers : Map<filePath, { watcher, owners: Set<webContents.id>, polling,
//              ausstehend: Set<webContents.id> }>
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
 * Sendet eine Meldung an genau ein Fenster und fängt dessen Fehler (4T-003190):
 * Ein nicht erreichbares Fenster darf den übrigen die Meldung nicht nehmen.
 *
 * @param {Map} fensterListe Fenster-Registry, vom Aufrufer einmal vorab geholt.
 * @param {number} id Kennung des Fensters.
 * @param {string} kanal Name der Meldung.
 * @param {string} filePath Pfad der Datei.
 * @param {...any} rest Weitere Angaben der Meldung.
 * @returns {'gesendet'|'entfallen'|'gescheitert'} «entfallen» heißt, das Fenster
 *   gibt es nicht mehr; dafür ist nichts nachzuholen.
 */
function sendeAnFenster(fensterListe, id, kanal, filePath, ...rest) {
  try {
    const win = fensterListe.get(id);
    if (!win || win.isDestroyed()) return 'entfallen';
    win.webContents.send(kanal, filePath, ...rest);
    return 'gesendet';
  } catch (err) {
    console.warn(
      `Datei-Beobachtung: Meldung ${kanal} an Fenster ${id} gescheitert:`,
      filePath,
      err && err.message,
    );
    return 'gescheitert';
  }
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
  //   filePath -> { watcher, owners: Set<webContents.id>, polling, kennung,
  //                 pruefung, pruefe, rohTimer, ausstehend: Set<webContents.id>,
  //                 teilAusstehend: Set<webContents.id>, abgeloest }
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
        // 4T-003190: Fenster, an die die Meldung des zuletzt gesehenen Inhalts
        // gescheitert ist; die nächste Prüfung holt sie nach.
        ausstehend: new Set(),
        // 4T-003269: Fenster, an die die Meldung eines geänderten Folgeteils
        // gescheitert ist. Getrennt geführt, weil dort nicht der Inhalt der
        // Kopf-Datei entscheidet: Auch das Fenster, das sie zuletzt selbst
        // gespeichert hat, kennt den neuen Folgeteil nicht.
        teilAusstehend: new Set(),
        // 4T-003269: Eine andere Beobachtung hat diese übernommen
        // (`uebernimmAusstehendes`); eine laufende Prüfung meldet nichts mehr.
        abgeloest: false,
      };
      watchers.set(filePath, entry);
      const eintrag = entry;

      // 4T-002932 AK6: Gemeldet wird, wenn der Inhalt von dem zuletzt
      // gesehenen abweicht. Die Prüfungen laufen nacheinander, damit Bibliothek
      // und rohes Ereignis denselben Inhalt nicht beide melden.
      // Ein gescheitertes Glied wird am Kettenende gefangen und protokolliert;
      // ohne den Fang liefe die abgelehnte Kette in die Auffang-Ebene des
      // Haupt-Prozesses, die das Programm beendet (Zweitblick, Behebungen der
      // Abnahme 001, Runde 1, Nr. 1). Als gesehen gilt ein Inhalt, sobald die
      // Meldung an alle Fenster versucht ist. Scheitert sie vorher, etwa am
      // Zugriff auf die Fenster-Liste, meldet die nächste Prüfung ihn allen
      // erneut (Runde 2, Nr. 1). Scheitert sie nur an einzelnen Fenstern, holt
      // die nächste Prüfung sie bei gleichem Inhalt allein für diese nach; ein
      // neuer Inhalt geht wieder an alle und löst das Ausstehende ab (4T-003190).
      const pruefe = () => {
        eintrag.pruefung = eintrag.pruefung
          .then(async () => {
            if (watchers.get(filePath) !== eintrag) return;
            const vorher = await eintrag.kennung;
            const jetzt = await inhaltsKennung(filePath);
            if (jetzt === null) return;
            const neuerInhalt = jetzt !== vorher;
            if (neuerInhalt || eintrag.ausstehend.size > 0) {
              const offen = await melde(neuerInhalt ? eintrag.owners : eintrag.ausstehend);
              if (offen === null) return;
              eintrag.ausstehend = offen;
              eintrag.kennung = jetzt;
            }
            if (!eintrag.abgeloest) holeTeilMeldungenNach();
          })
          .catch((err) => {
            console.warn('Datei-Beobachtung: Prüfung gescheitert:', filePath, err && err.message);
          });
        return eintrag.pruefung;
      };
      eintrag.pruefe = pruefe;
      // 4T-003269: Meldung eines geänderten Folgeteils nachholen, in derselben
      // Form wie in `meldeDateiAenderung`.
      const holeTeilMeldungenNach = () => {
        if (eintrag.teilAusstehend.size === 0) return;
        const fensterListe = windows();
        for (const id of [...eintrag.teilAusstehend]) {
          if (sendeAnFenster(fensterListe, id, 'file:changed', filePath) !== 'gescheitert')
            eintrag.teilAusstehend.delete(id);
        }
      };
      watcher.on('change', pruefe);
      watcher.on('raw', (ereignis) => {
        if (ereignis !== 'change' && ereignis !== 'rename') return;
        planePruefung(eintrag);
      });

      // Meldet den Inhalt an die Fenster `ziele` und liefert die Kennungen
      // derer, bei denen das gescheitert ist; null, wenn die Beobachtung
      // inzwischen abgelöst ist und deshalb nichts hinausging (4T-003269).
      const melde = async (ziele) => {
        const gescheitert = new Set();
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
        // Stand. Ein eigener Stand ohne Fenster geht nur an Fenster hinaus,
        // denen noch eine Meldung fehlt (4T-003269, unten).
        const eigen = await eigenerStand(filePath);
        if (eintrag.abgeloest) return null;
        // 4T-003269: Ein eigener Stand ohne Fenster kann eine Änderung
        // enthalten, die ein Fenster noch nicht erfahren hat; es bekommt die
        // Meldung trotzdem.
        const ohneFenster = !!eigen && eigen.fenster == null;
        const empfaenger = ohneFenster ? [...eintrag.ausstehend] : ziele;
        if (ohneFenster && empfaenger.length === 0) return gescheitert;
        const zusatz = eigen && !ohneFenster ? [{ grund: GRUND_ANDERES_FENSTER }] : [];
        // 4T-003190: außerhalb des Fangs je Fenster. Ist schon die Liste nicht
        // lesbar, ist noch kein Fenster benachrichtigt, und die ganze Meldung
        // muss wiederholt werden.
        const fensterListe = windows();
        for (const id of empfaenger) {
          if (eigen && id === eigen.fenster) continue;
          const ausgang = sendeAnFenster(fensterListe, id, 'file:changed', filePath, ...zusatz);
          if (ausgang === 'gescheitert') gescheitert.add(id);
          // Das Fenster lädt neu, der geänderte Folgeteil ist damit dabei.
          else eintrag.teilAusstehend.delete(id);
        }
        return gescheitert;
      };
      watcher.on('unlink', () => {
        const fensterListe = windows();
        for (const id of entry.owners) sendeAnFenster(fensterListe, id, 'file:removed', filePath);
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

  // Prüfung nach dem Nachlauf anstoßen; ein laufender Nachlauf beginnt neu.
  function planePruefung(entry) {
    clearTimeout(entry.rohTimer);
    entry.rohTimer = setTimeout(entry.pruefe, ROH_NACHLAUF_MS);
  }

  // 4T-003269: Eine neue Beobachtung (nach dem Umbenennen oder der Umstellung
  // auf den Abfrage-Betrieb) nimmt den Inhalt bei ihrer Anlage als gesehen.
  // Hatte die alte ihn noch nicht gemeldet, ging die Änderung verloren. Was den
  // Fenstern fehlt, ermittelt deshalb `versaeumtes`, und die angestoßene
  // Prüfung holt es nach.
  // Den neuen Pfad erfahren die Fenster erst durch den Rundruf
  // `file:renamed`. Dass er vor der Nachmeldung hinausgeht, sichert der
  // Aufrufer von `moveWatchEntry`: Er sendet ihn unmittelbar nach dessen
  // Rückkehr, ohne dazwischen zu warten. Der Nachlauf allein sichert es nicht,
  // denn ein Ereignis der neuen Beobachtung prüft sofort.
  function uebernimmAusstehendes(neu, alt, lage, frisch) {
    neu.pruefung = neu.pruefung
      .then(async () => {
        const { stand, offen } = await lage;
        // Als gesehen gilt der Stand, zu dem `offen` gehört, nicht der beim
        // Anlegen gelesene: Dazwischen kann schon wieder geschrieben worden
        // sein. Beobachtete ein Fenster den neuen Pfad schon vorher, bleibt
        // dessen gesehener Inhalt stehen.
        if (frisch) neu.kennung = stand;
        for (const id of offen) if (neu.owners.has(id)) neu.ausstehend.add(id);
        for (const id of alt.teilAusstehend) if (neu.owners.has(id)) neu.teilAusstehend.add(id);
      })
      .catch((err) => {
        console.warn('Datei-Beobachtung: Übernahme gescheitert:', err && err.message);
      });
    planePruefung(neu);
  }

  /**
   * Ermittelt, welchen Fenstern einer abgelösten Beobachtung der Inhalt der
   * Datei noch fehlt (4T-003269). Hat das Programm ihn selbst geschrieben, fehlt
   * er keinem, hat ein Fenster ihn gespeichert, allen übrigen.
   *
   * Beim Umbenennen läuft das VOR der Bewegung: Danach schreibt das Programm die
   * Datei womöglich gleich selbst (Zuordnungs-Zeile, Verweise), und ihr Inhalt
   * verriete die Änderung von außen nicht mehr.
   *
   * @param {object} alt Die abgelöste Beobachtung.
   * @param {string} pfad Pfad, unter dem die Datei jetzt liegt.
   * @returns {Promise<{stand: string|null, offen: Set<number>}>} Kennung des
   *   Inhalts und die Fenster, denen er fehlt.
   */
  async function versaeumtes(alt, pfad) {
    // Eine noch laufende Prüfung der alten Beobachtung endet zuerst.
    await alt.pruefung;
    const gesehen = await alt.kennung;
    const stand = await inhaltsKennung(pfad);
    const offen = new Set(alt.ausstehend);
    // Nicht lesbar, etwa von einem Virenscanner gesperrt: Der gesehene Stand
    // gilt weiter, sonst hielte die Prüfung unveränderten Inhalt für neu.
    if (stand === null || stand === gesehen) return { stand: gesehen, offen };
    const eigen = await eigenerStand(pfad);
    if (!eigen || eigen.fenster != null) for (const id of alt.owners) offen.add(id);
    if (eigen) offen.delete(eigen.fenster);
    return { stand, offen };
  }

  // Setzt einen bereits laufenden Beobachter neu auf, wenn sich herausstellt,
  // dass sein Pfad auf einer Netz-Freigabe liegt. Die Besitzer bleiben erhalten.
  function stelleAufAbfrageUmFallsNoetig(filePath) {
    const entry = watchers.get(filePath);
    if (!entry || entry.polling) return;
    if (!netzPfade.istNetzPfad(filePath)) return;
    const owners = entry.owners;
    entry.abgeloest = true;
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
    if (!neu) return;
    for (const id of owners) neu.owners.add(id);
    // 4T-003190, 4T-003269: Was vor der Umstellung nicht ankam oder noch nicht
    // gemeldet war, bleibt nachzuholen.
    uebernimmAusstehendes(neu, entry, versaeumtes(entry, filePath), true);
  }

  async function unwatchFile(filePath, ownerId) {
    const entry = watchers.get(filePath);
    if (!entry) return;
    entry.owners.delete(ownerId);
    entry.ausstehend.delete(ownerId);
    entry.teilAusstehend.delete(ownerId);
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
        entry.ausstehend.delete(ownerId);
        entry.teilAusstehend.delete(ownerId);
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
   * 4T-003269: Was der alte Beobachter noch nicht gemeldet hat, meldet der neue
   * nach (`uebernimmAusstehendes`), und der Merker eigener Schreibvorgaenge
   * zieht mit um, damit das Speichern unmittelbar vor dem Umbenennen fuer das
   * speichernde Fenster kein fremdes wird.
   *
   * @param {string} oldPath Bisheriger Pfad.
   * @param {string} newPath Neuer Pfad.
   * @param {() => Promise<{ok: boolean}>} performMove Die eigentliche Bewegung.
   * @returns {Promise<object>} Ergebnis von performMove, unveraendert.
   */
  async function moveWatchEntry(oldPath, newPath, performMove) {
    const watchEntry = watchers.get(oldPath);
    const watchOwners = watchEntry ? [...watchEntry.owners] : [];
    let lage = null;
    if (watchEntry) {
      watchEntry.abgeloest = true;
      stoppeNachlauf(watchEntry);
      try {
        await watchEntry.watcher.close();
      } catch {
        /* ignore */
      }
      watchers.delete(oldPath);
      // Eine laufende Prüfung liest noch den alten Pfad; sie endet vor der
      // Bewegung.
      lage = await versaeumtes(watchEntry, oldPath);
    }
    const result = await performMove();
    const pfad = result.ok ? newPath : oldPath;
    if (result.ok) selbstSchreib.ziehtUm(oldPath, newPath);
    const frisch = !watchers.has(pfad);
    for (const id of watchOwners) watchFile(pfad, id);
    const neu = watchEntry ? watchers.get(pfad) : null;
    if (neu) uebernimmAusstehendes(neu, watchEntry, lage, frisch);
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
   * 4T-003269: Scheitert die Meldung an einem Fenster, holt eine Prüfung sie
   * nach dem Nachlauf nach, sonst jede weitere Prüfung dieser Beobachtung.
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
    const fensterListe = windows();
    for (const id of entry.owners) {
      const ausgang = sendeAnFenster(fensterListe, id, 'file:changed', pfad);
      if (ausgang === 'gesendet') gemeldet += 1;
      if (ausgang === 'gescheitert') entry.teilAusstehend.add(id);
      else entry.teilAusstehend.delete(id);
    }
    if (entry.teilAusstehend.size > 0) planePruefung(entry);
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
