// Die Fenster der Ereignis-Verknüpfungen nach dem Vorbild (Story 4S-000377):
// die kleine Liste an einer Verknüpfungs-Zahl mit dem Sprung zum Eintrag, der
// Dialog «Vorgänger festlegen» bzw. «Nachfolger festlegen» (Suche, genau eine
// Auswahl, «Hinzufügen») und der Dialog «Vorgänger pflegen» bzw. «Nachfolger
// pflegen» («Entfernen» ohne Rückfrage).
//
// Reines Darstellungs-Modul: Es kennt weder das Dokument noch die Aggregation.
// Was gezeigt wird und was ein Klick bewirkt, reicht der Aufrufer herein
// (events-links.js); so lädt dieses Modul keines der Module des Editor-Kerns
// und bleibt außerhalb ihres Import-Kreises (scripts/lint-ordner-importe.js).
//
// Die beiden Dialoge nutzen die Klassen der Modale des Bestands
// (bookmark-modal, Muster events-day-dialog.js). Anders als dort schließt ein
// Klick auf den Hintergrund nicht (Verhalten des Vorbilds); Esc, das Kreuz und
// «Abbrechen» bzw. «Schließen» schließen ohne Änderung. Esc wird am Dokument
// in der Capture-Phase abgefangen, damit es nicht zugleich die offene
// Bearbeitungszeile des Blocks abbricht. Alles aus dem Dokument geht über
// textContent in die Darstellung, nie als HTML.
'use strict';

import { t } from '../../i18n.js';

function element(tag, klasse, text) {
  const el = document.createElement(tag);
  if (klasse) el.className = klasse;
  if (text != null) el.textContent = text;
  return el;
}

function knopf(klasse, text) {
  const el = element('button', klasse, text);
  el.type = 'button';
  return el;
}

/**
 * Datums-Angabe eines Eintrags in den Dialogen: der Zeitpunkt, bei einer
 * Spanne «Beginn – Ende», ohne Zeitpunkt «Kein Datum».
 *
 * @param {{ date?: string, end?: string }} entry
 * @returns {string}
 */
export function linkDateLabel(entry) {
  const date = String((entry && entry.date) || '');
  const end = String((entry && entry.end) || '');
  if (date === '') return t('events.link.noDate');
  if (end === '' || end === date) return date;
  return t('events.day.span').replace('{from}', date).replace('{to}', end);
}

// Nach Zeitpunkt absteigend; Einträge ohne Zeitpunkt stehen am Ende, bei
// gleichem Zeitpunkt bleibt die Reihenfolge des Bestands.
function absteigend(liste) {
  return [...liste].sort((a, b) => {
    const da = String(a.date || '');
    const db = String(b.date || '');
    if (da === db) return 0;
    if (da === '') return 1;
    if (db === '') return -1;
    return da < db ? 1 : -1;
  });
}

function verwaistText(ref) {
  return `⚠ ${t('events.link.broken').replace('{v}', String(ref))}`;
}

// --- Liste an der Zahl -------------------------------------------------------------

let liste = null; // { el, beiMaus, beiTaste }

/** Schließt die Liste an der Zahl; ohne offene Liste ohne Wirkung. */
export function closeLinkList() {
  if (!liste) return;
  document.removeEventListener('mousedown', liste.beiMaus, true);
  document.removeEventListener('keydown', liste.beiTaste, true);
  liste.el.remove();
  liste = null;
}

/**
 * Öffnet an einer Verknüpfungs-Zahl die Liste ihrer Einträge. Ein Klick auf
 * einen Eintrag schließt die Liste und ruft `onJump`; ein verwaister Verweis
 * steht mit dem weichen Hinweis da und ist kein Sprungziel.
 *
 * @param {object} opts
 * @param {Element} opts.anchor Die Zahl, an der die Liste erscheint.
 * @param {string} opts.head Überschrift («Vorgänger:» bzw. «Nachfolger:»).
 * @param {string} opts.jumpTitle Hinweistext der Sprung-Knöpfe.
 * @param {Array<{ ref: string, broken: boolean, date?: string, text?: string }>} opts.items
 * @param {(item: object) => void} opts.onJump
 */
