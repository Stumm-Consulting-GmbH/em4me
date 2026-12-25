// 4T-001506 (Epic 3E-000250): Behälter der Tabellen-Definition im Frontmatter
// und das interne Profil, das seine Gestalt beschreibt und prüft.
//
// Der erste Baustein der Datenbank-Funktionalität: Eine Markdown-Datei sagt
// über einen eigenen Frontmatter-Schlüssel, dass sie eine Datenbank-Tabelle
// ist, und trägt dort ihre Feld-Definitionen. Die Datensätze derselben Datei
// (`perspective-records`-Fence) und der Katalog, der die Definitionen
// bereitstellt, folgen in eigenen Vorgängen.
//
// Drei Entscheidungen des Konzept-Dokuments «Datenbank-Anwendungen als
// Markdown» (Kapitel 6) tragen dieses Modul:
//
//   E1  Die Definition liegt im Frontmatter DERSELBEN Datei, die später die
//       Datensätze trägt — nicht in einer Begleitdatei. Eine Begleitdatei
//       bliebe beim Umbenennen außerhalb der Anwendung zurück, und was
//       zurückbliebe, wäre eine Datei mit tausenden Datenzeilen, die niemand
//       mehr deuten kann.
//   E24 Eine Tabellen-Definition ist KEIN Eigenschafts-Profil, sondern ein
//       eigener Behälter, dessen GESTALT ein internes Profil beschreibt. Das
//       Profil setzt damit eine Ebene höher an: Es beschreibt nicht die
//       Daten, sondern die Definition. Das Tabellen-Dokument bleibt ein
//       gewöhnliches Dokument und steht nie im Profil-Katalog.
//   E19 Es entsteht kein zweites Definitions-Format: Ein Definitions-Eintrag
//       nutzt das Feld-Format der Eigenschafts-Profile, und seine einzige
//       Pflichtangabe bleibt der Name.
//
// **Warum das interne Profil hier prüft und nicht nur beschreibt.** Die
// Auflage aus E24 lautet wörtlich, es ziehe seinen Typ-Wertevorrat aus
// derselben Konstante wie der Parser; ein von Hand gepflegtes Profil wäre
// beim nächsten neuen Spalten-Typ falsch, ohne dass es jemand bemerkt. Der
// Parser unten geht deshalb nicht an einer eigenen Liste von Schlüsseln
// entlang, sondern an den Feldern des Profils: Welche Angaben ein
// Definitions-Eintrag tragen darf, welchen Typ sie haben und welche Werte am
// Typ zulässig sind, steht genau einmal, nämlich in `dbFieldProfileFields()`.
// Geprüft wird mit `fieldDefinitionHint` der Profil-Maschinerie, also mit
// demselben Werkzeug, mit dem die Anwendung einen Eigenschafts-Wert gegen
// seine Definition prüft.
//
// **Das interne Profil wird NICHT in den Profil-Katalog eingespeist**, anders
// als das Ereignis-Profil, dessen Vorbild E24 sonst nennt. Das Ereignis-Profil
// beschreibt Dokumente und wird deshalb zugewiesen; dieses hier beschreibt
// einen Definitions-Eintrag. Eingespeist böte es sich als Profil für beliebige
// Dokumente an, und das wäre gegenstandslos. Übernommen ist vom Vorbild, was
// E24 meint: ein internes Profil im Code statt einer Datei im Profil-Ordner.
//
// **Weiche Linie wie im ganzen Haus** (Fehler-Isolations-Muster der
// Eigenschafts-Profile): Eine defekte Einzel-Angabe entfällt und wird als
// Hinweis gemeldet, der Eintrag bleibt wirksam; ein defekter Eintrag entfällt,
// die übrigen bleiben. Nie ein Wurf, und das Dokument bleibt in jedem Fall
// benutzbar. Nur der Typ ist die Ausnahme, aus dem Grund, aus dem das
// Format-Modul der Profile ebenso verfährt: Eine Spalte ohne deutbaren Typ ist
// keine Spalte.
//
// Prozess-neutral (kein Electron, kein DOM): Main (Katalog, Datenpfad) und
// Renderer (Anzeige, Masken) laden dasselbe Modul.
'use strict';

// Alle Verbraucher der Profil-Maschinerie laden ihre Fassade — sie ist der
// eine Ort, an dem geladen wird, und reicht alles Öffentliche weiter.
const {
  fieldDefinitionHint,
  isEmptyPropertyValue,
  // 4T-001507 (E5, AK3): Wertebereich und Vorgabewert einer Spalte laufen durch
  // dieselben Normalisierer wie die einer Dokument-Eigenschaft. E19 verlangt EIN
  // Definitions-Format, und ein zweiter Normalisierer wäre der Anfang eines
  // zweiten Formats.
  normalizeValuesList,
  normalizeDefault,
} = require('../property-profiles.js');

// --- Der Behälter ------------------------------------------------------------------

// Frontmatter-Schlüssel des Definitions-Behälters. Er liegt seit 4T-001510 im
// Blatt-Modul `behaelter.js`, weil der Link-Index ihn braucht und dabei nicht
// die ganze Profil-Maschinerie laden soll; die Begründung der Benennung steht
// dort. Hier bleibt der Weiterreicher, damit sich für die Verbraucher dieses
// Moduls nichts ändert.
// 4T-001791 (E10.11): Von dort kommt auch das Wort, mit dem die Definition eine
// Wachstums-Grenze der Änderungsbelege abschaltet.
const { DB_TABLE_KEY, DB_FORM_KEY, DB_RECORD_KEY, UNBEGRENZT } = require('./behaelter.js');

// Schlüssel der Feld-Definitionen INNERHALB des Behälters. Der Behälter ist
// bewusst eine Zuordnung und keine bloße Liste: Auf seiner oberen Ebene stehen
// die Angaben zur Tabelle als Ganzes (Hochwasserstand der internen Kennung,
// fachlicher Schlüssel, Anzeige-Form), die in eigenen Vorgängen folgen.
const DB_FIELDS_KEY = 'fields';

