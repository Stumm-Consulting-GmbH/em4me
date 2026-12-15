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

const { normalizeNameKey } = require('./markdown/link-scan.js');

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
function neuerNameMitEndung(kern, ctx) {
  if (!/\.[^.]+$/.test(posixBasename(kern))) return null;
  const posix = toPosix(kern);
  const grenze = grenzeVon(ctx);
  const ort = posix.startsWith('/') ? null : loeseRelativ(ctx.contextDir, posix);
  if (ort === null || !innerhalb(grenze, ort)) return null;
  const ersatz = (r) => kern.slice(0, dateinamenStart(kern)) + posixBasename(r.newAbs);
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

module.exports = {
  toPosix,
  posixBasename,
  posixDirname,
  loeseRelativ,
  innerhalb,
  dateinamenStart,
  neuerNameMitEndung,
};
