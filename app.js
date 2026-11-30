/* Hit List — local-first todo app, no backend. */
(() => {
  'use strict';

  const STORAGE_KEY = 'sakuga-todo:v1';
  const THEME_KEY = 'sakuga-theme';
  const DARK_QUERY = window.matchMedia('(prefers-color-scheme: dark)');
  const MAX_LENGTH = 160;
  const FILTERS = new Set(['all', 'active', 'done']);
  const REACTION_GRACE = 720; // let the Sakuga checkbox finish before a filtered row leaves

  const el = {
    form: document.getElementById('add-form'),
    input: document.getElementById('todo-input'),
    hint: document.getElementById('field-hint'),
    storageNote: document.getElementById('storage-note'),
    entryGrid: document.querySelector('.entry-grid'),
    progressPanel: document.getElementById('progress-panel'),
    progress: document.getElementById('progress'),
    progressCaption: document.getElementById('progress-caption'),
    list: document.getElementById('todo-list'),
    empty: document.getElementById('empty'),
    emptyTitle: document.getElementById('empty-title'),
    emptyText: document.getElementById('empty-text'),
    filterTabs: document.getElementById('filter-tabs'),
    statDone: document.getElementById('stat-done'),
    statTotal: document.getElementById('stat-total'),
    activeCaption: document.getElementById('active-caption'),
    footCount: document.getElementById('foot-count'),
    clearBtn: document.getElementById('clear-btn'),
    toast: document.getElementById('toast'),
    today: document.getElementById('today'),
    themeToggle: document.getElementById('theme-toggle'),
    themeColor: document.getElementById('theme-color'),
  };

  let todos = loadTodos();
  let filter = 'all';
  let themeChoice = readSavedTheme();
  const pendingRefresh = new Map();

  init();

  function init() {
    el.today.textContent = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    }).format(new Date());

    if (!canUseStorage()) el.storageNote.hidden = false;

    setupTheme();
    el.form.addEventListener('submit', onSubmit);
    el.input.addEventListener('keydown', onInputKeydown);
    el.input.addEventListener('input', clearHint);
    el.filterTabs.addEventListener('change', onFilterChange);
    el.clearBtn.addEventListener('click', onClearCompleted);
    window.addEventListener('storage', onStorage);

    setupInnerInput();
    render();
  }

  /* ── adding ───────────────────────────────────────────────────────────── */

  function onSubmit(event) {
    event.preventDefault();

    const text = normalise(el.input.value);
    if (!text) {
      showHint('Type a task first.');
      focusInput();
      return;
    }

    todos.unshift({
      id: makeId(),
      text: text.slice(0, MAX_LENGTH),
      done: false,
      createdAt: Date.now(),
    });

    // A new task is always active, so bring the list back to All to show it.
    if (filter !== 'all') {
      filter = 'all';
      el.filterTabs.selected = 0;
    }

    el.input.value = '';
    clearHint();
    saveTodos();
    render();
    focusInput();
    showToast('Task added.');
  }

  function onInputKeydown(event) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    el.form.requestSubmit();
  }

  /* ── list rendering ───────────────────────────────────────────────────── */

  function render() {
    renderList();
    updateSummary();
    updateEmpty();
  }

  function renderList() {
    clearPendingRefresh();

    const fragment = document.createDocumentFragment();
    getVisibleTodos().forEach((todo, index) => {
      fragment.append(createRow(todo, index));
    });

    el.list.replaceChildren(fragment);
  }

  function createRow(todo, index) {
    const row = document.createElement('li');
    row.className = 'todo' + (todo.done ? ' is-done' : '');
    row.dataset.id = todo.id;
    row.style.setProperty('--i', String(index));

    const check = document.createElement('sakuga-checkbox');
    check.className = 'todo__check';
    if (todo.done) check.setAttribute('checked', '');

    const label = document.createElement('span');
    label.className = 'todo__text';
    label.textContent = todo.text;
    check.append(label);

    check.addEventListener('change', () => onToggle(todo.id, check, row));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'todo__delete';
    remove.title = 'Delete task';
    remove.setAttribute('aria-label', `Delete “${shorten(todo.text, 60)}”`);
    remove.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16"/></svg>';
    remove.addEventListener('click', () => onDelete(todo.id));

    row.append(check, remove);
    return row;
  }

  function getVisibleTodos() {
    if (filter === 'active') return todos.filter((todo) => !todo.done);
    if (filter === 'done') return todos.filter((todo) => todo.done);
    return todos;
  }

  function onToggle(id, check, row) {
    const todo = todos.find((item) => item.id === id);
    if (!todo) return;

    todo.done = !!check.checked;
    row.classList.toggle('is-done', todo.done);
    saveTodos();
    updateSummary();

    // In All, the row can stay put. In a filtered view, let the animation land first.
    if (filter !== 'all') scheduleRefresh(id);
  }

  function scheduleRefresh(id) {
    const existing = pendingRefresh.get(id);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      pendingRefresh.delete(id);
      render();
    }, REACTION_GRACE);

    pendingRefresh.set(id, timer);
  }

  function clearPendingRefresh() {
    for (const timer of pendingRefresh.values()) clearTimeout(timer);
    pendingRefresh.clear();
  }

  /* ── deleting + filtering ─────────────────────────────────────────────── */

  function onDelete(id) {
    const row = el.list.querySelector(`[data-id="${cssEscape(id)}"]`);
    const position = row ? [...el.list.children].indexOf(row) : -1;

    todos = todos.filter((todo) => todo.id !== id);
    saveTodos();
    render();
    showToast('Task deleted.');

    // Keep keyboard users in the list when possible.
    requestAnimationFrame(() => {
      const buttons = [...el.list.querySelectorAll('.todo__delete')];
      if (buttons.length) buttons[Math.min(Math.max(position, 0), buttons.length - 1)].focus();
      else focusInput();
    });
  }

  function onClearCompleted() {
    const count = todos.filter((todo) => todo.done).length;
    if (!count) return;

    todos = todos.filter((todo) => !todo.done);
    saveTodos();
    render();
    showToast(count === 1 ? '1 completed task cleared.' : `${count} completed tasks cleared.`);
    requestAnimationFrame(focusInput);
  }

  function onFilterChange(event) {
    const value = event.detail?.value;
    if (!FILTERS.has(value)) return;
    filter = value;
    render();
  }

  /* ── summary ──────────────────────────────────────────────────────────── */

  function updateSummary() {
    const total = todos.length;
    const done = todos.filter((todo) => todo.done).length;
    const active = total - done;

    el.statDone.textContent = String(done);
    el.statTotal.textContent = String(total);
    el.activeCaption.textContent = `${active} active`;
    el.footCount.textContent = `${done} of ${total} done`;
    el.progressCaption.textContent = total
      ? `${done} of ${total} tasks complete`
      : 'Nothing to track yet';

    el.entryGrid.classList.toggle('is-solo', total === 0);

    if (total === 0) {
      el.progress.reset?.();
      // A display:none progress element still reports a zero-size box and draws
      // pebbles at the page corner, so take it out of the page until it is needed.
      el.progress.remove();
      el.progressPanel.hidden = true;
    } else {
      el.progressPanel.hidden = false;
      if (!el.progress.isConnected) el.progressPanel.append(el.progress);
      el.progress.set?.(done / total);
    }

    el.clearBtn.disabled = done === 0;
    document.title = total === 0
      ? 'Hit List — Sakuga Todo'
      : active === 0
        ? 'All done · Hit List'
        : `${active} active · Hit List`;
  }

  function updateEmpty() {
    const visible = getVisibleTodos();
    el.list.hidden = visible.length === 0;
    el.empty.hidden = visible.length > 0;
    if (visible.length) return;

    if (todos.length === 0) {
      el.emptyTitle.textContent = 'No hits yet.';
      el.emptyText.textContent = 'Add your first task above and give it a proper entrance.';
    } else if (filter === 'active') {
      el.emptyTitle.textContent = 'All clear.';
      el.emptyText.textContent = 'Nothing left on your hit list. Enjoy the quiet.';
    } else if (filter === 'done') {
      el.emptyTitle.textContent = 'No finished hits.';
      el.emptyText.textContent = 'Tick a task and it will land here.';
    } else {
      el.emptyTitle.textContent = 'No hits yet.';
      el.emptyText.textContent = 'Add a task above and watch it explode.';
    }
  }

  /* ── form hints ───────────────────────────────────────────────────────── */

  function showHint(message) {
    el.hint.textContent = message;
    el.hint.hidden = false;

    el.input.classList.remove('is-invalid');
    void el.input.offsetWidth;
    el.input.classList.add('is-invalid');
    el.input.setAttribute('aria-invalid', 'true');
    getInnerInput()?.setAttribute('aria-invalid', 'true');
  }

  function clearHint() {
    if (el.hint.hidden && !el.input.classList.contains('is-invalid')) return;
    el.hint.hidden = true;
    el.hint.textContent = '';
    el.input.classList.remove('is-invalid');
    el.input.removeAttribute('aria-invalid');
    getInnerInput()?.removeAttribute('aria-invalid');
  }

  function setupInnerInput() {
    customElements.whenDefined('sakuga-input').then(() => {
      const inner = getInnerInput();
      if (!inner) return;
      inner.maxLength = MAX_LENGTH;
      inner.spellcheck = true;
      inner.setAttribute('enterkeyhint', 'done');
    });
  }

  function focusInput() {
    requestAnimationFrame(() => {
      const inner = getInnerInput();
      (inner || el.input).focus({ preventScroll: true });
    });
  }

  function getInnerInput() {
    return el.input.shadowRoot?.querySelector('input') ?? null;
  }

  /* ── theme ────────────────────────────────────────────────────────────── */

  function setupTheme() {
    themeChoice = readSavedTheme();
    applyTheme(themeChoice ? themeChoice === 'dark' : DARK_QUERY.matches);
    syncThemeToggle();

    el.themeToggle.addEventListener('change', onThemeToggle);
    DARK_QUERY.addEventListener?.('change', onSystemThemeChange);
  }

  function onThemeToggle() {
    const dark = !!el.themeToggle.checked;
    themeChoice = dark ? 'dark' : 'light';
    applyTheme(dark);
    saveTheme(themeChoice);
  }

  function onSystemThemeChange(event) {
    if (themeChoice) return; // an explicit choice wins over the OS
    applyTheme(event.matches);
    syncThemeToggle();
  }

  function applyTheme(dark) {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    if (el.themeColor) el.themeColor.content = dark ? '#131022' : '#fbfaff';
  }

  function syncThemeToggle() {
    if (!el.themeToggle) return;
    el.themeToggle.checked = document.documentElement.dataset.theme === 'dark';
  }

  function readSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'dark' || saved === 'light' ? saved : null;
    } catch {
      return null;
    }
  }

  function saveTheme(value) {
    try {
      localStorage.setItem(THEME_KEY, value);
    } catch {
      // The page still switches; it just will not remember the choice.
    }
  }

  /* ── storage ──────────────────────────────────────────────────────────── */

  function loadTodos() {
    try {
      return parseTodos(localStorage.getItem(STORAGE_KEY));
    } catch {
      return [];
    }
  }

  function saveTodos() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
      el.storageNote.hidden = true;
    } catch {
      el.storageNote.hidden = false;
    }
  }

  function parseTodos(raw) {
    if (!raw) return [];

    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return [];
    }

    if (!Array.isArray(data)) return [];

    const clean = [];
    for (const [index, item] of data.entries()) {
      if (!item || typeof item !== 'object') continue;
      const text = normalise(item.text);
      if (!text) continue;

      clean.push({
        id: typeof item.id === 'string' && item.id ? item.id : `legacy-${index}-${makeId()}`,
        text: text.slice(0, MAX_LENGTH),
        done: !!item.done,
        createdAt: Number.isFinite(+item.createdAt) ? +item.createdAt : Date.now(),
      });
    }

    return clean;
  }

  function canUseStorage() {
    try {
      const key = `${STORAGE_KEY}:test`;
      localStorage.setItem(key, '1');
      localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  function onStorage(event) {
    if (event.key === THEME_KEY) {
      themeChoice = event.newValue === 'dark' || event.newValue === 'light' ? event.newValue : null;
      applyTheme(themeChoice ? themeChoice === 'dark' : DARK_QUERY.matches);
      syncThemeToggle();
      return;
    }

    if (event.key === STORAGE_KEY) {
      todos = parseTodos(event.newValue);
      render();
    }
  }

  /* ── utilities ────────────────────────────────────────────────────────── */

  function showToast(message) {
    if (typeof el.toast.show === 'function') el.toast.show(message);
  }

  function normalise(value) {
    return String(value ?? '').replace(/\s+/g, ' ').trim();
  }

  function shorten(value, max) {
    return value.length > max ? `${value.slice(0, max - 1)}…` : value;
  }

  function makeId() {
    if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
    return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function cssEscape(value) {
    if (globalThis.CSS?.escape) return CSS.escape(value);
    return String(value).replace(/["\\]/g, '\\$&');
  }
})();
