// 4T-000747 (Epic 3E-000138): Editor einer abgeleiteten Zeitrechnung samt
// Nullpunkt-Auswahl und Spannen-Text.
'use strict';

import {
  STANDARD_CALENDAR_ID,
  normalizeCalendarConfig,
  standardCalendar,
} from '../../../shared/calendar/calendar-config.js';
import {
  convertInBlock,
  formatTuple,
  parseCanonical,
  spanUnits,
} from '../../../shared/calendar/calendar-core.js';
import {
  calendarSpanText,
  calendarSpanUnitName,
} from '../../../shared/markdown/plugins/calendar.js';
import { t } from '../../i18n.js';
import { showCalendarPicker } from '../calendar/calendar-picker.js';
import {
  calSysBaseDateLevels,
  calSysBaseYearlySource,
  calSysDateLevels,
  calSysDerivedProbe,
  calSysIdFromName,
  calSysInt,
  calSysSyncAnniversaryRule,
  calSysSyncSegs,
  calSysZeroValue,
  calendarPersistForm,
} from './settings-calendar-model.js';
import { buildCalSysSegRow } from './settings-calendar-cells.js';
import { renderActiveSection } from './settings-mount.js';
import { buildSettingsRow } from './settings-shared.js';

// Detailansicht eines Blocks: Kalender-Editoren, „Kalender hinzufügen",
// Vorlage-Knopf und „Block schließen" (Muster Journal-Regal-Detail).
// 4T-000747 (Epic 3E-000138): Kurz-Editor einer abgeleiteten Zeitrechnung.
// Bearbeitbar sind nur Name, Bezug, Nullpunkt, Gliederungs-Tiefe und die
// beiden Richtungs-Kürzel; alles Übrige erbt sie phasenverschoben vom Bezug.
// 4T-002446 (Epic 3E-000377): bei hebräischem Bezug dazu die Jahrestags-Regel.
export function buildDerivedCalendarEditor(container, block, calDraft, calIdx) {
  const group = document.createElement('div');
  group.className = 'settings-calsys-cal';
  const head = document.createElement('div');
  head.className = 'settings-journals-journal-head';
  const title = document.createElement('h5');
  title.className = 'settings-journals-journal-title';
  const titleText = () =>
    `${String(calDraft.name || '').trim() || t('settings.calendar.calUntitled')} · ${t(
      'settings.calendar.derivedSuffix',
    )}`;
  title.textContent = titleText();
  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.id = `settings-calsys-cal-remove-${calIdx}`;
  removeBtn.className = 'btn settings-calsys-cal-remove';
  removeBtn.textContent = t('settings.calendar.calRemove');
  removeBtn.addEventListener('click', () => {
    block.calendars.splice(calIdx, 1);
    renderActiveSection();
  });
  head.append(title, removeBtn);
  group.appendChild(head);

  const hint = document.createElement('p');
  hint.className = 'settings-row-hint settings-calsys-invalid';
  hint.id = `settings-calsys-cal-invalid-${calIdx}`;
  const previewOut = document.createElement('p');
  previewOut.className = 'settings-row-hint settings-calsys-preview';
  previewOut.id = `settings-calsys-preview-${calIdx}`;

  // 4T-002579 (Epic 3E-000488): Das Feld «Gliederungs-Tiefe» entsteht nur
  // beim Aufbau und nur bei gültiger Ableitung. Wird sie erst durch eine
  // Eingabe gültig (neue Zeitrechnung: Nullpunkt nach der Bezugs-Wahl), baut
  // `refresh` das Formular einmal neu, statt nur die Vorschau zu zeichnen.
  let depthBuilt = false;

  // Vorschau: kanonischer Wert, Namens-Form, Zeitspanne in der gewählten
  // Tiefe und der entsprechende Zeitpunkt der Bezugs-Zeitrechnung.
  const refresh = () => {
    const probe = calSysDerivedProbe(block, calDraft);
    const normalized = probe ? probe.calendars.find((c) => c.id === 'probe-cal') || null : null;
    if (normalized && !depthBuilt) {
      rebuildKeepingFocus();
      return;
    }
    hint.hidden = !!normalized;
    hint.textContent = normalized ? '' : t('settings.calendar.derivedInvalidHint');
    if (!normalized) {
      previewOut.textContent = t('settings.calendar.previewUnavailable');
      previewOut.classList.add('settings-calsys-preview-error');
      return;
    }
    const parsed = parseCanonical(normalized, calDraft.previewInput);
    if (!parsed.ok) {
      previewOut.textContent = t('settings.calendar.previewInvalidValue');
      previewOut.classList.add('settings-calsys-preview-error');
      return;
    }
    previewOut.classList.remove('settings-calsys-preview-error');
    const lines = [
      t('settings.calendar.derivedPreviewCanonical').replace(
        '{value}',
        formatTuple(normalized, parsed.tuple) || '',
      ),
    ];
    // 4T-001863 (Epic 3E-000307): Die Vorschau nutzt den Spannen-Text des
    // Abzeichens im Dokument, statt ihn ein zweites Mal zu bauen. Damit gilt
    // eine Regel für Einzahl und Mehrzahl, und eine Ableitung auf der
    // eingebauten Bezugs-Zeitrechnung zeigt ihre Einheiten in der Sprache der
    // Oberfläche — die eigene Fassung zeigte dort die deutschen Vorgaben der
    // Vorlage in jeder Sprache. Die gewählte Tiefe trägt die Probe-Definition.
    const span = calendarSpanText(normalized, parsed.tuple, t);
    if (span) lines.push(t('settings.calendar.derivedPreviewSpan').replace('{span}', span));
    const baseCal = probe.calendars.find((c) => c.id === 'probe-base');
    if (baseCal) {
      const back = convertInBlock(probe, 'probe-cal', parsed.tuple, 'probe-base');
      if (back.ok) {
        lines.push(
          t('settings.calendar.derivedPreviewBase')
            .replace('{name}', baseCal.name)
            .replace('{value}', formatTuple(baseCal, back.tuple) || ''),
        );
      }
    }
    previewOut.textContent = lines.join(' · ');
  };

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.id = `settings-calsys-cal-name-${calIdx}`;
  nameInput.className = 'settings-input';
  nameInput.value = calDraft.name;
  nameInput.addEventListener('input', () => {
    calDraft.name = nameInput.value;
    title.textContent = titleText();
  });
  group.appendChild(buildSettingsRow('settings.calendar.calNameLabel', nameInput));
  group.appendChild(hint);

  // Bezugs-Auswahl: eigenständige Kalender des Blocks plus die eingebaute
  // Standard-Zeitrechnung. Ableitungen stehen nicht zur Wahl (keine Ketten).
  // 4T-002446 (Epic 3E-000377): Zeitrechnungen mit Jahres-Struktur stehen
  // seit den Jahrestags-Regeln wie jede andere zur Wahl (bis dahin B4 aus
  // 4T-002363 mit einem Hinweis, warum nicht); unter der Auswahl stehen bei
  // hebräischem Bezug die Regel-Wahl und bei jedem dieser Bezüge der Satz der
  // geltenden Regel.
  const baseSelect = document.createElement('select');
  baseSelect.id = `settings-calsys-derived-base-${calIdx}`;
  baseSelect.className = 'settings-select';
  const addOption = (value, label) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    baseSelect.appendChild(opt);
  };
  addOption('', t('settings.calendar.derivedBaseNone'));
  addOption(STANDARD_CALENDAR_ID, t('settings.calendar.derivedBaseStandard'));
  block.calendars.forEach((other) => {
    if (other.derived || other === calDraft) return;
    // Ein noch nicht angewendeter Kalender bekommt seine Kennung jetzt,
    // damit der Verweis stabil bleibt (beim Anwenden bleibt sie stehen).
    if (!String(other.id || '').trim()) {
      const taken = new Set(block.calendars.map((c) => c.id).filter(Boolean));
      other.id = calSysIdFromName(other.name, 'kalender', taken);
    }
    addOption(other.id, String(other.name || '').trim() || t('settings.calendar.calUntitled'));
  });
  baseSelect.value = calDraft.derived.fromId || '';
  baseSelect.addEventListener('change', () => {
    calDraft.derived.fromId = baseSelect.value;
    const levels = calSysBaseDateLevels(block, baseSelect.value);
    calDraft.derived.zeroSegs = calSysSyncSegs(calDraft.derived.zeroSegs, levels.length);
    calDraft.derived.depth = '';
    calSysSyncAnniversaryRule(block, calDraft);
    // Beispiel-Wert auf den Nullpunkt setzen: die Vorschau startet gueltig
    // statt mit einer roten Meldung.
    calDraft.previewInput = calSysZeroValue(levels.length);
    renderActiveSection();
  });
  group.appendChild(buildSettingsRow('settings.calendar.derivedBase', baseSelect));
  buildDerivedRuleRows(group, block, calDraft, calIdx, refresh);

  // Nullpunkt in der Notation des Bezugs (volle Tages-Grenze).
  const baseLevels = calSysBaseDateLevels(block, calDraft.derived.fromId);
  calDraft.derived.zeroSegs = calSysSyncSegs(calDraft.derived.zeroSegs, baseLevels.length);
  if (baseLevels.length > 0) {
    buildCalSysSegRow(
      group,
      'settings.calendar.derivedZero',
      `settings-calsys-derived-zero-${calIdx}`,
      calDraft.derived.zeroSegs,
      baseLevels,
      refresh,
    );
    const pickBtn = document.createElement('button');
    pickBtn.type = 'button';
    pickBtn.id = `settings-calsys-derived-pick-${calIdx}`;
    pickBtn.className = 'btn settings-calsys-row-add';
    pickBtn.textContent = t('settings.calendar.derivedZeroPick');
    pickBtn.addEventListener('click', async () => {
      const picked = await calSysPickZero(block, calDraft, pickBtn);
      if (!picked) return;
      calDraft.derived.zeroSegs = picked;
      renderActiveSection();
    });
    group.appendChild(pickBtn);
  }

  // Gliederungs-Tiefe: die Tiefen der Bezugs-Zeitrechnung, benannt nach
  // ihren Einheiten (gröbste zuerst gelesen, wie sie später erscheinen).
  const probe = calSysDerivedProbe(block, calDraft);
  const normalized = probe ? probe.calendars.find((c) => c.id === 'probe-cal') || null : null;
  if (normalized) {
    depthBuilt = true;
    const depthSelect = document.createElement('select');
    depthSelect.id = `settings-calsys-derived-depth-${calIdx}`;
    depthSelect.className = 'settings-select';
    const units = spanUnits(normalized) || [];
    units.forEach((_, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      // 4T-001863 (Epic 3E-000307): Einheiten-Namen wie im Abzeichen (Einzahl),
      // bei der eingebauten Bezugs-Zeitrechnung also in der Oberflächen-Sprache.
      opt.textContent = units
        .slice(0, i + 1)
        .map((u) => calendarSpanUnitName(normalized, u, 1, t))
        .reverse()
        .join(', ');
      depthSelect.appendChild(opt);
    });
    const depthValue = calSysInt(calDraft.derived.depth);
    depthSelect.value = String(
      depthValue !== null && depthValue >= 0 && depthValue < units.length
        ? depthValue
        : units.length - 1,
    );
    depthSelect.addEventListener('change', () => {
      calDraft.derived.depth = depthSelect.value;
      refresh();
    });
    group.appendChild(buildSettingsRow('settings.calendar.derivedDepth', depthSelect));
  }

  const beforeInput = document.createElement('input');
  beforeInput.type = 'text';
  beforeInput.id = `settings-calsys-derived-before-${calIdx}`;
  beforeInput.className = 'settings-input';
  beforeInput.value = calDraft.derived.labelBefore;
  beforeInput.addEventListener('input', () => {
    calDraft.derived.labelBefore = beforeInput.value;
    refresh();
  });
  group.appendChild(buildSettingsRow('settings.calendar.derivedLabelBefore', beforeInput));

  const afterInput = document.createElement('input');
  afterInput.type = 'text';
  afterInput.id = `settings-calsys-derived-after-${calIdx}`;
  afterInput.className = 'settings-input';
  afterInput.value = calDraft.derived.labelAfter;
  afterInput.addEventListener('input', () => {
    calDraft.derived.labelAfter = afterInput.value;
    refresh();
  });
  group.appendChild(buildSettingsRow('settings.calendar.derivedLabelAfter', afterInput));

  const previewHeading = document.createElement('h4');
  previewHeading.className = 'settings-export-group-title';
  previewHeading.textContent = t('settings.calendar.previewGroup');
  group.appendChild(previewHeading);
  const previewInput = document.createElement('input');
  previewInput.type = 'text';
  previewInput.id = `settings-calsys-preview-input-${calIdx}`;
  previewInput.className = 'settings-input';
  previewInput.value = calDraft.previewInput || '';
  previewInput.addEventListener('input', () => {
    calDraft.previewInput = previewInput.value;
    refresh();
  });
  group.appendChild(buildSettingsRow('settings.calendar.previewInput', previewInput));
  group.appendChild(previewOut);

  refresh();
  container.appendChild(group);
}

