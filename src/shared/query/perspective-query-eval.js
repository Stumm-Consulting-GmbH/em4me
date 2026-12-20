'use strict';

// 4T-000402 (Epic 3E-000076): Auswertung der Perspective-Query-Sprache.
// Gegenstück zum Parser in perspective-query.js (der den Fence-Body in den
// Abfrage-AST zerlegt); eigenes Modul, damit beide je EIN Thema tragen:
// dort die Sprache, hier die Werte. Prozess-neutral (kein Electron, kein
// DOM), kein eval — die Auswertung läuft ausschließlich über den AST-Walker.
//
// 4T-000987 (Epic 3E-000196): Kern des Ordners `query/`. Er trägt die Feld-
// Auflösung, den Ausdrucks-Walker, die FROM-Quellen und die Ergebnis-
// Pipeline; die übrigen Teile liegen in den Schwester-Modulen:
//   query-format.js       Werte-Modell (Typ-Prüfer, Koerzierung, Gleichheit)
//                         und Anzeige-Form; Blatt des Ordners
//   query-functions.js    Funktions-Katalog, AST-Validierung, Link-Bedarf
//   query-task-fields.js  Feld-Katalog des TASKS-Scopes
//   query-record-fields.js  Feld-Katalog des RECORDS-Scopes (4T-002039)
//   query-sources.js      Quellen-Ebene (FROM: Ordner, Tag, Link, Selbstbezug)
//                         samt der Ordner-Normalisierung; Blatt (4T-001070)
//   query-platzhalter.js  Platzhalter `$name`: Stellen-Prüfung und Bindung;
//                         Blatt, hier allein als Rückfall «alle» (4T-002511)
//   formula-library.js    Liste der Formel-Bibliothek, vom Funktions-Katalog
//                         geladen; Blatt (4T-002449)
// Der Import-Graph läuft ausschließlich von hier nach unten; kein
// Schwester-Modul lädt den Kern. Ausnahme ist query-aggregate.js (4T-002078),
// das ÜBER dem Kern steht: Es wertet über einer Gruppe aus und ruft dafür den
// Kern je Zeile; der Kern kennt es nicht.
//
// Das Werte-Modell steht im Kopf von query-format.js.
//
// Kontext-Struktur (pro Datei vom Aufrufer bereitgestellt, alle Teile optional):
//   ctx = {
//     root,              4T-001070 (Epic 3E-000211): Wurzel-Pfad des Suchraums —
//                        nötig, weil Link-Werte den absoluten, file.path/
//                        file.folder aber den wurzel-relativen Pfad tragen
//     self,              4T-001070 (Epic 3E-000211): Kontext der TRÄGER-Datei des
//                        Fence (selbst wieder eine Struktur dieser Form, aber
//                        ohne block/task/self). Ziel des `this.`-Präfixes und
//                        der Selbstbezugs-Quelle; fehlt, wenn die Träger-Datei
//                        nicht im Index liegt
//     props,             Frontmatter-Properties (lowercase-Schlüssel -> Skalar/Liste)
//     file: {            implizite Datei-Felder (Namensraum `file.`)
//       name, folder, path, ext,      Strings (folder/path wurzel-relativ, '/');
//       size, ctimeMs, mtimeMs,       Zahlen (Epoch-ms; 0/fehlend -> null),
//       tags, aliases,                String-Listen,
//       inlinks, outlinks,            Listen von { path, name }
//     },
//     now,               Bezugszeitpunkt für date(today)/date(now) (Epoch-ms)
//     resolveLinkTarget, (targetText) -> Set<pfad-lowercase> für FROM-Link-Quellen
//     block,             4T-000409 (Epic 3E-000077): Block-Kontext des BLOCKS-Scopes
//                        { anchor, values, updatedMs } — pro Block-Treffer;
//                        fehlt auf Datei-Ebene (Datei-Scope unverändert)
//     task,              4T-000502 (Epic 3E-000096): Task-Kontext des TASKS-Scopes
//                        { model (Task-Modell aus task-markers.js), line,
//                          heading, statusType, description, tags, urgency
//                          (4T-000505, vorberechneter Score) } — pro
//                        Task-Treffer; fehlt in den anderen Scopes
//     record,            4T-002039 (Epic 3E-000258): Datensatz-Kontext des
//                        RECORDS-Scopes { table, id, path, display, values }
//                        (Feld-Katalog in query-record-fields.js); `file` ist
//                        dort die Tabellen-Datei
//   }
//
// Semantik-Grundsätze:
// - Alt-Verhalten bleibt exakt erhalten: `=`/`!=`/IN/NOT IN vergleichen Strings
//   case-insensitiv, Listen als Mitgliedschaft; fehlendes Feld macht `=` falsch
//   und `!=` wahr.
// - Typ-Fehler sind weich: nicht auswertbare Ausdrücke ergeben null, Vergleiche
//   mit null sind falsch (außer der Ungleichheit). Kein Wurf zur Laufzeit.
// - Ordnungs-Vergleiche typ-gerecht: Datum chronologisch (ISO-Strings werden
//   als Datum erkannt), Zahl numerisch (auch Zahl-Strings), String
//   lexikographisch case-insensitiv.

