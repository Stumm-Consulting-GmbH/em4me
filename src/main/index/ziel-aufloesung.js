// 4T-002517 (Epic 3E-000402): Der dreistufige Weg vom geschriebenen Ziel zu
// einer Datei, gemeinsam für die Einbettung (`loeseEmbedZiel` in
// src/main/ipc/embeds.js) und die Kachel mit Abfrage-Datei (`abfrageDatei` in
// src/main/index/dashboard-quellen.js). Bis hierher stand er zweimal, und die
// Kopie aus 4T-002510 trug eine `// OFFEN:`-Markierung, die genau das benannte.
//
// Die drei Stufen:
//   1. dokument-relativ, mit Grenzprüfung auf die Bereichs-Wurzel
//      (`resolveContainedEmbedPath`), samt Endungs-Regel der Art
//   2. Unterseiten-Schreibweise ('/' -> U+2215) im selben Ordner
//   3. Namens-Suche im Bereichs-Index; der Treffer muss dieselbe Grenze
//      einhalten wie Stufe 1, sonst wäre die Namens-Suche das Loch in der Wand
//      daneben
//
// **Verhalten byte-gleich zu beiden Vorgängern** (Entscheidung der Sitzung vom
// 2026-11-03). Die Kopie der Kachel wich an vier Stellen ab; jede ist hier eine
// benannte Angabe statt einer stillen Vereinheitlichung, damit keiner der beiden
// Aufrufer sein Verhalten ändert:
//   - `pufferText`: In Stufe 1 zählt ein ungespeicherter Stand im Puffer als
//     vorhanden (Kachel). Die Einbettung liest den Puffer erst danach über den
//     gemeldeten Pfad des Fehlschlags.
//   - `relativStetsMarkdown`: Ein relatives Unterseiten-Ziel ist stets ein
//     Markdown-Dokument; abgeschnitten wird nur `.md`, angehängt immer `.md`
//     (Kachel). Die Einbettung behält eine andere Endung des Ziels.
//   - `trefferNurMarkdown`: Ein Treffer der Namens-Suche gilt nur mit
//     Markdown-Endung, ein anderer zählt als nicht gefunden (Kachel). Die
//     Einbettung prüft ihn über die Endungs-Regel ihrer Art und meldet deren
//     Grund.
//   - `vorNamensSuche`: Anstoß vor Stufe 3 (Einbettung: Bedarf am Index
//     anmelden). Die Kachel meldet ihn schon an ihrem Kanal an.
//
// 4T-002935 (Epic 3E-000454): Eine weitere Angabe für die gemeinsame Ziel-Suche
// der Verweise; die Kachel setzt sie nicht und behält ihr Verhalten:
//   - `mehrdeutigMelden`: Treffen in Stufe 3 mehrere Dateien innerhalb der
//     Grenze, ist das Ergebnis `{ ok: false, error: 'ambiguous', kandidaten }`
//     statt still des ersten Treffers. Zeigen Pfad- und Unterseiten-Form auf
//     verschiedene Dateien, zählen beide (`konflikt` der Namens-Suche).
//
// Prozess-neutral gegenüber Electron: Index und Unterseiten-Logik kommen als
// Angaben, damit Prüffälle sie stellen können wie bei der Einbettung. Liest
// keine Datei, prüft nur ihr Vorhandensein.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { resolveContainedEmbedPath, containmentWurzel } = require('../documents/embed-path.js');
const { isInsideArea } = require('../area/area-path.js');
const {
  isAreaLinkTarget,
  EMBED_GRUND_VERKNUEPFTER_BEREICH,
} = require('../../shared/area-link-syntax.js');

const MD_ENDUNG_RE = /\.(md|markdown|mdown|mkd)$/i;

/**
 * Ohne Endung ist ein Markdown-Dokument gemeint, wie im Render-Plugin; der
 * Eltern-Verweis `..` bleibt, wie er ist, der Auflöser expandiert ihn.
 *
 * Eine Stelle für alle Kanäle, die ein Dokument über seinen Namen erreichen:
 * die Einbettung (4T-002023) und die Kachel mit Abfrage-Datei. Maßgeblich ist
 * die Regel der Einbettung; die frühere Kopie der Kachel kannte die Ausnahme
 * für `..` nicht, brauchte sie aber auch nie, weil die Kachel relative Ziele
 * vorher abzweigt (Review-Runde 1 von 3E-000402, Befund A1).
 *
 * @param {string} ziel Das geschriebene Ziel.
 * @returns {string} Das Ziel, ohne Endung mit `.md`.
 */
