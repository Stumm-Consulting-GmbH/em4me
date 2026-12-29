// 4T-000985 (Epic 3E-000196): aus src/shared/markdown/plugins.js geschnitten.
// Wiki-Gruppe der eigenen markdown-it-Plugins: Wiki-Links, Wiki-Embeds und
// Tags (die Block-Anker seit 4T-002048 in ./block-anker.js). Electron-frei;
// die Instanz-Registrierung (md.use/mdPortable.use) macht markdown.js in der
// Original-Reihenfolge.
'use strict';

const { escapeHtml, githubLikeSlug } = require('../slug.js');
// 4T-001451 (Epic 3E-000190): Kuerzel-Syntax der Bereichs-Verknuepfung.
const { splitAreaLink, joinAreaLink } = require('../../area-link-syntax.js');
// 4T-001529 (Epic 3E-000175): Adress-Schutz der Tag-Erkennung, geteilt mit der
// Index-Seite — eine Regel, zwei Aufrufer.
const { istInAdresse } = require('../../tag-erkennung.js');
// 4T-001746 (Epic 3E-000289): Der Satz der Bild-Endungen stand hier als
// Feld-Literal und im Renderer noch einmal als Konstante; seither liest jede
// Stelle aus einer Quelle — eine Endung mehr ist damit eine Aenderung an
// einer Stelle statt an dreien.
const { BILD_ENDUNGEN } = require('../../bild-endungen.js');
// 4T-002057 (Epic 3E-000360): Ob eine Block-Kennung gültig ist, sagt die Heimat
// der Anker-Erkennung (wie in ./block-anker.js).
const { isValidBlockAnchorId } = require('../../block-anchors.js');
// 4T-002333 (Epic 3E-000264, T1): die Zeichen der Anzeige-Form hinter '^', eine
// Konstante für Anzeige und Haupt-Prozess.
const { ANZEIGE_ANKER_MUSTER } = require('../../database/record-identity.js');

// 4T-002333 (Epic 3E-000264, Entscheidung T1): Hinter '^' darf der Anker eines
// Verweises auch die Anzeige-Form eines Datensatzes sein, etwa
// `[[Personen#^Max Müller]]` (E5.3: die Anzeige-Form löst das Trenner-Problem
// mehrteiliger Schlüssel). Erlaubt sind Buchstaben, Ziffern, Leerzeichen und
// die Zeichen `_ - . ' , ( )`. Ein Block-Anker trägt nach seiner Regel
// (`src/shared/block-anchors.js`, die unverändert bleibt) nie ein Leerzeichen;
// ein Anker mit Leerzeichen hinter '^' ist damit eindeutig eine Anzeige-Form.
// Die Lockerung gilt allein der Anker-Form des Verweises. Das Zeichen-Muster
// ist dieselbe Konstante, mit der der Haupt-Prozess den Verweis auflöst
// (`ANZEIGE_ANKER_MUSTER`, Import oben).

/**
 * Der Anker hinter '^' eines Wiki-Verweises, wie er ins Fragment der Adresse
 * geht: eine gültige Block-Kennung oder die Anzeige-Form eines Datensatzes,
 * getrimmt; sonst leer, und der Verweis zeigt allein auf die Datei. Geteilt mit
 * der Live-Ansicht (`live-pass-inline.js`), damit beide Ansichten dieselbe
 * Adresse bilden.
 *
 * @param {string} rohNachZirkumflex Text hinter dem '^'.
 * @returns {string}
 */
function verweisAnkerKennung(rohNachZirkumflex) {
  const id = String(rohNachZirkumflex || '').trim();
  return isValidBlockAnchorId(id) || ANZEIGE_ANKER_MUSTER.test(id) ? id : '';
}