const {
  isDate,
  isDur,
  // 4T-002735 (Bündel 3E-000494): Erkennung samt Zeitzonen-Angabe.
  parseIsoDateMs,
  coerceDateMs,
  coerceNumber,
  truthy,
  equalsValue,
  // 4T-001071 (Epic 3E-000211): Anzeige-Form für den Verkettungs-Rückfall.
  formatValue,
  // 4T-001074 (Epic 3E-000211): ausgezeichneter Anzeige-Wert.
  isRich,
  plainValue,
  concatRich,
  isRecordRef,
  // 4T-002449 (Epic 3E-000378): Meldungs-Wert einer Formel.
  isMessage,
  // 4T-002669 (Epic 3E-000494): Kalender-Rechnung reiner Daten.
  istReinesDatum,
  kalenderTageDifferenzMs,
  kalenderTageAddieren,
} = require('./query-format.js');
// 4T-002449: Nachschlagen über Kern-Liste und schaltbare Funktions-Gruppen.
const { lookupFunction } = require('./query-functions.js');
const { resolveTaskField } = require('./query-task-fields.js');
// 4T-002039 (Epic 3E-000258): Feld-Katalog der Datensatz-Ebene; seit 4T-002041
// mit Pfad-Navigation und dem Vergleich eines Verweises mit Text.
const { resolveRecordField, recordRefEquals } = require('./query-record-fields.js');
// 4T-001070 (Epic 3E-000211): Quellen-Ebene (FROM) im eigenen Schwester-Modul.
const { matchesSource } = require('./query-sources.js');
// 4T-002511 (Epic 3E-000402): Rückfall für Aufrufer, die eine Abfrage ohne
// Bindung der Platzhalter auswerten; das Modul lädt den Kern nicht.
const { ohnePlatzhalter } = require('./query-platzhalter.js');

// --- Werte-Ordnung ------------------------------------------------------------

// 4T-001074 (Epic 3E-000211): Rich-Werte ordnen über ihre Text-Form; SORT über
// einen ausgezeichneten Ausdruck sortiert wie über den unmarkierten.
// 4T-002041 (Epic 3E-000258): Ein Datensatz-Verweis ordnet über seine Text-Form,
// die Anzeige-Form des Ziels, sonst die Kennung; SORT nach einem Verweis-Feld
// sortiert also, wie die Spalte zu lesen ist. Die Gleichheit rechnet dagegen
// nicht über diese Form (Festlegung 8 des Epics).
function refText(v) {
  return isRecordRef(v) ? formatValue(v) : v;
}
function orderForm(v) {
  return plainValue(refText(v));
}

