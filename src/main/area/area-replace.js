// 4T-001524 (Epic 3E-000169): Bereichsweites Ersetzen im Hauptprozess.
//
// Hier schreibt die Anwendung zum ersten Mal viele fremde Dateien auf einmal,
// ohne dass ein Anwender jede davon geöffnet hätte. Das prägt jede Festlegung
// dieses Moduls; die Reihenfolge unten ist die ihrer Wichtigkeit.
//
// **Positionen statt Inhalten.** Der Renderer schickt Muster, Flags, den
// Ersetzungs-Text und die ausgewählten Fundstellen als Datei mit Offsets.
// Gelesen und geschrieben wird ausschließlich hier — Dateizugriff gehört in
// den Hauptprozess (Prozess-Schnitt der Entwicklungsrichtlinien), und ein
// Auftrag, der Datei-Inhalte über die Brücke trüge, wäre bei tausend Dateien
// zudem unbezahlbar.
//
// **Die Bereichs-Grenze wird dort geprüft, wo geschrieben wird.** Je Ziel und
// unabhängig davon, was der Renderer schickt (`isInsideArea`, Muster
// `area:createFile` und `area:trashFile`). Ein Ziel außerhalb der Wurzel wird
// abgewiesen und nicht etwa stillschweigend übersprungen: Der Unterschied
// zwischen «nicht gemacht» und «nicht gemeldet» ist genau der, an dem ein
// Anwender einen Datenverlust zu spät bemerkt.
//
// **Die Sicherung ist Teil des Schreibvorgangs, nicht eine Option daneben**
// (Entscheidung E3 des Epics). Vor JEDEM Schreiben liegt der Vor-Stand in der
// Versionshistorie, auch bei abgeschalteter Historisierung — der dritte
// Zwangs-Sicherungs-Fall neben dem erzwungenen Überschreiben und dem geteilten
// Dokument (`src/main/ipc/files.js`). Schlägt die Sicherung fehl, unterbleibt
// das Schreiben dieser Datei. Eine ungesicherte Änderung entsteht nicht.
//
// **Der Bezugs-Stand entscheidet, ob überhaupt geschrieben wird.** Ein Offset
// gilt nur in dem Text, in dem die Suche ihn ermittelt hat. Deshalb wird je
// Datei frisch gelesen und mit genau diesem Stand verglichen
// (`suchStandFuer`); jede Abweichung führt zur Meldung statt zum Schreiben.
// Der Vergleich läuft über den ROHEN Text samt BOM und CRLF, denn die Offsets
// der Suche zählen ebenso — und dadurch bleiben beide von selbst erhalten.
//
// **4T-001671: Der Vergleich läuft auf der Ebene, auf der ermittelt wurde.**
// Trägt eine Datei einen Datensatz-Block, hält der Vorrat sie ohne dessen
// Inhalt; sein Text ist mit keiner Datei zeichengleich, und ein roher Vergleich
// müsste zwangsläufig scheitern und «fremd geändert» melden, obwohl niemand
// etwas geändert hat. Für einen solchen Bezugs-Stand wird der frisch gelesene
// Text derselben Bereinigung unterzogen und **zusätzlich die Rücknahme-Karte
// verglichen**: Sie ist die Rechnung, mit der die Offsets entstanden sind, und
// eine Änderung INNERHALB des Datenblocks verschiebt jede Fundstelle dahinter,
// ohne den bereinigten Text anzutasten. Beides gleich heißt: derselbe Stand.
//
// **Best-Effort über die Dateien hinweg**, wie bei der Verweis-Nachführung
// (`documents/link-update.js`): Ein Fehlschlag je Datei stoppt den Lauf nicht,
// sondern erscheint im Ergebnis. Ein Lauf über zweihundert Dateien, den die
// einundfünfzigste zum Abbruch bringt, hinterließe einen Zustand, den niemand
// beschreiben kann.
//
// **4T-002878 (Epic 3E-000451): Reihe und Vergleich vor dem Schreiben.** Je
// Datei läuft der Ablauf ab dem Lesen im Platz dieser Datei, geschrieben wird
// über `ersetzeVerglichen` mit dem gelesenen Stand. Weicht er ab, liest der Weg
// neu und schreibt nur, wenn die Datei wieder dem Stand der Suche gleicht;
// höchstens dreimal. Die Zwangs-Sicherung läuft im Baustein nach Vergleich und
// Urteil des Definitions-Schutzes, unmittelbar vor dem Schreiben.
//
// Eigener Zustand: keiner.
'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');