function mitMarkdownEndung(ziel) {
  return /\.[a-z0-9]{1,8}$/i.test(ziel) || /^\.\.\/?$/.test(ziel) ? ziel : `${ziel}.md`;
}

async function gibtEs(abs) {
  try {
    await fs.access(abs);
    return true;
  } catch {
    return false;
  }
}

// Relatives Unterseiten-Ziel ('/Name', '..') gegen den Basename des eigenen
// Dokuments; Ergebnis ist die U+2215-Form mit Endung, oder null.
function expandiereRelativ(basePath, ziel, subpages, stetsMarkdown) {
  const ownBase = path.basename(String(basePath || '')).replace(MD_ENDUNG_RE, '');
  if (stetsMarkdown) {
    const expanded = subpages.expandRelativeTarget(ownBase, ziel.replace(/\.md$/i, ''));
    return expanded ? `${expanded}.md` : null;
  }
  const extMatch = ziel.match(/\.[a-z0-9]{1,8}$/i);
  const ext = extMatch ? extMatch[0] : '';
  const noExt = ext ? ziel.slice(0, -ext.length) : ziel;
  const expanded = subpages.expandRelativeTarget(ownBase, noExt);
  return expanded ? expanded + (ext || '.md') : null;
}

/**
 * Löst ein geschriebenes Ziel über die drei Stufen auf.
 *
 * @param {object} p Parameter.
 * @param {string} p.basePath Pfad des Dokuments, in dem das Ziel steht.
 * @param {string} p.ziel Das Ziel, wie der Aufrufer es vorbereitet hat.
 * @param {string|null} p.areaRoot Bereichs-Wurzel des Fensters.
 * @param {string} [p.kind] Art für die Endungs-Regel (`md`, `image`, `pdf`, `other`).
 * @param {object} p.subpages Unterseiten-Logik (`isRelativeTarget`,
 *   `expandRelativeTarget`, `toFileBasename`).
 * @param {Function} p.resolveWikiTargetInIndex Namens-Suche im Bereichs-Index.
 * @param {Function} [p.vorNamensSuche] Anstoß vor Stufe 3.
 * @param {Function} [p.pufferText] Puffer-Stand eines Pfads oder null (Stufe 1).
 * @param {boolean} [p.relativStetsMarkdown] Siehe Kopf des Moduls.
 * @param {boolean} [p.trefferNurMarkdown] Siehe Kopf des Moduls.
 * @param {boolean} [p.mehrdeutigMelden] Siehe Kopf des Moduls.
 * @returns {Promise<{ok: true, abs: string}
 *   |{ok: false, error: string, abs?: string, indexBereit?: boolean, kandidaten?: string[]}>}
 */
