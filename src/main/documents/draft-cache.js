// Entwurfs-Zwischenspeicher (4T-000368, Epic 3E-000068): Datei-I/O der nie
// gespeicherten Unbenannt-Tabs unter <userData>/drafts samt Manifest und der
// Serialisierung der Schreibvorgaenge.
//
// Auszug aus main.js, 4T-000998 (Epic 3E-000196). Die reine Zuordnungs- und
// Manifest-Logik liegt unveraendert in draft-store.js; hier bleibt alles, was
// Platte und Reihenfolge betrifft.
//
// Ablauf: Der Renderer sammelt die Unbenannt-Tabs mit Inhalt beim Schliessen
// ein (drafts:save), hier landen sie als Inhalts-Dateien <id>.md plus
// manifest.json. Beim Start werden sie den wiederhergestellten Fenstern
// zugeteilt (draft-store.js) und ueber window:initialState als Unbenannt-Tabs
// wiederhergestellt; der Ordner wird danach geleert. Kein periodisches
// Sichern (PO: kein Absturz-Schutz).
//
// Eigentuemer-Zustand dieses Moduls:
//   draftWriteChain : Serialisierung der Schreibvorgaenge. Beim Multi-Fenster-
//                     Quit koennen mehrere Renderer ihr drafts:save quasi-
//                     gleichzeitig schicken; die Kette verhindert eine
//                     Read-modify-write-Race auf dem Manifest.
//
// 4T-002954 (Epic 3E-000451, Weg W21): Jede Änderung am Verzeichnis läuft
// zusätzlich in der Reihe des Verzeichnisses (`inDerReihe` mit dem Pfad von
// manifest.json) und schreibt es über `mitErneutemVersuch` und
// `ersetzeVerglichen` gegen den gelesenen Stand. Im selben Platz liegen das
// Schreiben neuer Inhalts-Dateien, ihr Löschen und das Aufräumen verwaister
// Inhalts-Dateien beim Lesen; so gilt die frisch geschriebene Inhalts-Datei
// eines laufenden Anhängens nie als verwaist. Ein Eintrag steht erst nach
// seiner Inhalts-Datei im Verzeichnis, eine Inhalts-Datei wird erst nach dem
// Austragen ihres Eintrags gelöscht. Die Kette bleibt für das Abwarten beim
// Öffnen eines Arbeitsbereichs (`awaitDraftWrites`, src/main/area/area-apps.js):
// Sie wartet auch auf Schreibvorgänge, die die Reihe noch nicht erreicht haben.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { inDerReihe, mitErneutemVersuch, ersetzeVerglichen } = require('./schreib-reihe');
const crypto = require('node:crypto');
const { normalizeManifest, findOrphans } = require('./draft-store');

/**
 * Baut die Entwurfs-Ablage.
 *
 * @param {object} deps Abhaengigkeiten aus main.js.
 * @param {() => string} deps.getUserDataDir Nutzerdaten-Verzeichnis der App.
 * @returns {object} Ablage-API samt der Schreib-Kette dieses Moduls.
 */
