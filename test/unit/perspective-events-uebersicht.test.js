// 4T-003286 (Epic 3E-000504, Story 4S-000374): Übersicht (Dashboard) des
// Ereignis-Blocks. Rechnung (events-dashboard.js) und Markup
// (perspective-events-dashboard.js) gegen die Referenz-Analyse «Ereignisse»,
// Abschnitt 7.5: vier Kacheln über allen Einträgen, Fenster und Gruppen von
// «Anstehend», «Kürzlich vergangen», Meilensteine der nächsten Jahre, Statistik,
// Leer-Texte und Schalter 5 («Bisheriges Verhalten», die bisherige Übersicht).
// Alle Fälle mit festem Stichtag, einem Dienstag. Den Klick auf eine Zeile
// prüft test/unit/renderer/ereignisse-uebersicht.test.js.
import { describe, it, expect } from 'vitest';
import {
  DASHBOARD_YEAR_MILESTONES,
  DASHBOARD_DAY_MILESTONES,
  eventCategorySymbol,
  dashboardUpcoming,
  dashboardRecent,
  dashboardMilestones,
  dashboardStats,
} from '../../src/shared/events/events-dashboard.js';
import {
  buildEventsDashboardHtml,
  renderPerspectiveEventsViewer,
  PORTABLE_EVENT_LABEL_KEYS,
} from '../../src/shared/markdown/perspective-events.js';
import { parsePerspectiveEvents } from '../../src/shared/events/events-fence.js';
import { EVENT_CATEGORIES } from '../../src/shared/events/events-core.js';
import { EVENTS_LEGACY_VORGABE } from '../../src/shared/events/events-legacy.js';
import de from '../../src/i18n/fragments/de/events.json';

// Die Texte der deutschen Fassung, damit die Fälle den ausgelieferten Wortlaut
// prüfen; «Heute» des Kalenders liegt in einem anderen Bereich.
const L = (key) => de[key] ?? key;

const HEUTE = '2026-12-22';
const BODY = [
  '| 1990-12-22 | | Anna | geburtstag | | x | | | |',
  '| 2026-12-24 | 2026-12-26 | Feiertage | termin | | | | | |',
  '| 2026-12-27 | | Ausflug | | | | | | |',
  '| 2026-12-29 | | Abgabe | projekt | | | | | |',
  '| 2027-01-21 | | Tag dreißig | sonstiges | | | | | |',
  '| 2027-01-22 | | Tag einunddreißig | sonstiges | | | | | |',
  '| 2016-12-18 | | Hochzeit | jahrestag | | x | | | |',
  '| 2026-12-15 | | Vor sieben | termin | | | | | |',
  '| 2026-12-14 | | Vor acht | termin | | | | | |',
  '| 1987-03-01 | | Bert | geburtstag | | x | | | |',
  '| 2024-03-28 | | Projektstart | projekt | | | | | |',
  '| 2026-12-23 | | Morgen | erinnerung | | | | | |',
].join('\n');
const model = parsePerspectiveEvents(BODY);
const { entries } = model;
const alle = entries.map((_, i) => i);
const eintraege = (zeilen) => parsePerspectiveEvents(zeilen.join('\n')).entries;
const namen = (liste, quelle = entries) => liste.map((x) => quelle[x.index].text);

const uebersicht = (m = model, opts = {}) =>
  buildEventsDashboardHtml(m, opts.indices || m.entries.map((_, i) => i), {
    todayIso: HEUTE,
    L,
    lang: 'de',
    ...opts,
  });
// Eine Kachel als Text-Zeilen: je Element eine Zeile, die Angaben einer
// Ereignis-Zeile mit « | » getrennt.
function kachel(html, name) {
  const teil = html.split('<div class="pev-dash-card" data-ev-card="').find((t) => {
    return t.startsWith(`${name}"`);
  });
  if (!teil) return null;
  return teil
    .slice(teil.indexOf('>') + 1)
    .replace(/<\/span><span/g, '</span> | <span')
    .replace(/<\/(div|button)>/g, '\n')
    .replace(/<[^>]*>/g, '')
    .split('\n')
    .map((z) => z.trim())
    .filter(Boolean);
}

