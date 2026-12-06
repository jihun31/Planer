'use strict';

(() => {
  const api = window.galleryAPI;
  if (!api) return;

  const TYPE_META = [
    { key: 'all', label: '전체', icon: '' },
    { key: 'book', label: '책', icon: '📚', creatorLabel: '저자', creatorPlaceholder: '예: 프랭크 허버트' },
    { key: 'webnovel', label: '웹소설', icon: '📱', creatorLabel: '작가', creatorPlaceholder: '작가 또는 연재처' },
    { key: 'movie', label: '영화', icon: '🎬', creatorLabel: '감독', creatorPlaceholder: '예: 드니 빌뇌브' },
    { key: 'drama', label: '드라마', icon: '📺', creatorLabel: '연출', creatorPlaceholder: '연출, 극본 또는 방송사' },
    { key: 'anime', label: '애니', icon: '🌸', creatorLabel: '감독', creatorPlaceholder: '감독 또는 제작사' },
    { key: 'comic', label: '만화', icon: '💬', creatorLabel: '작가', creatorPlaceholder: '글·그림 작가' },
    { key: 'game', label: '게임', icon: '🎮', creatorLabel: '개발사', creatorPlaceholder: '개발사 또는 디렉터' },
    { key: 'music', label: '음악', icon: '🎵', creatorLabel: '아티스트', creatorPlaceholder: '예: 라디오헤드' },
    { key: 'other', label: '기타', icon: '✨', creatorLabel: '만든 이', creatorPlaceholder: '만든 이 또는 제작사' },
  ];

  const STATUS_META = [
    { key: 'all', label: '전체' },
    { key: 'planned', label: '볼 예정' },
    { key: 'in_progress', label: '보는 중' },
    { key: 'done', label: '다 봄' },
  ];

  // 책에만 붙는 분류
  const GENRES = [
    { key: 'literature', label: '문학' },
    { key: 'essay', label: '에세이' },
    { key: 'investing', label: '투자·경제' },
    { key: 'humanities', label: '심리·인문' },
    { key: 'science', label: '과학·기술' },
    { key: '', label: '분류 없음' },
  ];

  const genreLabel = key => (key && GENRES.find(item => item.key === key)?.label) || '';
  const typeLabel = key => TYPE_META.find(item => item.key === key)?.label || '기타';
  const typeIcon = key => TYPE_META.find(item => item.key === key)?.icon || '✨';
  const STATUS_ORDER = { planned: 0, in_progress: 1, done: 2 };
  const statusLabel = key => STATUS_META.find(item => item.key === key)?.label || '볼 예정';

  const els = {
    summary: document.getElementById('gallery-summary'),
    galleryTab: document.getElementById('gallery-tab'),
    galleryTabCount: document.getElementById('gallery-tab-count'),
    backlogTab: document.getElementById('backlog-tab'),
    galleryView: document.getElementById('gallery-view'),
    backlogView: document.getElementById('backlog-view'),
    refreshBtn: document.getElementById('refresh-btn'),
    openFolderBtn: document.getElementById('open-folder-btn'),
    addWorkBtn: document.getElementById('add-work-btn'),
    errorBanner: document.getElementById('error-banner'),
    errorBannerText: document.getElementById('error-banner-text'),
    errorReloadBtn: document.getElementById('error-reload-btn'),
    errorFolderBtn: document.getElementById('error-folder-btn'),
    typeFilters: document.getElementById('type-filters'),
    genreFilters: document.getElementById('genre-filters'),
    statusFilters: document.getElementById('status-filters'),
    searchInput: document.getElementById('search-input'),
    sortSelect: document.getElementById('sort-select'),
    cardSize: document.getElementById('card-size'),
    themeSwitch: document.getElementById('theme-switch'),
    grid: document.getElementById('gallery-grid'),
    empty: document.getElementById('gallery-empty'),
    dataDirLabel: document.getElementById('data-dir-label'),
    toast: document.getElementById('toast'),
    modal: document.getElementById('work-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalCloseBtn: document.getElementById('modal-close-btn'),
    modalCancelBtn: document.getElementById('modal-cancel-btn'),
    conflictBanner: document.getElementById('conflict-banner'),
    conflictMessage: document.getElementById('conflict-message'),
    conflictReloadBtn: document.getElementById('conflict-reload-btn'),
    conflictOverwriteBtn: document.getElementById('conflict-overwrite-btn'),
    formError: document.getElementById('form-error'),
    workForm: document.getElementById('work-form'),
    coverDropzone: document.getElementById('cover-dropzone'),
    coverPreview: document.getElementById('cover-preview'),
    coverPlaceholder: document.getElementById('cover-placeholder'),
    coverFileInput: document.getElementById('cover-file-input'),
    coverPickBtn: document.getElementById('cover-pick-btn'),
    coverClearBtn: document.getElementById('cover-clear-btn'),
    coverPathHint: document.getElementById('cover-path-hint'),
    fieldType: document.getElementById('field-type'),
    genreField: document.getElementById('genre-field'),
    fieldGenre: document.getElementById('field-genre'),
    fieldYear: document.getElementById('field-year'),
    fieldTitle: document.getElementById('field-title'),
    creatorLabel: document.getElementById('creator-label'),
    fieldCreator: document.getElementById('field-creator'),
    statusPicker: document.getElementById('status-picker'),
    ratingPicker: document.getElementById('rating-picker'),
    ratingValue: document.getElementById('rating-value'),
    ratingClearBtn: document.getElementById('rating-clear-btn'),
    fieldProgress: document.getElementById('field-progress'),
    fieldMemo: document.getElementById('field-memo'),
    deleteWorkBtn: document.getElementById('delete-work-btn'),
    saveWorkBtn: document.getElementById('save-work-btn'),
  };

  const state = {
    view: 'gallery',
    works: [],
    dataDir: '',
    loadError: '',
    filterType: 'all',
    filterGenre: 'all',
    filterStatus: 'all',
    search: '',
    sort: 'updated',
    modalOpen: false,
    editingId: null,
    editingFingerprint: null,
    conflictWork: null,
    draftCover: '',
    draftCoverSrc: '',
    draftStatus: 'planned',
    draftRating: null,
    saving: false,
    loading: false,
  };

  const coverCache = new Map();
  let toastTimer = null;

  function showToast(message) {
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.hidden = false;
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2400);
  }

  async function resolveCoverSrc(cover) {
    if (!cover) return '';
    if (coverCache.has(cover)) return coverCache.get(cover);
    const pending = api.readCover(cover).then(result => (result && result.ok ? result.src : '')).catch(() => '');
    coverCache.set(cover, pending);
    const src = await pending;
    coverCache.set(cover, src);
    return src;
  }

  function matchesSearch(work, query) {
    if (!query) return true;
    const target = [work.title, work.creator, work.progress, work.memo, work.year != null ? String(work.year) : '']
      .join(' ')
      .toLowerCase();
    return target.includes(query);
  }

  const matchesGenre = work => state.filterGenre === 'all' || work.genre === state.filterGenre;

  function filteredWorks() {
    const query = state.search.trim().toLowerCase();
    const list = state.works.filter(work => {
      if (state.filterType !== 'all' && work.type !== state.filterType) return false;
      if (!matchesGenre(work)) return false;
      if (state.filterStatus !== 'all' && work.status !== state.filterStatus) return false;
      return matchesSearch(work, query);
    });

    const sorted = [...list];
    const byUpdated = (a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    if (state.sort === 'status-done' || state.sort === 'status-planned') {
      // 상태 안에서는 최근 수정순이다.
      const direction = state.sort === 'status-done' ? -1 : 1;
      sorted.sort((a, b) => direction * (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]) || byUpdated(a, b));
    } else if (state.sort === 'rating') {
      sorted.sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.title.localeCompare(b.title, 'ko'));
    } else if (state.sort === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'ko'));
    } else if (state.sort === 'year') {
      sorted.sort((a, b) => (b.year ?? -1) - (a.year ?? -1) || a.title.localeCompare(b.title, 'ko'));
    } else {
      sorted.sort(byUpdated);
    }
    return sorted;
  }

  function renderFilters() {
    const query = state.search.trim().toLowerCase();

    els.typeFilters.replaceChildren();
    for (const item of TYPE_META) {
      const count = state.works.filter(work => {
        if (item.key !== 'all' && work.type !== item.key) return false;
        if (state.filterStatus !== 'all' && work.status !== state.filterStatus) return false;
        return matchesSearch(work, query);
      }).length;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `filter-chip${state.filterType === item.key ? ' is-active' : ''}`;
      btn.dataset.typeFilter = item.key;
      btn.setAttribute('aria-pressed', String(state.filterType === item.key));

      const labelSpan = document.createElement('span');
      labelSpan.textContent = item.icon ? `${item.icon} ${item.label}` : item.label;
      const countSpan = document.createElement('span');
      countSpan.className = 'chip-count';
      countSpan.textContent = String(count);

      btn.append(labelSpan, countSpan);
      btn.addEventListener('click', () => {
        state.filterType = item.key;
        state.filterGenre = 'all';
        renderAll();
      });
      els.typeFilters.append(btn);
    }

    els.genreFilters.hidden = state.filterType !== 'book';
    const books = state.works.filter(work => work.type === 'book'
      && (state.filterStatus === 'all' || work.status === state.filterStatus)
      && matchesSearch(work, query));
    els.genreFilters.replaceChildren(...[{ key: 'all', label: '책 전체' }, ...GENRES].map(item => {
      const active = state.filterGenre === item.key;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `filter-chip${active ? ' is-active' : ''}`;
      btn.dataset.genreFilter = item.key;
      btn.setAttribute('aria-pressed', String(active));
      const countSpan = document.createElement('span');
      countSpan.className = 'chip-count';
      countSpan.textContent = String(item.key === 'all' ? books.length : books.filter(work => work.genre === item.key).length);
      btn.append(item.label, countSpan);
      btn.addEventListener('click', () => {
        state.filterGenre = item.key;
        renderAll();
      });
      return btn;
    }));

    els.statusFilters.replaceChildren();
    for (const item of STATUS_META) {
      const count = state.works.filter(work => {
        if (state.filterType !== 'all' && work.type !== state.filterType) return false;
        if (!matchesGenre(work)) return false;
        if (item.key !== 'all' && work.status !== item.key) return false;
        return matchesSearch(work, query);
      }).length;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `filter-chip${state.filterStatus === item.key ? ' is-active' : ''}`;
      btn.dataset.statusFilter = item.key;
      btn.setAttribute('aria-pressed', String(state.filterStatus === item.key));

      const labelSpan = document.createElement('span');
      labelSpan.textContent = item.label;
      const countSpan = document.createElement('span');
      countSpan.className = 'chip-count';
      countSpan.textContent = String(count);

      btn.append(labelSpan, countSpan);
      btn.addEventListener('click', () => {
        state.filterStatus = item.key;
        renderAll();
      });
      els.statusFilters.append(btn);
    }
  }

  function createCoverFallback(work) {
    const box = document.createElement('div');
    box.className = `work-cover-fallback type-${work.type}`;
    const icon = document.createElement('span');
    icon.className = 'work-cover-fallback-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = typeIcon(work.type);
    const title = document.createElement('span');
    title.className = 'work-cover-fallback-title';
    title.textContent = work.title;
    box.append(icon, title);
    return box;
  }

  function createStarsRow(rating) {
    const row = document.createElement('span');
    row.className = 'work-rating-row';
    row.setAttribute('aria-label', `별점 ${rating}`);
    const full = Math.floor(rating);
    const filled = document.createElement('span');
    filled.className = 'stars-filled';
    filled.textContent = '★'.repeat(full) + (rating - full >= 0.5 ? '½' : '');
    row.append(filled);
    return row;
  }

  function createCardFooter(work) {
    const body = document.createElement('div');
    body.className = 'work-body';

    if (work.status === 'done' && work.rating != null) {
      body.append(createStarsRow(work.rating));
    } else if (work.status === 'in_progress' && work.progress) {
      const progress = document.createElement('span');
      progress.className = 'work-progress';
      progress.textContent = work.progress;
      body.append(progress);
    } else {
      const status = document.createElement('span');
      status.className = 'work-status-text';
      status.textContent = statusLabel(work.status);
      body.append(status);
    }

    if (work.memo) {
      const memo = document.createElement('span');
      memo.className = 'work-memo-mark';
      memo.textContent = '✎';
      memo.title = '감상 메모 있음';
      body.append(memo);
    }
    return body;
  }

  function createWorkCard(work) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'work-card';
    card.dataset.workId = work.id;
    card.dataset.type = work.type;
    card.dataset.status = work.status;

    const metaParts = [genreLabel(work.genre) || typeLabel(work.type)];
    if (work.creator) metaParts.push(work.creator);
    if (work.year != null) metaParts.push(String(work.year));
    card.title = `${work.title}
${metaParts.join(' · ')}`;

    const coverBox = document.createElement('div');
    coverBox.className = 'work-cover-box';
    const fallback = createCoverFallback(work);
    coverBox.append(fallback);

    if (work.cover) {
      resolveCoverSrc(work.cover).then(src => {
        if (!src || !coverBox.isConnected) return;
        const img = document.createElement('img');
        img.className = 'work-cover-img';
        img.src = src;
        img.alt = `${work.title} 표지`;
        fallback.replaceWith(img);
      });
    }

    if (work.status === 'in_progress' || work.status === 'planned') {
      const nowBadge = document.createElement('span');
      nowBadge.className = `badge-now${work.status === 'planned' ? ' is-planned' : ''}`;
      nowBadge.textContent = statusLabel(work.status);
      coverBox.append(nowBadge);
    }

    const hover = document.createElement('div');
    hover.className = 'work-hover';
    const title = document.createElement('h3');
    title.className = 'work-title';
    title.textContent = work.title;
    const meta = document.createElement('p');
    meta.className = 'work-meta';
    meta.textContent = metaParts.join(' · ');
    hover.append(title, meta);
    coverBox.append(hover);

    card.append(coverBox, createCardFooter(work));
    card.addEventListener('click', () => openModal(work));
    return card;
  }

  function renderGrid() {
    const visible = filteredWorks();
    const total = state.works.length;
    els.galleryTabCount.textContent = String(total);
    if (state.view === 'gallery') {
      els.summary.textContent = total === 0
        ? '책·영화·음악을 표지와 함께 모아 봅니다.'
        : visible.length === total
          ? `총 ${total}개의 작품`
          : `${total}개 중 ${visible.length}개 표시`;
    }

    els.grid.replaceChildren();
    if (visible.length === 0) {
      els.grid.hidden = true;
      els.empty.hidden = false;
      els.empty.replaceChildren();

      const heading = document.createElement('h2');
      const desc = document.createElement('p');
      const actions = document.createElement('div');
      actions.className = 'empty-actions';

      if (total === 0) {
        heading.textContent = '아직 담긴 작품이 없습니다';
        desc.textContent = '오른쪽 위 "작품 추가" 버튼으로 직접 넣거나, Claude에게 작품 이름과 감상을 말해 로컬 works.json에 추가해 보세요.';
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'btn btn-primary';
        addBtn.textContent = '＋ 첫 작품 추가하기';
        addBtn.addEventListener('click', () => openModal(null));
        actions.append(addBtn);
      } else {
        heading.textContent = '조건에 맞는 작품이 없습니다';
        desc.textContent = '선택한 종류·상태 필터나 검색어를 초기화하면 전체 작품을 볼 수 있습니다.';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'btn btn-secondary';
        resetBtn.textContent = '필터 초기화';
        resetBtn.addEventListener('click', () => {
          state.filterType = 'all';
          state.filterGenre = 'all';
          state.filterStatus = 'all';
          state.search = '';
          els.searchInput.value = '';
          renderAll();
        });
        actions.append(resetBtn);
      }

      els.empty.append(heading, desc, actions);
      return;
    }

    els.empty.hidden = true;
    els.grid.hidden = false;
    const fragment = document.createDocumentFragment();
    for (const work of visible) {
      fragment.append(createWorkCard(work));
    }
    els.grid.append(fragment);
  }

  function renderErrorBanner() {
    const message = state.view === 'backlog' ? backlog.getLoadError() : state.loadError;
    els.errorBannerText.textContent = message;
    els.errorBanner.hidden = !message;
  }

  function renderAll() {
    renderErrorBanner();
    renderFilters();
    renderGrid();
    els.dataDirLabel.textContent = state.dataDir ? `저장 폴더: ${state.dataDir}` : '';
  }

  const backlog = window.createBacklogView({
    api,
    types: TYPE_META.filter(item => item.key !== 'all'),
    genres: GENRES,
    statuses: STATUS_META.filter(item => item.key !== 'all'),
    showToast,
    onErrorChange: renderErrorBanner,
    onMoved: works => {
      state.works = works;
      renderAll();
    },
  });

  function showView(view) {
    state.view = view;
    const isBacklog = view === 'backlog';
    els.galleryView.hidden = isBacklog;
    els.backlogView.hidden = !isBacklog;
    els.addWorkBtn.hidden = isBacklog;
    els.galleryTab.setAttribute('aria-pressed', String(!isBacklog));
    els.backlogTab.setAttribute('aria-pressed', String(isBacklog));
    if (isBacklog) els.summary.textContent = '볼까 싶은 것을 적어 두고, 볼 것이 필요할 때 꺼냅니다.';
    renderAll();
    window.scrollTo(0, 0);
    if (isBacklog) backlog.focusAdd();
  }

  function loadAll(options) {
    return Promise.all([loadGallery(options), backlog.load()]);
  }

  function updateCreatorHints() {
    els.genreField.hidden = els.fieldType.value !== 'book';
    const meta = TYPE_META.find(item => item.key === els.fieldType.value) || TYPE_META[TYPE_META.length - 1];
    els.creatorLabel.textContent = meta.creatorLabel || '만든 이';
    els.fieldCreator.placeholder = meta.creatorPlaceholder || '저자, 감독, 아티스트';
  }

  function setDraftStatus(status) {
    state.draftStatus = status;
    for (const btn of els.statusPicker.querySelectorAll('.segmented-btn')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.status === status));
    }
  }

  function setDraftRating(rating) {
    state.draftRating = rating;
    for (const btn of els.ratingPicker.querySelectorAll('.star-btn')) {
      const value = Number(btn.dataset.value);
      btn.classList.toggle('is-filled', rating != null && value <= Math.ceil(rating));
    }
    els.ratingValue.textContent = rating != null ? `${rating} / 5` : '미입력';
    els.ratingClearBtn.hidden = rating == null;
  }

  function setDraftCover(cover, src) {
    state.draftCover = cover || '';
    state.draftCoverSrc = src || '';
    if (src) {
      els.coverPreview.src = src;
      els.coverPreview.hidden = false;
      els.coverPlaceholder.hidden = true;
      els.coverClearBtn.hidden = false;
    } else {
      els.coverPreview.removeAttribute('src');
      els.coverPreview.hidden = true;
      els.coverPlaceholder.hidden = false;
      els.coverClearBtn.hidden = !state.draftCover;
    }
    els.coverPathHint.textContent = state.draftCover ? state.draftCover : 'JPG, PNG, WEBP, GIF, AVIF 지원';
  }

  function setFormError(message) {
    if (!message) {
      els.formError.hidden = true;
      els.formError.textContent = '';
      return;
    }
    els.formError.textContent = message;
    els.formError.hidden = false;
  }

  function setConflict(work, message) {
    state.conflictWork = work || null;
    if (!work) {
      els.conflictBanner.hidden = true;
      return;
    }
    els.conflictMessage.textContent = message || '이 작품이 외부 파일(works.json)에서 변경되었습니다. 어떻게 할까요?';
    els.conflictBanner.hidden = false;
  }

  function populateFormFromWork(work) {
    state.editingId = work ? work.id : null;
    state.editingFingerprint = work ? work._fingerprint || null : null;
    els.modalTitle.textContent = work ? '작품 수정' : '작품 추가';
    els.deleteWorkBtn.hidden = !work;

    els.fieldType.value = work ? work.type : (state.filterType !== 'all' ? state.filterType : 'book');
    updateCreatorHints();
    els.fieldGenre.value = work ? work.genre : (state.filterGenre !== 'all' ? state.filterGenre : '');
    els.fieldTitle.value = work ? work.title : '';
    els.fieldCreator.value = work ? work.creator : '';
    els.fieldYear.value = work && work.year != null ? String(work.year) : '';
    setDraftStatus(work ? work.status : (state.filterStatus !== 'all' ? state.filterStatus : 'planned'));
    setDraftRating(work ? work.rating : null);
    els.fieldProgress.value = work ? work.progress : '';
    els.fieldMemo.value = work ? work.memo : '';

    setFormError('');
    setConflict(null);
    setDraftCover(work ? work.cover : '', '');
    if (work && work.cover) {
      const targetCover = work.cover;
      resolveCoverSrc(targetCover).then(src => {
        if (state.modalOpen && state.draftCover === targetCover && src) {
          setDraftCover(targetCover, src);
        }
      });
    }
  }

  function openModal(work) {
    populateFormFromWork(work);
    state.modalOpen = true;
    els.modal.hidden = false;
    setTimeout(() => els.fieldTitle.focus(), 0);
  }

  function closeModal() {
    state.modalOpen = false;
    state.editingId = null;
    state.editingFingerprint = null;
    state.conflictWork = null;
    els.modal.hidden = true;
    els.coverDropzone.classList.remove('is-dragover');
  }

  async function importCoverFile(file) {
    if (!file) return;
    setFormError('');
    try {
      const buffer = await file.arrayBuffer();
      const hint = els.fieldTitle.value.trim() || file.name || 'cover';
      const result = await api.saveCover(buffer, hint);
      if (!result || !result.ok) {
        setFormError(result?.message || '표지 이미지를 저장하지 못했습니다.');
        return;
      }
      coverCache.set(result.cover, result.src);
      setDraftCover(result.cover, result.src);
      showToast('표지 이미지를 저장했습니다.');
    } catch {
      setFormError('표지 이미지를 읽지 못했습니다.');
    }
  }

  async function loadGallery({ notify = false } = {}) {
    if (state.loading) return;
    state.loading = true;
    try {
      const result = await api.load();
      if (result?.dataDir) state.dataDir = result.dataDir;
      if (!result || !result.ok) {
        state.loadError = result?.message || '작품 목록을 불러오지 못했습니다.';
        renderAll();
        return;
      }

      const prevFingerprintMap = new Map(state.works.map(item => [item.id, item._fingerprint]));
      state.loadError = '';
      state.works = Array.isArray(result.works) ? result.works : [];

      for (const work of state.works) {
        if (work.cover && prevFingerprintMap.get(work.id) !== work._fingerprint) {
          coverCache.delete(work.cover);
        }
      }

      if (state.modalOpen && state.editingId) {
        const latest = state.works.find(item => item.id === state.editingId);
        if (latest && state.editingFingerprint && latest._fingerprint !== state.editingFingerprint) {
          setConflict(latest, '열려 있는 작품이 외부 파일(works.json)에서 변경되었습니다.');
        }
      }

      renderAll();
      if (notify) showToast('파일 변경을 반영했습니다.');
    } finally {
      state.loading = false;
    }
  }

  async function submitWork({ force = false } = {}) {
    if (state.saving) return;
    setFormError('');
    const title = els.fieldTitle.value.trim();
    if (!title) {
      setFormError('작품 제목을 입력해 주세요.');
      els.fieldTitle.focus();
      return;
    }

    const yearRaw = els.fieldYear.value.trim();
    let year = null;
    if (yearRaw !== '') {
      const parsedYear = Number(yearRaw);
      if (!Number.isInteger(parsedYear) || parsedYear < 0 || parsedYear > 9999) {
        setFormError('연도는 숫자로 입력해 주세요. (예: 2024)');
        els.fieldYear.focus();
        return;
      }
      year = parsedYear;
    }

    const payload = {
      ...(state.editingId ? { id: state.editingId } : {}),
      type: els.fieldType.value,
      genre: els.fieldGenre.value,
      title,
      creator: els.fieldCreator.value.trim(),
      year,
      cover: state.draftCover,
      status: state.draftStatus,
      rating: state.draftRating,
      progress: els.fieldProgress.value.trim(),
      memo: els.fieldMemo.value,
    };

    state.saving = true;
    els.saveWorkBtn.disabled = true;
    try {
      const result = await api.upsertWork(payload, {
        expectedFingerprint: state.editingFingerprint,
        force,
      });
      if (!result || !result.ok) {
        if (result?.code === 'conflict' && result.currentWork) {
          setConflict(result.currentWork, '저장하려는 사이에 이 작품이 외부 파일에서 바뀌었습니다.');
          return;
        }
        setFormError(result?.message || '작품을 저장하지 못했습니다.');
        return;
      }

      state.works = result.works;
      state.loadError = '';
      closeModal();
      renderAll();
      showToast(payload.id ? '작품을 수정했습니다.' : '새 작품을 추가했습니다.');
    } finally {
      state.saving = false;
      els.saveWorkBtn.disabled = false;
    }
  }

  async function handleDelete() {
    if (!state.editingId || state.saving) return;
    const target = state.works.find(item => item.id === state.editingId);
    if (!window.confirm(`'${target?.title || '이 작품'}'을(를) 목록에서 삭제할까요?`)) return;

    state.saving = true;
    els.deleteWorkBtn.disabled = true;
    try {
      const result = await api.deleteWork(state.editingId, {
        expectedFingerprint: state.editingFingerprint,
      });
      if (!result || !result.ok) {
        if (result?.code === 'conflict' && result.currentWork) {
          setConflict(result.currentWork, '삭제하려는 사이에 이 작품이 외부 파일에서 바뀌었습니다. 최신 내용을 먼저 확인해 주세요.');
          return;
        }
        setFormError(result?.message || '작품을 삭제하지 못했습니다.');
        return;
      }
      state.works = result.works;
      closeModal();
      renderAll();
      showToast('작품을 삭제했습니다.');
    } finally {
      state.saving = false;
      els.deleteWorkBtn.disabled = false;
    }
  }

  // Event bindings
  els.addWorkBtn.addEventListener('click', () => openModal(null));
  els.galleryTab.addEventListener('click', () => showView('gallery'));
  els.backlogTab.addEventListener('click', () => showView('backlog'));
  els.refreshBtn.addEventListener('click', () => loadAll({ notify: true }));
  els.errorReloadBtn.addEventListener('click', () => loadAll({ notify: true }));

  const openFolder = async () => {
    const result = await api.openDataFolder();
    if (!result?.ok) showToast('데이터 폴더를 열지 못했습니다.');
  };
  els.openFolderBtn.addEventListener('click', openFolder);
  els.errorFolderBtn.addEventListener('click', openFolder);

  els.searchInput.addEventListener('input', event => {
    state.search = event.target.value;
    renderAll();
  });

  els.sortSelect.addEventListener('change', event => {
    state.sort = event.target.value;
    renderGrid();
  });

  els.themeSwitch.addEventListener('click', event => {
    const btn = event.target.closest('[data-theme-choice]');
    if (!btn) return;
    const label = window.galleryTheme?.set(btn.dataset.themeChoice);
    if (label) showToast(`테마: ${label}`);
  });

  const CARD_SIZE_KEY = 'planer-gallery-card-size';
  const applyCardSize = value => els.grid.style.setProperty('--card-min', `${value}px`);
  try {
    const saved = Number(localStorage.getItem(CARD_SIZE_KEY));
    if (saved >= 100 && saved <= 200) els.cardSize.value = String(saved);
  } catch { /* 저장소를 못 쓰면 기본 크기 */ }
  applyCardSize(els.cardSize.value);
  els.cardSize.addEventListener('input', () => {
    applyCardSize(els.cardSize.value);
    try { localStorage.setItem(CARD_SIZE_KEY, els.cardSize.value); } catch { /* 이번 창에서만 적용 */ }
  });

  els.modalCloseBtn.addEventListener('click', closeModal);
  els.modalCancelBtn.addEventListener('click', closeModal);
  els.modal.addEventListener('click', event => {
    if (event.target === els.modal) closeModal();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.modalOpen) {
      event.preventDefault();
      closeModal();
    }
  });

  els.fieldGenre.append(...GENRES.map(item => new Option(item.label, item.key)));
  els.fieldType.addEventListener('change', updateCreatorHints);

  els.statusPicker.addEventListener('click', event => {
    const btn = event.target.closest('.segmented-btn');
    if (!btn) return;
    setDraftStatus(btn.dataset.status);
  });

  els.ratingPicker.addEventListener('click', event => {
    const btn = event.target.closest('.star-btn');
    if (!btn) return;
    const value = Number(btn.dataset.value);
    setDraftRating(state.draftRating === value ? null : value);
  });

  els.ratingClearBtn.addEventListener('click', () => setDraftRating(null));

  els.coverPickBtn.addEventListener('click', () => els.coverFileInput.click());
  els.coverDropzone.addEventListener('click', () => els.coverFileInput.click());
  els.coverDropzone.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      els.coverFileInput.click();
    }
  });

  els.coverFileInput.addEventListener('change', event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) importCoverFile(file);
  });

  els.coverClearBtn.addEventListener('click', () => setDraftCover('', ''));

  const stopDrag = event => {
    event.preventDefault();
    event.stopPropagation();
  };

  els.coverDropzone.addEventListener('dragenter', event => {
    stopDrag(event);
    els.coverDropzone.classList.add('is-dragover');
  });
  els.coverDropzone.addEventListener('dragover', event => {
    stopDrag(event);
    els.coverDropzone.classList.add('is-dragover');
  });
  els.coverDropzone.addEventListener('dragleave', event => {
    stopDrag(event);
    els.coverDropzone.classList.remove('is-dragover');
  });
  els.coverDropzone.addEventListener('drop', event => {
    stopDrag(event);
    els.coverDropzone.classList.remove('is-dragover');
    const file = event.dataTransfer?.files?.[0];
    if (file) importCoverFile(file);
  });

  window.addEventListener('paste', event => {
    if (!state.modalOpen) return;
    const items = event.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          importCoverFile(file);
          return;
        }
      }
    }
  });

  els.conflictReloadBtn.addEventListener('click', () => {
    if (state.conflictWork) {
      populateFormFromWork(state.conflictWork);
      showToast('최신 파일 내용을 불러왔습니다.');
    }
  });

  els.conflictOverwriteBtn.addEventListener('click', () => {
    submitWork({ force: true });
  });

  els.workForm.addEventListener('submit', event => {
    event.preventDefault();
    submitWork({ force: false });
  });

  els.deleteWorkBtn.addEventListener('click', handleDelete);

  window.addEventListener('focus', () => {
    loadAll({ notify: false });
  });

  api.onExternalChange(() => {
    loadAll({ notify: true });
  });

  loadAll({ notify: false });
})();