// Ordnung zweier Werte: -1/0/1 oder null (nicht vergleichbar). Datum vor Zahl
// prüfen, damit ISO-Strings gegen Datums-Werte chronologisch laufen.
function orderValues(aRaw, bRaw) {
  const a = orderForm(aRaw);
  const b = orderForm(bRaw);
  if (a === null || a === undefined || b === null || b === undefined) return null;
  if (Array.isArray(a) || Array.isArray(b)) return null;
  if (isDate(a) || isDate(b)) {
    const am = coerceDateMs(a);
    const bm = coerceDateMs(b);
    if (am === null || bm === null) return null;
    return am < bm ? -1 : am > bm ? 1 : 0;
  }
  if (isDur(a) || isDur(b)) {
    if (!isDur(a) || !isDur(b)) return null;
    return a.ms < b.ms ? -1 : a.ms > b.ms ? 1 : 0;
  }
  if (typeof a === 'number' || typeof b === 'number') {
    const an = coerceNumber(a);
    const bn = coerceNumber(b);
    if (an === null || bn === null) return null;
    return an < bn ? -1 : an > bn ? 1 : 0;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    // Beide ISO-Daten -> chronologisch (deckt Frontmatter-Datum gegen
    // Frontmatter-Datum ab, ohne dass eine Seite ein Datums-Wert ist).
    const am = parseIsoDateMs(a);
    const bm = parseIsoDateMs(b);
    if (am !== null && bm !== null) return am < bm ? -1 : am > bm ? 1 : 0;
    // Beide Zahl-Strings -> numerisch ('10' liegt ueber '5', nicht davor);
    // Frontmatter-Zahlen kommen aus dem Index als Strings an.
    const an = coerceNumber(a);
    const bn = coerceNumber(b);
    if (an !== null && bn !== null) return an < bn ? -1 : an > bn ? 1 : 0;
    const al = a.toLowerCase();
    const bl = b.toLowerCase();
    return al < bl ? -1 : al > bl ? 1 : 0;
  }
  return null;
}

// --- Feld-Auflösung -------------------------------------------------------------

function lookupProp(propsMap, field) {
  const key = String(field).toLowerCase();
  if (propsMap instanceof Map) return propsMap.get(key);
  if (propsMap && typeof propsMap === 'object') return propsMap[key];
  return undefined;
}

function toLinkValue(l) {
  return { kind: 'link', path: l.path, name: l.name };
}

// 4T-001071 (Epic 3E-000211): Datum aus dem Dateinamen für `file.day`. Erkannt wird
// ausschließlich das ISO-Präfix JJJJ-MM-TT am Namensanfang, nicht ein Datum
// irgendwo im Namen — sonst bekäme eine Notiz «Rückblick auf 2020-01-01» ein
// falsches Datum (Konzept-Entscheid E3). Die Kalender-Gegenprobe fängt Werte
// wie 2026-02-30 ab, die die Zeit-Rechnung sonst still auf den 2. März schöbe.
const DAY_PREFIX_RE = /^(\d{4})-(\d{2})-(\d{2})(?!\d)/;

function dayFromName(name) {
  const m = DAY_PREFIX_RE.exec(String(name || ''));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return { kind: 'date', ms: dt.getTime() };
}