async function loeseZielDreistufig(p) {
  const { basePath, areaRoot, subpages } = p;
  const kind = p.kind || 'md';
  // 4T-002092: Ein Ziel in einem verknüpften Bereich ('@kürzel:Datei') wird
  // nicht aufgelöst; der Grund reist bis zum Hinweis, ohne Pfad, damit kein
  // Aufrufer danach noch zu lesen versucht.
  if (isAreaLinkTarget(p.ziel)) return { ok: false, error: EMBED_GRUND_VERKNUEPFTER_BEREICH };
  let ziel = p.ziel;
  if (typeof ziel === 'string' && subpages.isRelativeTarget(ziel)) {
    ziel = expandiereRelativ(basePath, ziel, subpages, !!p.relativStetsMarkdown);
    if (!ziel) return { ok: false, error: 'not found' };
  }
  // B-02 (4T-000307): Grenze und Endungs-Regel, bevor irgendetwas gelesen wird —
  // ein fremdes Ziel gilt als nicht vertrauenswürdig (Entwicklungsrichtlinien,
  // Kapitel 6).
  const guard = resolveContainedEmbedPath(basePath, ziel, areaRoot, kind);
  if (!guard.ok) return { ok: false, error: guard.error };
  const abs = guard.abs;
  if ((await gibtEs(abs)) || (p.pufferText && p.pufferText(abs) !== null)) {
    return { ok: true, abs };
  }

  // Stufe 2 — deterministisch ohne Index: Unterseiten liegen konventionell im
  // Ordner des Dokuments, '/' wird zu U+2215.
  if (/[/\\]/.test(String(ziel))) {
    const translated = subpages.toFileBasename(String(ziel).replace(/\\/g, '/'));
    const g2 = resolveContainedEmbedPath(basePath, translated, areaRoot, kind);
    if (g2.ok && (await gibtEs(g2.abs))) return { ok: true, abs: g2.abs };
  }

  // Stufe 3 — Namens-Suche im Index (B-13), mit derselben Grenze wie Stufe 1.
  if (p.vorNamensSuche) p.vorNamensSuche();
  const logical = String(ziel)
    .replace(MD_ENDUNG_RE, '')
    .replace(/\\/g, '/')
    .replace(/^(\.\.?\/)+/, '');
  const idx = p.resolveWikiTargetInIndex(basePath, logical, areaRoot);
  if (idx && idx.status === 'ready' && idx.candidates.length > 0) {
    const wurzel = containmentWurzel(path.dirname(path.resolve(basePath)), areaRoot);
    // 4T-002935: Mit `mehrdeutigMelden` entscheidet die Anzeige zwischen
    // mehreren Treffern, nicht die Reihenfolge des Index.
    const liste = p.mehrdeutigMelden && idx.konflikt ? idx.konflikt : idx.candidates;
    const enthalten = liste.filter((c) => isInsideArea(wurzel, c));
    if (p.mehrdeutigMelden && enthalten.length > 1) {
      // 4T-003021: `viaAlias` sagt dem Auswahl-Fenster, ob die Treffer einen
      // Zweitnamen teilen oder einen Dateinamen; `null`, wenn es der Name ist.
      return {
        ok: false,
        error: 'ambiguous',
        kandidaten: enthalten,
        viaAlias: idx.viaAlias || null,
      };
    }
    const contained = enthalten[0];
    if (contained && p.trefferNurMarkdown) {
      if (MD_ENDUNG_RE.test(contained)) return { ok: true, abs: contained };
    } else if (contained) {
      // Die Endungs-Regel der Art gilt auch für einen Index-Treffer: Sonst
      // brächte '![[bild]]' über die Namens-Suche eine beliebige Datei ins
      // Bild-Element.
      const g3 = resolveContainedEmbedPath(
        basePath,
        path.relative(path.dirname(basePath), contained),
        areaRoot,
        kind,
      );
      if (g3.ok) return { ok: true, abs: contained };
      return { ok: false, error: g3.error };
    }
  }
  // Nichts gefunden: den dokument-relativen Pfad melden (der Fehl-Hinweis nennt
  // das geschriebene Ziel, und ein Puffer-Stand dort bleibt lesbar), dazu, ob
  // die Namens-Suche schon greifen konnte (4T-002023).
  return { ok: false, error: 'not found', abs, indexBereit: !!(idx && idx.status === 'ready') };
}

