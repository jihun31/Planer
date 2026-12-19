// 항상 위 타이머 창. data.mode: 'elapsed' 기록·통제 타이머 | 'rest' 휴식 | 'session' 타이머 없이 같이 집중 세션 팝업만
// | 'idle' 팝업 '항상'의 멈춤(data.idleView: 배지 묶음·최근 활동·정지 후 요청·멈춘 시각, 아래 renderAlways).
// data.session이 있으면 같이 집중 세션 모양으로 그린다. 규칙은 src/features/groups/focusPopupModel.mjs와 같다
// (이 창은 모듈을 불러오지 못해 따로 적었다. 바꿀 때 함께 바꾼다).
const WAITING_COLOR = '#ea580c';
const OVER_COLOR = '#ea580c';
const DONE_COLOR = '#16a34a';
let data = null;
let intervalId = null;
let expiredKey = null;
let pickKey = '';

const el = (id) => document.getElementById(id);

function fmtElapsed(s) {
  const h   = Math.floor(s / 3600);
  const m   = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}

// 세션 시계: 끝나기 전에는 남은 시간(올림), 끝난 뒤에는 + 지난 시간
function sessionClock(endTs, now) {
  if (now >= endTs) return { ended: true, text: '+' + fmtElapsed(Math.floor((now - endTs) / 1000)) };
  return { ended: false, text: fmtElapsed(Math.ceil((endTs - now) / 1000)) };
}

function setText(id, text) {
  const node = el(id);
  if (node.textContent !== text) node.textContent = text;
}

function applyColor(c) {
  document.body.style.borderColor = c;
  el('dot').style.background = c;
  el('time').style.color = c;
  el('start-label').style.color = c;
  el('session-label').style.color = c;
  el('stop-btn').style.color = c;
  el('stop-btn').style.borderColor = c;
}

// 타이머가 꺼져 있을 때 활동 선택 칸(최소화에서는 칸 없이 '시작'이 고른 활동을 켠다)
function showPicker(session) {
  const key = session.key + '|' + session.choice + '|' + session.choices.map((c) => c.id + ':' + c.name).join(',');
  const label = el('session-label');
  if (pickKey === key && label.querySelector('select')) return;
  pickKey = key;
  label.textContent = '';
  if (!session.choices.length) return;
  const select = document.createElement('select');
  select.id = 'session-pick';
  select.setAttribute('aria-label', '공부할 활동');
  for (const choice of session.choices) {
    const option = document.createElement('option');
    option.value = choice.id;
    option.textContent = choice.name;
    select.append(option);
  }
  select.value = session.choice;
  select.addEventListener('change', () => {
    window.electronAPI.sendFocusPopupCommand({ type: 'pick', key: session.key, activityId: select.value });
    select.blur();
  });
  label.append(select);
}

function showLabel(text) {
  const label = el('session-label');
  if (label.querySelector('select')) { label.textContent = ''; pickKey = ''; }
  setText('session-label', text);
}

// 휴식이 끝나면 닫지 않고 +지난 시간을 센다. 버튼은 돌아갈 활동(▶ 이름)·다음 활동('항상')·휴식 마치기 중 하나.
function renderRest(now) {
  const { startTs, endTs, key, session } = data;
  const seconds = endTs === null ? Math.floor((now - startTs) / 1000) : Math.ceil((endTs - now) / 1000);
  const over = endTs !== null && now >= endTs;
  if (document.body.dataset.over !== String(over)) {
    document.body.dataset.over = String(over);
    const button = el('stop-btn');
    button.classList.toggle('fill', over);
    button.style.background = over ? OVER_COLOR : '';
    applyColor(over ? OVER_COLOR : data.color);
    button.dataset.action = !over ? 'end' : data.returnName ? 'back' : data.always ? 'other' : 'finish';
    setText('stop-btn', !over ? '휴식 마치기' : data.returnName ? '▶ ' + data.returnName : data.always ? '다음 활동' : '휴식 마치기');
    button.title = over && data.returnName ? data.returnName + ' 시작' : '';
    setText('name', over ? '휴식 끝' : data.actName);
    if (!over) showLabel('');
  }
  if (over) {
    setText('time', '+' + fmtElapsed(Math.floor((now - endTs) / 1000)));
    showLabel(data.action || Math.round((endTs - startTs) / 60000) + '분 휴식 끝');
  } else setText('time', fmtElapsed(Math.max(0, seconds)));
  if (session && !over) {
    const clock = sessionClock(session.endTs, now);
    showLabel(clock.ended ? '🔥 세션 끝' : '🔥 세션 ' + clock.text + ' 남음');
    // 최소화에는 작은 줄이 없어 이름 자리에 세션 시간을 보인다.
    setText('name', data.compact ? '🔥 ' + (clock.ended ? '끝' : clock.text) : data.actName);
  }
  if (!over || expiredKey === key) return;
  expiredKey = key;
  window.electronAPI.sendRestPopupCommand({ type: 'expire', key });
}

