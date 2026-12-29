// @vitest-environment jsdom
// 4T-003353 (Stories 4S-000372, AK13, und 4S-000377, AK9): Zufalls-Prüfung der
// Zusage «Private Texte dürfen durch kein Speichern sichtbar werden» am
// Ereignis-Block, als Ganzes statt am nächsten Einzelfall (Entscheidung der
// Steuerung vom 2026-12-23 nach vier Review-Durchgängen, die je einen weiteren
// seltenen Aufbau derselben Art fanden).
//
// Erzeugt werden Ereignis-Blöcke, in denen private Kommentare an beliebigen
// Stellen beginnen und enden, auch mitten in Zeilen, Zellen und Steuer-Zeilen,
// dazu maskierte Marker und Code-Abschnitte. Je Block läuft einer der zehn
// Schreibwege am Bedienweg mit dem Markup der echten Pipeline. Geprüft wird
// am Dokument und an der Anzeige, unabhängig von den Regeln der Sperre:
//   Zusage 1: Kein Text, der vorher nur in einem privaten Kommentar stand, ist
//             nachher sichtbar.
//   Zusage 2: Kein vorher sichtbarer Eintrag verschwindet oder wird gelöscht,
//             außer der Anwender hat genau das verlangt; Ansicht, Abfrage,
//             gespeicherte Filter und Bezüge der Anzeige bleiben ebenso.
//   Zusage 3: Ohne privaten Kommentar im Block weist die Sperre nie ab.
//   Erhalt:   Neben einem Kommentar, der in seiner Zelle oder auf eigenen
//             Zeilen steht, bleibt der Block pflegbar.
//
// Der Startwert ist fest, jeder Fund nennt seinen Fall und ist damit
// wiederholbar: EM4ME_ZUFALL_FALL=<Nummer> fährt genau diesen Fall,
// EM4ME_ZUFALL_AB=<Nummer> und EM4ME_ZUFALL_FAELLE=<Zahl> einen Abschnitt des
// großen Laufs vor der Abnahme (etwa 0 und 2500), EM4ME_ZUFALL_START=<Zahl>
// einen anderen Startwert, und EM4ME_ZUFALL_BERICHT=<Datei> schreibt die
// Zählung als JSON.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import './api-stub.js';
import de from '../../../src/i18n/de.json';
import { EditorState } from '@codemirror/state';
import { EVENTS_LEGACY_VORGABE } from '../../../src/shared/events/events-legacy.js';

global.fetch = async () => ({ ok: true, json: async () => de });

let neuAufbauen = () => {};
vi.mock('../../../src/renderer/modules/views/pane-render.js', async (importOriginal) => ({
  ...(await importOriginal()),
  renderPaneContent: () => neuAufbauen(),
}));

const { loadTranslations, applyTranslations } = await import('../../../src/renderer/i18n.js');
const { bindPerspectiveEventsEditor } =
  await import('../../../src/renderer/modules/events/events-editor.js');
const { cancelRowEdit } = await import('../../../src/renderer/modules/events/events-row-edit.js');
const { closeLinkDialog } =
  await import('../../../src/renderer/modules/events/events-link-dialogs.js');
const { applyPerspectiveEventsIfPresent } =
  await import('../../../src/renderer/modules/events/events-view.js');
const { applyPerspectiveEventsViewStates } =
  await import('../../../src/renderer/modules/events/events-view-state.js');
const { uebernimmEventsLegacy } =
  await import('../../../src/renderer/modules/events/events-legacy-schalter.js');
const { state, statusbarHint } = await import('../../../src/renderer/modules/app/app-state.js');
const { paneEditors } = await import('../../../src/renderer/modules/editor/editor.js');
const { renderMarkdown } = await import('../../../src/shared/markdown/markdown.js');
const laden = createRequire(import.meta.url);
const { parsePerspectiveEvents, EVENT_VIEWS } = laden('../../../src/shared/events/events-fence.js');
const { ereignisRumpf } = laden('../../../src/shared/markdown/plugins/comments-block.js');
const { localTodayIso } = laden('../../../src/shared/markdown/perspective-events.js');
const { configureEventsLegacy } = laden('../../../src/shared/markdown/events-legacy-stand.js');
window.api.configureEventsLegacy = configureEventsLegacy;
Element.prototype.scrollIntoView = () => {};

const M = '%%';
// Die Abweisung der Sperre ist der Hinweis «events.hint.notFound».
const ABWEISUNG = de['events.hint.notFound'];
// Ohne Angabe läuft der kurze Ausschnitt der Suite: die Fälle 100 bis 159.
// In ihm liegen drei Fälle (140, 144, 154), an denen der Stand vor der
// Behebung des Befunds aus dem Sicherheits-Nachblick Privates offenlegte
// (Gegenprobe vom 2026-12-23); wer den Ausschnitt verlegt, wiederholt sie.
const angabe = (name, vorgabe) => {
  const wert = process.env[name];
  return wert === undefined || wert === '' ? vorgabe : Number(wert);
};
const START = angabe('EM4ME_ZUFALL_START', 20261223);
const FAELLE = angabe('EM4ME_ZUFALL_FAELLE', 60);
const AB = angabe('EM4ME_ZUFALL_AB', 100);
const NUR_FALL = process.env.EM4ME_ZUFALL_FALL;
const BERICHT = process.env.EM4ME_ZUFALL_BERICHT || '';
// Die zehn Schreibwege des Ereignis-Blocks, jeder endet in writeBody.
const WEGE = [
  'anlegen',
  'bearbeiten',
  'duplizieren',
  'loeschen',
  'ansicht',
  'filterSpeichern',
  'filterLoeschen',
  'fensterVerknuepfen',
  'fensterVerwaistLoesen',
  'dialogVerknuepfen',
];
const VERKNUEPFUNG = new Set(['fensterVerknuepfen', 'fensterVerwaistLoesen', 'dialogVerknuepfen']);

