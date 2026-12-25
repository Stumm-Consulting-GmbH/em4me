// 4T-002217 (Epic 3E-000355): Zeigt eine Fundstelle der Lese-Ansicht — der
// eine Weg, auf dem jede Suche in einer gerenderten Ansicht ihren aktuellen
// Treffer in die Mitte holt: Dokument-Suche in «Gerendert» (setCurrentMatch in
// search.js) und, über rolleZurFundstelleInDerLeseAnsicht in search-jump.js,
// Bereichs- und Handbuch-Suche.
//
// Warum eigenes Modul: search.js kann aus search-jump.js nicht importieren,
// ohne einen Import-Zyklus über Ordner-Grenzen zu schließen (search-jump.js
// importiert manual.js; am 2026-10-17 mit lint-ordner-importe.js geprüft:
// Befund). Dieses Modul importiert nichts und steht deshalb beiden offen.
'use strict';

// Öffnet jeden eingeklappten Kasten, in dem die Fundstelle liegt, und rollt
// sie danach in die Mitte ihres Rollen-Containers.
//
// Warum das Öffnen: Ein klappbarer Hinweis-Kasten (`> [!note]- Titel`) wird
// als `details` ohne `open` gerendert (callouts.js). Sein Inhalt hat kein
// Layout, und `scrollIntoView` wirkt auf ein Element ohne Layout nicht. Der
// Zähler zählte den Treffer mit, die Ansicht blieb stehen, der Treffer blieb
// unsichtbar — gemessen am 2026-10-17 in «Gerendert», vorwärts und rückwärts.
// Geöffnet wird jeder Vorfahre, weil Kästen ineinander liegen können; vor dem
// Rollen, weil erst das Öffnen die Höhe schafft, nach der sich die Mitte
// rechnet. Der Kasten bleibt danach offen wie ein von Hand aufgeklappter
// (Vorlage P1 im Epic, Entscheidung des Product Owners vom 2026-10-17).
export function zeigeFundstelleInDerLeseAnsicht(ziel) {
  if (!ziel || typeof ziel.scrollIntoView !== 'function') return;
  for (let el = ziel.parentElement; el; el = el.parentElement) {
    if (el.tagName === 'DETAILS' && !el.open) el.open = true;
  }
  ziel.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' });
}

// --- 4T-003193: Die Fundstelle als Maß der Raum-Suche ---------------------------
//
// Ein Treffer der Trefferliste ist eine STELLE im Quelltext (Gruppe, Zeile,
// Spalte, Länge), keine laufende Nummer. Die Nummer gilt nur, solange zwei
// Mengen dieselben Fundstellen in derselben Reihenfolge zählen, und genau das
// tun sie an zwei Stellen nicht: Ein neues Suchergebnis zählt anders als das
// alte, und die Lese-Ansicht zeigt weniger als der Quelltext (Verweis-Ziele,
// Bildpfade, ausgeblendeter Dateikopf) oder dasselbe in anderer Reihenfolge
// (Fußnoten). Dieses Modul beantwortet beide Fragen an einer Stelle: wo eine
// Fundstelle in einer anderen Trefferliste steht und welche Marke der
// Lese-Ansicht zu ihr gehört.

/**
 * Die Stelle eines Treffers, oder null, wenn er keine trägt.
 *
 * @returns {{ gruppe: string, zeile: number, spalte: number, ende: number } | null}
 */
export function stelleVon(treffer) {
  const sprung = treffer && treffer.sprung;
  if (!sprung || !Number.isInteger(sprung.zeile) || !Number.isInteger(sprung.spalte)) return null;
  const laenge = Math.max(1, (treffer.bis || 0) - (treffer.von || 0));
  return {
    gruppe: treffer.gruppe,
    zeile: sprung.zeile,
    spalte: sprung.spalte,
    ende: sprung.spalte + laenge,
  };
}

// Dieselbe Fundstelle ist auch die, die sich mit ihr überdeckt: Ein neuer
// Begriff («probe» nach «Suchprobe») trifft dieselbe Stelle an anderer Spalte.
function ueberdeckt(a, b) {
  return a.gruppe === b.gruppe && a.zeile === b.zeile && a.spalte < b.ende && b.spalte < a.ende;
}

/**
 * Index der Fundstelle in einer Trefferliste: die mit demselben Beginn, sonst
 * die erste, die sich mit ihr überdeckt; -1, wenn die Liste sie nicht enthält.
 */
export function indexDerStelle(trefferListe, stelle) {
  if (!stelle || !Array.isArray(trefferListe)) return -1;
  let ueberdeckend = -1;
  for (let i = 0; i < trefferListe.length; i++) {
    const s = stelleVon(trefferListe[i]);
    if (!s || !ueberdeckt(s, stelle)) continue;
    if (s.spalte === stelle.spalte) return i;
    if (ueberdeckend < 0) ueberdeckend = i;
  }
  return ueberdeckend;
}

// --- Lese-Ansicht -----------------------------------------------------------

const ZEILE = 'data-source-line';

// Abschnitte einer Quellzeile, die die Lese-Ansicht nicht als Text zeigt. Die
// Liste entscheidet nie allein: Sie gilt nur, wenn danach die Zahl der
// sichtbaren Fundstellen mit der Zahl der Marken des Blocks übereinstimmt.
const VERDECKTE_ABSCHNITTE = [
  /!\[[^\]\n]*\]/g, // Alternativtext eines Bildes, Ziel einer Einbettung
  /\]\([^)\n]*\)/g, // Ziel und Titel eines Verweises oder Bildes
  /\[\[[^\]|\n]*\|/g, // Ziel eines Wiki-Verweises vor seinem Anzeigetext
  /\{#[^}\n]*\}/g, // Anker einer Überschrift
  /^\s*\[[^\]^\n][^\]\n]*\]:.*$/g, // Verweis-Definition (keine Fußnote)
  /<\/?[a-z][a-z0-9-]*(\s[^>\n]*)?>/gi, // HTML-Marke samt Attributen
  /\$[^$\n]+\$/g, // Formel
];