function renderSession(now) {
  const session = data.session;
  const clock = sessionClock(session.endTs, now);
  // 기록·통제 타이머 데이터에는 mode가 없다(메인 프로세스가 휴식·세션만 표시한다).
  const running = data.mode !== 'session';
  const title = data.compact ? session.title : '🔥 ' + session.title;
  let color;
  const button = el('stop-btn');
  if (running) {
    color = clock.ended ? DONE_COLOR : data.color;
    setText('time', clock.text);
    showLabel(data.actName + ' · ' + fmtElapsed(Math.max(0, Math.floor((now - data.startTs) / 1000))));
    setText('stop-btn', '■ 정지');
    button.dataset.action = 'stop';
  } else if (clock.ended) {
    color = DONE_COLOR;
    setText('time', '끝!');
    showLabel(session.durationMin + '분 세션 종료');
    setText('stop-btn', '닫기');
    button.dataset.action = 'close';
  } else {
    color = WAITING_COLOR;
    setText('time', clock.text);
    if (data.compact) showLabel('');
    else showPicker(session);
    setText('stop-btn', session.again ? '다시' : '시작');
    button.dataset.action = 'start';
  }
  const waiting = !running && !clock.ended;
  button.classList.toggle('fill', waiting);
  button.style.background = waiting ? color : '';
  button.disabled = waiting && !session.choice;
  document.body.dataset.waiting = String(waiting);
  document.body.dataset.live = String(running);
  setText('name', title);
  el('close-btn').title = !running && clock.ended ? '닫기' : '숨기기';
  applyColor(color);
}

function render() {
  if (!data) return;
  const now = Date.now();
  if (data.mode === 'idle') { renderIdleClock(now); return; }
  if (data.mode === 'rest') { renderRest(now); return; }
  if (data.session) { renderSession(now); return; }
  if (data.startTs !== null) setText('time', fmtElapsed(Math.floor((now - data.startTs) / 1000)));
}

