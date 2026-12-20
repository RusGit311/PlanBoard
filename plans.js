/**
 * Ruslan Board — логика доски планов
 * Хранение: localStorage (задачи + настройки)
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'focusBoard.v2';

  function getDefaultTasks() {
    return [];
  }

  const DEFAULT_SETTINGS = {
    name: 'Руслан',
    theme: 'light',
    palette: 'warm',
    customAccent: '',
    showDone: true,
    compact: false
  };

  const COLUMNS = {
    todo: 'Планы',
    doing: 'В фокусе',
    done: 'Готово'
  };

  const PRIORITY_LABELS = {
    high: 'Высокий',
    medium: 'Средний',
    low: 'Низкий'
  };

  let state = loadState();
  let toastTimer = null;
  let lastFocusEl = null;

  // --- Elements ---
  const dateText = document.getElementById('dateText');
  const greetingText = document.getElementById('greetingText');
  const heroName = document.getElementById('heroName');

  const statTotal = document.getElementById('statTotal');
  const statFocus = document.getElementById('statFocus');
  const statDone = document.getElementById('statDone');
  const progressPercent = document.getElementById('progressPercent');
  const progressRing = document.getElementById('progressRing');

  const taskForm = document.getElementById('taskForm');
  const taskTitle = document.getElementById('taskTitle');
  const taskPriority = document.getElementById('taskPriority');
  const taskColumn = document.getElementById('taskColumn');
  const priorityFilter = document.getElementById('priorityFilter');

  const listTodo = document.getElementById('list-todo');
  const listDoing = document.getElementById('list-doing');
  const listDone = document.getElementById('list-done');

  const menuBtn = document.getElementById('menuBtn');
  const themeToggle = document.getElementById('themeToggle');
  const themeOptionBtns = Array.prototype.slice.call(document.querySelectorAll('.theme-option'));
  const paletteOptionBtns = Array.prototype.slice.call(document.querySelectorAll('.palette-option'));
  const customAccent = document.getElementById('customAccent');
  const resetPaletteBtn = document.getElementById('resetPaletteBtn');
  const panelOverlay = document.getElementById('panelOverlay');
  const settingsPanel = document.getElementById('settingsPanel');
  const closePanelBtn = document.getElementById('closePanelBtn');

  const settingName = document.getElementById('settingName');
  const settingShowDone = document.getElementById('settingShowDone');
  const settingCompact = document.getElementById('settingCompact');
  const clearDoneBtn = document.getElementById('clearDoneBtn');
  const resetAllBtn = document.getElementById('resetAllBtn');

  const toastEl = document.getElementById('toast');

  const draftToken = document.getElementById('draftToken');
  const draftTokenTitle = document.getElementById('draftTokenTitle');
  const draftTokenMeta = document.getElementById('draftTokenMeta');
  const boardGrid = document.getElementById('boardGrid');

  let dragState = null;
  let lastPlacedId = null;

  // --- Init ---
  init();

  function init() {
    renderDate();
    renderGreeting();
    applySettingsToUI();
    render();
    bindEvents();
    syncDraftToken();

    // Если доска открыта долго, приветствие само обновится при смене времени суток
    window.setInterval(renderGreeting, 60 * 1000);
  }

  function bindEvents() {
    taskForm.addEventListener('submit', onAddTask);
    priorityFilter.addEventListener('change', render);

    menuBtn.addEventListener('click', openPanel);
    themeToggle.addEventListener('click', toggleTheme);
    themeOptionBtns.forEach(btn => btn.addEventListener('click', () => setTheme(btn.getAttribute('data-theme-value'))));
    paletteOptionBtns.forEach(btn => btn.addEventListener('click', () => setPalette(btn.getAttribute('data-palette'))));
    customAccent.addEventListener('input', onCustomAccentChange);
    resetPaletteBtn.addEventListener('click', resetPalette);
    closePanelBtn.addEventListener('click', closePanel);
    panelOverlay.addEventListener('click', (e) => {
      if (e.target === panelOverlay) closePanel();
    });
    document.addEventListener('keydown', onGlobalKeydown);

    settingName.addEventListener('input', onNameChange);
    settingShowDone.addEventListener('change', onShowDoneChange);
    settingCompact.addEventListener('change', onCompactChange);
    clearDoneBtn.addEventListener('click', clearDone);
    resetAllBtn.addEventListener('click', resetAll);

    // Делегирование событий для карточек
    boardGrid.addEventListener('click', onBoardClick);
    boardGrid.addEventListener('change', onBoardChange);

    // Черновик: живое обновление + перетаскивание на доску
    taskTitle.addEventListener('input', syncDraftToken);
    taskPriority.addEventListener('change', syncDraftToken);
    draftToken.addEventListener('pointerdown', onDraftPointerDown);
    draftToken.addEventListener('dragstart', onDraftNativeDragStart);
    draftToken.addEventListener('dragend', onDraftNativeDragEnd);
    draftToken.addEventListener('keydown', onDraftKeydown);

    // Drop-зоны колонок (для HTML5 drag)
    boardGrid.querySelectorAll('.column').forEach((col) => {
      col.addEventListener('dragover', onColumnDragOver);
      col.addEventListener('dragleave', onColumnDragLeave);
      col.addEventListener('drop', onColumnDrop);
    });
  }

  // --- State ---
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return { tasks: getDefaultTasks(), settings: { ...DEFAULT_SETTINGS } };
      }
      const parsed = JSON.parse(raw);
      let tasks = Array.isArray(parsed.tasks) ? parsed.tasks.filter(isValidTask) : [];
      const settings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
      // Если сохранённое имя пустое, показываем имя по умолчанию
      if (typeof settings.name !== 'string' || !settings.name.trim()) {
        settings.name = DEFAULT_SETTINGS.name;
      }
      if (settings.theme !== 'dark' && settings.theme !== 'light') settings.theme = DEFAULT_SETTINGS.theme;
      if (!settings.palette) settings.palette = DEFAULT_SETTINGS.palette;
      if (typeof settings.customAccent !== 'string') settings.customAccent = '';

      // При первом открытии доски не добавляем никаких придуманных задач
      if (!Array.isArray(parsed.tasks)) {
        tasks = [];
      }
      return { tasks, settings };
    } catch (e) {
      return { tasks: getDefaultTasks(), settings: { ...DEFAULT_SETTINGS } };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Если хранилище недоступно, просто работаем без сохранения.
    }
  }

  function isValidTask(t) {
    return t && typeof t === 'object'
      && typeof t.id === 'string'
      && typeof t.title === 'string'
      && ['high', 'medium', 'low'].includes(t.priority)
      && ['todo', 'doing', 'done'].includes(t.column);
  }

  function uid() {
    return 't_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  // --- Render ---
  function render() {
    renderStats();
    renderBoard();
  }

  function renderDate() {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('ru-RU', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    const text = formatter.format(now);
    // Capitalize first letter
    dateText.textContent = text.charAt(0).toUpperCase() + text.slice(1);
  }

  function applyAppearance() {
    const root = document.documentElement;
    const theme = state.settings.theme === 'dark' ? 'dark' : 'light';
    const palette = state.settings.palette || 'warm';
    root.dataset.theme = theme;
    root.dataset.palette = palette;

    themeOptionBtns.forEach(btn => {
      btn.classList.toggle('is-active', btn.getAttribute('data-theme-value') === theme);
      btn.setAttribute('aria-pressed', btn.getAttribute('data-theme-value') === theme ? 'true' : 'false');
    });
    paletteOptionBtns.forEach(btn => {
      const active = btn.getAttribute('data-palette') === palette;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    if (palette === 'custom' && state.settings.customAccent) {
      applyCustomAccent(state.settings.customAccent);
      customAccent.value = state.settings.customAccent;
    } else if (customAccent.value.toLowerCase() === '#a67c52') {
      customAccent.value = palette === 'custom' ? '#a67c52' : getComputedStyle(root).getPropertyValue('--accent').trim() || '#a67c52';
    }
    document.querySelector('meta[name="theme-color"]').setAttribute('content', theme === 'dark' ? '#161412' : '#f6f1eb');
  }

  function toggleTheme() {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  }

  function setTheme(theme) {
    state.settings.theme = theme === 'dark' ? 'dark' : 'light';
    saveState();
    applyAppearance();
    showToast(state.settings.theme === 'dark' ? 'Тёмная тема включена' : 'Светлая тема включена');
  }

  function setPalette(palette) {
    state.settings.palette = palette;
    saveState();
    applyAppearance();
    const labels = {
      warm: 'Тёплая палитра', sand: 'Песочная палитра', olive: 'Оливковая палитра',
      ocean: 'Палитра «Океан»', plum: 'Сливовая палитра', graphite: 'Графитовая палитра',
      custom: 'Своя палитра'
    };
    showToast(labels[palette] || 'Палитра обновлена');
  }

  function onCustomAccentChange(e) {
    const value = e.target.value;
    state.settings.customAccent = value;
    state.settings.palette = 'custom';
    saveState();
    applyAppearance();
  }

  function resetPalette() {
    state.settings.palette = 'warm';
    state.settings.customAccent = '';
    saveState();
    applyAppearance();
    showToast('Палитра сброшена');
  }

  function applyCustomAccent(hex) {
    const root = document.documentElement;
    const light = mixHex(hex, '#ffffff', 0.72);
    const soft = mixHex(hex, '#ffffff', 0.42);
    const hover = mixHex(hex, '#000000', 0.12);
    const dark = mixHex(hex, '#000000', 0.16);
    const darkSoft = mixHex(hex, '#000000', 0.38);
    const darkPale = mixHex(hex, '#1d1a17', 0.72);
    root.style.setProperty('--accent-custom', hex);
    root.style.setProperty('--accent-hover-custom', hover);
    root.style.setProperty('--accent-soft-custom', soft);
    root.style.setProperty('--accent-pale-custom', light);
    root.style.setProperty('--accent-custom-dark', dark);
    root.style.setProperty('--accent-hover-dark-custom', mixHex(hex, '#ffffff', 0.12));
    root.style.setProperty('--accent-soft-dark-custom', darkSoft);
    root.style.setProperty('--accent-pale-dark-custom', darkPale);
  }

  function mixHex(a, b, ratio) {
    const ah = hexToRgb(a);
    const bh = hexToRgb(b);
    const r = Math.round(ah.r + (bh.r - ah.r) * ratio);
    const g = Math.round(ah.g + (bh.g - ah.g) * ratio);
    const bl = Math.round(ah.b + (bh.b - ah.b) * ratio);
    return '#' + [r, g, bl].map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
  }

  function hexToRgb(hex) {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16);
    if (Number.isNaN(n)) return { r: 166, g: 124, b: 82 };
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  // Уфимское время (UTC+5) — берём явно, чтобы приветствие не зависело
  // от настроек часового пояса в браузере.
  function getUfaHour() {
    try {
      const parts = new Intl.DateTimeFormat('ru-RU', {
        timeZone: 'Asia/Yekaterinburg',
        hour: '2-digit',
        hour12: false
      }).formatToParts(new Date());
      const hourPart = parts.find(p => p.type === 'hour');
      return hourPart ? parseInt(hourPart.value, 10) % 24 : new Date().getHours();
    } catch (e) {
      return new Date().getHours();
    }
  }

  function getGreetingForHour(hour) {
    // 06:00–09:59  — Доброе Утро
    // 10:00–15:59  — Добрый День
    // 16:00–22:59  — Добрый вечер
    // 23:00–05:59  — Добрая Ночь
    if (hour >= 6 && hour < 10) return 'Доброе Утро';
    if (hour >= 10 && hour < 16) return 'Добрый День';
    if (hour >= 16 && hour < 23) return 'Добрый вечер';
    return 'Добрая Ночь';
  }

  function renderGreeting() {
    greetingText.textContent = getGreetingForHour(getUfaHour());
    heroName.textContent = state.settings.name || 'Руслан';
  }

  function renderStats() {
    const total = state.tasks.length;
    const focus = state.tasks.filter(t => t.column === 'doing').length;
    const done = state.tasks.filter(t => t.column === 'done').length;

    statTotal.textContent = String(total);
    statFocus.textContent = String(focus);
    statDone.textContent = String(done);

    const percent = total === 0 ? 0 : Math.round((done / total) * 100);
    progressPercent.textContent = percent + '%';

    const circumference = 2 * Math.PI * 52; // 326.725...
    const offset = circumference - (percent / 100) * circumference;
    progressRing.style.strokeDasharray = circumference.toFixed(2);
    progressRing.style.strokeDashoffset = offset.toFixed(2);
  }

  function renderBoard() {
    const filter = priorityFilter.value;
    const showDone = state.settings.showDone;

    const byColumn = {
      todo: [],
      doing: [],
      done: []
    };

    state.tasks.forEach(task => {
      if (filter !== 'all' && task.priority !== filter) return;
      if (task.column === 'done' && !showDone) return;
      byColumn[task.column].push(task);
    });

    renderColumn(listTodo, byColumn.todo, 'todo');
    renderColumn(listDoing, byColumn.doing, 'doing');
    renderColumn(listDone, byColumn.done, 'done');

    document.getElementById('count-todo').textContent = String(state.tasks.filter(t => t.column === 'todo' && (filter === 'all' || t.priority === filter)).length);
    document.getElementById('count-doing').textContent = String(state.tasks.filter(t => t.column === 'doing' && (filter === 'all' || t.priority === filter)).length);

    const doneCount = state.tasks.filter(t => t.column === 'done' && (filter === 'all' || t.priority === filter)).length;
    document.getElementById('count-done').textContent = String(doneCount);

    // Визуальная подсказка, когда "Готово" скрыто
    const doneColumn = document.querySelector('.column[data-column="done"]');
    if (!showDone && state.tasks.some(t => t.column === 'done')) {
      doneColumn.classList.add('is-muted');
    } else {
      doneColumn.classList.remove('is-muted');
    }
  }

  function renderColumn(container, tasks, column) {
    if (tasks.length === 0) {
      container.innerHTML = buildEmptyState(column);
      return;
    }
    container.innerHTML = tasks.map(task => buildTaskCard(task)).join('');
  }

  function buildEmptyState(column) {
    const messages = {
      todo: { title: 'Планов пока нет', text: 'Добавьте задачу через форму выше.' },
      doing: { title: 'Фокус свободен', text: 'Перенесите сюда самую важную задачу.' },
      done: { title: 'Пока ничего не завершено', text: 'Выполненные дела появятся здесь.' }
    };
    if (column === 'done' && !state.settings.showDone) {
      messages.done = { title: 'Выполненные скрыты', text: 'Включите показ в настройках панели управления.' };
    }
    const msg = messages[column];
    return (
      '<div class="empty-state">' +
        '<div class="empty-icon" aria-hidden="true">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
        '</div>' +
        '<p class="empty-title">' + escapeHtml(msg.title) + '</p>' +
        '<p class="empty-text">' + escapeHtml(msg.text) + '</p>' +
      '</div>'
    );
  }

  function buildTaskCard(task) {
    const isDone = task.column === 'done';
    const prLabel = PRIORITY_LABELS[task.priority] || 'Средний';
    const prClass = 'priority-' + task.priority;
    const safeTitle = escapeHtml(task.title);
    const date = formatDate(task.createdAt);
    const justPlaced = task.id === lastPlacedId ? ' just-placed' : '';

    return (
      '<article class="task-card' + (isDone ? ' is-done' : '') + justPlaced + '" data-id="' + escapeAttr(task.id) + '">' +
        '<div class="task-top">' +
          '<span class="task-priority ' + prClass + '">' + prLabel + '</span>' +
          '<div class="task-top-actions">' +
            '<button class="task-action-btn delete" type="button" data-action="delete" data-id="' + escapeAttr(task.id) + '" aria-label="Удалить задачу" title="Удалить">' +
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 7h14M9 7V5h6v2M8 7l1 12h6l1-12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<p class="task-title">' + safeTitle + '</p>' +
        '<div class="task-meta">' +
          '<span class="task-date">' + date + '</span>' +
        '</div>' +
        '<div class="task-move">' +
          '<label class="task-move-label" for="move-' + escapeAttr(task.id) + '">Статус</label>' +
          '<select class="task-select" id="move-' + escapeAttr(task.id) + '" data-action="move" data-id="' + escapeAttr(task.id) + '">' +
            buildColumnOptions(task.column) +
          '</select>' +
        '</div>' +
      '</article>'
    );
  }

  function buildColumnOptions(selected) {
    return Object.keys(COLUMNS).map(key => {
      const sel = key === selected ? ' selected' : '';
      return '<option value="' + key + '"' + sel + '>' + COLUMNS[key] + '</option>';
    }).join('');
  }

  // --- Actions ---
  function onAddTask(e) {
    e.preventDefault();
    const title = taskTitle.value.trim();
    if (!title) {
      taskTitle.focus();
      return;
    }
    addTaskFromDraft({ animateTo: taskColumn.value });
  }

  function addTaskFromDraft(options) {
    const opts = options || {};
    const title = taskTitle.value.trim();
    if (!title) {
      taskTitle.focus();
      pulseDraft();
      return null;
    }

    const targetColumn = opts.column || taskColumn.value || 'todo';
    const task = {
      id: uid(),
      title: title,
      priority: taskPriority.value,
      column: targetColumn,
      createdAt: new Date().toISOString()
    };

    // Новые задачи сверху колонки
    state.tasks.unshift(task);
    lastPlacedId = task.id;
    saveState();
    render();

    // Сбрасываем форму, но сохраняем приоритет для серии задач
    const keepPriority = task.priority;
    taskForm.reset();
    taskPriority.value = keepPriority;
    taskColumn.value = 'todo';
    taskTitle.focus();
    syncDraftToken();

    if (opts.animateTo || targetColumn) {
      animateCardLanding(task.id, targetColumn);
    }

    if (!opts.silent) showToast('План добавлен на доску');
    return task;
  }

  function animateCardLanding(taskId, column) {
    const card = boardGrid.querySelector('.task-card[data-id="' + CSS.escape(taskId) + '"]');
    const col = boardGrid.querySelector('.column[data-column="' + column + '"]');
    if (col) {
      col.classList.add('drag-target');
      window.setTimeout(() => col.classList.remove('drag-target'), 450);
    }
    if (card) {
      card.classList.remove('just-placed');
      // reflow to restart animation
      void card.offsetWidth;
      card.classList.add('just-placed');
    }
    // Сброс метки, чтобы анимация не повторялась при следующем рендере
    window.setTimeout(() => { if (lastPlacedId === taskId) lastPlacedId = null; }, 700);
  }

  function pulseDraft() {
    draftToken.classList.remove('is-placed');
    void draftToken.offsetWidth;
    draftToken.classList.add('is-placed');
  }

  // --- Draft token / drag-to-place ---
  function syncDraftToken() {
    const title = taskTitle.value.trim();
    const priority = taskPriority.value || 'medium';
    const prLabel = PRIORITY_LABELS[priority] || 'Средний';

    draftTokenTitle.textContent = title || 'Новая задача';
    draftTokenMeta.textContent = prLabel + ' приоритет';
    draftTokenMeta.className = 'draft-token-meta prio-' + priority;

    const isEmpty = !title;
    draftToken.classList.toggle('is-empty', isEmpty);
    draftToken.setAttribute('aria-disabled', isEmpty ? 'true' : 'false');
    draftToken.draggable = !isEmpty;
    taskTitle.classList.toggle('filled', !!title);
  }

  function onDraftKeydown(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!taskTitle.value.trim()) {
        taskTitle.focus();
        pulseDraft();
        return;
      }
      addTaskFromDraft({ animateTo: taskColumn.value });
    }
  }

  function onDraftPointerDown(e) {
    // Только основная кнопка мыши
    if (e.button !== 0) return;
    const title = taskTitle.value.trim();
    if (!title) {
      taskTitle.focus();
      pulseDraft();
      return;
    }

    // Не даём нативному drag перехватить, используем свой "pickup"
    e.preventDefault();

    const startX = e.clientX;
    const startY = e.clientY;
    const rect = draftToken.getBoundingClientRect();
    const offsetX = startX - rect.left;
    const offsetY = startY - rect.top;

    dragState = {
      pointerId: e.pointerId,
      startX: startX,
      startY: startY,
      offsetX: offsetX,
      offsetY: offsetY,
      started: false,
      ghost: null,
      overColumn: null
    };

    draftToken.setPointerCapture(e.pointerId);
    draftToken.addEventListener('pointermove', onDraftPointerMove);
    draftToken.addEventListener('pointerup', onDraftPointerUp);
    draftToken.addEventListener('pointercancel', onDraftPointerCancel);
  }

  function onDraftPointerMove(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;

    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    const distance = Math.sqrt(dx * dx + dy * dy);

    // Порог, чтобы случайный клик не считался переносом
    if (!dragState.started) {
      if (distance < 6) return;
      beginDraftDrag(e);
    }

    moveGhost(e.clientX, e.clientY);
    updateDropTarget(e.clientX, e.clientY);
  }

  function beginDraftDrag(e) {
    dragState.started = true;
    draftToken.classList.add('is-dragging');
    document.body.classList.add('is-dragging');
    createGhost(taskTitle.value.trim(), taskPriority.value);
    moveGhost(e.clientX, e.clientY);
  }

  function createGhost(title, priority) {
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    const dot = document.createElement('span');
    dot.className = 'ghost-dot';
    // Цвет точки по приоритету
    if (priority === 'high') dot.style.background = '#c86a5d';
    else if (priority === 'low') dot.style.background = '#8aa68f';
    else dot.style.background = '#d89b63';

    const inner = document.createElement('span');
    inner.className = 'ghost-inner';
    const text = document.createElement('span');
    text.textContent = truncate(title, 48);
    inner.appendChild(dot);
    inner.appendChild(text);
    ghost.appendChild(inner);
    document.body.appendChild(ghost);
    dragState.ghost = ghost;
  }

  function moveGhost(clientX, clientY) {
    if (!dragState || !dragState.ghost) return;
    const g = dragState.ghost;
    const x = clientX - Math.min(dragState.offsetX, 140);
    const y = clientY - 24;
    g.style.left = x + 'px';
    g.style.top = y + 'px';
  }

  function updateDropTarget(clientX, clientY) {
    const col = getColumnAtPoint(clientX, clientY);
    if (dragState.overColumn === col) return;
    clearDropTargets();
    dragState.overColumn = col;
    if (col) col.classList.add('drag-target');
  }

  function getColumnAtPoint(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    return el.closest('.column[data-column]');
  }

  function clearDropTargets() {
    boardGrid.querySelectorAll('.column.drag-target').forEach((col) => {
      col.classList.remove('drag-target');
    });
  }

  function onDraftPointerUp(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    finishDraftDrag(e.clientX, e.clientY, true);
  }

  function onDraftPointerCancel(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    finishDraftDrag(e.clientX, e.clientY, false);
  }

  function finishDraftDrag(clientX, clientY, shouldDrop) {
    const stateSnap = dragState;
    cleanupDraftDragListeners();

    if (!stateSnap) return;

    if (stateSnap.started) {
      const col = shouldDrop ? getColumnAtPoint(clientX, clientY) : null;
      const columnName = col ? col.getAttribute('data-column') : null;
      removeGhost();
      clearDropTargets();
      draftToken.classList.remove('is-dragging');
      document.body.classList.remove('is-dragging');
      dragState = null;

      if (columnName) {
        // "Ставим" задачу на место
        addTaskFromDraft({ column: columnName, animateTo: columnName });
        return;
      } else {
        // Мягкий возврат — ничего не создаём
        showToast('Перетащите карточку в одну из колонок');
        return;
      }
    } else {
      // Клик без переноса — добавляем в выбранную колонку (быстрый способ)
      removeGhost();
      clearDropTargets();
      draftToken.classList.remove('is-dragging');
      document.body.classList.remove('is-dragging');
      dragState = null;
      if (shouldDrop) {
        addTaskFromDraft({ column: taskColumn.value, animateTo: taskColumn.value });
      }
    }
  }

  function cleanupDraftDragListeners() {
    draftToken.removeEventListener('pointermove', onDraftPointerMove);
    draftToken.removeEventListener('pointerup', onDraftPointerUp);
    draftToken.removeEventListener('pointercancel', onDraftPointerCancel);
  }

  function removeGhost() {
    if (dragState && dragState.ghost && dragState.ghost.parentNode) {
      dragState.ghost.parentNode.removeChild(dragState.ghost);
      dragState.ghost = null;
    } else {
      const g = document.querySelector('.drag-ghost');
      if (g && g.parentNode) g.parentNode.removeChild(g);
    }
  }

  // --- Native HTML5 drag fallback (desktop) ---
  function onDraftNativeDragStart(e) {
    const title = taskTitle.value.trim();
    if (!title) {
      e.preventDefault();
      return;
    }
    // Если наш pointer-drag уже активен — не мешаем
    if (dragState && dragState.started) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('text/plain', title);
    draftToken.classList.add('is-dragging');
  }

  function onDraftNativeDragEnd() {
    draftToken.classList.remove('is-dragging');
    clearDropTargets();
  }

  function onColumnDragOver(e) {
    // Принимаем только если это наш черновик (нет активного pointer-drag)
    if (dragState && dragState.started) return;
    if (!taskTitle.value.trim()) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const col = e.currentTarget;
    clearDropTargets();
    col.classList.add('drag-target');
  }

  function onColumnDragLeave(e) {
    const col = e.currentTarget;
    const next = e.relatedTarget;
    if (next && col.contains(next)) return;
    col.classList.remove('drag-target');
  }

  function onColumnDrop(e) {
    if (dragState && dragState.started) return;
    e.preventDefault();
    const col = e.currentTarget;
    clearDropTargets();
    const columnName = col.getAttribute('data-column');
    const title = taskTitle.value.trim();
    if (!title || !columnName) return;
    addTaskFromDraft({ column: columnName, animateTo: columnName });
  }

  function onBoardClick(e) {
    const btn = e.target.closest('[data-action="delete"]');
    if (!btn) return;
    const id = btn.getAttribute('data-id');
    deleteTask(id);
  }

  function onBoardChange(e) {
    const select = e.target.closest('[data-action="move"]');
    if (!select) return;
    const id = select.getAttribute('data-id');
    const newColumn = select.value;
    moveTask(id, newColumn);
  }

  function deleteTask(id) {
    const task = state.tasks.find(t => t.id === id);
    if (!task) return;
    const ok = window.confirm('Удалить план «' + truncate(task.title, 60) + '»?');
    if (!ok) return;
    state.tasks = state.tasks.filter(t => t.id !== id);
    saveState();
    render();
    showToast('План удалён');
  }

  function moveTask(id, newColumn) {
    if (!COLUMNS[newColumn]) return;
    const task = state.tasks.find(t => t.id === id);
    if (!task || task.column === newColumn) return;
    task.column = newColumn;
    saveState();
    render();
    if (newColumn === 'done') {
      showToast('Отлично. План выполнен');
    } else if (newColumn === 'doing') {
      showToast('План перенесён в фокус');
    } else {
      showToast('План обновлён');
    }
  }

  function clearDone() {
    const doneCount = state.tasks.filter(t => t.column === 'done').length;
    if (doneCount === 0) {
      showToast('Нет выполненных планов для очистки');
      return;
    }
    const ok = window.confirm('Удалить все выполненные планы (' + doneCount + ')?');
    if (!ok) return;
    state.tasks = state.tasks.filter(t => t.column !== 'done');
    saveState();
    render();
    showToast('Выполненные планы очищены');
  }

  function resetAll() {
    const ok = window.confirm('Сбросить все планы и настройки? Это действие нельзя отменить.');
    if (!ok) return;
    state = { tasks: getDefaultTasks(), settings: { ...DEFAULT_SETTINGS } };
    saveState();
    applySettingsToUI();
    render();
    renderGreeting();
    showToast('Данные сброшены');
  }

  // --- Settings ---
  function onNameChange() {
    const value = settingName.value.trim();
    state.settings.name = value || 'Руслан';
    saveState();
    renderGreeting();
  }

  function onShowDoneChange() {
    state.settings.showDone = settingShowDone.checked;
    saveState();
    renderBoard();
  }

  function onCompactChange() {
    state.settings.compact = settingCompact.checked;
    applyCompactMode();
    saveState();
  }

  function applySettingsToUI() {
    settingName.value = state.settings.name === 'Руслан' ? '' : state.settings.name;
    settingShowDone.checked = !!state.settings.showDone;
    settingCompact.checked = !!state.settings.compact;
    applyCompactMode();
    applyAppearance();
  }

  function applyCompactMode() {
    document.body.classList.toggle('is-compact', !!state.settings.compact);
  }

  // --- Panel ---
  function openPanel() {
    lastFocusEl = document.activeElement;
    panelOverlay.classList.add('is-open');
    panelOverlay.setAttribute('aria-hidden', 'false');
    menuBtn.setAttribute('aria-expanded', 'true');
    document.body.classList.add('panel-open');
    // Фокус внутрь панели
    window.requestAnimationFrame(() => {
      closePanelBtn.focus({ preventScroll: true });
    });
  }

  function closePanel() {
    panelOverlay.classList.remove('is-open');
    panelOverlay.setAttribute('aria-hidden', 'true');
    menuBtn.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('panel-open');
    if (lastFocusEl && typeof lastFocusEl.focus === 'function') {
      lastFocusEl.focus({ preventScroll: true });
    }
  }

  function onGlobalKeydown(e) {
    if (e.key === 'Escape' && panelOverlay.classList.contains('is-open')) {
      e.preventDefault();
      closePanel();
      return;
    }

    // Простейший focus trap внутри панели
    if (e.key === 'Tab' && panelOverlay.classList.contains('is-open')) {
      trapFocus(e);
    }
  }

  function trapFocus(e) {
    const focusable = settingsPanel.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    const items = Array.prototype.filter.call(focusable, (el) => el.offsetParent !== null);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];

    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  // --- Toast ---
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 2200);
  }

  // --- Helpers ---
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(str) {
    return escapeHtml(str);
  }

  function truncate(str, n) {
    if (str.length <= n) return str;
    return str.slice(0, n - 1) + '…';
  }

  function formatDate(iso) {
    const d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  }
})();