describe('Übersicht: Symbole und runde Werte (4T-003286, AK1 und AK3)', () => {
  it('kennt zu jeder Kategorie ein Symbol, ohne und mit fremder Kategorie keines', () => {
    expect(EVENT_CATEGORIES.map(eventCategorySymbol)).toEqual([
      '🎂',
      '🕯️',
      '💍',
      '🎉',
      '📌',
      '📅',
      '🔔',
      '📝',
    ]);
    expect([eventCategorySymbol(''), eventCategorySymbol('urlaub')]).toEqual(['', '']);
    expect(eventCategorySymbol(undefined)).toBe('');
  });

  it('führt die runden Jahre und Tage der Referenz', () => {
    expect(DASHBOARD_YEAR_MILESTONES).toEqual([
      10, 18, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 100,
    ]);
    expect(DASHBOARD_DAY_MILESTONES).toEqual([100, 500, 1000, 2000, 3000, 5000, 10000]);
  });
});

describe('Übersicht: «Anstehend» (4T-003286, AK1)', () => {
  it('reicht von heute bis zum dreißigsten Tag, beide einschließlich, aufsteigend', () => {
    const liste = dashboardUpcoming(entries, HEUTE);
    expect(namen(liste)).toEqual([
      'Anna',
      'Morgen',
      'Feiertage',
      'Ausflug',
      'Abgabe',
      'Tag dreißig',
    ]);
    expect(liste.map((u) => u.inDays)).toEqual([0, 1, 2, 5, 7, 30]);
  });

  it('ordnet nach Heute, laufender Woche, laufendem Monat und Später', () => {
    expect(dashboardUpcoming(entries, HEUTE).map((u) => u.group)).toEqual([
      'today',
      'week',
      'week',
      'week',
      'month',
      'later',
    ]);
  });

  it('zählt einen Tag der laufenden Woche im nächsten Monat zur Woche', () => {
    // Mittwoch, 30.12.2026: Die Woche endet am Sonntag, 03.01.2027.
    const e = eintraege([
      '| 2027-01-02 | | Samstag der Woche | | | | | | |',
      '| 2026-12-31 | | Silvester | | | | | | |',
      '| 2027-01-04 | | Montag danach | | | | | | |',
    ]);
    const liste = dashboardUpcoming(e, '2026-12-30');
    expect(liste.map((u) => [e[u.index].text, u.group])).toEqual([
      ['Silvester', 'week'],
      ['Samstag der Woche', 'week'],
      ['Montag danach', 'later'],
    ]);
  });

  it('nimmt bei einem wiederkehrenden Eintrag das nächste Vorkommen samt Alter', () => {
    const liste = dashboardUpcoming(entries, HEUTE);
    // Der Jahrestag heute steht unter «Heute» (Befund der Regeln 5 und 7).
    expect(liste[0]).toEqual({
      index: 0,
      dateIso: '2026-12-22',
      inDays: 0,
      age: 36,
      group: 'today',
    });
    // Am Tag danach liegt das nächste Vorkommen ein Jahr weiter, außerhalb des Fensters.
    expect(namen(dashboardUpcoming(entries, '2026-12-23'))).not.toContain('Anna');
    const e = eintraege(['| 2020-01-05 | | Gründung | jubilaeum | | x | | | |']);
    expect(dashboardUpcoming(e, HEUTE)).toEqual([
      { index: 0, dateIso: '2027-01-05', inDays: 14, age: 7, group: 'later' },
    ]);
  });

  it('zählt bei einer Spanne nur den Beginn', () => {
    const e = eintraege(['| 2026-12-01 | 2026-12-31 | Läuft schon | projekt | | | | | |']);
    expect(dashboardUpcoming(e, HEUTE)).toEqual([]);
  });

  it('liefert ohne gültigen Stichtag und ohne Einträge nichts', () => {
    expect(dashboardUpcoming(entries, 'heute')).toEqual([]);
    expect(dashboardUpcoming([], HEUTE)).toEqual([]);
    expect(dashboardUpcoming(undefined, HEUTE)).toEqual([]);
  });
});

