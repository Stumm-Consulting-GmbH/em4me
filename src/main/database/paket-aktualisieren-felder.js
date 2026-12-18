// 4T-002773 (Epic 3E-000269, Entwurf E4 bis E8, E11): Wortschatz und Feld-Werkzeug
// der Aktualisierung aus einer neuen Fassung des Pakets.
//
// Zuständigkeit in einem Satz: die Codes, Meldungs-Arten, Wahlen und Bericht-Arten
// der Aktualisierung festlegen und die reinen Operationen auf einer Feld-Liste
// bereitstellen (Schritt anwenden, Reihenfolge mit verbundenen Feldern), auf denen
// die Einordnung in paket-aktualisieren-plan.js aufbaut.
//
// Rein: kein Dateizugriff, kein Electron; Codes mit Angaben, keine Texte.
'use strict';

const { DB_DEFAULT_COLUMN_TYPE } = require('../../shared/database/table-definition.js');

/** Die Codes eines Halts oder einer Abweisung der Aktualisierung (E4, E11). */
const AKTUALISIEREN_CODES = Object.freeze({
  fremdesPaket: 'aktualisierungFremdesPaket',
  nichtNeuer: 'aktualisierungNichtNeuer',
  paketKuerzer: 'aktualisierungPaketKuerzer',
  geschichteAbweichend: 'aktualisierungGeschichteAbweichend',
  ohneZuordnung: 'aktualisierungOhneZuordnung',
  schrittFremd: 'aktualisierungSchrittFremd',
  // 4T-002929 (E1): eine neue Tabelle ohne oder mit unbrauchbaren Dateien.
  neueTabelleOhneDateien: 'aktualisierungNeueTabelleOhneDateien',
  neueTabelleUngueltig: 'aktualisierungNeueTabelleUngueltig',
  // 4T-002929 (E5): Datenschritt fehlt, Wiederholen mit anderer Fassung oder
  // über einer Tabelle, die schon Datensätze trägt.
  ohneDatenSchritt: 'aktualisierungOhneDatenSchritt',
  datenAnderesPaket: 'aktualisierungDatenAnderesPaket',
  datenTabelleNichtLeer: 'aktualisierungDatenTabelleNichtLeer',
});

/** Die Arten einer Meldung (E5). */
const MELDUNGS_ARTEN = Object.freeze({
  beruehrt: 'touched',
  ohneSchritt: 'changedWithoutStep',
  geloescht: 'deletedByRecipient',
  gleicherName: 'sameName',
  nichtAnwendbar: 'notApplicable',
  angabenEntfielen: 'droppedAttributes',
});

/** Die beiden Wahlen je Meldung (F16 A). */
const WAHLEN = Object.freeze({ nicht: 'decline', uebernehmen: 'accept' });

/** Die Arten der Einträge im Bericht. */
const BERICHT_ARTEN = Object.freeze({
  vomErstellerEntfernt: 'removedByCreator',
  nichtGekommen: 'notArrived',
  ohneZeile: 'packageFieldWithoutRow',
  ablageAbweichend: 'storageDiffers',
});

const ASPEKT_DER_ART = Object.freeze({
  renameField: 'name',
  changeType: 'type',
  setRequired: 'required',
  moveField: 'order',
  addField: 'exists',
});

const klein = (n) => String(n).toLowerCase();
const gleich = (a, b) => typeof a === 'string' && typeof b === 'string' && klein(a) === klein(b);
const kopie = (wert) => JSON.parse(JSON.stringify(wert));
const typVon = (f) => (f && typeof f.type === 'string' ? f.type : DB_DEFAULT_COLUMN_TYPE);

function halt(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

// Die Felder eines Behälters als einfache Liste {name, type, required, eintrag}.
function felderVon(behaelter) {
  const roh = behaelter && Array.isArray(behaelter.fields) ? behaelter.fields : [];
  return roh
    .filter((f) => f && typeof f.name === 'string')
    .map((f) => ({ name: f.name, type: typVon(f), required: f.required === true, eintrag: f }));
}

const finde = (felder, name) => felder.find((f) => gleich(f.name, name)) || null;

// Wendet einen Schritt auf eine Feld-Liste an (Seite des Pakets oder Simulation
// beim Empfänger); liefert die neue Liste.
function wendeAn(felder, s) {
  const neu = felder.map((f) => ({ ...f }));
  const i = (name) => neu.findIndex((f) => gleich(f.name, name));
  if (s.op === 'addField') {
    const stelle = s.after === null ? 0 : i(s.after) + 1;
    const { origin: _o, ...eintrag } = s.field;
    neu.splice(stelle, 0, {
      name: s.field.name,
      type: typVon(s.field),
      required: s.field.required === true,
      eintrag,
    });
  } else if (s.op === 'renameField' && i(s.from) >= 0) neu[i(s.from)].name = s.to;
  else if (s.op === 'changeType' && i(s.field) >= 0) neu[i(s.field)].type = s.to;
  else if (s.op === 'setRequired' && i(s.field) >= 0) neu[i(s.field)].required = true;
  else if (s.op === 'deleteField' && i(s.field) >= 0) neu.splice(i(s.field), 1);
  else if (s.op === 'moveField')
    return s.order.map((n) => neu.find((f) => gleich(f.name, n))).filter(Boolean);
  return neu;
}

// Die volle Reihenfolge beim Empfänger, wenn die verbundenen Felder in der
// Folge `verbunden` stehen sollen: Eigene Felder behalten ihren Platz hinter
// ihrem jetzigen Vorgänger (E5.7).
function reihenfolgeMit(felder, verbunden) {
  const ergebnis = [...verbunden];
  const istVerbunden = (n) => verbunden.some((v) => gleich(v, n));
  felder.forEach((f, k) => {
    if (istVerbunden(f.name)) return;
    const vor = k === 0 ? null : felder[k - 1].name;
    const stelle = vor === null ? 0 : ergebnis.findIndex((n) => gleich(n, vor)) + 1;
    ergebnis.splice(stelle, 0, f.name);
  });
  return ergebnis;
}

module.exports = {
  AKTUALISIEREN_CODES,
  MELDUNGS_ARTEN,
  WAHLEN,
  BERICHT_ARTEN,
  ASPEKT_DER_ART,
  klein,
  gleich,
  kopie,
  typVon,
  halt,
  felderVon,
  finde,
  wendeAn,
  reihenfolgeMit,
};