// --- Der Spalten-Typ-Satz ----------------------------------------------------------

// 4T-001507: Der Typ-Satz samt seinen begründeten Ausschlüssen und den
// typ-eigenen Angaben einer Spalte liegt seit dem Typ-Ausbau im Blatt-Modul
// `table-columns.js` (Begründung dort). Hier wird er nur gelesen und für die
// Verbraucher weitergereicht — die eine Konstante, aus der sowohl das interne
// Profil als auch der Parser ihren Wertevorrat ziehen (Auflage aus E24).
const {
  DB_COLUMN_TYPES,
  DB_DEFAULT_COLUMN_TYPE,
  normalisiereSpaltenOptionen,
  spaltenTyp,
} = require('./table-columns.js');
// 4T-001508: Hinweis-Katalog und Bauplan (Gestalt der Diagnose).
const { HINWEIS_META, baueHinweis } = require('./table-hinweise.js');
// 4T-002540 (F10 A): die Schema-Schritte, gelesen im Blatt-Modul.
const { leseSchemaSchritte, SCHRITT_ARTEN } = require('./schema-schritte.js');
// 4T-001508 (E5.1 bis E5.3): Kennung, Hochwasserstand, fachlicher Schlüssel und
// Anzeige-Form. Die Identität entsteht in der Definition und nicht in den Daten;
// das Modul trägt die Regeln, dieses hier liest sie aus dem Behälter.
const {
  normalisiereHochwasserstand,
  normalisiereSchluessel,
  normalisiereAnzeigeForm,
} = require('./record-identity.js');
// 4T-001509 (E21.2): Die Beschriftung eines Datenbank-Objekts liegt seit dem
// Steckbrief im Blatt-Modul `beschriftung.js`, weil sie nicht der Tabelle
// gehört, sondern jedem übersetzbaren Objekt (Begründung dort). Die beiden
// kleinen Normalisierer reisen mit ihr, weil sie ihre Bausteine sind.
const { istEinfachesObjekt, alsText, normalisiereBeschriftung } = require('./beschriftung.js');
// 4T-001930 (Epic 3E-000256, E22): Die Prüfregeln liegen im Blatt-Modul
// `table-checks.js` nach der Naht-Logik von `table-columns.js`: Dort steht, was
// EINE Regel ist, hier das Lesen einer ganzen Definition.
const {
  DB_CHECK_KEY,
  DB_CHECKS_KEY,
  DB_EDITABLE_KEY,
  leseFeldRegeln,
  leseDatensatzRegeln,
  leseBearbeitbarkeit,
  leseFeldBearbeitbarkeit,
} = require('./table-checks.js');

// 4T-002772 (Epic 3E-000269, E1): Name und einziger Wert der Herkunfts-Angabe
// am Feld-Eintrag. Englisch wie die übrigen Angaben, weil die Datei
// weitergegeben werden kann.
const DB_ORIGIN_KEY = 'origin';
const DB_ORIGIN_PACKAGE = 'package';

// --- Das interne Profil ------------------------------------------------------------

// Name des internen Profils. Fest und nicht lokalisiert wie EVENT_PROFILE_NAME;
// die Begriffs-Trennung aus E18.1 gilt: «Feld» ist der Begriff der Definition,
// «Spalte» die Erscheinungsform eines Feldes in der Tabellen-Form.
const DB_FIELD_PROFILE_NAME = 'Datenbank-Feld';

// Die Gestalt EINES Definitions-Eintrags, im Feld-Format der Profil-Auflösung
// ({ name, type, values, multiple, default }).
//
// **Was hier steht und was nicht.** Beschrieben sind die Angaben, die der
// Definitions-Eintrag als eigene trägt: sein Name, sein Spalten-Typ, seine
// Beschriftung und die Pflicht-Angabe. Nicht beschrieben sind `values`,
// `default` und `options` — sie gehören dem Feld-Format der Eigenschafts-
// Profile, das nach E19 seine eigene Beschreibung ist und kein zweites Mal
// beschrieben wird; ihre Gestalt hängt zudem am Typ der Spalte und ist in
// einem festen Profil gar nicht ausdrückbar. Der Parser liest sie seit
// 4T-001507 und lässt sie durch die Normalisierer des Feld-Formats laufen.
//
// `label` ist die eine benannte Ausnahme der Profil-Prüfung: Nach E21.2 ist es
// entweder Text ODER eine Zuordnung von Sprache zu Text, und beide Formen
// bleiben gültig, weil die weit überwiegende Zahl der Datenbanken einsprachig
// ist und eine erzwungene Sprach-Zuordnung eine Zeremonie ohne Gegenwert wäre.
// Ein Profil-Feld trägt genau einen Typ; die zweite Form prüft deshalb
// `normalisiereBeschriftung` unten, sichtbar neben dem Profil statt versteckt
// in ihm.
//
// `required` ist die Pflicht-Angabe aus E22.1: ein Wahrheitswert auf der oberen
// Ebene der Definition, nicht in `options` und nicht als Prüfregel. Ein
// Ausdruck statt des Wahrheitswerts ist nicht gewählt, aber nicht verbaut.
function dbFieldProfileFields() {
  return [
    { name: 'name', type: 'string', values: null, multiple: false, default: null },
    {
      name: 'type',
      type: 'string',
      // Der Wertevorrat kommt aus derselben Konstante wie der Parser (Auflage
      // aus E24). Kopiert, damit ein Aufrufer die Konstante nicht verändern
      // kann.
      values: [...DB_COLUMN_TYPES],
      multiple: false,
      default: DB_DEFAULT_COLUMN_TYPE,
    },
    { name: 'label', type: 'string', values: null, multiple: false, default: null },
    { name: 'required', type: 'boolean', values: null, multiple: false, default: null },
  ];
}