describe('Übersicht: «Kürzlich vergangen» (4T-003286, AK1)', () => {
  it('reicht sieben Tage zurück, das jüngste zuerst, heute nicht', () => {
    const liste = dashboardRecent(entries, HEUTE);
    expect(liste).toEqual([
      { index: 6, dateIso: '2026-12-18', daysAgo: 4, age: 10 },
      { index: 7, dateIso: '2026-12-15', daysAgo: 7, age: 0 },
    ]);
  });

  it('zeigt das jüngste Vorkommen über den Jahreswechsel', () => {
    const e = eintraege(['| 2000-12-30 | | Jahresende | jahrestag | | x | | | |']);
    expect(dashboardRecent(e, '2027-01-03')).toEqual([
      { index: 0, dateIso: '2026-12-30', daysAgo: 4, age: 26 },
    ]);
  });

  it('nimmt einen wiederkehrenden Eintrag nie vor seinem Ursprung auf', () => {
    const e = eintraege(['| 2027-12-20 | | Kommt erst | geburtstag | | x | | | |']);
    expect(dashboardRecent(e, HEUTE)).toEqual([]);
  });
});

describe('Übersicht: «Meilensteine» (4T-003286, AK3)', () => {
  const E = eintraege([
    '| 1987-03-01 | | Bert | geburtstag | | x | | | |',
    '| 2016-12-18 | | Hochzeit | jahrestag | | x | | | |',
    '| 2024-03-28 | | Projektstart | projekt | | | | | |',
    '| 2026-09-13 | | Hundert | termin | | | | | |',
  ]);

  it('reiht Jahres- und Tages-Meilensteine nach ihrem Tag, höchstens zehn', () => {
    const liste = dashboardMilestones(E, HEUTE);
    expect(liste.map((m) => [E[m.index].text, m.kind, m.value, m.dateIso, m.inDays])).toEqual([
      ['Hundert', 'days', 100, '2026-12-22', 0],
      ['Projektstart', 'days', 1000, '2026-12-23', 1],
      ['Bert', 'year', 40, '2027-03-01', 69],
      ['Hundert', 'days', 500, '2028-01-26', 400],
      ['Hundert', 'days', 1000, '2029-06-09', 900],
      ['Projektstart', 'days', 2000, '2029-09-18', 1001],
      ['Hochzeit', 'days', 5000, '2030-08-27', 1344],
      ['Hundert', 'days', 2000, '2032-03-05', 1900],
      ['Projektstart', 'days', 3000, '2032-06-14', 2001],
      ['Hundert', 'days', 3000, '2034-11-30', 2900],
    ]);
    expect(liste.find((m) => m.kind === 'year').inYears).toBe(0);
  });

  it('zeigt ohne Obergrenze auch die runden Jahrestage bis zum zehnten Kalenderjahr', () => {
    const jahre = dashboardMilestones(E, HEUTE, undefined, { limit: 99 })
      .filter((m) => m.kind === 'year')
      .map((m) => [E[m.index].text, m.value, m.dateIso, m.inYears]);
    // Der zehnte Hochzeitstag war am 18.12.2026 und ist vorbei.
    expect(jahre).toEqual([
      ['Bert', 40, '2027-03-01', 0],
      ['Hochzeit', 18, '2034-12-18', 8],
      ['Hochzeit', 20, '2036-12-18', 10],
    ]);
  });

  // Befund der Abnahme vom 2026-12-24: «in 1 Jahr» für einen Tag in zwei Wochen.
  it.each([
    ['1987-01-07', '2026-12-24', 14, 0],
    ['1987-01-01', '2026-12-31', 1, 0],
    ['1987-01-01', '2027-01-01', 0, 0],
    ['1987-12-23', '2026-12-24', 364, 0],
    ['1987-12-24', '2026-12-24', 365, 1],
    ['1988-05-24', '2026-12-24', 517, 1],
    ['1988-12-23', '2026-12-24', 730, 2],
    ['1988-02-29', '2027-02-28', 366, 1],
    ['1988-02-29', '2027-03-01', 365, 0],
    ['1989-02-28', '2028-02-29', 365, 0],
    ['1989-03-01', '2028-02-29', 366, 1],
    // Knapp drei Jahre, aber erst das zweite Kalenderjahr.
    ['1988-12-18', '2026-01-05', 1078, 3],
    // Fast elf Jahre, aber das zehnte Kalenderjahr: Die Kachel zeigt zehn Jahre.
    ['1996-12-18', '2026-01-05', 4000, 10],
  ])('nennt den Abstand zum 40. Jahrestag: %s am %s', (datum, heute, inDays, inYears) => {
    const e = eintraege([`| ${datum} | | Dora | geburtstag | | x | | | |`]);
    const m = dashboardMilestones(e, heute, undefined, { limit: 99 }).find((x) => x.value === 40);
    expect([m.inDays, m.inYears]).toEqual([inDays, inYears]);
  });

  // Der 30. Jahrestag eines 29. Februar liegt in keinem Schaltjahr.
  it.each([
    ['2017-02-28', 366, 1],
    ['2017-03-01', 365, 1],
    ['2017-03-02', 364, 0],
    ['2018-02-28', 1, 0],
    ['2018-03-01', 0, 0],
  ])('nennt den Abstand zum verlegten 29. Februar am %s', (heute, inDays, inYears) => {
    const e = eintraege(['| 1988-02-29 | | Dora | geburtstag | | x | | | |']);
    const m = dashboardMilestones(e, heute, undefined, { limit: 99 }).find((x) => x.value === 30);
    expect([m.dateIso, m.inDays, m.inYears]).toEqual(['2018-03-01', inDays, inYears]);
  });

  it('zeigt einen runden Jahrestag, der im laufenden Jahr noch bevorsteht', () => {
    const e = eintraege(['| 1976-12-28 | | Clara | geburtstag | | x | | | |']);
    const liste = dashboardMilestones(e, HEUTE);
    expect(liste[0]).toEqual({
      index: 0,
      kind: 'year',
      value: 50,
      dateIso: '2026-12-28',
      inDays: 6,
      inYears: 0,
    });
    // Heute selbst gilt er als erreicht, danach nicht mehr.
    expect(dashboardMilestones(e, '2026-12-28')[0].inDays).toBe(0);
    expect(dashboardMilestones(e, '2026-12-29')[0].value).toBe(60);
  });

  it('kennt Jahres-Meilensteine nur bei wiederkehrenden Einträgen', () => {
    const e = eintraege(['| 1987-03-01 | | Einmalig | geburtstag | | | | | |']);
    expect(dashboardMilestones(e, HEUTE)).toEqual([]);
  });

  it('rechnet Tages-Meilensteine auch für einen Zeitpunkt in der Zukunft, bis 3650 Tage voraus', () => {
    const e = eintraege(['| 2027-01-01 | | Start | projekt | | | | | |']);
    expect(dashboardMilestones(e, HEUTE).map((m) => [m.value, m.inDays])).toEqual([
      [100, 110],
      [500, 510],
      [1000, 1010],
      [2000, 2010],
      [3000, 3010],
    ]);
  });

  it('legt den Jahrestag des 29. Februar auf den 1. März, mit Schalter 3 auf den 28. Februar', () => {
    const e = eintraege(['| 2000-02-29 | | Schalttag | geburtstag | | x | | | |']);
    // Davor stehen Tages-Meilensteine desselben Eintrags (10.000 Tage im Jahr 2027).
    const jahr = (legacy) => dashboardMilestones(e, HEUTE, legacy).find((m) => m.kind === 'year');
    expect(jahr()).toMatchObject({ value: 30, dateIso: '2030-03-01' });
    const bisher = { ...EVENTS_LEGACY_VORGABE, leapDay: true };
    expect(jahr(bisher)).toMatchObject({ value: 30, dateIso: '2030-02-28' });
  });
});

