// 4T-002503 (Epic 3E-000403): Kopf-Block-Anteil des Umschreibe-Kerns beim
// Umbenennen (src/shared/link-rewrite.js). Wiki-Verweise in Zeichenketten-Werten
// der obersten Ebene und in Zeichenketten-Eintraegen von Listen der obersten
// Ebene ziehen nach wie im Koerper; welche Stellen das sind, sagt
// `kopfVerweisFunde` aus link-scan.js, dieselbe Regel wie im Bereichs-Index und
// im Bedienfeld der ausgehenden Verweise.
//
// **Warum ein eigenes Modul.** Schnitt nach Fachlichkeit, ausgeloest vom
// Zeilen-Budget des Kerns: Hier steht, was allein der Kopf-Block braucht (das
// YAML lesen, die Scan-Zeilen bauen, den neuen Namen in der Schreibweise seines
// YAML-Skalars einsetzen). Der Koerper-Scan und die Ziel-Erkennung
// (collectWikiRewrites) bleiben in link-rewrite.js; der Kern ruft sie und reicht
// ihre Treffer herein, damit kein Ring-Bezug zwischen beiden Modulen entsteht.
//
// Rein string-basiert und Electron-frei wie der Kern; das YAML liest js-yaml
// (wie src/shared/markdown/frontmatter.js) mit demselben Schema wie der Index.
'use strict';

const yaml = require('js-yaml');

const { kopfVerweisFunde, maskInlineCode } = require('./markdown/link-scan.js');

// --- Verweise im Kopf-Block (4T-002503, Epic 3E-000403) --------------------

// Die Scan-Zeilen der Kopf-Block-Verweise: Map 0-basierter Zeilen-Index ->
// { zeile, spannen }. `zeile` ist die Scan-Zeile, `spannen` sind die Stellen
// der Verweise mit den Anfuehrungszeichen ihres YAML-Skalars ({ von, bis,
// quote }), fuer die Maskierung des eingesetzten Namens (yamlMaskiert).
// Eine Scan-Zeile ist so lang wie die Roh-Zeile und traegt an der
// Stelle jedes Verweises den Match-Text aus `kopfVerweisFunde` (inline-code-
// maskiert wie im Index), sonst Leerzeichen. `collectWikiRewrites` matcht auf
// ihr und ersetzt an denselben Offsets in der Roh-Zeile — wie bei den
// Text-Zellen einer Datentabelle. Alles ausser den Verweisen eines Werts der
// obersten Ebene, also Schluessel, Anfuehrungszeichen, Kommentare und Werte
// verschachtelter Strukturen, bleibt damit ausser Reichweite.
//
// Ein Kopf-Block, den yaml.load nicht liest, wird nicht umgeschrieben: Der
// Index erfasst aus ihm ebenfalls keine Verweise, und die Nachfuehrung haelt
// sich an dasselbe Bild. Das ist kein Fehlerfall des Umbenennens; der Koerper
// derselben Datei zieht unveraendert nach.
//
// 4T-003243: Ergebnis ist { scan, ohneStelle, daten, unlesbar }: die Map, die
// Funde ohne woertliche Stelle, das gelesene Objekt und ob das YAML ungueltig
// ist.
function kopfScanZeilen(zeilenTexte, fmStart) {
  const scan = new Map();
  const ohneStelle = [];
  // kein Kopf-Block oder ein leerer
  if (fmStart <= 2) return { scan, ohneStelle, daten: null, unlesbar: false };
  let daten;
  try {
    daten = leseKopf(zeilenTexte, fmStart);
  } catch {
    return { scan, ohneStelle, daten: null, unlesbar: true }; // siehe oben
  }
  for (const fund of kopfVerweisFunde(daten, zeilenTexte, fmStart)) {
    // Nur woertlich gefundene Stellen sind byte-genau ersetzbar; ein Verweis
    // hinter einer YAML-Escape-Folge bleibt stehen.
    if (fund.spalte < 0) {
      ohneStelle.push(fund);
      continue;
    }
    const roh = zeilenTexte[fund.zeilenIndex];
    const bisher = scan.get(fund.zeilenIndex) || {
      zeile: ' '.repeat(roh.length),
      spannen: [],
    };
    bisher.zeile =
      bisher.zeile.slice(0, fund.spalte) +
      fund.match[0] +
      bisher.zeile.slice(fund.spalte + fund.text.length);
    bisher.spannen.push({
      von: fund.spalte,
      bis: fund.spalte + fund.text.length,
      quote: fund.quote,
      block: fund.block,
      flow: fund.flow,
      skalar: fund.skalar,
      fund,
    });
    scan.set(fund.zeilenIndex, bisher);
  }
  return { scan, ohneStelle, daten, unlesbar: false };
}