// Katalog-förmiger Profil-Eintrag, in der Gestalt, die die Profil-Auflösung
// kennt (`internal` = nicht änderbar und nicht löschbar, `fileName` null, weil
// keine Datei dahintersteht). Er wird bewusst nicht eingespeist (siehe
// Datei-Kopf); die Gestalt bleibt trotzdem die des Hauses, damit eine spätere
// Anzeige der Definition dieselben Bausteine verwenden kann.
function dbFieldProfile() {
  return {
    name: DB_FIELD_PROFILE_NAME,
    fileName: null,
    internal: true,
    fields: dbFieldProfileFields(),
    errors: [],
  };
}

// Einmal gebildet: Der Parser geht an diesen Feldern entlang, statt eine
// eigene Liste von Schlüsseln zu führen.
const PROFIL_FELDER = dbFieldProfileFields();
const TYP_FELD = PROFIL_FELDER.find((feld) => feld.name === 'type');
// Die optionalen Zusatz-Angaben: alles außer den beiden, die der Parser
// gesondert behandelt (Name als einzige Pflichtangabe, Typ als einzige Angabe,
// deren Fehlschlag den ganzen Eintrag entfallen lässt).
const ZUSATZ_FELDER = PROFIL_FELDER.filter((feld) => feld.name !== 'name' && feld.name !== 'type');

// --- Hinweise ----------------------------------------------------------------------

// 4T-001508: Katalog und Bauplan der Hinweise liegen seit der Identitäts-Stufe
// im Blatt-Modul `table-hinweise.js` (Begründung dort); hier wird nur gebaut.
// Die beiden Schlüssel des Behälters stehen dort als Zeichenketten; ein
// Prüffall hält sie gegen die Konstanten dieses Moduls.

// --- Normalisierung ----------------------------------------------------------------

// Eine Zusatz-Angabe gegen ihr Profil-Feld normalisieren. Liefert den Wert
// oder null (= Angabe nicht bildbar, entfällt einzeln mit Hinweis).
//
// Die Fallunterscheidung läuft über den TYP des Profil-Felds und nicht über
// seinen Namen: Was das Profil als Wahrheitswert beschreibt, muss einer sein;
// alles Übrige ist Text. Die Beschriftung ist die eine benannte Ausnahme
// (E21.2, siehe `dbFieldProfileFields`).
function normalisiereAngabe(profilFeld, roh) {
  if (profilFeld.name === 'label') return normalisiereBeschriftung(roh);
  const wert = profilFeld.type === 'boolean' ? roh : alsText(roh);
  if (wert === null) return null;
  return fieldDefinitionHint(profilFeld, wert) === null ? wert : null;
}

// Erwartung für die Meldung: der Wertevorrat, wo es einen gibt, sonst die
// festgehaltene Erwartung des Katalogs.
function erwartungFuer(profilFeld) {
  return Array.isArray(profilFeld.values) && profilFeld.values.length > 0
    ? [...profilFeld.values]
    : undefined;
}

// --- Der Parser --------------------------------------------------------------------

/**
 * 4T-002668: Ist der Feld-Name der Schlüssel, unter dem eine Karteikarte ihre
 * Kennung führt? Verglichen wird ohne Rücksicht auf die Schreibung, wie bei den
 * doppelten Feld-Namen, und in beiden Ablage-Formen, damit eine Tabelle ihre
 * Form wechseln kann.
 *
 * @param {string} name Feld-Name.
 * @returns {boolean}
 */
function istReservierterFeldName(name) {
  return String(name).toLowerCase() === DB_RECORD_KEY;
}