// 4T-002579 (Epic 3E-000488): Neubau des Einstellungs-Bereichs mitten in
// einer Eingabe. Fokus und Schreibstelle gehen auf das gleichnamige Feld des
// neuen Formulars über, sonst fiele die nächste getippte Ziffer ins Leere.
function rebuildKeepingFocus() {
  const active = document.activeElement;
  const id = active && active.id ? active.id : '';
  let start = null;
  let end = null;
  // Ohne fokussiertes Element gibt es keine Schreibstelle. Feld-Arten ohne
  // Schreibstelle (etwa Auswahl-Listen) liefern hier keine Zahl; die Prüfung
  // `typeof start` unten übergeht sie dann.
  if (active) {
    start = active.selectionStart;
    end = active.selectionEnd;
  }
  renderActiveSection();
  if (!id) return;
  const next = document.getElementById(id);
  if (!next || next === active) return;
  next.focus();
  if (typeof start === 'number' && typeof next.setSelectionRange === 'function') {
    try {
      next.setSelectionRange(start, typeof end === 'number' ? end : start);
    } catch {
      // Ziel-Feld ohne Schreibstelle: der Fokus genügt.
    }
  }
}

// 4T-002446 (Epic 3E-000377): Schlüssel des Satzes der geltenden
// Jahrestags-Regel je Quelle der Jahres-Struktur (Vorlage J5 aus 4T-002432).
const RULE_TEXT_KEYS = {
  chinese: 'settings.calendar.derivedRuleText.chinese',
  persian: 'settings.calendar.derivedRuleText.persian',
  'islamic-umalqura': 'settings.calendar.derivedRuleText.umalqura',
};