describe('Übersicht: «Statistiken» (4T-003286, AK1)', () => {
  it('zählt alle Einträge und je Kategorie in fester Reihenfolge', () => {
    const stats = dashboardStats(entries, HEUTE);
    expect(stats.total).toBe(12);
    expect(stats.categories).toEqual([
      { category: 'geburtstag', count: 2 },
      { category: 'jahrestag', count: 1 },
      { category: 'projekt', count: 2 },
      { category: 'termin', count: 3 },
      { category: 'erinnerung', count: 1 },
      { category: 'sonstiges', count: 2 },
      { category: '', count: 1 },
    ]);
    expect(stats.max).toBe(3);
  });

  it('nennt das älteste und das nächste Ereignis', () => {
    const stats = dashboardStats(entries, HEUTE);
    expect(stats.oldest).toEqual({ index: 9, dateIso: '1987-03-01' });
    expect(stats.next).toEqual({ index: 0, dateIso: '2026-12-22', inDays: 0 });
  });

  it('sucht das nächste Ereignis bis 365 Tage voraus', () => {
    const e = eintraege([
      '| 2027-12-22 | | In einem Jahr | | | | | | |',
      '| 2027-12-23 | | Einen Tag später | | | | | | |',
    ]);
    expect(dashboardStats(e, HEUTE).next).toEqual({ index: 0, dateIso: '2027-12-22', inDays: 365 });
    expect(dashboardStats(e.slice(1), HEUTE).next).toBeNull();
  });
});