// Eine Liste von Definitions-Einträgen mit Fehler-Isolation je Eintrag.
// 4T-002312: `feldBedingungen` sammelt die rohe Angabe `editable` je gültigem
// Feld samt Stelle; gelesen wird sie erst gegen die vollständige Feld-Liste
// (`leseFeldBedingungen`), weil sie auch ein später definiertes Feld nennen darf.
function parseDefinitionsListe(rohListe, hinweise, feldBedingungen = []) {
  const fields = [];
  const gesehen = new Set();
  rohListe.forEach((eintrag, index) => {
    const melde = (code, name, expected) => {
      hinweise.push(baueHinweis(code, index, name, expected));
    };
    if (!istEinfachesObjekt(eintrag)) return melde('entry');
    const name = alsText(eintrag.name);
    if (name === null) return melde('name');
    if (gesehen.has(name.toLowerCase())) return melde('duplicate', name);
    // 4T-002668: nur ein Hinweis; eine bestehende Tabelle mit dem Feld bleibt
    // lesbar, und das Schreiben in das Feld weist die Schreib-Schnittstelle ab.
    if (istReservierterFeldName(name)) melde('nameReserved', name);

    // Der Typ ist die einzige Angabe, deren Fehlschlag den ganzen Eintrag
    // entfallen lässt: Eine Spalte ohne deutbaren Typ ist keine Spalte. Das
    // Format-Modul der Eigenschafts-Profile verfährt an derselben Stelle
    // ebenso. Ohne Angabe gilt die Vorgabe des Profils.
    let type = DB_DEFAULT_COLUMN_TYPE;
    if (eintrag.type !== undefined && !isEmptyPropertyValue(eintrag.type)) {
      const gelesen = normalisiereAngabe(TYP_FELD, eintrag.type);
      if (gelesen === null) {
        // 4T-001507: Das Profil entscheidet, OB der Typ zulässig ist; der
        // Typ-Befund sagt, WARUM nicht. Beide lesen denselben Typ-Satz, der
        // Befund kann hier also keinen gültigen Typ mehr liefern — der Rückfall
        // steht trotzdem da, weil eine Meldung ohne Code nichts aussagte.
        const befund = spaltenTyp(eintrag.type);
        return melde(befund.code || 'type', name, [...DB_COLUMN_TYPES]);
      }
      type = gelesen;
    }

    const definition = { name, type };
    for (const profilFeld of ZUSATZ_FELDER) {
      const roh = eintrag[profilFeld.name];
      // Eine nicht gesetzte Angabe ist kein Verstoß: Die einzige Pflichtangabe
      // eines Definitions-Eintrags ist der Name (E19).
      if (roh === undefined || isEmptyPropertyValue(roh)) continue;
      const wert = normalisiereAngabe(profilFeld, roh);
      if (wert === null) {
        melde(profilFeld.name, name, erwartungFuer(profilFeld));
        continue;
      }
      definition[profilFeld.name] = wert;
    }

    // 4T-001507 (E5): Die mehrwertige Spalte ist eine 1:n-Beziehung, die sich
    // als Spalte tarnt, und gibt es nicht. Anders als bei `type: multistring`
    // bleibt die Spalte hier bestehen: Ein deutbarer Typ steht da, allein die
    // Vielzahl entfällt — die weiche Linie, wie bei jeder anderen Angabe.
    if (eintrag.multiple === true) melde('multipleColumn', name, [...DB_COLUMN_TYPES]);

    // Der Wertebereich ist eine Angabe AM Typ und wird kein eigener Typ (E5);
    // ein Wahrheitswert hat seine zwei Werte per Konstruktion, ein Langtext ist
    // Freitext. Beide Regeln sind die des Feld-Formats, hier auf den
    // Spalten-Typ-Satz angewandt.
    let values = null;
    if (eintrag.values !== undefined && eintrag.values !== null) {
      if (!Array.isArray(eintrag.values) || type === 'boolean' || type === 'multiline') {
        melde('values', name);
      } else {
        values = normalizeValuesList(eintrag.values, type);
        if (values === null) melde('values', name);
        else definition.values = values;
      }
    }

    if (eintrag.default !== undefined && eintrag.default !== null) {
      const norm = normalizeDefault(eintrag.default, type);
      if (!norm.ok) {
        melde('default', name, type);
      } else {
        definition.default = norm.value;
        const werte = Array.isArray(norm.value) ? norm.value : [norm.value];
        // Ein Vorgabewert außerhalb des Wertebereichs BLEIBT stehen und trägt
        // einen Hinweis für die Definitions-Pflege — die weiche Haltung des
        // Feld-Formats, hier unverändert übernommen.
        if (values !== null && !werte.every((v) => values.includes(v)))
          melde('defaultOutsideValues', name, values);
      }
    }

    if (eintrag.options !== undefined && eintrag.options !== null) {
      const geprueft = normalisiereSpaltenOptionen(eintrag.options, type, values !== null);
      if (geprueft === null) {
        melde('options', name);
      } else {
        for (const hinweis of geprueft.hints) melde(hinweis.code, name, hinweis.expected);
        definition.options = geprueft.options;
      }
    }

    // 4T-001930 (E22): Die Feld-Regeln. Sie erscheinen am Feld nur, wenn
    // mindestens eine gültige dasteht; eine unbrauchbare entfällt einzeln, das
    // Feld bleibt.
    const feldRegeln = leseFeldRegeln(eintrag[DB_CHECK_KEY]);
    for (const hinweis of feldRegeln.hints) melde(hinweis.code, name, hinweis.expected);
    if (feldRegeln.checks.length > 0) definition.checks = feldRegeln.checks;
    if (eintrag[DB_EDITABLE_KEY] !== undefined && eintrag[DB_EDITABLE_KEY] !== null)
      feldBedingungen.push({ definition, index, roh: eintrag[DB_EDITABLE_KEY] });

    // 4T-002772 (Epic 3E-000269, E2): die Herkunfts-Angabe. Ein geliefertes
    // Feld trägt `origin: package`, ein eigenes keine Angabe. Ein anderer Wert
    // gilt als eigenes Feld und trägt einen Hinweis, abgewiesen wird nicht.
    // Im Ergebnis steht die Angabe nur am gelieferten Feld; ihr Fehlen heißt
    // «lokal», wie im Text. So bleibt das Ergebnis eines eigenen Feldes, wie
    // es vor der Angabe war, und kein Schreibweg, der aus dem Ergebnis
    // schreibt, kann eine leere Angabe in die Datei tragen.
    const herkunft = eintrag[DB_ORIGIN_KEY];
    if (herkunft === DB_ORIGIN_PACKAGE) definition.origin = DB_ORIGIN_PACKAGE;
    else if (herkunft !== undefined && herkunft !== null) melde('herkunftUnbekannt', name);

    gesehen.add(name.toLowerCase());
    fields.push(definition);
  });
  return fields;
}

// Trägt der Metadaten-Block den Definitions-Behälter? Die bloße ANWESENHEIT
// des Schlüssels weist die Datei als Datenbank-Tabelle aus, unabhängig davon,
// ob sein Inhalt brauchbar ist: Ein defekter Behälter ist eine Tabelle mit
// einem Fehler und nicht plötzlich ein gewöhnliches Dokument. Sonst
// verschwände eine Tabelle mit einem Tippfehler still aus der Datenbank,
// mitsamt ihren Datensätzen.
function istTabellenDokument(data) {
  return istEinfachesObjekt(data) && data[DB_TABLE_KEY] !== undefined;
}

