// 4T-003047 (Epic 3E-000463): die Erkennung der Portabel-Kennzeichnung an
// einer Stelle. Ein portabler Export trägt in seiner ersten Zeile oder direkt
// hinter dem Frontmatter einen HTML-Kommentar als Kennzeichnung. Erkannt
// werden beide Schreibweisen, die bisherige `<!-- perspective-portable -->`
// und die zum Programm-Namen passende `<!-- em4me-portable -->`; geschrieben
// wird beim Export weiter die bisherige (PERSPECTIVE_PORTABLE_MARKER in
// markdown.js), damit ältere Fassungen des Programms die Datei weiter
// erkennen. Jede auswertende Stelle (Anzeige in markdown.js, Kommentar-
// Erkennung in plugins/comments.js) fragt hier, damit beide Stellen dieselben
// Dateien als portabel erkennen. Electron-frei, ohne YAML-Bibliothek.
'use strict';

const { frontmatterGrenze } = require('./frontmatter-grenze.js');

const PORTABEL_VERMERK_RE = /^\s*<!--\s*(?:perspective|em4me)-portable\s*-->/;

// true, wenn der Text in der ersten Zeile oder direkt hinter einem
// Frontmatter-Block eine der beiden Kennzeichnungen trägt.
function istPortablerExport(text) {
  const source = String(text || '');
  if (PORTABEL_VERMERK_RE.test(source)) return true;
  const grenze = frontmatterGrenze(source);
  return grenze != null && PORTABEL_VERMERK_RE.test(source.slice(grenze.ende));
}

module.exports = { PORTABEL_VERMERK_RE, istPortablerExport };