// 4T-002878 (Epic 3E-000451): Geschrieben wird über den zentralen Baustein.
const {
  inDerReihe,
  ersetzeVerglichen,
  mitErneutemVersuch,
  urteileDefinitionVorab,
  mitBegleitdatei,
} = require('../documents/schreib-reihe');
const { KEIN_UTF8 } = require('../documents/text-bytes');
const { isInsideArea } = require('./area-path');
const { readPartLine } = require('../../shared/document-parts.js');
// 4T-001526 (Epic 3E-000169): Die Ersetzungs-Regel selbst liegt seit dem
// zweiten Aufrufer (Puffer offener Reiter) im geteilten Kern.
const {
  baueSuchAusdruck,
  kommentarSchutzAus,
  wendeErsetzungenAn,
} = require('../../shared/ersetzen-kern.js');
const { suchStandFuer, gibBereichsVorratFrei } = require('./area-search.js');
// 4T-001671: dieselbe Bereinigung, mit der der Bezugs-Stand entstanden ist.
const { bereinigeSuchtext } = require('./area-search-datensaetze.js');
const { kommentarSperre } = require('../index/index-kommentare.js');
// 4T-001531 (Epic 3E-000175): Der Frontmatter-Anteil der Tag-Umbenennung. Die
// Regel liegt im geteilten Modul, der Schreibweg hier.
const { benenneTagImFrontmatterUm } = require('../../shared/tag-erkennung.js');
const { writeFrontmatter } = require('../../shared/markdown/frontmatter.js');
const selbstSchreib = require('../documents/self-write');

// 4T-000947: dieselbe Instanz wie in der Verdrahtung (Modul-Singleton über den
// Require-Cache), Muster aus link-update.js.
const markSelfWriting = selbstSchreib.merke;

// Die Historie arbeitet auf dem um BOM und CRLF bereinigten Text — symmetrisch
// zu `file:read` und zu `save-guard.normalizeForCompare`. Geschrieben wird
// dagegen der rohe Text; sonst normalisierte ein Ersetzen fremde Dateien still
// mit, die noch nie jemand geöffnet hat.
function normalisiere(text) {
  return text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

// Wurzel-relativer, portabler ('/') und NFC-normalisierter Schlüssel — dieselbe
// Form wie im Vorrat der Suche, damit beide dieselbe Datei gleich benennen.
function relPfad(absPfad, wurzel) {
  return path.relative(wurzel, absPfad).split(path.sep).join('/').normalize('NFC');
}

// Such-Text und Sperr-Stellen für den Kern (4T-003046): gesperrt ist jede
// Stelle, die das Leeren der Kommentare betrifft. Ohne Kommentar leer. Der
// Baustein ist mit dem Puffer-Weg geteilt (ersetzen-kern.js).
//
// Nur das einfache Ersetzen aus der Bereichssuche bekommt den Schutz
// (Zweitblick zu 4T-003046, Runde 2, Befund 1): Dessen Fundstellen stammen aus
// dem Text mit geleerten Kommentaren. Die Tag-Umbenennung und das Sichern der
// Kalender-Werte ermitteln ihre Fundstellen dagegen im rohen Text; ein Fund in
// einem Kommentar fände im Such-Text keinen Treffer, und die ganze Datei fiele
// mit «offsetUngueltig» aus. Sie schreiben wie bisher auch im Kommentar.
//
// 4T-003138: Gesperrt sind auch die Zeilenumbrüche, die in einem Kommentar
// liegen; der geleerte Text allein zeigt sie nicht (`kommentarSperre`).
function kommentarSchutz(roh, ziel, tag) {
  if (ziel.ersetzungen !== undefined || (tag && tag.alt && tag.neu)) return {};
  const { leer, umbrueche } = kommentarSperre(roh);
  return kommentarSchutzAus(roh, leer, umbrueche);
}

/**
 * Baut die Ersetzen-Strecke.
 *
 * @param {object} deps Abhängigkeiten aus der Verdrahtung.
 * @param {Function} deps.resolveHistoryFor Auflösung der Historisierungs-Schaltung.
 * @param {Function} deps.recordMddOnSave Protokollierung einer Speicherung.
 * @param {Function} [deps.definitionsRueckfrage] Rückfrage bei geänderter Definition (4T-002539).
 * @param {Function} [deps.definitionsBeleg] Beleg einer geänderten Definition (4T-002539).
 * @returns {{ersetzeImBereich: Function}} Der Lauf über einen Bereich.
 */
// 4T-001671: Ist der frisch gelesene Text derselbe Stand, auf dem die
// Fundstellen ermittelt wurden?
//
// Bei einem rohen Bezugs-Stand (offener Puffer, Datei ohne Datensatz-Block) ist
// das der zeichengenaue Vergleich wie bisher. Bei einem bereinigten Stand wird
// derselbe Schnitt auf den gelesenen Text angewandt und neben dem Text auch die
// Ruecknahme-Karte verglichen: Ohne sie bliebe eine Aenderung innerhalb des
// Datenblocks unbemerkt, obwohl sie jede Fundstelle dahinter verschiebt.
function istDerselbeStand(roh, bezug) {
  if (!bezug || typeof bezug.text !== 'string') return false;
  if (bezug.ebene !== 'bereinigt') return roh === bezug.text;
  const b = bereinigeSuchtext(roh);
  if (!b) return false;
  if (b.text !== bezug.text) return false;
  return gleicheKarte(b.karte, bezug.karte);
}

function gleicheKarte(a, b) {
  const x = Array.isArray(a) ? a : [];
  const y = Array.isArray(b) ? b : [];
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) {
    if (x[i].ab !== y[i].ab || x[i].verschiebung !== y[i].verschiebung) return false;
  }
  return true;
}

