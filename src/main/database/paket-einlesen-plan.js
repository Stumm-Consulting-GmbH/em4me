// 4T-002771 (Epic 3E-000269, Entwurf E3 und E4): der Plan eines Einlesens.
//
// Zuständigkeit in einem Satz: aus einer Paket-Datei und einem Ziel-Bereich
// bestimmen, ob und was eingelesen würde, ohne zu schreiben. Das Ergebnis ist
// die Vorschau für den Anwender und der Plan für die drei Schritte des
// Anwendens (`paket-einlesen.js`), samt der Signatur, an der das Anwenden einen
// geänderten Stand erkennt.
//
// **Reihenfolge der Prüfungen** (E3): Paket lesen und alle Prüfsummen prüfen,
// Ziel bestimmen, Pfade und Ordner prüfen (E4), Namens-Gleichheit, Texte des
// ersten Schritts bilden, Inhalt prüfen. Jede Abweisung kommt als
// `{ok: false, code, ...}` mit einem Code aus `EINLESE_CODES`.
//
// **Was der Archiv-Baustein schon prüft, wird nicht doppelt gebaut** (E4): Der
// Leser der Paket-Datei weist Pfade mit führendem Punkt, Laufwerk oder
// verbotenen Zeichen ab und jede Endung außerhalb der Positiv-Liste, damit auch
// die Betriebs-Dateien (`Area_*.mdda`, `.mddb`, `.mdd`) und den Sperr-Ordner.
// Hier kommen hinzu: Beleg-Dateien nur mit Angabe in der Beschreibung, und
// vorhandene Eltern-Ordner mit aufgelösten Verknüpfungen innerhalb der Wurzel.
//
// **Die Prüfung des Inhalts liest allein den Inhalt** (`zugangZumInhalt`), auch
// seine Verzeichnisse; die Platte des Empfängers ist dabei nicht gemeint. Sie
// läuft über die ganze Befund-Liste, nicht über die gekürzte des Ausgebens,
// damit kein abweisender Befund hinter der Obergrenze verschwindet.
//
// Liest nur, schreibt nie. Kein Electron.
'use strict';

const path = require('node:path');
const fsPromises = require('node:fs/promises');

const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { readPartLine } = require('../../shared/document-parts.js');
const { normalizeNameKey } = require('../../shared/markdown/link-scan.js');
const { datenbankMarken } = require('../../shared/database/behaelter.js');
const {
  parseTableDefinition,
  istKarteiForm,
} = require('../../shared/database/table-definition.js');
const { parseSteckbrief } = require('../../shared/database/database-steckbrief.js');
const { lesePaketAngaben } = require('../../shared/database/paket-steckbrief.js');
const {
  datensatzRumpf,
  istFolgeSegment,
  leererFolgeRumpf,
} = require('../../shared/database/record-segment.js');
const { parseRecordBlock, zellenNachFeldern } = require('../../shared/database/record-block.js');
const { leseBelege } = require('../../shared/database/change-record.js');
const { karteikartenArt, KARTEIKARTEN_ARTEN } = require('../../shared/database/karteikarte.js');
const {
  paketArtVon,
  paketEndungen,
  ART_MARKDOWN,
  ART_BELEG,
} = require('../../shared/database/paket-positivliste.js');
const {
  steckbriefOhneRollen,
  tabelleOhneDatensaetze,
  karteikarteOhneKennung,
  definitionMitHerkunft,
  definitionMitSchritten,
} = require('../../shared/paket/einlese-texte.js');
const { pruefeGrenzen, zugangZumInhalt } = require('./paket-pruefung.js');
const { KONSISTENZ_BEFUNDE, pruefeKonsistenz } = require('./konsistenz-pruefung.js');
const { vorlagenPruefer } = require('./konsistenz-pruefung-kartei.js');
const { relativerPfad } = require('./tabellen-dateien.js');
const { MERK_DATEI_NAME, ergaenzeDateien } = require('./paket-einlesen-herkunft.js');

