// 4T-000431 bis 4T-000434 (Epic 3E-000081) und 4T-001406/4T-001407 (Epic
// 3E-000244): IPC-Kanaele der Journale — Konfigurations-Sektion der
// Bereichsdatei, Existenz und Anlage eines Eintrags, Existenz-Batch der
// Kalender-Punkte und die Nachpflege bestehender Eintraege (einzeln, im Stapel
// und der Ordner-Scan davor).
//
// 4T-001407: Seit dem Schnitt eine eigene Datei; zuvor der Journal-Abschnitt von
// area-features.js. Der Journal-Anteil war mit 262 von 507 Zeilen der groesste
// jener Datei und waechst mit dem Epic weiter; die Naht zwischen den
// Bereichs-Sektionen war dort schon als Abschnitts-Kommentar angelegt. Die
// Registrierung bleibt eingehaengt: area-features.js ruft sie mit denselben
// Abhaengigkeiten auf, main.js aendert sich nicht.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { isInsideArea } = require('../area/area-path');
const { normalizeJournalsConfig } = require('../../shared/journal-core');
const { abschnittSetzen } = require('../../shared/unbekannte-durchreichen');
// 4T-001406 (Epic 3E-000244): die Nachpflege-Regel liegt in einem eigenen Modul.
const { ergaenzeJournalProperties } = require('../../shared/journal-nachpflege');
const { pathCompareKey } = require('../../shared/platform.js');
const { inDerReihe, mitErneutemVersuch, ersetzeVerglichen } = require('../documents/schreib-reihe');
const { KEIN_UTF8 } = require('../documents/text-bytes');
const selbstSchreib = require('../documents/self-write');
// 4T-002949 (Story 4S-001088): Ein Journal-Eintrag aus einer Vorlage mit
// Tabellen-Definition ergibt eine neue Definition.
const { pruefeNeueDefinition } = require('../database/neue-definition');
// 4T-002737 (Epic 3E-000396): Übertrag offener Aufgaben und die gemeinsame
// Auflistung der Eintrags-Dateien; der ungespeicherte Stand je Pfad kommt aus
// der Puffer-Schicht des Index (fensterübergreifend).
const {
  fuehreUebertragAus,
  listeMarkdownDateien,
  pufferWeichtAb,
  ungespeichertListe,
} = require('./area-journals-uebertrag');
const { bufferTexteAllerFenster, hatUngespeichertenStand } = require('../index/overlay');

// 4T-002899: Hält irgendein Fenster diesen Eintrag mit ungespeicherten
// Änderungen? Drei Auskünfte, jede genügt:
//   - die Liste des aufrufenden Fensters (`genannt`, Vergleichs-Schlüssel der
//     Pfade); es kennt seinen Stand sofort, der Hauptprozess erst rund
//     0,3 Sekunden nach der Eingabe;
//   - das Merkmal «ungespeichert», das ein Fenster mit seinem Stand meldet. Es
//     ist das Merkmal, nach dem das Fenster bei einer Änderung der Datei fragt
//     statt nachzuladen, auch wenn sein Text dem der Platte gleicht;
//   - ein Stand, dessen Text vom Platten-Stand abweicht, die Regel des Übertrags
//     offener Aufgaben (`pufferWeichtAb`).
function haeltUngespeichert(abs, platte, genannt) {
  if (genannt && genannt.has(pathCompareKey(abs))) return true;
  if (hatUngespeichertenStand(abs)) return true;
  return pufferWeichtAb(bufferTexteAllerFenster(abs), platte);
}