window.electronAPI.onTimerData((next) => {
  data = next;
  if (intervalId) clearInterval(intervalId);
  document.body.dataset.over = 'false';
  document.body.dataset.always = String(data.always === true);
  if (data.mode === 'idle') {
    document.body.dataset.mode = 'idle';
    document.body.dataset.compact = String(data.compact === true);
    document.body.dataset.session = 'false';
    document.body.dataset.waiting = 'false';
    document.body.style.borderColor = '';
    renderAlways();
    intervalId = setInterval(render, 1000);
    return;
  }
  // 멈춤에서 타이머·휴식으로 바뀌면 펼친 칸을 접는다(정지 요청 key는 남겨 같은 요청을 다시 펼치지 않는다).
  document.body.dataset.panel = 'false';
  Object.assign(always, { view: 'idle', panelPrompt: null, shown: '' });
  const isRest = data.mode === 'rest';
  const session = data.session && typeof data.session.endTs === 'number' ? data.session : null;
  data.session = session;
  const isCompact = data.compact === true;
  // 펫 그림은 최소화가 아닌 팝업에만(기록·통제·휴식·세션 모두). 그림이 바뀌는 시각은 메인 프로세스가 정해 다시 보낸다.
  const pet = !isCompact && data.pet && typeof data.pet.src === 'string' ? data.pet : null;
  document.body.dataset.mode = isRest ? 'rest' : data.mode === 'session' ? 'session' : 'elapsed';
  document.body.dataset.compact = isCompact ? 'true' : 'false';
  document.body.dataset.pet = pet ? 'true' : 'false';
  document.body.dataset.session = session ? 'true' : 'false';
  document.body.dataset.waiting = 'false';
  document.body.dataset.live = 'true';
  const header = el('header');
  const timeEl = el('time');
  const closeBtn = el('close-btn');
  const startLabelEl = el('start-label');
  const sessionLabelEl = el('session-label');
  const stopBtn = el('stop-btn');
  if (isCompact) header.insertBefore(timeEl, closeBtn);
  else if (pet) el('pet-col').append(timeEl, sessionLabelEl, stopBtn);
  else startLabelEl.before(timeEl);
  if (!pet) {
    startLabelEl.after(sessionLabelEl);
    sessionLabelEl.after(stopBtn);
  }
  const petImg = el('pet-img');
  if (pet) {
    el('pet-box').style.width = pet.width + 'px';
    if (petImg.getAttribute('src') !== pet.src) petImg.src = pet.src;
  } else petImg.removeAttribute('src');
  closeBtn.title = isRest || session ? '숨기기' : '정지하고 앱 열기';
  stopBtn.textContent = isRest ? '휴식 마치기' : '■ 정지';
  stopBtn.title = '';
  stopBtn.classList.remove('fill');
  stopBtn.style.background = '';
  stopBtn.disabled = false;
  delete stopBtn.dataset.action;
  el('name').textContent = data.actName || '';
  startLabelEl.textContent = data.startLabel ? data.startLabel + ' 시작' : '';
  if (!session || isRest) { showLabel(''); applyColor(data.color); }
  if (isRest) {
    stopBtn.dataset.action = 'end';
    // 펫 그림 팝업은 '다른 활동'을 오른쪽 칸 버튼 아래에 둔다.
    (pet ? el('pet-col') : document.body).insertBefore(el('other-link'), pet ? null : el('pet-row'));
  }
  render();
  intervalId = setInterval(render, session ? 250 : isRest ? 250 : 1000);
});

el('stop-btn').addEventListener('click', () => {
  if (!data) return;
  if (data.mode === 'rest') {
    window.electronAPI.sendRestPopupCommand({ type: el('stop-btn').dataset.action || 'end', key: data.key });
    return;
  }
  const session = data.session;
  const action = el('stop-btn').dataset.action;
  if (session && action === 'start') {
    const picked = el('session-pick')?.value || session.choice;
    if (picked) window.electronAPI.sendFocusPopupCommand({ type: 'start', key: session.key, activityId: picked });
    return;
  }
  if (session && action === 'close') {
    window.electronAPI.sendFocusPopupCommand({ type: 'close', key: session.key });
    return;
  }
  if (data.mode === 'session') return;
  if (!session) clearInterval(intervalId);
  // ■ 정지: 팝업 '항상'이면 앱을 띄우지 않고 팝업 안에서 다음 활동을 고른다.
  window.electronAPI.stopTimerFromPopup({ reveal: false });
});

el('other-link').addEventListener('click', () => {
  if (data?.mode === 'rest') window.electronAPI.sendRestPopupCommand({ type: 'other', key: data.key });
});

el('close-btn').addEventListener('click', () => {
  if (!data) return;
  if (data.mode === 'rest') {
    window.electronAPI.sendRestPopupCommand({ type: 'hide', key: data.key });
    return;
  }
  // 세션 팝업의 ✕는 팝업만 숨긴다(타이머는 계속). 끝난 뒤 타이머가 꺼져 있으면 닫기와 같다.
  if (data.session) {
    const done = data.mode === 'session' && Date.now() >= data.session.endTs;
    window.electronAPI.sendFocusPopupCommand({ type: done ? 'close' : 'hide', key: data.session.key });
    return;
  }
  clearInterval(intervalId);
  // ✕: 타이머를 멈추고 앱을 연다.
  window.electronAPI.stopTimerFromPopup({ reveal: true });
});