// Liest den Definitions-Behälter aus dem Frontmatter-Objekt eines Dokuments.
//
// Liefert { istTabelle, fields, hints } plus — nur wenn die Datei sie trägt —
// { lastId, key, display, changeLog, checks, editable, form, views, schemaSteps,
// schemaStand }: `fields` sind die gültigen,
// normalisierten Definitionen { name, type } samt ihren optionalen Angaben (seit
// 4T-001930 auch `checks`, die gültigen Feld-Regeln, seit 4T-002312 `editable`,
// die gültige Bearbeitbarkeits-Bedingung des Feldes), `hints` die gesammelten
// Hinweise in der Gestalt oben. Eine Regel hat die Gestalt { art: 'regex' |
// 'expr' | 'name', quelle, regex?, ast?, name?, message } (`table-checks.js`);
// `checks` am Ergebnis sind die gültigen Datensatz-Regeln, `editable` die gültige
// Bearbeitbarkeits-Bedingung als eine solche Regel (4T-001932), `form` der Name
// der Standard-Maske ohne Endung (4T-002184), `views` die Namen der Sichten ohne
// Endung in der geschriebenen Reihenfolge (4T-002407). Fehler-Codes:
//   container            Behälter ist kein einfaches Objekt (keine Definitionen)
//   fieldsNotList        `fields` im Behälter ist keine Liste
//   entry                Definitions-Eintrag ist kein Objekt
//   name                 Feldname fehlt oder ist leer
//   duplicate            Feldname doppelt (case-insensitiv)
//   nameReserved         Feldname gehört der Kennung der Karteikarte (bleibt, Hinweis)
//   type                 Typ im Feld-Format unbekannt (Eintrag entfällt)
//   typeComputed         berechnetes Feld, an einer Spalte ausgeschlossen (Eintrag entfällt)
//   typeStructured       strukturierter Wert, an einer Spalte ausgeschlossen (Eintrag entfällt)
//   multipleColumn       mehrwertige Spalte (bei `multiple` entfällt die Angabe,
//                        bei `type: multistring` der Eintrag)
//   label                Beschriftung weder Text noch Sprach-Zuordnung (entfällt)
//   required             Pflicht-Angabe ist kein Wahrheitswert (entfällt)
//   values               Wertebereich nicht bildbar oder Typ ohne Wertebereich (entfällt)
//   default              Vorgabewert passt nicht zum Typ (entfällt)
//   defaultOutsideValues Vorgabewert außerhalb des Wertebereichs (bleibt, Hinweis)
//   options              Options-Objekt nicht bildbar (entfällt)
//   optionUnknown        Options-Schlüssel am erklärten Typ nicht vorgesehen (entfällt einzeln)
//   optionValue          Options-Schlüssel vorgesehen, Wert nicht bildbar (entfällt einzeln)
//   lastId               Hochwasserstand ist keine nicht-negative Ganzzahl (entfällt)
//   key                  fachlicher Schlüssel nicht bildbar (entfällt ganz)
//   keyUnknown           ein Schlüssel-Teil nennt kein vorhandenes Feld (entfällt ganz)
//   display              Anzeige-Form ist kein Feld-Name (entfällt)
//   displayUnknown       Anzeige-Form nennt kein vorhandenes Feld (entfällt)
//   changeLog            changeLog ist kein Objekt (die Übersteuerung entfällt)
//   changeLogMaxBytes    Größen-Grenze der Beleg-Datei unbrauchbar (entfällt, Vorgabe gilt)
//   changeLogMaxPerRecord Beleg-Zahl je Datensatz unbrauchbar (entfällt, Vorgabe gilt)
//   check                Feld-Regel weder Text noch Objekt mit rule (entfällt einzeln)
//   checkRegex           Feld-Regel: regulärer Ausdruck nicht übersetzbar (entfällt einzeln)
//   checkExpr            Feld-Regel: Ausdruck ungültig (entfällt einzeln)
//   checkFieldRef        Feld-Regel nennt einen anderen Bezug als value (entfällt einzeln)
//   checkUnknownRule     Feld-Regel nennt einen unbekannten Regel-Namen (entfällt einzeln)
//   checkMessage         Meldung einer Feld-Regel nicht auslegbar (entfällt, Regel bleibt)
//   checksNotList        checks am Behälter ist keine Liste (alle Datensatz-Regeln entfallen)
//   checksEntry          Datensatz-Regel weder Text noch Objekt mit rule (entfällt einzeln)
//   checksExpr           Datensatz-Regel: Ausdruck ungültig (entfällt einzeln)
//   checkUnknownField    Datensatz-Regel nennt ein unbekanntes Feld (entfällt einzeln)
//   checksMessage        Meldung einer Datensatz-Regel nicht auslegbar (entfällt, Regel bleibt)
//   editable             Bedingung weder Text noch Objekt mit rule (entfällt, Tabelle bearbeitbar)
//   editableExpr         Bedingung: Ausdruck ungültig (entfällt, Tabelle bearbeitbar)
//   editableUnknownField Bedingung nennt ein unbekanntes Feld (entfällt, Tabelle bearbeitbar)
//   editableMessage      Meldung der Bedingung nicht auslegbar (entfällt, Bedingung bleibt)
//   fieldEditable        Feld-Bedingung weder Text, Objekt mit rule noch true/false
//                        (entfällt, Feld bearbeitbar; 4T-002312)
//   fieldEditableExpr    Feld-Bedingung: Ausdruck ungültig (entfällt, Feld bearbeitbar)
//   fieldEditableUnknownField Feld-Bedingung nennt ein unbekanntes Feld (entfällt, Feld bearbeitbar)
//   fieldEditableMessage Meldung der Feld-Bedingung nicht auslegbar (entfällt, Bedingung bleibt)
//   checkExprOff, checksExprOff, editableExprOff, fieldEditableExprOff
//                        Regel oder Bedingung nutzt eine Formel der ausgeschalteten
//                        Formel-Bibliothek (bleibt, gilt als nicht auswertbar; 4T-002449)
//   form                Standard-Maske ist kein brauchbarer Datei-Name (entfällt)
//   storage             Ablage-Art weder table noch cards (gilt als table; 4T-002386)
//   views               Sichten sind keine Liste (alle entfallen; 4T-002407)
//   viewsEntry          ein Eintrag der Sichten ist kein Name (entfällt einzeln)
//   schemaSteps         Schema-Schritte sind keine Liste (Stand nicht bestimmbar; 4T-002540)
//   schemaStepsEntry    ein Schema-Schritt ist fehlerhaft (die Liste gilt als Ganzes
//                       als unbrauchbar, Stand nicht bestimmbar; 4T-002540)
//
// Seit 4T-002386 trägt das Ergebnis jeder Tabelle (`istTabelle: true`) die
// Ablage-Art `storage`, immer gesetzt: `'table'` oder `'cards'`.
// Angaben, die dieses Modul (noch) nicht beschreibt, bleiben unangetastet und
// hinweisfrei — dieselbe Zusage, die das Feld-Format der Eigenschafts-Profile
// über alle seine Stufen gehalten hat: Eine Datei, die für eine spätere Stufe
// geschrieben wurde, darf heute schon dastehen, ohne Schaden anzurichten. Das
// betrifft heute vor allem `valuesFrom`: Ob eine Spalte ihren Wertevorrat aus
// einer Quelle zieht, ist nicht entschieden und bleibt additiv nachrüstbar.
function parseTableDefinition(data) {
  const hints = [];
  if (!istTabellenDokument(data)) return { istTabelle: false, fields: [], hints };
  const behaelter = data[DB_TABLE_KEY];
  // Ein leerer Behälter ist eine Tabelle, die ihre Felder noch nicht kennt —
  // kein Fehler, sondern der Zustand unmittelbar nach dem Anlegen.
  if (behaelter === null)
    return { istTabelle: true, fields: [], hints, storage: DB_STORAGE_VORGABE };
  if (!istEinfachesObjekt(behaelter)) {
    hints.push(baueHinweis('container', -1, null));
    return { istTabelle: true, fields: [], hints, storage: DB_STORAGE_VORGABE };
  }

  const roh = behaelter[DB_FIELDS_KEY];
  let fields = [];
  if (roh !== undefined && roh !== null) {
    if (!Array.isArray(roh)) hints.push(baueHinweis('fieldsNotList', -1, null));
    else {
      const feldBedingungen = [];
      fields = parseDefinitionsListe(roh, hints, feldBedingungen);
      leseFeldBedingungen(feldBedingungen, fields, hints);
    }
  }

  const ergebnis = { istTabelle: true, fields, hints, storage: leseAblageArt(behaelter, hints) };
  leseIdentitaet(behaelter, fields, ergebnis, hints);
  leseBelegGrenzen(behaelter, ergebnis, hints);
  leseRegeln(behaelter, fields, ergebnis, hints);
  leseStandardMaske(behaelter, ergebnis, hints);
  leseSichten(behaelter, ergebnis, hints);
  leseSchritte(behaelter, ergebnis, hints);
  return ergebnis;
}