// 4T-002879 (Wege W10 und W11): Lesen, Ergänzen und Schreiben eines Eintrags
// laufen im Platz der Datei über `mitErneutemVersuch`. Weicht der Stand vor dem
// Schreiben ab, liest der Weg neu und ergänzt am frischen Stand, höchstens
// dreimal. Ein vollständiger Eintrag kommt als `{ ok: false, unveraendert: true }`
// aus dem Planen zurück, damit nichts geschrieben wird. Ein Lesefehler wirft wie
// bisher. Die Bereichs-Wurzel geht an den Schutz der Definition, wie beim
// Speichern im selben Fenster.
//
// 4T-002899: Fehlt dem Eintrag etwas und hält ihn ein Fenster mit
// ungespeicherten Änderungen, wird nichts geschrieben
// (`{ ok: false, ungespeichert: true }`). Sonst schriebe der Weg unter dem
// Stand des Fensters weg, und dessen nächstes Speichern fragte «Datei inzwischen
// geändert», obwohl der Anwender sie nirgends sonst geändert hat; jede Antwort
// verlöre etwas (Messung vom 2026-12-19). Geprüft wird im Platz der Datei und am
// eben gelesenen Stand, bei jedem Versuch neu. Ein vollständiger Eintrag gilt
// vorher als unverändert, gleich ob er offen ist.
//
// Der Merker eines eigenen Schreibvorgangs trägt höchstens die Kennung des
// aufrufenden Fensters (`opts.fensterKennung`), nie keine: Ein Merker ohne
// Fenster unterdrückte die Meldung der Datei-Beobachtung für alle Fenster, und
// ein Fenster, das den Eintrag unverändert offen hält, zeigte weiter den alten
// Stand. Mit der Kennung erhalten alle ANDEREN Fenster die Meldung und laden
// still nach. Das aufrufende Fenster lädt beim Öffnen selbst nach, bevor es den
// Eintrag zeigt; so trifft keine verspätete Meldung eine Eingabe, die der
// Anwender im eben gezeigten Reiter beginnt, und es erscheint kein
// Konflikt-Dialog (Zweitblick Runde 1, Befund 1). Ohne Kennung, beim
// gesammelten Nachtragen, wird ohne Merker geschrieben, wie beim Übertrag offener
// Aufgaben, und jedes beobachtende Fenster lädt still nach. Ist der Eintrag
// nirgends offen, beobachtet ihn niemand, und es gibt nichts zu melden.
function ergaenzeInDerReihe(abs, properties, opts) {
  return inDerReihe(abs, () =>
    mitErneutemVersuch({
      lesen: () => fs.readFile(abs, { encoding: 'utf8' }),
      planen: (vorher) => {
        const ergebnis = ergaenzeJournalProperties(vorher, properties);
        if (!ergebnis.geaendert) return { ok: false, unveraendert: true };
        if (haeltUngespeichert(abs, vorher, opts.ungespeichert)) {
          return { ok: false, ungespeichert: true };
        }
        return { text: ergebnis.text, roh: vorher };
      },
      schreiben: (plan) =>
        ersetzeVerglichen(abs, plan.text, {
          erwartet: plan.roh,
          bereichsWurzel: opts.bereichsWurzel,
          markSelfWriting:
            opts.fensterKennung == null
              ? undefined
              : (pfad, inhalt) => selbstSchreib.merke(pfad, inhalt, opts.fensterKennung),
        }),
    }),
  );
}

// Die Teile eines Urteils, die der Satz der Abweisung braucht
// (`src/shared/database/abweisungs-text.js`); der Satz entsteht im Fenster.
function urteilFuerAnzeige(urteil) {
  const u = urteil || {};
  return {
    code: u.code || null,
    art: u.art || null,
    rolle: u.rolle || null,
    tabelle: u.tabelle || null,
  };
}

// 4T-002949: ob unter dem Pfad schon etwas liegt (auch eine Verknüpfung).
async function vorhanden(abs) {
  try {
    await fs.lstat(abs);
    return true;
  } catch {
    return false;
  }
}