// Löst einen Feld-Pfad gegen den Kontext auf. `file.*` gegen die Datei-Felder,
// alles andere wie bisher als nackter Frontmatter-Name.
//
// 4T-000409 (Epic 3E-000077): Im Block-Scope (ctx.block gesetzt) lösen nackte
// Feldnamen zuerst gegen die Block-Eigenschaften auf und fallen sonst auf die
// Frontmatter-Properties der Träger-Datei zurück (der Block „erbt" seinen
// Datei-Kontext); `updated` steht als Block-Meta-Feld (Datums-Wert) bereit,
// sofern der Block keine eigene Eigenschaft dieses Namens trägt (eigene Daten
// werden nie verdeckt). `file.*` bleibt unverändert die Träger-Datei.
function resolveField(name, ctx) {
  const lower = String(name).toLowerCase();
  // 4T-001070 (Epic 3E-000211): Selbstbezug. `this.X` löst X gegen den Kontext der
  // TRÄGER-Datei auf (ctx.self), nie gegen die Treffer-Zeile — dieselbe Regel in
  // allen drei Scopes, damit derselbe Satz überall dasselbe bedeutet
  // (Konzept-Entscheid E1). Der Selbst-Kontext trägt seinerseits kein `self`,
  // die Rekursion endet also nach einem Schritt; ohne Träger-Kontext ergibt
  // jeder Zugriff `null` wie bei den übrigen Feldern (weiche Fehler, E9).
  // Nacktes `this` ohne Punkt ist bewusst kein Sonderfall und fällt unten auf
  // die Frontmatter-Auflösung, wo es wie jeder unbekannte Name `null` ergibt.
  if (lower.startsWith('this.')) {
    const self = ctx && ctx.self;
    return self ? resolveField(lower.slice(5), self) : null;
  }
  if (lower.startsWith('file.')) {
    const f = ctx && ctx.file;
    if (!f) return null;
    switch (lower.slice(5)) {
      case 'name':
        return typeof f.name === 'string' ? f.name : null;
      case 'folder':
        return typeof f.folder === 'string' ? f.folder : null;
      case 'path':
        return typeof f.path === 'string' ? f.path : null;
      case 'ext':
        return typeof f.ext === 'string' ? f.ext : null;
      case 'size':
        return typeof f.size === 'number' ? f.size : null;
      // 4T-001071 (Epic 3E-000211): Quelle ist der LOGISCHE Name (file.name), damit
      // beide Felder nie auseinanderlaufen.
      case 'day':
        return dayFromName(f.name);
      case 'ctime':
        return typeof f.ctimeMs === 'number' && f.ctimeMs > 0
          ? { kind: 'date', ms: f.ctimeMs }
          : null;
      case 'mtime':
        return typeof f.mtimeMs === 'number' && f.mtimeMs > 0
          ? { kind: 'date', ms: f.mtimeMs }
          : null;
      case 'link':
        // path des Link-Werts ist der absolute Index-Pfad (Klick-/Vergleichs-
        // Schlüssel), name der logische Anzeige-Name.
        return typeof f.absPath === 'string'
          ? { kind: 'link', path: f.absPath, name: f.name }
          : null;
      case 'tags':
        return Array.isArray(f.tags) ? f.tags : [];
      case 'aliases':
        return Array.isArray(f.aliases) ? f.aliases : [];
      case 'inlinks':
        return Array.isArray(f.inlinks) ? f.inlinks.map(toLinkValue) : [];
      case 'outlinks':
        return Array.isArray(f.outlinks) ? f.outlinks.map(toLinkValue) : [];
      default:
        return null;
    }
  }
  // 4T-000502 (Epic 3E-000096): Im Task-Scope (ctx.task gesetzt) loesen die
  // festen Task-Feld-Namen zuerst auf; unbekannte Namen fallen wie im
  // Block-Scope auf die Frontmatter-Properties der Traeger-Datei zurueck.
  const task = ctx && ctx.task;
  if (task) {
    const tv = resolveTaskField(lower, task);
    if (tv !== undefined) return tv;
  }
  const block = ctx && ctx.block;
  if (block) {
    const bv = block.values ? block.values[lower] : undefined;
    if (bv !== undefined) return bv;
    if (lower === 'updated') {
      return typeof block.updatedMs === 'number' ? { kind: 'date', ms: block.updatedMs } : null;
    }
  }
  // 4T-002039 (Epic 3E-000258): Auf der Datensatz-Ebene (ctx.record gesetzt)
  // antwortet der Datensatz allein, ohne Rückfall auf das Frontmatter der
  // Tabellen-Datei; `this.` und `file.` sind oben bereits beantwortet. Den
  // Navigator für Pfade über Verweis-Felder reicht der Erzeuger herein (4T-002041).
  if (ctx && ctx.record) return resolveRecordField(lower, ctx.record, ctx.recordNav);
  const raw = lookupProp(ctx && ctx.props, lower);
  return raw === undefined ? null : raw;
}

// --- Ausdrucks-Auswertung --------------------------------------------------------