const {
  EINLESE_CODES,
  ABWEISENDE_BEFUNDE,
  HINWEIS_CODES,
  DATEI_ARTEN,
  MIT_BELEGEN,
  abweisung,
  sha256,
  absolut,
  ordnerVon,
  namensSchluessel,
  ohneBom,
  ganzeZahl,
} = require('./paket-einlesen-codes.js');

// --- Lesen und Ordnen des Paket-Inhalts ---------------------------------------------------

// Liest jede Datei des Pakets mit Prüfsumme und ordnet die Markdown-Dateien
// ihrer Rolle zu.
function ordneInhalt(inhalt) {
  const eintraege = [];
  for (const pfad of inhalt.pfade) {
    const gelesen = inhalt.lies(pfad);
    if (!gelesen.ok) return abweisung(EINLESE_CODES.paketUngueltig, pickeGrund(gelesen));
    const art = paketArtVon(pfad);
    const eintrag = { pfad, art, daten: gelesen.daten };
    if (art === ART_MARKDOWN || art === ART_BELEG) {
      eintrag.text = Buffer.from(gelesen.daten).toString('utf8');
    }
    if (art === ART_MARKDOWN) {
      const kopf = extractFrontmatter(ohneBom(eintrag.text));
      eintrag.daten_kopf = kopf.parseError ? null : kopf.data;
      eintrag.marken = datenbankMarken(eintrag.daten_kopf);
    }
    eintraege.push(eintrag);
  }
  return { ok: true, eintraege };
}

function pickeGrund(gelesen) {
  return { grund: gelesen.grund, einzelheit: gelesen.einzelheit };
}

// Die Tabellen des Pakets samt ihren Folge-Segmenten und Karteikarten. Eine
// Karteikarte trägt die Marke `db-record`, ein Folge-Segment gar keine; jede
// andere Marke macht ein Dokument zu Steckbrief, Tabelle, Maske oder Abfrage.
function ordneTabellen(eintraege, wurzel, vorlagenOrdner) {
  const istVorlage = vorlagenPruefer(wurzel, vorlagenOrdner);
  const tabellen = eintraege
    .filter((e) => e.art === ART_MARKDOWN && e.marken.includes('table'))
    .map((e) => {
      const definition = parseTableDefinition(e.daten_kopf);
      return { kopf: e, definition, kartei: istKarteiForm(definition), segmente: [], karten: [] };
    });
  for (const e of eintraege) {
    if (e.art !== ART_MARKDOWN || e.marken.some((m) => m !== 'record')) continue;
    const teil = readPartLine(e.text);
    // 4T-003498: Auch ein Folge-Segment ohne Datensatz gehört zu seiner Tabelle.
    // Als gewöhnliches Dokument angelegt, stünde es neben der ungeteilten Tabelle.
    const folge = istFolgeSegment(e.text) || leererFolgeRumpf(e.text) !== null;
    if (teil !== null && teil.index > 1 && folge) {
      const kopf = tabellen.find(
        (t) =>
          !t.kartei &&
          ordnerVon(t.kopf.pfad) === ordnerVon(e.pfad) &&
          namensSchluessel(t.kopf.pfad) === normalizeNameKey(teil.base),
      );
      if (kopf) {
        kopf.segmente.push({ eintrag: e, index: teil.index });
        e.rolle = 'segment';
        continue;
      }
    }
    for (const t of tabellen) {
      if (!t.kartei) continue;
      const art = karteikartenArt({
        pfad: absolut(wurzel, e.pfad),
        frontmatter: e.daten_kopf,
        tabellenPfad: absolut(wurzel, t.kopf.pfad),
        istVorlage,
      });
      if (art.art !== KARTEIKARTEN_ARTEN.karteikarte) continue;
      t.karten.push({ eintrag: e, kennung: art.kennung });
      e.rolle = 'karteikarte';
      break;
    }
  }
  for (const t of tabellen) t.segmente.sort((a, b) => a.index - b.index);
  return tabellen;
}

