// 4T-002541 (Epic 3E-000267, F11 A, F10 A, M2, M4): Die reine Bestimmung des
// Migrations-Wegs — welche Schritte einer Quelle dem Ziel fehlen, wie ein Schritt
// zum Änderungs-Schritt des Schema-Auftrags wird, und ob der Eintrag, den das
// Anwenden im Ziel ergibt, dem der Quelle gleicht.
//
// **Welche Schritte fehlen (M2).** Die Schritte der Quelle mit einer Nummer über
// dem Schema-Stand des Ziels. Jeder Schritt, den beide tragen, muss in der
// stabilen Form gleich sein; trägt das Ziel einen höheren Stand als die Quelle,
// oder ist die Liste einer Seite nicht lesbar, ist der Weg nicht gangbar. Wie
// eigene Änderungen eines Empfängers zu behandeln sind, gehört zur Paketierung;
// hier wird allein angehalten.
//
// **Übersetzung (M4).** `addField` mit dem rohen Feld-Eintrag an der Stelle hinter
// `after` (Anfang bei `null`), `moveField` mit der vollen Reihenfolge,
// `renameField` mit `from` und `to`, `changeType` mit Feld, neuem Typ und
// Ziel-Tabelle, `deleteField` und `setRequired` mit dem Feld. Die Voraussetzungen
// prüft die Planung der Art; allein den erwarteten alten Typ beim Typ-Wechsel und
// das Vorgänger-Feld beim Hinzufügen prüft dieses Modul, weil die Planung sie
// nicht kennt.
//
// Reine Funktionen ohne Dateizugriff; der Ablauf steht in `schema-migration.js`.
'use strict';

const { DB_DEFAULT_COLUMN_TYPE } = require('../../shared/database/table-definition.js');
const {
  DB_SCHEMA_STEPS_KEY,
  leseSchemaSchritte,
  schemaStandVon,
} = require('../../shared/database/schema-schritte.js');
const { stabil } = require('./definitions-schutz.js');
const { SCHEMA_ARTEN, planeSchemaAenderung } = require('./schema-auftrag-plan.js');
const { planeTypWechsel } = require('./schema-typ-wechsel-plan.js');
const { planeLoeschen } = require('./schema-loeschen-plan.js');
const { planePflicht } = require('./schema-pflicht-plan.js');

// Sprachneutrale Codes eines Halts; die Abweisungen des Schema-Auftrags kommen
// unverändert mit ihren eigenen Codes zurück.
const MIGRATION_CODES = Object.freeze({
  quelleUnlesbar: 'migrationQuelleUnlesbar',
  zielUnlesbar: 'migrationZielUnlesbar',
  zielVoraus: 'migrationZielVoraus',
  schrittAbweichend: 'migrationSchrittAbweichend',
  voraussetzung: 'migrationVoraussetzung',
  eintragAbweichend: 'migrationEintragAbweichend',
});

// Gründe einer unpassenden Voraussetzung, die dieses Modul selbst feststellt.
const GRUND_CODES = Object.freeze({
  vorgaengerFehlt: 'migrationVorgaengerFehlt',
  feldFehlt: 'migrationFeldFehlt',
  typAbweichend: 'migrationTypAbweichend',
});

