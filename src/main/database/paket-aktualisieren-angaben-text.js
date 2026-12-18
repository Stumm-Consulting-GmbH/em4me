// 4T-002774 (Epic 3E-000269, Entwurf E1, E5, E7): der zeilenweise Schreiber
// der Angaben ohne Schema-Schritt in Tabellen-Datei und Steckbrief.
//
// Zuständigkeit in einem Satz: je Angabe den Block von ihrer Schlüssel-Zeile
// bis zum Ende ihrer Einrückung durch den neu geschriebenen Wert ersetzen, eine
// fehlende Angabe am Ende ihres Eintrags einfügen und eine in der Lieferung
// fehlende entfernen, ohne den Dateikopf neu zu serialisieren.
//
// **Block-Schreibweise:** Der neue Wert entsteht mit `js-yaml` unter dem
// JSON-Schema, mit dem auch gelesen wird. Kommentar- und Leerzeilen am Ende
// eines ersetzten Blocks bleiben stehen, weil sie meist zur nächsten Angabe
// gehören. Vorbild sind `herkunftImText` in `paket-aktualisieren-herkunft-text.js` und
// `optionsZeilen` in `schema-typ-wechsel-plan.js`.
//
// **Selbstprüfung, fail-closed:** Danach wird der Dateikopf neu gelesen; der
// Behälter muss genau dem erwarteten gleichen, alles Übrige und der Körper dem
// Stand davor. Sonst, und bei Fluss-Schreibweise ohne Angriffspunkt, kommt
// `definitionNichtZeilenweise` statt eines Textes. Am Steckbrief muss
// zusätzlich die Zuordnung der Anmeldenamen (`users`) unverändert sein (AK5).
//
// Rein: kein Datei-Zugriff, kein Electron.
'use strict';

const yaml = require('js-yaml');

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { DB_TABLE_KEY, DB_DATABASE_KEY } = require('../../shared/database/behaelter.js');
const {
  behaelterMuster,
  behaelterBlock,
  ohneWagen,
  zeilenBis,
} = require('../../shared/database/record-write.js');
const { ohneBom } = require('../../shared/database/paket-tabelle-ohne-daten.js');
const { stabil } = require('./definitions-schutz.js');
const { PLAN_CODES, feldListe } = require('./schema-auftrag-plan.js');
const { eintragsAngaben } = require('./schema-typ-wechsel-plan.js');
const { gleich } = require('./paket-aktualisieren-felder.js');

// Angaben, die dieser Schreiber nie anfasst: Sie tragen Felder, Ablage-Form und
// Hochwasserstand und gehören den Schritten beziehungsweise dem Bestand.
const GESCHUETZT = Object.freeze(['fields', 'storage', 'lastId', 'name', 'type', 'required']);
const ROLLEN_KEY = 'roles';
const VORGABE_KEY = 'defaultRole';
const USERS_KEY = 'users';

function istObjekt(wert) {
  return !!wert && typeof wert === 'object' && !Array.isArray(wert);
}

function halt(mehr) {
  return { ok: false, code: PLAN_CODES.definitionNichtZeilenweise, ...(mehr || {}) };
}

const tiefe = (z) => ohneWagen(z).match(/^ */)[0].length;
const leerOderKommentar = (z) => {
  const s = ohneWagen(z).trim();
  return s === '' || s.startsWith('#');
};

// Der Schlüssel einer Angaben-Zeile ohne Einrückung: schlicht, in doppelten oder
// einfachen Anführungszeichen. null, wenn die Zeile keine Angabe beginnt.
const SCHLUESSEL_RE =
  /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s"'#,[\]{}&*!|>%@`?:-][^#]*?))[ \t]*:(?:[ \t]|$)/;
function schluesselDer(rest) {
  const m = SCHLUESSEL_RE.exec(rest);
  if (!m) return null;
  if (m[1] !== undefined) {
    try {
      return JSON.parse(`"${m[1]}"`);
    } catch {
      return null;
    }
  }
  if (m[2] !== undefined) return m[2].replace(/''/g, "'");
  return m[3];
}

