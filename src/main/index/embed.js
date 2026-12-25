// 4T-000977 (Epic 3E-000196): Anker-Snippet-Extraktion für Wiki-Embeds,
// herausgelöst aus src/main/backlinks.js. Schneidet aus einem Datei-Inhalt
// den Abschnitt zu einem Heading- oder Block-Anker (extractEmbedSnippet für
// den embed:read-IPC-Handler); der markdown-it-Parser der Block-Range-
// Erkennung lädt weiterhin lazy beim ersten Embed-Lookup.
//
// 4T-002072 (Epic 3E-000192): Ein Block-Anker wird über die Heimat der
// Kennungen gefunden (src/shared/block-anchors.js), nicht mehr über eine eigene
// Suche über alle Zeilen. Damit gilt dieselbe Regel wie im Index: das erste
// Vorkommen außerhalb von Code-Blöcken und Frontmatter, Groß- und
// Kleinschreibung zählen. Ein Anker in einem Code-Beispiel davor wird nicht mehr
// eingebettet. Neu ist der Name aus der Kopf-Angabe `table:` einer
// Datentabelle: Er bettet den ganzen Zaun ein, ohne diese Zeile (Nachbesserung
// F2), und ein BOM am Textanfang stört die Suche nicht mehr (F8). Die
// Überschriften-Suche unten trägt weiter ihre eigene Zaun-Verfolgung, seit
// 4T-001912 nach der Zaun-Regel aus fence-level.js.

'use strict';

const { githubLikeSlug } = require('../../shared/markdown/slug.js');
const {
  BLOCK_ANCHOR_RE,
  ankerZeileAllein,
  ankerZeileAlleinImZitat,
  extractBlockAnchors,
} = require('../../shared/block-anchors.js');
// 4T-002347 (Epic 3E-000184): die Abschnitts-Regel aus ihrer gemeinsamen Heimat.
const {
  findHeadingSection,
  findeAbschnittNachAnzeige,
} = require('../../shared/markdown/heading-sections.js');
// 4T-003195: die Anker, wie die gerenderte Ansicht sie setzt (Kern in toc.js).
const { anzeigeUeberschriftenQuelle } = require('../../shared/markdown/plugins/toc.js');
const { regelStand, zerleger } = require('./index-kommentare.js');

const anzeigeUeberschriften = anzeigeUeberschriftenQuelle({ zerleger, stand: regelStand });

// 4T-000064 (Epic 3E-000012): markdown-it fuer die AST-basierte Block-Range-
// Erkennung bei `![[Datei#^id]]`-Embeds. Lazy-Init beim ersten Aufruf, damit
// das Modul nur geladen wird, wenn ein Embed-Lookup tatsaechlich erfolgt.
let mdEmbedParserInstance = null;
function getEmbedParser() {
  if (!mdEmbedParserInstance) {
    const MarkdownIt = require('markdown-it');
    mdEmbedParserInstance = new MarkdownIt({ html: false, breaks: false });
  }
  return mdEmbedParserInstance;
}

// 4T-000055 (Epic 3E-000011): Schneidet aus dem Datei-Inhalt einen Anker-
// Snippet heraus. Wird vom embed:read-IPC-Handler genutzt fuer Markdown-
// Embeds mit Anker (![[Datei#Heading]] / ![[Datei#^id]]).
//
// Bei Heading-Anker: von der Heading-Zeile bis zur naechsten Heading mit
// gleichem oder hoeherem Rang (oder Datei-Ende). Heading-Zeile selbst ist
// Teil des Snippets. Fenced-Code-Bloecke werden uebersprungen, damit
// Markdown-Beispiele im Code nicht versehentlich als Heading gefunden
// werden.
//
// Bei Block-Anker (anchor.startsWith('^')): wird mit 4T-000064 AST-basiert
// aufgeloest — siehe extractBlockByAnchor. Das umschliessende Block-Element
// (Listen-Item inkl. Sub-Listen, Fenced-Code, Tabellen-Zeile, mehrzeiliger
// Blockquote, Paragraph) wird komplett extrahiert. Bei Parser-Fehler oder
// unbekannter Struktur Fallback auf die alte Zeilen-Heuristik (nur die
// Marker-Zeile selbst).
//
// Liefert null, wenn der Anker nicht gefunden wurde.

