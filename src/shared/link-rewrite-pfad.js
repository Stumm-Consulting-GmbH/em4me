// 4T-003143 (Epic 3E-000488): Pfad-Anteil des Rewrite-Kerns für Umbenennungen
// (src/shared/link-rewrite.js), aus Budget-Gründen nach Fachlichkeit in ein
// eigenes Modul geschnitten, wie zuvor der Kopf-Block-Anteil
// (link-rewrite-kopf.js).
//
// Hier steht, **wie ein geschriebenes Ziel zu einem Ort wird** und wo in ihm der
// Dateiname beginnt. Zwei Regeln tragen das Modul:
//
// 1. **Ein Rückstrich trennt Ordner wie ein Schrägstrich.** Die Anzeige löst
//    `bilder\bild.png` unter Windows als Pfad auf; der Nachzug erkannte den
//    Treffer, suchte den Dateinamen aber nur hinter dem letzten `/` und ersetzte
//    deshalb das ganze Ziel, der Ordner ging verloren. `dateinamenStart` ist
//    seither die eine Stelle für alle drei Schreibweisen (Wiki-Ziel,
//    Markdown-Ziel, Angabe einer Canvas-Karte) und kennt `/`, `\` und den
//    kodierten Rückstrich `%5C`.
// 2. **Ein Ziel mit Bild-Endung zieht nur nach, wenn die Anzeige es auf das
//    umbenannte Bild auflöst.** Maßstab ist die dreistufige Auflösung in
//    src/main/index/ziel-aufloesung.js: zuerst der Ort neben dem Dokument,
//    innerhalb der Grenze (Bereichs-Wurzel, wenn sie den Ordner des Dokuments
//    enthält, sonst dieser Ordner; `containmentWurzel` in
//    src/main/documents/embed-path.js), danach die Namens-Suche über die
//    Pfad-Endung, bei der mehrere Treffer kein Bild ergeben.
//
// Rein string-basiert und Electron-frei wie der Kern selbst (kein node:path),
// damit das Modul in Haupt- und Anzeige-Prozess läuft.
'use strict';

const { normalizeNameKey, MD_EXT_RE } = require('./markdown/link-scan.js');
const { pathCompareKey } = require('./platform.js');

// Separator auf '/' vereinheitlichen. Die absoluten Pfade kommen vom Aufrufer
// bereits absolut; hier wird nur der Rückstrich übersetzt.
function toPosix(p) {
  return String(p || '').replace(/\\/g, '/');
}

// Letztes Pfad-Segment (Dateiname samt Endung).
function posixBasename(p) {
  const s = toPosix(p);
  const idx = s.lastIndexOf('/');
  return idx < 0 ? s : s.slice(idx + 1);
}

// Verzeichnis-Teil (alles vor dem letzten '/').
function posixDirname(p) {
  const s = toPosix(p);
  const idx = s.lastIndexOf('/');
  return idx < 0 ? '' : s.slice(0, idx);
}

// Löst ein relatives Ziel gegen einen Ordner auf und liefert einen
// normalisierten absoluten '/'-Pfad mit aufgelösten '.'- und '..'-Segmenten. Ein
// führendes '/' (POSIX-Wurzel) bleibt erhalten; Windows-Pfade (C:/...) tragen
// keines. Beide Seiten des späteren Vergleichs laufen durch dieselbe
// Normalisierung, sodass das absolute Format egal ist, solange es einheitlich
// ist.
//
// **Steigt das Ziel über die Wurzel, gibt es keinen Ort** und die Funktion
// liefert null. Bis 4T-003143 fiel das überzählige '..' still weg, und ein
// Verweis, der nirgends hinzeigt, traf eine Datei an der Wurzel.
function loeseRelativ(ordner, ziel) {
  const rel = toPosix(ziel);
  const quelle = rel.startsWith('/') ? rel : toPosix(ordner) + '/' + rel;
  const segs = [];
  for (const teil of quelle.split('/')) {
    if (teil === '' || teil === '.') continue;
    if (teil === '..') {
      if (segs.length === 0) return null;
      segs.pop();
      continue;
    }
    segs.push(teil);
  }
  return (quelle.startsWith('/') ? '/' : '') + segs.join('/');
}