// Die Datensätze einer Tabelle als Anweisungen des zweiten Schritts, dazu je
// Datensatz mit weiteren Angaben am Marker ein Hinweis (`HINWEIS_CODES`). Den
// Rest liefert der Leser des Datensatz-Blocks selbst (`attrsRest`).
function datensaetzeDer(tabelle) {
  const ziel = tabelle.kopf.pfad;
  if (tabelle.kartei) {
    const anweisungen = tabelle.karten.map((k) => ({
      tabelle: ziel,
      art: 'create',
      id: k.kennung,
      karteikarte: { aufnehmen: k.eintrag.pfad },
    }));
    return { anweisungen, hinweise: [] };
  }
  const felder = tabelle.definition.fields;
  const anweisungen = [];
  const hinweise = [];
  for (const datei of [tabelle.kopf, ...tabelle.segmente.map((s) => s.eintrag)]) {
    const rumpf = datensatzRumpf(datei.text);
    if (rumpf === null) continue;
    // 4T-003506: Ein Paket darf Windows-Zeilenenden tragen. Der Wagenrücklauf
    // gehört zum Zeilenende und nicht zum Wert; blieb er stehen, bekam jeder
    // Wert einen zusätzlichen Zeilenumbruch. Abgenommen wird genau einer je
    // Zeilenende, wie in `leseDatensaetze` (`record-auftrag-bestand.js`).
    const zeilen = rumpf.rumpf.replace(/\r\n/g, '\n').replace(/\r$/, '');
    for (const record of parseRecordBlock(zeilen, felder).records) {
      const werte = {};
      for (const zelle of zellenNachFeldern(record, felder)) werte[zelle.name] = zelle.text;
      anweisungen.push({
        tabelle: ziel,
        art: 'create',
        ...(record.id ? { id: record.id } : {}),
        werte,
      });
      if (typeof record.attrsRest === 'string' && record.attrsRest !== '')
        hinweise.push({
          code: HINWEIS_CODES.angabenAmMarker,
          tabelle: ziel,
          id: record.id || null,
          angaben: record.attrsRest,
        });
    }
  }
  return { anweisungen, hinweise };
}

// Die Art einer Datei des ersten Schritts für die Vorschau.
function dateiArt(eintrag) {
  if (eintrag.art === ART_BELEG) return DATEI_ARTEN.beleg;
  if (eintrag.art !== ART_MARKDOWN) return DATEI_ARTEN.bild;
  if (eintrag.marken.includes('database')) return DATEI_ARTEN.steckbrief;
  if (eintrag.marken.includes('table')) return DATEI_ARTEN.tabelle;
  if (eintrag.rolle === 'karteikarte') return DATEI_ARTEN.karteikarte;
  if (eintrag.marken.includes('form')) return DATEI_ARTEN.maske;
  if (eintrag.marken.includes('query')) return DATEI_ARTEN.abfrage;
  return DATEI_ARTEN.dokument;
}