// 4T-000064 (Epic 3E-000012): Token-Typen, die als Block-Container gelten und
// das gesamte umschliessende Block-Konstrukt abdecken (mehrzeilige Listen-
// Items, Blockquotes, Tabellen-Zeilen, Fenced- und Indented-Code).
const EMBED_CONTAINER_TYPES = new Set([
  'list_item_open',
  'blockquote_open',
  'tr_open',
  'fence',
  'code_block',
  'html_block',
]);

// 4T-000064 (Epic 3E-000012): AST-basierte Block-Range-Erkennung fuer Block-
// Anker `^id`. Parst den Content mit markdown-it, findet die Source-Zeile
// mit dem `^id`-Marker und ermittelt das innerste Container-Block-Token,
// dessen token.map die Zeile einschliesst. Dessen Source-Range
// (lines[from..to]) ist der einzubettende Block. Wenn kein Container passt,
// wird auf den umschliessenden paragraph_open / heading_open zurueckgegriffen
// (Marker in einfachem Paragraph oder Heading).
//
// Liefert den extrahierten Block-Text mit entferntem `^id`-Marker, oder
// null bei Parser-Fehler bzw. wenn der Marker nicht zu einem Token
// zugeordnet werden kann (Fallback wird dann vom Aufrufer verwendet).
//
// 4T-002072: Zeile und Träger der Kennung kommen aus der Heimat (`anker`, das
// Ergebnis von extractBlockAnchors über denselben Text). Trägt eine
// Datentabelle die Kennung in ihrer Kopf-Angabe `table:`, ist der Block ihr
// Zaun von der Öffner- bis zur Schluss-Zeile (bei offenem Zaun bis zum
// Textende), ohne markdown-it.
//
// 4T-002072, Nachbesserung F2: ohne die Zeile der Kopf-Angabe `table:`, als
// Gegenstück zum Abstreifen der Marke `^name` im anderen Zweig. Sonst trüge
// die Einbettung den Namen als `id`, und ein Sprung auf `[[#^Name]]` könnte
// die Kopie treffen statt der Tabelle. Alles andere bleibt Byte für Byte.
function extractBlockByAnchor(content, blockId, lines, anker) {
  const zeile = anker.lineById.get(blockId);
  if (!zeile) return null;
  const traeger = anker.traegerById.get(blockId);
  if (traeger.art === 'datentabelle') {
    const block = lines.slice(traeger.zaunVon - 1, traeger.zaunBis ?? lines.length);
    block.splice(zeile - traeger.zaunVon, 1);
    return block.join('\n');
  }
  // Die Marker-Zeile 0-basiert: `Text ^id` am Ende einer Inhalts-Zeile oder
  // `^id` allein, typisch nach einem Fenced Code Block.
  const markerLine = zeile - 1;

  let tokens;
  try {
    tokens = getEmbedParser().parse(String(content || ''), {});
  } catch {
    return null;
  }

  // Innerstes Container-Token finden, dessen map die Marker-Zeile abdeckt.
  // Container haben Vorrang vor paragraph_open / heading_open, damit ein
  // Marker innerhalb eines Listen-Items das gesamte Item (inkl. Sub-Listen)
  // liefert, statt nur den paragraph der Marker-Zeile.
  let bestToken = null;
  let fallbackToken = null;
  let fallbackTokenIndex = -1;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token.map) continue;
    if (token.nesting === -1) continue;
    if (!(token.map[0] <= markerLine && markerLine < token.map[1])) continue;
    if (EMBED_CONTAINER_TYPES.has(token.type)) {
      bestToken = token;
    } else if (token.type === 'paragraph_open' || token.type === 'heading_open') {
      fallbackToken = token;
      fallbackTokenIndex = i;
    }
  }
  let finalToken = bestToken || fallbackToken;
  if (!finalToken || !finalToken.map) return null;

  // 4T-002018 (Epic 3E-000360): Eine Kennung in eigener Zeile unter einer
  // Pipe-Tabelle meint die ganze Tabelle (Entscheidung des Product Owners vom
  // 2026-10-03, Weg 1); eine Kennung am Ende einer Tabellen-Zeile meint
  // weiterhin diese Zeile und bleibt beim Behälter `tr_open` oben.
  const tabelle = tabelleDerAnkerZeile(tokens, bestToken, fallbackTokenIndex, blockId, lines);
  if (tabelle) return tabellenText(tabelle, lines);

  // Sonderfall fuer Fenced Code Blocks: der Marker `^id` kann nicht auf
  // der schliessenden ```-Zeile stehen (das wuerde den Fence-Close zer-
  // stoeren). Obsidian-Konvention ist daher `^id` auf einer eigenen Zeile
  // direkt nach dem Block. Wir erkennen das: wenn der bestToken ein
  // paragraph_open ist, der nur den Marker als Inhalt traegt, mappen wir
  // ihn auf das DIREKT VORANGEHENDE Container-Token.
  if (!bestToken && fallbackToken && fallbackToken.type === 'paragraph_open') {
    const inlineTok = tokens[fallbackTokenIndex + 1];
    const inlineContent =
      inlineTok && inlineTok.type === 'inline' ? String(inlineTok.content || '').trim() : '';
    if (ankerZeileAllein(inlineContent) === blockId) {
      for (let k = fallbackTokenIndex - 1; k >= 0; k--) {
        const prev = tokens[k];
        if (!prev.map) continue;
        if (prev.nesting === -1) continue;
        if (EMBED_CONTAINER_TYPES.has(prev.type)) {
          finalToken = prev;
          break;
        }
      }
    }
  }

  // Block extrahieren; in der Marker-Zeile den `^id`-Marker entfernen.
  const blockStart = finalToken.map[0];
  const blockEnd = finalToken.map[1];
  if (blockEnd <= blockStart) return null;
  const blockLines = [];
  for (let i = blockStart; i < blockEnd; i++) {
    const line = lines[i] != null ? lines[i] : '';
    blockLines.push(i === markerLine ? ohneAnker(line, blockId) : line);
  }
  return blockLines.join('\n');
}

