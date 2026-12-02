'use strict';

// 작품 갤러리 창의 테마. <head>에서 먼저 불러 첫 화면부터 고른 색으로 그린다.
(() => {
  const KEY = 'planer-gallery-theme';
  const LABELS = { auto: '자동', dark: '다크', light: '라이트', sepia: '세피아' };
  const root = document.documentElement;
  const lightQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

  function read() {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved && LABELS[saved]) return saved;
    } catch { /* 저장소를 못 쓰면 기본값 */ }
    return 'dark';
  }

  let choice = read();

  function apply() {
    root.dataset.theme = choice === 'auto' ? (lightQuery?.matches ? 'light' : 'dark') : choice;
    for (const button of document.querySelectorAll('[data-theme-choice]')) {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === choice));
    }
  }

  function set(next) {
    if (!LABELS[next]) return '';
    choice = next;
    try { localStorage.setItem(KEY, next); } catch { /* 이번 창에서만 적용 */ }
    apply();
    return LABELS[next];
  }

  lightQuery?.addEventListener?.('change', () => {
    if (choice === 'auto') apply();
  });
  document.addEventListener('DOMContentLoaded', apply);
  apply();

  window.galleryTheme = { set, get: () => choice };
})();