function createAreaReplace(deps) {
  // 4T-002878: Der Schutz der Definition läuft über die Einhänge-Stelle des
  // Bausteins (4T-002906), je Schreibvorgang genau einmal; der eigene Aufruf
  // aus 4T-002310 ist entfallen.
  const { resolveHistoryFor, recordMddOnSave, definitionsRueckfrage, definitionsBeleg } = deps;

  // Ein Ziel. Liefert die Zeile, die im Ergebnis erscheint:
  //   { art: 'geaendert', anzahl }  geschrieben
  //   { art: 'veraendert' }         seit der Vorschau geändert, nicht geschrieben
  //   { art: 'fehler', grund }      abgewiesen oder fehlgeschlagen
  //   { art: 'nichts' }             nichts zu tun (kein Offset, gleicher Text)
  async function ersetzeInDatei(lauf, ziel) {
    const { wurzel } = lauf;
    const abs = path.resolve(ziel.pfad);

    // AK3: zuerst die Grenze, vor jedem Datei-Zugriff. Ein Ziel außerhalb des
    // Bereichs wird nicht gelesen und nicht geschrieben.
    if (!isInsideArea(wurzel, abs)) return { art: 'fehler', grund: 'ausserhalb' };

    const offsets = [...new Set(ziel.offsets)].sort((a, b) => a - b);
    // 4T-001531 (Epic 3E-000175): Eine Datei kann allein im Frontmatter zu
    // ändern sein — dann gibt es keinen Offset und trotzdem etwas zu tun.
    if (offsets.length === 0 && ziel.frontmatter.length === 0) return { art: 'nichts' };

    const bezug = suchStandFuer(wurzel, relPfad(abs, wurzel));
    if (!bezug) return { art: 'fehler', grund: 'keinVorrat' };

    // 4T-002878 (Epic 3E-000451): Ab dem Lesen läuft der Ablauf im Platz
    // dieser einen Datei, nicht im Platz aller Dateien des Laufs: Jede Datei
    // wird für sich ersetzt, und ein Platz über den ganzen Lauf hielte jeden
    // anderen Schreibweg dieser Dateien für die Dauer des Laufs an.
    let ausgang;
    try {
      // Mit dem Platz der Begleitdatei (Sicherung und Historie, `mitBegleitdatei`).
      ausgang = await inDerReihe(mitBegleitdatei(abs), () =>
        durchlaufImPlatz(lauf, ziel, abs, offsets, bezug),
      );
    } catch (err) {
      return { art: 'fehler', grund: 'schreiben', detail: meldung(err) };
    }
    // 4T-002539 (Epic 3E-000267, F2 A, E10.1), Zug 3E-000406 beim Nachzug auf
    // 1.164.0: Eine geänderte Definition bekommt ihren Beleg wie beim Speichern
    // im Editor, über denselben Erzeuger, und erst nach dem Verlassen der Reihe.
    // Der Beleg zieht seine Vorgangs-Kennung über den Baustein (Platz der
    // Zähler-Datei); aus dem Platz dieser Datei heraus wäre das ein
    // Wiedereintritt. Die Beleg-Datei selbst wird angefügt. Er ändert den
    // Ausgang nie: Die Datei ist geschrieben.
    if (ausgang.beleg) await belege(abs, ausgang.beleg);
    return ausgang.zeile;
  }

  async function belege(abs, auftrag) {
    if (typeof definitionsBeleg !== 'function') return;
    try {
      const beleg = await definitionsBeleg({ pfad: abs, ...auftrag });
      if (beleg && beleg.lage === 'fehlgeschlagen')
        console.warn('Bereichs-Ersetzen: Beleg der Definition nicht geschrieben:', abs, beleg.code);
    } catch (err) {
      console.warn('Bereichs-Ersetzen: Beleg der Definition nicht möglich:', abs, meldung(err));
    }
  }

  // 4T-002539 (Epic 3E-000267, F2 A): Dieser Weg kann nicht je Datei fragen.
  // Eine Ersetzung, nach der vorhandene Werte bei einem anderen Feld oder bei
  // keinem stünden, wird nicht ausgeführt und mit eigenem Grund gemeldet; eine
  // nicht verschiebende wird geschrieben und wie beim Speichern belegt.
  // Teil B (E-F, E-E): Sie bekommt ihre Schema-Schritte wie das Speichern, in
  // den Text mit seinen Zeilen-Enden; der Beleg entsteht aus dem Stand davor.
  // Zug 3E-000406 beim Nachzug auf 1.164.0: Die Rückfrage öffnet hier keinen
  // Dialog und schreibt nichts; sie läuft deshalb in der Planung im Platz, auf
  // dem gelesenen Stand, und jeder erneute Versuch wiederholt sie auf dem
  // frischen Stand. Hält sie an, gilt eine Abweisung des eingehängten Schutzes
  // vor ihrem Grund, wie vor dem Nachzug, als der Schutz vor ihr lief.
  async function mitRueckfrage(lauf, abs, plan) {
    const p = { ...plan, geschrieben: plan.neuStand, schritte: undefined, regelwidrig: undefined };
    if (typeof definitionsRueckfrage !== 'function') return p;
    const lage = await definitionsRueckfrage({
      pfad: abs,
      bereichsWurzel: lauf.wurzel,
      alterText: plan.vorStand,
      neuerText: plan.neuStand,
      ohneFrage: true,
      schreibText: plan.neu,
    });
    if (lage.lage === 'verschiebend' || lage.lage === 'ablageForm') {
      const abweisung = await urteileDefinitionVorab({
        pfad: abs,
        alterText: plan.roh,
        neuerText: plan.neu,
        bereichsWurzel: lauf.wurzel,
      });
      if (abweisung) return { ok: false, zeile: zeileFuerAusgang(abweisung) };
      // 4T-002638: Ein Wechsel der Ablage-Form wird ebenso nicht ersetzt, mit eigenem Grund.
      const grund =
        lage.lage === 'verschiebend' ? 'definitionVerschiebend' : 'definitionAblageForm';
      return { ok: false, zeile: { art: 'fehler', grund } };
    }
    if (typeof lage.text === 'string' && Array.isArray(lage.schritte)) {
      p.neu = lage.text;
      p.geschrieben = normalisiere(lage.text);
      p.schritte = lage.schritte;
      // N4: die Zahl der dadurch regelwidrigen Datensätze für den Umfang des Belegs.
      p.regelwidrig = lage.regelwidrig;
    }
    // Nacharbeit Zweitblick (Runde 1): Ließ sich kein Schritt eintragen, wird ohne
    // Schritt geschrieben und der Bericht sagt es an der Datei, wie beim Speichern.
    p.ohneSchritt = lage.ohneSchritt === true;
    return p;
  }

  // 4T-002878: Lesen, Planen und Schreiben einer Datei mit erneutem Versuch
  // (`mitErneutemVersuch`). Geschrieben wird über `ersetzeVerglichen`, das
  // unmittelbar vor dem Schreiben mit dem gelesenen Stand vergleicht. Der
  // erneute Versuch schreibt nur, wenn die Datei beim erneuten Lesen wieder dem
  // Stand der Suche gleicht; sonst erscheint sie unter `veraendert`, denn die
  // Fundstellen gelten allein für den Stand, den der Anwender in der Vorschau
  // gesehen hat.
  async function durchlaufImPlatz(lauf, ziel, abs, offsets, bezug) {
    const { owner } = lauf;
    let plan = null;
    let historisiert = false;
    const ausgang = await mitErneutemVersuch({
      lesen: async () => {
        try {
          return { roh: await fs.readFile(abs, 'utf8') };
        } catch (err) {
          return { fehler: err };
        }
      },
      planen: async (stand) => {
        const roh = planeErsetzung(lauf, ziel, offsets, bezug, stand);
        plan = roh.ok === false ? roh : await mitRueckfrage(lauf, abs, roh);
        return plan;
      },
      schreiben: async (p) => {
        historisiert = await historisierungFuer(owner, abs, p.geschrieben);
        // Die Zwangs-Sicherung (E3) läuft im Baustein nach Vergleich und Urteil
        // des Definitions-Schutzes und vor dem Schreiben: Eine abgewiesene
        // Datei wird so weder gesichert noch geschrieben. Der Vor-Stand kommt
        // aus dem eben gelesenen Text, nicht aus einem zweiten Lesevorgang;
        // dazwischen läge ein Fenster, in dem die Historie einen anderen Stand
        // sicherte als den, der überschrieben wird. Scheitert danach der
        // zweite Vergleich, sichert der erneute Versuch den frischen Stand noch
        // einmal; der fremde Stand steht damit in der Historie.
        return ersetzeVerglichen(abs, p.neu, {
          erwartet: p.roh,
          markSelfWriting,
          bereichsWurzel: lauf.wurzel,
          vorDemSchreiben: () => sichere(owner, abs, p.vorStand),
        });
      },
    });
    if (ausgang && ausgang.zeile) return { zeile: ausgang.zeile };
    if (ausgang && ausgang.ok === true) {
      // Bei eingeschalteter Historisierung kommt der reguläre Eintrag dazu. Er
      // liegt hinter dem Schreiben wie überall sonst (Schreib-Reihenfolge der
      // Epic-Entscheidung aus 3E-000060: erst .md, dann .mdd) und ist gegenüber
      // der Sicherung verlustfrei: Der Vor-Stand steht dort bereits, dieses
      // Paket trägt den Schritt von ihm zum neuen Inhalt nach. Die Begleitdatei
      // teilt den Platz ihres Dokuments und wird im gehaltenen Platz geschrieben.
      if (historisiert) await recordMddOnSave(owner, abs, plan.vorStand, plan.geschrieben);
      const zeile = { art: 'geaendert', anzahl: plan.anzahl };
      if (plan.ohneSchritt) zeile.ohneSchritt = true;
      const beleg = {
        bereichsWurzel: lauf.wurzel,
        alterText: plan.vorStand,
        neuerText: plan.neuStand,
        schritte: plan.schritte,
        regelwidrig: plan.regelwidrig,
      };
      return { zeile, beleg };
    }
    return { zeile: zeileFuerAusgang(ausgang) };
  }

  // Die Zwangs-Sicherung. Erst ihr Gelingen gibt das Schreiben frei.
  // 4T-003447: Sie schließt ein offenes Paket ab, damit der reguläre Eintrag
  // nach dem Schreiben den Vor-Stand nicht darin ersetzt.
  async function sichere(owner, abs, vorStand) {
    const angaben = { vorstandErhalten: true };
    const sicherung = await recordMddOnSave(owner, abs, vorStand, vorStand, angaben);
    if (!sicherung || sicherung.ok !== true) {
      return { ok: false, reason: 'sicherung', grund: sicherung && sicherung.grund };
    }
    return null;
  }

  // Die Schaltung wird vor dem Schreiben aufgelöst, weil sie den Frontmatter
  // des NEUEN Inhalts liest (Muster file:save); nach dem Schreiben wäre das
  // eine zweite Quelle für dieselbe Aussage.
  async function historisierungFuer(owner, abs, neuStand) {
    try {
      return (await resolveHistoryFor(owner, abs, neuStand)).effective;
    } catch (err) {
      // Die Auflösung ist eine Auskunft und keine Zusicherung; ihr Ausfall
      // darf den Lauf nicht anhalten.
      console.warn('Bereichs-Ersetzen: Historisierungs-Schaltung nicht lesbar:', abs, meldung(err));
      return false;
    }
  }

  /**
   * Ersetzt an den ausgewählten Fundstellen eines Bereichs.
   *
   * @param {string} wurzel Absoluter Pfad der Bereichs-Wurzel.
   * @param {object} auftrag
   * @param {string} auftrag.muster Regex-Quelltext, im Renderer aus buildRegex
   *   erzeugt — dieselbe eine Auslegung wie beim Suchlauf.
   * @param {string} auftrag.flags Flags desselben Ausdrucks.
   * @param {string} auftrag.ersetzung Ersetzungs-Text.
   * @param {boolean} auftrag.regexModus Rückverweise im Ersetzungs-Text auswerten.
   * @param {Array<{pfad: string, offsets: number[], ersetzungen?: string[]}>} auftrag.dateien
   *   Ausgewählte Fundstellen je Datei (absoluter Pfad, Offsets im gesuchten
   *   Text). Mit `ersetzungen` (4T-002003) ersetzt je Offset der Text an
   *   derselben Listen-Stelle statt `auftrag.ersetzung`.
   * @param {object|null} auftrag.owner Fenster der Anfrage (für die Historie).
   * @returns {Promise<{geaendert: Array, fehlgeschlagen: Array, veraendert: Array}>} Eine
   *   geänderte Datei trägt `ohneSchritt`, wenn ihre Definition ohne Schema-Schritt
   *   geschrieben wurde.
   */
  async function ersetzeImBereich(wurzel, auftrag = {}) {
    const ergebnis = { geaendert: [], fehlgeschlagen: [], veraendert: [] };
    const mitTag = !!(auftrag.tag && auftrag.tag.alt && auftrag.tag.neu);
    const dateien = sammleZiele(auftrag.dateien, mitTag);
    if (typeof wurzel !== 'string' || !wurzel || dateien.length === 0) return ergebnis;

    const muster = typeof auftrag.muster === 'string' ? auftrag.muster : '';
    const flags = typeof auftrag.flags === 'string' && auftrag.flags ? auftrag.flags : 'gm';
    // Das Muster wird EINMAL vorab geprüft, statt je Datei zu scheitern: Ein
    // unbrauchbarer Ausdruck ist kein Grund, den Auftrag stillschweigend fallen
    // zu lassen — jede Datei erscheint mit ihrem Grund im Ergebnis.
    try {
      if (!muster) throw new Error('leeres Muster');
      baueSuchAusdruck(muster, flags);
    } catch (err) {
      for (const ziel of dateien) {
        ergebnis.fehlgeschlagen.push({ pfad: ziel.pfad, grund: 'muster', detail: meldung(err) });
      }
      return ergebnis;
    }

    const lauf = {
      // Die Wurzel bleibt, wie sie hereinkommt: Der Vorrat der Suche ist unter
      // GENAU dieser Zeichenkette abgelegt, und eine hier vorgenommene
      // Normalisierung fiele beim Nachschlagen des Bezugs-Stands als Fehlschlag
      // auf, nicht als Verbesserung. Die Grenz-Pruefung normalisiert ohnehin
      // selbst (isInsideArea), und path.relative tut es ebenso.
      wurzel,
      muster,
      flags,
      ersetzung: typeof auftrag.ersetzung === 'string' ? auftrag.ersetzung : '',
      regexModus: !!auftrag.regexModus,
      // 4T-001531: Alter und neuer Tag-Name. Nur die Umbenennung setzt sie;
      // ohne sie bleibt der Frontmatter-Anteil jedes Ziels leer.
      tag: {
        alt: auftrag.tag && typeof auftrag.tag.alt === 'string' ? auftrag.tag.alt : '',
        neu: auftrag.tag && typeof auftrag.tag.neu === 'string' ? auftrag.tag.neu : '',
      },
      owner: auftrag.owner || null,
    };

    // Datei für Datei, nicht nebenläufig: Historie und Schreibweg berühren je
    // Dokument mehrere Dateien (.md und .mdd), und der Gewinn einer Welle wöge
    // die Verschränkung zweier Sicherungs-Vorgänge nicht auf.
    for (const ziel of dateien) {
      const zeile = await ersetzeInDatei(lauf, ziel);
      if (zeile.art === 'geaendert') {
        const eintrag = { pfad: ziel.pfad, anzahl: zeile.anzahl };
        if (zeile.ohneSchritt) eintrag.ohneSchritt = true;
        ergebnis.geaendert.push(eintrag);
      } else if (zeile.art === 'veraendert') {
        ergebnis.veraendert.push(ziel.pfad);
      } else if (zeile.art === 'fehler') {
        const eintrag = { pfad: ziel.pfad, grund: zeile.grund };
        if (zeile.detail) eintrag.detail = zeile.detail;
        ergebnis.fehlgeschlagen.push(eintrag);
      }
    }

    // Der Vorrat der Suche hält die Texte, die eben überschrieben wurden. Er
    // wird freigegeben statt fortgeschrieben: Der nächste Suchlauf baut ihn
    // aus dem Cache neu auf und liest allein die geänderten Dateien nach,
    // während ein Fortschreiben eine zweite Stelle wäre, an der die Wahrheit
    // über den Datei-Bestand entstünde.
    if (ergebnis.geaendert.length > 0) gibBereichsVorratFrei(lauf.wurzel);

    return ergebnis;
  }

  return { ersetzeImBereich };
}