// 4T-000502 (Epic 3E-000096): relative Datums-Woerter der date(...)-Literale.
// Kalender-Arithmetik ueber den Date-Konstruktor (lokal, DST-sicher durch
// Tag-Ueberlauf-Normalisierung). Start-Woerter liefern 00:00, End-Woerter
// das Tages-Ende (23:59:59.999), damit `<= date(eow)` den letzten Tag der
// Periode vollstaendig einschliesst. Woche ab Montag (ISO, wie isoWeekOf).
function relativeDateMs(word, nowMs) {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = d.getMonth();
  const day = d.getDate();
  const startOf = (yy, mm, dd) => new Date(yy, mm, dd).getTime();
  const endOf = (yy, mm, dd) => new Date(yy, mm, dd, 23, 59, 59, 999).getTime();
  switch (word) {
    case 'today':
      return startOf(y, m, day);
    case 'now':
      return nowMs;
    case 'tomorrow':
      return startOf(y, m, day + 1);
    case 'yesterday':
      return startOf(y, m, day - 1);
    case 'sow': {
      const mondayOffset = (d.getDay() + 6) % 7; // 0 = Montag
      return startOf(y, m, day - mondayOffset);
    }
    case 'eow': {
      const mondayOffset = (d.getDay() + 6) % 7;
      return endOf(y, m, day - mondayOffset + 6);
    }
    case 'som':
      return startOf(y, m, 1);
    case 'eom':
      return endOf(y, m + 1, 0); // Tag 0 des Folgemonats = Monatsletzter
    case 'soy':
      return startOf(y, 0, 1);
    case 'eoy':
      return endOf(y, 11, 31);
    default:
      return null;
  }
}

// Gleichheit in `=`, `!=`, `IN` und `NOT IN`. 4T-002041 (Epic 3E-000258): Auf
// der Datensatz-Ebene vergleicht ein Verweis mit Text nach Festlegung 8 über
// den Navigator des Erzeugers; sonst gilt equalsValue unverändert.
function equalsIn(a, b, ctx) {
  const hit = ctx && ctx.recordNav ? recordRefEquals(a, b, ctx.recordNav) : undefined;
  return hit === undefined ? equalsValue(a, b) : hit;
}

