// 항상 위 타이머 창. data.mode: 'elapsed' 기록·통제 타이머 | 'rest' 휴식 | 'session' 타이머 없이 같이 집중 세션 팝업만.
// data.session이 있으면 같이 집중 세션 모양으로 그린다. 규칙은 src/features/groups/focusPopupModel.mjs와 같다
// (이 창은 모듈을 불러오지 못해 따로 적었다. 바꿀 때 함께 바꾼다).
const WAITING_COLOR = '#ea580c';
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

function renderRest(now) {
  const { startTs, endTs, key, session } = data;
  const seconds = endTs === null ? Math.floor((now - startTs) / 1000) : Math.ceil((endTs - now) / 1000);
  setText('time', fmtElapsed(Math.max(0, seconds)));
  if (session) {
    const clock = sessionClock(session.endTs, now);
    showLabel(clock.ended ? '🔥 세션 끝' : '🔥 세션 ' + clock.text + ' 남음');
    // 최소화에는 작은 줄이 없어 이름 자리에 세션 시간을 보인다.
    setText('name', data.compact ? '🔥 ' + (clock.ended ? '끝' : clock.text) : data.actName);
  }
  if (endTs === null || seconds > 0 || expiredKey === key) return;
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
  if (data.mode === 'rest') { renderRest(now); return; }
  if (data.session) { renderSession(now); return; }
  if (data.startTs !== null) setText('time', fmtElapsed(Math.floor((now - data.startTs) / 1000)));
}

window.electronAPI.onTimerData((next) => {
  data = next;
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
  closeBtn.title = isRest || session ? '숨기기' : '닫기';
  stopBtn.textContent = isRest ? '휴식 마치기' : '■ 정지';
  stopBtn.classList.remove('fill');
  stopBtn.style.background = '';
  stopBtn.disabled = false;
  delete stopBtn.dataset.action;
  el('name').textContent = data.actName || '';
  startLabelEl.textContent = data.startLabel ? data.startLabel + ' 시작' : '';
  if (!session || isRest) { showLabel(''); applyColor(data.color); }
  if (intervalId) clearInterval(intervalId);
  render();
  intervalId = setInterval(render, session ? 250 : isRest ? 250 : 1000);
});

el('stop-btn').addEventListener('click', () => {
  if (!data) return;
  if (data.mode === 'rest') {
    window.electronAPI.sendRestPopupCommand({ type: 'end', key: data.key });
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
  window.electronAPI.stopTimerFromPopup();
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
  window.electronAPI.stopTimerFromPopup();
});