// Liegt `pfad` in `wurzel` oder ist er sie selbst? Verglichen wird wie überall
// im Kern ohne Groß- und Kleinschreibung und NFC-normalisiert; ein Nachbar mit
// gleichem Namens-Anfang (`/bereich2` neben `/bereich`) zählt nicht.
function innerhalb(wurzel, pfad) {
  const w = normalizeNameKey(toPosix(wurzel)).replace(/\/+$/, '');
  const p = normalizeNameKey(toPosix(pfad));
  return p === w || p.startsWith(w + '/');
}

// Grenze, innerhalb derer die Anzeige ein Ziel des Dokuments sucht.
function grenzeVon(ctx) {
  const wurzel = ctx.bereichsWurzel;
  return wurzel && innerhalb(wurzel, ctx.contextDir) ? wurzel : ctx.contextDir;
}

// 4T-000847 (Epic 3E-000147): Relativer '/'-Pfad von einem Verzeichnis zu einer
// Datei; beide Eingaben sind absolute Pfade in beliebiger Trenner-Schreibweise.
// Die gemeinsame Wurzel wird ohne Groß- und Kleinschreibung und NFC-normalisiert
// bestimmt, weil das Dateisystem der App ebenso vergleicht. Ohne gemeinsame
// Wurzel (etwa ein anderes Laufwerk) gibt es keinen relativen Pfad; dann liefert
// die Funktion null und der Aufrufer bleibt beim bisherigen Weg.
//
// 4T-003208 (Epic 3E-000494): aus link-rewrite.js herübergezogen, weil seither
// auch der Weg der Bild-Angaben einen verschobenen Ort neu schreibt.
function posixRelative(fromDir, toPath) {
  const from = toPosix(fromDir)
    .split('/')
    .filter((seg) => seg !== '' && seg !== '.');
  const to = toPosix(toPath)
    .split('/')
    .filter((seg) => seg !== '' && seg !== '.');
  if (to.length === 0) return null;
  const name = to[to.length - 1];
  const toDir = to.slice(0, -1);
  let shared = 0;
  while (
    shared < from.length &&
    shared < toDir.length &&
    normalizeNameKey(from[shared]) === normalizeNameKey(toDir[shared])
  ) {
    shared++;
  }
  if (shared === 0) return null;
  const up = new Array(from.length - shared).fill('..');
  return [...up, ...toDir.slice(shared), name].join('/');
}

// 4T-000847: Hat die Operation die Datei in ein anderes Verzeichnis bewegt? Nur
// dann greift die Pfad-Nachführung; beim reinen Umbenennen bleibt das
// Verzeichnis gleich und der Bestands-Weg (Basename ersetzen) entscheidet
// unverändert. 4T-003208: mit posixRelative herübergezogen.
function movedToOtherDir(r) {
  return normalizeNameKey(posixDirname(r.oldAbs)) !== normalizeNameKey(posixDirname(r.newAbs));
}

// Stelle im geschriebenen Ziel, an der der Dateiname beginnt: hinter dem
// letzten `/`, `\` oder kodierten Rückstrich `%5C`. Was davor steht, bleibt beim
// Umschreiben Zeichen für Zeichen stehen.
function dateinamenStart(ziel) {
  const m = /^[\s\S]*(?:[\\/]|%5c)/i.exec(String(ziel));
  return m ? m[0].length : 0;
}

