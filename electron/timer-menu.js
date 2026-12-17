// 타이머 팝업 우클릭 메뉴(electron/timer-menu.cjs가 띄운다). 지금 자리에 표시하고 최소화가 켜져 있으면 ✓.
const api = window.timerMenu;
const cells = [...document.querySelectorAll('.cell')];
const compact = document.getElementById('compact');

api.onData((look) => {
  for (const cell of cells) cell.setAttribute('aria-checked', String(cell.dataset.position === look?.position));
  compact.setAttribute('aria-checked', String(look?.compact === true));
  document.getElementById('compact-check').textContent = look?.compact === true ? '✓' : '';
  const box = document.getElementById('menu').getBoundingClientRect();
  api.setSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
  (cells.find((cell) => cell.getAttribute('aria-checked') === 'true') ?? cells[0]).focus();
});

for (const cell of cells) cell.addEventListener('click', () => api.choose({ type: 'position', position: cell.dataset.position }));
compact.addEventListener('click', () => api.choose({ type: 'compact' }));
document.getElementById('hide').addEventListener('click', () => api.choose({ type: 'hide' }));
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') api.choose({ type: 'close' }); });
document.addEventListener('contextmenu', (event) => event.preventDefault());