// Die Angaben eines Blocks auf genau einer Tiefe, mit ihren Zeilen (`bis`
// ausschließlich). Tiefere Zeilen, Leer- und Kommentar-Zeilen und Striche auf
// gleicher Tiefe gehören zur vorigen Angabe. null, wenn eine Zeile auf der Tiefe
// keine Angabe beginnt.
function kinder(zeilen, von, bis, t) {
  const angaben = [];
  for (let i = von; i < bis; i++) {
    const z = ohneWagen(zeilen[i]);
    if (leerOderKommentar(z) || tiefe(z) > t) continue;
    if (tiefe(z) < t) return null;
    if (/^\s*-(\s|$)/.test(z)) {
      if (angaben.length === 0) return null;
      continue;
    }
    const name = schluesselDer(z.slice(t));
    if (name === null) return null;
    if (angaben.length > 0) angaben[angaben.length - 1].bis = i;
    angaben.push({ name, von: i, bis });
  }
  return angaben;
}

// Das Ende des Inhalts einer Angabe: Kommentar- und Leerzeilen am Ende bleiben.
function inhaltsEnde(zeilen, angabe) {
  let ende = angabe.bis;
  while (ende > angabe.von + 1 && leerOderKommentar(zeilen[ende - 1])) ende--;
  return ende;
}

// Die Zeilen einer Angabe in Block-Schreibweise.
function blockZeilen(schluessel, wert, t, wagen) {
  const text = yaml.dump(
    { [schluessel]: wert },
    { schema: yaml.JSON_SCHEMA, lineWidth: -1, noRefs: true, indent: 2 },
  );
  return text
    .replace(/\n$/, '')
    .split('\n')
    .map((z) => `${' '.repeat(t)}${z}${wagen}`);
}

// Wendet Änderungen auf die Angaben eines Blocks an. `aenderungen` ist eine
// Liste `{schluessel, wert}`; `wert` undefined entfernt. Eine Angabe auf der
// Strich-Zeile (`kopf`) trifft der zeilenweise Weg nicht sicher. Liefert die
// neuen Zeilen oder null.
function aendereBlock(zeilen, angaben, t, einfuegenBei, aenderungen, wagen) {
  const eingriffe = [];
  const neueAngaben = [];
  for (const { schluessel, wert } of aenderungen) {
    const vorhanden = angaben.find((a) => a.name === schluessel);
    if (vorhanden) {
      if (vorhanden.kopf) return null;
      const neu = wert === undefined ? [] : blockZeilen(schluessel, wert, t, wagen);
      eingriffe.push({ von: vorhanden.von, bis: inhaltsEnde(zeilen, vorhanden), neu });
    } else if (wert !== undefined) neueAngaben.push(...blockZeilen(schluessel, wert, t, wagen));
  }
  if (neueAngaben.length > 0)
    eingriffe.push({ von: einfuegenBei, bis: einfuegenBei, neu: neueAngaben });
  const neu = zeilen.slice();
  for (const e of eingriffe.sort((a, b) => b.von - a.von || b.bis - a.bis))
    neu.splice(e.von, e.bis - e.von, ...e.neu);
  return neu;
}

function mitWerten(objekt, aenderungen) {
  const ergebnis = { ...objekt };
  for (const { schluessel, wert } of aenderungen) {
    if (wert === undefined) delete ergebnis[schluessel];
    else ergebnis[schluessel] = wert;
  }
  return ergebnis;
}

// Selbstprüfung: der Behälter `schluessel` genau wie erwartet, alles Übrige und
// der Körper wie vorher.
function bestaetigt(ergebnis, fm, schluessel, erwartet) {
  const nachher = extractFrontmatter(ergebnis);
  if (nachher.parseError || !nachher.data) return false;
  const { [schluessel]: neuerBehaelter, ...rest } = nachher.data;
  const { [schluessel]: _vorher, ...restVorher } = fm.data;
  return (
    stabil(neuerBehaelter) === stabil(erwartet) &&
    stabil(rest) === stabil(restVorher) &&
    nachher.body === fm.body
  );
}

const alsListe = (aenderungen) =>
  (aenderungen || []).map((a) => ({ schluessel: a.angabe, wert: a.wert }));

function geschuetzt(liste) {
  return liste.some((a) => GESCHUETZT.includes(a.schluessel));
}

/**
 * Schreibt Angaben eines Feldes der Tabellen-Definition.
 *
 * @param {string} text Text der Tabellen-Datei.
 * @param {string} feldName Name des Feldes beim Empfänger.
 * @param {Array<{angabe: string, wert: *}>} aenderungen `wert` undefined entfernt.
 * @returns {{ok: true, text: string}|{ok: false, code: string, feld: string}}
 */
