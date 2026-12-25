// @vitest-environment jsdom
// 4T-003189 (Epic 3E-000492, Story 4S-000846 AK14): Der Klick auf eine Aufgabe
// aus einem Folgeteil eines geteilten Dokuments führt zum Dokument, die
// Handgriffe schreiben weiter über die Teil-Datei.
import { describe, it, expect } from 'vitest';
import { buildQueryListDom } from '../../../src/renderer/modules/query/frontmatter-query-view.js';
import {
  makeColumn,
  taskOrigin,
  makeTaskInfo,
  makeRow,
  makeWishes,
  makeState,
  makeResultSet,
} from '../../../src/shared/query/result-set.js';

const TEIL = '/raum/Einkauf•part-00002.md';
const KOPF = '/raum/Einkauf.md';

function zeichne(type, sprung) {
  const origin = taskOrigin(TEIL, 'Einkauf', 6, '- [ ] Teil-Aufgabe');
  const spalten =
    type === 'table' ? [makeColumn({ name: 'd', label: 'd', source: 'description' })] : [];
  const info = makeTaskInfo({ urgency: 0, blocked: false, duplicateId: false });
  const resultSet = makeResultSet({
    scope: 'tasks',
    type,
    columns: spalten,
    rows: [
      makeRow(
        spalten.map(() => 'x'),
        sprung ? { ...origin, sprung } : origin,
        info,
      ),
    ],
    groups: null,
    wishes: makeWishes(),
    state: makeState('ready', { hint: null, area: { root: '/raum', fileCount: 2 } }),
  });
  const host = document.createElement('div');
  host.appendChild(buildQueryListDom({ resultSet }, (key) => key));
  return host;
}

const klickZiel = (host) => {
  const a = host.querySelector('a.perspective-query-item');
  return [a.dataset.fmPath, a.dataset.fmLine, a.title];
};

describe.each(['list', 'table'])('Sprung-Ziel einer Aufgabe (%s)', (type) => {
  it('führt zum Dokument und seiner Zeile', () => {
    expect(klickZiel(zeichne(type, { path: KOPF, line: 8 }))).toEqual([KOPF, '8', KOPF]);
  });

  it('öffnet ohne bestimmbare Zeile das Dokument ohne Sprung', () => {
    expect(klickZiel(zeichne(type, { path: KOPF, line: null }))).toEqual([KOPF, undefined, KOPF]);
  });

  it('nimmt ohne Sprung-Angabe die Herkunft', () => {
    expect(klickZiel(zeichne(type, null))).toEqual([TEIL, '6', TEIL]);
  });
});

it('lässt Pfad und Zeile der Handgriffe bei der Teil-Datei', () => {
  const li = zeichne('list', { path: KOPF, line: 8 }).querySelector('li.perspective-query-task');
  expect([li.dataset.taskPath, li.dataset.taskLine]).toEqual([TEIL, '6']);
  expect(li.dataset.taskText).toBe('- [ ] Teil-Aufgabe');
});
