// 4T-002541 (Epic 3E-000267, F11 A, F10 A, F13 A, S1, S7; M1 bis M8): Der
// Migrations-Weg — die Schema-Schritte einer Kopie (Quelle) auf eine ältere Kopie
// derselben Tabelle (Ziel) anwenden, ohne Datenverlust.
//
// **Ein Auftrag für alle fehlenden Schritte (M3, S1).** Die Schritte werden
// nacheinander geplant, jeder auf dem Bestand, den der vorige ergibt, im Speicher
// und mit der Planung des Schema-Auftrags für seine Art. Danach geht alles als
// **ein** Auftrag des Absichts-Protokolls an die Klammer
// (`fuehreSchritteAus` des Schema-Auftrags): je Datei ihr letzter geplanter
// Stand, ganz oder gar nicht, unter denselben Vorbedingungen, Sperren und
// Abweisungen wie der geführte Weg. Ein Halt an irgendeinem Schritt schreibt
// nichts, auch die früheren Schritte nicht.
//
// **Fortschreibung des Bestands.** Nach jedem Schritt entsteht der Bestand für den
// nächsten aus `bestandNachPlan` (`schema-regel-wirkung.js`): neue Texte aller
// Dateien des Plans, Datensätze der Segmente und Karteikarten unter der neuen
// Definition. Die Definition wird dafür aus dem neuen Text der Tabellen-Datei
// gelesen, **nachdem** der Schritt eingetragen ist, damit der nächste Eintrag die
// nächste Nummer trägt. Die Planungen lesen vom Bestand allein `fields`,
// `definition` und `dateien`; mehr schreibt die Fortschreibung nicht fort.
//
// **Der Eintrag im Ziel (M4, M5).** Je Schritt wird aus der Beschreibung der Art
// der Eintrag gebildet, wie der geführte Weg ihn schreibt, und gegen den Schritt
// der Quelle gehalten; weicht er ab, hält der Lauf. `fillDefault` kommt dabei aus
// der Quelle: Es sagt, dass die Quelle den Vorgabewert übernommen hat, und reist
// auch dann weiter, wenn das Ziel keine Datensätze hat, damit beide Listen gleich
// bleiben. Ebenso `dropped` beim Typ-Wechsel (Nacharbeit vom 2026-11-06): Der
// geführte Weg nennt dort die zum neuen Typ unpassenden Angaben, der Text-Weg die,
// die der Anwender im selben Speichern entfernt hat; beides ist die Folge an der
// Quelle und keine Eingabe des Anwendens. Was im Ziel tatsächlich entfiel, steht
// in seinem Beleg. Art, Feld, alter und neuer Typ und Ziel-Tabelle müssen weiter
// gleichen.
//
// **Belege (M6).** Je angewandtem Schritt ein Definitions-Beleg mit denselben
// Angaben wie auf dem geführten Weg (Nummer des Schritts, Art, Feld, Umfang, beim
// Löschen die entfernten Werte), alle mit demselben Vorgang unter derselben Marke.
//
// **Reichweite (M7).** Die Tabelle selbst: Definition samt den Angaben, die die
// Planung mitzieht, alle Datensätze aller Segmente oder Karteikarten und die
// Beleg-Datei. Verwendungen in anderen Dateien des Bereichs zieht der Weg nicht
// nach; was danach einen alten Namen nennt, meldet die Konsistenz-Prüfung.
//
// **Ohne Aufrufer (M8, F13 A).** Nicht verdrahtet, kein Kanal; Öffnen, Einlesen
// und Index wenden nie einen Schritt an. Die Bedienung kommt mit der Paketierung.
'use strict';

const { pathCompareKey } = require('../../shared/platform.js');
const { extractFrontmatter } = require('../../shared/markdown/frontmatter.js');
const { parseTableDefinition } = require('../../shared/database/table-definition.js');
const { bestandNachPlan } = require('./schema-regel-wirkung.js');
const { pruefeZiel, zaehleUngueltige } = require('./schema-typ-wechsel.js');
const { schrittEintrag, trageEintragEin } = require('./schema-schritt-eintrag.js');
const {
  SCHRITT_PAKET_KEY,
  SCHRITT_PAKET_NR_KEY,
} = require('../../shared/database/schema-schritte.js');
const {
  MIGRATION_CODES,
  fehlendeSchritte,
  uebersetze,
  planeArt,
  eintragGleich,
} = require('./schema-migration-plan.js');

function halt(code, mehr) {
  return { ok: false, code, ...(mehr || {}) };
}

// Die Angaben, die die Folge an der Quelle beschreiben und keine Eingabe des
// Anwendens sind, übernimmt der im Ziel gebildete Eintrag aus der Quelle:
// `fillDefault` (M5) und, Nacharbeit vom 2026-11-06, `dropped` beim Typ-Wechsel;
// seit 4T-002773 (E1) auch Kennung und Nummer eines Pakets, damit ein Schritt aus
// einem Paket zwischen zwei Kopien des Empfängers seine Herkunft behält.
// Die Reihenfolge der Angaben bleibt die von `schrittEintrag`, die beiden
// Angaben des Pakets stehen am Ende.
function ausDerQuelle(eintrag, q) {
  if (!eintrag) return null;
  const paket =
    q[SCHRITT_PAKET_KEY] === undefined
      ? {}
      : {
          [SCHRITT_PAKET_KEY]: q[SCHRITT_PAKET_KEY],
          [SCHRITT_PAKET_NR_KEY]: q[SCHRITT_PAKET_NR_KEY],
        };
  if (eintrag.op === 'addField' && q.fillDefault === true) eintrag.fillDefault = true;
  if (eintrag.op !== 'changeType') return { ...eintrag, ...paket };
  const { dropped: _ziel, target, ...rest } = eintrag;
  const dropped = Array.isArray(q.dropped) ? q.dropped : [];
  return {
    ...rest,
    ...(dropped.length > 0 ? { dropped: [...dropped] } : {}),
    ...(target !== undefined ? { target } : {}),
    ...paket,
  };
}

