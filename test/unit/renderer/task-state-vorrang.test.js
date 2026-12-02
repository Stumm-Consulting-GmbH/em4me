// @vitest-environment jsdom
// 4T-002892 (Epic 3E-000454, Story 4S-000352 AK7): Vorrang-Regel für ein
// doppelt belegtes Status-Zeichen. Entschieden vom Auftraggeber am 2026-11-26
// («110 A»): Ein vorbelegter Status behält sein Zeichen, auch ausgeschaltet; ein
// eigener Status auf demselben Zeichen bleibt gespeichert, wirkt nicht und wird
// auf der Einstellungs-Seite als Doppelbelegung gemeldet. Fenster und Aufgaben-
// Abfrage im Hauptprozess lesen die Regel aus derselben Funktion.
//
// Am Stand vor der Behebung verwarf das Fenster den eigenen Status still, und
// die Aufgaben-Abfrage wandte ihn an, sobald der vorbelegte ausgeschaltet war;
// das nächste Speichern der Seite «Aufgaben-Status» löschte ihn.
import { describe, it, expect, afterEach } from 'vitest';
import './api-stub.js';

const taskStates = await import('../../../src/renderer/modules/task-states.js');
const settingsPage = await import('../../../src/renderer/modules/settings/settings-page.js');
const systemPages = await import('../../../src/renderer/modules/app/system-pages.js');
const { duplicateTaskStateChars, validateTaskStatesSection } =
  await import('../../../src/renderer/modules/settings/settings-task-states.js');
// In der Test-Umgebung sind keine Sprachtexte geladen; t() liefert den Schlüssel.
const WARNUNG = 'settings.taskStates.duplicateWarning';
const { createTaskStatusTypeResolver, taskStatusType } =
  await import('../../../src/shared/markdown/plugins.js');
const { planeUebernahme } = await import('../../../src/shared/exchange-merge.js');
const { collectDataKinds } = await import('../../../src/shared/exchange-collect.js');

// Ein eigener Status auf dem Zeichen des vorbelegten «In Arbeit».
const EIGENER_AUF_SCHRAEGSTRICH = {
  char: '/',
  builtin: false,
  color: '#123456',
  enabled: true,
  label: 'Erledigt-Eigen',
  type: 'DONE',
  next: '-',
};

function inArbeit(enabled) {
  return {
    char: '/',
    name: 'inProgress',
    builtin: true,
    color: '#0d6efd',
    enabled,
    type: 'IN_PROGRESS',
    next: 'x',
  };
}

// Die gespeicherten Stände, an denen beide Seiten gleich urteilen müssen.
const STAENDE = {
  'vorbelegter eingeschaltet': [inArbeit(true), EIGENER_AUF_SCHRAEGSTRICH],
  'vorbelegter ausgeschaltet': [inArbeit(false), EIGENER_AUF_SCHRAEGSTRICH],
  // Eine von Hand geänderte Einstellungs-Datei: der eigene Status vor dem vorbelegten.
  'eigener vor dem vorbelegten gespeichert': [EIGENER_AUF_SCHRAEGSTRICH, inArbeit(false)],
  // Zwei eigene Status auf einem Zeichen, der erste ausgeschaltet.
  'zwei eigene, der erste ausgeschaltet': [
    { char: '+', builtin: false, color: '#111111', enabled: false, label: 'A', type: 'TODO' },
    { char: '+', builtin: false, color: '#222222', enabled: true, label: 'B', type: 'DONE' },
  ],
};

const ZEICHEN = ['/', '+', '-', '>', '?', '!', '*', '»', '#'];

// Urteil des Fensters: der Stand so angewendet, wie das Programm ihn beim Start
// und nach jeder Änderung anwendet.
function fensterUrteil(stored) {
  taskStates.applyTaskStates(taskStates.resolveStoredTaskStates(stored));
  const karte = taskStates.activeTaskStateMap();
  return Object.fromEntries(
    ZEICHEN.map((ch) => [
      ch,
      { anzeige: karte.has(ch) ? karte.get(ch).type : null, typ: taskStatusType(ch) },
    ]),
  );
}

// Urteil der Aufgaben-Abfrage im Hauptprozess über denselben gespeicherten Stand.
function abfrageUrteil(stored) {
  const typVon = createTaskStatusTypeResolver(stored);
  return Object.fromEntries(ZEICHEN.map((ch) => [ch, { anzeige: typVon(ch), typ: typVon(ch) }]));
}

function mountPage() {
  const pageDef = systemPages.systemPageById(settingsPage.SETTINGS_PAGE_ID);
  pageDef.onOpen();
  const container = document.createElement('div');
  document.body.appendChild(container);
  pageDef.mount(container);
  return container;
}