// Wertet einen Ausdrucks-Knoten zum Wert aus (Werte-Modell oben). Boolesche
// Knoten liefern JS-Booleans; nicht auswertbare Kombinationen null.
function evaluateExpression(node, ctx) {
  if (!node || typeof node !== 'object') return null;
  switch (node.type) {
    case 'str':
      return node.value;
    case 'num':
      return node.value;
    case 'date': {
      const now = ctx && typeof ctx.now === 'number' ? ctx.now : Date.now();
      // 4T-000502 (Epic 3E-000096): relative Woerter (today, now, tomorrow,
      // yesterday, sow/eow/som/eom/soy/eoy) rechnen relativ zu ctx.now.
      const rel = /^[a-z]+$/.test(node.value) ? relativeDateMs(node.value, now) : null;
      if (rel !== null) return { kind: 'date', ms: rel };
      // 4T-002735: dieselbe Erkennung wie für Feld-Werte. Ein Literal mit
      // Zeitzonen-Angabe weist heute schon der Parser ab (DATE_CONTENT_RE in
      // perspective-query.js); die Literale selbst trägt eine andere Anforderung.
      const ms = parseIsoDateMs(node.value);
      return ms === null ? null : { kind: 'date', ms };
    }
    case 'dur':
      return { kind: 'dur', ms: node.ms };
    case 'field':
      return resolveField(node.name, ctx);
    // 4T-002078 (Epic 3E-000259): ein vorab berechneter Wert. Ihn setzt allein
    // die Auswertung über der Gruppe (query-aggregate.js) an die Stelle eines
    // Aggregats oder Gruppen-Ausdrucks; der Parser erzeugt ihn nie.
    case 'const':
      return node.value;
    // 4T-002511 (Epic 3E-000402): der Knoten «erfüllt». Ihn setzt allein die
    // Bindung eines Platzhalters auf «alle» (query-platzhalter.js) an die Stelle
    // der kleinsten Bedingung mit dem Platzhalter; der Parser erzeugt ihn nie.
    case 'always':
      return true;
    // 4T-002449 (Epic 3E-000378): Eine Funktion einer ausgeschalteten Gruppe
    // rechnet nicht (Schutz für jeden Aufrufer, der vorher nicht prüft), und
    // ein Meldungs-Wert unter den Angaben ist das Ergebnis des Aufrufs.
    case 'call': {
      const { def, lage } = lookupFunction(node.name);
      if (!def || lage === 'aus') return null;
      const args = node.args.map((a) => evaluateExpression(a, ctx));
      const meldung = args.find(isMessage);
      return meldung === undefined ? def.fn(args, ctx) : meldung;
    }
    case 'neg': {
      const v = evaluateExpression(node.operand, ctx);
      if (isMessage(v)) return v;
      const n = coerceNumber(v);
      if (n !== null && !isDur(v)) return -n;
      if (isDur(v)) return { kind: 'dur', ms: -v.ms };
      return null;
    }
    case 'arith': {
      const a = evaluateExpression(node.left, ctx);
      const b = evaluateExpression(node.right, ctx);
      if (isMessage(a)) return a;
      if (isMessage(b)) return b;
      return evaluateArith(node.op, a, b);
    }
    // 4T-002451 (Epic 3E-000378): Ein Meldungs-Wert geht auch durch
    // Verknüpfung, Verneinung, Vergleich und IN unverändert durch, damit eine
    // Bedingung über einer Formel mit Bereichs-Meldung nicht still erfüllt ist
    // (`NOT formel(x) = 1`). Wo eine Bedingung gefragt ist, gilt die Meldung als
    // nicht erfüllt (`truthy`): Eine Abfrage-Zeile fällt heraus, eine Regel der
    // Datenbank ist nicht auswertbar (`record-check-eval.js`). Beide Seiten
    // werden gerechnet, damit `wahr OR Meldung` die Meldung nicht verdeckt.
    case 'or':
    case 'and': {
      const a = evaluateExpression(node.left, ctx);
      if (isMessage(a)) return a;
      const b = evaluateExpression(node.right, ctx);
      if (isMessage(b)) return b;
      return node.type === 'or' ? truthy(a) || truthy(b) : truthy(a) && truthy(b);
    }
    case 'not': {
      const v = evaluateExpression(node.operand, ctx);
      return isMessage(v) ? v : !truthy(v);
    }
    case 'cmp': {
      const a = evaluateExpression(node.left, ctx);
      const b = evaluateExpression(node.right, ctx);
      if (isMessage(a)) return a;
      if (isMessage(b)) return b;
      if (node.op === 'eq') return equalsIn(a, b, ctx);
      if (node.op === 'neq') return !equalsIn(a, b, ctx);
      const ord = orderValues(a, b);
      if (ord === null) return false;
      if (node.op === 'lt') return ord < 0;
      if (node.op === 'le') return ord <= 0;
      if (node.op === 'gt') return ord > 0;
      if (node.op === 'ge') return ord >= 0;
      return false;
    }
    case 'inlist': {
      const left = evaluateExpression(node.left, ctx);
      if (isMessage(left)) return left;
      const values = node.values.map((v) => evaluateExpression(v, ctx));
      const meldung = values.find(isMessage);
      if (meldung !== undefined) return meldung;
      const hit = values.some((v) => equalsIn(left, v, ctx));
      return node.op === 'in' ? hit : !hit;
    }
    default:
      return null;
  }
}

// 4T-002669 (Epic 3E-000494): Datum plus Dauer. Ein reines Datum plus ein
// ganzes Vielfaches von 24 Stunden geht den Kalender-Weg und bleibt lokale
// Mitternacht, damit «Start + (Ende − Start) = Ende» über eine Zeitumstellung
// hält (Begründung bei istReinesDatum in query-format.js). Ein Zeitpunkt, eine
// Dauer mit Tagesbruchteil oder ein ungültiges Ergebnis bleiben bei der
// Millisekunden-Rechnung.
function datumPlusDauerMs(datumMs, dauerMs) {
  const tage = dauerMs / (24 * 60 * 60 * 1000);
  if (istReinesDatum(datumMs) && Number.isInteger(tage)) {
    const ziel = kalenderTageAddieren(datumMs, tage);
    if (ziel !== null) return ziel;
  }
  return datumMs + dauerMs;
}

