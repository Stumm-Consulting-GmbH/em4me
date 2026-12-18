// 4T-002775 (Epic 3E-000269, Entwurf E1): die Lieferung einer Aktualisierung
// aus der Paket-Datei.
//
// Zuständigkeit in einem Satz: eine Paket-Datei auf demselben Weg wie das
// Einlesen lesen und ordnen und daraus die Lieferung bilden, die
// `paket-aktualisieren.js` in seiner Form-Prüfung verlangt.
//
// **Lesen**: dieselben erlaubten Endungen mit Belegen, dieselbe Prüfung aller
// Prüfsummen, dieselben Bausteine `ordneInhalt` und `ordneTabellen` wie in
// `bildePlan`; nichts davon steht hier ein zweites Mal.
//
// **Lieferung**: je Tabelle des Pakets ihr Name ohne Endung, die Ablage-Form,
// der Behälter `db-table` aus dem Kopf der Tabellen-Datei und ihre Dateien:
// Tabellen-Datei, Folge-Segmente, Karteikarten und die Beleg-Dateien. Eine
// Beleg-Datei gehört nach der Begleitdatei-Regel zu genau der Datei, deren
// Begleitdatei sie ist (gleicher Ordner, gleicher Name, Endung `.mddl`), also
// zur Tabellen-Datei oder zu einer Karteikarte; ein Beleg ohne solche Datei
// gehört keiner Tabelle. Dazu der Steckbrief und die Masken und
// Abfrage-Dateien. Die Texte sind die gelesenen Bytes als UTF-8, damit die
// Prüfsummen der Beschreibung auf sie passen.
//
// Kein Electron, kein Schreiben; jede Abweisung im Code-Schema des Einlesens,
// nie ein Wurf nach außen.
'use strict';

const { lesePaketDatei } = require('../paket/paket-datei.js');
const { pathCompareKey } = require('../../shared/platform.js');
const { DB_TABLE_KEY } = require('../../shared/database/behaelter.js');
const { MDDL_EXT, companionPathFor } = require('../../shared/markdown-data-family.js');
const {
  paketEndungen,
  ART_MARKDOWN,
  ART_BELEG,
} = require('../../shared/database/paket-positivliste.js');
const { EINLESE_CODES, bausteine } = require('./paket-einlesen-plan.js');
const { abweisung, MIT_BELEGEN } = require('./paket-einlesen-codes.js');
const { ohneEndung } = require('./paket-einlesen-herkunft.js');

const istObjekt = (w) => w !== null && typeof w === 'object' && !Array.isArray(w);
const alsDatei = (e) => ({ pfad: e.pfad, text: e.text });

function grundDes(fehler) {
  return fehler && fehler.message ? fehler.message : String(fehler);
}

// Die Dateien einer Tabelle in der Reihenfolge Kopf, Segmente, Karten, Belege;
// `belege` ordnet je Vergleichs-Schlüssel des Beleg-Pfades den Eintrag zu.
function dateienDer(t, belege, vergeben) {
  const eigene = [t.kopf, ...t.segmente.map((s) => s.eintrag), ...t.karten.map((k) => k.eintrag)];
  const dateien = [];
  for (const e of eigene) {
    if (vergeben.has(pathCompareKey(e.pfad))) continue;
    vergeben.add(pathCompareKey(e.pfad));
    dateien.push(alsDatei(e));
  }
  for (const e of [t.kopf, ...t.karten.map((k) => k.eintrag)]) {
    const beleg = belege.get(pathCompareKey(companionPathFor(e.pfad, MDDL_EXT)));
    if (!beleg || vergeben.has(pathCompareKey(beleg.pfad))) continue;
    vergeben.add(pathCompareKey(beleg.pfad));
    dateien.push(alsDatei(beleg));
  }
  return dateien;
}

function bildeLieferung(beschreibung, eintraege, tabellen) {
  const belege = new Map(
    eintraege.filter((e) => e.art === ART_BELEG).map((e) => [pathCompareKey(e.pfad), e]),
  );
  const vergeben = new Set();
  const lieferTabellen = {};
  for (const t of tabellen) {
    const kopf = t.kopf.daten_kopf ? t.kopf.daten_kopf[DB_TABLE_KEY] : null;
    lieferTabellen[ohneEndung(t.kopf.pfad)] = {
      storage: t.kartei ? 'cards' : 'table',
      behaelter: istObjekt(kopf) ? kopf : {},
      dateien: dateienDer(t, belege, vergeben),
    };
  }
  const markdown = eintraege.filter((e) => e.art === ART_MARKDOWN);
  const steckbrief = markdown.find((e) => e.marken.includes('database'));
  const dateien = markdown
    .filter((e) => !e.rolle && e.marken.some((m) => m === 'form' || m === 'query'))
    .filter((e) => !e.marken.includes('table') && !e.marken.includes('database'))
    .map(alsDatei);
  return {
    beschreibung,
    tabellen: lieferTabellen,
    ...(steckbrief ? { steckbrief: { text: steckbrief.text } } : {}),
    dateien,
  };
}

/**
 * Liest eine Paket-Datei und bildet daraus die Lieferung einer Aktualisierung.
 *
 * @param {object} a
 * @param {string} a.paketPfad Absoluter Pfad der Paket-Datei.
 * @param {string} a.wurzel Wurzel des Bereichs, für die Ordnung der Karteikarten.
 * @param {string|null} [a.vorlagenOrdner] Vorlagen-Ordner des Bereichs.
 * @param {Function} [a.liesPaket] Leser der Paket-Datei, Vorgabe `lesePaketDatei`.
 * @returns {Promise<{ok: true, lieferung: object}|{ok: false, code: string}>}
 */
async function liesLieferung({ paketPfad, wurzel, vorlagenOrdner = null, liesPaket }) {
  try {
    const lies = typeof liesPaket === 'function' ? liesPaket : lesePaketDatei;
    const gelesen = await lies(paketPfad, {
      erlaubteEndungen: [...paketEndungen({ belegeReisenMit: true })],
    });
    if (!gelesen.ok)
      return abweisung(EINLESE_CODES.paketUngueltig, {
        grund: gelesen.grund,
        einzelheit: gelesen.einzelheit,
      });
    const { inhalt } = gelesen;
    const geprueft = inhalt.pruefeAlle();
    if (!geprueft.ok)
      return abweisung(EINLESE_CODES.paketUngueltig, {
        grund: geprueft.grund,
        einzelheit: geprueft.einzelheit,
      });
    const { beschreibung } = inhalt;
    const geordnet = bausteine.ordneInhalt(inhalt);
    if (!geordnet.ok) return geordnet;
    const { eintraege } = geordnet;
    const beleg = eintraege.find((e) => e.art === ART_BELEG);
    if (beleg && !MIT_BELEGEN.includes(beschreibung.changeRecords))
      return abweisung(EINLESE_CODES.belegeOhneAngabe, { pfad: beleg.pfad });
    const steckbriefe = eintraege.filter(
      (e) => e.art === ART_MARKDOWN && e.marken.includes('database'),
    );
    if (steckbriefe.length > 1)
      return abweisung(EINLESE_CODES.steckbriefFehlt, { anzahl: steckbriefe.length });
    const tabellen = bausteine.ordneTabellen(eintraege, wurzel, vorlagenOrdner);
    return { ok: true, lieferung: bildeLieferung(beschreibung, eintraege, tabellen) };
  } catch (err) {
    return abweisung(EINLESE_CODES.paketUngueltig, { grund: grundDes(err) });
  }
}

module.exports = { liesLieferung };