// 4T-000891 (Epic 3E-000168): Anker-Teil eines Wiki-Ziels als href-Fragment.
// Ein '^'-Prefix bezeichnet einen Block-Anker (ID unveraendert uebernommen,
// Slug-Validierung \p{L}\p{N}_-), sonst greift der Heading-Slug. Aus
// wikiLinksPlugin herausgeloest, weil der Portable-Rueckfall der Wiki-Embeds
// dieselbe Ziel-Adresse bilden muss wie ein gewoehnlicher Wiki-Link.
function wikiAnchorPart(anchorRaw) {
  const raw = String(anchorRaw || '');
  if (!raw) return '';
  if (raw.startsWith('^')) {
    // Bei ungueltiger Kennung: Anker faellt weg, Link zeigt nur auf Datei.
    // 4T-002057 (Epic 3E-000360): die Kennungs-Regel aus ihrer Heimat statt
    // eines eigenen Ausdrucks; seit 4T-002333 zusätzlich die Anzeige-Form
    // eines Datensatzes (verweisAnkerKennung oben).
    const id = verweisAnkerKennung(raw.slice(1));
    return id ? '#' + id : '';
  }
  // P-05 (4T-000183): beide Zweige der frueheren Verzweigung waren
  // identisch — auf eine Zuweisung reduziert.
  const slug = githubLikeSlug(raw);
  return slug ? '#' + slug : '';
}

/**
 * 4T-003267: Die Roh-Kennung eines Überschriften-Ankers, wenn sie von der
 * Slug-Form der Adresse abweicht (`[[Datei#MeinId]]`), sonst leer. Der Verweis
 * trägt sie als `data-anker`, damit der Klick zuerst die wörtliche Kennung
 * sucht; die Adresse bleibt die Slug-Form, und bisher gültige Verweise bleiben
 * gültig. Geteilt mit der Live-Ansicht wie `verweisAnkerKennung`.
 *
 * @param {string} anchorRaw Anker-Text hinter '#'.
 * @returns {string}
 */
function verweisRohAnker(anchorRaw) {
  const raw = String(anchorRaw || '');
  if (!raw || raw.startsWith('^')) return '';
  return githubLikeSlug(raw) === raw ? '' : raw;
}

// 4T-003267: Ein reiner Anker-Verweis (`[[#MeinId]]`) bekommt die wörtliche
// Kennung als Adresse, wenn das Dokument eine Überschrift genau dieser Kennung
// trägt; so springt er auch im exportierten HTML, wo kein Klick-Weg hilft. Von
// der Slug-Form weicht nur eine eigene Kennung `{#…}` ab, und die steht schon
// vor dieser Regel an der Überschrift.
function woertlicheAnkerAdressen(state) {
  let kennungen = null;
  for (const block of state.tokens) {
    if (block.type !== 'inline' || !block.children) continue;
    for (const kind of block.children) {
      if (kind.type !== 'link_open') continue;
      const roh = kind.attrGet('data-anker');
      if (!roh || !(kind.attrGet('href') || '').startsWith('#')) continue;
      if (!(kind.attrGet('class') || '').split(' ').includes('wikilink')) continue;
      if (!kennungen) {
        kennungen = new Set();
        for (const t of state.tokens) {
          if (t.type === 'heading_open' && t.attrGet('id')) kennungen.add(t.attrGet('id'));
        }
      }
      if (kennungen.has(roh)) kind.attrSet('href', '#' + roh);
    }
  }
}

