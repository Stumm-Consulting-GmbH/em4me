// 4T-002771 (Epic 3E-000269, Entwurf E3, E5, E7): Einlesen eines Pakets, die
// Seite der Oberfläche.
//
// **Drei Wege, ein Ablauf.** Der Handgriff «Paket einlesen…» im Kopf der
// Übersicht der Datenbank, das Kommando und der Eintrag unter Datei → Weitere
// Datei-Funktionen → Importieren rufen dieselbe Funktion. Den Öffnen-Dialog
// zeigt der Haupt-Prozess (`database:paketImportOpen`); von dort kommen allein
// der Dateiname und die Vorschau mit relativen Pfaden, nie ein Pfad der
// Paket-Datei. Angewendet wird über `database:paketImportApply` mit der
// Signatur der Vorschau.
//
// **Ein Dialog, drei Ansichten.** Die Vorschau mit «Abbrechen» und «Einlesen»,
// die Abweisung mit ihren Dateien, Datensätzen oder Lagen, und der Bericht.
// `standGeaendert` zeigt die neue Vorschau mit einem Satz darüber; jeder übrige
// Code zeigt die Abweisung. Schließen gibt den Vorgang im Haupt-Prozess frei.
//
// **Die Übersicht** trägt je liegengebliebener Marke einen Satz samt Handgriffen
// (`einleseHinweise`): Phase `struktur` mit «Einlesen zurücknehmen», Phase
// `rollen` mit «Rollen des Pakets setzen», Phase `daten` mit «Datensätze
// nachtragen…», alle mit «Hinweis entfernen»; eine laufende oder unlesbare Marke
// ohne Handgriff.
//
// **Aktualisierung** (4T-002775, O1, O3, O5): Trägt die Antwort des Öffnens
// `art: 'aktualisierung'`, zeigt derselbe Dialog Titel, Vorschau, Knopf und
// Bericht der Aktualisierung und schickt beim Anwenden die getroffene Wahl mit
// (`wahl`). Die Übersicht kennt dazu die Phase `daten` mit «Datensätze
// nachtragen…» und «Hinweis entfernen», beide mit `art: 'daten'`; ein
// abgebrochener Dialog des Nachtragens ist kein Fehler.
//
// **Bauform** nach dem Ausgeben als Paket (`paket-export.js`); die Darstellung
// steht in `paket-import-inhalt.js` und, für die Aktualisierung, in
// `paket-aktualisierung-inhalt.js`.
//
// **Aus-Zustand:** Der Ablauf prüft zuerst das Tor der Erweiterung «Datenbank»;
// Knopf und Hinweise entstehen nur in der Übersicht, die selbst hinter dem Tor liegt.
'use strict';

import { t } from '../../i18n.js';
import { api } from '../app/api.js';
import { showStatusbarHint } from '../views/views.js';
import { isExtensionActive } from '../extensions/extension-lifecycle.js';
import {
  P,
  el,
  knopf,
  meldungText,
  markeText,
  vorschauInhalt,
  abweisungInhalt,
  berichtInhalt,
} from './paket-import-inhalt.js';
import {
  PU,
  aktualisierungVorschau,
  aktualisierungBericht,
  datenMarkeText,
  gesammelteWahl,
} from './paket-aktualisierung-inhalt.js';

export { meldungText };

