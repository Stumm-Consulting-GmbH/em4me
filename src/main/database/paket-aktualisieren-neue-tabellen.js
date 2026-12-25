// 4T-002929 (Epic 3E-000269, Entwurf E1, E2, E3 und E9): die Planung der neuen
// Tabellen einer Aktualisierung.
//
// Zuständigkeit in einem Satz: aus den gelieferten Dateien der Tabellen, die
// der Empfänger noch nicht hat, mit den Bausteinen des Einlesens bestimmen,
// welche Dateien, Ordner, Datensätze und Merk-Einträge die Aktualisierung
// anlegt, ohne zu schreiben. Vorschau und Anwenden rufen dieselbe Planung.
//
// **Lieferung** (E1): Je Tabelle darf `lieferung.tabellen[name].dateien`
// `[{pfad, text}]` die Dateien tragen, wie sie im Paket liegen (Tabellen-Datei,
// Folge-Segmente, Karteikarten, Beleg-Dateien), mit Pfaden relativ zur
// Bereichs-Wurzel. Pflicht ist das nur bei einer neuen Tabelle.
//
// **Bausteine** (E2): Rolle der Dateien, Tabellen-Objekt, Datensätze, Inhalt des
// ersten Schritts, Anker-Ziele, Ordner-Prüfung, Namens-Gleichheit gegen den
// Bereich samt Beleg-Dateien, Grenzen und Konsistenz kommen unverändert aus dem
// Einlesen.
//
// **Verweise auf vorhandene Tabellen** (E9): Geprüft wird über die Dateien
// aller gelieferten Tabellen, gemeldet aber nur, was die Dateien einer neuen
// Tabelle betrifft; vorhandene Tabellen dienen allein als Verweis-Ziel.
//
// **Anlage** (E3): Für das Anwenden reicht das Modul die Ziele der Sperren, das
// Anheben des Vorgangs-Zählers, die Dateien des Plans der Klammer, die Ordner
// und die Abweisung einer inzwischen vorhandenen Datei heraus. Geschrieben wird
// allein in der Klammer der Aktualisierung.
//
// Schreibt selbst keine Datei; allein `hebeZaehler` hebt über die Naht des
// Schema-Auftrags den Vorgangs-Zähler. Kein Electron.
'use strict';

