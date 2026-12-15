// @vitest-environment jsdom
// 4T-002579 (Epic 3E-000488): Das Feld «Gliederungs-Tiefe» einer neu
// angelegten abgeleiteten Zeitrechnung erscheint, sobald der Nullpunkt gültig
// eingegeben ist, ohne Anwenden und erneutes Öffnen des Blocks. Bis dahin
// zeichnete die Eingabe des Nullpunkts nur Hinweis und Vorschau neu; das Feld
// entstand allein beim Aufbau des Formulars, und dort war der Nullpunkt leer.
//
// Nachgestellt wird der gemeldete Ablauf (Name, Bezug, danach der Nullpunkt
// Ziffer für Ziffer). Die Einstellungs-Seite selbst baut hier niemand auf: Der
// Neubau des aktiven Bereichs (renderActiveSection) ist eine Attrappe, die wie
// die Block-Ansicht des Bereichs «Kalender-Systeme» jede Zeitrechnung des
// Blocks aus dem Entwurf neu baut. Getippt wird in das Element mit dem Fokus,
// wie bei einer Tastatur; ginge der Fokus beim Neubau verloren, fiele die
// nächste Ziffer ins Leere.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import './api-stub.js';

vi.mock('../../../src/renderer/i18n.js', async (importOriginal) => ({
  ...(await importOriginal()),
  t: (key) => key,
}));
// Ohne Original-Import: Die Einstellungs-Seite lädt ihre Bereiche, und die
// Kalender-Module bekämen über diesen Ring den echten Neubau statt der Attrappe.
// Die Kalender-Module brauchen von dort nur den Neubau (Vorbild:
// workflow-menue.test.js).
vi.mock('../../../src/renderer/modules/settings/settings-mount.js', () => ({
  renderActiveSection: vi.fn(),
}));

const { normalizeCalendarConfig } = await import('../../../src/shared/calendar/calendar-config.js');
const { createGregorianTemplate } =
  await import('../../../src/shared/calendar/calendar-template.js');
const { calendarToDraft } =
  await import('../../../src/renderer/modules/settings/settings-calendar-model.js');
const { buildCalendarEditor } =
  await import('../../../src/renderer/modules/settings/settings-calendar-editor.js');
const { buildDerivedCalendarEditor } =
  await import('../../../src/renderer/modules/settings/settings-calendar-derived.js');
const { renderActiveSection } =
  await import('../../../src/renderer/modules/settings/settings-mount.js');

// Block mit der gregorianischen Zeitrechnung als Entwurf; `ableitung` hängt
// eine Ableitung an, sonst entsteht sie wie über «Abgeleitete Zeitrechnung
// hinzufügen» (settings-calendar-section.js) mit leerem Name und Nullpunkt.
function block(ableitung) {
  const config = normalizeCalendarConfig({
    blocks: [
      {
        id: 'b',
        name: 'Block',
        calendars: [{ ...createGregorianTemplate({}), id: 'greg', name: 'Gregorianisch' }],
      },
    ],
  });
  const calendars = config.blocks[0].calendars.map(calendarToDraft);
  calendars.push(
    ableitung || {
      id: '',
      name: '',
      derived: { fromId: '', zeroSegs: [], depth: '', labelBefore: 'vor', labelAfter: 'nach' },
      previewInput: '',
    },
  );
  return { id: 'b', name: 'Block', calendars };
}

// Block-Ansicht wie renderCalendarBlockDetail: jede Zeitrechnung neu aus dem
// Entwurf. Sie ist zugleich die Attrappe des Neubaus.
function seite(b) {
  document.body.innerHTML = '';
  b.calendars.forEach((cal, idx) => {
    if (cal.derived) buildDerivedCalendarEditor(document.body, b, cal, idx);
    else buildCalendarEditor(document.body, b, cal, idx);
  });
}

const feld = (id) => document.getElementById(`settings-calsys-${id}`);
const tiefe = () => feld('derived-depth-1');

// Tastatur-Eingabe: Das Feld bekommt den Fokus, danach geht jedes Zeichen an
// das Element, das gerade den Fokus hat.
function tippe(id, text) {
  feld(id).focus();
  for (const zeichen of text) {
    const ziel = document.activeElement;
    if (!(ziel instanceof HTMLInputElement)) continue;
    const stelle = ziel.selectionStart ?? ziel.value.length;
    ziel.value = ziel.value.slice(0, stelle) + zeichen + ziel.value.slice(stelle);
    ziel.setSelectionRange(stelle + 1, stelle + 1);
    ziel.dispatchEvent(new Event('input'));
  }
}