// Ziele des Auftrags: je Pfad eine Zeile mit ganzzahligen, nicht negativen
// Offsets. Zweimal derselbe Pfad wird zusammengefasst, damit eine Datei nicht
// zweimal gesichert und geschrieben wird.
function sammleZiele(dateien, mitTag) {
  const nachPfad = new Map();
  for (const eintrag of Array.isArray(dateien) ? dateien : []) {
    if (!eintrag || typeof eintrag.pfad !== 'string' || !eintrag.pfad) continue;
    const { offsets, ersetzungen } = gueltigeStellen(eintrag);
    // 4T-001531: Die Frontmatter-Auswahl reist als Index-Liste mit, nie als
    // fertiger Wert — und nur, wenn der Auftrag ueberhaupt eine Umbenennung
    // ist. Ein Index ohne Tag-Namen haette nichts, woraus er einen Wert bilden
    // koennte.
    const frontmatter =
      mitTag && Array.isArray(eintrag.frontmatter)
        ? eintrag.frontmatter.filter((i) => Number.isInteger(i) && i >= 0)
        : [];
    const bestand = nachPfad.get(eintrag.pfad);
    if (bestand) {
      bestand.offsets.push(...offsets);
      bestand.frontmatter.push(...frontmatter);
      // 4T-002003: Die Texte wachsen im Gleichschritt mit den Offsets. Zwei
      // Einträge desselben Pfads, von denen nur einer Texte trägt, lassen sich
      // nicht zu einem Auftrag vereinen; der Kern weist ihn dann ab (null).
      if (bestand.ersetzungen !== undefined || ersetzungen !== undefined) {
        bestand.ersetzungen =
          Array.isArray(bestand.ersetzungen) && Array.isArray(ersetzungen)
            ? [...bestand.ersetzungen, ...ersetzungen]
            : null;
      }
    } else {
      nachPfad.set(eintrag.pfad, {
        pfad: eintrag.pfad,
        offsets: [...offsets],
        frontmatter: [...frontmatter],
        ersetzungen: Array.isArray(ersetzungen) ? [...ersetzungen] : ersetzungen,
      });
    }
  }
  return [...nachPfad.values()];
}