const {
  ART_MARKDOWN,
  ART_BELEG,
  paketArtVon,
} = require('../../shared/database/paket-positivliste.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { pruefePfad } = require('../../shared/paket/paket-inhalt.js');
const { ZIEL_CODES } = require('./schema-typ-wechsel.js');
const {
  EINLESE_CODES,
  DATEI_ARTEN,
  MIT_BELEGEN,
  abweisung,
  sha256,
  absolut,
} = require('./paket-einlesen-codes.js');
const { pruefeOrdner, bausteine } = require('./paket-einlesen-plan.js');
const {
  ohneEndung,
  ankerZiele,
  merkEintragDer,
  vorhandeneZiele,
  vervollstaendige,
} = require('./paket-einlesen-herkunft.js');
const { herkunftsFelder } = require('../documents/mdd-herkunft.js');
const { AKTUALISIEREN_CODES } = require('./paket-aktualisieren-felder.js');

const istObjekt = (wert) => wert !== null && typeof wert === 'object' && !Array.isArray(wert);

const ohneNeue = Object.freeze({
  ok: true,
  tabellen: [],
  dateien: [],
  ordner: [],
  anweisungen: [],
  hinweise: [],
  hoechsterVorgang: null,
  merk: {},
  signatur: null,
});

/**
 * Die Form der gelieferten Dateien aller Tabellen (E1, E9): je Datei ein
 * relativer Pfad ohne Rückstrich und Laufwerk, ein Markdown-Dokument oder eine
 * Beleg-Datei, kein Pfad doppelt über alle Tabellen, und der Text passt zur
 * Prüfsumme der Beschreibung.
 *
 * @param {object} lieferung
 * @returns {boolean}
 */
function tabellenDateienFormGut(lieferung) {
  const mitDateien = Object.values(lieferung.tabellen).filter((t) => t.dateien !== undefined);
  if (mitDateien.length === 0) return true;
  const files = new Map(
    lieferung.beschreibung.files
      .filter((f) => istObjekt(f) && typeof f.path === 'string')
      .map((f) => [pathCompareKey(f.path), f.sha256]),
  );
  const gesehen = new Set();
  for (const t of mitDateien) {
    if (!Array.isArray(t.dateien)) return false;
    for (const d of t.dateien) {
      if (!istObjekt(d) || typeof d.pfad !== 'string' || typeof d.text !== 'string') return false;
      // Vor jedem Datei-Zugriff dieselbe Segment-Prüfung wie im Paket (E5): kein
      // `..`, kein Segment mit führendem Punkt, kein `\` und kein `:`.
      if (pruefePfad(d.pfad)) return false;
      const art = paketArtVon(d.pfad);
      if (art !== ART_MARKDOWN && art !== ART_BELEG) return false;
      const schluessel = pathCompareKey(d.pfad);
      if (gesehen.has(schluessel)) return false;
      gesehen.add(schluessel);
      if (files.get(schluessel) !== sha256(Buffer.from(d.text, 'utf8'))) return false;
    }
  }
  return true;
}

// Die geordneten Einträge über die Dateien aller gelieferten Tabellen; die
// Texte gehen als Bytes in denselben Leser wie beim Einlesen.
function eintraegeDer(lieferung) {
  const texte = new Map();
  for (const t of Object.values(lieferung.tabellen))
    for (const d of t.dateien || []) texte.set(d.pfad, d.text);
  return bausteine.ordneInhalt({
    pfade: [...texte.keys()],
    lies: (pfad) => ({ ok: true, daten: Buffer.from(texte.get(pfad), 'utf8') }),
  });
}

// Je neuer Tabelle genau eine Tabellen-Datei mit ihrem Namen und ihrer
// Ablage-Form unter ihren Dateien; jede ihrer Dateien hat eine Rolle.
function zuordnungDer(name, geliefert, tabellen, eintraege) {
  const eigene = new Set(geliefert.dateien.map((d) => d.pfad));
  const koepfe = tabellen.filter((t) => eigene.has(t.kopf.pfad));
  const ungueltig = abweisung(AKTUALISIEREN_CODES.neueTabelleUngueltig, { tabelle: name });
  if (koepfe.length !== 1) return ungueltig;
  const t = koepfe[0];
  if (ohneEndung(t.kopf.pfad) !== name || t.kartei !== (geliefert.storage === 'cards'))
    return ungueltig;
  const zugehoerig = new Set([
    t.kopf.pfad,
    ...t.segmente.map((s) => s.eintrag.pfad),
    ...t.karten.map((k) => k.eintrag.pfad),
  ]);
  const fremd = eintraege.some(
    (e) => eigene.has(e.pfad) && e.art !== ART_BELEG && !zugehoerig.has(e.pfad),
  );
  if (fremd) return ungueltig;
  return { ok: true, tabelle: t, pfade: eigene };
}

// Nachtrag vom 2026-12-23 (von der Steuerung entschieden, Antwort 111): Auch
// eine Lieferung ohne neue Tabelle wird auf Werte im reservierten Feld geprüft.
// Allein diese Abweisung zählt; jeder andere Ausgang, auch eine Lieferung ohne
// Tabellen-Dateien, bleibt für die vorhandenen Tabellen ohne Wirkung wie zuvor.
async function pruefeOhneNeue(lieferung, wurzel, vorlagenOrdner) {
  const geordnet = eintraegeDer(lieferung);
  if (!geordnet.ok || geordnet.eintraege.length === 0) return ohneNeue;
  const geprueft = await bausteine.pruefeInhalt({
    wurzel,
    eintraege: geordnet.eintraege,
    vorlagenOrdner,
    belegeReisenMit: true,
    nurFuer: new Set(),
  });
  return !geprueft.ok && geprueft.code === EINLESE_CODES.datenRegelwidrig ? geprueft : ohneNeue;
}

/**
 * Plant die neuen Tabellen einer Aktualisierung, ohne zu schreiben.
 *
 * @param {object} p
 * @param {object} p.fsp Dateizugriff (`lstat`, `realpath`).
 * @param {string} p.wurzel Bereichs-Wurzel des Empfängers.
 * @param {object} p.antwort Die Antwort der Sicht (`sichtDes`).
 * @param {object} p.lieferung Die geprüfte Lieferung.
 * @param {string[]} p.neue Die Namen der neuen Tabellen (`lage.neueTabellen`).
 * @param {string|null} [p.vorlagenOrdner] Wirksamer Vorlagen-Ordner.
 * @returns {Promise<object>} `{ok: true, tabellen: [{name, pfad, storage,
 *   datensaetze}], dateien: [{pfad, art, inhalt, anker?}], ordner, anweisungen,
 *   hinweise, hoechsterVorgang, merk, signatur}` oder eine Abweisung; `signatur`
 *   ist null ohne neue Tabelle.
 */
async function planeNeueTabellen({ fsp, wurzel, antwort, lieferung, neue, vorlagenOrdner = null }) {
  if (neue.length === 0) return pruefeOhneNeue(lieferung, wurzel, vorlagenOrdner);
  for (const name of neue)
    if (!Array.isArray(lieferung.tabellen[name].dateien))
      return abweisung(AKTUALISIEREN_CODES.neueTabelleOhneDateien, { tabelle: name });
  const sicht = antwort && antwort.status === 'ready' ? antwort.sicht : null;
  if (!sicht || !(sicht.files instanceof Map)) return abweisung(ZIEL_CODES.bereichNichtBereit);

  const geordnet = eintraegeDer(lieferung);
  if (!geordnet.ok) return geordnet;
  const { eintraege } = geordnet;
  const { beschreibung } = lieferung;
  const belegeReisenMit = MIT_BELEGEN.includes(beschreibung.changeRecords);
  const beleg = eintraege.find((e) => e.art === ART_BELEG);
  if (beleg && !belegeReisenMit)
    return abweisung(EINLESE_CODES.belegeOhneAngabe, { pfad: beleg.pfad });
  const alle = bausteine.ordneTabellen(eintraege, wurzel, vorlagenOrdner);

  const neueT = [];
  const nurFuer = new Set();
  for (const name of neue) {
    const z = zuordnungDer(name, lieferung.tabellen[name], alle, eintraege);
    if (!z.ok) return z;
    neueT.push({ name, t: z.tabelle });
    for (const pfad of z.pfade) nurFuer.add(pfad);
  }
  const eigene = eintraege.filter((e) => nurFuer.has(e.pfad));
  const erste = eigene.filter((e) => e.rolle !== 'segment');
  const ordner = await pruefeOrdner(
    fsp,
    wurzel,
    erste.map((e) => e.pfad),
  );
  if (!ordner.ok) return ordner;
  const faelle = await bausteine.namensGleichheit(fsp, wurzel, sicht, erste);
  if (faelle.length > 0) return abweisung(EINLESE_CODES.nameVorhanden, { faelle });

  const dateien = [];
  for (const e of erste) {
    const n = neueT.find((x) => x.t.kopf === e);
    const gebildet = bausteine.inhaltDesErstenSchritts(e, n ? n.t : undefined, beschreibung.id);
    if (!gebildet.ok) return gebildet;
    dateien.push({ pfad: e.pfad, art: gebildet.art, inhalt: gebildet.inhalt });
  }
  // Anker-Belege wie beim Einlesen; ihr Inhalt folgt beim Anwenden (`vervollstaendige`).
  const tabellen = neueT.map((x) => x.t);
  const datensaetze = tabellen.map(bausteine.datensaetzeDer);
  const neuBelege = [];
  for (const ziel of ankerZiele(tabellen, datensaetze)) {
    const vorhanden = dateien.find((d) => d.pfad === ziel.pfad);
    if (vorhanden) {
      vorhanden.anker = ziel.kennungen;
      continue;
    }
    dateien.push({ pfad: ziel.pfad, art: DATEI_ARTEN.beleg, inhalt: null, anker: ziel.kennungen });
    neuBelege.push(ziel.pfad);
  }
  const belegt = await vorhandeneZiele(fsp, wurzel, neuBelege);
  if (belegt.length > 0)
    return abweisung(EINLESE_CODES.nameVorhanden, {
      faelle: belegt.map((pfad) => ({ pfad, vorhanden: [pfad] })),
    });

  const geprueft = await bausteine.pruefeInhalt({
    wurzel,
    eintraege,
    vorlagenOrdner,
    belegeReisenMit,
    nurFuer,
  });
  if (!geprueft.ok) return geprueft;

  const merk = {};
  for (const x of neueT) merk[x.name] = merkEintragDer(x.t);
  const signatur = sha256(
    JSON.stringify({
      ziele: dateien.map((d) => [d.pfad, 'fehlt']),
      ordner: ordner.ordner,
    }),
  );
  return {
    ok: true,
    tabellen: neueT.map((x, i) => ({
      name: x.name,
      pfad: x.t.kopf.pfad,
      storage: x.t.kartei ? 'cards' : 'table',
      datensaetze: datensaetze[i].anweisungen.length,
    })),
    dateien,
    ordner: ordner.ordner,
    anweisungen: datensaetze.flatMap((d) => d.anweisungen),
    hinweise: [...geprueft.hinweise, ...datensaetze.flatMap((d) => d.hinweise)],
    hoechsterVorgang: bausteine.hoechsterVorgangDer(eigene),
    merk,
    signatur,
  };
}

/**
 * Die Datensätze der genannten neuen Tabellen allein aus der Lieferung, für das
 * Wiederholen des zweiten Auftrags (E5); ohne Sicht und ohne Bestand des
 * Bereichs, weil die Tabellen dort schon stehen.
 *
 * @param {object} lieferung Die geprüfte Lieferung.
 * @param {Array<{name: string, pfad: string}>} tabellen Die Tabellen der Marke;
 *   die Datensätze gehen nur in die Tabelle am Pfad der Marke, deren Leere
 *   geprüft ist, nie an einen anderen Ort derselben Lieferung.
 * @param {string} wurzel Bereichs-Wurzel des Empfängers.
 * @param {string|null} [vorlagenOrdner]
 * @returns {Promise<{ok: true, anweisungen: object[]}|{ok: false, code: string}>}
 *   Grenzen und Konsistenz des Inhalts prüft dieselbe Prüfung wie die Planung.
 */
async function datensaetzeDerLieferung(lieferung, tabellen, wurzel, vorlagenOrdner = null) {
  for (const { name } of tabellen)
    if (!istObjekt(lieferung.tabellen[name]) || !Array.isArray(lieferung.tabellen[name].dateien))
      return abweisung(AKTUALISIEREN_CODES.neueTabelleOhneDateien, { tabelle: name });
  const geordnet = eintraegeDer(lieferung);
  if (!geordnet.ok) return geordnet;
  const { eintraege } = geordnet;
  const belegeReisenMit = MIT_BELEGEN.includes(lieferung.beschreibung.changeRecords);
  const beleg = eintraege.find((e) => e.art === ART_BELEG);
  if (beleg && !belegeReisenMit)
    return abweisung(EINLESE_CODES.belegeOhneAngabe, { pfad: beleg.pfad });
  const alle = bausteine.ordneTabellen(eintraege, wurzel, vorlagenOrdner);
  const anweisungen = [];
  const nurFuer = new Set();
  for (const { name, pfad } of tabellen) {
    const z = zuordnungDer(name, lieferung.tabellen[name], alle, eintraege);
    if (!z.ok) return z;
    if (z.tabelle.kopf.pfad !== pfad)
      return abweisung(AKTUALISIEREN_CODES.datenAnderesPaket, { tabelle: name });
    for (const p of z.pfade) nurFuer.add(p);
    // 4T-002854: angefügt ohne Spreizen; die Länge wächst mit den Datensätzen.
    for (const anweisung of bausteine.datensaetzeDer(z.tabelle).anweisungen)
      anweisungen.push(anweisung);
  }
  const geprueft = await bausteine.pruefeInhalt({
    wurzel,
    eintraege,
    vorlagenOrdner,
    belegeReisenMit,
    nurFuer,
  });
  if (!geprueft.ok) return geprueft;
  return { ok: true, anweisungen };
}

// --- Anlage in der Klammer der Aktualisierung (E3) --------------------------------------

/**
 * Die neuen Tabellen als Ziele der Sperren und der Prüfung auf liegengebliebene
 * Aufträge, in der Gestalt der Tabellen der Merk-Datei (`rel`, `pfad`).
 *
 * @param {string} wurzel
 * @param {object} neu Die Planung (`planeNeueTabellen`).
 * @returns {Array<{name: string, rel: string, pfad: string}>}
 */
function zieleDerAnlage(wurzel, neu) {
  return neu.tabellen.map((t) => ({ name: t.name, rel: t.pfad, pfad: absolut(wurzel, t.pfad) }));
}

/**
 * Hebt den Vorgangs-Zähler über jede mitgebrachte Vorgangs-Kennung, wie das
 * Einlesen, bevor die Aktualisierung ihren Vorgang zieht.
 *
 * @returns {Promise<object|null>} null, wenn nichts zu heben war oder der Zähler steht.
 */
async function hebeZaehler(naht, wurzel, neu) {
  if (neu.hoechsterVorgang === null) return null;
  const gehoben = await naht.hebe(wurzel, neu.hoechsterVorgang);
  if (gehoben && gehoben.ok === true) return null;
  return abweisung(EINLESE_CODES.zaehlerFehlgeschlagen, { grund: gehoben && gehoben.code });
}

/**
 * Die Dateien der neuen Tabellen für den Plan der Klammer: Anker-Belege mit
 * Vorgang, Zeitpunkt und Herkunft vervollständigt, jede als neue Datei, die
 * nie über einer vorhandenen entsteht (`anlegen`).
 *
 * @param {string} wurzel
 * @param {object} neu Die Planung.
 * @param {object} lieferung Die geprüfte Lieferung.
 * @param {{vorgang: number, zeitpunkt: string, wer: object}} angaben
 * @returns {Array<{pfad: string, tabelle: string, gelesen: null, neu: string|Uint8Array,
 *   anlegen: true}>}
 */
function dateienDerAnlage(wurzel, neu, lieferung, { vorgang, zeitpunkt, wer }) {
  const paket = { kennung: lieferung.beschreibung.id, stand: lieferung.beschreibung.revision };
  const fertig = vervollstaendige(neu.dateien, {
    paket,
    vorgang,
    zeitpunkt,
    herkunft: herkunftsFelder(wer),
  });
  return fertig.map((x) => ({
    pfad: absolut(wurzel, x.pfad),
    tabelle: x.pfad,
    gelesen: null,
    neu: x.inhalt,
    anlegen: true,
  }));
}

/**
 * Die Ordner der Masken und der neuen Tabellen zusammen, von oben nach unten.
 *
 * @param {string[]} vorhandene Die Ordner der Masken und Abfragen.
 * @param {object} neu Die Planung.
 * @returns {string[]}
 */
function ordnerDerAnlage(vorhandene, neu) {
  const tiefe = (o) => o.split('/').length;
  return [...new Set([...vorhandene, ...neu.ordner])].sort((a, b) => tiefe(a) - tiefe(b));
}

/**
 * Eine Abweisung der Klammer, weil eine neue Datei einer neuen Tabelle
 * inzwischen vorhanden ist, als `nameVorhanden` wie beim Einlesen. Jedes andere
 * Ergebnis bleibt, auch eine vorhandene Datei, die keine der neuen Tabellen ist
 * (etwa die Kopie einer Maske).
 *
 * @param {string} wurzel
 * @param {object} neu Die Planung.
 * @param {object} ergebnis Das Ergebnis der Klammer.
 * @returns {object}
 */
function ergebnisDerAnlage(wurzel, neu, ergebnis) {
  if (!ergebnis || ergebnis.ok === true) return ergebnis;
  const relativ = new Map(
    neu.dateien.map((d) => [pathCompareKey(absolut(wurzel, d.pfad)), d.pfad]),
  );
  const faelle = ((ergebnis && ergebnis.lagen) || [])
    .filter((l) => l && l.grund === 'exists')
    .map((l) => relativ.get(pathCompareKey(String(l.datei))))
    .filter((pfad) => pfad !== undefined)
    .map((pfad) => ({ pfad, vorhanden: [] }));
  return faelle.length === 0 ? ergebnis : abweisung(EINLESE_CODES.nameVorhanden, { faelle });
}

module.exports = {
  tabellenDateienFormGut,
  planeNeueTabellen,
  datensaetzeDerLieferung,
  zieleDerAnlage,
  hebeZaehler,
  dateienDerAnlage,
  ordnerDerAnlage,
  ergebnisDerAnlage,
};