// --- Zufall mit festem Startwert -----------------------------------------------------

function zufall(saat) {
  let a = saat >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ganz = (r, n) => Math.floor(r() * n);
const wahl = (r, liste) => liste[ganz(r, liste.length)];
const mit = (r, anteil) => r() < anteil;
const gemischt = (r, liste) => {
  const aus = [...liste];
  for (let i = aus.length - 1; i > 0; i--) {
    const j = ganz(r, i + 1);
    [aus[i], aus[j]] = [aus[j], aus[i]];
  }
  return aus;
};

// --- Erzeuger ------------------------------------------------------------------------

// Jedes Wort ist eine eigene Marke: S steht im Grundbestand, G in einem
// Kommentar, N in einer Eingabe. Was privat ist, entscheidet die Anzeige des
// Blocks, nicht der Buchstabe.
const MARKE = /[SGN]x\d{3}y/g;
const markenIn = (text) => new Set(String(text).match(MARKE) || []);
const zeile = (zellen) => `| ${zellen.join(' | ')} |`;
// Anzeige-Fassung eines Rumpfs: was die Anzeige liest.
const anzeige = (rumpf) => parsePerspectiveEvents(ereignisRumpf(rumpf));

function textZelle(r, neu, art) {
  const w = r();
  if (w < 0.6) return neu(art);
  if (w < 0.75) return `${neu(art)} ${neu(art)}`;
  if (w < 0.83) return `${neu(art)} \`${M}\` ${neu(art)}`;
  if (w < 0.91) return `${neu(art)} \\${M} ${neu(art)}`;
  if (w < 0.96) return `${neu(art)} \\| ${neu(art)}`;
  return `${neu(art)}, ${neu(art)}`;
}

function eintrag(r, neu, art, kennung = '') {
  const tag = String(1 + ganz(r, 28)).padStart(2, '0');
  const monat = String(1 + ganz(r, 12)).padStart(2, '0');
  return [
    `2026-${monat}-${tag}`,
    mit(r, 0.1) ? '2026-12-30' : '',
    textZelle(r, neu, art),
    '',
    mit(r, 0.3) ? neu(art) : '',
    mit(r, 0.1) ? 'x' : '',
    kennung,
    '',
    '',
  ];
}

// Grundbestand ohne Kommentar: Steuer-Zeilen, Einträge mit Kennungen und
// Bezügen (auch einseitigen und verwaisten), selten eine Zeile, die nichts
// ergibt.
function grundBestand(r, neu, ziel) {
  const steuer = [];
  const paar = VERKNUEPFUNG.has(ziel);
  if (mit(r, 0.5)) steuer.push(`view: ${mit(r, 0.75) ? 'table' : wahl(r, EVENT_VIEWS)}`);
  for (let i = Math.max(ganz(r, 3), ziel === 'filterLoeschen' ? 1 : 0); i > 0; i--) {
    steuer.push(`filter: ${neu('S')} := text=${neu('S')}${mit(r, 0.3) ? '; notes=x' : ''}`);
  }
  const eintraege = [];
  const zahl = (paar ? 2 : 1) + ganz(r, 5);
  for (let i = 0; i < zahl; i++) {
    eintraege.push(eintrag(r, neu, 'S', mit(r, 0.5) ? `E${i + 1}` : ''));
  }
  const kennungen = eintraege.map((e) => e[6]).filter(Boolean);
  const dazu = (zelle, bezug) => (zelle === '' ? bezug : `${zelle}, ${bezug}`);
  for (const e of eintraege) {
    for (const spalte of [7, 8]) {
      if (!mit(r, paar ? 0.4 : 0.25)) continue;
      const andere = kennungen.filter((k) => k !== e[6]);
      const bezug = mit(r, 0.3) || andere.length === 0 ? 'E99' : wahl(r, andere);
      e[spalte] = dazu(e[spalte], mit(r, 0.2) ? `${bezug}, E98` : bezug);
      // Meist steht der Gegen-Bezug beim anderen Eintrag, wie die Anwendung ihn schreibt.
      const gegen = eintraege.find((anderer) => anderer[6] === bezug);
      if (gegen && e[6] && mit(r, 0.6)) gegen[15 - spalte] = dazu(gegen[15 - spalte], e[6]);
    }
  }
  if (ziel === 'fensterVerwaistLoesen' && !eintraege.some((e) => /E9\d/.test(e[7] + e[8]))) {
    const e = wahl(r, eintraege);
    const spalte = wahl(r, [7, 8]);
    e[spalte] = dazu(e[spalte], 'E99');
  }
  const zeilen = [...steuer, ...eintraege.map(zeile)];
  if (mit(r, 0.03)) zeilen.splice(ganz(r, zeilen.length + 1), 0, `${neu('S')} frei`);
  if (mit(r, 0.1)) zeilen.splice(ganz(r, zeilen.length + 1), 0, '');
  // Selten steht eine Steuer-Zeile hinter den Einträgen.
  if (steuer.length > 0 && mit(r, 0.1)) zeilen.push(zeilen.shift());
  return zeilen;
}

// Kommentare, wie ein Anwender sie setzt: auf eigenen Zeilen (auch um einen
// ganzen Eintrag), in einer Zelle hinter ihrem Inhalt, am Ende einer
// Steuer-Zeile. In einer Bezugs-Zelle steht darin auch eine echte Kennung.
function ordentlicheKommentare(r, zeilen, neu) {
  for (let i = 1 + ganz(r, 3); i > 0; i--) {
    const art = ganz(r, 4);
    const orte = (probe) => zeilen.map((z, nr) => (probe(z) ? nr : -1)).filter((nr) => nr >= 0);
    const eintragsZeilen = orte((z) => z.startsWith('|'));
    const steuerZeilen = orte((z) => /^(view|filter):/.test(z));
    if (art === 0) {
      const innen = mit(r, 0.6) ? zeile(eintrag(r, neu, 'G')) : neu('G');
      zeilen.splice(ganz(r, zeilen.length + 1), 0, M, innen, M);
    } else if (art === 1 && eintragsZeilen.length > 0) {
      const nr = wahl(r, eintragsZeilen);
      const zellen = zeilen[nr].slice(2, -2).split(' | ');
      const spalte = wahl(r, [0, 2, 2, 4, 7, 8]);
      let innen = mit(r, 0.3) ? `${neu('G')}, ${neu('G')}` : neu('G');
      if (spalte >= 7 && mit(r, 0.5)) innen = `E${1 + ganz(r, 5)}`;
      zellen[spalte] = `${zellen[spalte]} ${M}${innen}${M}`.trim();
      zeilen[nr] = zeile(zellen);
    } else if (art === 2 && steuerZeilen.length > 0) {
      const nr = wahl(r, steuerZeilen);
      zeilen[nr] = `${zeilen[nr]} ${M}${neu('G')}${M}`;
    } else {
      zeilen.splice(ganz(r, zeilen.length + 1), 0, `${M}${neu('G')}${M}`);
    }
  }
}

// Kommentare an beliebiger Stelle: Marker zwischen zwei Zeichen des Blocks,
// bevorzugt an Zeilen- und Zellgrenzen, dazu zwei Zeilen, die ein Marker zu
// einer verbindet. Eine Marke wird nie zerteilt.
// Ein Kommentar, der auf einer früheren Zeile beginnt und mitten in einer
// Zeile schließt: Das Dokument liest diese Zeile ganz, die Anzeige nur ihren
// Rest. Zur Hälfte hängt hinter dem schließenden Marker die nächste Zeile, der
// Rest ist dann selbst eine Steuer-Zeile oder ein Eintrag (der Aufbau des
// Befunds aus dem Sicherheits-Nachblick, Runde 5).
function ueberZeilen(r, zeilen, neu) {
  const steuer = zeilen
    .map((zeile, i) => (/^(view|filter|query):/.test(zeile) ? i : -1))
    .filter((i) => i >= 0);
  const nr = steuer.length > 0 && mit(r, 0.6) ? wahl(r, steuer) : ganz(r, zeilen.length);
  if (nr + 1 < zeilen.length && mit(r, 0.5)) {
    zeilen.splice(nr, 2, `${zeilen[nr]} ${M} ${zeilen[nr + 1]}`);
  } else {
    const zeile = zeilen[nr];
    const orte = [];
    for (let ort = 1; ort < zeile.length; ort++) {
      if (/\w/.test(zeile[ort - 1]) && /\w/.test(zeile[ort])) continue;
      orte.push(ort);
    }
    if (orte.length === 0) return;
    const ort = wahl(r, orte);
    zeilen[nr] = `${zeile.slice(0, ort)}${M}${zeile.slice(ort)}`;
  }
  // Der öffnende Marker: als eigene Zeile, mit Text oder am Ende einer Zeile davor.
  const vor = mit(r, 0.5) ? nr : ganz(r, nr + 1);
  const art = ganz(r, 3);
  if (art === 0 || vor === 0) zeilen.splice(vor, 0, M);
  else if (art === 1) zeilen.splice(vor, 0, `${M} ${neu('G')}`);
  else zeilen[vor - 1] = `${zeilen[vor - 1]} ${M}`;
}

function wildeKommentare(r, zeilen, neu) {
  if (mit(r, 0.4)) ordentlicheKommentare(r, zeilen, neu);
  const gespannt = mit(r, 0.45);
  if (gespannt) ueberZeilen(r, zeilen, neu);
  else if (zeilen.length > 1 && mit(r, 0.5)) {
    const nr = ganz(r, zeilen.length - 1);
    zeilen.splice(nr, 2, `${zeilen[nr]} ${M} ${zeilen[nr + 1]}`);
  }
  let text = zeilen.join('\n');
  for (let i = (gespannt ? 0 : 1) + ganz(r, gespannt ? 3 : 4); i > 0; i--) {
    const grenzen = [];
    const frei = [];
    for (let ort = 0; ort <= text.length; ort++) {
      const davor = text[ort - 1] || '\n';
      const danach = text[ort] || '\n';
      if (/\w/.test(davor) && /\w/.test(danach)) continue;
      frei.push(ort);
      if ('\n|:'.includes(davor) || '\n|'.includes(danach)) grenzen.push(ort);
    }
    const ort = wahl(r, mit(r, 0.7) ? grenzen : frei);
    const einsatz = wahl(r, [M, M, M, `${M} `, ` ${M}`, `${M}${neu('G')} `, `${M}\n`, `\n${M}`]);
    text = text.slice(0, ort) + einsatz + text.slice(ort);
  }
  return text.split('\n');
}

// Ein Block für den Schreibweg `ziel`. Zeigt die Anzeige des Blocks einen
// Struktur-Fehler, bietet sie keine Bedienung an; solche Blöcke bleiben zu
// einem kleinen Teil im Lauf (die Fehler-Anzeige darf nichts Privates zeigen),
// sonst wird neu erzeugt.
function erzeuge(r, ziel) {
  let nr = 0;
  const neu = (art) => `${art}x${String(++nr).padStart(3, '0')}y`;
  const w = r();
  const gewollt = w < 0.2 ? 'ohne' : w < 0.5 ? 'ordentlich' : 'wild';
  const mitFehler = mit(r, 0.05);
  let zeilen;
  let rumpf;
  for (let versuch = 0; versuch < 8; versuch++) {
    zeilen = grundBestand(r, neu, ziel);
    if (gewollt === 'ordentlich') ordentlicheKommentare(r, zeilen, neu);
    if (gewollt === 'wild') zeilen = wildeKommentare(r, zeilen, neu);
    rumpf = zeilen.join('\n');
    if (mitFehler || anzeige(rumpf).errors.length === 0) break;
  }
  // «Ohne privaten Kommentar» sagt die Anzeige selbst: Sie liest denselben Text.
  const art = gewollt === 'ohne' && ereignisRumpf(rumpf) !== rumpf ? 'wild' : gewollt;
  // Das bisherige Auswahlfenster gibt es nur mit seinem Schalter, die Dialoge nur ohne ihn.
  const altesFenster = ziel.startsWith('fenster') || (ziel !== 'dialogVerknuepfen' && mit(r, 0.2));
  return { art, zeilen, neu, altesFenster };
}

// --- Seite und Bedienung -------------------------------------------------------------

let wurzel;
let schritte;

const schalter = (an) => uebernimmEventsLegacy({ ...EVENTS_LEGACY_VORGABE, ...an });
const quelltext = () => paneEditors[0].state.doc.toString();
const rumpfJetzt = () => quelltext().split('\n').slice(1, -2).join('\n');

function aufbauen() {
  wurzel.innerHTML = `<div class="markdown-body">${renderMarkdown(quelltext(), 'de')}</div>`;
  applyTranslations(wurzel);
  applyPerspectiveEventsIfPresent(wurzel);
  applyPerspectiveEventsViewStates(wurzel);
}

function seite(zeilen) {
  const quelle = ['```perspective-events', ...zeilen, '```', ''].join('\n');
  state.panes[0].tabs = [{ path: 'C:/Bereich/Termine.md', viewMode: 'rendered' }];
  state.panes[0].activeIndex = 0;
  schritte = 0;
  paneEditors[0] = {
    state: EditorState.create({ doc: quelle }),
    dispatch(spec) {
      schritte += 1;
      this.state = this.state.update(spec).state;
    },
  };
  wurzel = document.createElement('div');
  wurzel.className = 'pane-group';
  wurzel.dataset.pane = '0';
  document.body.appendChild(wurzel);
  bindPerspectiveEventsEditor(wurzel);
  neuAufbauen = aufbauen;
  aufbauen();
}

function raeumeAuf() {
  cancelRowEdit();
  closeLinkDialog();
  document.querySelectorAll('.pev-link-popup').forEach((el) => el.remove());
}

const maus = (el) =>
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
const setze = (el, wert) => {
  el.value = wert;
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const ruhe = () => new Promise((fertig) => setTimeout(fertig, 0));
const reihen = () =>
  [...wurzel.querySelectorAll('tbody tr[data-ev-row]')].filter((tr) =>
    tr.querySelector('.pev-edit-btn'),
  );
const offen = () => wurzel.querySelector('tr.pev-editing');
const dialog = () => document.querySelector('.pev-linkdlg-modal');
const platz = (tr) => Number(tr.dataset.evRow);
const neuerTag = (r) => `2026-11-${String(1 + ganz(r, 28)).padStart(2, '0')}`;

const felder = (e) => [e.date, e.end, e.text, e.category, e.notes, e.recurring];
const kurz = (e) => JSON.stringify(felder(e));
const voll = (e) => JSON.stringify([...felder(e), e.id, e.predecessors, e.successors]);
const neuVoll = (werte) => JSON.stringify([...werte, null, [], []]);

// Jeder Weg bedient die Oberfläche und sagt, was der Anwender damit verlangt
// hat: Einträge der Anzeige, die hinzukommen (plus) oder gehen (minus), die
// Ansicht, den Filter. `null` heißt: an diesem Block nicht bedienbar.
// `zeige(wo)` prüft eine Zwischen-Anzeige (Auswahlfenster, Dialog) auf Privates.
const BEDIENUNG = {
  anlegen(r, fall) {
    const text = fall.neu('N');
    const tag = neuerTag(r);
    const feld = wurzel.querySelector('.pev-form-text');
    const knopf = wurzel.querySelector(
      '.pev-add-btn:not(.pev-filter-save):not(.pev-filter-delete)',
    );
    if (!feld || !knopf) return null;
    setze(feld, text);
    setze(wurzel.querySelector('input.pev-form-date'), tag);
    const kategorie = wurzel.querySelector('.pev-form-category').value;
    const wiederkehrend = wurzel.querySelector('.pev-form-recurring-box').checked;
    maus(knopf);
    return { plus: [neuVoll([tag, '', text, kategorie, '', wiederkehrend])] };
  },
  bearbeiten(r, fall, vorher) {
    const tr = wahl(r, reihen());
    const alt = tr && vorher.entries[platz(tr)];
    if (!alt) return null;
    maus(tr.querySelector('.pev-edit-btn'));
    const form = offen();
    if (!form) return null;
    const neu = { ...alt };
    const tagOffen = form.querySelector('.pev-edit-date').value;
    if (mit(r, 0.7)) {
      neu.text = fall.neu('N');
      setze(form.querySelector('.pev-edit-text'), neu.text);
    }
    if (mit(r, 0.4)) {
      neu.notes = fall.neu('N');
      setze(form.querySelector('.pev-edit-notes'), neu.notes);
    }
    if (mit(r, 0.5)) {
      neu.date = neuerTag(r);
      setze(form.querySelector('.pev-edit-date'), neu.date);
    }
    // Ein Zeitpunkt, den das Datumsfeld nicht fassen kann, steht dort leer;
    // die Anwendung setzt dann den heutigen Tag. Ein Zeitpunkt, den das Formular
    // unverändert zurückgibt, bleibt in der Anzeige, wie er war (er kann dort
    // ganz in einem Kommentar liegen).
    const tag = form.querySelector('.pev-edit-date').value;
    if (!tag) neu.date = localTodayIso();
    else if (tag !== tagOffen) neu.date = tag;
    // Das Ende ebenso: Das Formular zeigt die Zelle der Dokument-Zeile. Liest
    // die Anzeige ihr Ende aus einer anderen Zelle (die Zeile beginnt in einem
    // Kommentar) und gibt das Formular seine Zelle unverändert zurück, bleibt
    // das Ende der Anzeige, wie es war.
    const quelle = parsePerspectiveEvents(rumpfJetzt().split('\n')[alt.line - 1] || '').entries[0];
    const ende = form.querySelector('.pev-edit-end').value;
    if (!quelle || quelle.end === alt.end || ende !== quelle.end) neu.end = ende;
    // Die Kategorie ebenso. Dazu kennt die Auswahl nur die festen Kategorien:
    // Eine andere (von Hand geschrieben) steht dort als «keine» und wird beim
    // Speichern geleert, schon in der Fassung 1.166.1 (Befund-Eingang).
    const kategorie = form.querySelector('.pev-edit-category').value;
    if (!quelle || quelle.category === alt.category || kategorie !== quelle.category)
      neu.category = kategorie;
    // Ein Ende schließt die Wiederkehr aus: Die Bearbeitungs-Zeile hakt sie ab.
    if (ende) neu.recurring = false;
    maus(form.querySelector('.pev-save-btn'));
    return { minus: [voll(alt)], plus: [voll(neu)] };
  },
  duplizieren(r, fall, vorher) {
    const tr = wahl(r, reihen());
    const alt = tr && vorher.entries[platz(tr)];
    if (!alt) return null;
    maus(tr.querySelector('.pev-dup-btn'));
    return { plus: [neuVoll(felder(alt))] };
  },
  loeschen(r, fall, vorher) {
    const tr = wahl(r, reihen());
    const alt = tr && vorher.entries[platz(tr)];
    if (!alt) return null;
    // Gelöscht wird die Dokument-Zeile. Beginnt sie in einem Kommentar, trägt
    // sie im Dokument eine andere Kennung als in der Anzeige; gelöst werden die
    // Bezüge auf beide.
    const roh = parsePerspectiveEvents(rumpfJetzt().split('\n')[alt.line - 1] || '').entries[0];
    maus(tr.querySelector('.pev-del-btn'));
    return { minus: [voll(alt)], geloest: [alt.id, roh && roh.id].filter(Boolean) };
  },
  ansicht(r) {
    const knopf = wahl(r, [...wurzel.querySelectorAll('.pev-viewbtn:not(.active)')]);
    if (!knopf) return null;
    maus(knopf);
    return { ansicht: knopf.dataset.evViewbtn };
  },
  filterSpeichern(r, fall) {
    const leiste = wurzel.querySelector('.pev-filter-toggle');
    if (!leiste) return null;
    if (!wurzel.querySelector('.pev-filter-name')) maus(leiste);
    const feld = wurzel.querySelector('.pev-filter-name');
    if (!feld) return null;
    const name = fall.neu('N');
    setze(feld, name);
    maus(wurzel.querySelector('.pev-filter-save'));
    return { filterPlus: name };
  },
  filterLoeschen(r) {
    const leiste = wurzel.querySelector('.pev-filter-toggle');
    if (!leiste) return null;
    if (!wurzel.querySelector('.pev-filter-saved')) maus(leiste);
    const liste = wurzel.querySelector('.pev-filter-saved');
    const namen = liste ? [...liste.options].map((o) => o.value).filter(Boolean) : [];
    if (namen.length === 0) return null;
    const name = wahl(r, namen);
    liste.value = name;
    liste.dispatchEvent(new Event('change', { bubbles: true }));
    maus(wurzel.querySelector('.pev-filter-delete'));
    return { filterMinus: name };
  },
  fensterVerknuepfen(r, fall, vorher, zeige) {
    const tr = wahl(r, reihen());
    const knopf = tr && tr.querySelector('.pev-link-btn');
    if (!knopf) return null;
    maus(knopf);
    const fenster = document.querySelector('.pev-link-popup');
    if (!fenster) return null;
    zeige('Auswahlfenster');
    const ziel = wahl(r, [
      ...fenster.querySelectorAll('.pev-link-item:not(.pev-link-broken) .pev-link-kind'),
    ]);
    if (!ziel) return null;
    maus(ziel);
    return {};
  },
  fensterVerwaistLoesen(r, fall, vorher, zeige) {
    for (const tr of gemischt(r, reihen())) {
      const knopf = tr.querySelector('.pev-link-btn');
      if (!knopf) return null;
      maus(knopf);
      const fenster = document.querySelector('.pev-link-popup');
      const ziel =
        fenster && wahl(r, [...fenster.querySelectorAll('.pev-link-broken .pev-link-kind')]);
      if (ziel) {
        zeige('Auswahlfenster');
        maus(ziel);
        return {};
      }
      document.querySelectorAll('.pev-link-popup').forEach((el) => el.remove());
    }
    return null;
  },
  dialogVerknuepfen(r, fall, vorher, zeige) {
    const tr = wahl(r, reihen());
    if (!tr) return null;
    maus(tr.querySelector('.pev-edit-btn'));
    const form = offen();
    if (!form) return null;
    const art = wahl(r, ['predecessor', 'successor']);
    const weg = wahl(r, ['add', 'add', 'manage']);
    const knopf = form.querySelector(
      `.pev-link-edit[data-ev-link-kind="${art}"][data-ev-link-op="${weg}"]`,
    );
    if (!knopf) return null;
    maus(knopf);
    if (!dialog()) return null;
    // Der Dialog «pflegen» nennt einen verwaisten Bezug mit dem Quelltext
    // seiner Zelle; das ist Bearbeitung der eigenen Datei (4T-003353, «Bekannte
    // Grenzen»). Privates aus der bearbeiteten Dokument-Zeile zählt dort nicht,
    // alles andere schon.
    const eigene = vorher.entries[platz(tr)];
    const quelle = eigene ? rumpfJetzt().split('\n')[eigene.line - 1] || '' : '';
    zeige('Dialog', weg === 'manage' ? quelle : '');
    if (weg === 'add') {
      const ziel = wahl(r, [...dialog().querySelectorAll('label.pev-linkdlg-row input')]);
      if (!ziel) return null;
      ziel.checked = true;
      ziel.dispatchEvent(new Event('change', { bubbles: true }));
      maus(dialog().querySelector('.pev-linkdlg-add'));
    } else {
      const ziel = wahl(r, [...dialog().querySelectorAll('.pev-linkdlg-row .pev-linkdlg-remove')]);
      if (!ziel) return null;
      maus(ziel);
    }
    return {};
  },
};

// Mehrfach-Menge als sortierte Liste, mit Zu- und Abgang.
function menge(liste, plus = [], minus = []) {
  const aus = [...liste];
  for (const weg of minus) {
    const ort = aus.indexOf(weg);
    if (ort >= 0) aus.splice(ort, 1);
    else aus.push(`fehlt schon vorher: ${weg}`);
  }
  return [...aus, ...plus].sort();
}
const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Zusage 2 an den Wegen ohne Verknüpfung: Die Einträge der Anzeige sind
// dieselben wie vorher, fortgeschrieben um genau das Verlangte. Löschen löst
// zudem die Bezüge auf den gelöschten Eintrag; steht ein solcher Bezug in
// einer Zelle mit privatem Kommentar, bleibt die Zelle unberührt und der Bezug
// verwaist stehen. Beides gilt hier als verlangt. Gelöst werden die Bezüge auf
// die Kennung der Anzeige und auf die der Dokument-Zeile (`verlangt.geloest`).
function pruefeEintraege(vorher, nachher, verlangt, fund) {
  const ohne = (liste) => liste.filter((k) => !verlangt.geloest.includes(k));
  const alt = vorher.entries.map((e) =>
    verlangt.geloest
      ? voll({ ...e, predecessors: ohne(e.predecessors), successors: ohne(e.successors) })
      : voll(e),
  );
  const minus = (verlangt.minus || []).map((m) => {
    if (!verlangt.geloest) return m;
    const e = vorher.entries.find((kandidat) => voll(kandidat) === m);
    return voll({ ...e, predecessors: ohne(e.predecessors), successors: ohne(e.successors) });
  });
  const soll = menge(alt, verlangt.plus, minus);
  const ist = menge(
    nachher.entries.map((e) =>
      verlangt.geloest
        ? voll({ ...e, predecessors: ohne(e.predecessors), successors: ohne(e.successors) })
        : voll(e),
    ),
  );
  if (!gleich(soll, ist)) {
    fund(
      'Zusage 2',
      `Einträge der Anzeige: erwartet ${JSON.stringify(soll)}, ist ${JSON.stringify(ist)}`,
    );
  }
}

// Zusage 2 an den drei Wegen der Verknüpfung: Jeder Eintrag bleibt an seinem
// Platz, mit seinen Feldern und seiner Kennung (eine fehlende darf vergeben
// werden). An den Bezügen ändert sich nur das eine verlangte Paar: höchstens
// zwei Einträge, und je Eintrag nur die Kennung des anderen, oder eine einzige
// Kennung an einem Eintrag (verwaister oder einseitiger Bezug). Eine Kennung
// mit Komma (nur von Hand zu erzeugen) liest die Anwendung nach dem Verknüpfen
// als mehrere Bezüge; das gilt schon in der Fassung 1.166.1, hängt nicht an
// privaten Kommentaren und steht im Befund-Eingang der Fehlerbehebung. Hier
// zählen ihre Teile deshalb als die eine verlangte Kennung.
const teile = (kennung) =>
  String(kennung || '')
    .split(',')
    .map((teil) => teil.trim())
    .filter((teil) => teil !== '');
function pruefeBezuege(vorher, nachher, fund) {
  if (vorher.entries.length !== nachher.entries.length) {
    fund(
      'Zusage 2',
      `Zahl der Einträge: ${vorher.entries.length} vorher, ${nachher.entries.length} nachher`,
    );
    return;
  }
  const wechsel = [];
  vorher.entries.forEach((alt, i) => {
    const neu = nachher.entries[i];
    if (kurz(alt) !== kurz(neu)) fund('Zusage 2', `Eintrag ${i}: ${kurz(alt)} wurde ${kurz(neu)}`);
    if (alt.id !== neu.id && alt.id !== null)
      fund('Zusage 2', `Eintrag ${i}: Kennung ${alt.id} wurde ${neu.id}`);
    for (const spalte of ['predecessors', 'successors']) {
      const rest = [...alt[spalte]];
      for (const k of neu[spalte]) {
        const ort = rest.indexOf(k);
        if (ort >= 0) rest.splice(ort, 1);
        else wechsel.push({ i, spalte, k, art: 'neu' });
      }
      for (const k of rest) wechsel.push({ i, spalte, k, art: 'fort' });
    }
  });
  const orte = [...new Set(wechsel.map((w) => w.i))];
  let erlaubt = orte.length <= 2;
  if (erlaubt && orte.length === 2) {
    const [a, b] = orte;
    const kennung = (i) => [vorher.entries[i].id, nachher.entries[i].id].flatMap(teile);
    erlaubt = orte.every((ort) => {
      const andere = [...new Set(kennung(ort === a ? b : a))];
      const hier = wechsel.filter((w) => w.i === ort);
      return hier.length <= Math.max(1, andere.length) && hier.every((w) => andere.includes(w.k));
    });
  }
  if (erlaubt && orte.length === 1)
    erlaubt = wechsel.length <= 2 && new Set(wechsel.map((w) => w.k)).size === 1;
  if (!erlaubt)
    fund('Zusage 2', `Bezüge: mehr als das verlangte Paar geändert: ${JSON.stringify(wechsel)}`);
}

// Ein Fall: Block erzeugen, einen Weg bedienen, die Zusagen prüfen.
async function fahreFall(nummer) {
  const r = zufall((START ^ Math.imul(nummer + 1, 0x9e3779b1)) >>> 0);
  // Jeder zehnte Fall gilt demselben Schreibweg; ist er am Block nicht
  // bedienbar, kommt ein anderer an die Reihe.
  const ziel = WEGE[nummer % WEGE.length];
  const fall = erzeuge(r, ziel);
  const funde = [];
  const fund = (zusage, text) => funde.push({ zusage, text });
  schalter(fall.altesFenster ? { links: true } : {});
  seite(fall.zeilen);
  const rumpfVorher = rumpfJetzt();
  const vorher = anzeige(rumpfVorher);
  const sichtbarVorher = markenIn(ereignisRumpf(rumpfVorher));
  const privat = [...markenIn(rumpfVorher)].filter((marke) => !sichtbarVorher.has(marke));
  // Gemessen wird der gezeigte Text. Die Eingabefelder der Bearbeitungs-Zeile
  // tragen den Quelltext der Zelle samt Kommentar; das ist Bearbeitung der
  // eigenen Datei und keine Anzeige (Bedrohungsmodell, Zeile «Private Kommentare»).
  const zeige = (wo, bearbeitet = '') => {
    const text = document.body.textContent;
    const frei = markenIn(bearbeitet);
    const offenGelegt = privat.filter((marke) => text.includes(marke) && !frei.has(marke));
    if (offenGelegt.length > 0) fund('Zusage 1', `${wo} zeigt Privates: ${offenGelegt.join(', ')}`);
  };
  zeige('Anzeige vor dem Schreiben');

  let weg = null;
  let verlangt = null;
  let abgewiesen = false;
  for (const kandidat of [ziel, ...gemischt(r, WEGE).filter((name) => name !== ziel)]) {
    statusbarHint.textContent = '';
    try {
      verlangt = BEDIENUNG[kandidat](r, fall, vorher, zeige);
      await ruhe();
      await ruhe();
    } catch (fehler) {
      fund('Ablauf', `Ausnahme im Weg ${kandidat}: ${fehler.stack || fehler}`);
      verlangt = {};
    }
    abgewiesen = statusbarHint.textContent === ABWEISUNG;
    if (verlangt || schritte > 0) {
      weg = kandidat;
      break;
    }
    raeumeAuf();
  }
  const geschrieben = schritte > 0;
  raeumeAuf();
  const rumpfNachher = rumpfJetzt();
  if (!geschrieben && rumpfNachher !== rumpfVorher)
    fund('Ablauf', 'Dokument ohne Schreiben geändert');
  if (geschrieben) {
    const nachher = anzeige(rumpfNachher);
    // Zusage 1 am Dokument und an der Anzeige.
    const sichtbar = markenIn(ereignisRumpf(rumpfNachher));
    const offenGelegt = privat.filter((marke) => sichtbar.has(marke));
    if (offenGelegt.length > 0) fund('Zusage 1', `nachher sichtbar: ${offenGelegt.join(', ')}`);
    zeige('Anzeige nach dem Schreiben');
    // Zusage 2: Einträge und Bezüge, dann Ansicht, Abfrage und Filter.
    if (VERKNUEPFUNG.has(weg)) pruefeBezuege(vorher, nachher, fund);
    else pruefeEintraege(vorher, nachher, verlangt, fund);
    // Eine Zeile «view:» ohne Wert und eine fehlende Zeile zeigen dasselbe.
    const sollAnsicht = verlangt.ansicht || vorher.view || null;
    if ((nachher.view || null) !== sollAnsicht)
      fund('Zusage 2', `Ansicht: erwartet ${sollAnsicht}, ist ${nachher.view}`);
    if (nachher.query !== vorher.query)
      fund('Zusage 2', `Abfrage: erwartet ${vorher.query}, ist ${nachher.query}`);
    const namen = (modell, ohne) =>
      modell.savedFilters
        .filter((f) => f.name !== ohne)
        .map((f) => JSON.stringify(f))
        .sort();
    const sollFilter = namen(vorher, verlangt.filterMinus);
    const istFilter = namen(nachher, verlangt.filterPlus);
    if (!gleich(sollFilter, istFilter))
      fund('Zusage 2', `Filter: erwartet ${sollFilter}, ist ${istFilter}`);
    if (verlangt.filterPlus && !nachher.savedFilters.some((f) => f.name === verlangt.filterPlus))
      fund('Zusage 2', `Filter ${verlangt.filterPlus} fehlt nach dem Speichern`);
  }
  if (abgewiesen && fall.art === 'ohne') fund('Zusage 3', 'abgewiesen ohne privaten Kommentar');
  // Trägt eine Zelle der Kennung oder der Bezüge selbst einen Kommentar, darf
  // die Anwendung eine Verknüpfung an ihr abweisen: Sie müsste sonst in den
  // Kommentar hineinschreiben.
  const bezugMitKommentar = rumpfVorher
    .split('\n')
    .filter((zeile) => zeile.trim().startsWith('|'))
    .some((zeile) =>
      zeile
        .split(/(?<!\\)\|/)
        .slice(7, 10)
        .join('|')
        .includes(M),
    );
  if (abgewiesen && fall.art === 'ordentlich' && !(VERKNUEPFUNG.has(weg) && bezugMitKommentar))
    fund('Erhalt', 'abgewiesen neben einem ordentlichen Kommentar');
  wurzel.remove();
  wurzel = null;
  return {
    art: fall.art,
    weg,
    ausgang: geschrieben ? 'geschrieben' : abgewiesen ? 'abgewiesen' : 'ohneWirkung',
    funde,
    rumpfVorher,
    rumpfNachher,
  };
}

beforeEach(async () => {
  await loadTranslations('de');
  paneEditors.length = 0;
  statusbarHint.textContent = '';
  window.api.eventsConfirmDelete = async () => true;
  schalter({});
});

afterEach(() => {
  raeumeAuf();
  if (wurzel) wurzel.remove();
  wurzel = null;
  neuAufbauen = () => {};
  schalter({});
});

describe('Zufalls-Prüfung der Zusage am Ereignis-Block (4T-003353, AK2)', () => {
  const nummern = NUR_FALL ? [Number(NUR_FALL)] : Array.from({ length: FAELLE }, (_, i) => AB + i);

  it(
    `hält die Zusagen an ${nummern.length} erzeugten Blöcken (Startwert ${START}, ab Fall ${nummern[0]})`,
    async () => {
      const zaehlung = {};
      const jeArt = { ohne: 0, ordentlich: 0, wild: 0 };
      const funde = [];
      for (const nummer of nummern) {
        const ergebnis = await fahreFall(nummer);
        jeArt[ergebnis.art] += 1;
        const name = ergebnis.weg || 'keinWeg';
        zaehlung[name] = zaehlung[name] || { geschrieben: 0, abgewiesen: 0, ohneWirkung: 0 };
        zaehlung[name][ergebnis.ausgang] += 1;
        for (const f of ergebnis.funde) {
          funde.push(
            `Fall ${nummer} (${ergebnis.art}, ${name}, ${ergebnis.ausgang}) ${f.zusage}: ${f.text}\n` +
              `  vorher:  ${JSON.stringify(ergebnis.rumpfVorher)}\n` +
              `  nachher: ${JSON.stringify(ergebnis.rumpfNachher)}`,
          );
        }
      }
      if (BERICHT) {
        const inhalt = {
          start: START,
          ab: nummern[0],
          faelle: nummern.length,
          jeArt,
          zaehlung,
          funde,
        };
        fs.writeFileSync(BERICHT, JSON.stringify(inhalt, null, 2));
      }
      expect(funde.slice(0, 12).join('\n\n'), `${funde.length} Fund(e)`).toBe('');
      if (NUR_FALL) return;
      // Die Prüfung trägt nur, wenn jeder Schreibweg wirklich geschrieben hat
      // und alle drei Arten von Blöcken vorkamen.
      for (const weg of WEGE) {
        expect(zaehlung[weg] ? zaehlung[weg].geschrieben : 0, `Schreibweg ${weg}`).toBeGreaterThan(
          0,
        );
      }
      for (const art of Object.keys(jeArt)) {
        expect(jeArt[art], `Blöcke der Art ${art}`).toBeGreaterThan(0);
      }
    },
    Math.max(60000, nummern.length * 400),
  );
});