// Wiki-Link-Plugin: [[Ziel]] und [[Ziel|Label]] -> <a href="Ziel.md">Label</a>.
// Wenn das Ziel bereits eine Endung hat, wird .md nicht doppelt angehängt.
// Klick-Handling im Renderer ist identisch zu normalen Markdown-Links.
//
// 4T-000054 (Epic 3E-000011): Erweitert um Heading- und Block-Anker.
// Akzeptierte Formen:
//   [[Datei]]                — Datei.md
//   [[Datei|Label]]          — Datei.md mit eigenem Linktext
//   [[Datei#Heading]]        — Datei.md, scrollt zum Heading-Slug
//   [[Datei#^block-id]]      — Datei.md, scrollt zum Block mit ^block-id
//   [[#Heading]]             — selbes Dokument, scrollt zum Heading
//   [[#^block-id]]           — selbes Dokument, scrollt zum Block
// Anker hinter '#' werden:
//   - mit '^' am Anfang  -> Block-Anker, ID wird direkt verwendet
//     (Slug-Validierung: \p{L}\p{N}_- inkl. Umlaute; seit 4T-002333 auch
//     die Anzeige-Form eines Datensatzes, siehe verweisAnkerKennung).
//   - sonst             -> Heading-Anker, ueber githubLikeSlug normalisiert.
function wikiLinksPlugin(mdInstance, options) {
  // 4T-001457 (Epic 3E-000190): Im Aus-Zustand der Erweiterung area-links wird
  // das Kuerzel nicht abgetrennt; der Link bleibt ein gewoehnlicher Wiki-Link.
  const areaLinksAn = !options || options.areaLinks !== false;
  function tokenize(state, silent) {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x5b /* [ */) return false;
    if (state.src.charCodeAt(start + 1) !== 0x5b) return false;

    const end = state.src.indexOf(']]', start + 2);
    if (end < 0) return false;

    const inner = state.src.slice(start + 2, end);
    if (inner.length === 0 || inner.includes('\n') || inner.includes('[')) return false;

    // 4T-000067 (Epic 3E-000012): Pipe ist Label-Trenner. In Tabellen-Zellen
    // wird er als `\|` escapet, damit der Tabellen-Parser ihn nicht als
    // Spaltentrenner sieht. `indexOf('|')` findet beide Varianten; ein
    // verbleibender Backslash am Target-Ende wird abgeschnitten.
    const pipeIdx = inner.indexOf('|');
    const targetRaw = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).replace(/\\$/, '').trim();
    const labelRaw = (pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : inner).trim();
    if (!targetRaw) return false;

    // 4T-001451 (Epic 3E-000190): Kuerzel der Bereichs-Verknuepfung abtrennen,
    // BEVOR Anker, Eltern-Form und Endungs-Ergaenzung greifen. Sie arbeiten
    // danach auf dem blossen Ziel und verhalten sich bei '[[@zt:Datei#Kapitel]]'
    // genau wie bei '[[Datei#Kapitel]]'. Ohne die Vorab-Trennung waere
    // '@zt:..' keine Eltern-Form mehr und '@zt:Bild.png' truege die Endung des
    // Kuerzel-Praefixes im Vergleich.
    const { prefix: areaPrefix, target: areaTarget } = areaLinksAn
      ? splitAreaLink(targetRaw)
      : { prefix: null, target: targetRaw };

    // 4T-000054: Anker-Trennung. '#' direkt am Anfang -> reiner Anker.
    const hashIdx = areaTarget.indexOf('#');
    let pathPart = areaTarget;
    let anchorRaw = '';
    if (hashIdx >= 0) {
      pathPart = areaTarget.slice(0, hashIdx);
      // 4T-003267: ohne Rand-Leerzeichen, wie «Live» und die Prüfung im Bereich.
      anchorRaw = areaTarget.slice(hashIdx + 1).trim();
    }

    // P-07 (4T-000176): gefaehrliche URL-Schemata gar nicht erst als Link
    // rendern (Text bleibt roh sichtbar). Der Klick-Handler verwirft solche
    // hrefs zwar, aber Browser-Default-Pfade (z.B. mittlere Maustaste)
    // sollen sich nicht allein auf die CSP verlassen muessen.
    if (/^\s*(javascript|data|vbscript):/i.test(pathPart)) return false;

    // Anker-Slug bauen. Block-Anker hat '^'-Prefix (Helfer oben).
    const anchorPart = wikiAnchorPart(anchorRaw);

    // Pfad: bei reinem Anker (kein Pfad-Teil) bleibt es nur beim Anker.
    let href;
    if (pathPart === '..' || pathPart === '../') {
      // 4T-000336 (Epic 3E-000061): relativer Unterseiten-Link auf die Eltern-
      // seite. Kein '.md'-Suffix — der Klick-Pfad expandiert das Ziel
      // gegen den Basename der aktiven Datei.
      href = '..' + anchorPart;
    } else if (pathPart) {
      const hasExtension = /\.[a-z0-9]{1,8}$/i.test(pathPart);
      href = hasExtension ? pathPart : `${pathPart}.md`;
      href += anchorPart;
    } else if (anchorPart) {
      // Reiner Anker im selben Dokument.
      href = anchorPart;
    } else {
      // Weder Pfad noch Anker — kein gueltiger Wiki-Link.
      return false;
    }

    // 4T-001451: Das Kuerzel wandert vor den fertigen href zurueck. Der
    // Klick-Weg loest es in 4T-001452 auf; hier zaehlt, dass die Marke erhalten
    // bleibt und die beiden Schema-Waechter sie NICHT als Schema lesen — ihr
    // Muster verlangt einen Buchstaben am Anfang, und dort steht das At-Zeichen.
    if (areaPrefix) href = joinAreaLink(areaPrefix, href);

    if (!silent) {
      const open = state.push('link_open', 'a', 1);
      open.attrSet('href', href);
      open.attrSet('class', areaPrefix ? 'wikilink arealink' : 'wikilink');
      if (areaPrefix) open.attrSet('data-area-prefix', areaPrefix);
      // 4T-003267: als Attribut, der Renderer maskiert den Wert.
      const rohAnker = verweisRohAnker(anchorRaw);
      if (rohAnker) open.attrSet('data-anker', rohAnker);
      const text = state.push('text', '', 0);
      text.content = labelRaw;
      state.push('link_close', 'a', -1);
    }

    state.pos = end + 2;
    return true;
  }
  mdInstance.inline.ruler.before('link', 'wikilink', tokenize);
  mdInstance.core.ruler.push('wikilink_anker_woertlich', woertlicheAnkerAdressen);
}