// 4T-002540 (Epic 3E-000267, F10 A): Die Schema-Schritte der Tabelle
// (`schema-schritte.js`). Ohne Angabe ändert sich nichts am Ergebnis, und der
// Schema-Stand gilt als 0; eine brauchbare Liste erscheint als `schemaSteps`
// mit `schemaStand`, eine fehlerhafte als `schemaStand: null` mit ihren Hinweisen.
function leseSchritte(behaelter, ergebnis, hints) {
  const gelesen = leseSchemaSchritte(behaelter);
  if (!gelesen.vorhanden) return;
  ergebnis.schemaStand = gelesen.stand;
  if (gelesen.stand !== null) {
    ergebnis.schemaSteps = gelesen.schritte;
    return;
  }
  for (const { position } of gelesen.fehler)
    hints.push(
      position === null
        ? baueHinweis('schemaSteps', -1, null)
        : baueHinweis('schemaStepsEntry', -1, String(position), [...SCHRITT_ARTEN]),
    );
}

// 4T-002407 (Epic 3E-000266, F6 A): Die Sichten der Tabelle, eine Liste von
// Namen oder Pfaden von Abfrage-Dateien, so wie `form` eine Masken-Datei nennt
// (`views: [Books by this author]`). Sie stehen auf der oberen Ebene des
// Behälters, weil sie die Tabelle als Ganzes betreffen, und erscheinen am
// Ergebnis nur, wenn mindestens ein brauchbarer Eintrag dasteht. **Ohne Angabe
// ändert sich nichts.** Eine Angabe, die keine Liste ist, entfällt ganz mit dem
// Hinweis `views`; ein Eintrag, der kein Name ist, entfällt einzeln mit
// `viewsEntry`, die übrigen bleiben. Ob eine genannte Datei existiert und eine
// Abfrage-Datei ist, weiß allein der Katalog (`sichten-zuordnung.js`).
const DB_VIEWS_ANGABE = 'views';

function leseSichten(behaelter, ergebnis, hints) {
  const roh = behaelter[DB_VIEWS_ANGABE];
  if (roh === undefined || roh === null) return;
  if (!Array.isArray(roh)) {
    hints.push(baueHinweis('views', -1, null));
    return;
  }
  const views = [];
  for (const eintrag of roh) {
    const name = normalisiereMaskenName(eintrag);
    if (name !== null) views.push(name);
    else hints.push(baueHinweis('viewsEntry', -1, alsAngabe(eintrag)));
  }
  if (views.length > 0) ergebnis.views = views;
}

// Der geschriebene Wert eines unbrauchbaren Eintrags als Text für den Hinweis.
function alsAngabe(wert) {
  if (typeof wert === 'string') return wert;
  return wert === undefined ? '' : JSON.stringify(wert);
}

// 4T-002386 (Epic 3E-000265, F2 A): Die Ablage-Art der Tabelle. `table` ist
// die Tabellen-Form mit Datensatz-Block, `cards` die Kartei-Form, in der jedes
// Dokument des Ordners eine Karteikarte ist. Die Angabe betrifft die Tabelle als
// Ganzes und steht deshalb auf der oberen Ebene des Behälters. Verglichen wird
// wie bei den übrigen Wort-Angaben des Behälters (`type`): Leerraum am Rand
// zählt nicht, die Schreibung zählt. **Ohne Angabe gilt `table`**, damit jede
// bestehende Tabelle unverändert bleibt; **ein unbekannter Wert gilt ebenfalls
// als `table`** und wird gemeldet, weil ein Tippfehler nicht still alle
// Dokumente des Ordners zu Datensätzen machen darf.
const DB_STORAGE_ANGABE = 'storage';
const DB_STORAGE_ARTEN = Object.freeze(['table', 'cards']);
const DB_STORAGE_VORGABE = 'table';

