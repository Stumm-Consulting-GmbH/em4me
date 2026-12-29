// 4T-000331 (Epic 3E-000060): Kern der Dokument-Historie — Container-Format der
// Markdown-Data-Datei (.mdd), Aenderungspakete mit zeilenbasierten Deltas,
// Anker-Snapshots, Hash-Absicherung und Rekonstruktion.
//
// Electron-frei und ohne Datei-Zugriff (rein auf Objekten/Strings), damit
// vollstaendig unit-testbar; Lesen/Schreiben der Dateien uebernimmt main.js.
// Node-Abhaengigkeit nur node:crypto (SHA-256).
//
// Container-Format (JSON): { schemaVersion: 1, history: { anchors, packets } }
// plus optionale Sektion `notes` (Dokument-Notiz, 4T-000358). Unbekannte
// Sektionen bleiben beim Schreiben erhalten (Vorwaerts-Kompatibilitaet fuer
// weitere Inhalte; Epic-Entscheidung).
//
// - Anker: { ts, baseSeq, text, hash } — voller Stand. `baseSeq` ist die
//   Anzahl der Pakete, die in diesem Stand bereits enthalten sind (0 =
//   Ausgangsstand vor dem ersten Paket). Der erste Eintrag einer Historie
//   ist immer ein Anker; danach alle ANCHOR_EVERY Pakete ein weiterer.
// - Paket: { ts, tsEnd, trigger, ops, hashAfter } plus optionales `comment`
//   (Schema sieht es vor, v1 laesst es ungenutzt). `ts` ist der Beginn des
//   Pakets, `tsEnd` die letzte darin zusammengefasste Speicherung (beide
//   UTC ISO-8601, sekundengenau). `trigger`: 'edit' (regulaeres Editieren)
//   oder 'external' (Fremd-Aenderung bzw. Aufholen nach Pause).
//   `hashAfter` ist der SHA-256 des LF-normalisierten Nachher-Stands —
//   der Abgleich gegen die reale Datei erkennt Fremd-Aenderungen, bevor
//   die Delta-Kette inkonsistent wuerde.
//
// 4T-002072 (Epic 3E-000192): Schema-Version des Bereichs-Index-Cache auf 8,
// die Begründung steht an der Konstante MDDA_CACHE_SCHEMA_VERSION.
'use strict';

const crypto = require('node:crypto');
const { diffLines, applyOps } = require('../../shared/line-diff');
// 4T-001439: Format-Regeln der Herkunft in eigenem Modul, weil die Historie nur
// ihr erster Nutzer ist; der Aenderungsbeleg der Datenbank braucht dieselben.
const { herkunftsFelder, gleicheHerkunft } = require('./mdd-herkunft');
// 4T-002420: Kalender- und Uhrzeit-Prüfung der Wanduhr-Zeit `nextDue` aus der
// Heimat der Datums-Werte.
const { isValidIsoDate, isValidTime } = require('../../shared/tasks/task-markers');
const { UNGETEILT_GRUENDE } = require('../../shared/workflows/workflow-konstanten');

const MDD_SCHEMA_VERSION = 1;
// Anker-Abstand: alle N Pakete ein voller Stand. Begrenzt Rekonstruktions-
// Aufwand und den Schadens-Radius einer defekten Stelle auf ein Segment.
const ANCHOR_EVERY = 20;

function hashText(text) {
  return crypto
    .createHash('sha256')
    .update(String(text ?? ''), 'utf8')
    .digest('hex');
}