// 4T-000055 (Epic 3E-000011): Wiki-Embeds `![[Datei]]`.
// Erweitert die Wiki-Link-Syntax um den `!`-Operator als Embed-Marker.
// Akzeptierte Formen:
//   ![[bild.png]]              — Bild-Embed (max-width: 100%)
//   ![[bild.png|200]]          — Bild-Embed mit fester Breite
//   ![[bild.png|200px]]        — Bild-Embed mit fester Breite (px-Suffix)
//   ![[doc.pdf]]               — PDF-Embed (Default-Hoehe 600 px)
//   ![[doc.pdf|400]]           — PDF-Embed mit fester Breite
//   ![[notiz.md]]              — Markdown-Embed (rekursiv, Tiefe-Limit 2)
//   ![[notiz#Abschnitt]]       — Markdown-Embed nur des Abschnitts
//   ![[notiz#^block-id]]       — Markdown-Embed nur des Block-Elements
//   ![[file.zip]]              — sonstige Datei: Klick-Link mit Datei-Icon
//
// Der Plugin emittiert nur Tokens; die echte Render-Logik fuer
// PDF/Markdown/Other-Embeds laeuft im Renderer-Postprocessing (siehe
// applyWikiEmbedsIfPresent in renderer.js). Bild-Embeds werden direkt
// als <img> ausgegeben, damit resolveImagesForBase sie zu data-URIs
// konvertieren kann.
//
// 4T-000891 (Epic 3E-000168, Befund L-02): options.portable fuellt die
// Platzhalter-Spans der Nicht-Bild-Embeds mit einem sichtbaren Verweis auf
// das Ziel (Details an der Render-Regel unten).
function wikiEmbedsPlugin(mdInstance, options) {
  const isPortable = !!(options && options.portable);
  // 4T-001457: Gate wie im Link-Zweig.
  const areaLinksAn = !options || options.areaLinks !== false;
  function tokenize(state, silent) {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x21 /* ! */) return false;
    if (state.src.charCodeAt(start + 1) !== 0x5b /* [ */) return false;
    if (state.src.charCodeAt(start + 2) !== 0x5b /* [ */) return false;

    const end = state.src.indexOf(']]', start + 3);
    if (end < 0) return false;

    const inner = state.src.slice(start + 3, end);
    if (inner.length === 0 || inner.includes('\n') || inner.includes('[')) return false;

    // Pipe-Trennung: bei Embeds ist '|<n>' bzw. '|<n>px' eine Groessen-
    // Angabe (Breite in Pixel). Sonstige Werte werden in dieser Stufe
    // ignoriert (kein Alt-Text-Support).
    // 4T-000067 (Epic 3E-000012): Pipe-Escape `\|` in Tabellen-Zellen — Backslash
    // am Target-Ende wird abgeschnitten, analog zu wikiLinksPlugin.
    const pipeIdx = inner.indexOf('|');
    const targetRaw = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).replace(/\\$/, '').trim();
    const modRaw = (pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : '').trim();
    if (!targetRaw) return false;

    // 4T-001451 (Epic 3E-000190): Kuerzel abtrennen wie im Link-Zweig, damit
    // Anker, Eltern-Form und Datei-Typ-Erkennung auf dem blossen Ziel arbeiten;
    // sonst bestimmte das Kuerzel-Praefix die Endung mit.
    const { prefix: areaPrefix, target: areaTarget } = areaLinksAn
      ? splitAreaLink(targetRaw)
      : { prefix: null, target: targetRaw };

    // Pfad und Anker trennen (analog zu wikiLinksPlugin).
    let pathPart = areaTarget;
    let anchorRaw = '';
    const hashIdx = areaTarget.indexOf('#');
    if (hashIdx >= 0) {
      pathPart = areaTarget.slice(0, hashIdx);
      anchorRaw = areaTarget.slice(hashIdx + 1).trim();
    }
    if (!pathPart) return false; // Reine Anker-Embeds nicht unterstuetzt.

    // Groessen-Parser: '<n>', '<n>px', '<n> px'.
    let width = null;
    if (modRaw) {
      const m = modRaw.match(/^(\d+)\s*(?:px)?$/i);
      if (m) width = parseInt(m[1], 10);
    }

    // Datei-Typ aus Extension ableiten. Ohne Extension wird '.md' angehaengt
    // (analog zu Wiki-Links).
    // 4T-000337 (Epic 3E-000061): '![[..]]' ist ein Eltern-Embed — kein
    // '.md'-Suffix, der embed:read-Handler expandiert gegen die Basis-Datei.
    if (pathPart === '..' || pathPart === '../') {
      if (!silent) {
        const token = state.push('wikiembed', '', 0);
        token.attrSet('data-embed-kind', 'md');
        token.attrSet('data-embed-path', joinAreaLink(areaPrefix, '..'));
        if (areaPrefix) token.attrSet('data-area-prefix', areaPrefix);
        if (anchorRaw) token.attrSet('data-embed-anchor', anchorRaw);
      }
      state.pos = end + 2;
      return true;
    }
    const extMatch = pathPart.match(/\.([a-z0-9]+)$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : '';
    let kind;
    let finalPath = pathPart;
    if (BILD_ENDUNGEN.has(ext)) {
      kind = 'image';
    } else if (ext === 'pdf') {
      kind = 'pdf';
    } else if (['md', 'markdown', 'mdown', 'mkd'].includes(ext) || !ext) {
      kind = 'md';
      if (!ext) finalPath = pathPart + '.md';
    } else {
      kind = 'other';
    }

    if (!silent) {
      const token = state.push('wikiembed', '', 0);
      token.attrSet('data-embed-kind', kind);
      token.attrSet('data-embed-path', joinAreaLink(areaPrefix, finalPath));
      if (areaPrefix) token.attrSet('data-area-prefix', areaPrefix);
      if (anchorRaw) token.attrSet('data-embed-anchor', anchorRaw);
      if (width != null) token.attrSet('data-embed-width', String(width));
      // 4T-002120: Der Name, wie er im Dokument steht, fuer den Hinweis bei
      // fehlendem Ziel; nur gesetzt, wenn die Aufloesung '.md' angehaengt hat.
      if (finalPath !== pathPart) {
        token.attrSet('data-embed-name', joinAreaLink(areaPrefix, pathPart));
      }
    }

    state.pos = end + 2;
    return true;
  }
  mdInstance.inline.ruler.before('link', 'wikiembed', tokenize);

  // Renderer-Regel: Bild-Embeds direkt als <img> ausgeben (damit
  // resolveImagesForBase zu data-URI konvertiert). PDF/MD/Other werden
  // als <span class="wiki-embed-*">-Platzhalter ausgegeben; das Renderer-
  // Postprocessing baut das echte DOM.
  //
  // 4T-000891 (Epic 3E-000168, Befund L-02): Im Portable-Zweig laeuft dieses
  // Postprocessing nicht — die Platzhalter blieben dort leere Spans, ein
  // Nicht-Bild-Embed war im exportierten Dokument also unsichtbar. Der
  // Platzhalter traegt deshalb einen sichtbaren Verweis auf das Ziel, in
  // der Darstellung eines gewoehnlichen Wiki-Links (<a class="wikilink">
  // mit derselben Ziel-Adresse ueber wikiAnchorPart, keine eigene Optik).
  // Der Verweis steht IM Span statt an seiner Stelle: applyWikiEmbedsIfPresent
  // leert den Span vor dem Aufbau des echten Embeds (span.innerHTML = ''),
  // damit bleibt eine exportierte Datei, die wieder in der App geoeffnet
  // wird, voll aufgeloest. Bild-Embeds bleiben unveraendert.
  mdInstance.renderer.rules.wikiembed = function (tokens, idx) {
    const token = tokens[idx];
    const kind = token.attrGet('data-embed-kind') || 'other';
    const embedPath = token.attrGet('data-embed-path') || '';
    const anchor = token.attrGet('data-embed-anchor') || '';
    const width = token.attrGet('data-embed-width') || '';

    // 4T-001486 (Epic 3E-000199): Bild-Embeds gehen im Anzeige-Zweig ueber
    // denselben Platzhalter wie jede andere Embed-Art und erben damit den
    // dreistufigen Auflösungs-Weg samt Namens-Suche (Entscheidung E des
    // Epics). Vorher stand hier unmittelbar ein <img> mit dem rohen Pfad,
    // aufgeloest synchron im Preload — eine einzige Stufe ohne Index-Fallback.
    //
    // Der PORTABLE-Zweig behaelt das <img>: Dort laeuft kein Postprocessing
    // (siehe 4T-000891 oben), ein Platzhalter bliebe im exportierten Dokument
    // ein leerer Span. Die Aufloesung uebernimmt dort wie bisher
    // resolveImagesForBase im Preload.
    if (kind === 'image' && isPortable) {
      const widthStyle = width ? ` style="max-width: ${escapeHtml(width)}px"` : '';
      return `<img class="wiki-embed wiki-embed-image" src="${escapeHtml(embedPath)}" alt=""${widthStyle}>`;
    }

    let attrStr = `class="wiki-embed wiki-embed-${escapeHtml(kind)}"`;
    attrStr += ` data-embed-kind="${escapeHtml(kind)}"`;
    attrStr += ` data-embed-path="${escapeHtml(embedPath)}"`;
    if (anchor) attrStr += ` data-embed-anchor="${escapeHtml(anchor)}"`;
    if (width) attrStr += ` data-embed-width="${escapeHtml(width)}"`;
    const name = token.attrGet('data-embed-name') || '';
    if (name) attrStr += ` data-embed-name="${escapeHtml(name)}"`;
    // 4T-000891: sichtbarer Rueckfall nur im Portable-Zweig; der Viewer-Zweig
    // behaelt den leeren Platzhalter, den sein Postprocessing ohnehin fuellt.
    // Der Linktext nennt das Ziel so, wie der Embed es adressiert (Pfad und
    // roher Anker), die href folgt der Wiki-Link-Aufloesung (Anker als Slug
    // bzw. Block-ID).
    let inner = '';
    if (isPortable) {
      const href = escapeHtml(embedPath + wikiAnchorPart(anchor));
      const label = escapeHtml(anchor ? `${embedPath}#${anchor}` : embedPath);
      inner = `<a href="${href}" class="wikilink">${label}</a>`;
    }
    return `<span ${attrStr}>${inner}</span>`;
  };
}