/**
 * 4T-002935 (Epic 3E-000454): Die gemeinsame Ziel-Suche der Verweise. Das
 * Öffnen per Klick in Ansicht und Editor und das Öffnen aus dem Panel
 * «Ausgehende Verweise» fragen hier, statt je eine eigene Kette aus
 * dokument-relativem Pfad, Unterseite, Index und Zweitname zu führen. Die
 * Kette ist die der Einbettung (`loeseZielDreistufig`) mit der Namens-Suche
 * samt Zweitname (`zielImIndex`) und gemeldeter Mehrdeutigkeit; so finden
 * Anstreichung, Netz, Einbettung und Öffnen dieselbe Datei.
 *
 * Zwei Arten, nach der Schreibweise des Verweises:
 *   - `name` (Wiki-Verweis `[[Ziel]]`): alle drei Stufen. Ohne Endung ist ein
 *     Markdown-Dokument gemeint; ein Bild oder eine Anlage zählt mit, weil das
 *     Ziel eines Wiki-Verweises jede Datei sein darf.
 *   - `pfad` (Markdown-Verweis `[x](ziel)`): allein der dokument-relative
 *     Pfad. Ein Markdown-Verweis nennt einen Ort und keinen Namen; er sucht
 *     weder im Index noch über Zweitnamen, wie bisher.
 *
 * Grenze: dieselbe wie bei Einbettung und Anlage (`containmentWurzel`), also
 * die Bereichs-Wurzel des Fensters, wenn sie den Ordner des Dokuments enthält,
 * sonst der Ordner des Dokuments samt Unterordnern (Entwicklungsrichtlinien,
 * Kapitel 6). Das Öffnen hatte ohne Bereich vorher keine Grenze; ein Verweis
 * nach oben, auf ein anderes Laufwerk oder eine Freigabe öffnet ohne Bereich
 * seither nicht mehr (Antwort 5 der Steuerung vom 2026-11-27, Option A). Die
 * Grenzprüfung steht vor jedem Zugriff, auch vor der Prüfung auf Vorhandensein,
 * damit eine Freigabe-Adresse keine Verbindung zum fremden Rechner auslöst.
 * Liegt ein Ziel außerhalb und gilt der Ordner des Dokuments als Grenze, heißt
 * der Grund `outside document folder`; das Fenster nennt dann den Ausweg über
 * einen geöffneten Bereich.
 *
 * @param {object} p Parameter.
 * @param {string} p.basePath Dokument, in dem der Verweis steht.
 * @param {string} p.ziel Geschriebenes Ziel ohne Anker.
 * @param {'name'|'pfad'} p.art Schreibweise des Verweises.
 * @param {string|null} p.areaRoot Bereichs-Wurzel des Fensters.
 * @param {object} p.subpages Unterseiten-Logik wie bei `loeseZielDreistufig`.
 * @param {Function} p.zielImIndex Namens-Suche mit Zweitname (resolve.js).
 * @param {Function} [p.vorNamensSuche] Anstoß vor der Namens-Suche.
 * @returns {Promise<{ok: true, path: string, markdown: boolean}
 *   |{ok: false, error: string, kandidaten?: string[], viaAlias?: string|null}>}
 */
async function sucheVerweisZiel(p) {
  const { basePath, ziel, areaRoot } = p;
  if (typeof basePath !== 'string' || !basePath || typeof ziel !== 'string' || !ziel) {
    return { ok: false, error: 'missing params' };
  }
  // Die Grenze bildet `containmentWurzel` aus der Bereichs-Wurzel; enthält sie
  // den Ordner des Dokuments nicht oder fehlt sie, gilt der Ordner des Dokuments.
  const bereichGilt = !!areaRoot && isInsideArea(areaRoot, path.dirname(basePath));
  const grund = (error) =>
    error === 'outside area root' && !bereichGilt ? 'outside document folder' : error;
  const gefunden = (abs) => ({ ok: true, path: abs, markdown: MD_ENDUNG_RE.test(abs) });
  if (p.art === 'pfad') {
    const guard = resolveContainedEmbedPath(basePath, ziel, areaRoot, 'other');
    if (!guard.ok) return { ok: false, error: grund(guard.error) };
    return (await gibtEs(guard.abs)) ? gefunden(guard.abs) : { ok: false, error: 'not found' };
  }
  const r = await loeseZielDreistufig({
    basePath,
    ziel: mitMarkdownEndung(ziel),
    areaRoot,
    kind: 'other',
    subpages: p.subpages,
    resolveWikiTargetInIndex: p.zielImIndex,
    vorNamensSuche: p.vorNamensSuche,
    mehrdeutigMelden: true,
  });
  if (r.ok) return gefunden(r.abs);
  if (r.error === 'ambiguous') {
    return { ok: false, error: r.error, kandidaten: r.kandidaten, viaAlias: r.viaAlias };
  }
  return { ok: false, error: grund(r.error) };
}

module.exports = { loeseZielDreistufig, mitMarkdownEndung, sucheVerweisZiel };