// Ein Kanal-Aufruf, der nie wirft.
async function rufe(name, params) {
  try {
    const antwort = await api[name](params);
    return antwort && typeof antwort === 'object' ? antwort : { ok: false, code: 'unavailable' };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

function meldeFehler(antwort) {
  showStatusbarHint(`${P}error.${(antwort && antwort.code) || 'unavailable'}`, {
    text: meldungText(antwort),
    duration: 6000,
    error: true,
  });
}

// Die Text-Schlüssel des Dialogs je Art des Vorgangs (O1).
const DIALOG_TEXTE = Object.freeze({
  einlesen: Object.freeze({
    titel: `${P}title`,
    ok: `${P}ok`,
    lauf: `${P}busyApply`,
    abgewiesen: `${P}rejectedTitle`,
    bericht: `${P}reportTitle`,
  }),
  aktualisierung: Object.freeze({
    titel: `${PU}title`,
    ok: `${PU}ok`,
    lauf: `${PU}busy`,
    abgewiesen: `${PU}rejectedTitle`,
    bericht: `${PU}reportTitle`,
  }),
});

// Nach einem geglückten Einlesen oder Handgriff: die Übersicht frischt sich auf.
let nachEinlesen = null;

/**
 * Setzt, was nach einem geglückten Einlesen oder Handgriff geschieht.
 *
 * @param {Function|null} fn
 */
export function setzeNachPaketEinlesen(fn) {
  nachEinlesen = typeof fn === 'function' ? fn : null;
}

/**
 * Zeigt den Dialog zur Antwort des Öffnens. Löst sich auf, wenn er geschlossen ist.
 *
 * @param {object} geoeffnet Die Antwort von `databasePaketImportOpen`, ohne `canceled`.
 * @returns {Promise<boolean>} true, wenn das Paket eingelesen wurde.
 */
export function zeigeEinleseDialog(geoeffnet) {
  const aktualisierung = geoeffnet.art === 'aktualisierung';
  const T = aktualisierung ? DIALOG_TEXTE.aktualisierung : DIALOG_TEXTE.einlesen;
  const modal = el('div', 'bookmark-modal db-paket-import-modal');
  const hintergrund = el('div', 'bookmark-modal-backdrop');
  const inhalt = el('div', 'bookmark-modal-content db-paket-import-content');
  inhalt.setAttribute('role', 'dialog');
  inhalt.setAttribute('aria-modal', 'true');
  inhalt.setAttribute('aria-labelledby', 'db-paket-import-title');
  const titel = el('h2', null, t(T.titel));
  titel.id = 'db-paket-import-title';
  const datei = el('p', 'settings-hint db-paket-import-file', '');
  const koerper = el('div', 'db-paket-import-body');
  const lauf = el('p', 'settings-hint db-paket-import-busy', t(T.lauf));
  lauf.setAttribute('role', 'status');
  lauf.hidden = true;
  const knoepfe = el('div', 'bookmark-modal-buttons');
  inhalt.append(titel, datei, koerper, lauf, knoepfe);
  modal.append(hintergrund, inhalt);
  if (typeof geoeffnet.datei === 'string' && geoeffnet.datei !== '')
    datei.textContent = t(`${P}fileLabel`).split('{datei}').join(geoeffnet.datei);
  else datei.hidden = true;

  const vorgang = geoeffnet.ok === true ? geoeffnet.vorgang : null;
  let vorschau = geoeffnet.ok === true ? geoeffnet.vorschau : null;
  let laeuft = false;
  let offen = true;
  let eingelesen = false;

  const setzeLauf = (an) => {
    laeuft = an;
    lauf.hidden = !an;
    for (const k of knoepfe.querySelectorAll('button')) k.disabled = an;
  };

  return new Promise((resolve) => {
    const schliesse = () => {
      if (!offen || laeuft) return;
      offen = false;
      modal.removeEventListener('keydown', beiTaste, true);
      modal.remove();
      if (vorgang) void rufe('databasePaketImportClose', { vorgang });
      if (eingelesen && nachEinlesen !== null) nachEinlesen();
      resolve(eingelesen);
    };

    const nurSchliessen = (className, primaer = true) => {
      const zu = knopf(className, t('dialog.close'), primaer);
      zu.addEventListener('click', schliesse);
      knoepfe.replaceChildren(zu);
      setzeLauf(false);
      setTimeout(() => zu.focus(), 0);
    };

    const zeigeVorschau = (satz) => {
      titel.textContent = t(T.titel);
      koerper.replaceChildren(
        aktualisierung ? aktualisierungVorschau(vorschau, satz) : vorschauInhalt(vorschau, satz),
      );
      const abbrechen = knopf('db-paket-import-cancel', t('dialog.cancel'));
      const einlesen = knopf('db-paket-import-ok', t(T.ok), true);
      abbrechen.addEventListener('click', schliesse);
      einlesen.addEventListener('click', () => void anwenden());
      knoepfe.replaceChildren(abbrechen, einlesen);
      setzeLauf(false);
      setTimeout(() => abbrechen.focus(), 0);
    };

    const zeigeAbweisung = (antwort) => {
      titel.textContent = t(T.abgewiesen);
      koerper.replaceChildren(abweisungInhalt(antwort));
      nurSchliessen('db-paket-import-close');
    };

    const zeigeBericht = (bericht) => {
      titel.textContent = t(T.bericht);
      koerper.replaceChildren(
        aktualisierung ? aktualisierungBericht(bericht) : berichtInhalt(bericht),
      );
      nurSchliessen('db-paket-import-close');
    };

    const anwenden = async () => {
      if (laeuft || !offen || !vorschau) return;
      setzeLauf(true);
      // Beim Einlesen bleibt der Auftrag, wie er war; die Aktualisierung schickt ihre Wahl mit.
      const auftrag = { vorgang, signatur: vorschau.signatur };
      if (aktualisierung) auftrag.wahl = gesammelteWahl(koerper);
      const antwort = await rufe('databasePaketImportApply', auftrag);
      setzeLauf(false);
      if (!offen) return;
      if (antwort.ok === true) {
        eingelesen = true;
        zeigeBericht(antwort.bericht || {});
        return;
      }
      if (antwort.code === 'standGeaendert' && antwort.vorschau) {
        vorschau = antwort.vorschau;
        zeigeVorschau(t(`${P}changed`));
        return;
      }
      // Die Datensätze stehen, nur die Rollen nicht: Die Übersicht bietet den Rest an.
      // Ebenso nach einer teilweise geschriebenen Aktualisierung; der Wiederanlauf stellt sie fertig.
      if (antwort.code === 'rollenNichtGesetzt' || antwort.code === 'auftragTeilweiseGeschrieben')
        eingelesen = true;
      zeigeAbweisung(antwort);
    };

    const beiTaste = (ereignis) => {
      if (ereignis.key !== 'Escape') return;
      ereignis.preventDefault();
      ereignis.stopPropagation();
      schliesse();
    };
    hintergrund.addEventListener('click', schliesse);
    modal.addEventListener('keydown', beiTaste, true);
    document.body.appendChild(modal);
    if (vorschau) zeigeVorschau(null);
    else zeigeAbweisung(geoeffnet);
  });
}

/**
 * Liest ein Paket in den Bereich ein (Handgriff, Kommando, Datei-Menü).
 *
 * @returns {Promise<boolean>} true, wenn das Paket eingelesen wurde.
 */
export async function paketEinlesen() {
  if (!isExtensionActive('database')) return false;
  const geoeffnet = await rufe('databasePaketImportOpen', {});
  if (geoeffnet.canceled === true) return false;
  // Ohne Datei und ohne Vorschau steht nichts im Dialog: ein Satz in der Statuszeile.
  if (geoeffnet.ok !== true && typeof geoeffnet.datei !== 'string') {
    meldeFehler(geoeffnet);
    return false;
  }
  return zeigeEinleseDialog(geoeffnet);
}

/**
 * Der Handgriff «Paket einlesen…» im Kopf der Übersicht.
 *
 * @returns {HTMLButtonElement}
 */
export function paketImportKnopf() {
  const k = el('button', 'db-overview-import-paket', t(`${P}action`));
  k.type = 'button';
  k.addEventListener('click', () => void paketEinlesen());
  return k;
}

// Ein Handgriff: Kanal, Text-Schlüssel, Kennung für Klasse und Meldung, Schlüssel
// der Meldung danach und die Art des Vorgangs, die mitgeht (allein beim
// Datenschritt der Aktualisierung).
const handgriff = (kanal, text, klasse, fertig, art = null) =>
  Object.freeze({ kanal, text, klasse, fertig, art });
const VERWERFEN = handgriff(
  'databasePaketImportVerwerfen',
  `${P}mark.dismiss`,
  'dismiss',
  `${P}mark.done.dismiss`,
);

// Die Handgriffe je Phase, «Hinweis entfernen» jeweils zuletzt.
const HANDGRIFFE = Object.freeze({
  struktur: [
    handgriff(
      'databasePaketImportRueckweg',
      `${P}mark.rollback`,
      'rollback',
      `${P}mark.done.rollback`,
    ),
    VERWERFEN,
  ],
  rollen: [
    handgriff('databasePaketImportFortsetzen', `${P}mark.setRoles`, 'roles', `${P}mark.done.roles`),
    VERWERFEN,
  ],
  daten: [
    handgriff(
      'databasePaketImportFortsetzen',
      `${PU}mark.fillData`,
      'data',
      `${PU}mark.done.data`,
      'daten',
    ),
    handgriff(VERWERFEN.kanal, VERWERFEN.text, VERWERFEN.klasse, VERWERFEN.fertig, 'daten'),
  ],
});

async function fuehreHandgriffAus(h, marke) {
  const auftrag = { marke: marke.vorgang };
  if (h.art !== null) auftrag.art = h.art;
  const antwort = await rufe(h.kanal, auftrag);
  // Ein abgebrochener Dialog des Nachtragens ist kein Fehler: Es geschah nichts.
  if (antwort.canceled === true) return;
  if (antwort.ok !== true) {
    meldeFehler(antwort);
    return;
  }
  showStatusbarHint(h.fertig, { text: t(h.fertig), duration: 4000 });
  if (nachEinlesen !== null) nachEinlesen();
}

/**
 * Die Hinweise der Übersicht zu liegengebliebenen Marken eines Einlesens (E5).
 *
 * @param {{einlesen?: Array<object>}|null} daten Die Auskunft der Übersicht.
 * @returns {HTMLElement|null} null ohne Marke.
 */
export function einleseHinweise(daten) {
  const marken = daten && Array.isArray(daten.einlesen) ? daten.einlesen : [];
  if (marken.length === 0) return null;
  const rahmen = el('div', 'db-overview-import-marks');
  rahmen.setAttribute('role', 'status');
  for (const marke of marken) {
    const zeile = el('div', 'db-overview-import-mark');
    const offen = marke.laeuft !== true && marke.unlesbar !== true;
    const satz = offen && marke.phase === 'daten' ? datenMarkeText(marke) : markeText(marke);
    zeile.appendChild(el('p', 'db-overview-import-mark-text', satz));
    const handgriffe = offen ? HANDGRIFFE[marke.phase] || [VERWERFEN] : [];
    for (const h of handgriffe) {
      const k = el('button', `db-overview-import-mark-${h.klasse}`, t(h.text));
      k.type = 'button';
      k.addEventListener('click', () => {
        k.disabled = true;
        void fuehreHandgriffAus(h, marke).finally(() => {
          k.disabled = false;
        });
      });
      zeile.appendChild(k);
    }
    rahmen.appendChild(zeile);
  }
  return rahmen;
}
