export const DEFAULT_HABITS = [
  'Spacer',
  'Woda',
  'Ruch / ćwiczenia',
  'Czytanie',
  'Chwila dla siebie',
  'Zdrowy posiłek',
  'Dobry sen'
];

export const MOODS = [
  { id: 'spokojna', label: 'Spokojna', icon: '🌿' },
  { id: 'energia', label: 'Z energią', icon: '✨' },
  { id: 'wdzieczna', label: 'Wdzięczna', icon: '🤍' },
  { id: 'radosna', label: 'Radosna', icon: '☀️' },
  { id: 'zamyslona', label: 'Zamyślona', icon: '🌙' },
  { id: 'zmeczona', label: 'Zmęczona', icon: '🍵' }
];

export const MONTHS_NOM = [
  'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
  'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
];

export const MONTHS_GEN = [
  'stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca',
  'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'
];

export const MONTHS_LOC = [
  'styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu',
  'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'
];

export const WEEKDAYS_PL = [
  'Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'
];

export function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateKey, delta) {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
}

export function formatFullDatePl(dateKey) {
  const d = parseDateKey(dateKey);
  const weekday = WEEKDAYS_PL[d.getDay()];
  return `${weekday}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
}

export function formatShortDatePl(dateKey) {
  const d = parseDateKey(dateKey);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`;
}

export function getRelativeLabel(dateKey, todayKey) {
  if (dateKey === todayKey) return { text: 'Dzisiaj', cls: '' };
  if (dateKey === addDays(todayKey, -1)) return { text: 'Wczoraj', cls: 'past' };
  if (dateKey === addDays(todayKey, 1)) return { text: 'Jutro', cls: 'future' };
  if (dateKey < todayKey) return { text: 'Wspomnienie', cls: 'past' };
  return { text: 'Planowany dzień', cls: 'future' };
}

export function isEntryPopulated(entry) {
  if (!entry || typeof entry !== 'object') return false;
  return Boolean(
    (entry.text && entry.text.trim().length > 0) ||
    (entry.highlight && entry.highlight.trim().length > 0) ||
    entry.mood ||
    (Array.isArray(entry.habits) && entry.habits.length > 0)
  );
}

export function pluralizeDays(n) {
  if (n === 1) return '1 wpis';
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
    return `${n} wpisy`;
  }
  return `${n} wpisów`;
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getPopulatedKeys(entries) {
  return Object.keys(entries || {})
    .filter((k) => isEntryPopulated(entries[k]))
    .sort((a, b) => b.localeCompare(a));
}

export function getPopulatedYears(entries) {
  return [...new Set(getPopulatedKeys(entries).map((k) => Number(k.slice(0, 4))))]
    .sort((a, b) => b - a);
}

export function calculateStreak(entries, todayKey) {
  const set = new Set(getPopulatedKeys(entries));
  let streak = 0;
  let cursor = todayKey;
  if (!set.has(cursor)) {
    cursor = addDays(cursor, -1);
  }
  while (set.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function filterArchiveKeys(entries, { query = '', year = 'all', mood = 'all', habit = 'all' } = {}) {
  const q = query.trim().toLowerCase();
  return getPopulatedKeys(entries).filter((key) => {
    const entry = entries[key];
    if (year !== 'all' && !key.startsWith(String(year))) return false;
    if (mood !== 'all' && entry.mood !== mood) return false;
    if (habit !== 'all' && !(entry.habits || []).includes(habit)) return false;
    if (q) {
      const haystack = [
        entry.text || '',
        entry.highlight || '',
        ...(entry.habits || []),
        formatFullDatePl(key),
        key
      ].join(' ').toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