function leseKopf(zeilenTexte, fmStart) {
  return yaml.load(zeilenTexte.slice(1, fmStart - 1).join('\n'), { schema: yaml.JSON_SCHEMA });
}

// 4T-002503 (Befund B2 des Reviews): Der neue Name steht nach dem Ersetzen im
// YAML-Skalar des Verweises und muss dessen Schreibweise folgen, sonst entsteht
// ungueltiges YAML: in einfachen Anfuehrungszeichen `'` -> `''`, in doppelten
// `\` -> `\\` und `"` -> `\"`. Ein Skalar ohne Anfuehrungszeichen bekommt den
// Namen unveraendert. `hits` zeigen den eingesetzten Text, also maskiert.
function yamlMaskiert(f, spanne) {
  if (!spanne || !spanne.quote) return f;
  const replacement =
    spanne.quote === "'"
      ? f.replacement.replace(/'/g, "''")
      : f.replacement.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return replacement === f.replacement ? f : { ...f, replacement };
}

// 4T-002503 (Befund C3 des Reviews): In einem Skalar ohne Anfuehrungszeichen
// (ausserhalb eines Block-Skalars) macht ein neuer Name mit `: ` oder ` #` das
// YAML ungueltig oder schneidet den Wert ab, in einer Flow-Sammlung ebenso ein
// Name mit `,`, `[`, `]`, `{` oder `}`. Dann wird der ganze Skalar in doppelte
// Anfuehrungszeichen gefasst. Der Wert-Anfang aendert sich beim Umbenennen nie
// (ein Wert, der mit `[[` beginnt, ist in YAML eine Liste und wird nicht
// erfasst), deshalb gibt es keinen weiteren Anlass.
function brauchtAnfuehrung(name, flow) {
  return /:\s|\s#/.test(name) || (flow && /[,[\]{}]/.test(name));
}

// 4T-002503: Die Ersetzungen einer Kopf-Block-Zeile. `treffer` sind die
// Wiki-Ersetzungen, die collectWikiRewrites in link-rewrite.js auf der
// Scan-Zeile (`kopf.zeile`) gefunden hat. Jeder Treffer folgt der
// Schreibweise seines Skalars (yamlMaskiert). Braucht ein Treffer in einem
// Skalar ohne Anfuehrungszeichen das Einfassen (brauchtAnfuehrung), wird der
// Skalar als Ganzes ersetzt: sein Text mit allen Ersetzungen darin, mit `\` und
// `"` maskiert, in doppelten Anfuehrungszeichen. Ist seine Spanne nicht sicher
// bekannt (mehrzeiliger Skalar), bleibt der Verweis stehen, statt das YAML zu
// beschaedigen. 4T-003243: Ergebnis ist { ersetzungen, angewandt, unsicher };
// `angewandt` und `unsicher` sind Paare { f, spanne } der Treffer, die in den
// Ersetzungen stecken bzw. stehen bleiben.
function kopfErsetzungen(line, kopf, treffer) {
  const roh = treffer.map((f) => ({
    f,
    spanne: kopf.spannen.find((s) => f.spanStart >= s.von && f.spanStart < s.bis) || null,
  }));
  const einfassen = new Map(); // Anfangs-Spalte des Skalars -> Spanne des Skalars
  const unsicher = []; // Treffer, die ohne sicheres Einfassen stehen bleiben
  const angewandt = [];
  for (const paar of roh) {
    const { f, spanne } = paar;
    angewandt.push(paar);
    if (!spanne || spanne.quote || spanne.block) continue;
    if (!brauchtAnfuehrung(f.replacement, spanne.flow)) continue;
    if (spanne.skalar) einfassen.set(spanne.skalar.von, spanne.skalar);
    else unsicher.push(angewandt.pop());
  }
  const out = [];
  const teile = new Map(); // Anfangs-Spalte des Skalars -> Treffer darin
  for (const { f, spanne } of angewandt) {
    const skalar = spanne && spanne.skalar;
    if (skalar && einfassen.has(skalar.von)) {
      if (!teile.has(skalar.von)) teile.set(skalar.von, []);
      teile.get(skalar.von).push(f);
    } else {
      out.push(yamlMaskiert(f, spanne));
    }
  }
  for (const [von, skalar] of einfassen) {
    const darin = (teile.get(von) || []).sort((a, b) => a.spanStart - b.spanStart);
    let text = '';
    let pos = skalar.von;
    for (const f of darin) {
      text += line.slice(pos, f.spanStart) + f.replacement;
      pos = f.spanStart + f.spanLen;
    }
    text += line.slice(pos, skalar.bis);
    out.push({
      spanStart: skalar.von,
      spanLen: skalar.bis - skalar.von,
      replacement: '"' + text.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"',
      typ: 'wiki',
      fullText: line.slice(skalar.von, skalar.bis),
      fullStart: skalar.von,
    });
  }
  return { ersetzungen: out, angewandt, unsicher };
}

// --- Nachzug mit Auslassungen und Probe (4T-003243, Epic 3E-000499) ----------

// Ein Treffer, der denselben Text ergibt (Verschieben ohne neuen Namen), laesst
// nichts stehen und zaehlt nicht als Auslassung.
function aendert(f, zeile) {
  return zeile.slice(f.spanStart, f.spanStart + f.spanLen) !== f.replacement;
}

// Der Nachzug im Kopf-Block. `sammle(zeile, maskiert)` sind die
// Wiki-Ersetzungen des Kerns fuer eine Zeile (collectWikiRewrites). Ergebnis:
//   - `jeZeile`: Map Zeilen-Index -> Ersetzungen dieser Zeile,
//   - `ausgelassen`: die gemeinten Verweise, die stehen bleiben, je
//     { zeile (1-basiert), verweis, grund }.
// Ersetzt wird eine Stelle nur, wenn ihr Verweis woertlich im Text steht, die
// Schreibweise ihres Skalars feststeht und der umgeschriebene Kopf-Block die
// Ruecklese-Probe besteht. Gruende: `nichtWoertlich` (YAML-Escape-Folge, Alias),
// `mehrzeilig` (Einfassen noetig, Ende des Werts nicht sicher bekannt),
// `unlesbar` (ungueltiges YAML), `probe` (Probe nicht bestanden; dann bleibt der
// ganze Kopf-Block stehen).
function kopfNachzug(zeilenTexte, fmStart, sammle) {
  const jeZeile = new Map();
  const ausgelassen = [];
  const { scan, ohneStelle, daten, unlesbar } = kopfScanZeilen(zeilenTexte, fmStart);
  if (unlesbar) {
    for (let z = 1; z < fmStart - 1; z++) {
      const line = zeilenTexte[z];
      if (/^\s*#/.test(line)) continue; // Kommentar-Zeile
      for (const f of sammle(line, maskInlineCode(line))) {
        if (!aendert(f, line)) continue;
        ausgelassen.push({
          zeile: z + 1,
          verweis: f.fullText.replace(/^!/, ''),
          grund: 'unlesbar',
        });
      }
    }
    return { jeZeile, ausgelassen };
  }
  const angewandt = []; // { fund, von, laenge, neu }: Ersetzung im gelesenen Wert
  const offen = []; // dieselbe Form, dazu `grund`
  const imWert = (f, fund, anfang) => ({
    fund,
    von: fund.match.index + f.spanStart - anfang,
    laenge: f.spanLen,
    neu: f.replacement,
  });
  for (const fund of ohneStelle) {
    for (const f of sammle(fund.text, fund.match[0])) {
      if (aendert(f, fund.text)) offen.push({ ...imWert(f, fund, 0), grund: 'nichtWoertlich' });
    }
  }
  for (const [z, kopf] of scan) {
    const line = zeilenTexte[z];
    const teil = kopfErsetzungen(line, kopf, sammle(line, kopf.zeile));
    if (teil.ersetzungen.length) jeZeile.set(z, teil.ersetzungen);
    for (const { f, spanne } of teil.angewandt) {
      if (spanne) angewandt.push(imWert(f, spanne.fund, spanne.von));
    }
    for (const { f, spanne } of teil.unsicher) {
      offen.push({ ...imWert(f, spanne.fund, spanne.von), grund: 'mehrzeilig' });
    }
  }
  let stehen = offen;
  if (jeZeile.size > 0) {
    const neueZeilen = zeilenTexte.slice(0, fmStart);
    for (const [z, ersetzungen] of jeZeile) neueZeilen[z] = setzeEin(neueZeilen[z], ersetzungen);
    const probe = kopfProbe(daten, neueZeilen, fmStart, angewandt, offen);
    if (probe.ok) stehen = offen.filter((o) => !probe.mitgezogen.has(o));
    else {
      jeZeile.clear();
      stehen = offen.concat(angewandt.map((a) => ({ ...a, grund: 'probe' })));
    }
  }
  for (const { fund, grund } of stehen) {
    ausgelassen.push({ zeile: fund.zeilenIndex + 1, verweis: fund.text, grund });
  }
  ausgelassen.sort((a, b) => a.zeile - b.zeile);
  return { jeZeile, ausgelassen };
}

// Die Ersetzungen { spanStart, spanLen, replacement } in `text` einsetzen, von
// hinten nach vorn, damit die Offsets stehen bleiben.
function setzeEin(text, ersetzungen) {
  let out = text;
  for (const e of [...ersetzungen].sort((a, b) => b.spanStart - a.spanStart)) {
    out = out.slice(0, e.spanStart) + e.replacement + out.slice(e.spanStart + e.spanLen);
  }
  return out;
}

// Die Ruecklese-Probe: Der umgeschriebene Kopf-Block muss sich lesen lassen und
// genau die alten Daten ergeben, mit den Ersetzungen `angewandt` in ihren Werten.
// Eine Stelle aus `offen` darf dabei mitgezogen sein: Ein Alias (`*x`) steht
// nicht woertlich da, folgt aber dem Wert seines Ankers; solche Stellen nennt
// `mitgezogen`, sie sind nicht ausgelassen.
function kopfProbe(daten, neueZeilen, fmStart, angewandt, offen) {
  const mitgezogen = new Set();
  const nein = { ok: false, mitgezogen };
  let neu;
  try {
    neu = leseKopf(neueZeilen, fmStart);
  } catch {
    return nein;
  }
  if (!neu || typeof neu !== 'object' || Array.isArray(neu)) return nein;
  const schluessel = Object.keys(daten);
  if (Object.keys(neu).length !== schluessel.length) return nein;
  const gesehen = new Map();
  const wertPasst = (key, eintrag, alt, neuerWert) => {
    if (typeof alt !== 'string') return gleich(alt, neuerWert, gesehen);
    const hier = (e) => e.fund.schluessel === key && e.fund.eintrag === eintrag;
    const mit = (liste) =>
      setzeEin(
        alt,
        liste.map((e) => ({ spanStart: e.von, spanLen: e.laenge, replacement: e.neu })),
      );
    const fest = angewandt.filter(hier);
    if (neuerWert === mit(fest)) return true;
    const folgt = offen.filter(hier);
    if (folgt.length === 0 || neuerWert !== mit(fest.concat(folgt))) return false;
    for (const o of folgt) mitgezogen.add(o);
    return true;
  };
  for (const key of schluessel) {
    if (!Object.prototype.hasOwnProperty.call(neu, key)) return nein;
    const alt = daten[key];
    const jetzt = neu[key];
    if (Array.isArray(alt)) {
      if (!Array.isArray(jetzt) || jetzt.length !== alt.length) return nein;
      if (!alt.every((wert, i) => wertPasst(key, i, wert, jetzt[i]))) return nein;
    } else if (!wertPasst(key, null, alt, jetzt)) return nein;
  }
  return { ok: true, mitgezogen };
}

// Tiefer Vergleich zweier gelesener YAML-Werte. `gesehen` haelt verglichene
// Paare fest: Aliase teilen sich dasselbe Objekt, ohne den Merker wuechse der
// Vergleich bei verschachtelten Aliasen ueber alle Grenzen.
function gleich(a, b, gesehen) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (gesehen.has(a)) return gesehen.get(a) === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (Object.keys(b).length !== keys.length) return false;
  gesehen.set(a, b);
  return keys.every(
    (k) => Object.prototype.hasOwnProperty.call(b, k) && gleich(a[k], b[k], gesehen),
  );
}

module.exports = { kopfNachzug, kopfProbe };
