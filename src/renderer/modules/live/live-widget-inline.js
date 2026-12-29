// Leichte Inline-Widgets des Live-Modus: Callout-Icon und -Titel, Task-Marker-
// und Kalender-Badge, Inline-Berechnung, Emoji.
// 4T-000982 (Epic 3E-000196): aus live-deco.js herausgelöst. Alle Widgets hier
// bauen ihr DOM ohne die Render-Pipeline; sie brauchen deshalb weder api noch
// die Nachverarbeitung des Render-Panes (Abgrenzung zu live-widget-render.js).
'use strict';

import { WidgetType } from '@codemirror/view';

import { CALLOUT_TYPES } from '../../../shared/callouts.js';
import { t } from '../../i18n.js';

// 4T-000087: Inline-WidgetType fuer das Callout-Icon. Setzt das SVG aus
// CALLOUT_TYPES[type].iconSvg als HTML in einen Wrapper-Span. eq()
// vergleicht nur den Typ — Icon ist statisch pro Typ, kein Cache noetig.
// ignoreEvent verhindert, dass Klicks auf das Icon den CodeMirror-Cursor
// ins Widget setzen (Widgets haben keine Cursor-Positionen).
export class CalloutIconWidget extends WidgetType {
  constructor(type) {
    super();
    this.type = type;
  }
  eq(other) {
    return other instanceof CalloutIconWidget && other.type === this.type;
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-live-callout-icon';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = CALLOUT_TYPES[this.type].iconSvg;
    return span;
  }
  ignoreEvent() {
    return true;
  }
}

// 4T-000087: Inline-WidgetType fuer den lokalisierten Default-Titel. Wird
// nur eingesetzt, wenn der Callout-Header keinen Override-Titel traegt.
// eq() vergleicht zusaetzlich die aktuelle Sprache — das Widget wird bei
// Sprach-Wechsel neu gebaut, sobald der i18n-Refresh-Hook den Plugin-
// Re-Compute triggert (currentLanguage aus i18n.getLanguage).
export class CalloutDefaultTitleWidget extends WidgetType {
  constructor(type, language) {
    super();
    this.type = type;
    this.language = language;
  }
  eq(other) {
    return (
      other instanceof CalloutDefaultTitleWidget &&
      other.type === this.type &&
      other.language === this.language
    );
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-live-callout-title';
    const key = CALLOUT_TYPES[this.type].titleKey;
    span.setAttribute('data-i18n', key);
    span.textContent = t(key);
    return span;
  }
  ignoreEvent() {
    return true;
  }
}

// 4T-000498 (Epic 3E-000090): Task-Marker-Badge. Inline-Replace eines
// Marker-Segments (Termin, Prioritaet, Wiederholung, ID) durch die
// Badge-Darstellung — Klassen und Inhalt kommen aus taskMarkerBadgeSpec
// (plugins.js), derselben Quelle wie der Render-Pane (Paritaet). Cursor
// auf der Zeile zeigt den Roh-Text (activeLines-Guard beim Aufbau).
//
// 4T-000528 (Epic 3E-000095): optionaler clickRange { from, to } (Doc-Bereich
// des ⏰-Werts) macht das Badge klickbar: die data-live-date-Attribute
// sprechen den bestehenden mousedown-Handler des dateValuePlugin an
// (date-picker.js), der den vorbelegten Picker fuer exakt diesen Bereich
// oeffnet — kein zweiter Klick-Pfad.
export class TaskMarkerBadgeWidget extends WidgetType {
  constructor(cls, title, text, clickRange = null) {
    super();
    this.cls = cls;
    this.title = title;
    this.text = text;
    this.clickRange = clickRange;
  }
  eq(other) {
    return (
      other instanceof TaskMarkerBadgeWidget &&
      other.cls === this.cls &&
      other.title === this.title &&
      other.text === this.text &&
      (other.clickRange ? other.clickRange.from : -1) ===
        (this.clickRange ? this.clickRange.from : -1) &&
      (other.clickRange ? other.clickRange.to : -1) === (this.clickRange ? this.clickRange.to : -1)
    );
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = `cm-live-task-marker-badge ${this.cls}`;
    if (this.title) span.title = this.title;
    span.textContent = this.text;
    if (this.clickRange) {
      span.classList.add('task-marker-click');
      span.setAttribute('data-live-date-from', String(this.clickRange.from));
      span.setAttribute('data-live-date-to', String(this.clickRange.to));
    }
    return span;
  }
  ignoreEvent(event) {
    // 4T-000528: mousedown auf einem klickbaren Badge gehoert dem Editor
    // (der dateValuePlugin-Handler verbraucht ihn); alles andere bleibt
    // widget-intern ignoriert.
    if (this.clickRange && event && event.type === 'mousedown') return false;
    return true;
  }
}