// 4T-002003 (Epic 3E-000307): Die gültigen Offsets eines Eintrags und, falls er
// je Fundstelle einen Text trägt, die zugehörigen Texte im Gleichschritt. Ein
// verworfener Offset nimmt seinen Text mit — sonst rückte jeder folgende Text
// an die Stelle davor. Ohne `ersetzungen` bleibt es `undefined` und der Lauf
// Zeichen für Zeichen der bisherige; eine Liste, deren Länge nicht zu den
// Offsets passt, wird zu null und vom Kern als mehrdeutig abgewiesen.
function gueltigeStellen(eintrag) {
  const roh = Array.isArray(eintrag.offsets) ? eintrag.offsets : [];
  const gueltig = (o) => Number.isInteger(o) && o >= 0;
  if (eintrag.ersetzungen === undefined)
    return { offsets: roh.filter(gueltig), ersetzungen: undefined };
  if (!Array.isArray(eintrag.ersetzungen) || eintrag.ersetzungen.length !== roh.length) {
    return { offsets: roh.filter(gueltig), ersetzungen: null };
  }
  const offsets = [];
  const ersetzungen = [];
  roh.forEach((o, i) => {
    if (!gueltig(o)) return;
    offsets.push(o);
    ersetzungen.push(eintrag.ersetzungen[i]);
  });
  return { offsets, ersetzungen };
}

