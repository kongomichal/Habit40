import {
  auth,
  CloudStore,
  translateAuthError,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut
} from './firebase-client.js';

// =========================================================================
// Constants & Legacy LocalStorage Key (for one-time cloud migration)
// =========================================================================
const LEGACY_STORAGE_KEY = 'habits40_data_v1';

  const DEFAULT_HABITS = [
    'Spacer',
    'Woda',
    'Ruch / ćwiczenia',
    'Czytanie',
    'Chwila dla siebie',
    'Zdrowy posiłek',
    'Dobry sen'
  ];

  const MOODS = [
    { id: 'spokojna', label: 'Spokojna', icon: '🌿' },
    { id: 'energia', label: 'Z energią', icon: '✨' },
    { id: 'wdzieczna', label: 'Wdzięczna', icon: '🤍' },
    { id: 'radosna', label: 'Radosna', icon: '☀️' },
    { id: 'zamyslona', label: 'Zamyślona', icon: '🌙' },
    { id: 'zmeczona', label: 'Zmęczona', icon: '🍵' }
  ];

  const QUOTES = [
    'Nie musisz dziś robić wszystkiego — wystarczy jeden mały krok, który służy Tobie.',
    'Konsekwencja w małych rzeczach buduje spokój na długie lata.',
    'Każdy dzień jest nową, czystą kartką. Zapisz na niej choć jedną dobrą rzecz.',
    'Dbanie o siebie nie jest luksusem — to codzienny fundament dobrej energii.',
    'Doceniaj nawet najdrobniejsze nawyki: szklankę wody, kwadrans spaceru, chwilę ciszy.',
    'Twoje tempo jest właściwe. Najważniejsze, że wracasz do siebie każdego dnia.',
    'Małe, powtarzalne rytuały mają większą moc niż wielkie, jednorazowe postanowienia.',
    'Zatrzymaj się na chwilę i zauważ, jak wiele już dziś dla siebie zrobiłaś.'
  ];

  const MONTHS_NOM = [
    'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
    'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'
  ];

  const MONTHS_GEN = [
    'stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca',
    'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'
  ];

  const MONTHS_LOC = [
    'styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu',
    'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'
  ];

  const WEEKDAYS_PL = [
    'Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'
  ];

  /**
   * LegacyLocalStorage — used only to migrate any entries saved locally
   * before the user created their Firebase cloud account.
   */
  const LegacyLocalStorage = {
    load() {
      try {
        const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return {
          entries: parsed.entries && typeof parsed.entries === 'object' ? parsed.entries : {},
          customHabits: Array.isArray(parsed.customHabits) ? parsed.customHabits : []
        };
      } catch {
        return null;
      }
    },
    clear() {
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
  };

  // =========================================================================
  // Date Utilities
  // =========================================================================
  function toDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function getTodayKey() {
    return toDateKey(new Date());
  }

  function addDays(dateKey, delta) {
    const d = parseDateKey(dateKey);
    d.setDate(d.getDate() + delta);
    return toDateKey(d);
  }

  function formatFullDatePl(dateKey) {
    const d = parseDateKey(dateKey);
    const weekday = WEEKDAYS_PL[d.getDay()];
    return `${weekday}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
  }

  function formatShortDatePl(dateKey) {
    const d = parseDateKey(dateKey);
    return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`;
  }

  function getRelativeLabel(dateKey) {
    const today = getTodayKey();
    if (dateKey === today) return { text: 'Dzisiaj', cls: '' };
    if (dateKey === addDays(today, -1)) return { text: 'Wczoraj', cls: 'past' };
    if (dateKey === addDays(today, 1)) return { text: 'Jutro', cls: 'future' };
    if (dateKey < today) return { text: 'Wspomnienie', cls: 'past' };
    return { text: 'Planowany dzień', cls: 'future' };
  }

  function isEntryPopulated(entry) {
    if (!entry) return false;
    return Boolean(
      (entry.text && entry.text.trim().length > 0) ||
      (entry.highlight && entry.highlight.trim().length > 0) ||
      entry.mood ||
      (Array.isArray(entry.habits) && entry.habits.length > 0)
    );
  }

  function pluralizeDays(n) {
    if (n === 1) return '1 wpis';
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
      return `${n} wpisy`;
    }
    return `${n} wpisów`;
  }

  // =========================================================================
  // App State
  // =========================================================================
  const data = {
    entries: {},
    customHabits: [...DEFAULT_HABITS]
  };
  const todayDate = new Date();

  const state = {
    currentUser: null,
    authMode: 'login',
    activeView: 'day',
    selectedDate: getTodayKey(),
    miniCalYear: todayDate.getFullYear(),
    miniCalMonth: todayDate.getMonth(),
    monthViewYear: todayDate.getFullYear(),
    monthViewMonth: todayDate.getMonth(),
    yearViewYear: todayDate.getFullYear(),
    collapsedYears: new Set(),
    archiveEditMode: false
  };

  let autosaveTimer = null;
  let toastTimer = null;

  // =========================================================================
  // DOM References
  // =========================================================================
  const els = {
    // Auth & App Shell
    authLoadingScreen: document.getElementById('auth-loading-screen'),
    authScreen: document.getElementById('auth-screen'),
    appShell: document.getElementById('app-shell'),
    authTabs: document.getElementById('auth-tabs'),
    authTabBtns: document.querySelectorAll('.auth-tab'),
    authForm: document.getElementById('auth-form'),
    authEmail: document.getElementById('auth-email'),
    authPasswordWrap: document.getElementById('auth-password-wrap'),
    authPassword: document.getElementById('auth-password'),
    authPasswordConfirmWrap: document.getElementById('auth-password-confirm-wrap'),
    authPasswordConfirm: document.getElementById('auth-password-confirm'),
    authMessage: document.getElementById('auth-message'),
    authSubmitBtn: document.getElementById('auth-submit-btn'),
    authForgotBtn: document.getElementById('auth-forgot-btn'),
    authBackLoginBtn: document.getElementById('auth-back-login-btn'),
    accountAvatar: document.getElementById('account-avatar'),
    accountEmail: document.getElementById('account-email'),
    accountSyncStatus: document.getElementById('account-sync-status'),
    logoutBtn: document.getElementById('logout-btn'),

    sidebar: document.getElementById('sidebar'),
    sidebarBackdrop: document.getElementById('sidebar-backdrop'),
    sidebarCloseBtn: document.getElementById('sidebar-close-btn'),
    mobileMenuBtn: document.getElementById('mobile-menu-btn'),
    mobileTodayBtn: document.getElementById('mobile-today-btn'),
    navItems: document.querySelectorAll('.nav-item'),
    mobileNavItems: document.querySelectorAll('.mobile-nav-item'),
    views: {
      day: document.getElementById('view-day'),
      month: document.getElementById('view-month'),
      year: document.getElementById('view-year'),
      archive: document.getElementById('view-archive')
    },

    // Mini calendar
    miniPrevMonth: document.getElementById('mini-prev-month'),
    miniNextMonth: document.getElementById('mini-next-month'),
    miniCalTitle: document.getElementById('mini-cal-title'),
    miniCalGrid: document.getElementById('mini-cal-grid'),

    // Stats
    statMonthCount: document.getElementById('stat-month-count'),
    statStreak: document.getElementById('stat-streak'),
    statTotalCount: document.getElementById('stat-total-count'),

    // Day view
    prevDayBtn: document.getElementById('prev-day-btn'),
    nextDayBtn: document.getElementById('next-day-btn'),
    dayRelativeBadge: document.getElementById('day-relative-badge'),
    dayYearTag: document.getElementById('day-year-tag'),
    dayFullDate: document.getElementById('day-full-date'),
    jumpDateInput: document.getElementById('jump-date-input'),
    backToTodayBtn: document.getElementById('back-to-today-btn'),
    dailyQuote: document.getElementById('daily-quote'),
    entryText: document.getElementById('entry-text'),
    entryHighlight: document.getElementById('entry-highlight'),
    saveStatus: document.getElementById('save-status'),
    moodSelector: document.getElementById('mood-selector'),
    habitChips: document.getElementById('habit-chips'),
    toggleAddHabitBtn: document.getElementById('toggle-add-habit-btn'),
    addHabitForm: document.getElementById('add-habit-form'),
    newHabitInput: document.getElementById('new-habit-input'),
    cancelAddHabitBtn: document.getElementById('cancel-add-habit-btn'),
    wordCount: document.getElementById('word-count'),
    deleteEntryBtn: document.getElementById('delete-entry-btn'),
    saveEntryBtn: document.getElementById('save-entry-btn'),
    recentCards: document.getElementById('recent-cards'),
    seeAllArchiveBtn: document.getElementById('see-all-archive-btn'),

    // Month view
    monthViewTitle: document.getElementById('month-view-title'),
    monthPrevBtn: document.getElementById('month-prev-btn'),
    monthNextBtn: document.getElementById('month-next-btn'),
    monthSelect: document.getElementById('month-select'),
    monthYearSelect: document.getElementById('month-year-select'),
    monthTodayBtn: document.getElementById('month-today-btn'),
    monthSummaryBar: document.getElementById('month-summary-bar'),
    monthGrid: document.getElementById('month-grid'),

    // Year view
    yearViewTitle: document.getElementById('year-view-title'),
    yearPrevBtn: document.getElementById('year-prev-btn'),
    yearNextBtn: document.getElementById('year-next-btn'),
    yearSelect: document.getElementById('year-select'),
    yearPillsRow: document.getElementById('year-pills-row'),
    yearStatsBar: document.getElementById('year-stats-bar'),
    yearMonthsGrid: document.getElementById('year-months-grid'),

    // Archive view
    archiveEditBtn: document.getElementById('archive-edit-btn'),
    archiveEditBtnLabel: document.getElementById('archive-edit-btn-label'),
    archiveEditBanner: document.getElementById('archive-edit-banner'),
    archiveSearch: document.getElementById('archive-search'),
    archiveYearFilter: document.getElementById('archive-year-filter'),
    archiveMoodFilter: document.getElementById('archive-mood-filter'),
    archiveHabitFilter: document.getElementById('archive-habit-filter'),
    archiveTree: document.getElementById('archive-tree'),

    // Modal & Toast
    openBackupBtn: document.getElementById('open-backup-btn'),
    backupModal: document.getElementById('backup-modal'),
    closeBackupModal: document.getElementById('close-backup-modal'),
    exportDataBtn: document.getElementById('export-data-btn'),
    importDataInput: document.getElementById('import-data-input'),
    loadDemoBtn: document.getElementById('load-demo-btn'),
    clearAllBtn: document.getElementById('clear-all-btn'),
    toast: document.getElementById('toast')
  };

  // =========================================================================
  // Helpers & Toast
  // =========================================================================
  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('show');
    }, 2800);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getPopulatedKeys() {
    return Object.keys(data.entries)
      .filter((k) => isEntryPopulated(data.entries[k]))
      .sort((a, b) => b.localeCompare(a));
  }

  function getAvailableYears() {
    const years = new Set([new Date().getFullYear()]);
    getPopulatedKeys().forEach((k) => years.add(Number(k.slice(0, 4))));
    const minYear = Math.min(...years, new Date().getFullYear() - 2);
    const maxYear = Math.max(...years, new Date().getFullYear() + 1);
    const list = [];
    for (let y = maxYear; y >= minYear; y--) list.push(y);
    return list;
  }

  function getMoodById(id) {
    return MOODS.find((m) => m.id === id) || null;
  }

  // =========================================================================
  // Cloud Sync Helpers
  // =========================================================================
  function setSyncStatus(mode) {
    if (!els.accountSyncStatus) return;
    els.accountSyncStatus.classList.remove('syncing', 'error');
    if (mode === 'syncing') {
      els.accountSyncStatus.textContent = '● Zapisywanie...';
      els.accountSyncStatus.classList.add('syncing');
    } else if (mode === 'error') {
      els.accountSyncStatus.textContent = '● Błąd synchronizacji';
      els.accountSyncStatus.classList.add('error');
    } else {
      els.accountSyncStatus.textContent = '● Chmura aktywna';
    }
  }

  async function syncSaveEntry(dateKey, entry) {
    if (!state.currentUser) return;
    setSyncStatus('syncing');
    try {
      await CloudStore.saveEntry(state.currentUser.uid, dateKey, entry);
      setSyncStatus('ok');
    } catch (err) {
      console.error('Błąd zapisu wpisu w chmurze:', err);
      setSyncStatus('error');
      showToast('Nie udało się zsynchronizować wpisu z chmurą.');
    }
  }

  async function syncDeleteEntry(dateKey) {
    if (!state.currentUser) return;
    setSyncStatus('syncing');
    try {
      await CloudStore.deleteEntry(state.currentUser.uid, dateKey);
      setSyncStatus('ok');
    } catch (err) {
      console.error('Błąd usuwania wpisu w chmurze:', err);
      setSyncStatus('error');
      showToast('Nie udało się usunąć wpisu z chmury.');
    }
  }

  async function syncSaveHabits() {
    if (!state.currentUser) return;
    setSyncStatus('syncing');
    try {
      await CloudStore.saveCustomHabits(state.currentUser.uid, data.customHabits);
      setSyncStatus('ok');
    } catch (err) {
      console.error('Błąd zapisu nawyków w chmurze:', err);
      setSyncStatus('error');
    }
  }

  // =========================================================================
  // Navigation & View Switching
  // =========================================================================
  function syncBodyScrollLock() {
    const sidebarOpen = els.sidebar.classList.contains('open');
    const modalOpen = !els.backupModal.classList.contains('hidden');
    document.body.classList.toggle('no-scroll', sidebarOpen || modalOpen);
  }

  function closeMobileSidebar() {
    els.sidebar.classList.remove('open');
    els.sidebarBackdrop.classList.remove('open');
    syncBodyScrollLock();
  }

  function switchView(viewName) {
    if (viewName !== 'archive' && state.archiveEditMode) {
      state.archiveEditMode = false;
    }
    state.activeView = viewName;
    els.navItems.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    els.mobileNavItems.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    Object.entries(els.views).forEach(([name, el]) => {
      el.classList.toggle('active', name === viewName);
    });
    closeMobileSidebar();
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (viewName === 'day') renderDayView();
    if (viewName === 'month') renderMonthView();
    if (viewName === 'year') renderYearView();
    if (viewName === 'archive') renderArchiveView();
  }

  function openDay(dateKey) {
    state.selectedDate = dateKey;
    const d = parseDateKey(dateKey);
    state.miniCalYear = d.getFullYear();
    state.miniCalMonth = d.getMonth();
    state.monthViewYear = d.getFullYear();
    state.monthViewMonth = d.getMonth();
    state.yearViewYear = d.getFullYear();
    switchView('day');
    renderMiniCalendar();
  }

  // =========================================================================
  // Stats & Mini Calendar
  // =========================================================================
  function renderStats() {
    const populated = getPopulatedKeys();
    const today = new Date();
    const currentMonthPrefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const monthCount = populated.filter((k) => k.startsWith(currentMonthPrefix)).length;

    // Calculate streak ending today or yesterday
    const set = new Set(populated);
    let streak = 0;
    let cursor = getTodayKey();
    if (!set.has(cursor)) {
      cursor = addDays(cursor, -1);
    }
    while (set.has(cursor)) {
      streak++;
      cursor = addDays(cursor, -1);
    }

    els.statMonthCount.textContent = monthCount;
    els.statStreak.textContent = streak;
    els.statTotalCount.textContent = populated.length;
  }

  function renderMiniCalendar() {
    const y = state.miniCalYear;
    const m = state.miniCalMonth;
    els.miniCalTitle.textContent = `${MONTHS_NOM[m]} ${y}`;

    const firstDay = new Date(y, m, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const prevMonthDays = new Date(y, m, 0).getDate();
    const todayKey = getTodayKey();

    let html = '';

    // Previous month trailing days
    for (let i = startOffset - 1; i >= 0; i--) {
      const dayNum = prevMonthDays - i;
      const d = new Date(y, m - 1, dayNum);
      const key = toDateKey(d);
      const hasEntry = isEntryPopulated(data.entries[key]);
      html += `<button class="mini-day other-month ${hasEntry ? 'has-entry' : ''}" data-date="${key}">${dayNum}</button>`;
    }

    // Current month days
    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const classes = ['mini-day'];
      if (key === todayKey) classes.push('today');
      if (key === state.selectedDate) classes.push('selected');
      if (isEntryPopulated(data.entries[key])) classes.push('has-entry');
      html += `<button class="${classes.join(' ')}" data-date="${key}">${dayNum}</button>`;
    }

    // Next month leading days
    const totalCells = startOffset + daysInMonth;
    const remaining = (7 - (totalCells % 7)) % 7;
    for (let dayNum = 1; dayNum <= remaining; dayNum++) {
      const d = new Date(y, m + 1, dayNum);
      const key = toDateKey(d);
      const hasEntry = isEntryPopulated(data.entries[key]);
      html += `<button class="mini-day other-month ${hasEntry ? 'has-entry' : ''}" data-date="${key}">${dayNum}</button>`;
    }

    els.miniCalGrid.innerHTML = html;
  }

  // =========================================================================
  // VIEW 1: DAY VIEW
  // =========================================================================
  function getCurrentEntry() {
    return data.entries[state.selectedDate] || {
      text: '',
      highlight: '',
      mood: '',
      habits: [],
      updatedAt: null
    };
  }

  function updateWordCount(text) {
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const label = words === 1 ? 'słowo' : (words % 10 >= 2 && words % 10 <= 4 && !(words % 100 >= 12 && words % 100 <= 14) ? 'słowa' : 'słów');
    els.wordCount.textContent = `${words} ${label}`;
  }

  function renderDayView() {
    const key = state.selectedDate;
    const d = parseDateKey(key);
    const rel = getRelativeLabel(key);

    els.dayRelativeBadge.textContent = rel.text;
    els.dayRelativeBadge.className = `day-badge ${rel.cls}`.trim();
    els.dayYearTag.textContent = d.getFullYear();
    els.dayFullDate.textContent = formatFullDatePl(key);
    els.jumpDateInput.value = key;
    els.backToTodayBtn.classList.toggle('hidden', key === getTodayKey());

    // Deterministic gentle quote for the date
    const quoteIdx = (d.getFullYear() * 366 + d.getMonth() * 31 + d.getDate()) % QUOTES.length;
    els.dailyQuote.textContent = `„${QUOTES[quoteIdx]}”`;

    const entry = getCurrentEntry();
    els.entryText.value = entry.text || '';
    els.entryHighlight.value = entry.highlight || '';
    updateWordCount(els.entryText.value);

    const populated = isEntryPopulated(entry);
    els.deleteEntryBtn.classList.toggle('hidden', !populated);

    if (entry.updatedAt && populated) {
      const updated = new Date(entry.updatedAt);
      const hh = String(updated.getHours()).padStart(2, '0');
      const mm = String(updated.getMinutes()).padStart(2, '0');
      els.saveStatus.textContent = `Zapisano o ${hh}:${mm}`;
      els.saveStatus.className = 'save-status saved';
    } else {
      els.saveStatus.textContent = 'Nowa kartka dnia';
      els.saveStatus.className = 'save-status';
    }

    renderMoodSelector(entry.mood || '');
    renderHabitChips(entry.habits || []);
    renderRecentCards();
    renderMiniCalendar();
    renderStats();
  }

  function renderMoodSelector(selectedMood) {
    els.moodSelector.innerHTML = MOODS.map((m) => `
      <button type="button" class="mood-pill ${selectedMood === m.id ? 'active' : ''}" data-mood="${m.id}">
        <span>${m.icon}</span>
        <span>${m.label}</span>
      </button>
    `).join('');
  }

  function renderHabitChips(selectedHabits) {
    const activeSet = new Set(selectedHabits);
    // Include any habits from the entry even if not in customHabits
    const allHabits = [...data.customHabits];
    selectedHabits.forEach((h) => {
      if (!allHabits.includes(h)) allHabits.push(h);
    });

    els.habitChips.innerHTML = allHabits.map((habit) => {
      const isActive = activeSet.has(habit);
      return `
        <button type="button" class="habit-chip ${isActive ? 'active' : ''}" data-habit="${escapeHtml(habit)}">
          <span class="chip-check">${isActive ? '✓' : ''}</span>
          <span>${escapeHtml(habit)}</span>
        </button>
      `;
    }).join('');
  }

  function persistCurrentEntry(showNotification = false) {
    const key = state.selectedDate;
    const prev = getCurrentEntry();
    const next = {
      text: els.entryText.value,
      highlight: els.entryHighlight.value.trim(),
      mood: prev.mood || '',
      habits: Array.isArray(prev.habits) ? prev.habits : [],
      updatedAt: new Date().toISOString()
    };

    if (isEntryPopulated(next)) {
      data.entries[key] = next;
      els.deleteEntryBtn.classList.remove('hidden');
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      els.saveStatus.textContent = `Zapisano o ${hh}:${mm}`;
      els.saveStatus.className = 'save-status saved';
      syncSaveEntry(key, next);
    } else {
      delete data.entries[key];
      els.deleteEntryBtn.classList.add('hidden');
      els.saveStatus.textContent = 'Nowa kartka dnia';
      els.saveStatus.className = 'save-status';
      syncDeleteEntry(key);
    }

    renderStats();
    renderMiniCalendar();
    renderRecentCards();

    if (showNotification) {
      showToast('Wpis został zapisany w chmurze');
    }
  }

  function scheduleAutosave() {
    els.saveStatus.textContent = 'Zapisywanie...';
    els.saveStatus.className = 'save-status';
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      persistCurrentEntry(false);
    }, 500);
  }

  function renderRecentCards() {
    const keys = getPopulatedKeys().filter((k) => k !== state.selectedDate).slice(0, 6);
    if (keys.length === 0) {
      els.recentCards.innerHTML = `
        <div class="empty-state-soft" style="grid-column: 1 / -1;">
          <p>Tutaj pojawią się Twoje ostatnie zapisane dni, abyś mogła łatwo do nich wracać.</p>
          <button type="button" class="btn-outline-sm" id="quick-load-demo-btn">Załaduj przykładowe wpisy</button>
        </div>
      `;
      const btn = document.getElementById('quick-load-demo-btn');
      if (btn) btn.addEventListener('click', loadDemoEntries);
      return;
    }

    els.recentCards.innerHTML = keys.map((k) => {
      const entry = data.entries[k];
      const mood = getMoodById(entry.mood);
      const snippet = entry.text && entry.text.trim()
        ? entry.text.trim()
        : (entry.highlight || 'Zaznaczone nawyki dnia');
      const habitsMeta = entry.habits && entry.habits.length > 0
        ? `${entry.habits.length} ${entry.habits.length === 1 ? 'nawyk' : (entry.habits.length < 5 ? 'nawyki' : 'nawyków')}`
        : '';

      return `
        <button type="button" class="recent-card" data-open-date="${k}">
          <div class="recent-card-date">
            <span>${formatShortDatePl(k)}</span>
            ${mood ? `<span title="${mood.label}">${mood.icon}</span>` : ''}
          </div>
          <p class="recent-card-snippet">${escapeHtml(snippet)}</p>
          ${habitsMeta ? `<span class="recent-card-meta">${habitsMeta}</span>` : ''}
        </button>
      `;
    }).join('');
  }

  // =========================================================================
  // VIEW 2: MONTH VIEW
  // =========================================================================
  function renderMonthView() {
    const y = state.monthViewYear;
    const m = state.monthViewMonth;

    els.monthViewTitle.textContent = `${MONTHS_NOM[m]} ${y}`;

    // Populate dropdowns
    els.monthSelect.innerHTML = MONTHS_NOM.map((name, idx) =>
      `<option value="${idx}" ${idx === m ? 'selected' : ''}>${name}</option>`
    ).join('');

    const years = getAvailableYears();
    if (!years.includes(y)) years.push(y);
    years.sort((a, b) => b - a);
    els.monthYearSelect.innerHTML = years.map((yr) =>
      `<option value="${yr}" ${yr === y ? 'selected' : ''}>${yr}</option>`
    ).join('');

    const firstDay = new Date(y, m, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const prevMonthDays = new Date(y, m, 0).getDate();
    const todayKey = getTodayKey();

    let filledInMonth = 0;
    let totalHabitsInMonth = 0;
    let html = '';

    for (let i = startOffset - 1; i >= 0; i--) {
      const dayNum = prevMonthDays - i;
      const d = new Date(y, m - 1, dayNum);
      const key = toDateKey(d);
      html += buildMonthCell(key, dayNum, true, todayKey);
    }

    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      const entry = data.entries[key];
      if (isEntryPopulated(entry)) {
        filledInMonth++;
        totalHabitsInMonth += (entry.habits ? entry.habits.length : 0);
      }
      html += buildMonthCell(key, dayNum, false, todayKey);
    }

    const totalCells = startOffset + daysInMonth;
    const remaining = (7 - (totalCells % 7)) % 7;
    for (let dayNum = 1; dayNum <= remaining; dayNum++) {
      const d = new Date(y, m + 1, dayNum);
      const key = toDateKey(d);
      html += buildMonthCell(key, dayNum, true, todayKey);
    }

    els.monthGrid.innerHTML = html;

    els.monthSummaryBar.innerHTML = `
      <span class="summary-chip">Zapisane dni w ${MONTHS_LOC[m]}: <strong>${filledInMonth} / ${daysInMonth}</strong></span>
      <span class="summary-chip">Zrealizowane nawyki: <strong>${totalHabitsInMonth}</strong></span>
      <span class="summary-chip">Kliknij dowolny dzień, aby otworzyć jego kartkę</span>
    `;
  }

  function buildMonthCell(key, dayNum, isOtherMonth, todayKey) {
    const entry = data.entries[key];
    const hasEntry = isEntryPopulated(entry);
    const classes = ['month-cell'];
    if (isOtherMonth) classes.push('other-month');
    if (hasEntry) classes.push('has-entry');
    if (key === todayKey) classes.push('today');

    const mood = hasEntry ? getMoodById(entry.mood) : null;
    const snippet = hasEntry
      ? (entry.text && entry.text.trim() ? entry.text.trim() : (entry.highlight || ''))
      : '';
    const habitsCount = hasEntry && entry.habits ? entry.habits.length : 0;

    return `
      <button type="button" class="${classes.join(' ')}" data-open-date="${key}">
        <div class="month-cell-top">
          <span class="month-day-num">${dayNum}</span>
          ${mood ? `<span class="month-mood-dot" title="${mood.label}">${mood.icon}</span>` : ''}
        </div>
        ${snippet ? `<div class="month-snippet">${escapeHtml(snippet)}</div>` : ''}
        ${habitsCount > 0 ? `<div class="month-habits-count">● ${habitsCount} ${habitsCount === 1 ? 'nawyk' : (habitsCount < 5 ? 'nawyki' : 'nawyków')}</div>` : ''}
      </button>
    `;
  }

  // =========================================================================
  // VIEW 3: YEAR VIEW
  // =========================================================================
  function getPopulatedYears() {
    return [...new Set(getPopulatedKeys().map((k) => Number(k.slice(0, 4))))]
      .sort((a, b) => b - a);
  }

  function renderYearView() {
    const years = getPopulatedYears();
    const controlsWrap = els.yearSelect.closest('.view-controls');

    if (years.length === 0) {
      els.yearViewTitle.textContent = 'Przegląd roczny';
      if (controlsWrap) controlsWrap.classList.add('hidden');
      els.yearPillsRow.innerHTML = '';
      els.yearStatsBar.innerHTML = '';
      els.yearMonthsGrid.innerHTML = `
        <div class="empty-state-soft" style="grid-column: 1 / -1;">
          <p>Nie masz jeszcze żadnych zapisanych dni. Gdy dodasz pierwszy wpis, pojawi się tutaj podsumowanie roku i aktywnych miesięcy.</p>
          <button type="button" class="btn-outline-sm" id="year-go-today-btn">Przejdź do dzisiejszej kartki</button>
        </div>
      `;
      const btn = document.getElementById('year-go-today-btn');
      if (btn) btn.addEventListener('click', () => openDay(getTodayKey()));
      return;
    }

    if (controlsWrap) controlsWrap.classList.remove('hidden');

    if (!years.includes(state.yearViewYear)) {
      state.yearViewYear = years[0];
    }
    const y = state.yearViewYear;
    const currentIdx = years.indexOf(y);

    els.yearViewTitle.textContent = `Rok ${y}`;

    els.yearPrevBtn.disabled = currentIdx >= years.length - 1;
    els.yearNextBtn.disabled = currentIdx <= 0;
    els.yearPrevBtn.style.opacity = els.yearPrevBtn.disabled ? '0.35' : '';
    els.yearNextBtn.style.opacity = els.yearNextBtn.disabled ? '0.35' : '';

    els.yearSelect.innerHTML = years.map((yr) =>
      `<option value="${yr}" ${yr === y ? 'selected' : ''}>${yr}</option>`
    ).join('');

    els.yearPillsRow.innerHTML = years.map((yr) => `
      <button type="button" class="year-pill ${yr === y ? 'active' : ''}" data-select-year="${yr}">${yr}</button>
    `).join('');

    const yearEntries = getPopulatedKeys().filter((k) => k.startsWith(`${y}-`));
    const habitCounts = {};
    yearEntries.forEach((k) => {
      (data.entries[k].habits || []).forEach((h) => {
        habitCounts[h] = (habitCounts[h] || 0) + 1;
      });
    });
    const topHabit = Object.entries(habitCounts).sort((a, b) => b[1] - a[1])[0];

    els.yearStatsBar.innerHTML = `
      <span class="summary-chip">Zapisane dni w ${y}: <strong>${yearEntries.length}</strong></span>
      ${topHabit ? `<span class="summary-chip">Najczęstszy nawyk: <strong>${escapeHtml(topHabit[0])} (${topHabit[1]}×)</strong></span>` : ''}
      <span class="summary-chip">Kliknij miesiąc, aby zobaczyć jego dni</span>
    `;

    const todayKey = getTodayKey();
    let gridHtml = '';

    for (let m = 0; m < 12; m++) {
      const firstDay = new Date(y, m, 1);
      const startOffset = (firstDay.getDay() + 6) % 7;
      const daysInMonth = new Date(y, m + 1, 0).getDate();

      let count = 0;
      let dotsHtml = '';
      for (let i = 0; i < startOffset; i++) {
        dotsHtml += '<span class="year-day-dot empty"></span>';
      }
      for (let d = 1; d <= daysInMonth; d++) {
        const key = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const filled = isEntryPopulated(data.entries[key]);
        if (filled) count++;
        const dotClasses = ['year-day-dot'];
        if (filled) dotClasses.push('filled');
        if (key === todayKey) dotClasses.push('today');
        dotsHtml += `<span class="${dotClasses.join(' ')}" title="${d} ${MONTHS_GEN[m]} ${y}"></span>`;
      }

      if (count === 0) continue;

      gridHtml += `
        <button type="button" class="year-month-card" data-open-month="${y}-${m}">
          <div class="year-month-header">
            <span class="year-month-name">${MONTHS_NOM[m]}</span>
            <span class="year-month-count has-some">${pluralizeDays(count)}</span>
          </div>
          <div class="year-dot-matrix">${dotsHtml}</div>
        </button>
      `;
    }

    els.yearMonthsGrid.innerHTML = gridHtml;
  }

  // =========================================================================
  // VIEW 4: ARCHIVE VIEW (Years -> Months -> Days)
  // =========================================================================
  function populateArchiveFilters() {
    const keys = getPopulatedKeys();
    const years = [...new Set(keys.map((k) => k.slice(0, 4)))].sort((a, b) => b.localeCompare(a));

    const prevYear = els.archiveYearFilter.value;
    els.archiveYearFilter.innerHTML = '<option value="all">Wszystkie lata</option>' +
      years.map((y) => `<option value="${y}">${y}</option>`).join('');
    if (years.includes(prevYear)) els.archiveYearFilter.value = prevYear;

    const prevMood = els.archiveMoodFilter.value;
    els.archiveMoodFilter.innerHTML = '<option value="all">Każdy nastrój</option>' +
      MOODS.map((m) => `<option value="${m.id}">${m.icon} ${m.label}</option>`).join('');
    if (prevMood) els.archiveMoodFilter.value = prevMood;

    const prevHabit = els.archiveHabitFilter.value;
    const allHabits = new Set(data.customHabits);
    keys.forEach((k) => (data.entries[k].habits || []).forEach((h) => allHabits.add(h)));
    els.archiveHabitFilter.innerHTML = '<option value="all">Każdy nawyk</option>' +
      [...allHabits].map((h) => `<option value="${escapeHtml(h)}">${escapeHtml(h)}</option>`).join('');
    if (prevHabit) els.archiveHabitFilter.value = prevHabit;
  }

  function updateArchiveEditUI(hasAnyEntries) {
    if (!hasAnyEntries && state.archiveEditMode) {
      state.archiveEditMode = false;
    }
    els.archiveEditBtn.classList.toggle('hidden', !hasAnyEntries);
    els.archiveEditBtn.classList.toggle('active', state.archiveEditMode);
    els.archiveEditBtn.setAttribute('aria-pressed', String(state.archiveEditMode));
    els.archiveEditBtnLabel.textContent = state.archiveEditMode ? 'Gotowe' : 'Edytuj';
    els.archiveEditBanner.classList.toggle('hidden', !state.archiveEditMode);
  }

  function renderArchiveView() {
    populateArchiveFilters();

    const allPopulated = getPopulatedKeys();
    updateArchiveEditUI(allPopulated.length > 0);

    const query = els.archiveSearch.value.trim().toLowerCase();
    const yearFilter = els.archiveYearFilter.value;
    const moodFilter = els.archiveMoodFilter.value;
    const habitFilter = els.archiveHabitFilter.value;

    const keys = allPopulated.filter((key) => {
      const entry = data.entries[key];
      if (yearFilter !== 'all' && !key.startsWith(yearFilter)) return false;
      if (moodFilter !== 'all' && entry.mood !== moodFilter) return false;
      if (habitFilter !== 'all' && !(entry.habits || []).includes(habitFilter)) return false;
      if (query) {
        const haystack = [
          entry.text || '',
          entry.highlight || '',
          ...(entry.habits || []),
          formatFullDatePl(key),
          key
        ].join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    if (keys.length === 0) {
      els.archiveTree.innerHTML = `
        <div class="empty-state-soft">
          <p>Brak wpisów spełniających wybrane kryteria.</p>
          <button type="button" class="btn-outline-sm" id="archive-go-today-btn">Przejdź do dzisiejszej kartki</button>
        </div>
      `;
      const btn = document.getElementById('archive-go-today-btn');
      if (btn) btn.addEventListener('click', () => openDay(getTodayKey()));
      return;
    }

    // Group hierarchically: Year -> Month -> Days
    const grouped = new Map();
    keys.forEach((key) => {
      const y = key.slice(0, 4);
      const mIdx = Number(key.slice(5, 7)) - 1;
      if (!grouped.has(y)) grouped.set(y, new Map());
      const yearMap = grouped.get(y);
      if (!yearMap.has(mIdx)) yearMap.set(mIdx, []);
      yearMap.get(mIdx).push(key);
    });

    let html = '';
    grouped.forEach((monthsMap, year) => {
      let yearTotal = 0;
      monthsMap.forEach((arr) => { yearTotal += arr.length; });
      const isCollapsed = state.collapsedYears.has(year);

      let monthsHtml = '';
      monthsMap.forEach((dayKeys, mIdx) => {
        const daysHtml = dayKeys.map((key) => {
          const entry = data.entries[key];
          const mood = getMoodById(entry.mood);
          const habits = entry.habits || [];
          return `
            <article class="archive-day-card ${state.archiveEditMode ? 'edit-mode' : ''}">
              <div class="archive-day-top">
                <span class="archive-day-date">${formatFullDatePl(key)}</span>
                <div class="archive-day-actions">
                  ${state.archiveEditMode ? `
                    <button type="button" class="btn-danger-sm" data-delete-date="${key}" aria-label="Usuń dzień ${formatShortDatePl(key)}">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
                        <path d="M10 11v6"></path>
                        <path d="M14 11v6"></path>
                        <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
                      </svg>
                      <span>Usuń</span>
                    </button>
                  ` : `
                    <button type="button" class="btn-outline-sm" data-open-date="${key}">Otwórz dzień</button>
                  `}
                </div>
              </div>
              ${entry.text && entry.text.trim() ? `<p class="archive-day-text">${escapeHtml(entry.text.trim())}</p>` : ''}
              ${entry.highlight ? `<p class="archive-day-highlight">✨ ${escapeHtml(entry.highlight)}</p>` : ''}
              ${(mood || habits.length > 0) ? `
                <div class="archive-day-tags">
                  ${mood ? `<span class="mini-tag mood">${mood.icon} ${mood.label}</span>` : ''}
                  ${habits.map((h) => `<span class="mini-tag">✓ ${escapeHtml(h)}</span>`).join('')}
                </div>
              ` : ''}
            </article>
          `;
        }).join('');

        monthsHtml += `
          <div class="archive-month-group">
            <div class="archive-month-header">
              <span class="archive-month-title">${MONTHS_NOM[mIdx]} ${year}</span>
              <span class="muted-sm">${pluralizeDays(dayKeys.length)}</span>
            </div>
            <div class="archive-day-list">${daysHtml}</div>
          </div>
        `;
      });

      html += `
        <section class="archive-year-group">
          <button type="button" class="archive-year-toggle" data-toggle-year="${year}">
            <span class="archive-year-title">${year}</span>
            <span class="archive-count-badge">${pluralizeDays(yearTotal)} ${isCollapsed ? '▾' : '▴'}</span>
          </button>
          <div class="archive-year-body ${isCollapsed ? 'hidden' : ''}">
            ${monthsHtml}
          </div>
        </section>
      `;
    });

    els.archiveTree.innerHTML = html;
  }

  // =========================================================================
  // Backup, Import, Demo Data
  // =========================================================================
  function exportBackup() {
    const payload = {
      app: 'Habits40',
      version: 1,
      exportedAt: new Date().toISOString(),
      customHabits: data.customHabits,
      entries: data.entries
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `habits40-kopia-${getTodayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Pobrano kopię zapasową');
  }

  function importBackup(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || typeof parsed.entries !== 'object') {
          throw new Error('Nieprawidłowy format pliku');
        }
        const importedEntries = {};
        Object.entries(parsed.entries).forEach(([k, v]) => {
          if (isEntryPopulated(v)) {
            data.entries[k] = v;
            importedEntries[k] = v;
          }
        });
        if (Array.isArray(parsed.customHabits)) {
          parsed.customHabits.forEach((h) => {
            if (!data.customHabits.includes(h)) data.customHabits.push(h);
          });
        }
        if (state.currentUser) {
          setSyncStatus('syncing');
          await CloudStore.saveMany(state.currentUser.uid, importedEntries, data.customHabits);
          setSyncStatus('ok');
        }
        closeModal();
        refreshAll();
        showToast('Pomyślnie wczytano i zsynchronizowano kopię zapasową');
      } catch (err) {
        console.error('Błąd importu:', err);
        setSyncStatus('error');
        showToast('Nie udało się wczytać pliku — sprawdź format JSON.');
      }
    };
    reader.readAsText(file);
  }

  async function loadDemoEntries() {
    const today = getTodayKey();
    const samples = [
      {
        key: addDays(today, -1),
        text: 'Poranny 30-minutowy spacer po parku zanim miasto się obudziło. Wypiłam dużo wody z cytryną, ugotowałam rozgrzewającą zupę krem z dyni i wieczorem przeczytałam dwa rozdziały książki przy herbacie.',
        highlight: 'Spokojny wieczór bez telefonu na godzinę przed snem.',
        mood: 'spokojna',
        habits: ['Spacer', 'Woda', 'Czytanie', 'Zdrowy posiłek']
      },
      {
        key: addDays(today, -3),
        text: 'Krótka joga na kręgosłup (20 minut) — plecy od razu poczuły ulgę. Zrobiłam porządek w notatkach i znalazłam chwilę na rozmowę z przyjaciółką.',
        highlight: 'Długa, serdeczna rozmowa z Kasią.',
        mood: 'wdzieczna',
        habits: ['Ruch / ćwiczenia', 'Woda', 'Chwila dla siebie']
      },
      {
        key: addDays(today, -18),
        text: 'Dzień był intensywny, ale udało mi się wyjść na krótki marsz po południu i pójść spać przed 23:00. Małe kroki naprawdę robią różnicę.',
        highlight: 'Wcześniejsze położenie się spać.',
        mood: 'zmeczona',
        habits: ['Spacer', 'Dobry sen']
      },
      {
        key: '2026-09-14',
        text: 'Pierwszy chłodniejszy poranek jesieni. Długi spacer z kijkami, domowa owsianka ze śliwkami i cynamonem, a wieczorem relaksująca kąpiel.',
        highlight: 'Zapach jesiennego powietrza o poranku.',
        mood: 'radosna',
        habits: ['Spacer', 'Zdrowy posiłek', 'Chwila dla siebie']
      },
      {
        key: '2025-11-22',
        text: 'Zaczęłam regularnie zapisywać swoje małe codzienne nawyki. Dzisiaj 20 minut rozciągania, książka przed snem i dwie karafki wody.',
        highlight: 'Decyzja, żeby codziennie znaleźć 5 minut na refleksję.',
        mood: 'energia',
        habits: ['Ruch / ćwiczenia', 'Woda', 'Czytanie']
      }
    ];

    const added = {};
    samples.forEach((s) => {
      if (!isEntryPopulated(data.entries[s.key])) {
        const entry = {
          text: s.text,
          highlight: s.highlight,
          mood: s.mood,
          habits: s.habits,
          updatedAt: new Date().toISOString()
        };
        data.entries[s.key] = entry;
        added[s.key] = entry;
      }
    });

    if (state.currentUser && Object.keys(added).length > 0) {
      setSyncStatus('syncing');
      try {
        await CloudStore.saveMany(state.currentUser.uid, added, data.customHabits);
        setSyncStatus('ok');
      } catch (err) {
        console.error('Błąd zapisu przykładów:', err);
        setSyncStatus('error');
      }
    }

    closeModal();
    refreshAll();
    showToast('Dodano przykładowe wpisy z 2025 i 2026 roku');
  }

  async function clearAllData() {
    if (!confirm('Czy na pewno chcesz trwale usunąć wszystkie zapisane wpisy ze swojego konta? Tej operacji nie można cofnąć.')) {
      return;
    }
    const existingKeys = Object.keys(data.entries);
    data.entries = {};
    data.customHabits = [...DEFAULT_HABITS];
    if (state.currentUser) {
      setSyncStatus('syncing');
      try {
        await CloudStore.clearAllEntries(state.currentUser.uid, existingKeys, data.customHabits);
        setSyncStatus('ok');
      } catch (err) {
        console.error('Błąd czyszczenia danych w chmurze:', err);
        setSyncStatus('error');
        showToast('Nie udało się wyczyścić wszystkich danych w chmurze.');
        return;
      }
    }
    closeModal();
    refreshAll();
    showToast('Wszystkie dane zostały wyczyszczone');
  }

  function openModal() {
    els.backupModal.classList.remove('hidden');
    syncBodyScrollLock();
  }

  function closeModal() {
    els.backupModal.classList.add('hidden');
    syncBodyScrollLock();
  }

  function refreshAll() {
    renderStats();
    renderMiniCalendar();
    if (state.activeView === 'day') renderDayView();
    if (state.activeView === 'month') renderMonthView();
    if (state.activeView === 'year') renderYearView();
    if (state.activeView === 'archive') renderArchiveView();
  }

  // =========================================================================
  // Event Listeners
  // =========================================================================
  function bindEvents() {
    // Mobile sidebar
    els.mobileMenuBtn.addEventListener('click', () => {
      els.sidebar.classList.add('open');
      els.sidebarBackdrop.classList.add('open');
      syncBodyScrollLock();
    });
    els.sidebarBackdrop.addEventListener('click', closeMobileSidebar);
    if (els.sidebarCloseBtn) {
      els.sidebarCloseBtn.addEventListener('click', closeMobileSidebar);
    }
    els.mobileTodayBtn.addEventListener('click', () => openDay(getTodayKey()));

    // Sidebar & Mobile bottom nav
    els.navItems.forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
    els.mobileNavItems.forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Mini calendar
    els.miniPrevMonth.addEventListener('click', () => {
      state.miniCalMonth--;
      if (state.miniCalMonth < 0) {
        state.miniCalMonth = 11;
        state.miniCalYear--;
      }
      renderMiniCalendar();
    });
    els.miniNextMonth.addEventListener('click', () => {
      state.miniCalMonth++;
      if (state.miniCalMonth > 11) {
        state.miniCalMonth = 0;
        state.miniCalYear++;
      }
      renderMiniCalendar();
    });
    els.miniCalTitle.addEventListener('click', () => {
      state.monthViewYear = state.miniCalYear;
      state.monthViewMonth = state.miniCalMonth;
      switchView('month');
    });
    els.miniCalGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-date]');
      if (btn) openDay(btn.dataset.date);
    });

    // Day view navigation
    els.prevDayBtn.addEventListener('click', () => openDay(addDays(state.selectedDate, -1)));
    els.nextDayBtn.addEventListener('click', () => openDay(addDays(state.selectedDate, 1)));
    els.backToTodayBtn.addEventListener('click', () => openDay(getTodayKey()));
    els.jumpDateInput.addEventListener('change', (e) => {
      if (e.target.value) openDay(e.target.value);
    });

    // Day view writing & autosave
    els.entryText.addEventListener('input', () => {
      updateWordCount(els.entryText.value);
      scheduleAutosave();
    });
    els.entryHighlight.addEventListener('input', scheduleAutosave);
    els.saveEntryBtn.addEventListener('click', () => {
      clearTimeout(autosaveTimer);
      persistCurrentEntry(true);
    });

    els.deleteEntryBtn.addEventListener('click', () => {
      if (!confirm(`Wyczyścić cały wpis z dnia ${formatShortDatePl(state.selectedDate)}?`)) return;
      delete data.entries[state.selectedDate];
      syncDeleteEntry(state.selectedDate);
      renderDayView();
      showToast('Wpis został wyczyszczony');
    });

    // Mood click
    els.moodSelector.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mood]');
      if (!btn) return;
      const entry = getCurrentEntry();
      const clickedMood = btn.dataset.mood;
      const nextMood = entry.mood === clickedMood ? '' : clickedMood;
      data.entries[state.selectedDate] = { ...entry, mood: nextMood };
      renderMoodSelector(nextMood);
      persistCurrentEntry(false);
    });

    // Habit chip toggle
    els.habitChips.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-habit]');
      if (!btn) return;
      const habit = btn.dataset.habit;
      const entry = getCurrentEntry();
      const set = new Set(entry.habits || []);
      if (set.has(habit)) set.delete(habit);
      else set.add(habit);
      const nextHabits = [...set];
      data.entries[state.selectedDate] = { ...entry, habits: nextHabits };
      renderHabitChips(nextHabits);
      persistCurrentEntry(false);
    });

    // Add custom habit
    els.toggleAddHabitBtn.addEventListener('click', () => {
      els.addHabitForm.classList.toggle('hidden');
      if (!els.addHabitForm.classList.contains('hidden')) {
        els.newHabitInput.focus();
      }
    });
    els.cancelAddHabitBtn.addEventListener('click', () => {
      els.addHabitForm.classList.add('hidden');
      els.newHabitInput.value = '';
    });
    els.addHabitForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = els.newHabitInput.value.trim();
      if (!val) return;
      if (!data.customHabits.includes(val)) {
        data.customHabits.push(val);
        syncSaveHabits();
      }
      const entry = getCurrentEntry();
      const nextHabits = [...new Set([...(entry.habits || []), val])];
      data.entries[state.selectedDate] = { ...entry, habits: nextHabits };
      els.newHabitInput.value = '';
      els.addHabitForm.classList.add('hidden');
      renderHabitChips(nextHabits);
      persistCurrentEntry(false);
      showToast(`Dodano nawyk „${val}”`);
    });

    // Recent cards & Archive jump
    els.recentCards.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-date]');
      if (btn) openDay(btn.dataset.openDate);
    });
    els.seeAllArchiveBtn.addEventListener('click', () => switchView('archive'));

    // Month view controls
    els.monthPrevBtn.addEventListener('click', () => {
      state.monthViewMonth--;
      if (state.monthViewMonth < 0) {
        state.monthViewMonth = 11;
        state.monthViewYear--;
      }
      renderMonthView();
    });
    els.monthNextBtn.addEventListener('click', () => {
      state.monthViewMonth++;
      if (state.monthViewMonth > 11) {
        state.monthViewMonth = 0;
        state.monthViewYear++;
      }
      renderMonthView();
    });
    els.monthSelect.addEventListener('change', (e) => {
      state.monthViewMonth = Number(e.target.value);
      renderMonthView();
    });
    els.monthYearSelect.addEventListener('change', (e) => {
      state.monthViewYear = Number(e.target.value);
      renderMonthView();
    });
    els.monthTodayBtn.addEventListener('click', () => {
      const now = new Date();
      state.monthViewYear = now.getFullYear();
      state.monthViewMonth = now.getMonth();
      renderMonthView();
    });
    els.monthGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-date]');
      if (btn) openDay(btn.dataset.openDate);
    });

    // Year view controls
    els.yearPrevBtn.addEventListener('click', () => {
      const years = getPopulatedYears();
      const idx = years.indexOf(state.yearViewYear);
      if (idx !== -1 && idx < years.length - 1) {
        state.yearViewYear = years[idx + 1];
        renderYearView();
      }
    });
    els.yearNextBtn.addEventListener('click', () => {
      const years = getPopulatedYears();
      const idx = years.indexOf(state.yearViewYear);
      if (idx > 0) {
        state.yearViewYear = years[idx - 1];
        renderYearView();
      }
    });
    els.yearSelect.addEventListener('change', (e) => {
      state.yearViewYear = Number(e.target.value);
      renderYearView();
    });
    els.yearPillsRow.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-select-year]');
      if (!btn) return;
      state.yearViewYear = Number(btn.dataset.selectYear);
      renderYearView();
    });
    els.yearMonthsGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-month]');
      if (!btn) return;
      const [yr, mo] = btn.dataset.openMonth.split('-').map(Number);
      state.monthViewYear = yr;
      state.monthViewMonth = mo;
      switchView('month');
    });

    // Archive filters & interactions
    els.archiveEditBtn.addEventListener('click', () => {
      state.archiveEditMode = !state.archiveEditMode;
      renderArchiveView();
    });
    els.archiveSearch.addEventListener('input', renderArchiveView);
    els.archiveYearFilter.addEventListener('change', renderArchiveView);
    els.archiveMoodFilter.addEventListener('change', renderArchiveView);
    els.archiveHabitFilter.addEventListener('change', renderArchiveView);
    els.archiveTree.addEventListener('click', (e) => {
      const deleteBtn = e.target.closest('[data-delete-date]');
      if (deleteBtn) {
        const key = deleteBtn.dataset.deleteDate;
        if (!confirm(`Czy na pewno usunąć wpis z dnia ${formatShortDatePl(key)}?`)) return;
        delete data.entries[key];
        syncDeleteEntry(key);
        renderStats();
        renderMiniCalendar();
        renderArchiveView();
        showToast(`Usunięto dzień ${formatShortDatePl(key)}`);
        return;
      }
      const openBtn = e.target.closest('[data-open-date]');
      if (openBtn) {
        openDay(openBtn.dataset.openDate);
        return;
      }
      const toggleBtn = e.target.closest('[data-toggle-year]');
      if (toggleBtn) {
        const y = toggleBtn.dataset.toggleYear;
        if (state.collapsedYears.has(y)) state.collapsedYears.delete(y);
        else state.collapsedYears.add(y);
        renderArchiveView();
      }
    });

    // Modal
    els.openBackupBtn.addEventListener('click', openModal);
    els.closeBackupModal.addEventListener('click', closeModal);
    els.backupModal.addEventListener('click', (e) => {
      if (e.target === els.backupModal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !els.backupModal.classList.contains('hidden')) {
        closeModal();
      }
    });
    els.exportDataBtn.addEventListener('click', exportBackup);
    els.importDataInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        importBackup(e.target.files[0]);
        e.target.value = '';
      }
    });
    els.loadDemoBtn.addEventListener('click', loadDemoEntries);
    els.clearAllBtn.addEventListener('click', clearAllData);

    // Auth UI events
    els.authTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => setAuthMode(btn.dataset.authMode));
    });
    els.authForgotBtn.addEventListener('click', () => setAuthMode('reset'));
    els.authBackLoginBtn.addEventListener('click', () => setAuthMode('login'));
    els.authForm.addEventListener('submit', handleAuthSubmit);
    els.logoutBtn.addEventListener('click', async () => {
      closeMobileSidebar();
      try {
        await signOut(auth);
        showToast('Wylogowano z konta');
      } catch (err) {
        console.error('Błąd wylogowania:', err);
        showToast('Nie udało się wylogować.');
      }
    });
  }

  // =========================================================================
  // Auth Screen Logic & Session Lifecycle
  // =========================================================================
  function showAuthMessage(text, isSuccess = false) {
    els.authMessage.textContent = text;
    els.authMessage.classList.remove('hidden', 'success');
    if (isSuccess) els.authMessage.classList.add('success');
  }

  function clearAuthMessage() {
    els.authMessage.textContent = '';
    els.authMessage.classList.add('hidden');
    els.authMessage.classList.remove('success');
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    clearAuthMessage();

    els.authTabs.classList.toggle('hidden', mode === 'reset');
    els.authTabBtns.forEach((btn) => {
      const active = btn.dataset.authMode === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    els.authPasswordWrap.classList.toggle('hidden', mode === 'reset');
    els.authPasswordConfirmWrap.classList.toggle('hidden', mode !== 'register');
    els.authForgotBtn.classList.toggle('hidden', mode !== 'login');
    els.authBackLoginBtn.classList.toggle('hidden', mode !== 'reset');

    if (mode === 'login') {
      els.authPassword.setAttribute('autocomplete', 'current-password');
      els.authSubmitBtn.textContent = 'Zaloguj się';
    } else if (mode === 'register') {
      els.authPassword.setAttribute('autocomplete', 'new-password');
      els.authSubmitBtn.textContent = 'Załóż konto';
    } else {
      els.authSubmitBtn.textContent = 'Wyślij link do resetu hasła';
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    clearAuthMessage();

    const email = els.authEmail.value.trim();
    const password = els.authPassword.value;
    const confirmPassword = els.authPasswordConfirm.value;

    if (!email) {
      showAuthMessage('Podaj adres e-mail.');
      els.authEmail.focus();
      return;
    }

    if (state.authMode !== 'reset' && password.length < 6) {
      showAuthMessage('Hasło musi mieć co najmniej 6 znaków.');
      els.authPassword.focus();
      return;
    }

    if (state.authMode === 'register' && password !== confirmPassword) {
      showAuthMessage('Podane hasła nie są takie same.');
      els.authPasswordConfirm.focus();
      return;
    }

    els.authSubmitBtn.disabled = true;
    const originalLabel = els.authSubmitBtn.textContent;
    els.authSubmitBtn.textContent = 'Chwileczkę...';

    try {
      if (state.authMode === 'login') {
        await signInWithEmailAndPassword(auth, email, password);
      } else if (state.authMode === 'register') {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await sendPasswordResetEmail(auth, email);
        showAuthMessage('Wysłaliśmy link do zmiany hasła na podany adres e-mail. Sprawdź skrzynkę (również folder Spam).', true);
      }
    } catch (err) {
      console.error('Auth error:', err);
      showAuthMessage(translateAuthError(err));
    } finally {
      els.authSubmitBtn.disabled = false;
      els.authSubmitBtn.textContent = originalLabel;
    }
  }

  async function migrateLegacyLocalEntriesIfAny(uid) {
    const legacy = LegacyLocalStorage.load();
    if (!legacy) return;

    const toUpload = {};
    Object.entries(legacy.entries).forEach(([k, entry]) => {
      if (isEntryPopulated(entry) && !isEntryPopulated(data.entries[k])) {
        data.entries[k] = entry;
        toUpload[k] = entry;
      }
    });

    let habitsChanged = false;
    legacy.customHabits.forEach((h) => {
      if (h && !data.customHabits.includes(h)) {
        data.customHabits.push(h);
        habitsChanged = true;
      }
    });

    if (Object.keys(toUpload).length > 0 || habitsChanged) {
      await CloudStore.saveMany(uid, toUpload, data.customHabits);
      showToast('Przeniesiono wcześniejsze lokalne wpisy na Twoje konto');
    }
    LegacyLocalStorage.clear();
  }

  function initAuthObserver() {
    onAuthStateChanged(auth, async (user) => {
      if (!user) {
        state.currentUser = null;
        data.entries = {};
        data.customHabits = [...DEFAULT_HABITS];
        els.authLoadingScreen.classList.add('hidden');
        els.appShell.classList.add('hidden');
        els.authScreen.classList.remove('hidden');
        els.authPassword.value = '';
        els.authPasswordConfirm.value = '';
        setAuthMode('login');
        return;
      }

      state.currentUser = user;
      const email = user.email || 'Twoje konto';
      els.accountEmail.textContent = email;
      els.accountAvatar.textContent = email.charAt(0).toUpperCase();

      els.authScreen.classList.add('hidden');
      els.authLoadingScreen.classList.remove('hidden');

      try {
        setSyncStatus('syncing');
        const cloud = await CloudStore.loadUserData(user.uid, DEFAULT_HABITS);
        data.entries = cloud.entries;
        data.customHabits = cloud.customHabits;
        await migrateLegacyLocalEntriesIfAny(user.uid);
        setSyncStatus('ok');
      } catch (err) {
        console.error('Błąd ładowania danych z Firestore:', err);
        setSyncStatus('error');
        showToast('Problem z pobraniem danych z chmury — sprawdź reguły Firestore lub połączenie.');
      }

      els.authLoadingScreen.classList.add('hidden');
      els.appShell.classList.remove('hidden');
      state.selectedDate = getTodayKey();
      switchView('day');
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('Service worker registration failed:', err);
        });
      });
    }
  }

  // =========================================================================
  // Init
  // =========================================================================
  bindEvents();
  setAuthMode('login');
  initAuthObserver();
  registerServiceWorker();