function evaluateArith(op, a, b) {
  if (op === 'add') {
    // 4T-001074 (Epic 3E-000211): Segment-Verkettung, sobald eine Seite ausgezeichnet
    // ist. VOR allen anderen Zweigen, denn ein Rich-Wert ist ein Anzeige-Wert und
    // darf nie in einen numerischen Weg geraten (Werte-Modell in query-format.js).
    if (isRich(a) || isRich(b)) return concatRich(a, b);
    if (isDate(a) && isDur(b)) return { kind: 'date', ms: datumPlusDauerMs(a.ms, b.ms) };
    if (isDur(a) && isDate(b)) return { kind: 'date', ms: datumPlusDauerMs(b.ms, a.ms) };
    if (isDur(a) && isDur(b)) return { kind: 'dur', ms: a.ms + b.ms };
    if (typeof a === 'string' && typeof b === 'string') return a + b;
    const an = coerceNumber(a);
    const bn = coerceNumber(b);
    if (an !== null && bn !== null) return an + bn;
    // 4T-001071 (Epic 3E-000211): Rückfall auf die Anzeige-Form. Greift NUR, wenn
    // der numerische Weg gescheitert ist und mindestens eine Seite eine
    // Zeichenkette ist — die Änderung ist damit strikt additiv: jeder Fall, den
    // sie berührt, ergab bisher null (Konzept-Entscheid E5). Ein fehlender Wert
    // bleibt fehlend, statt eine halbe Zeichenkette zu erzeugen.
    if (typeof a === 'string' || typeof b === 'string') {
      if (a === null || a === undefined || b === null || b === undefined) return null;
      return formatValue(a) + formatValue(b);
    }
    return null;
  }
  if (op === 'sub') {
    if (isDate(a) && isDur(b)) return { kind: 'date', ms: datumPlusDauerMs(a.ms, -b.ms) };
    // 4T-002669 (Epic 3E-000494): Zwei reine Daten ergeben ganze Kalendertage
    // ohne Stunden-Rest; sonst die echte Spanne in Millisekunden.
    if (isDate(a) && isDate(b)) {
      if (istReinesDatum(a.ms) && istReinesDatum(b.ms)) {
        return { kind: 'dur', ms: kalenderTageDifferenzMs(a.ms, b.ms) };
      }
      return { kind: 'dur', ms: a.ms - b.ms };
    }
    if (isDur(a) && isDur(b)) return { kind: 'dur', ms: a.ms - b.ms };
    const an = coerceNumber(a);
    const bn = coerceNumber(b);
    return an !== null && bn !== null ? an - bn : null;
  }
  const an = coerceNumber(a);
  const bn = coerceNumber(b);
  if (an === null || bn === null) return null;
  if (op === 'mul') return an * bn;
  if (op === 'div') return bn === 0 ? null : an / bn;
  return null;
}

// --- Abfrage-Auswertung ------------------------------------------------------------

// Prüft eine Datei (über ihren Kontext) gegen den Abfrage-AST: FROM-Quelle und
// WHERE-Bedingung müssen beide zutreffen. Sortierung, Limit und Spalten-
// Auswertung sind Sache der Ergebnis-Pipeline (4T-000403/4T-000404).
// 4T-002511: Ein Platzhalter, den kein Aufrufer gebunden hat, gilt als «alle».
function matchesQuery(abfrage, ctx) {
  if (!abfrage) return false;
  const queryAst = ohnePlatzhalter(abfrage);
  if (queryAst.type !== 'list' && queryAst.type !== 'table') {
    return truthy(evaluateExpression(queryAst, ctx));
  }
  if (queryAst.source && !matchesSource(queryAst.source, ctx)) return false;
  if (queryAst.where && !truthy(evaluateExpression(queryAst.where, ctx))) return false;
  return true;
}

// --- Ergebnis-Pipeline (4T-000403): Sortierung und Limit -------------------------

// Sortier-Ordnung zweier Werte. Wie orderValues, aber Strings locale-bewusst
// über localeCompare (case-insensitiv via Lowercase), damit Umlaute und
// Akzente natürlich einsortieren; nicht Vergleichbares meldet null und lässt
// die Ausgangs-Reihenfolge (stabile Sortierung) bestehen.
// 4T-002041: Ein Datensatz-Verweis sortiert als Text; ein Rich-Wert bleibt, wie
// er ist, und geht wie bisher über orderValues.
function orderForSort(aRaw, bRaw) {
  const a = refText(aRaw);
  const b = refText(bRaw);
  if (typeof a === 'string' && typeof b === 'string') {
    const am = parseIsoDateMs(a);
    const bm = parseIsoDateMs(b);
    if (am !== null && bm !== null) return am < bm ? -1 : am > bm ? 1 : 0;
    // Zahl-Strings numerisch, wie orderValues (konsistente Ordnung in
    // WHERE-Vergleich und SORT).
    const an = coerceNumber(a);
    const bn = coerceNumber(b);
    if (an !== null && bn !== null) return an < bn ? -1 : an > bn ? 1 : 0;
    return a.toLowerCase().localeCompare(b.toLowerCase());
  }
  return orderValues(a, b);
}