// Der Inhalt, den der erste Schritt anlegt: für Steckbrief, Kopf-Datei der
// Tabellen-Form und Karteikarte der Text aus `einlese-texte.js`, für alles
// andere die Bytes des Pakets unverändert. 4T-002773 (E2): An den Schritten
// einer Tabelle stehen danach Kennung und Nummer des Pakets.
function inhaltDesErstenSchritts(eintrag, tabelle, kennung) {
  const art = dateiArt(eintrag);
  let ergebnis = null;
  if (art === DATEI_ARTEN.steckbrief) ergebnis = steckbriefOhneRollen(eintrag.text);
  else if (art === DATEI_ARTEN.tabelle && tabelle && !tabelle.kartei)
    ergebnis = tabelleOhneDatensaetze(eintrag.text);
  // 4T-002772 (E3): Die Definitions-Datei der Kartei-Form trägt die Herkunft ebenso.
  else if (art === DATEI_ARTEN.tabelle) ergebnis = definitionMitHerkunft(eintrag.text);
  else if (art === DATEI_ARTEN.karteikarte) ergebnis = karteikarteOhneKennung(eintrag.text);
  if (ergebnis === null) return { ok: true, art, inhalt: eintrag.daten };
  if (ergebnis.ok && art === DATEI_ARTEN.tabelle)
    ergebnis = definitionMitSchritten(ergebnis.text, kennung);
  if (!ergebnis.ok) {
    const eigen = [EINLESE_CODES.herkunftNichtSetzbar, EINLESE_CODES.schritteNichtSetzbar];
    const code = eigen.includes(ergebnis.code) ? ergebnis.code : EINLESE_CODES.textUnbrauchbar;
    return abweisung(code, { pfad: eintrag.pfad, grund: ergebnis.code });
  }
  return { ok: true, art, inhalt: ergebnis.text };
}

// --- Ziel, Pfade und Namen ----------------------------------------------------------------

// Die Kennung der Datenbank aus einem Steckbrief des Bereichs, sonst null.
async function kennungDes(fsp, pfad) {
  try {
    return lesePaketAngaben(String(await fsp.readFile(pfad, 'utf8'))).id;
  } catch {
    return null;
  }
}

async function bestimmeZiel({ fsp, wurzel, sicht, marken, paketKennung }) {
  if (marken.length > 0) {
    const m = marken[0];
    return abweisung(EINLESE_CODES.einlesenUnterbrochen, {
      vorgang: m.vorgang,
      paket: m.marke ? m.marke.paket : null,
    });
  }
  const steckbriefe = [...sicht.dbKindsPerFile.entries()]
    .filter(([, arten]) => Array.isArray(arten) && arten.includes('database'))
    .map(([pfad]) => pfad);
  if (steckbriefe.length === 0) return { ok: true };
  const kennung = await kennungDes(fsp, steckbriefe[0]);
  const pfad = relativerPfad(wurzel, steckbriefe[0]) || steckbriefe[0];
  if (kennung !== null && kennung === paketKennung)
    return abweisung(EINLESE_CODES.dieselbeDatenbank, { steckbrief: pfad });
  return abweisung(EINLESE_CODES.andereDatenbank, { steckbrief: pfad });
}

// Die Ordner, die vor dem ersten Schritt anzulegen sind, von oben nach unten;
// ein vorhandener Ordner muss mit aufgelösten Verknüpfungen in der Wurzel
// liegen (E4), sonst führte ein Ordner-Verweis aus dem Bereich hinaus.
async function pruefeOrdner(fsp, wurzel, pfade) {
  const alle = new Set();
  for (const pfad of pfade) {
    const teile = pfad.split('/').slice(0, -1);
    for (let i = 1; i <= teile.length; i++) alle.add(teile.slice(0, i).join('/'));
  }
  const sortiert = [...alle].sort(
    (a, b) => a.split('/').length - b.split('/').length || (a < b ? -1 : a > b ? 1 : 0),
  );
  let echteWurzel;
  try {
    echteWurzel = await fsp.realpath(path.resolve(wurzel));
  } catch {
    return abweisung(EINLESE_CODES.pfadUnzulaessig, { pfad: '' });
  }
  const fehlend = new Set();
  for (const ordner of sortiert) {
    if (fehlend.has(ordnerVon(ordner))) {
      fehlend.add(ordner);
      continue;
    }
    let stat;
    try {
      stat = await fsp.lstat(absolut(wurzel, ordner));
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        fehlend.add(ordner);
        continue;
      }
      return abweisung(EINLESE_CODES.pfadUnzulaessig, { pfad: ordner });
    }
    let echt;
    try {
      echt = await fsp.realpath(absolut(wurzel, ordner));
    } catch {
      return abweisung(EINLESE_CODES.pfadUnzulaessig, { pfad: ordner });
    }
    const relativ = path.relative(echteWurzel, echt);
    const drinnen = relativ !== '' && !relativ.startsWith('..') && !path.isAbsolute(relativ);
    if (!drinnen || !(stat.isDirectory() || stat.isSymbolicLink()))
      return abweisung(EINLESE_CODES.pfadUnzulaessig, { pfad: ordner });
  }
  return { ok: true, ordner: sortiert.filter((o) => fehlend.has(o)) };
}