// Neuer Wert eines Ziels, das über den vollen Dateinamen samt Endung gesucht
// wird (Bild-Angaben), oder null. Die Reihenfolge ist die der Anzeige:
//
// 1. Der Ort neben dem Dokument. Gibt es ihn nicht (Sprung über die Wurzel),
//    liegt er außerhalb der Grenze oder beginnt das Ziel mit `/` (das ist die
//    Unterseiten-Form, kein Pfad), zeigt die Anzeige kein Bild, und der Verweis
//    bleibt stehen.
// 2. Liegt dort das umbenannte Bild, zieht der Verweis nach.
// 3. Liegt dort eine andere Datei gleichen Namens, meint der Verweis sie und
//    bleibt stehen.
// 4. Sonst die Namens-Suche: Der alte Pfad muss innerhalb der Grenze liegen und
//    auf das Ziel enden (führende `./` und `../` zählen nicht). Trägt eine
//    weitere Datei innerhalb der Grenze dieselbe Endung, ist der Verweis
//    mehrdeutig, die Anzeige zeigt kein Bild, und er bleibt stehen.
//
// `ctx.gleichnamige` sind die Schlüssel der Dateien, die außer den umbenannten
// den alten Dateinamen tragen (Auskunft des Hauptprozesses); ohne Auskunft ist
// die Menge leer und die Grenze der Ordner des Dokuments.
//
// 4T-003208 (Epic 3E-000494): Wie der neue Wert aussieht, sagt `neuesZiel`.
// Ergibt er das geschriebene Ziel selbst (Verweis nur mit Dateinamen auf ein
// verschobenes Bild), ist nichts umzuschreiben, und der Verweis zählt auch in
// der Auskunft nicht als Treffer.
function neuerNameMitEndung(kern, ctx) {
  if (!/\.[^.]+$/.test(posixBasename(kern))) return null;
  const posix = toPosix(kern);
  const grenze = grenzeVon(ctx);
  const ort = posix.startsWith('/') ? null : loeseRelativ(ctx.contextDir, posix);
  if (ort === null || !innerhalb(grenze, ort)) return null;
  const ersatz = (r) => {
    const neu = neuesZiel(kern, r, ctx, grenze);
    return neu === kern ? null : neu;
  };
  const direkt = ctx.renameByOldAbs.get(normalizeNameKey(ort));
  if (direkt) return ersatz(direkt);
  if (ctx.gleichnamige.has(normalizeNameKey(ort))) return null;
  const endstueck = '/' + normalizeNameKey(posix.replace(/^(?:\.{1,2}\/)+/, ''));
  const passt = (pfad) =>
    innerhalb(grenze, pfad) && normalizeNameKey(toPosix(pfad)).endsWith(endstueck);
  const r = ctx.renamesAlle.find((u) => passt(u.oldAbs));
  if (!r) return null;
  for (const anderer of ctx.gleichnamige) {
    if (passt(anderer)) return null;
  }
  return ersatz(r);
}

// 4T-003231: Ein Name ohne Endung wie `[[Plan]]` meint beim Öffnen zuerst ein
// Dokument; eine andere Datei gleichen Namens, etwa `plan.png`, öffnet er nur,
// wenn kein Dokument und kein Zweitname vorgeht. Der Nachzug baut diese
// Rangfolge nicht nach: Der Hauptprozess fragt vor der Bewegung die Ziel-Suche
// des Öffnens (`sucheVerweisZiel` in src/main/index/ziel-aufloesung.js) und
// reicht das Ergebnis als Liste `oeffnet` herein, je Eintrag
// `[Dokument, geschriebener Name, geöffnete Datei]`. Hier wird daraus die
// Abbildung für ein Dokument: geschriebener Name auf Schlüssel der Datei.
function oeffnetFuer(liste, kontext) {
  const schluessel = dateiSchluessel(kontext);
  const karte = new Map();
  for (const eintrag of Array.isArray(liste) ? liste : []) {
    if (!Array.isArray(eintrag) || dateiSchluessel(eintrag[0]) !== schluessel) continue;
    karte.set(String(eintrag[1]), dateiSchluessel(eintrag[2]));
  }
  return karte;
}