export function openLinkList({ anchor, head, jumpTitle, items, onJump }) {
  closeLinkList();
  const el = element('div', 'pev-link-popup pev-link-numlist');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', head);
  el.appendChild(element('div', 'pev-link-head', head));
  const box = element('div', 'pev-link-list');
  for (const item of items) {
    if (item.broken) {
      const zeile = element('div', 'pev-link-item pev-link-broken');
      zeile.appendChild(element('span', 'pev-link-label', verwaistText(item.ref)));
      box.appendChild(zeile);
      continue;
    }
    const zeile = element('div', 'pev-link-item');
    const sprung = knopf(
      'pev-link-label pev-link-jump',
      `${item.date ? `${item.date}: ` : ''}${item.text || ''}`,
    );
    sprung.title = jumpTitle;
    sprung.addEventListener('click', () => {
      closeLinkList();
      onJump(item);
    });
    zeile.appendChild(sprung);
    box.appendChild(zeile);
  }
  el.appendChild(box);
  document.body.appendChild(el);
  const rect = anchor.getBoundingClientRect();
  el.style.left = `${Math.max(0, Math.min(rect.left, window.innerWidth - el.offsetWidth - 12))}px`;
  el.style.top = `${Math.max(0, Math.min(rect.bottom + 4, window.innerHeight - el.offsetHeight - 12))}px`;
  const beiMaus = (ereignis) => {
    if (!(ereignis.target instanceof Element && el.contains(ereignis.target))) closeLinkList();
  };
  const beiTaste = (ereignis) => {
    if (ereignis.key !== 'Escape') return;
    ereignis.preventDefault();
    ereignis.stopPropagation();
    closeLinkList();
    if (anchor.isConnected) anchor.focus();
  };
  document.addEventListener('mousedown', beiMaus, true);
  document.addEventListener('keydown', beiTaste, true);
  liste = { el, beiMaus, beiTaste };
  const erster = el.querySelector('button.pev-link-jump');
  if (erster) erster.focus();
}

// --- Dialoge «festlegen» und «pflegen» -----------------------------------------------

let dialog = null; // { modal, beiTaste, vorher }

/** Schließt den offenen Verknüpfungs-Dialog; ohne offenen ohne Wirkung. */
export function closeLinkDialog() {
  if (!dialog) return;
  document.removeEventListener('keydown', dialog.beiTaste, true);
  dialog.modal.remove();
  dialog = null;
}

// Schließen durch den Anwender (Esc, Kreuz, «Abbrechen», «Schließen») gibt den
// Fokus an den Knopf zurück, der den Dialog geöffnet hat, sofern es ihn noch
// gibt; nach einer Änderung ist die Zeile neu gebaut und der Knopf ein anderer.
function schliesseMitFokus() {
  const vorher = dialog && dialog.vorher;
  closeLinkDialog();
  if (vorher instanceof HTMLElement && vorher.isConnected) vorher.focus();
}

// Rahmen beider Dialoge: Titel, Kreuz, Inhalt und Knopf-Zeile.
function rahmen(art, titelText) {
  closeLinkList();
  closeLinkDialog();
  const modal = element('div', `bookmark-modal pev-linkdlg-modal pev-linkdlg-${art}`);
  const hintergrund = element('div', 'bookmark-modal-backdrop');
  const inhalt = element('div', 'bookmark-modal-content pev-linkdlg');
  inhalt.setAttribute('role', 'dialog');
  inhalt.setAttribute('aria-modal', 'true');
  inhalt.setAttribute('aria-labelledby', 'pev-linkdlg-title');
  const kopf = element('div', 'pev-linkdlg-head');
  const titel = element('h2', 'pev-linkdlg-title', titelText);
  titel.id = 'pev-linkdlg-title';
  const kreuz = knopf('pev-linkdlg-x', '×');
  kreuz.title = t('dialog.close');
  kreuz.setAttribute('aria-label', t('dialog.close'));
  kreuz.addEventListener('click', schliesseMitFokus);
  kopf.append(titel, kreuz);
  const knoepfe = element('div', 'bookmark-modal-buttons');
  inhalt.appendChild(kopf);
  modal.append(hintergrund, inhalt);
  const beiTaste = (ereignis) => {
    if (ereignis.key !== 'Escape') return;
    ereignis.preventDefault();
    ereignis.stopPropagation();
    schliesseMitFokus();
  };
  return { modal, inhalt, titel, knoepfe, beiTaste, vorher: document.activeElement };
}

function zeigen(teile) {
  teile.inhalt.appendChild(teile.knoepfe);
  document.addEventListener('keydown', teile.beiTaste, true);
  document.body.appendChild(teile.modal);
  dialog = { modal: teile.modal, beiTaste: teile.beiTaste, vorher: teile.vorher };
}

/**
 * Öffnet den Dialog «Vorgänger festlegen» bzw. «Nachfolger festlegen».
 *
 * @param {object} opts
 * @param {string} opts.title Titel des Dialogs.
 * @param {Array<{ key: string, date?: string, end?: string, text?: string }>} opts.candidates
 *   Die wählbaren Einträge; `key` geht unverändert an `onAdd`.
 * @param {(key: string) => boolean | Promise<boolean>} opts.onAdd
 *   Legt die Verknüpfung an; nur bei `true` schließt der Dialog.
 */
