// 4T-002535 (Epic 3E-000267, F5 A, F6 A, S5): Die Text-Arbeit des Umbenennens
// eines Feldes, als reine Funktionen ohne Dateizugriff.
//
// **Die eigene Definition** (S5). Umbenannt werden der Name des Feld-Eintrags,
// der Schlüssel `key`, die Anzeige-Form `display`, die Namen in den Ausdrücken
// der Datensatz-Regeln `checks`, der Bearbeitbarkeit `editable` der Tabelle und
// `editable` jedes Feldes. In einem Ausdruck wird allein ein Feld-Bezug
// umgeschrieben, den der Parser der Abfrage-Sprache als solchen liest
// (`feldBezuegeDesAusdrucks`), nie ein gleichlautendes Wort in einer
// Zeichenkette. Geändert wird zeilenweise, wie beim Hinzufügen
// (`schema-auftrag-plan.js`): Kommentare, Anführungszeichen und Einrückung
// bleiben, jede Zeile behält ihre Lage, und die Zahl der Zeilen ändert sich nicht.
//
// **Die Gegenprobe trägt die Sicherheit.** Zuerst entsteht der erwartete
// Behälter `db-table` als Wert (der gelesene, mit dem neuen Namen an genau den
// Stellen oben), danach der Text; der Parser des Dateikopfs muss aus dem neuen
// Text genau diesen Behälter und alle übrigen Angaben unverändert lesen. Trifft
// der zeilenweise Weg eine Stelle nicht sicher (Regel über mehrere Zeilen, mit
// Escape-Zeichen in doppelten Anführungszeichen), wird nicht geraten, sondern
// abgewiesen.
//
// **Die Stellen fremder Dateien** (F5 A) liefert der Nachweis je Feld
// (`verwendung-feld.js`) mit Zeile, Spalte, Länge und geschriebenem Text;
// `schreibeStellenUm` schreibt allein dort um, von hinten nach vorn, und weist
// ab, wenn an einer Stelle nicht mehr der erwartete Text steht.
'use strict';

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { DB_TABLE_KEY } = require('../../shared/database/behaelter.js');
const { ROLLEN, feldBezuegeDesAusdrucks } = require('../../shared/database/feld-stellen.js');

const UMBENENNEN_CODES = Object.freeze({
  nichtZeilenweise: 'schemaDefinitionNichtZeilenweise',
  nameNichtLesbar: 'schemaNameNichtLesbar',
  stelleVeraendert: 'schemaFundstelleVeraendert',
});