// Wendet SORT und LIMIT des Abfrage-ASTs auf die gefilterten Kontexte an.
// rows ist die Treffer-Liste in Basis-Ordnung (alphabetisch, vom Aufrufer);
// ohne SORT bleibt sie unverändert (Alt-Verhalten). Mehrfach-Schlüssel werden
// pro Zeile einmal ausgewertet (Schwartzian-Muster, keine Mehrfach-Auswertung
// im Komparator); fehlende Werte (null) sortieren unabhängig von der Richtung
// ans Ende; letzter Tiebreaker ist der Datei-Pfad (Determinismus, kein
// Flackern bei Live-Updates). LIMIT schneidet nach der Sortierung.
function applyResultPipeline(rows, queryAst) {
  let out = rows;
  const sortSpec = (queryAst && queryAst.sort) || [];
  if (sortSpec.length > 0) {
    const decorated = rows.map((ctx, idx) => ({
      ctx,
      idx,
      keys: sortSpec.map((s) => evaluateExpression(s.key, ctx)),
    }));
    decorated.sort((a, b) => {
      for (let i = 0; i < sortSpec.length; i++) {
        const av = a.keys[i];
        const bv = b.keys[i];
        // 4T-002456 (Zweitblick-Befund 1): Ein Meldungs-Wert gilt beim Sortieren
        // wie ein fehlender Wert und steht am Ende. Sonst ginge er in den
        // Wert-Vergleich, wäre dort «gleich» jeder Zahl, und der Vergleich verlöre
        // seine Transitivität; die Reihenfolge der übrigen Zeilen wäre dann nicht
        // festgelegt.
        const aNull = av === null || av === undefined || isMessage(av);
        const bNull = bv === null || bv === undefined || isMessage(bv);
        if (aNull && bNull) continue;
        if (aNull) return 1; // fehlende Werte immer ans Ende
        if (bNull) return -1;
        const ord = orderForSort(av, bv);
        if (ord === null || ord === 0) continue;
        return sortSpec[i].dir === 'desc' ? -ord : ord;
      }
      const ap = (a.ctx.file && a.ctx.file.path) || '';
      const bp = (b.ctx.file && b.ctx.file.path) || '';
      const tie = ap.localeCompare(bp);
      // Bei identischem Pfad (theoretisch) die Eingangs-Ordnung halten.
      return tie !== 0 ? tie : a.idx - b.idx;
    });
    out = decorated.map((d) => d.ctx);
  }
  if (queryAst && typeof queryAst.limit === 'number') {
    out = out.slice(0, queryAst.limit);
  }
  return out;
}

// Rückwärts-kompatible Kurzform (Alt-API aus frontmatter-query.js, von den
// Bestands-Tests und einfachen Aufrufern genutzt): wertet nur die WHERE-
// Bedingung gegen eine reine Properties-Map aus; file.*-Felder sind ohne
// Datei-Kontext null, eine FROM-Quelle wird hier bewusst ignoriert.
function evaluateQuery(abfrage, propsMap) {
  if (!abfrage) return false;
  const ast = ohnePlatzhalter(abfrage);
  const ctx = { props: propsMap || {}, file: null, now: Date.now() };
  if (ast.type === 'list' || ast.type === 'table') {
    return ast.where ? truthy(evaluateExpression(ast.where, ctx)) : true;
  }
  return truthy(evaluateExpression(ast, ctx));
}

module.exports = {
  evaluateQuery,
  matchesQuery,
  evaluateExpression,
  applyResultPipeline,
  // 4T-000503 (Epic 3E-000096): Werte-Ordnung fuer die Gruppen-Reihenfolge
  // der Task-Gruppierung (dieselbe Ordnung wie SORT).
  orderForSort,
};