function derivedRuleTextKey(source, rule) {
  if (source === 'hebrew') {
    return rule === 'yahrzeit'
      ? 'settings.calendar.derivedRuleText.hebrewYahrzeit'
      : 'settings.calendar.derivedRuleText.hebrewAnniversary';
  }
  return RULE_TEXT_KEYS[source] || null;
}

// Regel-Wahl (nur bei hebräischem Bezug) und Satz der geltenden Regel (bei
// jedem Bezug mit Jahres-Struktur) unter der Bezugs-Auswahl. Ein Wechsel der
// Regel zeichnet Satz und Vorschau neu, Nullpunkt und Tiefe bleiben stehen.
function buildDerivedRuleRows(group, block, calDraft, calIdx, refresh) {
  const source = calSysBaseYearlySource(block, calDraft.derived.fromId);
  calSysSyncAnniversaryRule(block, calDraft);
  const ruleHint = document.createElement('p');
  ruleHint.className = 'settings-row-hint';
  ruleHint.id = `settings-calsys-derived-rule-hint-${calIdx}`;
  const showText = () => {
    const key = derivedRuleTextKey(source, calDraft.derived.anniversaryRule);
    ruleHint.textContent = key ? t(key) : '';
  };
  if (source === 'hebrew') {
    const ruleSelect = document.createElement('select');
    ruleSelect.id = `settings-calsys-derived-rule-${calIdx}`;
    ruleSelect.className = 'settings-select';
    [
      ['anniversary', 'settings.calendar.derivedRuleAnniversary'],
      ['yahrzeit', 'settings.calendar.derivedRuleYahrzeit'],
    ].forEach(([value, key]) => {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = t(key);
      ruleSelect.appendChild(opt);
    });
    ruleSelect.value = calDraft.derived.anniversaryRule;
    ruleSelect.addEventListener('change', () => {
      calDraft.derived.anniversaryRule = ruleSelect.value;
      showText();
      refresh();
    });
    group.appendChild(buildSettingsRow('settings.calendar.derivedRule', ruleSelect));
  }
  if (!derivedRuleTextKey(source, calDraft.derived.anniversaryRule)) return;
  showText();
  group.appendChild(ruleHint);
}