/**
 * Registriert die Journal-Kanaele. Die Abhaengigkeiten kommen unveraendert aus
 * der Registrierung der bereichsgebundenen Funktionen.
 *
 * @param {(channel: string, listener: Function) => void} handle Registrier-Funktion.
 * @param {object} deps Abhaengigkeiten.
 * @param {(event: object) => object|null} deps.senderWindow Fenster des Absenders.
 * @param {(win: object) => object|null} deps.areaOfWindow Bereichs-Bindung eines Fensters.
 * @param {(channel: string, ...args: any[]) => void} deps.broadcast Meldung an alle Fenster.
 * @param {Function} deps.readAreaJournalsConfig Journal-Sektion der Bereichsdatei lesen.
 * @param {Function} deps.aendereBereichsEinstellungen Der eine Schreiber der Bereichsdatei
 *   (4T-002946, Weg W17; area/area-config.js).
 * @param {() => object|null} [deps.getStore] Einstellungs-Speicher (4T-002737).
 * @param {Function} [deps.resolveHistoryFor] Aufloesung der Historisierungs-Schaltung.
 * @param {Function} [deps.recordMddOnSave] Historien-Paket beim Speichern schreiben.
 * @param {Function} [deps.definitionsSchutz] Schutz der Definition (4T-002949);
 *   fehlt er, wird eine neue Definition nicht geprüft.
 * @param {(win: object, key: string) => string} [deps.tForWindow] Übersetzung im
 *   Fenster-Kontext.
 * @param {{ensureIndexForDemand: Function}} [deps.backlinks] Index-Modul; stößt
 *   das Einlesen für die Prüfung einer neuen Definition an (4T-003401).
 */