function schreibeFeldAngaben(text, feldName, aenderungen) {
  const quelle = String(text);
  const fehler = halt({ feld: feldName });
  const liste = alsListe(aenderungen);
  if (liste.length === 0) return { ok: true, text: quelle };
  if (geschuetzt(liste)) return fehler;
  const fm = extractFrontmatter(quelle);
  const roh = fm.data && fm.data[DB_TABLE_KEY];
  if (!istObjekt(roh) || !Array.isArray(roh.fields)) return fehler;
  const j = roh.fields.findIndex((e) => istObjekt(e) && gleich(e.name, feldName));
  const zeilen = quelle.split('\n');
  const felder = feldListe(zeilen);
  if (j < 0 || felder === null || !felder.eintraege[j]) return fehler;
  const gelesen = eintragsAngaben(zeilen, felder.eintraege[j]);
  if (gelesen === null || gelesen.angaben.length === 0) return fehler;
  const letzte = gelesen.angaben[gelesen.angaben.length - 1];
  const wagen = quelle.includes('\r\n') ? '\r' : '';
  const neu = aendereBlock(
    zeilen,
    gelesen.angaben,
    gelesen.tiefe,
    inhaltsEnde(zeilen, letzte),
    liste,
    wagen,
  );
  if (neu === null) return fehler;
  const ergebnis = neu.join('\n');
  const erwartet = {
    ...roh,
    fields: roh.fields.map((e, k) => (k === j ? mitWerten(e, liste) : e)),
  };
  return bestaetigt(ergebnis, fm, DB_TABLE_KEY, erwartet) ? { ok: true, text: ergebnis } : fehler;
}

// Der Behälter `schluessel` mit seinen Angaben, oder null.
function behaelterLage(zeilen, fm, quelle, schluessel) {
  const kopfEnde = zeilenBis(quelle, fm.endOffset);
  const muster = behaelterMuster(schluessel);
  const zeile = zeilen.findIndex((z, i) => i < kopfEnde && muster.test(ohneWagen(z)));
  if (zeile < 0) return null;
  const rest = ohneWagen(zeilen[zeile]).match(muster)[1].trim();
  if (rest !== '' && !rest.startsWith('#')) return null;
  const block = behaelterBlock(zeilen, zeile, kopfEnde);
  const ende = block.zeilen.length > 0 ? block.zeilen[block.zeilen.length - 1] + 1 : zeile + 1;
  const angaben = kinder(zeilen, zeile + 1, ende, block.tiefe);
  if (angaben === null) return null;
  return { zeile, ende, tiefe: block.tiefe, angaben };
}

/**
 * Schreibt Angaben der Tabelle (Tabellen-Ebene).
 *
 * @param {string} text Text der Tabellen-Datei.
 * @param {Array<{angabe: string, wert: *}>} aenderungen `wert` undefined entfernt.
 * @returns {{ok: true, text: string}|{ok: false, code: string}}
 */
function schreibeTabellenAngaben(text, aenderungen) {
  const quelle = String(text);
  const liste = alsListe(aenderungen);
  if (liste.length === 0) return { ok: true, text: quelle };
  if (geschuetzt(liste)) return halt();
  const fm = extractFrontmatter(quelle);
  const roh = fm.data && fm.data[DB_TABLE_KEY];
  if (fm.parseError || !istObjekt(roh)) return halt();
  const zeilen = quelle.split('\n');
  const lage = behaelterLage(zeilen, fm, quelle, DB_TABLE_KEY);
  if (lage === null || lage.angaben.length === 0) return halt();
  const letzte = lage.angaben[lage.angaben.length - 1];
  const wagen = quelle.includes('\r\n') ? '\r' : '';
  const neu = aendereBlock(
    zeilen,
    lage.angaben,
    lage.tiefe,
    inhaltsEnde(zeilen, letzte),
    liste,
    wagen,
  );
  if (neu === null) return halt();
  const ergebnis = neu.join('\n');
  return bestaetigt(ergebnis, fm, DB_TABLE_KEY, mitWerten(roh, liste))
    ? { ok: true, text: ergebnis }
    : halt();
}

