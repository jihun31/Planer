let startTs = null;
let restSession = null;
let intervalId = null;

function fmtElapsed(s) {
  const h   = Math.floor(s / 3600);
  const m   = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}

function applyColor(c) {
  document.body.style.borderColor = c;
  document.getElementById('dot').style.background = c;
  document.getElementById('time').style.color = c;
  document.getElementById('start-label').style.color = c;
  document.getElementById('stop-btn').style.color = c;
  document.getElementById('stop-btn').style.borderColor = c;
}

function startTick() {
  if (intervalId) clearInterval(intervalId);
  if (restSession) {
    const { startTs: restStartTs, endTs, key } = restSession;
    const tick = () => {
      const now = Date.now();
      const seconds = endTs === null ? Math.floor((now - restStartTs) / 1000) : Math.ceil((endTs - now) / 1000);
      document.getElementById('time').textContent = fmtElapsed(Math.max(0, seconds));
      if (endTs === null || seconds > 0) return;
      clearInterval(intervalId);
      window.electronAPI.sendRestPopupCommand({ type: 'expire', key });
    };
    intervalId = setInterval(tick, 250);
    tick();
    return;
  }
  const tick = () => {
    if (startTs === null) return;
    const seconds = Math.floor((Date.now() - startTs) / 1000);
    document.getElementById('time').textContent = fmtElapsed(seconds);
  };
  intervalId = setInterval(tick, 1000);
  tick();
}

window.electronAPI.onTimerData((data) => {
  restSession = data.mode === 'rest' ? data : null;
  const isCompact = data.compact === true;
  // 펫 그림은 기록 타이머의 일반(최소화 아님) 팝업에만. 그림이 바뀌는 시각은 메인 프로세스가 정해 다시 보낸다.
  const pet = !restSession && !isCompact && data.pet && typeof data.pet.src === 'string' ? data.pet : null;
  document.body.dataset.mode = restSession ? 'rest' : 'elapsed';
  document.body.dataset.compact = isCompact ? 'true' : 'false';
  document.body.dataset.pet = pet ? 'true' : 'false';
  const header = document.getElementById('header');
  const timeEl = document.getElementById('time');
  const closeBtn = document.getElementById('close-btn');
  const startLabelEl = document.getElementById('start-label');
  const stopBtn = document.getElementById('stop-btn');
  if (isCompact) header.insertBefore(timeEl, closeBtn);
  else if (pet) document.getElementById('pet-col').append(timeEl, stopBtn);
  else startLabelEl.before(timeEl);
  if (!pet) startLabelEl.after(stopBtn);
  const petImg = document.getElementById('pet-img');
  if (pet) {
    document.getElementById('pet-box').style.width = pet.width + 'px';
    if (petImg.getAttribute('src') !== pet.src) petImg.src = pet.src;
  } else petImg.removeAttribute('src');
  closeBtn.title = restSession ? '숨기기' : '닫기';
  stopBtn.textContent = restSession ? '휴식 마치기' : '■ 정지';
  document.getElementById('name').textContent = data.actName;
  startLabelEl.textContent = data.startLabel ? data.startLabel + ' 시작' : '';
  applyColor(data.color);
  startTs = data.startTs;
  startTick();
});

document.getElementById('stop-btn').addEventListener('click', () => {
  if (restSession) {
    window.electronAPI.sendRestPopupCommand({ type: 'end', key: restSession.key });
    return;
  }
  clearInterval(intervalId);
  window.electronAPI.stopTimerFromPopup();
});

document.getElementById('close-btn').addEventListener('click', () => {
  if (restSession) {
    window.electronAPI.sendRestPopupCommand({ type: 'hide', key: restSession.key });
    return;
  }
  clearInterval(intervalId);
  window.electronAPI.stopTimerFromPopup();
});
