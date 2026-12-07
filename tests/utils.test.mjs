import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toDateKey,
  parseDateKey,
  addDays,
  formatFullDatePl,
  formatShortDatePl,
  getRelativeLabel,
  isEntryPopulated,
  pluralizeDays,
  escapeHtml,
  getPopulatedKeys,
  getPopulatedYears,
  calculateStreak,
  filterArchiveKeys
} from '../utils.js';

test('toDateKey and parseDateKey round-trip dates accurately', () => {
  const date = new Date(2026, 11, 7); // 7 Dec 2026
  assert.equal(toDateKey(date), '2026-12-07');

  const parsed = parseDateKey('2026-01-05');
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 0);
  assert.equal(parsed.getDate(), 5);
});

test('addDays handles month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29'); // leap year
});

test('Polish date formatting produces expected strings', () => {
  assert.equal(formatFullDatePl('2026-12-07'), 'Poniedziałek, 7 grudnia');
  assert.equal(formatShortDatePl('2026-12-07'), '7 grudnia 2026');
});

test('getRelativeLabel identifies today, yesterday, tomorrow, past, and future', () => {
  const today = '2026-12-07';
  assert.deepEqual(getRelativeLabel('2026-12-07', today), { text: 'Dzisiaj', cls: '' });
  assert.deepEqual(getRelativeLabel('2026-12-06', today), { text: 'Wczoraj', cls: 'past' });
  assert.deepEqual(getRelativeLabel('2026-12-08', today), { text: 'Jutro', cls: 'future' });
  assert.deepEqual(getRelativeLabel('2025-11-01', today), { text: 'Wspomnienie', cls: 'past' });
  assert.deepEqual(getRelativeLabel('2027-01-15', today), { text: 'Planowany dzień', cls: 'future' });
});

test('isEntryPopulated detects empty vs populated entries', () => {
  assert.equal(isEntryPopulated(null), false);
  assert.equal(isEntryPopulated({}), false);
  assert.equal(isEntryPopulated({ text: '   ', highlight: '', mood: '', habits: [] }), false);
  assert.equal(isEntryPopulated({ text: 'Spacer po parku' }), true);
  assert.equal(isEntryPopulated({ highlight: 'Dobra kawa' }), true);
  assert.equal(isEntryPopulated({ mood: 'spokojna' }), true);
  assert.equal(isEntryPopulated({ habits: ['Woda'] }), true);
});

test('pluralizeDays follows Polish grammar rules', () => {
  assert.equal(pluralizeDays(0), '0 wpisów');
  assert.equal(pluralizeDays(1), '1 wpis');
  assert.equal(pluralizeDays(2), '2 wpisy');
  assert.equal(pluralizeDays(4), '4 wpisy');
  assert.equal(pluralizeDays(5), '5 wpisów');
  assert.equal(pluralizeDays(12), '12 wpisów');
  assert.equal(pluralizeDays(22), '22 wpisy');
});

test('escapeHtml escapes special HTML characters', () => {
  assert.equal(
    escapeHtml('<script>alert("x&y")</script>'),
    '&lt;script&gt;alert(&quot;x&amp;y&quot;)&lt;/script&gt;'
  );
});

test('getPopulatedKeys and getPopulatedYears exclude empty entries and sort descending', () => {
  const entries = {
    '2025-11-22': { text: 'Wpis z 2025' },
    '2024-05-10': { text: '   ', habits: [] }, // empty -> must be excluded
    '2026-12-07': { habits: ['Spacer'] },
    '2026-09-14': { mood: 'radosna' }
  };

  assert.deepEqual(getPopulatedKeys(entries), ['2026-12-07', '2026-09-14', '2025-11-22']);
  assert.deepEqual(getPopulatedYears(entries), [2026, 2025]);
});

test('calculateStreak counts consecutive days ending today or yesterday', () => {
  const entries = {
    '2026-12-07': { text: 'Dzisiaj' },
    '2026-12-06': { text: 'Wczoraj' },
    '2026-12-05': { text: 'Przedwczoraj' },
    '2026-12-03': { text: 'Przerwa wcześniej' }
  };
  assert.equal(calculateStreak(entries, '2026-12-07'), 3);

  // If today is not yet filled, streak ending yesterday still counts
  delete entries['2026-12-07'];
  assert.equal(calculateStreak(entries, '2026-12-07'), 2);

  // If neither today nor yesterday is filled, streak is 0
  assert.equal(calculateStreak({ '2026-12-01': { text: 'Dawno' } }, '2026-12-07'), 0);
});

test('filterArchiveKeys filters by search query, year, mood, and habit', () => {
  const entries = {
    '2026-12-07': {
      text: 'Spokojny spacer w lesie',
      highlight: 'Kawa z przyjaciółką',
      mood: 'spokojna',
      habits: ['Spacer', 'Woda']
    },
    '2025-11-22': {
      text: 'Czytanie książki wieczorem',
      highlight: 'Cisza',
      mood: 'energia',
      habits: ['Czytanie']
    }
  };

  assert.deepEqual(filterArchiveKeys(entries, { query: 'spacer' }), ['2026-12-07']);
  assert.deepEqual(filterArchiveKeys(entries, { query: 'książki' }), ['2025-11-22']);
  assert.deepEqual(filterArchiveKeys(entries, { year: '2025' }), ['2025-11-22']);
  assert.deepEqual(filterArchiveKeys(entries, { mood: 'spokojna' }), ['2026-12-07']);
  assert.deepEqual(filterArchiveKeys(entries, { habit: 'Czytanie' }), ['2025-11-22']);
  assert.deepEqual(filterArchiveKeys(entries, { year: '2026', mood: 'energia' }), []);
});