// Alle Fälle gleichen Namens (AK3): ein Markdown-Dokument gegen jedes Dokument
// des Bereichs gleichen Namens ohne Endung in jedem Ordner, jede Datei gegen
// eine Datei am gleichen Pfad.
async function namensGleichheit(fsp, wurzel, sicht, eintraege) {
  const jeName = new Map();
  for (const datei of sicht.files.keys()) {
    const schluessel = namensSchluessel(datei);
    if (!jeName.has(schluessel)) jeName.set(schluessel, []);
    jeName.get(schluessel).push(path.relative(wurzel, datei).split(path.sep).join('/'));
  }
  const faelle = [];
  for (const e of eintraege) {
    const vorhanden = new Set();
    if (e.art === ART_MARKDOWN)
      for (const p of jeName.get(namensSchluessel(e.pfad)) || []) vorhanden.add(p);
    try {
      await fsp.lstat(absolut(wurzel, e.pfad));
      vorhanden.add(e.pfad);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') vorhanden.add(e.pfad);
    }
    if (vorhanden.size > 0) faelle.push({ pfad: e.pfad, vorhanden: [...vorhanden].sort() });
  }
  return faelle.sort((a, b) => (a.pfad < b.pfad ? -1 : a.pfad > b.pfad ? 1 : 0));
}

// --- Prüfung des Inhalts -----------------------------------------------------------------

// Der Befund mit Pfaden relativ zur Bereichs-Wurzel, wie beim Ausgeben.
function befundRelativ(wurzel, b) {
  const umrechnen = (p) => (typeof p === 'string' ? relativerPfad(wurzel, p) || p : p);
  return { ...b, pfad: umrechnen(b.pfad), datei: umrechnen(b.datei) };
}

// 4T-002929 (E2): `nurFuer` beschränkt Abweisung und Hinweise auf die Befunde
// der genannten Tabellen (relative Pfade); die übrigen Dateien des Inhalts
// stehen dann allein als Ziele von Verweisen in der Prüfung. Nachtrag vom
// 2026-12-23 (von der Steuerung entschieden, Antwort 111): Werte im reservierten
// Feld weisen das Paket an JEDER seiner Tabellen ab, auch an einer, die der
// Bereich schon hat; sonst gälte die Fassung als eingespielt.
async function pruefeInhalt({ wurzel, eintraege, vorlagenOrdner, belegeReisenMit, nurFuer }) {
  const dateien = eintraege.map((e) =>
    typeof e.text === 'string' && e.art === ART_MARKDOWN
      ? { pfad: e.pfad, text: e.text }
      : { pfad: e.pfad, bytes: e.daten },
  );
  const grenze = pruefeGrenzen(dateien, { belegeReisenMit });
  if (grenze) return abweisung(EINLESE_CODES.grenzen, grenze);
  const { sicht, fsp } = zugangZumInhalt(wurzel, dateien);
  const ergebnis = await pruefeKonsistenz({ fsp, wurzel, sicht, vorlagenOrdner });
  const befunde = ergebnis.befunde
    .map((b) => befundRelativ(wurzel, b))
    .filter(
      (b) =>
        !nurFuer ||
        b.code === KONSISTENZ_BEFUNDE.feldReserviert ||
        nurFuer.has(b.pfad) ||
        nurFuer.has(b.datei),
    );
  const abweisend = befunde.filter((b) => ABWEISENDE_BEFUNDE.includes(b.code));
  if (abweisend.length > 0)
    return abweisung(EINLESE_CODES.datenRegelwidrig, { befunde: abweisend });
  return { ok: true, hinweise: befunde };
}