function istVerdeckt(stelle, zeilenText) {
  if (typeof zeilenText !== 'string') return false;
  for (const muster of VERDECKTE_ABSCHNITTE) {
    muster.lastIndex = 0;
    let m;
    while ((m = muster.exec(zeilenText))) {
      if (m[0].length === 0) muster.lastIndex += 1;
      else if (stelle.spalte >= m.index && stelle.ende <= m.index + m[0].length) return true;
    }
  }
  return false;
}

// Hüllen mit fremdem Inhalt (eingebettete Datei, Ausgabe eines Skript-Blocks):
// Ihre Zeilen-Angaben zählen nicht die Zeilen dieses Dokuments, und ihre Marken
// kennt die Trefferliste nicht (dieselbe Regel wie in charts/chart-lage.js).
const FREMD = '.wiki-embed-md-body, .perspective-script-md';

// Quellzeilen-Angabe eines Elements (1-basiert wie im Attribut), sonst NaN.
function zeileVon(el) {
  return el.hasAttribute(ZEILE) ? parseInt(el.getAttribute(ZEILE), 10) : NaN;
}

// Der Block einer Quellzeile: der mit der größten Zeilen-Angabe, die nicht
// hinter ihr liegt. Verglichen wird der Wert und nicht die Lage auf der Seite,
// weil Fußnoten am Ende stehen, gleich wo sie definiert sind. `von` 0 heißt:
// vor dem ersten Block mit Zeilen-Angabe (etwa der ausgeblendete Dateikopf).
function blockGrenzen(container, zeile) {
  let von = 0;
  let bis = Infinity;
  for (const el of container.querySelectorAll(`[${ZEILE}]`)) {
    if (el.closest(FREMD)) continue;
    const z = zeileVon(el);
    if (z <= zeile && z > von) von = z;
    else if (z > zeile && z < bis) bis = z;
  }
  return { von, bis };
}

// Die Marken eines Blocks in Seiten-Reihenfolge und sein erstes Element. Eine
// Marke gehört zum zuletzt begonnenen Block mit Zeilen-Angabe; so zählt auch
// ein Codeblock mit, der selbst keine trägt.
function markenDesBlocks(container, marken, von) {
  const gesucht = new Set(marken);
  const gefunden = [];
  let anker = null;
  let laufend = 0;
  const walker = container.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_ELEMENT);
  for (let el = walker.nextNode(); el; el = walker.nextNode()) {
    if (el.closest(FREMD)) continue;
    const z = zeileVon(el);
    if (!Number.isNaN(z)) {
      laufend = z;
      if (z === von && !anker) anker = el;
    } else if (laufend === von && gesucht.has(el)) {
      gefunden.push(el);
    }
  }
  return { gefunden, anker };
}

// Zugeklappter Dateikopf: Seine Marken stehen im DOM, aber in einem Block ohne
// Höhe. Offen hält ihn nur der Klick-Pin (frontmatter-line.js).
const ZUGEKLAPPT = '.frontmatter-block:not(.is-pinned)';

/**
 * Die Marke der Lese-Ansicht, die zu einer Fundstelle gehört.
 *
 * Abgezählt wird nur innerhalb des Blocks der Quellzeile und nur, wenn beide
 * Mengen dort gleich groß sind, notfalls nach Abzug der verdeckten Abschnitte.
 * Sonst gibt es keine Marke: Lieber keine Hervorhebung als die falsche.
 *
 * @param {Element} container Die gerenderte Seite.
 * @param {Element[]} marken Die Marken der Seite, die die Trefferliste mitzählt.
 * @param {object[]} trefferDerSeite Die Treffer der Liste zu dieser Seite, in
 *   Quelltext-Reihenfolge.
 * @param {object} treffer Der gesuchte Treffer.
 * @param {string} quelltext Der Quelltext der Seite.
 * @returns {{ marke: Element|null, anker: Element|null }} `anker` ist die
 *   nächstliegende sichtbare Stelle, wenn es keine Marke gibt; null heißt
 *   Anfang der Seite.
 */
export function ortInDerLeseAnsicht(container, marken, trefferDerSeite, treffer, quelltext) {
  const stelle = stelleVon(treffer);
  if (!container || !stelle) return { marke: null, anker: null };
  const { von, bis } = blockGrenzen(container, stelle.zeile + 1);
  const { gefunden, anker } = markenDesBlocks(container, marken, von);

  const imBlock = trefferDerSeite
    .map(stelleVon)
    .filter((s) => s && s.zeile + 1 >= von && s.zeile + 1 < bis);
  const ziel =
    imBlock.find((s) => s.spalte === stelle.spalte && ueberdeckt(s, stelle)) ||
    imBlock.find((s) => ueberdeckt(s, stelle));
  let marke = null;
  if (ziel && imBlock.length === gefunden.length) {
    marke = gefunden[imBlock.indexOf(ziel)];
  } else if (ziel) {
    const zeilen = typeof quelltext === 'string' ? quelltext.split('\n') : [];
    const sichtbar = imBlock.filter((s) => !istVerdeckt(s, zeilen[s.zeile]));
    if (sichtbar.length === gefunden.length) marke = gefunden[sichtbar.indexOf(ziel)] || null;
  }
  if (marke && marke.closest(ZUGEKLAPPT)) return { marke: null, anker: null };
  if (!marke && anker && anker.matches(ZUGEKLAPPT)) return { marke: null, anker: null };
  return { marke: marke || null, anker };
}