function abgewiesen(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

function ohneWagen(zeile) {
  return zeile.endsWith('\r') ? zeile.slice(0, -1) : zeile;
}

function ohneBom(zeile) {
  return zeile.charCodeAt(0) === 0xfeff ? zeile.slice(1) : zeile;
}

function tiefe(zeile) {
  return ohneWagen(zeile).match(/^[ \t]*/)[0].length;
}

// Ein YAML-Skalar, der ohne Anführungszeichen genau diesen Text ergibt, sonst in
// doppelten Anführungszeichen nach JSON, das gültiges YAML ist.
const RESERVIERT = /^(true|false|yes|no|on|off|null|y|n|~)$/i;
function yamlText(text) {
  const s = String(text);
  if (/^[A-Za-z_][A-Za-z0-9_ .-]*$/.test(s) && !/\s$/.test(s) && !RESERVIERT.test(s)) return s;
  return JSON.stringify(s);
}

/**
 * Liest die Abfrage-Sprache einen Namen als genau einen Feld-Bezug? Nur dann
 * darf er in einem Ausdruck an die Stelle des alten treten.
 *
 * @param {string} name
 * @returns {boolean}
 */
function nameLesbar(name) {
  const gelesen = typeof name === 'string' && name !== '' ? feldBezuegeDesAusdrucks(name) : null;
  if (!gelesen || gelesen.bezuege.length !== 1) return false;
  const b = gelesen.bezuege[0];
  return b.pos === 0 && b.name === name && b.rolle === ROLLEN.ausdruck;
}

// --- Der erwartete Behälter -------------------------------------------------------------

// Ein Ausdruck mit dem neuen Namen an jedem Feld-Bezug auf den alten.
function ausdruckNeu(quelle, alt, neu) {
  const gelesen = typeof quelle === 'string' ? feldBezuegeDesAusdrucks(quelle) : null;
  if (!gelesen) return { text: quelle, zahl: 0 };
  const treffer = gelesen.bezuege
    .filter((b) => b.name.toLowerCase() === alt)
    .sort((a, b) => b.pos - a.pos);
  let text = quelle;
  for (const b of treffer) text = text.slice(0, b.pos) + neu + text.slice(b.pos + b.laenge);
  return { text, zahl: treffer.length };
}

// Eine Regel als Text oder als Objekt mit `rule`.
function regelNeu(regel, alt, neu, zaehler) {
  if (typeof regel === 'string') {
    const r = ausdruckNeu(regel, alt, neu);
    zaehler.ausdruecke += r.zahl;
    return r.text;
  }
  if (regel && typeof regel === 'object' && !Array.isArray(regel) && typeof regel.rule === 'string')
    return { ...regel, rule: regelNeu(regel.rule, alt, neu, zaehler) };
  return regel;
}

const gleich = (wert, alt) => typeof wert === 'string' && wert.trim().toLowerCase() === alt;

function erwarteterBehaelter(roh, alt, neu, zaehler) {
  const b = JSON.parse(JSON.stringify(roh));
  if (Array.isArray(b.fields))
    b.fields = b.fields.map((f) => {
      if (!f || typeof f !== 'object' || Array.isArray(f)) return f;
      const e = gleich(f.name, alt) ? { ...f, name: neu } : { ...f };
      if (e.editable !== undefined) e.editable = regelNeu(e.editable, alt, neu, zaehler);
      return e;
    });
  if (Array.isArray(b.key)) b.key = b.key.map((k) => (gleich(k, alt) ? neu : k));
  else if (gleich(b.key, alt)) b.key = neu;
  if (gleich(b.display, alt)) b.display = neu;
  if (Array.isArray(b.checks)) b.checks = b.checks.map((r) => regelNeu(r, alt, neu, zaehler));
  if (b.editable !== undefined) b.editable = regelNeu(b.editable, alt, neu, zaehler);
  return b;
}

// --- Zeilen des Dateikopfs ---------------------------------------------------------------

// Das Ende eines Skalars in Anführungszeichen ab `i`, hinter dem schließenden
// Zeichen; -1 ohne schließendes Zeichen in dieser Zeile.
function quoteEnde(zeile, i) {
  const q = zeile[i];
  for (let k = i + 1; k < zeile.length; k++) {
    if (q === '"' && zeile[k] === '\\') k += 1;
    else if (q === "'" && zeile[k] === q && zeile[k + 1] === q) k += 1;
    else if (zeile[k] === q) return k + 1;
  }
  return -1;
}

// Der Text eines Skalars in Anführungszeichen; null, wenn er nicht sicher lesbar ist.
function quoteText(geschrieben) {
  if (geschrieben[0] === "'") return geschrieben.slice(1, -1).replace(/''/g, "'");
  try {
    return JSON.parse(geschrieben);
  } catch {
    return null;
  }
}

// Beginnt an `i` ein Kommentar?
const istKommentar = (zeile, i) => zeile[i] === '#' && (i === 0 || /\s/.test(zeile[i - 1]));

/**
 * Ersetzt in `zeile` ab `ab` jeden **ganzen** Skalar, der den alten Namen trägt,
 * durch den neuen (4T-003235). Ein Name darf Leerzeichen tragen; was ihn beendet,
 * hängt deshalb am Ort: innerhalb einer Liste in eckigen Klammern auch Komma und
 * Klammer, sonst allein ein Kommentar oder das Zeilenende. Anführungszeichen
 * bleiben stehen, der neue Name wird darin maskiert.
 *
 * @param {string} zeile
 * @param {number} ab Erste Stelle des Werts.
 * @param {string} alt Alter Name in Kleinschreibung.
 * @param {string} neu Neuer Name.
 * @param {boolean} inListe Beginnt die Zeile innerhalb einer eckigen Klammer?
 * @returns {{zeile: string, inListe: boolean}} `inListe` gilt am Ende der Zeile.
 */
function ersetzeSkalare(zeile, ab, alt, neu, inListe = false) {
  let aus = zeile.slice(0, ab);
  let liste = inListe;
  let i = ab;
  while (i < zeile.length) {
    const c = zeile[i];
    if (istKommentar(zeile, i)) break;
    const strich = liste ? null : /^-\s+/.exec(zeile.slice(i));
    if (strich && aus.trim() === '') {
      aus += strich[0];
      i += strich[0].length;
    } else if (/\s/.test(c) || (liste && /[[\],]/.test(c)) || (!liste && c === '[')) {
      if (c === '[') liste = true;
      else if (c === ']') liste = false;
      aus += c;
      i += 1;
    } else if (c === '"' || c === "'") {
      const ende = quoteEnde(zeile, i);
      if (ende < 0) break;
      const gelesen = quoteText(zeile.slice(i, ende)); // null: nicht lesbar, trifft nie
      const trifft = gelesen !== null && String(gelesen).toLowerCase() === alt;
      const maskiert = c === '"' ? JSON.stringify(neu) : `'${neu.replace(/'/g, "''")}'`;
      aus += trifft ? maskiert : zeile.slice(i, ende);
      i = ende;
    } else {
      let ende = i + 1;
      while (ende < zeile.length && !(liste && /[[\],]/.test(zeile[ende]))) {
        if (istKommentar(zeile, ende)) break;
        ende += 1;
      }
      const roh = zeile.slice(i, ende);
      const name = roh.trimEnd();
      aus += (name.toLowerCase() === alt ? yamlText(neu) : name) + roh.slice(name.length);
      i = ende;
    }
  }
  return { zeile: aus + zeile.slice(i), inListe: liste };
}

// Die Kind-Angaben eines Bereichs auf gleicher Tiefe, je mit ihren Zeilen
// (`bis` ausschließlich). Eine Angabe umfasst tiefer eingerückte Zeilen, Leerzeilen
// und, wenn ihre Zeile keinen Wert trägt, die Striche einer Liste auf gleicher Tiefe.
function angabenIn(zeilen, von, bis) {
  const angaben = [];
  let t = null;
  for (let i = von; i < bis; i++) {
    const z = ohneWagen(zeilen[i]);
    if (z.trim() === '' || z.trim().startsWith('#')) continue;
    if (t === null) t = tiefe(z);
    if (tiefe(z) !== t) continue;
    const m = /^\s*(-\s+)?([A-Za-z_][\w-]*)\s*:(\s|$)/.exec(z);
    if (!m) continue;
    const ohneWert = z.slice(m[0].length).trim() === '' || z.slice(m[0].length).trim()[0] === '#';
    let ende = i + 1;
    for (let j = i + 1; j < bis; j++) {
      const w = ohneWagen(zeilen[j]);
      if (w.trim() === '') continue;
      if (tiefe(w) > t || (ohneWert && tiefe(w) === t && /^\s*-(\s|$)/.test(w))) ende = j + 1;
      else break;
    }
    angaben.push({ name: m[2], von: i, bis: ende, wertAb: m[0].length - m[3].length });
  }
  return angaben;
}

// Die Zeilen des Behälters `db-table` im Dateikopf.
function behaelterBereich(zeilen) {
  if (zeilen.length === 0 || ohneBom(ohneWagen(zeilen[0])) !== '---') return null;
  let ende = -1;
  for (let i = 1; i < zeilen.length; i++)
    if (ohneWagen(zeilen[i]) === '---') {
      ende = i;
      break;
    }
  if (ende < 0) return null;
  const start = zeilen.findIndex(
    (z, i) => i > 0 && i < ende && /^db-table:\s*(#.*)?$/.test(ohneWagen(z)),
  );
  if (start < 0) return null;
  let bis = ende;
  for (let i = start + 1; i < ende; i++) {
    const z = ohneWagen(zeilen[i]);
    if (z.trim() !== '' && !/^[ \t]/.test(z)) {
      bis = i;
      break;
    }
  }
  return { von: start + 1, bis };
}

// Ersetzt in den Zeilen eines Bereichs je Zeile den längsten alten Regel-Text,
// der darin steht, durch seinen neuen.
function ersetzeRegeln(zeilen, von, bis, paare) {
  const sortiert = paare.filter(([a, n]) => a !== n).sort((x, y) => y[0].length - x[0].length);
  for (let i = von; i < bis; i++) {
    const paar = sortiert.find(([a]) => zeilen[i].includes(a));
    if (paar) zeilen[i] = zeilen[i].replace(paar[0], () => paar[1]);
  }
}

// Paare alter und neuer Regel-Texte einer Angabe.
function regelPaare(roh, neu) {
  const paare = [];
  const aufnehmen = (a, n) => {
    const at = typeof a === 'string' ? a : a && typeof a.rule === 'string' ? a.rule : null;
    const nt = typeof n === 'string' ? n : n && typeof n.rule === 'string' ? n.rule : null;
    if (at !== null && nt !== null) paare.push([at, nt]);
  };
  if (Array.isArray(roh)) roh.forEach((r, i) => aufnehmen(r, neu[i]));
  else aufnehmen(roh, neu);
  return paare;
}

// In der Feld-Liste: die Zeilen `name:` jedes Eintrags und die Angaben
// `editable:` samt ihren tiefer eingerückten Fortsetzungs-Zeilen.
function felderUmbenennen(zeilen, angabe, roh, erwartet, alt, neu) {
  const felder = Array.isArray(roh.fields) ? roh.fields : [];
  const paare = felder.flatMap((f, i) =>
    f && typeof f === 'object' && f.editable !== undefined
      ? regelPaare(f.editable, erwartet.fields[i].editable)
      : [],
  );
  for (let i = angabe.von + 1; i < angabe.bis; i++) {
    const z = ohneWagen(zeilen[i]);
    const name = /^(\s*(?:-\s+)?)name\s*:(\s?)/.exec(z);
    if (name)
      zeilen[i] = ersetzeSkalare(zeilen[i], name[0].length - name[2].length, alt, neu).zeile;
    const bedingung = paare.length > 0 ? /^(\s*(?:-\s+)?)editable\s*:/.exec(z) : null;
    if (!bedingung) continue;
    let ende = i + 1;
    while (
      ende < angabe.bis &&
      (ohneWagen(zeilen[ende]).trim() === '' || tiefe(zeilen[ende]) > bedingung[1].length)
    )
      ende += 1;
    ersetzeRegeln(zeilen, i, ende, paare);
  }
}

/**
 * Benennt ein Feld in der Definition einer Tabellen-Datei um.
 *
 * @param {string} text Text der Tabellen-Datei.
 * @param {string} alterName Der bisherige Name (ohne Rücksicht auf die Schreibung).
 * @param {string} neuerName Der neue Name, wie eingegeben.
 * @returns {{ok: true, text: string, ausdruecke: number}|{ok: false, code: string}}
 *   `ausdruecke` zählt die umgeschriebenen Feld-Bezüge in Regeln.
 */
function benenneDefinitionUm(text, alterName, neuerName) {
  const alt = String(alterName).trim().toLowerCase();
  const neu = String(neuerName);
  const fm = extractFrontmatter(String(text));
  const roh = fm.data && fm.data[DB_TABLE_KEY];
  if (!roh || typeof roh !== 'object' || Array.isArray(roh))
    return abgewiesen(UMBENENNEN_CODES.nichtZeilenweise);
  const zaehler = { ausdruecke: 0 };
  const erwartet = erwarteterBehaelter(roh, alt, neu, zaehler);
  if (zaehler.ausdruecke > 0 && !nameLesbar(neu))
    return abgewiesen(UMBENENNEN_CODES.nameNichtLesbar, { feld: neu });

  const zeilen = String(text).split('\n');
  const bereich = behaelterBereich(zeilen);
  if (!bereich) return abgewiesen(UMBENENNEN_CODES.nichtZeilenweise);
  for (const angabe of angabenIn(zeilen, bereich.von, bereich.bis)) {
    if (angabe.name === 'key' || angabe.name === 'display') {
      let inListe = false;
      for (let i = angabe.von; i < angabe.bis; i++) {
        const ab = i === angabe.von ? angabe.wertAb : 0;
        ({ zeile: zeilen[i], inListe } = ersetzeSkalare(zeilen[i], ab, alt, neu, inListe));
      }
    } else if (angabe.name === 'checks' || angabe.name === 'editable') {
      ersetzeRegeln(
        zeilen,
        angabe.von,
        angabe.bis,
        regelPaare(roh[angabe.name], erwartet[angabe.name]),
      );
    } else if (angabe.name === 'fields') {
      felderUmbenennen(zeilen, angabe, roh, erwartet, alt, neu);
    }
  }
  const ergebnis = zeilen.join('\n');

  // Die Gegenprobe: genau der erwartete Behälter, alle übrigen Angaben unverändert.
  const gelesen = extractFrontmatter(ergebnis);
  if (gelesen.parseError || !gelesen.data) return abgewiesen(UMBENENNEN_CODES.nichtZeilenweise);
  const { [DB_TABLE_KEY]: neuerBehaelter, ...rest } = gelesen.data;
  const { [DB_TABLE_KEY]: _alt, ...restVorher } = fm.data;
  if (
    JSON.stringify(neuerBehaelter) !== JSON.stringify(erwartet) ||
    JSON.stringify(rest) !== JSON.stringify(restVorher) ||
    gelesen.body !== fm.body
  )
    return abgewiesen(UMBENENNEN_CODES.nichtZeilenweise);
  return { ok: true, text: ergebnis, ausdruecke: zaehler.ausdruecke };
}

/**
 * Schreibt einen Text an den gelieferten Stellen um, von hinten nach vorn.
 *
 * @param {string} text Der Text der Datei (ein Byte-Order-Mark am Anfang zählt
 *   nicht mit, wie im Nachweis).
 * @param {Array<{zeile: number, spalte: number, laenge: number, geschrieben: string}>} stellen
 * @param {string} neu Der neue Name.
 * @returns {{ok: true, text: string}|{ok: false, code: string}}
 */
function schreibeStellenUm(text, stellen, neu) {
  const quelle = String(text);
  const bom = quelle.charCodeAt(0) === 0xfeff ? quelle[0] : '';
  const zeilen = quelle.slice(bom.length).split('\n');
  const sortiert = [...stellen].sort((a, b) => b.zeile - a.zeile || b.spalte - a.spalte);
  for (const s of sortiert) {
    const z = zeilen[s.zeile - 1];
    const von = s.spalte - 1;
    if (typeof z !== 'string' || z.slice(von, von + s.laenge) !== s.geschrieben)
      return abgewiesen(UMBENENNEN_CODES.stelleVeraendert);
    zeilen[s.zeile - 1] = z.slice(0, von) + neu + z.slice(von + s.laenge);
  }
  return { ok: true, text: bom + zeilen.join('\n') };
}

// 4T-002668: aus `schema-auftrag-plan.js` hierher verlegt (Zeilen-Budget); die
// Text-Arbeit an der Definition liegt hier, der Schema-Auftrag reicht sie weiter.
function einrueckung(zeile) {
  return ohneWagen(zeile).match(/^[ \t]*/)[0];
}

// Die Zeilen des Frontmatters: Index der öffnenden und der schließenden Zeile.
function frontmatterGrenzen(zeilen) {
  if (zeilen.length === 0 || ohneBom(ohneWagen(zeilen[0])) !== '---') return null;
  for (let i = 1; i < zeilen.length; i++) if (ohneWagen(zeilen[i]) === '---') return { bis: i };
  return null;
}

// Die Feld-Liste im Text: Einrückung des Strichs und die Zeilen-Bereiche der
// Einträge (`von` einschließlich, `bis` ausschließlich). null, wenn der
// zeilenweise Weg die Liste nicht sicher trifft.
function feldListe(zeilen) {
  const fm = frontmatterGrenzen(zeilen);
  if (!fm) return null;
  const behaelter = zeilen.findIndex(
    (z, i) => i < fm.bis && /^db-table:\s*(#.*)?$/.test(ohneWagen(z)),
  );
  if (behaelter < 0) return null;
  let felderZeile = -1;
  let ebene = null;
  for (let i = behaelter + 1; i < fm.bis; i++) {
    const z = ohneWagen(zeilen[i]);
    if (z.trim() === '') continue;
    if (!/^[ \t]/.test(z)) break;
    if (ebene === null) ebene = einrueckung(z).length;
    if (einrueckung(z).length === ebene && /^\s*fields:\s*(#.*)?$/.test(z)) {
      felderZeile = i;
      break;
    }
  }
  if (felderZeile < 0) return null;
  const eintraege = [];
  let strich = null;
  let ende = felderZeile + 1;
  for (let i = felderZeile + 1; i < fm.bis; i++) {
    const z = ohneWagen(zeilen[i]);
    if (z.trim() === '') continue;
    const tief = einrueckung(z).length;
    if (strich === null) {
      if (!/^\s*- /.test(z) || tief < ebene) break;
      strich = tief;
    }
    if (tief < strich || (tief === strich && !/^\s*-( |$)/.test(z))) break;
    if (tief === strich) eintraege.push({ von: i, bis: i + 1 });
    else eintraege[eintraege.length - 1].bis = i + 1;
    ende = i + 1;
  }
  const kind = eintraege.length > 0 ? zeilen[eintraege[0].von + 1] : undefined;
  const merkmal =
    kind !== undefined && eintraege[0].bis > eintraege[0].von + 1
      ? einrueckung(kind)
      : ' '.repeat((strich === null ? ebene + 2 : strich) + 2);
  return {
    felderZeile,
    ende,
    strich: strich === null ? ' '.repeat(ebene + 2) : ' '.repeat(strich),
    merkmal,
    eintraege,
  };
}

module.exports = {
  UMBENENNEN_CODES,
  yamlText,
  nameLesbar,
  benenneDefinitionUm,
  schreibeStellenUm,
  // 4T-002537: die Angaben des Behälters für das Löschen.
  behaelterBereich,
  angabenIn,
  feldListe,
};