function halt(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

function feldIndex(fields, name) {
  const klein = String(name).toLowerCase();
  return fields.findIndex((f) => f.name.toLowerCase() === klein);
}

// Eine Schritt-Liste in der normalisierten Gestalt; null, wenn sie als Ganzes
// nicht brauchbar ist.
function normalisiert(liste) {
  if (!Array.isArray(liste)) return null;
  const gelesen = leseSchemaSchritte({ [DB_SCHEMA_STEPS_KEY]: liste });
  return gelesen.stand === null || gelesen.stand === undefined ? null : gelesen.schritte;
}

/**
 * Die Schritte der Quelle, die dem Ziel fehlen (M2).
 *
 * @param {Array<object>|null} quelle Die Schritt-Liste der Quelle, wie
 *   `parseTableDefinition` sie als `schemaSteps` liefert; `[]` beim Ausgangsstand,
 *   `null` bei einer fehlerhaften Liste.
 * @param {object} zielDefinition Die gelesene Definition des Ziels.
 * @returns {{ok: true, fehlend: Array<object>, ausgangsStand: number, stand: number}
 *   |{ok: false, code: string, schritt?: number}} `stand` ist der Stand der Quelle.
 */
function fehlendeSchritte(quelle, zielDefinition) {
  const q = normalisiert(quelle);
  if (q === null) return halt(MIGRATION_CODES.quelleUnlesbar);
  const stand = schemaStandVon(zielDefinition);
  if (stand === null) return halt(MIGRATION_CODES.zielUnlesbar);
  if (stand > q.length) return halt(MIGRATION_CODES.zielVoraus, { stand, quellStand: q.length });
  const ziel = zielDefinition.schemaSteps || [];
  for (let i = 0; i < stand; i++)
    if (stabil(ziel[i]) !== stabil(q[i]))
      return halt(MIGRATION_CODES.schrittAbweichend, { schritt: i + 1 });
  return { ok: true, fehlend: q.slice(stand), ausgangsStand: stand, stand: q.length };
}

/**
 * Der Änderungs-Schritt des Schema-Auftrags zu einem Schritt der Quelle (M4).
 *
 * @param {object} s Ein normalisierter Schritt.
 * @param {Array<{name: string, type?: string}>} fields Die Felder des Ziels.
 * @returns {{ok: true, schritt: object}|{ok: false, grund: object}}
 */
function uebersetze(s, fields) {
  const fehlt = (feld) => ({ ok: false, grund: { code: GRUND_CODES.feldFehlt, feld } });
  switch (s.op) {
    case SCHEMA_ARTEN.hinzufuegen: {
      const i = s.after === null ? -1 : feldIndex(fields, s.after);
      if (s.after !== null && i < 0)
        return { ok: false, grund: { code: GRUND_CODES.vorgaengerFehlt, feld: s.after } };
      return { ok: true, schritt: { art: s.op, eintrag: { ...s.field }, stelle: i + 1 } };
    }
    case SCHEMA_ARTEN.verschieben:
      return { ok: true, schritt: { art: s.op, reihenfolge: [...s.order] } };
    case SCHEMA_ARTEN.umbenennen:
      return { ok: true, schritt: { art: s.op, name: s.from, neuerName: s.to } };
    case SCHEMA_ARTEN.typWechsel: {
      const i = feldIndex(fields, s.field);
      if (i < 0) return fehlt(s.field);
      const typ = fields[i].type || DB_DEFAULT_COLUMN_TYPE;
      if (typ !== s.from)
        return {
          ok: false,
          grund: { code: GRUND_CODES.typAbweichend, feld: s.field, erwartet: s.from, typ },
        };
      const schritt = { art: s.op, name: s.field, typ: s.to };
      if (typeof s.target === 'string') schritt.zielTabelle = s.target;
      return { ok: true, schritt };
    }
    default:
      // deleteField und setRequired nennen allein das Feld.
      return { ok: true, schritt: { art: s.op, name: s.field } };
  }
}

/**
 * Plant einen übersetzten Schritt mit der Planung seiner Art, wie der Schema-Auftrag.
 *
 * @param {object} bestand Der (fortgeschriebene) Bestand des Ziels.
 * @param {object} schritt Der Änderungs-Schritt aus `uebersetze`.
 * @param {boolean} vorgabe M5: den Vorgabewert in die vorhandenen Datensätze übernehmen.
 * @returns {object} Der Plan der Art oder ihre Abweisung.
 */
function planeArt(bestand, schritt, vorgabe) {
  if (schritt.art === SCHEMA_ARTEN.typWechsel) return planeTypWechsel({ bestand, schritt });
  if (schritt.art === SCHEMA_ARTEN.loeschen) return planeLoeschen({ bestand, schritt });
  if (schritt.art === SCHEMA_ARTEN.pflicht) return planePflicht({ bestand, schritt });
  return planeSchemaAenderung({ bestand, schritt, vorgabeUebernehmen: vorgabe === true });
}

/**
 * Gleicht der Eintrag, den das Anwenden im Ziel ergibt, dem Schritt der Quelle
 * (stabile Form, gleiche Nummer)? Beide gehen durch dieselbe Normalisierung wie
 * beim Lesen.
 *
 * @param {object} eintrag Der Eintrag ohne Nummer.
 * @param {object} quellSchritt Der normalisierte Schritt der Quelle.
 * @returns {boolean}
 */
function eintragGleich(eintrag, quellSchritt) {
  const [gelesen] = normalisiert([{ ...eintrag, n: 1 }]) || [];
  return !!gelesen && stabil({ ...gelesen, n: quellSchritt.n }) === stabil(quellSchritt);
}

module.exports = {
  MIGRATION_CODES,
  GRUND_CODES,
  fehlendeSchritte,
  uebersetze,
  planeArt,
  eintragGleich,
};