// Die höchste Vorgangs-Kennung der mitgebrachten Belege, sonst null; über sie
// hebt das Anwenden den Zähler des Empfängers, bevor es einen Vorgang zieht.
function hoechsterVorgangDer(eintraege) {
  let hoechster = null;
  for (const e of eintraege.filter((x) => x.art === ART_BELEG)) {
    for (const b of leseBelege(e.text).belege) {
      const wert = ganzeZahl(b && b.vorgang);
      if (wert !== null && (hoechster === null || wert > hoechster)) hoechster = wert;
    }
  }
  return hoechster;
}

// --- Der Plan ----------------------------------------------------------------------------

/**
 * Bildet Vorschau und Plan eines Einlesens, ohne zu schreiben.
 *
 * @param {object} p
 * @param {string} p.wurzel Bereichs-Wurzel des Ziels.
 * @param {string} p.paketPfad Absoluter Pfad der Paket-Datei.
 * @param {Function} p.liesPaket `lesePaketDatei`.
 * @param {{files: Map, dbKindsPerFile: Map}} p.sicht Bereite Sicht des Index.
 * @param {Array<object>} p.marken Die Marken des Bereichs (`erzeugeMarken().alle`).
 * @param {string|null} [p.vorlagenOrdner]
 * @param {object} [p.fsp] Dateizugriff (`readFile`, `lstat`, `realpath`).
 * @returns {Promise<{ok: true, vorschau: object, plan: object}|{ok: false, code: string}>}
 */