// 4T-000546 (Epic 3E-000097): Kalender-Wert-Badge. Inline-Replace eines
// @{Kalendername: Wert}-Vorkommens durch die Badge-Darstellung — Klassen
// und Inhalt kommen aus calendarValueBadgeSpec (plugins.js), derselben
// Quelle wie der Render-Pane (Paritaet). Cursor auf der Zeile zeigt den
// Roh-Text (activeLines-Guard beim Aufbau). clickRange traegt den
// Doc-Bereich des Vorkommens: die data-live-calvalue-Attribute sprechen
// den mousedown-Handler des calendarValuePlugin an (calendar-picker.js),
// der den vorbelegten Picker fuer exakt diesen Bereich oeffnet.
export class CalendarValueBadgeWidget extends WidgetType {
  constructor(cls, title, text, clickRange = null) {
    super();
    this.cls = cls;
    this.title = title;
    this.text = text;
    this.clickRange = clickRange;
  }
  eq(other) {
    return (
      other instanceof CalendarValueBadgeWidget &&
      other.cls === this.cls &&
      other.title === this.title &&
      other.text === this.text &&
      (other.clickRange ? other.clickRange.from : -1) ===
        (this.clickRange ? this.clickRange.from : -1) &&
      (other.clickRange ? other.clickRange.to : -1) === (this.clickRange ? this.clickRange.to : -1)
    );
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = `cm-live-calendar-badge ${this.cls}`;
    if (this.title) span.title = this.title;
    span.textContent = this.text;
    if (this.clickRange) {
      span.setAttribute('data-live-calvalue-from', String(this.clickRange.from));
      span.setAttribute('data-live-calvalue-to', String(this.clickRange.to));
    }
    return span;
  }
  ignoreEvent(event) {
    // mousedown gehoert dem Editor (der calendarValuePlugin-Handler
    // verbraucht ihn); alles andere bleibt widget-intern ignoriert.
    if (this.clickRange && event && event.type === 'mousedown') return false;
    return true;
  }
}

// 4T-000596 (Epic 3E-000111): Inline-Berechnungs-Widget. Inline-Replace des
// {= … =}-Konstrukts durch das Ergebnis bzw. das Fehler-Zeichen mit Tooltip —
// Spec-Quelle wie der Render-Pane (Paritaet). Cursor auf der Zeile zeigt den
// Roh-Ausdruck (activeLines-Guard beim Aufbau); ein Klick setzt den Cursor
// IN das Konstrukt (posAtDOM + 2, hinter `{=`) und deckt die Zeile damit
// auf — eigener mousedown-Handler nach dem Muster des FrontmatterBlockWidget;
// ignoreEvent haelt die zentralen CM-Handler fern, weil das Widget selbst
// bindet.
export class InlineCalcWidget extends WidgetType {
  constructor(cls, title, text) {
    super();
    this.cls = cls;
    this.title = title;
    this.text = text;
  }
  eq(other) {
    return (
      other instanceof InlineCalcWidget &&
      other.cls === this.cls &&
      other.title === this.title &&
      other.text === this.text
    );
  }
  toDOM(view) {
    const span = document.createElement('span');
    span.className = this.cls;
    if (this.title) span.title = this.title;
    span.textContent = this.text;
    span.addEventListener('mousedown', (event) => {
      event.preventDefault();
      try {
        const base = view.posAtDOM(span);
        view.dispatch({ selection: { anchor: base + 2 }, scrollIntoView: true });
        view.focus();
      } catch {
        // Widget bereits abgeloest — kein Cursor-Sprung moeglich.
      }
    });
    return span;
  }
  ignoreEvent() {
    return true;
  }
}