/**
 * Schreibt Rollen und Vorgabe-Rolle in den Steckbrief (E7). Rollen werden nur
 * gesetzt, nie entfernt; die Vorgabe-Rolle kann entfallen.
 *
 * @param {string} inhalt Text des Steckbriefs.
 * @param {object} p
 * @param {Array<{rolle: string, wert: *}>} [p.rollen] Zu setzende Rollen.
 * @param {{wert: *}|null} [p.vorgabe] Neue Vorgabe-Rolle; `wert` undefined entfernt.
 * @returns {{ok: true, text: string}|{ok: false, code: string}}
 */
function schreibeRollen(inhalt, { rollen = [], vorgabe = null } = {}) {
  const { bom, rest: quelle } = ohneBom(inhalt);
  if (rollen.length === 0 && !vorgabe) return { ok: true, text: String(inhalt) };
  if (rollen.some((r) => r.wert === undefined)) return halt();
  const fm = extractFrontmatter(quelle);
  const roh = fm.data && fm.data[DB_DATABASE_KEY];
  if (fm.parseError || !istObjekt(roh)) return halt();
  const wagen = quelle.includes('\r\n') ? '\r' : '';
  let zeilen = quelle.split('\n');
  const lage = behaelterLage(zeilen, fm, quelle, DB_DATABASE_KEY);
  if (lage === null) return halt();
  const roles = lage.angaben.find((a) => a.name === ROLLEN_KEY);

  // Zuerst die Rollen innerhalb von `roles` in Block-Schreibweise, danach die
  // Angaben des Behälters selbst, deren Lage dafür neu bestimmt wird.
  if (roles && rollen.length > 0) {
    if (!istObjekt(roh.roles)) return halt();
    const kopf = ohneWagen(zeilen[roles.von]).slice(lage.tiefe);
    if (!/:\s*(#.*)?$/.test(kopf)) return halt();
    const ende = inhaltsEnde(zeilen, roles);
    const innen = zeilen.slice(roles.von + 1, ende).filter((z) => !leerOderKommentar(z));
    if (innen.length === 0) return halt();
    const t = tiefe(innen[0]);
    const eintraege = kinder(zeilen, roles.von + 1, ende, t);
    if (eintraege === null) return halt();
    const liste = rollen.map((r) => ({ schluessel: r.rolle, wert: r.wert }));
    zeilen = aendereBlock(zeilen, eintraege, t, ende, liste, wagen);
    if (zeilen === null) return halt();
  }
  const oben = [];
  if (!roles && rollen.length > 0)
    oben.push({
      schluessel: ROLLEN_KEY,
      wert: Object.fromEntries(rollen.map((r) => [r.rolle, r.wert])),
    });
  if (vorgabe) oben.push({ schluessel: VORGABE_KEY, wert: vorgabe.wert });
  if (oben.length > 0) {
    const neueLage = behaelterLage(
      zeilen,
      extractFrontmatter(zeilen.join('\n')),
      zeilen.join('\n'),
      DB_DATABASE_KEY,
    );
    if (neueLage === null) return halt();
    const einfuegenBei =
      neueLage.angaben.length > 0
        ? inhaltsEnde(zeilen, neueLage.angaben[neueLage.angaben.length - 1])
        : neueLage.zeile + 1;
    zeilen = aendereBlock(zeilen, neueLage.angaben, neueLage.tiefe, einfuegenBei, oben, wagen);
    if (zeilen === null) return halt();
  }
  const ergebnis = zeilen.join('\n');

  const erwartet = { ...roh };
  if (rollen.length > 0)
    erwartet.roles = {
      ...(istObjekt(roh.roles) ? roh.roles : {}),
      ...Object.fromEntries(rollen.map((r) => [r.rolle, r.wert])),
    };
  if (vorgabe) {
    if (vorgabe.wert === undefined) delete erwartet[VORGABE_KEY];
    else erwartet[VORGABE_KEY] = vorgabe.wert;
  }
  const nachher = extractFrontmatter(ergebnis);
  const users = (d) =>
    istObjekt(d) && istObjekt(d[DB_DATABASE_KEY]) ? d[DB_DATABASE_KEY][USERS_KEY] : undefined;
  if (
    !bestaetigt(ergebnis, fm, DB_DATABASE_KEY, erwartet) ||
    stabil(users(nachher.data)) !== stabil(users(fm.data))
  )
    return halt();
  return { ok: true, text: bom + ergebnis };
}

module.exports = { schreibeFeldAngaben, schreibeTabellenAngaben, schreibeRollen };