// Schreib-Aufrufe der Einstellungen mitschreiben.
function schreibProtokoll() {
  const aufrufe = [];
  const vorher = window.api.setSetting;
  window.api.setSetting = async (key, value) => {
    aufrufe.push({ key, value: JSON.parse(JSON.stringify(value)) });
    return { ok: true };
  };
  return {
    aufrufe,
    taskStates: () => aufrufe.filter((a) => a.key === 'taskStates'),
    ende: () => {
      window.api.setSetting = vorher;
    },
  };
}

afterEach(() => {
  taskStates.applyTaskStates(taskStates.resolveStoredTaskStates(null));
  document.body.innerHTML = '';
});

describe('Fenster und Aufgaben-Abfrage urteilen gleich (4T-002892, AK2)', () => {
  for (const [name, stored] of Object.entries(STAENDE)) {
    it(`gleiches Urteil je Zeichen: ${name}`, () => {
      expect(fensterUrteil(stored)).toEqual(abfrageUrteil(stored));
    });
  }

  it('vorbelegter eingeschaltet: er gilt, der eigene wirkt nicht', () => {
    expect(abfrageUrteil(STAENDE['vorbelegter eingeschaltet'])['/'].typ).toBe('IN_PROGRESS');
    expect(fensterUrteil(STAENDE['vorbelegter eingeschaltet'])['/'].typ).toBe('IN_PROGRESS');
  });

  it('vorbelegter ausgeschaltet: das Zeichen ist überall kein Status, auch in der Abfrage', () => {
    expect(abfrageUrteil(STAENDE['vorbelegter ausgeschaltet'])['/'].typ).toBeNull();
    expect(fensterUrteil(STAENDE['vorbelegter ausgeschaltet'])['/'].typ).toBeNull();
  });

  it('von Hand umgestellte Reihenfolge: der vorbelegte behält sein Zeichen', () => {
    const stored = STAENDE['eigener vor dem vorbelegten gespeichert'];
    expect(abfrageUrteil(stored)['/'].typ).toBeNull();
    const liste = taskStates.resolveStoredTaskStates(stored);
    expect(liste.find((s) => s.char === '/' && s.builtin).konflikt).toBeUndefined();
    expect(liste.find((s) => s.char === '/' && !s.builtin).konflikt).toBe(true);
  });

  it('neuer vorbelegter Status einer späteren Fassung auf einem schon eigenen Zeichen: er gilt, der eigene bleibt im Konflikt', () => {
    // Gespeichert von einer Fassung ohne den vorbelegten Status «In Arbeit».
    const stored = [EIGENER_AUF_SCHRAEGSTRICH];
    expect(fensterUrteil(stored)).toEqual(abfrageUrteil(stored));
    expect(abfrageUrteil(stored)['/'].typ).toBe('IN_PROGRESS');
    const eigener = taskStates
      .resolveStoredTaskStates(stored)
      .find((s) => s.char === '/' && !s.builtin);
    expect(eigener).toMatchObject({ ...EIGENER_AUF_SCHRAEGSTRICH, konflikt: true });
  });

  it('zwei eigene auf einem Zeichen: der erste belegt es, auch ausgeschaltet', () => {
    const stored = STAENDE['zwei eigene, der erste ausgeschaltet'];
    expect(abfrageUrteil(stored)['+'].typ).toBeNull();
    expect(fensterUrteil(stored)['+'].typ).toBeNull();
  });
});

describe('Der eigene Status verschwindet nicht still (4T-002892, AK3)', () => {
  it('bleibt in der aufgelösten Liste mit Konflikt-Merkmal und allen Angaben', () => {
    const liste = taskStates.resolveStoredTaskStates(STAENDE['vorbelegter ausgeschaltet']);
    const eigener = liste.find((s) => !s.builtin && s.char === '/');
    expect(eigener).toMatchObject({
      konflikt: true,
      label: 'Erledigt-Eigen',
      color: '#123456',
      type: 'DONE',
      next: '-',
      enabled: true,
    });
  });

  it('die Persistenz-Form behält ihn unverändert und ohne Konflikt-Merkmal', () => {
    const stored = STAENDE['vorbelegter ausgeschaltet'];
    const zurueck = taskStates.toStoredTaskStates(taskStates.resolveStoredTaskStates(stored));
    expect(zurueck).toContainEqual(EIGENER_AUF_SCHRAEGSTRICH);
    expect(zurueck.some((s) => 'konflikt' in s)).toBe(false);
  });

  it('steht in der Auswahl von Aufgaben-Dialog und Vervollständigung nicht als wirkender Status', () => {
    taskStates.applyTaskStates(
      taskStates.resolveStoredTaskStates(STAENDE['vorbelegter eingeschaltet']),
    );
    const wirkend = taskStates.taskStatesResolved.filter((s) => s.enabled && !s.konflikt);
    expect(wirkend.filter((s) => s.char === '/')).toHaveLength(1);
    expect(wirkend.find((s) => s.char === '/').builtin).toBe(true);
  });
});