function createDraftCache(deps) {
  const { getUserDataDir } = deps;

  let draftWriteChain = Promise.resolve();

  // 4T-003140: Kennungen, deren Entfernen gescheitert ist. Die Einträge bleiben
  // liegen und kommen beim nächsten Start zurück; das nächste Anhängen trägt sie
  // im selben Schreibvorgang des Verzeichnisses aus, damit ein wiederhergestellter
  // und erneut gesicherter Entwurf nicht neben seinem Doppel steht.
  const vorgemerkt = new Set();

  function draftsDir() {
    return path.join(getUserDataDir(), 'drafts');
  }

  function draftManifestPath() {
    return path.join(draftsDir(), 'manifest.json');
  }

  async function readDraftManifest() {
    try {
      return normalizeManifest(JSON.parse(await fs.readFile(draftManifestPath(), 'utf8')));
    } catch {
      return [];
    }
  }

  // 4T-002954: Roher Stand des Verzeichnisses für den Vergleich; eine fehlende
  // Datei ist `null` (Neuanlage), jeder andere Lesefehler geht weiter.
  async function leseVerzeichnisRoh() {
    try {
      return await fs.readFile(draftManifestPath(), 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') return null;
      throw err;
    }
  }

  function verzeichnisAus(roh) {
    if (roh === null) return [];
    try {
      return normalizeManifest(JSON.parse(roh));
    } catch {
      return [];
    }
  }

  // 4T-002954: Ändert das Verzeichnis im Platz der Reihe am jeweils frisch
  // gelesenen Stand. `aendere(manifest)` liefert das neue Verzeichnis oder
  // `null` für «keine Änderung». Ein Ausgang des Bausteins (`collision`,
  // `busy`) wirft wie bisher ein fehlgeschlagenes Schreiben.
  async function aendereVerzeichnis(aendere) {
    const ausgang = await mitErneutemVersuch({
      lesen: leseVerzeichnisRoh,
      planen: (roh) => {
        const neu = aendere(verzeichnisAus(roh));
        if (!neu) return { ok: false, unveraendert: true };
        return { roh, neu };
      },
      schreiben: async (plan) => {
        const ergebnis = await ersetzeVerglichen(
          draftManifestPath(),
          JSON.stringify(plan.neu, null, 2),
          {
            ...(plan.roh === null ? {} : { erwartet: plan.roh }),
            keinBereichsDokument: true,
            // 4T-003456: Ein defektes Verzeichnis gilt als leer und wird neu
            // gebildet; es darf das Sichern der Entwürfe nie sperren.
            stelltSichWiederHer: true,
          },
        );
        if (!ergebnis || ergebnis.ok === false) return ergebnis;
        return { ok: true, neu: plan.neu };
      },
    });
    if (ausgang.unveraendert) return null;
    if (ausgang.ok === false) {
      const grund = ausgang.reason || ausgang.error || 'write-failed';
      const err = new Error(`Verzeichnis der Entwürfe nicht geschrieben: ${grund}`);
      err.code = grund;
      throw err;
    }
    return ausgang.neu;
  }

  // Liest Manifest und Inhalte; raeumt verwaiste Inhalts-Dateien (ohne
  // Manifest-Eintrag) und uebergeht Manifest-Eintraege ohne Datei. Ergebnis:
  // geordnete Entwuerfe [{ id, area, content, tabSettings, order }].
  async function readAllDrafts() {
    return inDerReihe(draftManifestPath(), liesAlleImPlatz);
  }

  async function liesAlleImPlatz() {
    const manifest = await readDraftManifest();
    let fileIds;
    try {
      const names = await fs.readdir(draftsDir());
      fileIds = names.filter((n) => n.endsWith('.md')).map((n) => n.slice(0, -3));
    } catch {
      // Ordner existiert nicht → keine Entwuerfe.
      return [];
    }

    const { orphanFiles } = findOrphans(manifest, fileIds);
    for (const id of orphanFiles) {
      try {
        await fs.unlink(path.join(draftsDir(), `${id}.md`));
      } catch {
        /* ignorieren */
      }
    }

    const fileIdSet = new Set(fileIds);
    const drafts = [];
    for (const e of manifest) {
      if (!fileIdSet.has(e.id)) continue; // Manifest-Eintrag ohne Datei
      try {
        const content = await fs.readFile(path.join(draftsDir(), `${e.id}.md`), 'utf8');
        drafts.push({
          id: e.id,
          area: e.area,
          // 4T-000539 (Epic 3E-000098): Arbeitsbereichs-Zuordnung des Entwurfs.
          workspaceId: e.workspaceId,
          // 4T-001743 (Epic 3E-000309): Kennung der schreibenden App.
          appKey: e.appKey,
          content,
          tabSettings: e.tabSettings,
          order: e.order,
        });
      } catch {
        /* nicht lesbar → ueberspringen */
      }
    }
    drafts.sort((a, b) => a.order - b.order);
    return drafts;
  }

  // Haengt die Entwuerfe eines Fensters additiv an. `entries` vom Renderer:
  // [{ content, tabSettings, order }]. `areaRootPath` ist der Bereich der
  // sendenden App (autoritativ aus der App-Registry) oder null. Additiv, weil
  // beim Multi-Fenster-Quit jedes Fenster einzeln schreibt.
  // 4T-000539 (Epic 3E-000098): `workspaceId` ist die Arbeitsbereichs-Zuordnung
  // der sendenden App (ebenfalls autoritativ aus der Registry) oder null.
  // 4T-001743 (Epic 3E-000309): `appKey` ist die Kennung der sendenden App.
  async function appendDrafts(entries, areaRootPath, workspaceId, appKey) {
    const list = Array.isArray(entries)
      ? entries.filter((e) => e && typeof e.content === 'string' && e.content.trim() !== '')
      : [];
    // 4T-003140, Zweitblick Runde 1, Befund 1: Ohne Entwurf mit Inhalt bleibt
    // nur dann nichts zu tun, wenn auch nichts vorgemerkt ist. Sonst trägt das
    // gelungene Sichern die Vormerkung aus, auch wenn der Anwender den
    // wiederhergestellten Entwurf inzwischen gespeichert oder geschlossen hat.
    if (list.length === 0 && vorgemerkt.size === 0) return;
    // Die Kennungen stehen vor der Reihe fest, damit der Platz die neuen
    // Inhalts-Dateien mit dem Verzeichnis zusammen hält.
    const neue = list.map((entry, i) => ({ id: crypto.randomUUID(), entry, i }));
    const inhaltsPfade = neue.map(({ id }) => path.join(draftsDir(), `${id}.md`));
    await inDerReihe([draftManifestPath(), ...inhaltsPfade], async () => {
      await fs.mkdir(draftsDir(), { recursive: true });
      // Erst die Inhalts-Dateien, dann die Einträge. Neu angelegt unter einem
      // Zufallsnamen; ein Vergleich hat hier keinen Stand. Ein Entwurf ist kein
      // Dokument eines Bereichs: Der Schutz der Definition fände ohne Bereich
      // keinen Index und wiese den Entwurf einer Tabelle ab (Zweitblick R1-1).
      const savedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      for (let k = 0; k < neue.length; k++) {
        const ergebnis = await ersetzeVerglichen(inhaltsPfade[k], neue[k].entry.content, {
          keinBereichsDokument: true,
        });
        if (!ergebnis || ergebnis.ok === false) {
          const grund = (ergebnis && (ergebnis.reason || ergebnis.error)) || 'write-failed';
          const err = new Error(`Entwurf nicht geschrieben: ${grund}`);
          err.code = grund;
          throw err;
        }
      }
      const ausgetragen = [...vorgemerkt];
      const ausSet = new Set(ausgetragen);
      const rest = await aendereVerzeichnis((manifest) => {
        const bleibt = manifest.filter((e) => !ausSet.has(e.id));
        // Nichts anzuhängen und nichts mehr auszutragen: keine Änderung.
        if (neue.length === 0 && bleibt.length === manifest.length) return null;
        const base = bleibt.length;
        return bleibt.concat(
          neue.map(({ id, entry, i }) => ({
            id,
            area: areaRootPath || null,
            workspaceId: workspaceId || null,
            appKey: appKey || null,
            order: base + (Number.isFinite(entry.order) ? entry.order : i),
            tabSettings:
              entry.tabSettings && typeof entry.tabSettings === 'object' ? entry.tabSettings : {},
            savedAt,
          })),
        );
      });
      for (const id of ausgetragen) vorgemerkt.delete(id);
      // Wie beim Entfernen: Ein leer gewordenes Verzeichnis räumt den Ordner.
      if (rest && rest.length === 0) {
        await clearDrafts();
        return;
      }
      for (const id of ausgetragen) {
        try {
          await fs.rm(path.join(draftsDir(), `${id}.md`), { force: true });
        } catch {
          /* ignorieren: eine verwaiste Inhalts-Datei räumt das nächste Lesen */
        }
      }
    });
  }

  // Leert den Speicher vollstaendig (nach der Uebergabe an die Fenster beim
  // Start). Die neue Sitzung fuellt ihn beim naechsten App-Ende frisch, sodass
  // der neue Stand den alten ersetzt, ohne dass additive Multi-Fenster-Schreib-
  // vorgaenge innerhalb einer Quit-Runde kollidieren.
  //
  // 4T-002954: nur noch im Platz der Reihe gerufen, nachdem das leere
  // Verzeichnis verglichen geschrieben ist.
  async function clearDrafts() {
    try {
      await fs.rm(draftsDir(), { recursive: true, force: true });
    } catch {
      /* ignorieren */
    }
  }

  // 4T-000539 (Epic 3E-000098): selektiver Entferner — nur die uebergebenen
  // Entwuerfe verschwinden (Manifest-Rewrite plus Inhalts-Dateien); liegende
  // Arbeitsbereichs-Entwuerfe geschlossener Arbeitsbereiche ueberleben den
  // Start. Ein leer gewordenes Manifest raeumt den Ordner komplett.
  //
  // 4T-002954: im Platz der Reihe; erst wird ausgetragen (verglichen gegen den
  // gelesenen Stand), danach werden die Inhalts-Dateien gelöscht. Ist das
  // Verzeichnis danach leer, wird der Ordner im selben Platz geräumt.
  async function removeDraftsByIds(ids) {
    const idSet = new Set(ids);
    if (idSet.size === 0) return;
    await inDerReihe(draftManifestPath(), async () => {
      let rest;
      try {
        rest = await aendereVerzeichnis((manifest) => {
          const remaining = manifest.filter((e) => !idSet.has(e.id));
          return remaining.length === manifest.length ? null : remaining;
        });
      } catch (err) {
        for (const id of idSet) vorgemerkt.add(id);
        throw err;
      }
      for (const id of idSet) vorgemerkt.delete(id);
      if (rest && rest.length === 0) {
        await clearDrafts();
        return;
      }
      for (const id of idSet) {
        try {
          await fs.rm(path.join(draftsDir(), `${id}.md`), { force: true });
        } catch {
          /* ignorieren */
        }
      }
    });
  }

  // 4T-000539: Entwuerfe eines geloeschten Arbeitsbereichs wandern in den
  // globalen Topf (workspaceId loesen, nichts geht verloren; Degradierungs-
  // Logik aus Workshop-Punkt 4).
  // 4T-002954: im Platz der Reihe am frisch gelesenen Stand.
  async function retagDraftsToGlobal(workspaceId) {
    if (!workspaceId) return;
    await inDerReihe(draftManifestPath(), () =>
      aendereVerzeichnis((manifest) => {
        let changed = false;
        for (const e of manifest) {
          if (e.workspaceId === workspaceId) {
            e.workspaceId = null;
            changed = true;
          }
        }
        return changed ? manifest : null;
      }),
    );
  }

  // Wandelt interne Entwuerfe in das Renderer-Payload (Inhalt + tabSettings, nach
  // order sortiert). Der Renderer oeffnet sie als Unbenannt-Tabs.
  function draftsToPayload(drafts) {
    return [...drafts]
      .sort((a, b) => a.order - b.order)
      .map((d) => ({ content: d.content, tabSettings: d.tabSettings || {} }));
  }

  /**
   * Haengt einen Schreibvorgang an die Serialisierungs-Kette. 4T-000998: Zugang
   * fuer die IPC-Handler, die frueher die Ketten-Variable selbst fortschrieben.
   *
   * @param {() => Promise<any>} fn Der auszufuehrende Schreibvorgang.
   * @returns {Promise<void>} Die neue Kette (auf sie wartet drafts:save).
   */
  function enqueueDraftWrite(fn) {
    // 4T-003140 (Epic 3E-000488): Ein gescheiterter Schreibvorgang bricht die
    // Kette nicht ab, damit das Beenden nicht hängt; er hinterlässt aber eine
    // Warnung mit Fehler-Code und Meldung, nie mit Entwurfs-Inhalten.
    draftWriteChain = draftWriteChain
      .then(() => fn())
      .catch((err) => {
        console.warn('[entwürfe] Schreibvorgang gescheitert:', err && err.code, err && err.message);
      });
    return draftWriteChain;
  }

  /**
   * Wartet auf den Abschluss der laufenden Schreibvorgaenge. Das Oeffnen eines
   * Arbeitsbereichs braucht das, damit ein gerade abgeschlossenes Schliessen
   * seine Entwuerfe fertig persistiert hat.
   *
   * @returns {Promise<void>} Erfuellt, sobald die Kette leer ist.
   */
  function awaitDraftWrites() {
    return draftWriteChain;
  }

  return {
    readAllDrafts,
    appendDrafts,
    removeDraftsByIds,
    retagDraftsToGlobal,
    draftsToPayload,
    enqueueDraftWrite,
    awaitDraftWrites,
  };
}

module.exports = { createDraftCache };
