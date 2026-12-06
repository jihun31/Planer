'use strict';

// 작품 갤러리 창의 "보관함" 화면. gallery.js가 createBacklogView로 만들어 쓴다.
window.createBacklogView = ({ api, types, genres, statuses, showToast, onErrorChange, onMoved }) => {
  const PRIORITIES = [
    { key: 'high', label: '높음', glyph: '▲' },
    { key: 'normal', label: '보통', glyph: '●' },
    { key: 'low', label: '낮음', glyph: '▼' },
    { key: 'seen', label: '본 것', glyph: '✓' },
  ];
  const priorityLabel = key => PRIORITIES.find(item => item.key === key)?.label || '';
  const FILTERS = [{ key: 'all', label: '전체' }, ...types, { key: 'seen', label: '본 것' }];
  const GENRE_FILTERS = [{ key: 'all', label: '책 전체' }, ...genres];
  const typeLabel = key => types.find(item => item.key === key)?.label || '';
  const genreLabel = key => (key && genres.find(item => item.key === key)?.label) || '';

  const byId = id => document.getElementById(id);
  const els = {
    tabCount: byId('backlog-tab-count'),
    addForm: byId('backlog-add-form'),
    addTitle: byId('backlog-add-title'),
    addMemo: byId('backlog-add-memo'),
    addType: byId('backlog-add-type'),
    addGenre: byId('backlog-add-genre'),
    addPriority: byId('backlog-add-priority'),
    addKeep: byId('backlog-add-keep'),
    addSeenNote: byId('backlog-add-seen-note'),
    filters: byId('backlog-type-filters'),
    genreFilters: byId('backlog-genre-filters'),
    search: byId('backlog-search'),
    list: byId('backlog-list'),
    empty: byId('backlog-empty'),
    modal: byId('backlog-modal'),
    form: byId('backlog-form'),
    conflict: byId('backlog-conflict'),
    formError: byId('backlog-form-error'),
    fieldTitle: byId('backlog-field-title'),
    fieldType: byId('backlog-field-type'),
    genreField: byId('backlog-genre-field'),
    fieldGenre: byId('backlog-field-genre'),
    fieldPriority: byId('backlog-field-priority'),
    fieldMemo: byId('backlog-field-memo'),
    deleteBtn: byId('backlog-delete'),
    saveBtn: byId('backlog-save'),
  };

  const state = {
    items: [],
    loaded: false,
    loadError: '',
    filterType: 'all',
    filterGenre: 'all',
    search: '',
    movingId: null,
    addPriority: 'normal',
    moveBusy: false,
    editing: null,
    conflictItem: null,
    saving: false,
  };

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(className, text, onClick) {
    const node = element('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  function applyItems(items) {
    state.items = items;
    state.loadError = '';
    render();
    onErrorChange();
  }

  async function load() {
    const result = await api.loadBacklog();
    if (!result?.ok) {
      state.loadError = result?.message || '보관함을 불러오지 못했습니다.';
      onErrorChange();
      return;
    }
    // 창에 초점이 돌아올 때마다 읽으므로, 그대로면 다시 그리지 않아야 누르던 버튼이 사라지지 않는다.
    if (!state.loaded || state.loadError || JSON.stringify(result.items) !== JSON.stringify(state.items)) {
      state.loaded = true;
      applyItems(result.items);
    }
    const latest = state.editing && state.items.find(item => item.id === state.editing.id);
    if (latest && latest._fingerprint !== state.editing._fingerprint) showConflict(latest);
  }

  const matchesSearch = item => {
    const query = state.search.trim().toLowerCase();
    return !query || `${item.title}\n${item.memo}`.toLowerCase().includes(query);
  };

  // 본 것은 종류 필터에서 빠지고 "본 것" 필터와 전체에서만 보인다.
  function matchesFilter(item, key) {
    if (key === 'all') return true;
    if (key === 'seen') return item.priority === 'seen';
    return item.type === key && item.priority !== 'seen';
  }

  // 적을 때 고르는 우선순위. "본 것" 필터를 보는 중이면 새 항목도 본 것으로 들어간다.
  function renderAddPriority() {
    for (const chip of els.addPriority.children) chip.setAttribute('aria-pressed', String(chip.dataset.priority === state.addPriority));
    els.addSeenNote.hidden = state.addPriority !== 'seen';
  }

  function setAddPriority(key) {
    state.addPriority = key;
    renderAddPriority();
  }

  const defaultAddPriority = () => (state.filterType === 'seen' ? 'seen' : 'normal');

  function cycleAddPriority(step) {
    const index = PRIORITIES.findIndex(item => item.key === state.addPriority);
    setAddPriority(PRIORITIES[(index + step + PRIORITIES.length) % PRIORITIES.length].key);
  }

  // 책 분류 칸은 종류가 책일 때만 보인다.
  function syncGenreFields() {
    els.addGenre.hidden = els.addType.value !== 'book';
    els.genreField.hidden = els.fieldType.value !== 'book';
  }

  function createChip(filter, active, count, onClick) {
    const chip = button(`filter-chip${active ? ' is-active' : ''}`, undefined, onClick);
    chip.setAttribute('aria-pressed', String(active));
    chip.append(
      element('span', '', filter.icon ? `${filter.icon} ${filter.label}` : filter.label),
      element('span', 'chip-count', String(count)),
    );
    return chip;
  }

  function renderFilters(found) {
    els.filters.replaceChildren(...FILTERS.map(filter => {
      const count = found.filter(item => matchesFilter(item, filter.key)).length;
      const chip = createChip(filter, state.filterType === filter.key, count, () => {
        state.filterType = filter.key;
        state.filterGenre = 'all';
        if (filter.key === 'seen') setAddPriority('seen');
        else if (state.addPriority === 'seen') setAddPriority('normal');
        els.addType.value = types.some(type => type.key === filter.key) ? filter.key : '';
        els.addGenre.value = '';
        syncGenreFields();
        render();
      });
      chip.dataset.backlogFilter = filter.key;
      return chip;
    }));

    const books = found.filter(item => matchesFilter(item, 'book'));
    els.genreFilters.hidden = state.filterType !== 'book';
    els.genreFilters.replaceChildren(...GENRE_FILTERS.map(filter => {
      const count = filter.key === 'all' ? books.length : books.filter(item => item.genre === filter.key).length;
      const chip = createChip(filter, state.filterGenre === filter.key, count, () => {
        state.filterGenre = filter.key;
        els.addType.value = 'book';
        els.addGenre.value = filter.key === 'all' ? '' : filter.key;
        syncGenreFields();
        render();
      });
      chip.dataset.backlogGenre = filter.key;
      return chip;
    }));
  }

  // "갤러리로"를 누르면 줄 끝이 상태 고르기로 바뀐다.
  function createMoveActions(item) {
    const actions = element('div', 'backlog-actions');
    actions.append(element('span', 'backlog-move-label', '갤러리에 어떻게 넣을까요?'));
    for (const status of statuses) {
      const pick = button('btn btn-secondary btn-sm', status.label, event => {
        // "갤러리로"를 더블클릭하면 두 번째 클릭이 같은 자리에 나타난 상태 버튼을 누르지 않게 한다.
        if (event.detail <= 1) moveItem(item, status);
      });
      pick.dataset.moveStatus = status.key;
      actions.append(pick);
    }
    actions.append(button('btn btn-ghost btn-sm', '취소', () => setMoving(null)));
    return actions;
  }

  function createRowActions(item) {
    const actions = element('div', 'backlog-actions');
    const priority = element('select', 'backlog-priority');
    priority.setAttribute('aria-label', `${item.title} 우선순위`);
    for (const option of PRIORITIES) priority.append(new Option(option.label, option.key));
    priority.value = item.priority;
    priority.addEventListener('change', () => changePriority(item, priority.value));

    const move = button('btn btn-secondary btn-sm backlog-move', '갤러리로', () => setMoving(item.id));
    move.title = '볼 예정 / 보는 중 / 다 봄을 골라 갤러리로 옮기기';
    const remove = button('icon-btn backlog-remove', '✕', () => deleteItem(item));
    remove.title = '보관함에서 지우기';
    remove.setAttribute('aria-label', `${item.title} 보관함에서 지우기`);
    actions.append(priority, move, remove);
    return actions;
  }

  function createRow(item) {
    const row = element('div', 'backlog-row');
    row.dataset.itemId = item.id;
    row.dataset.priority = item.priority;
    const text = button('backlog-text', undefined, () => openModal(item));
    text.title = '눌러서 고치기';
    text.append(element('span', 'backlog-title', item.title));
    if (item.memo) text.append(element('span', 'backlog-memo', item.memo));
    row.append(
      element('span', 'backlog-type', genreLabel(item.genre) || typeLabel(item.type)),
      text,
      state.movingId === item.id ? createMoveActions(item) : createRowActions(item),
    );
    return row;
  }

  function renderEmpty() {
    const total = state.items.length;
    els.empty.replaceChildren(
      element('h2', '', total ? '조건에 맞는 항목이 없습니다' : '보관함이 비어 있습니다'),
      element('p', '', total ? '종류를 "전체"로 바꾸거나 검색어를 지워 보세요.' : '볼까 싶은 것이 떠오르면 위 칸에 제목만 적고 Enter를 누르세요.'),
    );
  }

  function render() {
    const found = state.items.filter(matchesSearch);
    const visible = found.filter(item => matchesFilter(item, state.filterType)
      && (state.filterGenre === 'all' || item.genre === state.filterGenre));
    els.tabCount.textContent = String(state.items.length);
    renderFilters(found);

    els.list.replaceChildren(...PRIORITIES.flatMap(priority => {
      const items = visible.filter(item => item.priority === priority.key);
      if (items.length === 0) return [];
      const group = element('section', 'backlog-group');
      group.dataset.priority = priority.key;
      const heading = element('h2', 'backlog-group-title');
      const glyph = element('span', 'priority-glyph', priority.glyph);
      glyph.setAttribute('aria-hidden', 'true');
      heading.append(glyph, priority.label);
      heading.append(element('span', 'chip-count', String(items.length)));
      group.append(heading, ...items.map(createRow));
      return [group];
    }));

    els.empty.hidden = visible.length > 0;
    if (visible.length === 0) renderEmpty();
  }

  const findRow = id => [...els.list.querySelectorAll('.backlog-row')].find(row => row.dataset.itemId === id);

  function setMoving(id) {
    const previous = state.movingId;
    state.movingId = id;
    render();
    const seen = state.items.find(item => item.id === id)?.priority === 'seen';
    if (id) findRow(id)?.querySelector(seen ? '[data-move-status="done"]' : '[data-move-status]')?.focus();
    else if (previous) findRow(previous)?.querySelector('.backlog-move')?.focus();
  }

  // 실패한 뒤에는 파일의 실제 상태를 다시 보여 준다.
  async function reportFailure(result, fallback) {
    showToast(result?.message || fallback);
    await load();
  }

  async function addItem() {
    const draft = {
      title: els.addTitle.value.trim(),
      memo: els.addMemo.value.trim(),
      type: els.addType.value,
      genre: els.addGenre.value,
      priority: state.addPriority,
    };
    if (!draft.title) {
      els.addTitle.focus();
      return;
    }
    // 저장을 기다리지 않고 바로 다음 제목을 칠 수 있게 먼저 비운다.
    els.addTitle.value = '';
    els.addMemo.value = '';
    els.addTitle.focus();
    const result = await api.addBacklogItem(draft);
    if (!result?.ok) {
      if (!els.addTitle.value && !els.addMemo.value) {
        els.addTitle.value = draft.title;
        els.addMemo.value = draft.memo;
      }
      await reportFailure({ message: `'${draft.title}'을(를) 적지 못했습니다. ${result?.message || ''}` });
      return;
    }
    // 고른 우선순위가 지금 보는 필터와 어긋나면 적은 항목이 안 보이므로 필터를 푼다.
    const hidden = !matchesFilter(draft, state.filterType);
    if (hidden) {
      state.filterType = 'all';
      state.filterGenre = 'all';
    }
    if (!els.addKeep.checked) setAddPriority(defaultAddPriority());
    applyItems(result.items);
    showToast(draft.priority === 'normal'
      ? `'${draft.title}'을(를) 보관함에 적었습니다.`
      : `'${draft.title}'을(를) 보관함에 '${priorityLabel(draft.priority)}'으로 적었습니다.`);
  }

  async function changePriority(item, priority) {
    const result = await api.updateBacklogItem(item.id, { priority });
    if (!result?.ok) {
      await reportFailure(result, '우선순위를 바꾸지 못했습니다.');
      return;
    }
    applyItems(result.items);
    findRow(item.id)?.querySelector('.backlog-priority')?.focus({ preventScroll: true });
  }

  async function moveItem(item, status) {
    if (state.moveBusy) return;
    state.moveBusy = true;
    try {
      const result = await api.moveBacklogItem(item.id, status.key);
      state.movingId = null;
      if (!result?.ok) {
        await reportFailure(result, '갤러리로 옮기지 못했습니다.');
        return;
      }
      applyItems(result.items);
      onMoved(result.works);
      showToast(`'${item.title}'을(를) 갤러리의 '${status.label}'(으)로 옮겼습니다.`);
    } finally {
      state.moveBusy = false;
    }
  }

  async function deleteItem(item) {
    if (!window.confirm(`'${item.title}'을(를) 보관함에서 지울까요?`)) return;
    const result = await api.deleteBacklogItem(item.id, { expectedFingerprint: item._fingerprint });
    if (!result?.ok) {
      await reportFailure(result, '항목을 지우지 못했습니다.');
      return;
    }
    if (state.editing?.id === item.id) closeModal();
    applyItems(result.items);
    showToast('보관함에서 지웠습니다.');
  }

  function showConflict(item) {
    state.conflictItem = item;
    els.conflict.hidden = !item;
  }

  function showFormError(message) {
    els.formError.textContent = message;
    els.formError.hidden = !message;
  }

  function openModal(item) {
    state.editing = item;
    els.fieldTitle.value = item.title;
    els.fieldType.value = item.type;
    els.fieldGenre.value = item.genre;
    syncGenreFields();
    els.fieldPriority.value = item.priority;
    els.fieldMemo.value = item.memo;
    showConflict(null);
    showFormError('');
    els.modal.hidden = false;
    els.fieldMemo.focus();
  }

  function closeModal() {
    const id = state.editing?.id;
    state.editing = null;
    els.modal.hidden = true;
    findRow(id)?.querySelector('.backlog-text').focus({ preventScroll: true });
  }

  async function saveModal({ force = false } = {}) {
    if (!state.editing || state.saving) return;
    const patch = {
      title: els.fieldTitle.value.trim(),
      type: els.fieldType.value,
      genre: els.fieldGenre.value,
      priority: els.fieldPriority.value,
      memo: els.fieldMemo.value.trim(),
    };
    showFormError('');
    state.saving = true;
    els.saveBtn.disabled = true;
    try {
      const result = await api.updateBacklogItem(state.editing.id, patch, {
        expectedFingerprint: state.editing._fingerprint,
        force,
      });
      if (result?.currentItem) {
        showConflict(result.currentItem);
        return;
      }
      if (!result?.ok) {
        // 입력한 글을 잃지 않도록 창을 닫지 않는다.
        showFormError(result?.message || '항목을 저장하지 못했습니다.');
        return;
      }
      applyItems(result.items);
      closeModal();
      showToast('항목을 고쳤습니다.');
    } finally {
      state.saving = false;
      els.saveBtn.disabled = false;
    }
  }

  for (const select of [els.addGenre, els.fieldGenre]) {
    select.append(...genres.map(item => new Option(item.label, item.key)));
    select.value = '';
  }
  els.addPriority.append(...PRIORITIES.map(item => {
    const chip = button('priority-chip', undefined, () => {
      setAddPriority(item.key);
      els.addTitle.focus();
    });
    chip.dataset.priority = item.key;
    const glyph = element('span', 'priority-glyph', item.glyph);
    glyph.setAttribute('aria-hidden', 'true');
    chip.append(glyph, item.label);
    return chip;
  }));
  renderAddPriority();
  // 제목·메모를 치는 중에도 우선순위를 바꿀 수 있다.
  els.addForm.addEventListener('keydown', event => {
    if (!event.ctrlKey || event.isComposing || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    cycleAddPriority(event.key === 'ArrowUp' ? -1 : 1);
  });
  els.addType.addEventListener('change', syncGenreFields);
  els.fieldType.addEventListener('change', syncGenreFields);
  els.addForm.addEventListener('submit', event => {
    event.preventDefault();
    addItem();
  });
  els.search.addEventListener('input', () => {
    state.search = els.search.value;
    render();
  });
  els.form.addEventListener('submit', event => {
    event.preventDefault();
    saveModal();
  });
  els.deleteBtn.addEventListener('click', () => deleteItem(state.editing));
  byId('backlog-cancel').addEventListener('click', closeModal);
  byId('backlog-modal-close').addEventListener('click', closeModal);
  byId('backlog-conflict-reload').addEventListener('click', () => openModal(state.conflictItem));
  byId('backlog-conflict-overwrite').addEventListener('click', () => saveModal({ force: true }));
  els.modal.addEventListener('click', event => {
    if (event.target === els.modal) closeModal();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return;
    if (state.editing) closeModal();
    else if (state.movingId) setMoving(null);
    else return;
    event.preventDefault();
  });

  return {
    load,
    getLoadError: () => state.loadError,
    focusAdd: () => els.addTitle.focus(),
  };
};