// ── 팝업 '항상': 멈춤 · 다음 활동 · 휴식 계획 ──
// 멈춤: ❚❚ 표시, 흐린 잠든 펫, 멈춘 지 N분, 최근 활동 두 개 바로 시작, '다른 활동…'(최소화하면 시작 버튼 하나로 고르는 칸을 연다).
// 다음 활동: 정지 직후(정지한 활동·기록 시간, 5분 넘게 기록했으면 '휴식 시작 (N분)')나 '다른 활동…'으로 연다. 통제의 휴식 배지는 휴식 계획을 연다.
// 휴식 계획: 휴식 시간 → 시간 관리 활동(휴식 뒤 돌아갈 활동) → 복귀 후 첫 행동.
// 고른 것은 메인 창이 처리하고(sendAlwaysCommand), 칸을 펼치거나 접을 때 창 크기를 요청한다(size).
// seen: 다음 활동 칸을 연 뒤 남아 있던 계획(체크해도 줄만 긋고 남긴다), justDone: 멈춤 칸에서 방금 체크한 계획(2초 뒤 다음 계획으로).
const always = { view: 'idle', promptKey: null, panelPrompt: null, plan: null, shown: '', seen: new Set(), expanded: false, justDone: null, focusPlan: null };
const PANEL_WIDTH = 300;

function node(tag, props = {}, children = []) {
  const item = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name === 'text') item.textContent = value;
    else if (name === 'onclick') item.addEventListener('click', value);
    else if (name === 'style') item.style.cssText = value;
    else item.setAttribute(name, value === true ? '' : value);
  }
  item.append(...children.filter(Boolean));
  return item;
}

const sendAlways = (command) => window.electronAPI.sendAlwaysCommand(command);

// 버튼·글자 위 우클릭도 끌어서 옮기는 칸과 같은 팝업 메뉴(자리·최소화·팝업 숨기기)를 띄운다. 입력 칸은 기본 메뉴(붙여넣기 등)를 둔다.
document.addEventListener('contextmenu', (event) => {
  if (event.target.closest?.('input')) return;
  event.preventDefault();
  window.electronAPI.openPopupMenu?.({ x: event.screenX, y: event.screenY });
});
const chip = (activity, onclick, extra = {}) => node('button', { type: 'button', class: 'chip' + (extra.cls ? ' ' + extra.cls : ''),
  style: '--k:' + activity.color, title: extra.title, 'aria-pressed': extra.pressed, onclick }, [node('i'), node('span', { text: (extra.prefix || '') + activity.name })]);
const pick = (activity) => { always.view = 'idle'; always.panelPrompt = null; sendAlways({ type: 'pick', view: activity.view, activityId: activity.id }); renderAlways(); };
const header = (children) => node('div', { class: 'header' }, children);
const closeButton = () => node('button', { type: 'button', class: 'close-btn', title: '팝업 닫고 앱 열기', text: '✕', onclick: () => sendAlways({ type: 'app' }) });
const minutesSince = (now) => Math.max(0, Math.floor((now - data.idleView.since) / 60000));

function planRow(item) {
  const box = node('input', { type: 'checkbox', 'data-plan': item.key, disabled: item.locked });
  box.checked = item.checked;
  box.addEventListener('change', () => {
    if (always.view === 'idle') {
      always.justDone = box.checked ? item.key : null;
      setTimeout(() => { if (always.justDone !== item.key) return; always.justDone = null; if (data.mode === 'idle') renderAlways(); }, 2000);
    }
    sendAlways({ type: 'plan', key: item.key, checked: box.checked });
  });
  return node('label', { class: item.checked ? 'done' : null, title: item.title }, [box, node('span', { text: item.title }),
    item.earlier ? node('em', { text: item.slot }) : null]);
}