function leseAblageArt(behaelter, hints) {
  const roh = behaelter[DB_STORAGE_ANGABE];
  if (roh === undefined || roh === null) return DB_STORAGE_VORGABE;
  const wort = alsText(roh);
  if (wort !== null && DB_STORAGE_ARTEN.includes(wort)) return wort;
  const geschrieben = typeof roh === 'string' ? roh : JSON.stringify(roh);
  hints.push(baueHinweis('storage', -1, geschrieben, [...DB_STORAGE_ARTEN]));
  return DB_STORAGE_VORGABE;
}

// 4T-002386 (Schritt 4): Legt die Tabelle in Kartei-Form ab? Die eine Stelle,
// an der Index, Datensatz-Lesen, Bestand, Konsistenz-Prüfung, Schreibweg und
// Anzeige des Datensatz-Blocks diese Frage stellen; eine fehlende oder
// unbrauchbare Definition gilt als Tabellen-Form wie ohne Angabe.
const DB_STORAGE_KARTEI = 'cards';

function istKarteiForm(definition) {
  return !!definition && definition.storage === DB_STORAGE_KARTEI;
}

// 4T-002184 (Epic 3E-000261, F1 A): Die Standard-Maske der Tabelle, der Name
// ihrer Masken-Datei ohne Endung wie ein Wiki-Link-Ziel (`form: Library Kurz
// Form`), auch mit Ordner davor. Sie steht auf der oberen Ebene des Behälters,
// weil sie die Tabelle als Ganzes betrifft, und erscheint am Ergebnis nur, wenn
// sie brauchbar ist, nach derselben Regel wie Identität und Beleg-Grenzen.
//
// **Hier wird nur die Form gelesen**, nicht aufgelöst: Ob eine Masken-Datei
// dieses Namens existiert und zu dieser Tabelle gehört, weiß allein der
// Katalog, der alle Masken-Dateien kennt (`table-catalog.js`). Eine angehängte
// Endung `.md` und ein Rückstrich als Ordner-Trenner werden geduldet und
// abgelegt, damit der Name in der Gestalt ankommt, die der Katalog vergleicht.
const DB_FORM_ANGABE = 'form';

function normalisiereMaskenName(roh) {
  const text = alsText(roh);
  if (text === null) return null;
  const name = text.split('\\').join('/').replace(/\.md$/i, '').trim();
  return name === '' ? null : name;
}

function leseStandardMaske(behaelter, ergebnis, hints) {
  const roh = behaelter[DB_FORM_ANGABE];
  if (roh === undefined || roh === null) return;
  const name = normalisiereMaskenName(roh);
  if (name === null) hints.push(baueHinweis('form', -1, null));
  else ergebnis.form = name;
}

// 4T-001930 (E22): Die Datensatz-Regeln stehen auf der oberen Ebene des
// Behälters, weil sie mehrere Felder zusammen prüfen und damit die Tabelle als
// Ganzes betreffen. Sie erscheinen am Ergebnis nur, wenn mindestens eine gültige
// dasteht, nach derselben Regel wie Identität und Beleg-Grenzen. Gelesen wird
// gegen die GÜLTIGEN Felder: Ein Feld, das mit einem Fehler entfallen ist, kann
// keine Regel tragen.
function leseRegeln(behaelter, fields, ergebnis, hints) {
  const regeln = leseDatensatzRegeln(behaelter[DB_CHECKS_KEY], fields);
  for (const hinweis of regeln.hints)
    hints.push(baueHinweis(hinweis.code, -1, hinweis.name, hinweis.expected));
  if (regeln.checks.length > 0) ergebnis.checks = regeln.checks;
  // 4T-001932 (E22.7): Die Bearbeitbarkeits-Bedingung erscheint nur, wenn sie
  // brauchbar ist; eine unbrauchbare entfällt, und die Tabelle bleibt bearbeitbar.
  const bedingung = leseBearbeitbarkeit(behaelter[DB_EDITABLE_KEY], fields);
  for (const hinweis of bedingung.hints)
    hints.push(baueHinweis(hinweis.code, -1, hinweis.name, hinweis.expected));
  if (bedingung.editable !== null) ergebnis.editable = bedingung.editable;
}

// 4T-002312 (Epic 3E-000263, F4 A): Die Bearbeitbarkeits-Bedingung am Feld,
// gelesen gegen die GÜLTIGEN Felder wie die der Tabelle. Sie erscheint am Feld
// nur, wenn sie brauchbar ist; eine unbrauchbare entfällt mit einem Hinweis an
// der Stelle des Feldes, und das Feld bleibt bearbeitbar (Story AK4).
function leseFeldBedingungen(feldBedingungen, fields, hints) {
  for (const { definition, index, roh } of feldBedingungen) {
    const bedingung = leseFeldBearbeitbarkeit(roh, fields);
    for (const hinweis of bedingung.hints)
      hints.push(baueHinweis(hinweis.code, index, definition.name, hinweis.expected));
    if (bedingung.editable !== null) definition.editable = bedingung.editable;
  }
}

// 4T-001791 (E10.11): Die Übersteuerung der Wachstums-Grenze der
// Änderungsbelege. Die Angaben betreffen die Tabelle als Ganzes und stehen
// deshalb auf der oberen Ebene des Behälters, neben `lastId`, `key` und
// `display`; sie erscheinen am Ergebnis nur, wenn die Datei sie trägt, nach
// derselben Regel wie die Identität.
//
// **Eine unbrauchbare Angabe entfällt, und es gilt die Vorgabe** und nicht
// «unbegrenzt»: Ein Tippfehler darf die Grenze nicht stillschweigend aufheben,
// er darf aber auch nicht strenger wirken, als der Anwender es wollte.
const DB_CHANGELOG_KEY = 'changeLog';
const DB_CHANGELOG_GRENZEN = Object.freeze({
  maxBytes: 'changeLogMaxBytes',
  maxPerRecord: 'changeLogMaxPerRecord',
});