// 4T-002018 (Epic 3E-000360): Das `table_open`-Token der Pipe-Tabelle, die eine
// Anker-Zeile `^blockId` meint, sonst null. Zwei Lagen, beide nach der Regel
// des Render-Wegs (plugins/block-anker.js) und der Bereichs-Regel des
// Diagramm-Kerns («Steht die Anker-Zeile allein, gehört sie zum Block davor;
// Leerzeilen dazwischen trennen nicht»):
//   - Der Absatz, der die Zeile trägt, besteht allein aus der Kennung und folgt
//     unmittelbar auf eine Tabelle derselben Ebene (Schreibweise mit Leerzeile
//     davor, auch im Zitat oder Listen-Eintrag).
//   - Die Zeile steht direkt unter der Tabelle ohne Leerzeile; markdown-it nimmt
//     sie dann als letzte Tabellen-Zeile auf, die Anzeige gibt sie seit
//     4T-002048 nicht als Zeile aus. Gezählt wird sie nur unter den
//     Anker-Zeilen am Ende des Rumpfs, wie dort.
function tabelleDerAnkerZeile(tokens, bestToken, absatzIndex, blockId, lines) {
  if (absatzIndex > 0) {
    const inline = tokens[absatzIndex + 1];
    const inhalt = inline && inline.type === 'inline' ? String(inline.content || '').trim() : '';
    const davor = tokens[absatzIndex - 1];
    if (
      tokens[absatzIndex].type === 'paragraph_open' &&
      ankerZeileAllein(inhalt) === blockId &&
      davor.type === 'table_close' &&
      davor.level === tokens[absatzIndex].level
    ) {
      return tabellenAnfang(tokens, absatzIndex - 1);
    }
  }
  if (!bestToken || bestToken.type !== 'tr_open') return null;
  const i = tokens.indexOf(bestToken);
  if (ankerZeileAlleinImZitat(lines[bestToken.map[0]]) !== blockId) return null;
  // Nur am Ende des Rumpfs: Bis zum Schluss der Tabelle folgen allein weitere
  // Anker-Zeilen.
  let k = i + 1;
  for (; k < tokens.length && tokens[k].type !== 'table_close'; k++) {
    const t = tokens[k];
    if (t.type === 'tr_open' && !ankerZeileAlleinImZitat(lines[t.map[0]])) return null;
  }
  return k < tokens.length ? tabellenAnfang(tokens, k) : null;
}

// Das `table_open` zum `table_close` an Stelle `zu`.
function tabellenAnfang(tokens, zu) {
  for (let k = zu - 1; k >= 0; k--) {
    if (tokens[k].type === 'table_open' && tokens[k].level === tokens[zu].level) {
      return tokens[k].map ? tokens[k] : null;
    }
  }
  return null;
}