export function openLinkAddDialog({ title, candidates, onAdd }) {
  const teile = rahmen('add', title);
  const suche = element('input', 'pev-filter-input pev-linkdlg-search');
  suche.type = 'text';
  suche.placeholder = t('events.link.filterPlaceholder');
  suche.setAttribute('aria-label', t('events.link.filterPlaceholder'));
  suche.autocomplete = 'off';
  suche.spellcheck = false;
  teile.inhalt.appendChild(suche);

  const box = element('div', 'pev-linkdlg-list');
  const zeilen = absteigend(candidates).map((kandidat) => {
    const zeile = element('label', 'pev-linkdlg-row');
    zeile.dataset.evKey = String(kandidat.key);
    const wahl = element('input', 'pev-linkdlg-pick');
    wahl.type = 'radio';
    wahl.name = 'pev-linkdlg-pick';
    const datum = linkDateLabel(kandidat);
    zeile.append(
      wahl,
      element('span', 'pev-linkdlg-date', datum),
      element('span', 'pev-linkdlg-text', kandidat.text || ''),
    );
    wahl.addEventListener('change', () => {
      for (const z of zeilen) z.zeile.classList.toggle('selected', z.wahl.checked);
    });
    box.appendChild(zeile);
    return { zeile, wahl, such: `${datum} ${kandidat.text || ''}`.toLowerCase() };
  });
  if (zeilen.length === 0) {
    box.appendChild(element('p', 'pev-linkdlg-empty', t('events.link.noneAvailable')));
  }
  teile.inhalt.appendChild(box);

  // Die Suche blendet Zeilen aus, deren Datum und Text die Eingabe nicht
  // enthalten; eine ausgeblendete Zeile ist nicht mehr gewählt.
  suche.addEventListener('input', () => {
    const nadel = suche.value.trim().toLowerCase();
    for (const z of zeilen) {
      z.zeile.hidden = nadel !== '' && !z.such.includes(nadel);
      if (z.zeile.hidden && z.wahl.checked) {
        z.wahl.checked = false;
        z.zeile.classList.remove('selected');
      }
    }
  });

  const abbrechen = knopf('btn pev-linkdlg-cancel', t('dialog.cancel'));
  abbrechen.addEventListener('click', schliesseMitFokus);
  const hinzu = knopf('btn btn-primary pev-linkdlg-add', t('events.link.add'));
  hinzu.disabled = zeilen.length === 0;
  hinzu.addEventListener('click', async () => {
    const gewaehlt = zeilen.find((z) => z.wahl.checked);
    if (!gewaehlt) return;
    const eigener = dialog;
    hinzu.disabled = true;
    const ok = await onAdd(gewaehlt.zeile.dataset.evKey);
    // Nur den eigenen Dialog schließen bzw. wieder freigeben.
    if (dialog !== eigener) return;
    if (ok) closeLinkDialog();
    else hinzu.disabled = false;
  });
  teile.knoepfe.append(abbrechen, hinzu);
  zeigen(teile);
  suche.focus();
}

/**
 * Öffnet den Dialog «Vorgänger pflegen» bzw. «Nachfolger pflegen».
 *
 * @param {object} opts
 * @param {(n: number) => string} opts.title Titel mit der laufenden Anzahl.
 * @param {Array<{ ref: string, broken: boolean, date?: string, end?: string, text?: string }>} opts.items
 *   Die verknüpften Einträge; `ref` geht unverändert an `onRemove`.
 * @param {(ref: string) => boolean | Promise<boolean>} opts.onRemove
 *   Löst die Verknüpfung; nur bei `true` verschwindet die Zeile.
 */
export function openLinkManageDialog({ title, items, onRemove }) {
  const teile = rahmen('manage', title(items.length));
  const box = element('div', 'pev-linkdlg-list');
  const leer = element('p', 'pev-linkdlg-empty', t('events.link.noneLinked'));
  const schliessen = knopf('btn pev-linkdlg-close', t('dialog.close'));
  schliessen.addEventListener('click', schliesseMitFokus);
  const stand = () => {
    const rest = box.querySelectorAll('.pev-linkdlg-row').length;
    teile.titel.textContent = title(rest);
    leer.hidden = rest > 0;
  };
  // Auffindbare Einträge nach Zeitpunkt absteigend, verwaiste Verweise danach.
  const sortiert = [
    ...absteigend(items.filter((item) => !item.broken)),
    ...items.filter((item) => item.broken),
  ];
  for (const item of sortiert) {
    const zeile = element('div', `pev-linkdlg-row${item.broken ? ' pev-link-broken' : ''}`);
    zeile.dataset.evRef = String(item.ref);
    if (item.broken) {
      zeile.appendChild(element('span', 'pev-linkdlg-text pev-link-label', verwaistText(item.ref)));
    } else {
      zeile.append(
        element('span', 'pev-linkdlg-date', linkDateLabel(item)),
        element('span', 'pev-linkdlg-text', item.text || ''),
      );
    }
    const entfernen = knopf('btn pev-linkdlg-remove', t('events.link.removeEntry'));
    entfernen.addEventListener('click', async () => {
      const eigener = dialog;
      entfernen.disabled = true;
      const ok = await onRemove(item.ref);
      if (dialog !== eigener) return;
      if (ok) zeile.remove();
      else entfernen.disabled = false;
      stand();
      // Das Schreiben kann den Fokus in den Block gezogen haben.
      schliessen.focus();
    });
    zeile.appendChild(entfernen);
    box.appendChild(zeile);
  }
  teile.inhalt.append(box, leer);
  teile.knoepfe.appendChild(schliessen);
  stand();
  zeigen(teile);
  schliessen.focus();
}