// 남은 하루 계획. 멈춤 칸은 다음 한 개만, 다음 활동 칸은 2개까지(나머지와 앞 시간대에 남은 일은 눌러 펼친다).
// src/features/tasks/todayPlans.mjs의 remainingPlans와 같은 규칙.
function renderPlans(one) {
  const plans = data.idleView.plans;
  if (!plans?.items.length) return null;
  const { items, slot } = plans;
  if (!one) for (const item of items) if (!item.checked) always.seen.add(item.key);
  const shown = items.filter((item) => !item.checked || (one ? item.key === always.justDone : always.seen.has(item.key)));
  if (!shown.length) return node('div', { class: 'plans-done', text: '✓ ' + slot + '까지 계획을 다 했어요' });
  const current = shown.filter((item) => !item.earlier);
  const main = current.length ? current : shown;
  const rows = one ? [shown.find((item) => item.key === always.justDone) ?? shown[0]] : always.expanded ? shown : main.slice(0, 2);
  const folded = !one && !always.expanded;
  const more = folded ? Math.max(0, main.length - 2) : 0;
  const earlier = folded && current.length ? shown.filter((item) => item.earlier && !item.checked).length : 0;
  const moreText = [more && '+' + more + '개 더', earlier && (slot === '오후' ? '오전' : '앞 시간대') + '에 남은 일 ' + earlier + '개'].filter(Boolean).join(' · ');
  return node('section', { class: 'plans', 'aria-label': one ? '다음 계획' : '남은 계획' }, [
    node('h4', {}, [node('span', { text: one ? '다음 계획' : '남은 계획' }), node('span', { text: shown.filter((item) => !item.checked).length + '개' })]),
    node('div', { class: 'plan-rows' }, rows.map(planRow)),
    moreText ? node('button', { type: 'button', class: 'plans-more', text: moreText, onclick: () => { always.expanded = true; renderAlways(); } }) : null,
    plans.failed ? node('div', { class: 'plans-error', role: 'alert', text: '저장하지 못했습니다.' }) : null,
  ]);
}

function openPanel(view, prompt = null) {
  always.view = view;
  always.panelPrompt = prompt;
  if (view === 'plan') {
    const finished = prompt?.finished;
    const planner = data.idleView.groups.find((group) => group.view === 'planner');
    // 마지막으로 고른 시간을 고른 채로 연다(버튼에 없는 시간은 입력 칸에).
    const last = data.idleView.restMinutes;
    const minutes = last == null ? 'open' : [10, 15, 30].includes(last) ? last : 'custom';
    always.plan = { minutes, custom: minutes === 'custom' ? String(last) : '', returnId: planner?.activities.some((item) => item.id === finished?.activityId) ? finished.activityId : '', action: '' };
  }
  renderAlways();
}

function closePanel() {
  always.view = 'idle';
  always.panelPrompt = null;
  renderAlways();
}

function renderIdle(root) {
  const { recent } = data.idleView;
  const compact = data.compact === true;
  const pause = node('span', { class: 'pause', 'aria-hidden': 'true', text: '❚❚' });
  const start = (activity) => node('button', { type: 'button', class: 'stop-btn fill', style: 'background:' + (activity?.color || '#4f46e5') + ';border-color:' + (activity?.color || '#4f46e5'),
    title: activity ? activity.name + ' 시작' : '다음 활동 고르기', text: activity ? '▶ ' + activity.name : '▶ 시작',
    onclick: () => (activity ? pick(activity) : openPanel('switch')) });
  // 최소화하면 최근 활동을 바로 시작하지 않고 활동 고르는 칸을 연다(최근 활동이 원하는 활동이 아닐 때가 많다).
  if (compact) {
    root.append(header([pause, node('span', { class: 'name', text: '멈춤' }), node('span', { class: 'time-mini', id: 'idle-ago' }), closeButton()]), start(null));
    return;
  }
  const column = [
    node('div', { class: 'idle-ago', id: 'idle-ago' }),
    recent.length ? node('div', { class: 'quick' }, recent.map((activity) => chip(activity, () => pick(activity), { prefix: '▶ ', title: activity.name + ' 시작' })))
      : start(null),
    node('button', { type: 'button', class: 'link', style: 'display:block', text: '다른 활동…', onclick: () => openPanel('switch') }),
  ];
  const plans = renderPlans(true);
  root.append(header([pause, node('span', { class: 'name', text: '멈춤' }), closeButton()]), ...(plans ? [plans] : []));
  if (data.pet) {
    root.append(node('div', { class: 'pet-row', style: 'display:flex' }, [
      node('div', { class: 'pet-box', style: 'width:' + data.pet.width + 'px' }, [node('img', { src: data.pet.src, alt: '' })]),
      node('div', { class: 'pet-col' }, column),
    ]));
  } else root.append(...column);
}