// Der Text der Tabelle ohne die Anker-Zeilen am Ende ihres Bereichs.
function tabellenText(tabelle, lines) {
  let ende = tabelle.map[1];
  while (ende > tabelle.map[0] + 2 && ankerZeileAlleinImZitat(lines[ende - 1])) ende--;
  return lines.slice(tabelle.map[0], ende).join('\n');
}

// 4T-002072: Streift den Anker `^blockId` am Ende der Zeile ab, samt dem
// Leerraum davor — nur wenn die Zeile genau diese Kennung trägt.
function ohneAnker(line, blockId) {
  const m = line.match(BLOCK_ANCHOR_RE);
  return m && m[1] === blockId ? line.replace(BLOCK_ANCHOR_RE, '') : line;
}

function extractEmbedSnippet(roh, anchor) {
  if (!anchor) return roh;
  // 4T-002072, Nachbesserung F8: Ein UTF-8-BOM am Anfang fällt für die Suche
  // weg, wie im Index (parse.js); sonst sähe die Heimat in Zeile 1 weder einen
  // Zaun noch ein Frontmatter, und eine Überschrift dort fände sich nicht.
  const content = String(roh || '').replace(/^\uFEFF/, '');
  const lines = content.split(/\r?\n/);

  if (anchor.startsWith('^')) {
    const id = anchor.slice(1);
    // 4T-000064 (Epic 3E-000012): AST-basierte Block-Range-Erkennung. Erkennt
    // den umschliessenden Block (Listen-Item mit Sub-Inhalt, Code-Block,
    // Tabellen-Zeile, mehrzeiliger Blockquote) und extrahiert ihn vollstaen-
    // dig. Bei Fehler oder unbekannter Struktur Fallback auf die alte
    // Zeilen-Heuristik (eine Zeile mit dem Marker).
    // 4T-002072: Zeile und Träger aus der Heimat, einmal für beide Wege.
    const anker = extractBlockAnchors(content);
    const blockSnippet = extractBlockByAnchor(content, id, lines, anker);
    if (blockSnippet !== null) return blockSnippet;
    // Fallback: nur die Marker-Zeile selbst (Verhalten vor 4T-000064), seit
    // 4T-002072 dieselbe Zeile, die die Heimat nennt.
    const zeile = anker.lineById.get(id);
    return zeile ? ohneAnker(lines[zeile - 1], id) : null;
  }

  // 4T-002347 (Epic 3E-000184): Anfang und Ende des Abschnitts aus der
  // gemeinsamen Heimat `heading-sections.js`, verhaltensgleich ausgezogen; die
  // Workflow-Quelle `from-section` findet damit denselben Abschnitt. Code-Blöcke
  // überspringt die Heimat nach der Zaun-Regel (4T-001912, Epic 3E-000360).
  // 4T-003195: Es gilt die Überschrift, die die gerenderte Ansicht unter dem
  // Anker anspringt. Die bisherige Kennung aus dem rohen Titel bleibt Rückfall,
  // damit keine bestehende Einbettung leer wird (auch ohne Antwort des Kerns,
  // etwa bei doppelter eigener Kennung).
  // 4T-003404 (Nachtrag Fehler-Release 2): Der Treffer der bisherigen
  // Titel-Suche geht vor, wenn seine Zeile eine sichtbare Überschrift der Ansicht
  // ist. Sonst zeigte `![[Notiz#Woche 1]]` bei «Woche», «Woche», «Woche 1» still
  // die zweite «Woche» (Anker `woche-1`), ebenso `![[Notiz#Neu]]` bei
  // `## Alt {#neu}` vor `## Neu` den Abschnitt «Alt». Liegt der Treffer in einem
  // privaten Kommentar oder im Kopf-Block, gilt der Anker der Ansicht.
  const liste = anzeigeUeberschriften(content);
  const nachTitel = findHeadingSection(lines, githubLikeSlug(anchor));
  const titelSichtbar =
    nachTitel && Array.isArray(liste) && liste.some((e) => e.zeile === nachTitel.start);
  const bereich =
    (titelSichtbar ? nachTitel : null) ||
    findeAbschnittNachAnzeige(liste, lines, anchor) ||
    nachTitel;
  if (!bereich) return null;
  return lines.slice(bereich.start, bereich.end).join('\n');
}

module.exports = {
  extractEmbedSnippet,
};