// 4T-000056 (Epic 3E-000011): Tag-Inline-Rule. `#tag` im Fliesstext wird zu
// einem klickbaren <a class="tag-link" href="#tag:<name>">-Element. Tag-
// Zeichen sind \p{L}\p{N}_- plus '/' fuer Hierarchien (z.B. #projekt/x).
// Vor '#' muss Anfang der Zeile oder ein nicht-Wort-Zeichen stehen, sonst
// wird '#' als Teil eines Wortes ignoriert (z.B. 'foo#bar' ist kein Tag).
// Heading-Marker am Zeilenanfang ('# Heading') sind kein Tag, weil dort
// der Block-Tokenizer das '#' schon konsumiert, bevor der Inline-Tokenizer
// laeuft. Code-Bloecke (Inline und Fenced) sind ebenfalls aussen vor —
// markdown-it laesst Inline-Rules darin nicht laufen.
function tagsPlugin(mdInstance) {
  // 4T-000060: Hex-Farbcodes und reine Zahlen sind kein Tag.
  const HEX_COLOR = /^[0-9a-f]{3,8}$/i;
  const HAS_LETTER = /[\p{L}]/u;
  // 4T-000202: '#wort' innerhalb eines {...}-Attribut-Blocks (markdown-it-
  // attrs) ist eine ID-Angabe, kein Tag. Der Tag-Tokenizer laeuft beim
  // Inline-Parsing VOR dem attrs-Core-Ruler und wuerde den Block sonst
  // zerschneiden ({#id} bliebe sichtbar, die ID ginge verloren).
  // Heuristik: rueckwaerts in der Zeile ist das naechste {/} ein '{',
  // und vorwaerts schliesst ein '}' die Klammer noch in derselben Zeile.
  function insideAttrBlock(src, pos) {
    let open = false;
    for (let i = pos - 1; i >= 0; i--) {
      const c = src.charCodeAt(i);
      if (c === 0x0a /* \n */) break;
      if (c === 0x7d /* } */) break;
      if (c === 0x7b /* { */) {
        open = true;
        break;
      }
    }
    if (!open) return false;
    for (let i = pos + 1; i < src.length; i++) {
      const c = src.charCodeAt(i);
      if (c === 0x0a) return false;
      if (c === 0x7b) return false;
      if (c === 0x7d) return true;
    }
    return false;
  }
  function tokenize(state, silent) {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x23 /* # */) return false;
    // Vorzeichen-Check: Anfang oder nicht-alphanumerisch (und kein '#').
    if (start > 0) {
      const prevCh = state.src.charAt(start - 1);
      if (/[\p{L}\p{N}_#]/u.test(prevCh)) return false;
    }
    // 4T-000202: ID-Angaben in Attribut-Bloecken ueberspringen.
    if (insideAttrBlock(state.src, start)) return false;
    // 4T-000060: Markdown-Link-Ziel `](#anker)` ist kein Tag. Wenn die zwei
    // Zeichen vor '#' das Muster `](` zeigen, abbrechen. Der Render-Pfad
    // sieht das normalerweise nicht (link-Ruler konsumiert vorher), aber
    // konsistent zur Index-Logik.
    if (start >= 2 && state.src.charAt(start - 1) === '(' && state.src.charAt(start - 2) === ']') {
      return false;
    }
    // 4T-001529 (Epic 3E-000175): Fragment-Bezeichner einer Web-Adresse sind
    // kein Tag — die nackte URL, die Form in spitzen Klammern und das Link-Ziel
    // mit vollem Schema. Der Guard darueber deckt allein `](#anker)` ab, weil
    // er zwei feste Zeichen prueft; steht die Adresse dazwischen, greift er
    // nicht mehr. Dieselbe Frage stellt die Index-Seite an dieselbe Funktion.
    if (istInAdresse(state.src, start)) return false;
    // Tag-Zeichen einlesen.
    let pos = start + 1;
    const max = state.posMax;
    while (pos < max) {
      const ch = state.src.charAt(pos);
      if (!/[\p{L}\p{N}_/-]/u.test(ch)) break;
      pos++;
    }
    const tagText = state.src.slice(start + 1, pos);
    if (!tagText) return false;
    // Hierarchie-Trenner '/' darf nicht am Anfang oder Ende stehen.
    if (tagText.startsWith('/') || tagText.endsWith('/')) return false;
    // 4T-000060: Tag muss mindestens einen Buchstaben enthalten.
    if (!HAS_LETTER.test(tagText)) return false;
    // 4T-000060: Hex-Farbcodes (3-, 4-, 6- oder 8-stellig) ausschliessen.
    if (HEX_COLOR.test(tagText)) return false;

    if (!silent) {
      const open = state.push('link_open', 'a', 1);
      open.attrSet('href', '#tag:' + tagText);
      open.attrSet('class', 'tag-link');
      const text = state.push('text', '', 0);
      text.content = '#' + tagText;
      state.push('link_close', 'a', -1);
    }

    state.pos = pos;
    return true;
  }
  mdInstance.inline.ruler.before('link', 'tag', tokenize);
}

module.exports = {
  verweisAnkerKennung,
  verweisRohAnker,
  wikiLinksPlugin,
  wikiEmbedsPlugin,
  tagsPlugin,
};