// Zulässig ist je eine ganze Zahl größer null oder das Wort «unbegrenzt».
function normalisiereBelegGrenze(roh) {
  if (typeof roh === 'string' && roh.trim() === UNBEGRENZT) return UNBEGRENZT;
  if (typeof roh === 'number' && Number.isSafeInteger(roh) && roh > 0) return roh;
  return null;
}

function leseBelegGrenzen(behaelter, ergebnis, hints) {
  const roh = behaelter[DB_CHANGELOG_KEY];
  if (roh === undefined || roh === null) return;
  if (!istEinfachesObjekt(roh)) {
    hints.push(baueHinweis('changeLog', -1, null));
    return;
  }
  const grenzen = {};
  for (const [schluessel, code] of Object.entries(DB_CHANGELOG_GRENZEN)) {
    const wert = roh[schluessel];
    if (wert === undefined || wert === null) continue;
    const gelesen = normalisiereBelegGrenze(wert);
    if (gelesen === null) hints.push(baueHinweis(code, -1, null));
    else grenzen[schluessel] = gelesen;
  }
  if (Object.keys(grenzen).length > 0) ergebnis.changeLog = grenzen;
}

// 4T-001508 (E5.1 bis E5.3): Die Angaben zur Identität stehen auf der oberen
// Ebene des Behälters und nicht an einem Feld — sie betreffen die Tabelle als
// Ganzes. Sie erscheinen am Ergebnis nur, wenn die Datei sie trägt; das ist
// dieselbe Regel wie bei den optionalen Angaben eines Definitions-Eintrags und
// hält den Unterschied zwischen «keine Angabe» und «Angabe, die verworfen
// wurde» sichtbar.
//
// **Der Hochwasserstand wird auch ohne Felder gelesen.** Eine Tabelle, deren
// Definition noch keine Spalte kennt, kann bereits Kennungen vergeben haben,
// und ein übersehener Stand wäre die Wiederverwendung, die E5.1 ausschließt.
// Schlüssel und Anzeige-Form dagegen nennen Feld-Namen und werden gegen die
// gelesenen Felder geprüft.
function leseIdentitaet(behaelter, fields, ergebnis, hints) {
  if (behaelter.lastId !== undefined && behaelter.lastId !== null) {
    const stand = normalisiereHochwasserstand(behaelter.lastId);
    if (stand === null) hints.push(baueHinweis('lastId', -1, null));
    else ergebnis.lastId = stand;
  }

  const { schluessel, code: schluesselCode } = normalisiereSchluessel(behaelter.key, fields);
  if (schluesselCode)
    hints.push(baueHinweis(schluesselCode, -1, null, erwartung(schluesselCode, fields)));
  else if (schluessel !== null) ergebnis.key = schluessel;

  const { anzeige, code: anzeigeCode } = normalisiereAnzeigeForm(behaelter.display, fields);
  if (anzeigeCode) hints.push(baueHinweis(anzeigeCode, -1, null, erwartung(anzeigeCode, fields)));
  else if (anzeige !== null) ergebnis.display = anzeige;
}

// Bei einem Namen, den keine Definition kennt, ist die Liste der **wirklichen**
// Feld-Namen die Auskunft, die weiterhilft: Wer einen Schlüssel auf ein Feld
// legt, das es nicht gibt, hat sich meist vertippt. Bei einer unbrauchbaren
// Angabe dagegen bleibt die feste Erwartung des Katalogs stehen, weil dort die
// Form das Problem ist und nicht der Name.
function erwartung(code, fields) {
  return code.endsWith('Unknown') ? fields.map((feld) => feld.name) : undefined;
}

// --- Der Behälter der Masken-Datei (4T-001938) ------------------------------------------

/**
 * Liest den Behälter einer Masken-Datei (4T-001938, Epic 3E-000257, B1; E7.3).
 *
 * Der Behälter `db-form` trägt allein die Angabe `table`, den Namen der
 * Tabelle, deren Datensätze die Maske zeigt. **Ohne brauchbare Angabe ist die
 * Datei keine Maske**, anders als die Tabelle, die mit einem defekten Behälter
 * eine Tabelle bleibt (`parseTableDefinition`): Eine Tabelle trägt Datensätze,
 * die nicht still verschwinden dürfen; eine Maske ohne Tabelle hat dagegen
 * nichts, was sie zeigen könnte, und bleibt ein gewöhnliches Dokument mit einem
 * Hinweis. Gelesen wird die Datei im Vorgang zur Masken-Datei; hier entsteht
 * allein die Form des Behälters.
 *
 * @param {object} data Das Frontmatter-Objekt.
 * @returns {{istMaske: boolean, table: string|null, hints: Array<object>}}
 *   `hints` trägt `formTable`, wenn der Behälter dasteht, aber keinen
 *   brauchbaren Tabellen-Namen nennt.
 */
function parseFormDefinition(data) {
  const hints = [];
  if (!istEinfachesObjekt(data) || data[DB_FORM_KEY] === undefined)
    return { istMaske: false, table: null, hints };
  const behaelter = data[DB_FORM_KEY];
  const table = istEinfachesObjekt(behaelter) ? alsText(behaelter.table) : null;
  if (table === null) {
    hints.push(baueHinweis('formTable', -1, null));
    return { istMaske: false, table: null, hints };
  }
  return { istMaske: true, table, hints };
}

module.exports = {
  DB_TABLE_KEY,
  DB_FORM_KEY,
  DB_FIELDS_KEY,
  DB_CHANGELOG_KEY,
  DB_ORIGIN_KEY,
  DB_ORIGIN_PACKAGE,
  DB_COLUMN_TYPES,
  DB_DEFAULT_COLUMN_TYPE,
  DB_FIELD_PROFILE_NAME,
  HINWEIS_META,
  dbFieldProfileFields,
  dbFieldProfile,
  istTabellenDokument,
  istKarteiForm,
  istReservierterFeldName,
  parseTableDefinition,
  parseFormDefinition,
};