// Nullpunkt über den vorhandenen Picker wählen: Er läuft auf einer Probe-
// Konfiguration, die nur die Bezugs-Zeitrechnung enthält, und liefert die
// Datums-Segmente des gewählten Zeitpunkts.
async function calSysPickZero(block, calDraft, anchorEl) {
  const fromId = String(calDraft.derived.fromId || '').trim();
  if (fromId === '') return null;
  let raw;
  if (fromId === STANDARD_CALENDAR_ID) {
    raw = standardCalendar();
  } else {
    const base = block.calendars.find((c) => !c.derived && c.id === fromId);
    raw = base ? calendarPersistForm(base) : null;
  }
  if (!raw) return null;
  const config = normalizeCalendarConfig({ blocks: [{ id: 'probe', calendars: [raw] }] });
  if (!config) return null;
  const cal = config.blocks[0].calendars[0];
  const rect = anchorEl.getBoundingClientRect();
  const segs = calDraft.derived.zeroSegs.map((s) => calSysInt(s));
  // Zeit-Segmente in Minimal-Stellung ergänzen (Tupel: größte Ebene zuerst).
  const timeStarts = cal.levels
    .slice(0, cal.levels.length - segs.length)
    .map((l) => l.start)
    .reverse();
  const value =
    segs.length > 0 && segs.every((s) => s !== null)
      ? formatTuple(cal, segs.concat(timeStarts)) || ''
      : '';
  const picked = await showCalendarPicker({
    config,
    calendarName: cal.name,
    value,
    x: rect.left,
    y: rect.bottom,
  });
  if (!picked || !Array.isArray(picked.tuple)) return null;
  const dateCount = calSysDateLevels(cal.levels).length;
  return picked.tuple.slice(0, dateCount).map(String);
}