// 4T-002878: Plant die Ersetzung an einem gelesenen Stand. Liefert entweder
// den Plan oder \`{ ok: false, zeile }\` mit der Zeile, die ohne Schreiben im
// Ergebnis erscheint.
function planeErsetzung(lauf, ziel, offsets, bezug, stand) {
  const { muster, flags, ersetzung, regexModus, tag } = lauf;
  const halt = (zeile) => ({ ok: false, zeile });
  if (stand.fehler) return halt({ art: 'fehler', grund: 'lesen', detail: meldung(stand.fehler) });
  const roh = stand.roh;

  // Ein Teil eines geteilten Dokuments: Die Suche hat ihre Treffer im
  // ZUSAMMENGESETZTEN Text ermittelt (area-search-teile.js), die Offsets
  // gelten also für ein Dokument, das so auf keiner Platte liegt. Hier zu
  // schreiben hieße, an einer umgerechneten Stelle zu raten. Das Ersetzen in
  // geteilten Dokumenten bleibt deshalb ausdrücklich unbedient und wird als
  // solches gemeldet, statt einen falschen Treffer zu ersetzen.
  if (readPartLine(roh)) return halt({ art: 'fehler', grund: 'geteilt' });

  // AK6: Der Platten-Stand muss der Stand sein, auf dem die Fundstellen
  // ermittelt wurden. Eine offene Datei mit ungespeicherten Änderungen ist
  // der häufigste Fall und bekommt einen eigenen Grund, weil der Anwender
  // dort etwas tun kann (speichern), während er bei einer fremden Änderung
  // nur neu suchen kann.
  if (!istDerselbeStand(roh, bezug)) {
    return halt(
      bezug.quelle === 'puffer' ? { art: 'fehler', grund: 'offen' } : { art: 'veraendert' },
    );
  }

  // Ersetzt wird ausschliesslich an den uebergebenen Fundstellen; die Regel
  // dafuer teilt sich dieser Weg mit dem Puffer-Weg des Anzeige-Prozesses
  // (4T-001526), damit beide an derselben Stelle dasselbe einsetzen.
  // 4T-002003 (Epic 3E-000307): Trägt das Ziel je Fundstelle einen eigenen
  // Text, gehen Offsets und Texte UNSORTIERT und im Gleichschritt an den Kern;
  // die Sortierung oben zerriss sonst die Zuordnung. Der Kern sortiert und
  // fasst selbst zusammen und weist einen mehrdeutigen Auftrag ab.
  // 4T-003046 (Zweitblick und Sicherheits-Review, Runde 1): Die Suche hat im
  // Text ohne private Kommentare gesucht. Der Kern sucht deshalb im selben
  // Text und lässt Kommentar-Zeichen im Bereich eines Treffers stehen; sonst
  // fände ein regulärer Ausdruck am rohen Text einen längeren Treffer, der
  // über einen Kommentar hinwegreicht.
  const optionen = { muster, flags, ersetzung, regexModus, ...kommentarSchutz(roh, ziel, tag) };
  const gewirkt =
    ziel.ersetzungen === undefined
      ? wendeErsetzungenAn(roh, offsets, optionen)
      : wendeErsetzungenAn(roh, ziel.offsets, optionen, ziel.ersetzungen);
  if (!gewirkt.ok) return halt({ art: 'fehler', grund: gewirkt.grund, detail: gewirkt.detail });

  // 4T-001531 (Epic 3E-000175): Der Frontmatter-Anteil der Tag-Umbenennung.
  // Er läuft NACH den Offsets und auf deren Ergebnis: Die Offsets gelten im
  // ursprünglichen Text, und \`writeFrontmatter\` setzt den Block neu zusammen
  // — umgekehrt zeigte jeder Fließtext-Offset hinter eine verschobene Grenze.
  // Beide Anteile werden EINMAL geschrieben und einmal gesichert; zwei
  // Schreibvorgänge wären zwei Historien-Einträge für eine Umbenennung.
  let neu = gewirkt.text;
  let fmAnzahl = 0;
  if (ziel.frontmatter.length > 0) {
    const imFeld = benenneTagImFrontmatterUm(neu, {
      alt: tag.alt,
      neu: tag.neu,
      indizes: ziel.frontmatter,
      schreibe: writeFrontmatter,
    });
    if (!imFeld.ok) {
      return halt(
        imFeld.grund === 'veraendert'
          ? { art: 'veraendert' }
          : { art: 'fehler', grund: imFeld.grund },
      );
    }
    neu = imFeld.text;
    fmAnzahl = imFeld.anzahl;
  }

  // AK7: Ein Ergebnis, das dem Bestand gleicht, ist keine Änderung. Ohne
  // diesen Halt schriebe ein Ersetzen von «Notiz» durch «Notiz» jede
  // getroffene Datei neu und historisierte sie.
  if (neu === roh) return halt({ art: 'nichts' });

  return {
    roh,
    neu,
    vorStand: normalisiere(roh),
    neuStand: normalisiere(neu),
    anzahl: gewirkt.anzahl + fmAnzahl,
  };
}