function registerJournalIpc(handle, deps) {
  const {
    senderWindow,
    areaOfWindow,
    broadcast,
    // 4T-002946 (Weg W17): der eine Schreiber der Bereichsdatei.
    aendereBereichsEinstellungen,
    readAreaJournalsConfig,
    getStore,
    resolveHistoryFor,
    recordMddOnSave,
    definitionsSchutz,
    tForWindow = (_w, key) => key,
    backlinks,
  } = deps;
  // 4T-003401 (Nachtrag Fehler-Release 2): Der Anstoß des Einlesens für die
  // Prüfung einer neuen Definition, wie bei «Neue Datei aus Vorlage…»
  // (`templates.js`): im Namen des Fensters (Halter `<Fenster>:demand`, beim
  // Schließen des Fensters freigegeben) und am Bereich, an dem der Schutz
  // fragt. Ohne Index-Modul oder ohne Absender wird nicht angestoßen.
  const indexAnstoss = (event, pfad, bereichsWurzel) =>
    backlinks && typeof backlinks.ensureIndexForDemand === 'function' && event && event.sender
      ? () => backlinks.ensureIndexForDemand(pfad, `${event.sender.id}:demand`, bereichsWurzel)
      : undefined;

  // --- 4T-000431 (Epic 3E-000081): Journal-Konfiguration (journals-Sektion) -------

  // Konfigurations-Stand des Bereichs, normalisiert. Journale existieren nur
  // pro Bereich (Architekturentscheidung 2 des Epics): ohne Bereich liefert
  // der Handler hasArea false und config null; die Aufrufer (Panel, Kommandos,
  // Einstellungen) zeigen den lokalisierten Hinweis.
  handle('journals:getConfig', async (event) => {
    const area = areaOfWindow(senderWindow(event));
    const raw = area ? await readAreaJournalsConfig(area.rootPath) : undefined;
    return {
      ok: true,
      hasArea: !!area,
      areaName: area ? area.name : null,
      rootPath: area ? area.rootPath : null,
      config: normalizeJournalsConfig(raw),
    };
  });

  // journals-Sektion der Bereichsdatei schreiben (config = Objekt) bzw.
  // entfernen (config = null). Muster templates:setAreaConfig: die
  // Bereichsdatei entsteht erst beim ersten tatsaechlichen Setzen, eine
  // defekte Bereichsdatei wird nie ueberschrieben. Nach dem Schreiben geht
  // 'journals:changed' an alle Fenster (Payload rootPath; die Renderer
  // desselben Bereichs ziehen Panel und Kommandos nach).
  handle('journals:setAreaConfig', async (event, config) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area' };
    try {
      // 4T-002946 (Weg W17): Lesen, Vergleichen und Schreiben über den einen
      // Schreiber; hier steht nur die Änderung am übergebenen Behälter, ohne
      // Wirkung nach außen.
      const normalized = normalizeJournalsConfig(config);
      const ergebnis = await aendereBereichsEinstellungen(area.rootPath, (container, { neu }) => {
        // 4T-002528: Was diese Fassung im Abschnitt nicht kennt, bleibt stehen.
        abschnittSetzen(container.settings, 'journals', normalized, normalizeJournalsConfig);
        if (neu && !normalized) return null; // nichts gesetzt und keine Datei: nichts anzulegen
        return container;
      });
      if (!ergebnis.ok) return ergebnis;
      // Der Rundruf steht hinter dem gelungenen Schreiben und nur dort.
      if (ergebnis.geschrieben) broadcast('journals:changed', { rootPath: area.rootPath });
      return ergebnis.geschrieben ? { ok: true, config: normalized } : { ok: true, config: null };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  // 4T-000433 (Epic 3E-000081): Existenz eines aufgeloesten Eintrags-Pfads
  // (bereichsrelativ). Die Aufloesung selbst macht der Renderer ueber den
  // Perioden-Kern; hier nur Pfad-Sicherung (harte Bereichs-Grenze) und stat.
  handle('journals:statEntry', async (event, params) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area' };
    const relPath = params && params.relPath;
    if (typeof relPath !== 'string' || !relPath) return { ok: false, error: 'invalid path' };
    const abs = path.resolve(area.rootPath, relPath);
    if (!isInsideArea(area.rootPath, abs)) return { ok: false, error: 'outside-area' };
    try {
      const stat = await fs.stat(abs);
      return { ok: true, path: abs, exists: stat.isFile() };
    } catch {
      return { ok: true, path: abs, exists: false };
    }
  });

  // 4T-000433: Journal-Eintrag anlegen — Ordner-Kette erzeugen und die Datei
  // mit dem fertig gefuellten Inhalt schreiben (Vorlagen-Dialoge laufen im
  // Renderer VOR der Anlage; Abbruch dort erzeugt keine Datei). 'wx' statt
  // Ueberschreiben: existiert die Datei inzwischen (Race), meldet existed
  // und der Renderer oeffnet nur. Dieser Pfad ist bewusst getrennt von
  // area:createFile und triggert keine Ordner-Regel (die Journal-Vorlage
  // hat Vorrang, Task-Vorgabe Vorrang-Regel).
  //
  // 4T-002949 (Story 4S-001088): Trägt der Inhalt eine Tabellen-Definition
  // oder einen Steckbrief, verlangt die Anlage «Definition ändern». Eine schon
  // vorhandene Datei wird nur geöffnet und deshalb nicht geprüft.
  handle('journals:createEntry', async (event, params) => {
    const fenster = senderWindow(event);
    const area = areaOfWindow(fenster);
    if (!area) return { ok: false, error: 'no area' };
    const relPath = params && params.relPath;
    const content = typeof (params && params.content) === 'string' ? params.content : '';
    if (typeof relPath !== 'string' || !relPath) return { ok: false, error: 'invalid path' };
    const abs = path.resolve(area.rootPath, relPath);
    if (!isInsideArea(area.rootPath, abs)) return { ok: false, error: 'outside-area' };
    try {
      if (!(await vorhanden(abs))) {
        const recht = await pruefeNeueDefinition({
          schutz: definitionsSchutz,
          pfad: abs,
          text: content,
          bereichsWurzel: area.rootPath,
          t: (k) => tForWindow(fenster, k),
          // 4T-003401 (Nachtrag Fehler-Release 2): Ist der Bereich noch nicht
          // oder gerade eingelesen, stößt die Prüfung das Einlesen an und
          // wartet begrenzt; bleibt die Auskunft aus, bleibt es bei der Abweisung.
          indexAnstossen: indexAnstoss(event, abs, area.rootPath),
        });
        if (recht) return recht;
      }
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, content, { encoding: 'utf8', flag: 'wx' });
      return { ok: true, path: abs, existed: false };
    } catch (err) {
      if (err && err.code === 'EEXIST') return { ok: true, path: abs, existed: true };
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  // 4T-001406 (Epic 3E-000244): Journal-Eigenschaften eines BESTEHENDEN
  // Eintrags nachpflegen. Lesen, Ergaenzen und Schreiben liegen zusammen im
  // Hauptprozess, damit zwischen Lesen und Schreiben kein Zeitfenster mit
  // veraltetem Renderer-Stand entsteht; die Perioden-Rechnung bleibt im
  // Renderer, der die fertigen Eigenschaften mitschickt. Geschrieben wird nur,
  // wenn wirklich etwas fehlt (`geaendert`), damit ein vollstaendiger Eintrag
  // seinen Aenderungs-Zeitstempel behaelt.
  handle('journals:ergaenzeProperties', async (event, params) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area' };
    const relPath = params && params.relPath;
    if (typeof relPath !== 'string' || !relPath) return { ok: false, error: 'invalid path' };
    // Die Eigenschaften kommen aus dem Renderer: flaches Objekt, nur nicht-leere
    // String-Werte. Alles andere entfaellt still, statt in eine Datei des
    // Anwenders zu gelangen.
    const roh = params && params.properties;
    if (!roh || typeof roh !== 'object' || Array.isArray(roh)) {
      return { ok: false, error: 'invalid properties' };
    }
    const properties = {};
    for (const [key, wert] of Object.entries(roh)) {
      if (typeof key === 'string' && key !== '' && typeof wert === 'string' && wert !== '') {
        properties[key] = wert;
      }
    }
    // 4T-002899: die ungespeichert geänderten Reiter des aufrufenden Fensters.
    // Eine fehlerhafte Liste darf den Kanal nicht weniger vorsichtig machen.
    const genannt = ungespeichertListe(params && params.ungespeichert);
    if (genannt === null) return { ok: false, error: 'invalid input' };
    if (Object.keys(properties).length === 0) return { ok: true, geaendert: false };
    const abs = path.resolve(area.rootPath, relPath);
    if (!isInsideArea(area.rootPath, abs)) return { ok: false, error: 'outside-area' };
    try {
      const ausgang = await ergaenzeInDerReihe(abs, properties, {
        ungespeichert: genannt,
        bereichsWurzel: area.rootPath,
        // Kennung wie beim Speichern (`files.js`, `fensterKennung`).
        fensterKennung: event && event.sender ? event.sender.id : null,
      });
      if (ausgang.unveraendert) return { ok: true, geaendert: false };
      // 4T-002899: kein Fehler, der Eintrag bleibt nur, wie er ist.
      if (ausgang.ungespeichert) return { ok: true, geaendert: false, ungespeichert: true };
      // Der Eintrag wird beim Öffnen still ergänzt (Architekturentscheidung
      // AE2 von 3E-000244); der Grund steht im Ergebnis, bei einer Abweisung
      // des Definitions-Schutzes samt Urteil (4T-002906).
      if (ausgang.ok === false) {
        const antwort = { ok: false, error: ausgang.reason || 'write-failed' };
        if (ausgang.urteil) antwort.urteil = urteilFuerAnzeige(ausgang.urteil);
        return antwort;
      }
      return { ok: true, geaendert: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  // 4T-001407 (Epic 3E-000244): Alle Markdown-Dateien unterhalb eines
  // bereichsrelativen Ordners fuer die Massen-Nachpflege. Der Ordner ist der
  // statische Praefix des Ordner-Schemas, also der kleinste Ordner, der alle
  // Eintraege des Journals sicher enthaelt; welche davon zu einer Periode
  // gehoeren, entscheidet der Renderer ueber die Perioden-Zuordnung. Die
  // Kappung schuetzt vor einem versehentlich auf die Bereichs-Wurzel
  // zeigenden Praefix.
  handle('journals:scanEintraege', async (event, params) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area' };
    // 4T-002737 (Epic 3E-000396): Die Auflistung liegt seit dem Übertrag
    // offener Aufgaben im Nachbar-Modul, das sie mit diesem Kanal teilt.
    const roh = params && params.ordner;
    return listeMarkdownDateien(area.rootPath, typeof roh === 'string' ? roh : '');
  });

  // 4T-002737 (Epic 3E-000396): Offene Aufgaben des jüngsten früheren Eintrags
  // eines Journals in den Eintrag der Ziel-Periode übertragen. Der Ablauf liegt
  // in area-journals-uebertrag.js; hier werden die echten Abhängigkeiten
  // hineingereicht. Geschrieben wird atomar und OHNE Self-Write-Merker, damit
  // offene, gespeicherte Reiter in allen Fenstern still neu laden (V9).
  handle('journals:uebertrageAufgaben', async (event, params) => {
    const fenster = senderWindow(event);
    return fuehreUebertragAus(
      {
        bereich: areaOfWindow(fenster),
        fenster,
        leseJournalsKonfig: readAreaJournalsConfig,
        listeEintraege: listeMarkdownDateien,
        istDatei: async (abs) => {
          try {
            return (await fs.stat(abs)).isFile();
          } catch {
            return false;
          }
        },
        groesse: async (abs) => (await fs.stat(abs)).size,
        leseDatei: (abs) => fs.readFile(abs, { encoding: 'utf8' }),
        pufferTexte: (abs) => bufferTexteAllerFenster(abs),
        // AUSLEGUNG: Ohne Einstellungs-Speicher gelten die Vorgaben, wie in
        // den übrigen Aufrufern von buildTaskEnv (etwa wiring.js).
        einstellungen: () => {
          const store = typeof getStore === 'function' ? getStore() : null;
          if (!store) return {};
          return {
            disabledExtensions: store.get('extensions.disabled'),
            tasksConfig: store.get('tasksConfig'),
            taskStates: store.get('taskStates'),
          };
        },
        historie: { resolveHistoryFor, recordMddOnSave },
        protokoll: (meldung, fehler) => console.warn(meldung, fehler),
      },
      params,
    );
  });

  // 4T-001407: Massen-Nachpflege. Ein Aufruf statt einer IPC-Runde je Eintrag —
  // bei einem Bestand in der Groessenordnung des Product Owners (rund 1320
  // Journal-Notizen) waere das je Eintrag der teuerste Teil des Laufs. Es gilt
  // dieselbe Ergaenzungs-Regel wie beim Oeffnen; ein Fehler an einer einzelnen
  // Datei bricht den Lauf nicht ab, sondern wird gezaehlt.
  handle('journals:ergaenzePropertiesBatch', async (event, params) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area' };
    const eintraege = Array.isArray(params && params.eintraege) ? params.eintraege : [];
    // 4T-002899: wie beim einzelnen Ergänzen.
    const genannt = ungespeichertListe(params && params.ungespeichert);
    if (genannt === null) return { ok: false, error: 'invalid input' };
    let geaendert = 0;
    let unveraendert = 0;
    let fehler = 0;
    // 4T-002879: Neben den Zählern die betroffenen Dateien je Ausgang des
    // Bausteins; die abgewiesenen nennt die Anzeige (4T-002906, Festlegung 3).
    const abgewiesen = [];
    const zusammenstoesse = [];
    const belegt = [];
    // 4T-003456: Einträge, die nicht in UTF-8 vorliegen und unverändert blieben.
    const keinUtf8 = [];
    // 4T-002899: Einträge, die ein Fenster mit ungespeicherten Änderungen hält.
    // Sie zählen weder als geändert noch als Fehler; die Anzeige nennt sie in
    // einem eigenen Satz.
    const ungespeichert = [];
    for (const eintrag of eintraege.slice(0, 20000)) {
      const relPath = eintrag && eintrag.relPath;
      const roh = eintrag && eintrag.properties;
      if (typeof relPath !== 'string' || !relPath || !roh || typeof roh !== 'object') {
        fehler++;
        continue;
      }
      const properties = {};
      for (const [key, wert] of Object.entries(roh)) {
        if (typeof key === 'string' && key !== '' && typeof wert === 'string' && wert !== '') {
          properties[key] = wert;
        }
      }
      const abs = path.resolve(area.rootPath, relPath);
      if (!isInsideArea(area.rootPath, abs)) {
        fehler++;
        continue;
      }
      try {
        const ausgang = await ergaenzeInDerReihe(abs, properties, {
          ungespeichert: genannt,
          bereichsWurzel: area.rootPath,
        });
        if (ausgang.unveraendert) unveraendert++;
        else if (ausgang.ungespeichert) ungespeichert.push(relPath);
        else if (ausgang.ok !== false) geaendert++;
        else {
          fehler++;
          if (ausgang.reason === 'definitionAbgewiesen') {
            abgewiesen.push({ relPath, urteil: urteilFuerAnzeige(ausgang.urteil) });
          } else if (ausgang.reason === 'collision') zusammenstoesse.push(relPath);
          else if (ausgang.reason === 'busy') belegt.push(relPath);
          else if (ausgang.reason === KEIN_UTF8) keinUtf8.push(relPath);
        }
      } catch {
        fehler++;
      }
    }
    return {
      ok: true,
      geaendert,
      unveraendert,
      fehler,
      abgewiesen,
      zusammenstoesse,
      belegt,
      ungespeichert,
      keinUtf8,
    };
  });

  // 4T-000434 (Epic 3E-000081): Existenz-Batch fuer die Kalender-Punkte — ein
  // Aufruf pro sichtbarem Monat statt einem stat-IPC pro Tag (begrenzter
  // Scan, Epic-Risiko Performance). Pfad-Sicherung pro Eintrag; unsichere
  // Pfade entfallen still. Kappung als Schutz gegen entartete Aufrufer.
  //
  // 4T-001065 (Epic 3E-000212): Kappung von 500 auf 1000 angehoben. Der
  // Jahres-Modus des Journal-Timeline-Blocks fragt bei einem Tages-Journal
  // 371 Pfade in einem Aufruf ab (am Kalenderjahr 2026 ausgezaehlt: zwoelf
  // Gitter mit 441 Zellen, davon 371 verschiedene Tage); mit 500 lag der
  // Regelbetrieb ohne nennenswerte Reserve unter der Grenze, und eine
  // greifende Kappung waere STILL — fehlende Punkte statt einer Meldung.
  // Der Schutz gegen entartete Aufrufer bleibt, er sitzt nur nicht mehr
  // dicht am realen Bedarf.
  handle('journals:entriesExist', async (event, params) => {
    const area = areaOfWindow(senderWindow(event));
    if (!area) return { ok: false, error: 'no area' };
    const relPaths = Array.isArray(params && params.relPaths) ? params.relPaths : [];
    const exists = {};
    await Promise.all(
      relPaths.slice(0, 1000).map(async (relPath) => {
        if (typeof relPath !== 'string' || !relPath) return;
        const abs = path.resolve(area.rootPath, relPath);
        if (!isInsideArea(area.rootPath, abs)) return;
        try {
          exists[relPath] = (await fs.stat(abs)).isFile();
        } catch {
          exists[relPath] = false;
        }
      }),
    );
    return { ok: true, exists };
  });
}

module.exports = { registerJournalIpc };