async function bildePlan({
  wurzel,
  paketPfad,
  liesPaket,
  sicht,
  marken,
  vorlagenOrdner = null,
  fsp,
}) {
  const zugriff = fsp || fsPromises;
  const gelesen = await liesPaket(paketPfad, {
    erlaubteEndungen: [...paketEndungen({ belegeReisenMit: true })],
  });
  if (!gelesen.ok) return abweisung(EINLESE_CODES.paketUngueltig, pickeGrund(gelesen));
  const { inhalt } = gelesen;
  const alleGeprueft = inhalt.pruefeAlle();
  if (!alleGeprueft.ok) return abweisung(EINLESE_CODES.paketUngueltig, pickeGrund(alleGeprueft));
  const { beschreibung } = inhalt;
  const belegeReisenMit = MIT_BELEGEN.includes(beschreibung.changeRecords);

  const geordnet = ordneInhalt(inhalt);
  if (!geordnet.ok) return geordnet;
  const { eintraege } = geordnet;
  const beleg = eintraege.find((e) => e.art === ART_BELEG);
  if (beleg && !belegeReisenMit)
    return abweisung(EINLESE_CODES.belegeOhneAngabe, { pfad: beleg.pfad });
  const steckbriefe = eintraege.filter(
    (e) => e.art === ART_MARKDOWN && e.marken.includes('database'),
  );
  if (steckbriefe.length !== 1)
    return abweisung(EINLESE_CODES.steckbriefFehlt, { anzahl: steckbriefe.length });
  const steckbrief = steckbriefe[0];
  const tabellen = ordneTabellen(eintraege, wurzel, vorlagenOrdner);

  const ziel = await bestimmeZiel({
    fsp: zugriff,
    wurzel,
    sicht,
    marken,
    paketKennung: lesePaketAngaben(steckbrief.text).id || beschreibung.id,
  });
  if (!ziel.ok) return ziel;

  const erste = eintraege.filter((e) => e.rolle !== 'segment');
  const ordner = await pruefeOrdner(
    zugriff,
    wurzel,
    erste.map((e) => e.pfad),
  );
  if (!ordner.ok) return ordner;
  const faelle = await namensGleichheit(zugriff, wurzel, sicht, erste);
  if (faelle.length > 0) return abweisung(EINLESE_CODES.nameVorhanden, { faelle });

  const dateien = [];
  for (const e of erste) {
    const tabelle = tabellen.find((t) => t.kopf === e);
    const gebildet = inhaltDesErstenSchritts(e, tabelle, beschreibung.id);
    if (!gebildet.ok) return gebildet;
    dateien.push({ pfad: e.pfad, art: gebildet.art, inhalt: gebildet.inhalt });
  }
  // 4T-002772 (E5, E6): Anker-Belege und Merk-Datei; ihr Inhalt folgt beim Anwenden.
  const datensaetze = tabellen.map(datensaetzeDer);
  const da = await ergaenzeDateien(dateien, {
    tabellen,
    datensaetze,
    beschreibung,
    steckbrief: steckbrief.daten_kopf,
    fsp: zugriff,
    wurzel,
    arten: { beleg: DATEI_ARTEN.beleg, merk: DATEI_ARTEN.merkdatei },
  });
  if (da.merk) return abweisung(EINLESE_CODES.merkDateiVorhanden, { pfad: MERK_DATEI_NAME });
  if (da.belege.length > 0) return abweisung(EINLESE_CODES.nameVorhanden, { faelle: da.belege });

  const geprueft = await pruefeInhalt({ wurzel, eintraege, vorlagenOrdner, belegeReisenMit });
  if (!geprueft.ok) return geprueft;

  const hoechsterVorgang = hoechsterVorgangDer(eintraege);
  const angaben = parseSteckbrief(steckbrief.daten_kopf);
  const rollen = angaben.rollen ? Object.keys(angaben.rollen) : [];
  const paketDatei = await zugriff.readFile(paketPfad);
  const signatur = sha256(
    JSON.stringify({
      paket: sha256(paketDatei),
      ziel: 'einlesen',
      ziele: dateien.map((d) => [d.pfad, 'fehlt']),
      ordner: ordner.ordner,
    }),
  );
  const vorschau = {
    paket: {
      name: beschreibung.name,
      version: beschreibung.version,
      kennung: beschreibung.id,
      stand: beschreibung.revision,
      erstellt: beschreibung.created,
      programm: beschreibung.program,
    },
    belege: beschreibung.changeRecords,
    vorgabeRolle: angaben.defaultRole || null,
    rollen,
    dateien: dateien.map((d) => ({ pfad: d.pfad, art: d.art })),
    tabellen: tabellen.map((t, i) => ({
      pfad: t.kopf.pfad,
      form: t.kartei ? 'kartei' : 'tabelle',
      datensaetze: datensaetze[i].anweisungen.length,
    })),
    hinweise: [...geprueft.hinweise, ...datensaetze.flatMap((d) => d.hinweise)],
    signatur,
  };
  const plan = {
    paket: vorschau.paket,
    steckbrief: { pfad: steckbrief.pfad, text: steckbrief.text },
    rollenSetzen: steckbriefOhneRollen(steckbrief.text).entfernt.length > 0,
    dateien,
    ordner: ordner.ordner,
    anweisungen: datensaetze.flatMap((d) => d.anweisungen),
    tabellen: vorschau.tabellen,
    hoechsterVorgang,
    signatur,
  };
  return { ok: true, vorschau, plan };
}

module.exports = {
  EINLESE_CODES,
  HINWEIS_CODES,
  ABWEISENDE_BEFUNDE,
  DATEI_ARTEN,
  bildePlan,
  sha256,
  absolut,
  // 4T-002774: dieselbe Ordner-Prüfung für die Dateien der Aktualisierung.
  pruefeOrdner,
  // 4T-002929 (E2): die Bausteine je Tabelle für eine neue Tabelle der Aktualisierung.
  bausteine: Object.freeze({
    ordneInhalt,
    ordneTabellen,
    datensaetzeDer,
    inhaltDesErstenSchritts,
    namensGleichheit,
    pruefeInhalt,
    hoechsterVorgangDer,
  }),
};