function waehleBezug(id) {
  const auswahl = feld('derived-base-1');
  auswahl.value = id;
  auswahl.dispatchEvent(new Event('change'));
}

let b;
renderActiveSection.mockImplementation(() => seite(b));
beforeEach(() => {
  b = block();
  renderActiveSection.mockClear();
  seite(b);
});

describe('Feld «Gliederungs-Tiefe» einer neuen abgeleiteten Zeitrechnung (4T-002579)', () => {
  it('AK1/AK2: nach Name, Bezug und Nullpunkt erscheint das Feld ohne Anwenden, der Name bleibt', () => {
    tippe('cal-name-1', 'Go-Live');
    waehleBezug('greg');
    expect(tiefe()).toBeNull();
    tippe('derived-zero-1-0', '2028');
    tippe('derived-zero-1-1', '7');
    expect(tiefe()).toBeNull();
    tippe('derived-zero-1-2', '1');

    expect(tiefe()).not.toBeNull();
    // Vorgabe wie beim erneuten Öffnen: die feinste Einheit des Bezugs.
    expect(tiefe().value).toBe(String(tiefe().options.length - 1));
    expect(feld('cal-name-1').value).toBe('Go-Live');
    expect(feld('derived-zero-1-0').value).toBe('2028');
    expect(feld('cal-invalid-1').hidden).toBe(true);
    const ableitung = b.calendars[1];
    expect(ableitung.name).toBe('Go-Live');
    expect(ableitung.derived.zeroSegs).toEqual(['2028', '7', '1']);
  });

  it('AK1: Fokus und Schreibstelle bleiben beim Neubau, die nächste Ziffer landet im selben Feld', () => {
    tippe('cal-name-1', 'Go-Live');
    waehleBezug('greg');
    const neubauten = renderActiveSection.mock.calls.length;
    tippe('derived-zero-1-1', '7');
    tippe('derived-zero-1-2', '15');
    // Das Jahr zuletzt: Schon die erste Ziffer ergibt einen gültigen Nullpunkt.
    tippe('derived-zero-1-0', '2');
    expect(renderActiveSection).toHaveBeenCalledTimes(neubauten + 1);
    expect(document.activeElement.id).toBe('settings-calsys-derived-zero-1-0');
    expect(document.activeElement.selectionStart).toBe(1);
    // Weiter tippen, ohne das Feld erneut anzuklicken.
    for (const ziffer of '028') {
      const ziel = document.activeElement;
      ziel.value += ziffer;
      ziel.setSelectionRange(ziel.value.length, ziel.value.length);
      ziel.dispatchEvent(new Event('input'));
    }
    expect(b.calendars[1].derived.zeroSegs).toEqual(['2028', '7', '15']);
    expect(feld('derived-zero-1-0').value).toBe('2028');
    expect(renderActiveSection).toHaveBeenCalledTimes(neubauten + 1);
    expect(tiefe()).not.toBeNull();
  });

  it('Schutz-Fall: ein ungültiger Nullpunkt baut nicht neu, Hinweis statt Feld', () => {
    tippe('cal-name-1', 'Go-Live');
    waehleBezug('greg');
    const neubauten = renderActiveSection.mock.calls.length;
    tippe('derived-zero-1-0', '2028');
    tippe('derived-zero-1-1', '13');
    tippe('derived-zero-1-2', '1');
    expect(renderActiveSection).toHaveBeenCalledTimes(neubauten);
    expect(tiefe()).toBeNull();
    expect(feld('cal-invalid-1').hidden).toBe(false);
  });

  it('Schutz-Fall: eine bestehende gültige Ableitung baut beim Ändern des Nullpunkts nicht neu', () => {
    b = block({
      id: 'golive',
      name: 'Go-Live',
      derived: {
        fromId: 'greg',
        zeroSegs: ['2028', '7', '1'],
        depth: '1',
        labelBefore: 'vor',
        labelAfter: 'nach',
      },
      previewInput: '0-0-0',
    });
    seite(b);
    expect(tiefe().value).toBe('1');
    tippe('derived-zero-1-2', '5');
    expect(renderActiveSection).not.toHaveBeenCalled();
    expect(b.calendars[1].derived.zeroSegs).toEqual(['2028', '7', '15']);
    expect(tiefe().value).toBe('1');
  });
});
