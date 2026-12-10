// 4T-003047 (Epic 3E-000463): die Grenze eines YAML-Frontmatter-Blocks als
// reine Struktur-Erkennung, ohne YAML-Bibliothek. extractFrontmatter in
// frontmatter.js stützt sich darauf; die Erkennung der Portabel-Kennzeichnung
// (portabel-vermerk.js) nutzt dieselbe Grenze, damit «hinter dem Frontmatter»
// an jeder Stelle dasselbe heißt und die Kommentar-Erkennung keine
// YAML-Bibliothek nachladen muss. Electron-frei.
'use strict';

// Ein Block öffnet mit '---' als ganzer erster Zeile und schließt mit '---'
// oder '...' an einem späteren Zeilenanfang. Ein einzelnes '---' am
// Datei-Anfang ohne Schluss ist eine Trennlinie und kein Frontmatter.
//
// Rückgabe: null ohne Frontmatter, sonst
//   { inhaltVon, inhaltBis, ende }
//   inhaltVon/inhaltBis - Grenzen des YAML-Inhalts ohne die Marker-Zeilen
//   ende                - Position direkt hinter der Schluss-Zeile samt
//                         Zeilenende, also der Beginn des Dokument-Rumpfs
function frontmatterGrenze(text) {
  const source = String(text || '');
  if (!source.startsWith('---')) return null;
  // Erste Zeile muss genau '---' (gefolgt von \n oder \r\n) sein.
  const firstLineEnd = source.indexOf('\n');
  if (firstLineEnd < 0) return null;
  if (source.slice(0, firstLineEnd).trimEnd() !== '---') return null;
  // Nächste Schluss-Zeile ('---' oder '...') exakt an Zeilenanfang.
  const closeRegex = /\r?\n(---|\.\.\.)[ \t]*(\r?\n|$)/;
  const match = source.slice(firstLineEnd).match(closeRegex);
  if (!match) return null;
  return {
    inhaltVon: firstLineEnd + 1,
    inhaltBis: firstLineEnd + match.index,
    ende: firstLineEnd + match.index + match[0].length,
  };
}

module.exports = { frontmatterGrenze };