// Schlüssel einer Datei für den Vergleich «ist es dieselbe Datei». Anders als
// ein Name im Verweis unterscheidet ein Pfad unter Linux Groß- und
// Kleinschreibung: `P/plan.png` und `P/Plan.png` sind dort zwei Dateien.
function dateiSchluessel(p) {
  return pathCompareKey(toPosix(p).normalize('NFC'));
}

// 4T-003568: Von den Funden des Suchraums, die einen bewegten Namen tragen,
// bleiben die anderen Dateien übrig. Eine bewegte Datei selbst zählt nicht: In
// der Vorschau liegt sie noch am alten Pfad, nach der Bewegung am neuen (ein
// Dokument unter seinem neuen Pfad ist kein gleichnamiges anderes, etwa beim
// Wechsel allein der Groß- und Kleinschreibung). Verglichen wird als Datei und
// nicht als Name: Unter Linux sind `A/protokoll.md` und `A/Protokoll.md`
// zwei Dokumente, und das zweite ist ein gleichnamiges anderes. Dieser Filter
// hält die beiden auseinander; für einen Verweis über den Namen fragt der Kern
// danach das Öffnen.
//
// Eine Datei ohne Markdown-Endung zählt an ihrem neuen Pfad nur dann nicht,
// wenn die Bewegung allein die Schreibung des Pfads ändert (`P/bild.png` zu
// `P/Bild.png`); sonst wäre sie unter Linux ihr eigenes gleichnamiges
// Gegenstück, und Verweise auf sie blieben stehen. Nach jeder anderen Bewegung
// zählt sie am neuen Pfad wie bisher mit (Weg der Bild-Angaben, unverändert).
function ohneBewegte(funde, pairs, istMarkdown) {
  const schluessel = (liste, seite) => new Set(liste.map((p) => dateiSchluessel(p[seite])));
  const alte = schluessel(pairs, 'from');
  const neue = schluessel(pairs, 'to');
  const nurSchreibung = schluessel(
    pairs.filter((p) => normalizeNameKey(toPosix(p.from)) === normalizeNameKey(toPosix(p.to))),
    'to',
  );
  return funde.filter((f) => {
    const s = dateiSchluessel(f);
    return !alte.has(s) && !(istMarkdown(f) ? neue : nurSchreibung).has(s);
  });
}

// Eine Umbenennung ohne alten Pfad gilt als Dokument, wie bisher.
function istDokument(r) {
  return !r.oldAbs || MD_EXT_RE.test(toPosix(r.oldAbs));
}

// 4T-003231: Das Tor des Namens-Wegs. Liefert die Umbenennung `r`, wenn der
// geschriebene Name `frage` sie meint, sonst null. Ein Dokument meint der
// Name wie bisher. Eine andere Datei meint er nur, wenn das Öffnen laut
// Auskunft genau sie wählt; ohne Auskunft bleibt der Verweis stehen, denn ein
// stehen gebliebener Verweis ist sichtbar, ein falsch umgeschriebener nicht.
// `nurDokument` heißt: Die Stelle nimmt über den Namen nur Dokumente
// (Angaben `doc=`, `table:`, `abfrage=`). Bleibt der Name der Datei gleich
// (reines Verschieben), gilt der Verweis über den Namen weiter und bleibt
// samt seiner Schreibweise stehen. In `ctx.fragen` sammelt der Hauptprozess
// die Namen, nach denen er das Öffnen fragen muss.
//
// 4T-003568: Tragen mehrere Dokumente des Suchraums den alten Namen
// (`ctx.mehrfach`), entscheidet auch bei einem Dokument dieselbe Auskunft. Bis
// dahin galt jeder Verweis über den Namen als gemeint, und das Umbenennen von
// `A/Protokoll` schrieb auch den Verweis um, der `B/Protokoll` öffnete. Bei
// einem Namen, den es nur einmal gibt, bleibt der bisherige Weg ohne Frage.
// `nurDokument` steht seither für die Stellen, die über den Namen nur
// Dokumente nehmen; `frage` ist dort der geschriebene Wert, damit auch sie bei
// einem mehrfachen Namen fragen können.
function nachNamenGemeint(r, frage, ctx, nurDokument = false) {
  if (!r) return null;
  if (istDokument(r)) {
    const mehrfach = ctx.mehrfach && ctx.mehrfach.has(normalizeNameKey(r.oldBase));
    if (!mehrfach || r.oldBase === r.newBase) return r;
  } else if (nurDokument || r.oldBase === r.newBase) {
    return null;
  }
  if (ctx.fragen) ctx.fragen.push(frage);
  return ctx.oeffnet.get(frage) === dateiSchluessel(r.oldAbs) ? r : null;
}