/**
 * Plant die fehlenden Schritte auf dem Bestand des Ziels (M2 bis M6), im Speicher.
 *
 * @param {object} bestand Der unter der Sperre gelesene Bestand des Ziels.
 * @param {Array<object>|null} quelle Die Schritt-Liste der Quelle.
 * @param {{sicht: object|null, zaehle: Function}} hilfen Vom Schema-Auftrag.
 * @returns {Promise<object>} Der Mehr-Schritt-Plan für `fuehreSchritteAus` oder ein Halt.
 */
async function planeFolge(bestand, quelle, hilfen) {
  const fehlt = fehlendeSchritte(quelle, bestand.definition);
  if (!fehlt.ok) return fehlt;
  const gelesen = new Map(bestand.dateien.map((dt) => [pathCompareKey(dt.pfad), dt.text]));
  const dateien = new Map();
  const schritte = [];
  let aktuell = bestand;
  for (const q of fehlt.fehlend) {
    const n = q.n;
    const uebersetzt = uebersetze(q, aktuell.fields);
    if (!uebersetzt.ok) return halt(MIGRATION_CODES.voraussetzung, { schritt: n, ...uebersetzt });
    const plan = planeArt(aktuell, uebersetzt.schritt, q.fillDefault === true);
    if (!plan.ok) return halt(MIGRATION_CODES.voraussetzung, { schritt: n, grund: plan });
    const ohneZiel = plan.typWechsel ? pruefeZiel(hilfen.sicht, plan.typWechsel.ziel) : null;
    if (ohneZiel !== null)
      return halt(MIGRATION_CODES.voraussetzung, { schritt: n, grund: ohneZiel });
    const kopf = plan.dateien.find((dt) => dt.rolle === 'kopf');
    const eintrag = kopf
      ? ausDerQuelle(
          schrittEintrag(
            plan.beschreibung,
            plan.definition.fields.map((f) => f.name),
          ),
          q,
        )
      : null;
    if (!eintrag || !eintragGleich(eintrag, q))
      return halt(MIGRATION_CODES.eintragAbweichend, { schritt: n });
    const eingetragen = trageEintragEin(kopf.neu, eintrag);
    if (!eingetragen.ok || eingetragen.schritt !== n)
      return halt(MIGRATION_CODES.eintragAbweichend, {
        schritt: n,
        ...(eingetragen.ok ? {} : { grund: { code: eingetragen.code } }),
      });
    kopf.neu = eingetragen.text;
    // Die Zahlen des Belegs, mit derselben Zählung wie auf dem geführten Weg.
    const wirkung = plan.typWechsel || plan.pflicht ? await hilfen.zaehle(aktuell, plan) : null;
    schritte.push({
      plan,
      schritt: n,
      ungueltig: plan.typWechsel
        ? zaehleUngueltige(wirkung.befunde.nachher, plan.typWechsel.feld).ungueltig
        : undefined,
      regelwidrig: plan.pflicht ? wirkung.zahl : undefined,
    });
    for (const dt of plan.dateien) {
      const k = pathCompareKey(dt.pfad);
      dateien.set(k, { pfad: dt.pfad, gelesen: gelesen.get(k), neu: dt.neu, rolle: dt.rolle });
    }
    const definition = parseTableDefinition(extractFrontmatter(kopf.neu).data);
    aktuell = bestandNachPlan(aktuell, { ...plan, definition });
  }
  return {
    ok: true,
    dateien: [...dateien.values()].filter((dt) => dt.neu !== dt.gelesen),
    schritte,
    ergebnis: {
      angewandt: schritte.map((s) => s.schritt),
      ausgangsStand: fehlt.ausgangsStand,
      stand: fehlt.stand,
    },
  };
}

/**
 * Erzeugt den Migrations-Weg über einem Schema-Auftrag.
 *
 * @param {{schemaAuftrag: {fuehreSchritteAus: Function}}} deps
 * @returns {{migriereTabelle: Function}}
 */
function erzeugeSchemaMigration(deps) {
  const auftrag = deps && deps.schemaAuftrag;
  if (!auftrag || typeof auftrag.fuehreSchritteAus !== 'function')
    throw new TypeError('erzeugeSchemaMigration: schemaAuftrag ist Pflicht');

  /**
   * Wendet die Schritte der Quelle auf die Ziel-Tabelle an (M1).
   *
   * @param {string} bereichsWurzel Wurzel des Bereichs des Ziels.
   * @param {string} tabelle Pfad der Ziel-Tabellen-Datei, relativ zur Wurzel.
   * @param {Array<object>|null} schritte Die Schritt-Liste der Quelle, wie
   *   `parseTableDefinition` sie als `schemaSteps` liefert (`[]` beim Ausgangsstand,
   *   `null` bei einer fehlerhaften Liste).
   * @returns {Promise<object>} `{ok: true, vorgang, dateien, angewandt, ausgangsStand,
   *   stand}` (bei nichts zu tun `vorgang: null`, `angewandt: []`) oder ein Halt
   *   `{ok: false, code, schritt?, grund?}`; ein Halt schreibt nichts.
   */
  function migriereTabelle(bereichsWurzel, tabelle, schritte) {
    return auftrag.fuehreSchritteAus(bereichsWurzel, {
      tabelle,
      plane: (bestand, hilfen) => planeFolge(bestand, schritte, hilfen),
    });
  }

  return { migriereTabelle };
}

module.exports = { MIGRATION_CODES, erzeugeSchemaMigration, planeFolge };