describe('Einstellungs-Seite «Aufgaben-Status» mit bestehendem Konflikt (4T-002892, AK3)', () => {
  function seiteMitKonflikt() {
    taskStates.applyTaskStates(
      taskStates.resolveStoredTaskStates(STAENDE['vorbelegter ausgeschaltet']),
    );
    mountPage();
    return settingsPage.settingsPageStateForTests().draft;
  }

  it('zeigt den eigenen Status im Entwurf und meldet die Doppelbelegung mit dem Zeichen', () => {
    const draft = seiteMitKonflikt();
    expect(draft.taskStates.filter((s) => s.char === '/')).toHaveLength(2);
    expect(duplicateTaskStateChars(draft.taskStates)).toEqual(['/']);
    // Warnung und Sperr-Meldung lesen denselben Schlüssel (Antwort 18, Auflage 2).
    expect(validateTaskStatesSection(draft)).toBe(WARNUNG);
  });

  it('Speichern ohne Änderung am Bereich behält den eigenen Status', async () => {
    seiteMitKonflikt();
    const protokoll = schreibProtokoll();
    try {
      expect(await settingsPage.applySettingsPage()).toBe(true);
      const geschrieben = protokoll.taskStates();
      expect(geschrieben.length).toBeGreaterThan(0);
      expect(geschrieben.at(-1).value).toContainEqual(EIGENER_AUF_SCHRAEGSTRICH);
    } finally {
      protokoll.ende();
    }
  });

  it('ungelöster Konflikt nach einer Änderung im Bereich: Speichern gesperrt, nichts geschrieben', async () => {
    const draft = seiteMitKonflikt();
    draft.taskStates.find((s) => !s.builtin && s.char === '/').color = '#654321';
    const protokoll = schreibProtokoll();
    try {
      expect(await settingsPage.applySettingsPage()).toBe(false);
      expect(settingsPage.settingsPageStateForTests().errors.get('taskStates')).toBe(WARNUNG);
      expect(protokoll.aufrufe).toEqual([]);
    } finally {
      protokoll.ende();
    }
  });

  it('Zeichen des eigenen Status ändern und speichern: er bleibt mit Typ und Folge-Symbol und wirkt', async () => {
    const draft = seiteMitKonflikt();
    draft.taskStates.find((s) => !s.builtin && s.char === '/').char = '+';
    const protokoll = schreibProtokoll();
    try {
      expect(await settingsPage.applySettingsPage()).toBe(true);
      const gespeichert = protokoll.taskStates().at(-1).value;
      expect(gespeichert).toContainEqual({ ...EIGENER_AUF_SCHRAEGSTRICH, char: '+' });
      expect(gespeichert.some((s) => 'konflikt' in s)).toBe(false);
      // Fenster und Aufgaben-Abfrage sehen ihn jetzt beide.
      expect(taskStatusType('+')).toBe('DONE');
      expect(createTaskStatusTypeResolver(gespeichert)('+')).toBe('DONE');
      expect(taskStates.taskStatesResolved.find((s) => s.char === '+').konflikt).toBeUndefined();
    } finally {
      protokoll.ende();
    }
  });
});

describe('Einlesen einer Einrichtungs-Datei mit doppelter Belegung (4T-002892)', () => {
  it('der eingelesene Stand kommt unverändert an; der eigene Status steht im Konflikt und bleibt', async () => {
    const gesammelt = await collectDataKinds({ readPath: () => undefined, readAreaSection: null });
    const datei = [
      { name: 'settings', value: { taskStates: STAENDE['vorbelegter ausgeschaltet'] } },
    ];
    const plan = planeUebernahme(gesammelt, datei);
    const eingelesen = plan.kinds.find((k) => k.id === 'settings').values.taskStates;
    expect(eingelesen).toEqual(STAENDE['vorbelegter ausgeschaltet']);
    // Was das Fenster nach der Verteilung daraus macht, und was die Abfrage liest.
    const liste = taskStates.resolveStoredTaskStates(eingelesen);
    expect(liste.find((s) => !s.builtin && s.char === '/').konflikt).toBe(true);
    expect(fensterUrteil(eingelesen)).toEqual(abfrageUrteil(eingelesen));
  });
});