// 4T-000197 (Epic 3E-000017): Emoji-Widget. Inline-Replace eines `:code:`-
// Shortcode-Ranges durch das Unicode-Zeichen. Kein Markdown-Render-
// Roundtrip noetig — das Zeichen kommt direkt aus der Lookup-Map des
// markdown-it-emoji-Pakets (Single Source of Truth, Import in
// live-widgets.js).
export class EmojiWidget extends WidgetType {
  constructor(char) {
    super();
    this.char = char;
  }
  eq(other) {
    return other instanceof EmojiWidget && other.char === this.char;
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-live-emoji';
    span.textContent = this.char;
    return span;
  }
  ignoreEvent() {
    return true;
  }
}

// 4T-003251 (Epic 3E-000498): Verweis auf eine Fußnote mit seiner Nummer. `id`
// führt den Klick zur Definition; eine direkt geschriebene Fußnote hat keine, ein
// Klick setzt dort die Schreibmarke und zeigt den Quelltext.
export class FootnoteRefWidget extends WidgetType {
  constructor(id, text) {
    super();
    this.id = id;
    this.text = text;
  }
  eq(other) {
    return other instanceof FootnoteRefWidget && other.id === this.id && other.text === this.text;
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-live-footnote-ref';
    if (this.id !== null) span.setAttribute('data-live-footnote-id', this.id);
    span.textContent = this.text;
    return span;
  }
  ignoreEvent() {
    return false;
  }
}

// 4T-001423 (Epic 3E-000176): Indikator des Block-Ankers. Ersetzt den Roh-Text
// `^id` am Zeilenende durch ein dezentes Zeichen; die Schreibmarke in der Zeile
// lässt den Pass die Dekoration auslassen, womit der Roh-Text auf dem gewohnten
// Weg aufklappt (activeLines-Guard beim Aufbau).
//
// Die hohle Raute bildet mit der gefüllten Raute des Block-Metadaten-Indikators
// (block-meta-indicator.js) ein Paar: gleiche Form, gefüllt heißt «trägt
// Daten». Beide stehen am selben Zeilenende — der Anker zuerst, weil er im Text
// weiter links steht und die Daten an ihm hängen (PO-Entscheidung 2026-09-05).
//
// ignoreEvent() liefert true: Die Klick-Behandlung liegt hier am DOM-Knoten und
// soll nicht zusätzlich von CodeMirror auf eine Dokument-Position abgebildet
// werden. Der Klick setzt die Schreibmarke an das Zeilenende, womit derselbe
// Aufklapp-Weg greift wie beim Hineinfahren mit den Pfeiltasten — ein zweiter
// Bearbeitungs-Pfad entsteht bewusst nicht.
export class BlockAnkerWidget extends WidgetType {
  constructor(id) {
    super();
    this.id = id;
  }
  eq(other) {
    return other instanceof BlockAnkerWidget && other.id === this.id;
  }
  toDOM(view) {
    const span = document.createElement('span');
    span.className = 'cm-live-block-anker';
    span.dataset.ankerId = this.id;
    span.textContent = '◇';
    const bezeichnung = t('live.blockAnchor.label');
    span.title = `${bezeichnung} ^${this.id}`;
    span.setAttribute('aria-label', bezeichnung);
    span.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pos = view.posAtDOM(span);
      const zeile = view.state.doc.lineAt(pos);
      view.dispatch({ selection: { anchor: zeile.to } });
      view.focus();
    });
    return span;
  }
  ignoreEvent() {
    return true;
  }
}