function renderSwitch(root) {
  const prompt = always.panelPrompt;
  const finished = prompt?.finished;
  const rest = prompt?.rest;
  root.append(header([node('span', { class: 'panel-title', text: finished ? '다음 활동' : '시작할 활동' }), closeButton()]));
  if (finished) root.append(node('div', { class: 'finished' }, [node('i', { style: 'background:' + finished.color }), node('span', { text: finished.name + ' ' + fmtElapsed(finished.seconds) + ' 기록' })]));
  const plans = renderPlans(false);
  if (plans) root.append(plans);
  if (rest) root.append(node('div', { class: 'note', text: '일한 시간에 맞춰 ' + rest.minutes + '분 쉴 수 있어요.' }));
  for (const group of data.idleView.groups) {
    if (!group.activities.length) continue;
    root.append(node('section', { class: 'group' }, [node('h4', { text: group.label }), node('div', { class: 'chips' },
      group.activities.map((activity) => (activity.rest
        ? chip(activity, () => openPanel('plan', prompt), { cls: 'rest-plan', title: '휴식 계획' })
        : chip({ ...activity, view: group.view }, () => pick({ ...activity, view: group.view })))))]));
  }
  const end = node('button', { type: 'button', class: rest ? '' : 'primary', text: '종료', onclick: () => { sendAlways({ type: 'end' }); closePanel(); } });
  const restButton = rest && node('button', { type: 'button', class: 'primary', text: '휴식 시작 (' + rest.minutes + '분)',
    onclick: () => { sendAlways({ type: 'flowrest' }); closePanel(); } });
  root.append(node('div', { class: 'actions' }, [end, restButton]));
  return restButton || end;
}

function renderPlan(root) {
  const plan = always.plan;
  // 휴식 시간: 제한 없음(기본)·10·15·30분·입력 칸을 한 줄에. 입력 칸에 쓰면 그 값을 고른 것으로 본다.
  const durations = ['open', 10, 15, 30].map((minutes) => node('button', { type: 'button', 'aria-pressed': String(plan.minutes === minutes),
    text: minutes === 'open' ? '제한 없음' : minutes + '분', onclick: () => { plan.minutes = minutes; plan.custom = ''; renderAlways(); } }));
  const customInput = node('input', { type: 'number', min: '1', max: '1440', placeholder: '입력', value: plan.custom, 'aria-label': '분 직접 입력',
    class: plan.minutes === 'custom' ? 'on' : '' });
  customInput.addEventListener('input', () => {
    plan.custom = customInput.value;
    plan.minutes = 'custom';
    customInput.className = 'on';
    durations.forEach((button) => button.setAttribute('aria-pressed', 'false'));
  });
  const planner = data.idleView.groups.find((group) => group.view === 'planner');
  const action = node('input', { class: 'action', maxlength: '150', placeholder: '예: 보고서 파일 열기', value: plan.action, 'aria-label': '복귀 후 첫 행동' });
  action.addEventListener('input', () => { plan.action = action.value; });
  const start = () => {
    const minutes = plan.minutes === 'open' ? null : plan.minutes === 'custom' ? Number(plan.custom) : plan.minutes;
    if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440)) { customInput.focus(); return; }
    sendAlways({ type: 'rest', minutes, returnActivityId: plan.returnId || null, action: plan.action.trim() });
    closePanel();
  };
  action.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) start(); });
  customInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') start(); });
  root.append(
    header([node('button', { type: 'button', class: 'back-btn', title: '뒤로', text: '←', onclick: () => openPanel('switch', always.panelPrompt) }),
      node('span', { class: 'panel-title', text: '휴식 계획' }), closeButton()]),
    node('div', { class: 'field' }, [node('span', { text: '휴식 시간' }), node('div', { class: 'durs' }, [...durations, customInput])]),
    planner?.activities.length ? node('div', { class: 'field' }, [node('span', {}, [document.createTextNode('시간 관리 활동 '), node('span', { class: 'sub', text: '· 휴식 뒤 돌아갈 활동' })]),
      node('div', { class: 'chips' }, planner.activities.map((activity) => chip(activity, () => { plan.returnId = plan.returnId === activity.id ? '' : activity.id; renderAlways(); },
        { pressed: String(plan.returnId === activity.id) })))]) : null,
    node('div', { class: 'field' }, [node('span', { text: '복귀 후 첫 행동' }), action]),
    node('div', { class: 'actions' }, [node('button', { type: 'button', text: '취소', onclick: () => openPanel('switch', always.panelPrompt) }),
      node('button', { type: 'button', class: 'primary', text: '휴식 시작', onclick: start })]),
  );
}

