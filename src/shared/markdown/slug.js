// 4T-000179 (Epic 3E-000039): aus src/main/preload.js extrahiert.
// Electron-freie Basis-Helfer der Markdown-Pipeline (CommonJS, Vorbild
// src/shared/callouts.js). Single Source fuer Escaping und Heading-Slugs.
'use strict';

// 4T-000023: HTML-Escape fuer den highlight-Fallback. Bewusst eigene Funktion
// statt md.utils.escapeHtml, damit sie auch innerhalb des Konstruktor-
// Callbacks verfuegbar ist (md existiert dann noch nicht).
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 4T-000014: Heading-IDs (GitHub-kompatibler Slug) auf <h1>..<h6> setzen.
// Wird vom Outline-Panel als Sprungziel im Render-Pane verwendet und
// repariert nebenbei seit-Release-0.1 latent kaputte [Text](#slug)-Anker.
// Slug-Funktion folgt der GitHub-Konvention: lowercased, Whitespace zu '-',
// alles ausser [\p{L}\p{N}\-_] entfernt. Diakritika werden via NFKD-Normalize
// und Stripping der Combining-Marks entfernt, damit "Lösungsansatz" zu
// 'losungsansatz' wird (passend zu GitHubs Slug-Erwartung).
function githubLikeSlug(text) {
  const normalized = String(text || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}\-_]/gu, '');
  return normalized || 'section';
}

// 4T-003267: Die eine Quelle der Reihenfolge, in der ein Überschriften-Anker
// gesucht wird: erst wörtlich mit Groß- und Kleinschreibung (eine eigene Kennung
// `{#MeinId}` steht so im Dokument), dann die Slug-Form, sonst nichts. Prüfung,
// Wiki-Verweis und Klick fragen hier, damit ein Verweis nie gilt, ohne zu springen.
function ankerKandidaten(roh) {
  const text = typeof roh === 'string' ? roh : '';
  if (!text) return [];
  const slug = githubLikeSlug(text);
  return slug === text ? [text] : [text, slug];
}

module.exports = { escapeHtml, githubLikeSlug, ankerKandidaten };