describe('Übersicht: Darstellung der Kacheln (4T-003286, AK1 bis AK3)', () => {
  it('zeigt vier Kacheln in der Reihenfolge der Referenz', () => {
    const html = uebersicht();
    expect(html.startsWith('<div class="pev-dashboard pev-dash-cards">')).toBe(true);
    expect([...html.matchAll(/data-ev-card="([a-z]+)"/g)].map((m) => m[1])).toEqual([
      'upcoming',
      'recent',
      'milestones',
      'stats',
    ]);
    expect([...html.matchAll(/pev-dash-title">([^<]*)</g)].map((m) => m[1])).toEqual([
      'Anstehend',
      'Kürzlich vergangen',
      'Meilensteine',
      'Statistiken',
    ]);
  });

  it('«Anstehend» zeigt je Gruppe Symbol, Text, Alter, Wochentag mit Datum und Abstand', () => {
    expect(kachel(uebersicht(), 'upcoming')).toEqual([
      'Anstehend',
      'Heute',
      '🎂 | Anna | 36 Jahre | Di., 22.12. | heute',
      'Diese Woche',
      '🔔 | Morgen | Mi., 23.12. | morgen',
      '📅 | Feiertage | Do., 24.12. | in 2 Tagen',
      'Ausflug | So., 27.12. | in 5 Tagen',
      'Dieser Monat',
      '📌 | Abgabe | Di., 29.12. | in 7 Tagen',
      'Später',
      '📝 | Tag dreißig | Do., 21.01. | in 30 Tagen',
    ]);
  });

  it('«Kürzlich vergangen» zeigt Symbol, Text, Alter und Abstand, ohne Datum', () => {
    expect(kachel(uebersicht(), 'recent')).toEqual([
      'Kürzlich vergangen',
      '💍 | Hochzeit | 10 J. | vor 4 Tagen',
      '📅 | Vor sieben | vor 7 Tagen',
    ]);
    const gestern = { entries: eintraege(['| 2026-12-21 | | War gestern | | | | | | |']) };
    expect(kachel(uebersicht(gestern), 'recent')).toEqual([
      'Kürzlich vergangen',
      'War gestern | gestern',
    ]);
  });

  it('«Meilensteine» zeigt Beschriftung, Datum und Abstand; heute heißt «heute erreicht»', () => {
    const m = {
      entries: eintraege([
        '| 1987-03-01 | | Bert | geburtstag | | x | | | |',
        '| 2016-12-18 | | Hochzeit | jahrestag | | x | | | |',
        '| 2024-03-28 | | Projektstart | projekt | | | | | |',
        '| 2026-09-13 | | Hundert | termin | | | | | |',
        '| 1976-12-28 | | Clara | geburtstag | | x | | | |',
      ]),
    };
    expect(kachel(uebersicht(m), 'milestones')).toEqual([
      'Meilensteine',
      '📅 | Hundert | 100 Tage | 22.12.2026 | heute erreicht',
      '📌 | Projektstart | 1.000 Tage | 23.12.2026 | morgen',
      '🎂 | Clara | 50. Geburtstag | 28.12.2026 | in 6 Tagen',
      '🎂 | Bert | 40. Geburtstag | 01.03.2027 | in 69 Tagen',
      '📅 | Hundert | 500 Tage | 26.01.2028 | in 400 Tagen',
      '📅 | Hundert | 1.000 Tage | 09.06.2029 | in 900 Tagen',
      '📌 | Projektstart | 2.000 Tage | 18.09.2029 | in 1001 Tagen',
      '💍 | Hochzeit | 5.000 Tage | 27.08.2030 | in 1344 Tagen',
      '📅 | Hundert | 2.000 Tage | 05.03.2032 | in 1900 Tagen',
      '📌 | Projektstart | 3.000 Tage | 14.06.2032 | in 2001 Tagen',
    ]);
    const hochzeit = {
      entries: eintraege(['| 2016-12-18 | | Hochzeit | jahrestag | | x | | | |']),
    };
    expect(kachel(uebersicht(hochzeit), 'milestones')).toEqual([
      'Meilensteine',
      '💍 | Hochzeit | 5.000 Tage | 27.08.2030 | in 1344 Tagen',
      '💍 | Hochzeit | 18. Jahrestag | 18.12.2034 | in 8 Jahren',
      '💍 | Hochzeit | 20. Jahrestag | 18.12.2036 | in 10 Jahren',
    ]);
    const einJahr = { entries: eintraege(['| 1988-01-05 | | Emil | geburtstag | | x | | | |']) };
    expect(kachel(uebersicht(einJahr), 'milestones')[1]).toBe(
      '🎂 | Emil | 40. Geburtstag | 05.01.2028 | in 1 Jahr',
    );
  });

  it('«Statistiken» zeigt Gesamtzahl, Balken je Kategorie, Ältestes und Nächstes', () => {
    const html = uebersicht();
    expect(kachel(html, 'stats')).toEqual([
      'Statistiken',
      '12 Ereignisse gesamt',
      '🎂 | Geburtstag |  | 2',
      '💍 | Jahrestag |  | 1',
      '📌 | Projekt |  | 2',
      '📅 | Termin |  | 3',
      '🔔 | Erinnerung |  | 1',
      '📝 | Sonstiges |  | 2',
      'Ohne Kategorie |  | 1',
      'Ältestes: Bert (01.03.1987)',
      'Nächstes: Anna (heute)',
    ]);
    // Breite des Balkens: Anzahl durch die größte Anzahl.
    expect(
      [...html.matchAll(/pev-dash-bar-fill" style="width: ([0-9.]+)%"/g)].map((m) => m[1]),
    ).toEqual(['66.7', '33.3', '66.7', '100', '33.3', '66.7', '33.3']);
    // Die Farbe kommt über die Kategorie der Zeile.
    expect(html).toContain('<div class="pev-dash-stat" data-ev-cat="termin">');
    expect(html).toContain('<div class="pev-dash-stat">');
  });

  it('zeigt eine fremde Kategorie mit ihrem Roh-Text und ohne Symbol', () => {
    const m = { entries: eintraege(['| 2026-12-25 | | Reise | urlaub | | | | | |']) };
    expect(kachel(uebersicht(m), 'stats')).toEqual([
      'Statistiken',
      '1 Ereignis gesamt',
      'urlaub |  | 1',
      'Ältestes: Reise (25.12.2026)',
      'Nächstes: Reise (in 3 Tagen)',
    ]);
  });

  it('zeigt ohne Einträge die vier Leer-Texte', () => {
    const leer = uebersicht({ entries: [] });
    expect(kachel(leer, 'upcoming')).toEqual([
      'Anstehend',
      'Keine anstehenden Ereignisse in den nächsten 30 Tagen',
    ]);
    expect(kachel(leer, 'recent')).toEqual([
      'Kürzlich vergangen',
      'Keine Ereignisse in den letzten 7 Tagen',
    ]);
    expect(kachel(leer, 'milestones')).toEqual([
      'Meilensteine',
      'Keine Meilensteine in den nächsten Jahren',
    ]);
    expect(kachel(leer, 'stats')).toEqual(['Statistiken', 'Keine Ereignisse vorhanden']);
    expect(leer).not.toContain('pev-dash-row');
  });

  it('jede Ereignis-Zeile ist ein Knopf mit dem Index des Eintrags', () => {
    const html = uebersicht();
    expect(html).toContain(
      '<button type="button" class="pev-dash-row" data-ev-cat="geburtstag" data-ev-edit="0">',
    );
    // Ohne Kategorie ohne Farb-Merkmal.
    expect(html).toContain('<button type="button" class="pev-dash-row" data-ev-edit="2">');
    expect(html).not.toContain('data-ev-jump');
  });

  it('schützt Ereignis-Texte und liest eingesetzten Text nicht ein zweites Mal', () => {
    const m = {
      entries: eintraege(['| 2026-12-23 | | <b>Fett</b> & {when} $& | | | | | | |']),
    };
    const html = uebersicht(m);
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b&gt;Fett&lt;/b&gt; &amp; {when} $&amp;');
    expect(kachel(html, 'stats').at(-1)).toBe(
      'Nächstes: &lt;b&gt;Fett&lt;/b&gt; &amp; {when} $&amp; (morgen)',
    );
  });

  it('schreibt Datum und Zahlen in der Schreibweise der Sprache', () => {
    const html = uebersicht(model, { lang: 'en' });
    expect(kachel(html, 'upcoming')[2]).toBe('🎂 | Anna | 36 Jahre | Tue, 12/22 | heute');
    // Tausender-Trennung der Sprache, nicht die deutsche («1.000»).
    expect(kachel(html, 'milestones')).toContain(
      '📌 | Projektstart | 1,000 Tage | 12/23/2026 | morgen',
    );
  });
});

describe('Übersicht: Filter und Schalter 5 (4T-003286, AK2 und AK5)', () => {
  it('rechnet über alle Einträge, auch wenn nur ein Teil sichtbar ist', () => {
    expect(uebersicht(model, { indices: [3] })).toBe(uebersicht(model, { indices: alle }));
    expect(uebersicht(model, { indices: [] })).toBe(uebersicht());
  });

  it('zeigt in der Block-Darstellung die Kacheln', () => {
    const html = renderPerspectiveEventsViewer(`view: dashboard\n${BODY}`, {
      todayIso: HEUTE,
      lang: 'de',
      labels: de,
    });
    expect(html).toContain('data-ev-display="dashboard"');
    expect(html).toContain('pev-dash-cards');
    expect(html).toContain('36 Jahre');
  });

  it('Schalter 5 bringt die bisherige Übersicht über der gefilterten Menge zurück', () => {
    const legacy = { ...EVENTS_LEGACY_VORGABE, dashboard: true };
    const bisher = uebersicht(model, { legacy });
    expect(bisher).not.toContain('pev-dash-card');
    expect(bisher).not.toContain('data-ev-edit');
    expect([...bisher.matchAll(/pev-dash-title">([^<]*)</g)].map((m) => m[1])).toEqual([
      'Anstehende Ereignisse',
      'Meilensteine',
      'Kategorien',
    ]);
    expect(bisher).toContain('data-ev-jump="0"');
    expect(bisher).toContain('<span class="pev-dash-date">2026-12-22</span>');
    // Dort wirkt der Filter.
    const gefiltert = uebersicht(model, { legacy, indices: [3] });
    expect(gefiltert).toContain('data-ev-jump="3"');
    expect(gefiltert).not.toContain('data-ev-jump="0"');
  });

  it('führt alle Texte der Übersicht in der Liste der Export-Texte', () => {
    const schluessel = Object.keys(de).filter((k) => k.startsWith('events.dashboard.'));
    expect(schluessel.length).toBeGreaterThan(20);
    expect(PORTABLE_EVENT_LABEL_KEYS).toEqual(expect.arrayContaining(schluessel));
  });
});