function renderIdleClock(now) {
  const ago = el('idle-ago');
  if (!ago) return;
  const minutes = minutesSince(now);
  ago.textContent = data.compact ? minutes + '분' : minutes < 1 ? '방금 멈춤' : '멈춘 지 ' + minutes + '분';
}

// 정지 직후 요청이 새로 오면 다음 활동 칸을 펼치고, 요청이 사라지면(다른 곳에서 고름) 접는다.
function renderAlways() {
  const prompt = data.idleView.prompt;
  if (prompt && prompt.key !== always.promptKey) {
    always.promptKey = prompt.key;
    always.view = 'switch';
    always.panelPrompt = prompt;
  } else if (!prompt && always.panelPrompt) {
    always.view = 'idle';
    always.panelPrompt = null;
  }
  const root = el('always');
  // 고르는 중(휴식 계획 입력 등)에는 같은 내용이면 다시 그리지 않는다.
  const shown = JSON.stringify([always.view, always.view === 'plan' ? always.plan : null, always.panelPrompt?.key ?? null,
    always.view === 'plan' ? null : [data.idleView.plans, always.expanded, always.justDone],
    data.idleView.groups, data.idleView.recent, data.compact, data.pet?.src ?? null]);
  if (shown === always.shown && root.childElementCount) { renderIdleClock(Date.now()); return; }
  always.shown = shown;
  // 계획을 체크하면 목록을 다시 그린다. 키보드로 쓰던 자리를 잃지 않게 같은 계획으로 되돌린다.
  // 저장하는 동안은 체크칸이 잠겨 포커스가 풀리므로(body) 마지막 자리를 기억해 둔다.
  const active = document.activeElement;
  const focusedPlan = active?.dataset?.plan ?? (active === document.body ? always.focusPlan : null);
  always.focusPlan = focusedPlan;
  root.textContent = '';
  const panel = always.view !== 'idle';
  if (!panel) { always.seen.clear(); always.expanded = false; }
  if (always.view === 'plan') always.focusPlan = null;
  document.body.dataset.panel = String(panel);
  let focus = null;
  if (always.view === 'switch') focus = renderSwitch(root);
  else if (always.view === 'plan') renderPlan(root);
  else renderIdle(root);
  renderIdleClock(Date.now());
  const planBox = focusedPlan && [...root.querySelectorAll('[data-plan]')].find((box) => box.dataset.plan === focusedPlan);
  // 남은 계획이 붙은 멈춤 칸은 창 폭은 그대로 두고 높이만 늘린다.
  const tall = !panel && root.querySelector('.plans, .plans-done') !== null;
  document.body.dataset.tall = String(tall);
  if (!panel) {
    sendAlways({ type: 'size', width: null, height: tall ? Math.ceil(document.body.getBoundingClientRect().height) : null });
    planBox?.focus();
    return;
  }
  sendAlways({ type: 'size', width: PANEL_WIDTH, height: Math.ceil(document.body.getBoundingClientRect().height) });
  (planBox || focus)?.focus();
}

document.addEventListener('keydown', (event) => {
  if (data?.mode !== 'idle' || event.key !== 'Escape') return;
  if (always.view === 'plan') openPanel('switch', always.panelPrompt);
  else if (always.view === 'switch') { if (always.panelPrompt) sendAlways({ type: 'end' }); closePanel(); }
});