// 4T-002878: Die Ausgänge des Bausteins als Zeile des Ergebnisses.
//   collision             nach dem dritten Zusammenstoß: \`veraendert\`, dieselbe
//                         Aussage wie bei einer Änderung seit der Vorschau; der
//                         Anwender kann in beiden Fällen nur neu suchen.
//   busy                  Grund \`belegt\`; die übrigen Dateien laufen weiter.
//   keinUtf8              Grund `keinUtf8` (4T-003456): Die Datei liegt nicht in
//                         UTF-8 vor, ohne Sicherung und ohne Schreiben.
//   definitionAbgewiesen  Grund aus dem Urteil des Definitions-Schutzes
//                         (4T-002906), ohne Sicherung und ohne Schreiben.
//   sicherung             der Vor-Stand ließ sich nicht sichern.
//   alles andere          ein Lese- oder Schreibfehler des Baustein-Wegs.
function zeileFuerAusgang(ausgang) {
  const reason = ausgang && ausgang.reason;
  if (reason === 'collision') return { art: 'veraendert' };
  if (reason === 'busy') return { art: 'fehler', grund: 'belegt' };
  if (reason === KEIN_UTF8) return { art: 'fehler', grund: KEIN_UTF8 };
  if (reason === 'definitionAbgewiesen') {
    return {
      art: 'fehler',
      grund: (ausgang.urteil && ausgang.urteil.code) || 'defineNichtErlaubt',
    };
  }
  if (reason === 'sicherung') return { art: 'fehler', grund: 'sicherung', detail: ausgang.grund };
  return {
    art: 'fehler',
    grund: 'schreiben',
    detail: ausgang && ausgang.error ? meldung(ausgang.error) : ausgang && ausgang.code,
  };
}

function meldung(err) {
  return err && err.message ? String(err.message) : String(err);
}

module.exports = { createAreaReplace };