// Zeitstempel gemaess Konvention: UTC ISO-8601, sekundengenau.
function isoSeconds(dateMs) {
  return new Date(dateMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function emptyContainer() {
  return { schemaVersion: MDD_SCHEMA_VERSION, history: { anchors: [], packets: [] } };
}

// Parst und validiert einen Container. Liefert { ok, container } bzw.
// { ok: false, error } — eine defekte Datei fuehrt beim Aufrufer zu
// ausgesetzter Protokollierung, nie zu Absturz oder Ueberschreiben.
function parseContainer(raw) {
  let parsed;
  try {
    parsed = JSON.parse(String(raw));
  } catch (err) {
    return { ok: false, error: `JSON: ${err && err.message ? err.message : 'Parse-Fehler'}` };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Container ist kein Objekt' };
  }
  if (parsed.schemaVersion !== MDD_SCHEMA_VERSION) {
    return { ok: false, error: `unbekannte schemaVersion: ${parsed.schemaVersion}` };
  }
  const h = parsed.history;
  if (!h || typeof h !== 'object' || !Array.isArray(h.anchors) || !Array.isArray(h.packets)) {
    return { ok: false, error: 'history-Sektion fehlt oder ist defekt' };
  }
  return { ok: true, container: parsed };
}

// Serialisierung lesbar eingerueckt: die .mdd ist bewusst sichtbar und
// transparent (Epic-Entscheidung), Einsehbarkeit schlaegt Kompaktheit.
function serializeContainer(container) {
  return JSON.stringify(container, null, 2) + '\n';
}

// --- 4T-000332 (Epic 3E-000060): Bereichsdatei und Einstellungs-Hierarchie -------

// Fester Dateiname der Bereichsdatei im Bereichs-Wurzelordner
// (PO-Entscheidung: produktneutral und umbenennungsfest; die eigene Endung
// .mdda schliesst Kollisionen mit Markdown-Dateien aus). 4T-000352 (Epic
// 3E-000064): Umbenennung von .mddb auf .mdda ("Markdown Data Area"); der
// Altname bleibt fuer die stille Einmal-Migration und die uebergangsweise
// Erkennung erhalten.
const MDDA_FILENAME = 'Area_Settings.mdda';
const LEGACY_MDDB_FILENAME = 'Area_Settings.mddb';

// Container der Bereichsdatei: gleiches Muster wie die .mdd, Sektion
// `settings` statt `history` (v1 nur der Historisierungs-Default).
function emptySettingsContainer() {
  return { schemaVersion: MDD_SCHEMA_VERSION, settings: {} };
}

function parseSettingsContainer(raw) {
  let parsed;
  try {
    parsed = JSON.parse(String(raw));
  } catch (err) {
    return { ok: false, error: `JSON: ${err && err.message ? err.message : 'Parse-Fehler'}` };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Container ist kein Objekt' };
  }
  if (parsed.schemaVersion !== MDD_SCHEMA_VERSION) {
    return { ok: false, error: `unbekannte schemaVersion: ${parsed.schemaVersion}` };
  }
  if (!parsed.settings || typeof parsed.settings !== 'object' || Array.isArray(parsed.settings)) {
    return { ok: false, error: 'settings-Sektion fehlt oder ist defekt' };
  }
  return { ok: true, container: parsed };
}

// --- 4T-000348 (Epic 3E-000062): Bereichs-Index-Cache (Area_Cache.mdda) -----------

// Eigene Cache-Datei im Bereichs-Wurzelordner, getrennt von Area_Settings.mdda
// (Architektur-Entscheidung des Epics): der Link-Index ist regenerierbarer
// Cache, die Bereichsdatei traegt Nutzer-Einstellungen. Die Trennung vermeidet
// Schreib-Churn an der Einstellungs-Datei; Loeschen der Cache-Datei ist
// gefahrlos (Neuaufbau beim naechsten Bereichs-Oeffnen).
const MDDA_CACHE_FILENAME = 'Area_Cache.mdda';

// 4T-000354 (Epic 3E-000065): Eigene schemaVersion NUR für den Area-Cache, entkoppelt
// von MDD_SCHEMA_VERSION (die auch History-.mdd und Settings trägt). Der Cache ist
// regenerierbar; das Anheben dieser Version verwirft ihn und baut ihn neu auf
// (hier: Ergänzung der Frontmatter-Properties), ohne History oder Settings zu
// invalidieren. Version 2: Properties-Map im parsed-Objekt. Version 3
// (4T-000502, Epic 3E-000096): Task-Zeilen-Liste im parsed-Objekt — Alt-Caches
// ohne sie müssen verworfen werden, sonst lieferte der Warmstart leere
// Task-Treffer für unveränderte Dateien. Version 4 (4T-001510, Epic
// 3E-000250): Marken der Datenbank-Behälter im parsed-Objekt, aus demselben
// Grund — aus einem Alt-Cache käme der Warmstart mit leerem Tabellen-Bestand
// zurück, und der Katalog meldete für unveränderte Dateien, es gebe keine
// Datenbank. Version 5 (4T-001610, Epic 3E-000252): der Datensatz-Bestand im
// parsed-Objekt, dazu bei einem Folge-Segment die Signatur der Definition,
// gegen die zugeordnet wurde. Ein Alt-Cache trägt beides nicht, und ein
// Warmstart aus ihm meldete für unveränderte Tabellen einen leeren Bestand.
// Version 6 (4T-002013, Epic 3E-000332): Verweise und Schlagworte aus
// Text-Zellen der Datentabelle in `hits` und `tags` des parsed-Objekts. Ein
// Alt-Cache trägt sie nicht, und der Warmstart übernähme für unveränderte
// Dateien das Ergebnis ohne sie; Rückverweise und Umbenennungs-Kandidaten aus
// bestehenden Tabellen fehlten dann bis zur nächsten Änderung der Datei.
// Version 7 (4T-002081, Epic 3E-000259): die vierte Marke der Datenbank,
// `query` für die Abfrage-Datei (`db-query`), in `dbKinds` des parsed-Objekts.
// Ein Alt-Cache führt sie für unveränderte Dateien nicht, und der Warmstart
// übernähme dessen Marken; eine vorhandene Abfrage-Datei fehlte in der
// Übersicht der Datenbank bis zur nächsten Änderung der Datei.
// Version 8 (4T-002023 und 4T-002072, Epic 3E-000192): Treffer aus der Angabe `table:` eines
// Diagramm-Blocks im hits-Feld. Die Form ist unverändert, aber ein Alt-Cache
// trägt sie nicht, und der Warmstart zeigte für unveränderte Dateien keinen
// Rückverweis aus dem Diagramm. Dazu (4T-002072): `blockIds` aus der Heimat,
// samt dem Namen der Kopf-Angabe `table:` einer Datentabelle; ein Alt-Cache
// kennt ihn nicht, und Verweise darauf gälten für unveränderte Dateien als
// defekt. Am Zug-Zweig als Versionen 6 und 7 vergeben; beim Nachzug auf den
// Integrationsstand nach 1.145.0 zu Version 8 zusammengefasst, nach der Regel
// unten (höchster Wert beider Seiten plus eins).
// Version 9 (4T-002387, Epic 3E-000265): die fünfte Marke der Datenbank,
// `record` für die Karteikarte (`db-record`), in `dbKinds` des parsed-Objekts.
// Ein Alt-Cache führt sie für unveränderte Dateien nicht, und der Warmstart
// übernähme dessen Marken; eine vorhandene Karteikarte trüge ihre Marke erst
// nach der nächsten Änderung der Datei.
// Version 10 (4T-002502, Epic 3E-000403; am Zug-Zweig als Version 9 vergeben, beim Nachzug auf 1.156.0 nach der Regel unten zu 10): Wiki-Verweise aus dem Kopf-Block
// (Zeichenketten-Werte der obersten Ebene und Listen darunter) im hits-Feld,
// mit ihrer Kopf-Block-Zeile als Fundstelle. Die Form ist unverändert, aber ein
// Alt-Cache trägt sie nicht, und der Warmstart übernähme für unveränderte
// Dateien das Ergebnis ohne sie; Rückverweise, Graph und die Verweis-Felder der
// Abfrage fehlten dann bis zur nächsten Änderung der Datei.
// Version 11 (4T-002517, Epic 3E-000402): Verweise aus der Angabe `abfrage=`
// einer Dashboard-Kachel im hits-Feld, mit der Marker-Zeile der Kachel als
// Fundstelle. Die Form ist unverändert, aber ein Alt-Cache trägt sie nicht, und
// der Warmstart übernähme für unveränderte Dateien das Ergebnis ohne sie; der
// Rückverweis aus dem Dashboard auf seine Abfrage-Datei fehlte dann bis zur
// nächsten Änderung der Datei.
// Version 12 (4T-002782, Epic 3E-000392): drei neue Felder im parsed-Objekt,
// `eigenAnkerVerweise` (Verweise auf eine Überschrift oder Block-Marke im selben
// Dokument), `verknuepfungsVerweise` (Verweise in einen verknüpften Bereich) und
// `blockVerweise` (Herkunft der Treffer aus Dashboard-Kachel, Diagramm-Angabe
// und Text-Zelle einer Datentabelle, nach der Zeile). Alle drei tragen allein
// die Liste der Verweise ohne Ziel. Ein Alt-Cache führt sie
// nicht, und der Warmstart übernähme für unveränderte Dateien das Ergebnis ohne
// sie; die Liste zeigte solche Verweise dann erst nach der nächsten Änderung.
// **Beim Rebase** auf einen Stand, der die Version unabhängig angehoben hat
// (der Diagramme-Zweig hebt sie für seine Zell-Verweise ebenfalls an), ist der
// Wert auf den höchsten beider Seiten plus eins zu setzen und hier ein Absatz
// je Seite zu führen; Git meldet dabei keinen Konflikt, wenn beide Seiten
// dieselbe Zahl gesetzt haben.
// Version 13 (4T-002863, Epic 3E-000449): Der Index liest den Rumpf ohne private
// Kommentare, und eine Aufgabe trägt neben der rohen Zeile die sichtbare
// (`sichtbar`). Ein Alt-Cache führt Treffer, Schlagworte, Verweise und
// Aufgaben samt Kommentar; der Warmstart übernähme sie für unveränderte
// Dateien, und ein Kommentar erschiene nach dem Update weiter in Abfrage,
// Erinnerung und Rückverweis. Der Container trägt zusätzlich die Regel
// `ohneKommentare`, nach der er gebaut wurde (index/cache.js).
// Version 14 (4T-003189, Epic 3E-000492): Ein relatives Unterseiten-Ziel
// (`[[/Name]]`, auch `doc=` einer Canvas-Karte) aus einem Folgeteil eines
// geteilten Dokuments steht im hits-Feld gegen den Namen der Kopf-Datei
// aufgelöst. Die Form ist unverändert, aber ein Alt-Cache trägt das Ziel mit dem
// Namen der Teil-Datei, und der Warmstart übernähme es für unveränderte Dateien;
// der Rückverweis auf die Unterseite fehlte dann weiter.
// Version 15 (4T-003267, Epic 3E-000500): Die Sprungziele der Überschriften
// (`headings`) entstehen wie in der Anzeige, also mit eigener Kennung, ohne
// Auszeichnungs-Zeichen und mit ihrer Zählung. Die Form ist unverändert, aber
// der Warmstart übernähme für unveränderte Dateien die alten Sprungziele; ein
// richtiger Verweis gälte dort weiter als gebrochen. Der Container trägt
// zusätzlich `ankerRegel`, die abgeschalteten unter den Erweiterungen, die sie
// ändern können (index/cache.js).
// Ebenfalls Version 15 (4T-003273, Epic 3E-000500, dieselbe Veröffentlichung):
// Eine Datei, die nur so heißt wie ein Folgeteil, löst relative Unterseiten-Ziele
// gegen ihren eigenen Namen auf. Die Form ist unverändert, ein Alt-Cache trägt
// für sie noch das Ziel gegen den gekürzten Namen.
const MDDA_CACHE_SCHEMA_VERSION = 15;

// Format: { schemaVersion, linkIndex: { files: { <relPath>: { mtimeMs, size,
// hash, parsed } } } }. `parsed` traegt das Datei-Parse-Ergebnis (hits,
// aliases, headings, blockIds, tags); md-Link-Ziele liegen relativ zur Wurzel
// (Umzugs-Toleranz; die Transformation macht der Aufrufer backlinks.js, der die
// Wurzel und die hits-Struktur kennt, damit dieses Modul path-frei bleibt).
function emptyCacheContainer() {
  return { schemaVersion: MDDA_CACHE_SCHEMA_VERSION, linkIndex: { files: {} } };
}

function parseCacheContainer(raw) {
  let parsed;
  try {
    parsed = JSON.parse(String(raw));
  } catch (err) {
    return { ok: false, error: `JSON: ${err && err.message ? err.message : 'Parse-Fehler'}` };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Container ist kein Objekt' };
  }
  if (parsed.schemaVersion !== MDDA_CACHE_SCHEMA_VERSION) {
    return { ok: false, error: `unbekannte schemaVersion: ${parsed.schemaVersion}` };
  }
  const li = parsed.linkIndex;
  if (
    !li ||
    typeof li !== 'object' ||
    !li.files ||
    typeof li.files !== 'object' ||
    Array.isArray(li.files)
  ) {
    return { ok: false, error: 'linkIndex-Sektion fehlt oder ist defekt' };
  }
  return { ok: true, container: parsed };
}

// Serialisierung KOMPAKT (ohne Einrueckung), bewusst anders als die lesbaren
// .mdd-/Settings-Container: die Cache-Datei ist Maschinen-Artefakt, Groesse
// schlaegt Einsehbarkeit.
function serializeCacheContainer(container) {
  return JSON.stringify(container) + '\n';
}

// Die eine Aufloesung der Drei-Ebenen-Schaltung (Epic-Entscheidung):
// Datei (YAML `history`) schlaegt Bereich (Area_Settings.mdda) schlaegt
// App-Einstellung; nicht gesetzt heisst erben. Rein und unit-testbar;
// die Ebenen-Werte beschafft main.js.
function resolveHistoryEnabled({ fileValue, areaValue, appValue }) {
  if (typeof fileValue === 'boolean') return { effective: fileValue, source: 'file' };
  if (typeof areaValue === 'boolean') return { effective: areaValue, source: 'area' };
  return { effective: !!appValue, source: 'app' };
}

// Revisionsliste fuer Anzeige und Rekonstruktion: Eintrag -1 ist der
// Ausgangsstand (erster Anker), 0..n-1 sind die Staende nach Paket i.
function revisionCount(history) {
  return history.packets.length;
}

// Rekonstruiert den Stand nach Paket `seq` (0-basiert); seq === -1 liefert
// den Ausgangsstand. Wirft bei defekter Kette (applyOps-Validierung).
function reconstructRevision(history, seq) {
  if (history.anchors.length === 0) {
    throw new Error('mdd: Historie ohne Anker');
  }
  const wanted = seq + 1; // Anzahl anzuwendender Pakete
  let anchor = null;
  for (const a of history.anchors) {
    if (a.baseSeq <= wanted && (!anchor || a.baseSeq > anchor.baseSeq)) anchor = a;
  }
  if (!anchor) {
    throw new Error(`mdd: kein Anker fuer Revision ${seq}`);
  }
  let text = anchor.text;
  for (let i = anchor.baseSeq; i < wanted; i++) {
    const packet = history.packets[i];
    if (!packet) throw new Error(`mdd: Paket ${i} fehlt`);
    text = applyOps(text, packet.ops);
  }
  return text;
}

// Juengster protokollierter Stand (Text + Hash); null bei leerer Historie.
function lastRecordedState(history) {
  if (history.anchors.length === 0) return null;
  const lastSeq = history.packets.length - 1;
  const lastPacket = lastSeq >= 0 ? history.packets[lastSeq] : null;
  // Hash liegt am Paket bzw. Anker; Text nur bei Bedarf rekonstruieren.
  if (lastPacket) {
    return {
      hash: lastPacket.hashAfter,
      getText: () => reconstructRevision(history, lastSeq),
    };
  }
  const anchor = history.anchors[0];
  return { hash: anchor.hash, getText: () => anchor.text };
}

// Haengt bei Abweichung zwischen protokolliertem Stand und realem Datei-
// Inhalt ein Aufhol-Paket (`external`) an: Fremd-Aenderungen und Pausen
// brechen die Kette nicht, sondern werden Teil der Historie. Liefert true,
// wenn ein Paket entstanden ist.
// 4T-001439: Ein fremd ausgeloestes Paket bekommt BEWUSST keine Herkunft. Wer
// eine externe Aenderung nur bemerkt, hat sie nicht gemacht; die Angabe waere
// eine falsche Feststellung. Der Auslöser `external` sagt ohnehin, woher sie kam.
function recordExternalIfNeeded(container, diskText, nowMs) {
  const history = container.history;
  const last = lastRecordedState(history);
  if (!last) return false;
  const diskHash = hashText(diskText);
  if (diskHash === last.hash) return false;
  const baseText = last.getText();
  const ops = diffLines(baseText, diskText);
  const ts = isoSeconds(nowMs);
  maybeAddAnchor(history, baseText, nowMs);
  history.packets.push({ ts, tsEnd: ts, trigger: 'external', ops, hashAfter: diskHash });
  return true;
}

// Anker werden VOR dem Anfuegen des naechsten Pakets gesetzt (Text = Stand
// nach allen bisherigen, finalen Paketen). So entsteht nie ein Anker auf
// einem noch offenen Paket, dessen Delta beim Coalescing weiter veraendert
// wird — der Anker-Text bliebe sonst als veralteter Stand zurueck.
function maybeAddAnchor(history, stateAfterAllPackets, nowMs) {
  const count = history.packets.length;
  const lastAnchor = history.anchors[history.anchors.length - 1];
  if (count > 0 && count % ANCHOR_EVERY === 0 && (!lastAnchor || lastAnchor.baseSeq < count)) {
    history.anchors.push({
      ts: isoSeconds(nowMs),
      baseSeq: count,
      text: stateAfterAllPackets,
      hash: hashText(stateAfterAllPackets),
    });
  }
}

// Kern-Schritt beim Speichern. Eingaben: Container, Datei-Inhalt vor dem
// Speichern (null, wenn die Datei neu ist), der gespeicherte neue Inhalt,
// die Uhrzeit sowie der In-Memory-Zustand des offenen Pakets. Zeitlogik
// ueber injizierte Uhrzeit (nowMs), damit unit-testbar.
//
// Paket-Bildung (Coalescing, PO-Entscheidung): Folge-Speicherungen werden
// in das offene Paket gemergt, solange weder die maximale Paket-Dauer
// (seit Paket-Beginn) noch der Inaktivitaets-Schluss (seit der letzten
// Speicherung) ueberschritten ist. Beide Grenzen werden beim naechsten
// Speichern geprueft; es laufen keine Timer.
//
// Rueckgabe: { changed, openPacket } — `openPacket` ist der neue In-Memory-
// Zustand ({ baseText, startedMs, lastMs } oder null), `changed` sagt, ob
// der Container geschrieben werden muss.
function recordSave(container, opts) {
  const { previousText, newText, nowMs, maxPacketMs, inactivityMs } = opts;
  // 4T-001439: Die Herkunft kommt von aussen herein; dieses Modul bleibt ohne
  // Zugriff auf das System (siehe Kopf) und damit voll unit-testbar.
  const herkunft = herkunftsFelder(opts.herkunft);
  let openPacket = opts.openPacket || null;
  const history = container.history;
  let changed = false;

  // Erste protokollierte Speicherung: Anker mit dem Ausgangsstand
  // (Datei-Inhalt vor dem Speichern; leer bei neuer Datei).
  if (history.anchors.length === 0) {
    const baseText = previousText ?? '';
    history.anchors.push({
      ts: isoSeconds(nowMs),
      baseSeq: 0,
      text: baseText,
      hash: hashText(baseText),
    });
    openPacket = null;
    changed = true;
  } else if (previousText !== null && previousText !== undefined) {
    // Hash-Abgleich gegen den realen Datei-Stand vor dem Speichern.
    if (recordExternalIfNeeded(container, previousText, nowMs)) {
      openPacket = null; // Fremd-Stand beendet ein offenes Paket
      changed = true;
    }
  }

  // Coalescing nur in das Paket, das dieser In-Memory-Zustand selbst
  // angelegt hat (`seq`-Besitz) — nie in ein fremdes oder aelteres Paket.
  const canCoalesce =
    openPacket &&
    openPacket.seq === history.packets.length - 1 &&
    history.packets.length > 0 &&
    history.packets[history.packets.length - 1].trigger === 'edit' &&
    nowMs - openPacket.startedMs < maxPacketMs &&
    nowMs - openPacket.lastMs < inactivityMs &&
    // 4T-001439: Nur in ein Paket derselben Herkunft weiterschreiben, sonst
    // truege es die Person, die es begonnen hat, waehrend eine andere darin
    // weiterschrieb. Bei einem Wechsel beginnt ein neues Paket.
    gleicheHerkunft(history.packets[history.packets.length - 1], herkunft);

  if (canCoalesce) {
    const ops = diffLines(openPacket.baseText, newText);
    const lastIdx = history.packets.length - 1;
    if (ops.length === 0) {
      // Innerhalb des Fensters auf den Basis-Stand zurueckgekehrt: das
      // Paket waere leer und entfaellt (samt eines dadurch verwaisten
      // Ankers); das Fenster ist damit geschlossen.
      history.packets.pop();
      while (
        history.anchors.length > 1 &&
        history.anchors[history.anchors.length - 1].baseSeq > history.packets.length
      ) {
        history.anchors.pop();
      }
      return { changed: true, openPacket: null };
    }
    const packet = history.packets[lastIdx];
    packet.ops = ops;
    packet.tsEnd = isoSeconds(nowMs);
    packet.hashAfter = hashText(newText);
    return { changed: true, openPacket: { ...openPacket, lastMs: nowMs } };
  }

  // Neues Paket gegen den Datei-Stand vor dem Speichern.
  const baseState = lastRecordedState(history);
  const baseText = baseState ? baseState.getText() : '';
  const ops = diffLines(baseText, newText);
  if (ops.length === 0) {
    // Inhalt unveraendert (z.B. Speichern ohne Aenderung): kein Paket.
    return { changed, openPacket: null };
  }
  const ts = isoSeconds(nowMs);
  maybeAddAnchor(history, baseText, nowMs);
  history.packets.push({
    ts,
    tsEnd: ts,
    trigger: 'edit',
    ops,
    hashAfter: hashText(newText),
    ...herkunft,
  });
  const seq = history.packets.length - 1;
  return {
    changed: true,
    openPacket: { baseText, seq, startedMs: nowMs, lastMs: nowMs },
  };
}

// --- 4T-000358 (Epic 3E-000066): Dokument-Notiz -----------------------------------

// Optionale `notes`-Sektion des Containers: EINE Markdown-fähige Notiz pro
// Dokument (PO-Entscheidung), v1 als { text, updated }. Bewusst getrennt von
// `history` und ohne eigene Historie — es zählt immer der aktuelle Stand.
// getNote/setNote sind tolerant: `parseContainer` validiert die Sektion nicht,
// eine fehlende oder defekte `notes`-Sektion setzt nur die Notiz aus, nie die
// Historie.

// Liefert die Notiz als { text, updated } oder null, wenn keine wohlgeformte
// Notiz vorliegt (fehlend, kein Objekt oder `text` kein String). `updated` ist
// null, falls der Zeitstempel fehlt oder kein String ist.
function getNote(container) {
  const notes = container && container.notes;
  if (!notes || typeof notes !== 'object' || Array.isArray(notes)) return null;
  if (typeof notes.text !== 'string') return null;
  return { text: notes.text, updated: typeof notes.updated === 'string' ? notes.updated : null };
}

// Setzt die Notiz ersatzlos (keine Historie). Leerer oder reiner Whitespace-
// Text entfernt die Sektion; der gespeicherte Text bleibt sonst unveraendert
// (nur die Leer-Pruefung trimmt). `updated` ist UTC ISO-8601 sekundengenau
// (Zeitstempel-Konvention). Gibt den Container zurueck.
function setNote(container, text, nowMs) {
  const value = String(text ?? '');
  if (value.trim() === '') {
    delete container.notes;
  } else {
    container.notes = { text: value, updated: isoSeconds(nowMs) };
  }
  return container;
}

// --- 4T-000363 (Epic 3E-000067): Block-Metadaten ----------------------------------

// Optionale `blockData`-Sektion des Containers: strukturierte Metadaten pro
// Block-Anker (`^id`), analog zur Frontmatter-Ebene, aber pro Block. Schema
// (Konzept-Entscheidung 2, 4T-000362):
//   blockData: { <ankerId>: { values: { <schluessel>: wert }, updated } }
// `updated` je Anker in UTC ISO-8601 sekundengenau; keine Typ-Persistenz (Typen
// per Wert-Inferenz auf Renderer-Seite, wie bei den Frontmatter-Properties).
// Bewusst getrennt von `history`/`notes` und ohne eigene Historie — es zaehlt
// der aktuelle Stand. Fehler-Isolation nach dem `notes`-Muster: parseContainer
// validiert die Sektion nicht, eine fehlende oder defekte `blockData`-Sektion
// setzt nur die Block-Metadaten aus, nie die Historie. Die Anker-ID-Syntax
// pruefen die Aufrufer (main.js/Renderer ueber src/shared/block-anchors.js);
// dieses Modul bleibt bewusst path- und markdown-frei.

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// Liefert den Eintrag eines Ankers als { values, updated } oder null, wenn kein
// wohlgeformter Eintrag vorliegt. `updated` ist null, falls der Zeitstempel
// fehlt oder kein String ist. Tolerant (Fehler-Isolation).
function getBlockData(container, anchorId) {
  const section = container && container.blockData;
  if (!isPlainObject(section)) return null;
  const entry = section[anchorId];
  if (!isPlainObject(entry) || !isPlainObject(entry.values)) return null;
  return {
    values: entry.values,
    updated: typeof entry.updated === 'string' ? entry.updated : null,
  };
}

// Liefert alle wohlgeformten Anker-Eintraege als { <id>: { values, updated } }.
// Defekte Einzel-Eintraege werden uebersprungen (nicht der ganze Container).
// Leeres Objekt bei fehlender oder defekter Sektion.
function getAllBlockData(container) {
  const section = container && container.blockData;
  const out = {};
  if (!isPlainObject(section)) return out;
  for (const id of Object.keys(section)) {
    const entry = section[id];
    if (!isPlainObject(entry) || !isPlainObject(entry.values)) continue;
    out[id] = {
      values: entry.values,
      updated: typeof entry.updated === 'string' ? entry.updated : null,
    };
  }
  return out;
}

// Anker-IDs, die derzeit Block-Metadaten tragen (nur wohlgeformte Eintraege).
function blockAnchorIdsWithData(container) {
  return Object.keys(getAllBlockData(container));
}

// Setzt die `values` eines Ankers ersatzlos (keine Historie) und aktualisiert
// `updated`. Ein leeres values-Objekt (keine Schluessel) entfernt den Anker-
// Eintrag; eine dadurch leer gewordene Sektion wird ganz entfernt (Muster
// `notes`). Ein leerer/kein Anker-Schluessel wird ignoriert. Gibt den Container
// zurueck.
function setBlockData(container, anchorId, values, nowMs) {
  if (typeof anchorId !== 'string' || anchorId.length === 0) return container;
  const clean = isPlainObject(values) ? values : {};
  if (Object.keys(clean).length === 0) {
    if (isPlainObject(container.blockData)) {
      delete container.blockData[anchorId];
      if (Object.keys(container.blockData).length === 0) delete container.blockData;
    }
    return container;
  }
  if (!isPlainObject(container.blockData)) container.blockData = {};
  container.blockData[anchorId] = { values: clean, updated: isoSeconds(nowMs) };
  return container;
}

// Benennt den Anker-Schluessel `fromId` auf `toId` um (verschiebt den Eintrag).
// Dient dem Umbenennen-Kommando und dem Zuordnen verwaister Daten (Konzept-
// Entscheidung 3). `updated` wird neu gesetzt (Schreibvorgang). Existiert kein
// wohlgeformter Eintrag unter `fromId` oder ist `toId` leer/gleich `fromId`,
// passiert nichts; ein bestehender `toId`-Eintrag wird ueberschrieben (das Panel
// bietet das Zuordnen nur zu Ankern ohne Daten an). Gibt den Container zurueck.
function renameBlockAnchor(container, fromId, toId, nowMs) {
  const section = container && container.blockData;
  if (!isPlainObject(section)) return container;
  if (typeof toId !== 'string' || toId.length === 0 || fromId === toId) return container;
  const entry = section[fromId];
  if (!isPlainObject(entry) || !isPlainObject(entry.values)) return container;
  delete section[fromId];
  section[toId] = { values: entry.values, updated: isoSeconds(nowMs) };
  return container;
}

// --- 4T-002348 (Epic 3E-000184): Lauf-Stand eines Workflows -----------------------

// Optionale `workflow`-Sektion in der Begleitdatei einer Workflow-Datei (Story
// 4S-001106, Entscheidung 2d der Konzept-Stufe; Stufe 2: Story 4S-001131,
// 4T-002420). Schema:
//   workflow: {
//     runs,                                    Zahl der Läufe
//     lastRun: { at, status, line?, code?,     der letzte Lauf
//                origin?, journal?, journalTruncated?,
//                event? },
//     armed?:   { at, hash },                  Scharf-Zustand (Stufe 2)
//     nextDue?: 'JJJJ-MM-TTTHH:MM',            nächster fälliger Lauf (Stufe 2)
//     skipped?: { at, due },                   jüngster verfallener Lauf (Stufe 2)
//   }
// `at` überall in UTC ISO-8601 sekundengenau wie die übrigen Zeitstempel; `line`
// und `code` nur, wo der Status sie trägt.
//
// Stufe 2 (4T-002420):
// - `origin` aus `manual`, `schedule`, `catch-up`; ein Lauf der Stufe 1 trägt
//   keine Herkunft und wird als `manual` gelesen, weil die Stufe 1 nur den
//   Start von Hand kannte.
// - `journal` des letzten Laufs: Liste von { line, command, path }, `path`
//   relativ zur Bereichs-Wurzel mit `/`; ein neuer Lauf ersetzt es mit dem
//   letzten Lauf. Fehlt es, hat der Absender keines gemeldet — das ist etwas
//   anderes als eine leere Liste (nichts berührt). Seit 4T-002545 trägt eine
//   Zeile eines Datenbank-Schritts dazu { table, record, transaction }:
//   Tabelle, Datensatz und Vorgangs-Kennung des Auftrags. Seit 4T-003400 trägt
//   eine Zeile `otherWindow: true`, wenn die Wirkung im ungespeicherten Stand
//   eines anderen Fensters liegt. `journalTruncated: true`,
//   wenn die Liste an ihrer Grenze abgeschnitten wurde.
// - `armed`: Zeitpunkt der Scharf-Schaltung und Prüfsumme der Definition
//   (src/main/workflows/workflow-definition-hash.js). Fehlt das Feld, ist der
//   Workflow nicht scharf; «nicht scharf» schreibt das Feld weg, nie `null`.
// - `nextDue`: lokale Wanduhr-Zeit im Format der Erinnerungen, kein UTC (die
//   Fälligkeit ist ein Fach-Wert wie ein Erinnerungs-Zeitpunkt). Fehlt das Feld,
//   ist kein Lauf geplant.
// - `skipped`: ein mit `missed: skip` verfallener Lauf — `at` der Zeitpunkt der
//   Feststellung (UTC), `due` die verfallene Fälligkeit (Wanduhr). Er zählt
//   nicht als Lauf und ersetzt `lastRun` nicht; ob er jünger ist als der letzte
//   Lauf, sagt der Vergleich der beiden `at`.
//
// Stufe 3 (4T-002460):
// - `origin` dazu `event`; ein Lauf nach Ereignis trägt `event`:
//   { type, file?, from?, task? } mit `file` und `from` relativ zur
//   Bereichs-Wurzel mit `/` (wie das Journal) und dem Aufgaben-Text `task`.
//
// Fehler-Isolation nach dem `notes`-Muster: `parseContainer` validiert die
// Sektion nicht, eine defekte Sektion setzt nur den Lauf-Stand aus, ein
// defektes Feld nur sich selbst. Weitere, unbekannte Felder der Sektion bleiben
// beim Schreiben erhalten. Beim Kopieren reist die Sektion bewusst nicht mit
// (Auswahl in src/main/ipc/area-copy.js): Eine kopierte Workflow-Datei ist nie
// scharf.

const WALL_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const HASH_RE = /^[0-9a-f]{64}$/;

// Ist der Wert eine gültige lokale Wanduhr-Zeit `JJJJ-MM-TTTHH:MM`? Form und
// Kalender, mit den Prüfungen der Aufgaben-Marker als Heimat.
function isWorkflowWallTime(value) {
  return (
    typeof value === 'string' &&
    WALL_TIME_RE.test(value) &&
    isValidIsoDate(value.slice(0, 10)) &&
    isValidTime(value.slice(11))
  );
}

// Ist der Wert eine Prüfsumme der Definition (SHA-256, hexadezimal)?
function isWorkflowDefinitionHash(value) {
  return typeof value === 'string' && HASH_RE.test(value);
}

// 4T-002545: eine Journal-Zeile; Tabelle, Datensatz und Vorgangs-Kennung nur
// zusammen und wohlgeformt, sonst ohne sie.
// 4T-003400 (Nachtrag Fehler-Release 2): `otherWindow` nur als `true`.
function journalEintrag(e) {
  const zeile = { line: e.line, command: e.command, path: e.path };
  if (e.otherWindow === true) zeile.otherWindow = true;
  // 4T-003197: der Grund eines ungeteilt gebliebenen Dokuments, nur aus der
  // geschlossenen Liste; jeder andere Wert entfällt beim Schreiben und Lesen.
  if (UNGETEILT_GRUENDE.includes(e.hinweis)) zeile.hinweis = e.hinweis;
  const datenbank =
    typeof e.table === 'string' &&
    typeof e.record === 'string' &&
    Number.isSafeInteger(e.transaction);
  return datenbank
    ? { ...zeile, table: e.table, record: e.record, transaction: e.transaction }
    : zeile;
}

// 4T-003402 (Nachtrag Fehler-Release 2): Eine Journal-Zeile behält die Angabe
// `ohneIndex` ({ anzahl, name }), wenn der Verweis-Nachzug Verweise ohne Endung
// stehen ließ, weil der Bereichs-Index noch aufgebaut wurde; nur wohlgeformt,
// sonst entfällt sie. 4T-003456: ebenso `keinUtf8`, Dokumente ohne UTF-8.
function journalEintragMitOhneIndex(e) {
  const zeile = { ...journalEintrag(e) };
  for (const feld of ['ohneIndex', 'keinUtf8']) {
    const o = e[feld];
    if (!isPlainObject(o) || !Number.isSafeInteger(o.anzahl) || o.anzahl < 1) continue;
    if (typeof o.name === 'string') zeile[feld] = { anzahl: o.anzahl, name: o.name };
  }
  return zeile;
}

function leseJournal(roh) {
  if (!Array.isArray(roh)) return null;
  return roh
    .filter(
      (e) =>
        isPlainObject(e) &&
        Number.isInteger(e.line) &&
        typeof e.command === 'string' &&
        typeof e.path === 'string',
    )
    .map(journalEintragMitOhneIndex);
}

function leseEreignis(roh) {
  if (!isPlainObject(roh) || typeof roh.type !== 'string') return null;
  const ereignis = { type: roh.type };
  for (const feld of ['file', 'from', 'task']) {
    if (typeof roh[feld] === 'string') ereignis[feld] = roh[feld];
  }
  return ereignis;
}

function leseLauf(last) {
  if (!isPlainObject(last) || typeof last.at !== 'string' || typeof last.status !== 'string') {
    return null;
  }
  const lastRun = { at: last.at, status: last.status };
  if (Number.isInteger(last.line)) lastRun.line = last.line;
  if (typeof last.code === 'string') lastRun.code = last.code;
  lastRun.origin = typeof last.origin === 'string' ? last.origin : 'manual';
  const journal = leseJournal(last.journal);
  if (journal) lastRun.journal = journal;
  if (last.journalTruncated === true) lastRun.journalTruncated = true;
  const ereignis = leseEreignis(last.event);
  if (ereignis) lastRun.event = ereignis;
  return lastRun;
}

function leseArmed(roh) {
  if (!isPlainObject(roh) || typeof roh.at !== 'string' || !isWorkflowDefinitionHash(roh.hash)) {
    return null;
  }
  return { at: roh.at, hash: roh.hash };
}

function leseSkipped(roh) {
  if (!isPlainObject(roh) || typeof roh.at !== 'string' || !isWorkflowWallTime(roh.due)) {
    return null;
  }
  return { at: roh.at, due: roh.due };
}

// Liefert { runs, lastRun, armed, nextDue, skipped } oder null, wenn kein
// wohlgeformter Stand vorliegt; ein fehlendes oder defektes Feld ist `null`
// (`runs` 0). Ein Stand der Stufe 1 ohne die Felder der Stufe 2 ist nicht scharf.
function getWorkflowRun(container) {
  const section = container && container.workflow;
  if (!isPlainObject(section)) return null;
  const runs = Number.isInteger(section.runs) && section.runs >= 0 ? section.runs : 0;
  const stand = {
    runs,
    lastRun: leseLauf(section.lastRun),
    armed: leseArmed(section.armed),
    nextDue: isWorkflowWallTime(section.nextDue) ? section.nextDue : null,
    skipped: leseSkipped(section.skipped),
  };
  const leer = runs === 0 && !stand.lastRun && !stand.armed && !stand.nextDue && !stand.skipped;
  return leer ? null : stand;
}

function workflowSection(container) {
  return isPlainObject(container.workflow) ? container.workflow : {};
}

// Zählt einen Lauf und ersetzt den letzten Lauf samt Journal. `run` ist bereits
// geprüft ({ status, line?, code?, startedAt?, origin?, journal?,
// journalTruncated? }); `at` ist der Beginn des Laufs, ohne Angabe der
// Zeitpunkt des Schreibens. Gibt den Container zurück.
function recordWorkflowRun(container, run, nowMs) {
  const bisher = getWorkflowRun(container);
  const section = workflowSection(container);
  const at = Number.isFinite(run.startedAt) ? run.startedAt : nowMs;
  const lastRun = { at: isoSeconds(at), status: run.status };
  if (Number.isInteger(run.line)) lastRun.line = run.line;
  if (typeof run.code === 'string') lastRun.code = run.code;
  if (typeof run.origin === 'string') lastRun.origin = run.origin;
  if (Array.isArray(run.journal)) {
    lastRun.journal = run.journal.map(journalEintragMitOhneIndex);
  }
  if (run.journalTruncated === true) lastRun.journalTruncated = true;
  const ereignis = leseEreignis(run.event);
  if (ereignis) lastRun.event = ereignis;
  container.workflow = { ...section, runs: (bisher ? bisher.runs : 0) + 1, lastRun };
  return container;
}

// Setzt ein Feld der Sektion oder nimmt es zurück (null: das Feld fällt weg).
// Ein Zurücknehmen ohne vorhandenes Feld lässt den Container unberührt und legt
// keine leere Sektion an.
function setzeSektionsFeld(container, feld, wert) {
  const bisher = workflowSection(container);
  if (wert === null && !Object.prototype.hasOwnProperty.call(bisher, feld)) return container;
  const section = { ...bisher };
  if (wert === null) delete section[feld];
  else section[feld] = wert;
  container.workflow = section;
  return container;
}

// Setzt den Scharf-Zustand ({ hash }, geprüft) mit dem Zeitpunkt des Schreibens
// oder nimmt ihn zurück (null: das Feld fällt weg). Gibt den Container zurück.
function setWorkflowArmed(container, armed, nowMs) {
  const wert = armed === null ? null : { at: isoSeconds(nowMs), hash: armed.hash };
  return setzeSektionsFeld(container, 'armed', wert);
}

// Setzt den nächsten fälligen Lauf (Wanduhr-Zeit, geprüft) oder nimmt ihn
// zurück (null: das Feld fällt weg). Gibt den Container zurück.
function setWorkflowNextDue(container, nextDue) {
  return setzeSektionsFeld(container, 'nextDue', nextDue);
}

// Vermerkt einen verfallenen Lauf (`due`, geprüft) und setzt in derselben
// Änderung den nächsten fälligen Lauf (`nextDue`, geprüft oder null). Gibt den
// Container zurück.
function recordWorkflowSkipped(container, { due, nextDue }, nowMs) {
  setWorkflowNextDue(container, nextDue);
  return setzeSektionsFeld(container, 'skipped', { at: isoSeconds(nowMs), due });
}

module.exports = {
  MDD_SCHEMA_VERSION,
  MDDA_CACHE_SCHEMA_VERSION,
  ANCHOR_EVERY,
  hashText,
  isoSeconds,
  emptyContainer,
  parseContainer,
  serializeContainer,
  revisionCount,
  reconstructRevision,
  lastRecordedState,
  recordExternalIfNeeded,
  recordSave,
  // 4T-000358 (Epic 3E-000066): Dokument-Notiz.
  getNote,
  setNote,
  // 4T-000363 (Epic 3E-000067): Block-Metadaten.
  getBlockData,
  getAllBlockData,
  blockAnchorIdsWithData,
  setBlockData,
  renameBlockAnchor,
  // 4T-002348 (Epic 3E-000184): Lauf-Stand eines Workflows.
  getWorkflowRun,
  recordWorkflowRun,
  // 4T-002420 (Epic 3E-000366): Scharf-Zustand, Fälligkeit und Verfall.
  isWorkflowWallTime,
  isWorkflowDefinitionHash,
  setWorkflowArmed,
  setWorkflowNextDue,
  recordWorkflowSkipped,
  MDDA_FILENAME,
  LEGACY_MDDB_FILENAME,
  emptySettingsContainer,
  parseSettingsContainer,
  resolveHistoryEnabled,
  // 4T-000348 (Epic 3E-000062): Bereichs-Index-Cache.
  MDDA_CACHE_FILENAME,
  emptyCacheContainer,
  parseCacheContainer,
  serializeCacheContainer,
};