// 4T-003568: Die Namen der Dokumente aus der Auskunft `gleichnamige`, also die
// alten Namen, die außer dem umbenannten Dokument noch ein anderes trägt. Der
// Name ist der Dateiname ohne Markdown-Endung in der Schreibweise des Index
// (`nameKeyForFile` in src/main/index/build.js).
function mehrfachAus(gleichnamige) {
  const namen = new Set();
  for (const pfad of Array.isArray(gleichnamige) ? gleichnamige : []) {
    const datei = posixBasename(pfad);
    if (MD_EXT_RE.test(datei)) namen.add(normalizeNameKey(datei.replace(MD_EXT_RE, '')));
  }
  return namen;
}

// 4T-003208 (Epic 3E-000494): Neuer Wert eines Bild-Ziels, das auf die
// Umbenennung `r` zeigt. Bleibt der Ordner gleich oder trägt das Ziel keinen
// Ordner-Anteil, ändert sich allein der Dateiname; der Ordner-Anteil bleibt
// Zeichen für Zeichen stehen (4T-003143). Wechselt das Bild den Ordner, schreibt
// ein Ziel mit Ordner-Anteil den neuen Ort relativ zum Ordner des Dokuments, wie
// ein Markdown-Verweis (Festlegung der Steuerung vom 2026-12-16, Weg A). Bis
// dahin bekam es nur den neuen Dateinamen hinter dem alten Ordner und zeigte
// ins Leere. Die Anzeige löst den neuen Wert in ihrer ersten Stufe gegen den
// Ordner des Dokuments auf, eindeutig auch bei einem gleichnamigen Ordner an
// anderer Stelle im Bereich.
//
// Die Schreibweise folgt dem bisherigen Ordner-Anteil: Trug er nur Rückstriche,
// trennt der neue Wert mit Rückstrich, sonst mit Schrägstrich. Ein führendes
// `./` bleibt, außer der neue Weg steigt mit `../` nach oben. Liegt der neue
// Ort außerhalb der Grenze oder fehlt eine gemeinsame Wurzel mit dem Dokument,
// bleibt das Ziel stehen; ein Verweis nur mit Dateinamen sucht über den Namen
// und bekommt allein den neuen Namen.
function neuesZiel(kern, r, ctx, grenze) {
  const ordnerAnteil = kern.slice(0, dateinamenStart(kern));
  if (!ordnerAnteil || !movedToOtherDir(r)) return ordnerAnteil + posixBasename(r.newAbs);
  if (!innerhalb(grenze, r.newAbs)) return kern;
  const relativ = posixRelative(ctx.contextDir, r.newAbs);
  if (relativ === null) return kern;
  const mitPunkt = /^\.[\\/]/.test(kern) && !relativ.startsWith('../') ? './' + relativ : relativ;
  const nurRueckstrich = ordnerAnteil.includes('\\') && !ordnerAnteil.includes('/');
  return nurRueckstrich ? mitPunkt.replace(/\//g, '\\') : mitPunkt;
}

module.exports = {
  oeffnetFuer,
  dateiSchluessel,
  ohneBewegte,
  istDokument,
  nachNamenGemeint,
  mehrfachAus,
  toPosix,
  posixBasename,
  posixDirname,
  loeseRelativ,
  innerhalb,
  posixRelative,
  movedToOtherDir,
  dateinamenStart,
  neuerNameMitEndung,
};
