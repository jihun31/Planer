import { useCallback, useEffect, useRef, useState } from 'react';
import { controlColor } from '../../features/planner/controlColors.mjs';
import { timerSegments } from '../../features/planner/scheduleTime.mjs';
import {
  color, findRest, hasEnded, isDuration, isRestName,
  keyFor, minute, optionId, planChangeEvent, read, restName, sessionKey,
} from './restTimerCore.mjs';
import { RestDialog, RestFloat, RestReview, RestSetup, Shortcut } from './RestTimerViews';
import '../../styles/rest-timer.css';
import { isWebApp } from '../../lib/platform';
import { timerPetSignature } from '../../features/pet/useTimerPet';
import { publishRestActive } from '../../features/groups/focusPopupStore';
import { setAlwaysPrompt } from '../../features/planner/alwaysPopupStore';
import { sendTimerRecord } from '../../features/planner/timerSaves';

const clockTime = ts => new Date(ts).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });

function useReturnTimer(target, activities, start) {
  const applied = useRef(null);
  useEffect(() => {
    if (!target || applied.current === target || !activities.some(item => item.id === target.activityId)) return;
    applied.current = target;
    start(target.activityId);
  }, [target, activities, start]);
}

// 앱을 켜기 전에 이미 끝난 휴식은 정해 둔 끝 시각으로 굳힌다(앱을 꺼 둔 시간은 기록하거나 연장하지 않는다).
function readAtStart(uid) {
  const store = read(uid);
  return store.session && hasEnded(store.session, performance.timeOrigin)
    ? { ...store, session: { ...store.session, finalizing: true } } : store;
}

// buildPet(startTs): 팝업에 넣을 펫 그림({ arts, schedule }, 0단계 그림 고정) 또는 null(펫 끔·그림 준비 전).
// floatEnabled: Electron이 아닐 때 앱 안 떠 있는 카드를 띄울지(타이머 팝업 설정).
// always: 타이머 팝업 '항상'. 팝업의 휴식 마치기·다른 활동이 앱을 거치지 않고 팝업 안의 다음 활동 칸으로 이어진다.
// 휴식이 끝나도 팝업은 닫지 않고 +지난 시간을 센다. 그 뒤에 마치면 실제로 마친 시각까지 휴식으로 기록한다.
function useTimer({ uid, enabled, popupPosition, popupCompact = true, lock, unlock, returnActivities = [], onSaveTimer, onReturn,
  buildPet = null, floatEnabled = false, always = false }) {
  const [store, setStore] = useState(() => enabled ? readAtStart(uid) : null);
  const [editing, setEditing] = useState(false);
  const [observedTime, setObservedTime] = useState(Date.now);
  const [error, setError] = useState('');
  const [popupError, setPopupError] = useState('');
  const [saving, setSaving] = useState(false);
  // 팝업에서 마치는 중. 저장이 끝나면 바로 다음으로 넘어가므로 그동안 휴식 종료 창을 그리지 않는다.
  const [finishingInPopup, setFinishingInPopup] = useState(false);
  const current = useRef(store);
  const editingRef = useRef(false);
  const savingRef = useRef(false);
  const ownership = useRef({ lock, unlock });
  ownership.current = { lock, unlock };
  const session = store?.session;
  const reviewing = Boolean(session && hasEnded(session, observedTime));
  const availableActivities = returnActivities.filter(item => !item.archived);
  const reminderKey = session ? sessionKey(session) : null;
  const reminderEndTs = session?.endTs ?? null;
  // 휴식 팝업 펫: 생활 타이머처럼 시작 전 구간 그림. 그림이 준비되거나 펫 설정이 바뀌면 열린 팝업에 다시 보낸다.
  const popupPet = session && !reviewing && !popupCompact && buildPet ? buildPet(session.startTs) : null;
  const popupPetRef = useRef(popupPet);
  popupPetRef.current = popupPet;
  const popupPetSignature = timerPetSignature(popupPet);

  const returnName = availableActivities.find(item => item.id === session?.returnActivityId)?.name ?? '';
  const showPopup = useCallback(async (reveal = true) => {
    const active = current.current.session;
    if (!active) return;
    const now = Date.now();
    if (hasEnded(active, now)) { setObservedTime(now); return; }
    // 웹앱에는 별도 휴식 창이 없다. 화면 안의 안내(panel)가 끝나는 시각과 끝내기 버튼을 보여 준다.
    if (isWebApp) return;
    let result;
    try {
      result = await window.electronAPI?.openRestPopup?.({
        actName: active.name, color, startTs: active.startTs, endTs: active.endTs,
        position: popupPosition, compact: popupCompact, reveal, pet: popupPetRef.current,
        returnName, action: active.action, always,
      });
    } catch { /* The timer card can reopen the window. */ }
    if (current.current.session === active) setPopupError(result?.ok ? '' : '휴식 타이머를 열지 못했어요. 다시 시도해 주세요.');
  }, [popupPosition, popupCompact, returnName, always]);

  function save(next) {
    try { localStorage.setItem(keyFor(uid), JSON.stringify(next)); }
    catch { setError('휴식 계획을 저장하지 못했어요. 다시 시도해 주세요.'); return false; }
    setError('');
    current.current = next;
    setStore(next);
    // 팝업 '항상'의 휴식 계획이 마지막으로 고른 시간을 따라가게 알린다(useAlwaysTimerPopup).
    window.dispatchEvent(new Event(planChangeEvent));
    return true;
  }

  // 다른 탭이 이미 마쳤거나 저장하고 있는 휴식이면 이 탭의 화면만 닫는다. 저장된 휴식 계획은 그 탭의 것이라 건드리지 않는다.
  function closeHere() {
    current.current = { ...current.current, session: null };
    setStore(current.current);
    unlock();
    window.electronAPI?.closeRestPopup?.();
  }
  const endedElsewhere = active => read(uid).session?.startTs !== active.startTs;

  // 끝나기 전에 마친 휴식은 마친 시각에 끝낸다(stopped: 그 뒤에 기록해도 이 시각까지만, 마치기 확인 창은 앱을 띄운다).
  function endEarly() {
    const active = current.current.session;
    if (!active) return false;
    if (endedElsewhere(active)) { closeHere(); return false; }
    const timestamp = Math.max(active.startTs, Date.now());
    if (hasEnded(active, timestamp) || save({ ...current.current, session: { ...active, endTs: timestamp, stopped: true } })) {
      setObservedTime(timestamp);
      return true;
    }
    return false;
  }

  // 팝업에서 휴식을 마친다: 하던 활동으로 돌아가거나(back), 그냥 마치거나, 다음 활동 칸을 연다(other).
  // 돌아갈 활동이 없는데 돌아가기를 누르면 '항상'에서는 다음 활동 칸을 연다.
  // 저장이 실패하면 팝업을 닫고 앱을 띄워, 휴식 종료 창에서 다시 저장하게 한다.
  async function finishFromPopup(kind) {
    const active = current.current.session;
    if (!active || savingRef.current) return;
    setFinishingInPopup(true);
    const back = kind === 'back' && availableActivities.some(item => item.id === active.returnActivityId);
    const finished = endEarly() && await finish(back);
    setFinishingInPopup(false);
    const left = current.current.session;
    if (!finished && left && hasEnded(left, Date.now())) window.electronAPI?.closeRestPopup?.(true);
    if (finished && always && (kind === 'other' || (kind === 'back' && !back))) setAlwaysPrompt(uid, { finished: null, rest: null });
  }

  const endEarlyRef = useRef(endEarly);
  endEarlyRef.current = endEarly;
  const finishFromPopupRef = useRef(finishFromPopup);
  finishFromPopupRef.current = finishFromPopup;
  const alwaysRef = useRef(always);
  alwaysRef.current = always;

  useEffect(() => {
    if (!enabled) return;
    if (current.current.session) ownership.current.lock();
    return () => {
      ownership.current.unlock();
      window.electronAPI?.closeRestPopup?.();
    };
  }, [enabled]);

  useEffect(() => {
    if (!reminderKey || reminderEndTs === null || reminderEndTs <= Date.now()) return;
    const api = window.electronAPI;
    api?.scheduleRestReminder?.({ key: reminderKey, endTs: reminderEndTs });
    return () => api?.clearRestReminder?.(reminderKey);
  }, [reminderKey, reminderEndTs]);

  useEffect(() => {
    if (!session || session.endTs === null || reviewing) return;
    let timeout;
    function checkDeadline() {
      const now = Date.now();
      clearTimeout(timeout);
      if (hasEnded(session, now)) setObservedTime(now);
      else timeout = setTimeout(checkDeadline, session.endTs - now);
    }
    checkDeadline();
    window.addEventListener('focus', checkDeadline);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('focus', checkDeadline);
    };
  }, [session, reviewing]);

  useEffect(() => {
    if (session && !reviewing) void showPopup(false);
  }, [session, reviewing, showPopup, popupPetSignature]);

  // 휴식 중에는 같이 집중 세션 팝업을 휴식 카드 안의 작은 줄로 보인다(세션 카드를 겹쳐 띄우지 않게 알린다).
  const resting = Boolean(enabled && session && !reviewing);
  useEffect(() => (resting ? publishRestActive() : undefined), [resting]);

  const hasSession = Boolean(session);
  useEffect(() => {
    if (!enabled || !hasSession) return;
    return window.electronAPI?.onRestPopupCommand?.(command => {
      const active = current.current.session;
      if (!active || command?.key !== sessionKey(active)) return;
      // 끝나기 전 '휴식 마치기': '항상'이면 팝업에서 바로 돌아가고, 아니면 앱의 마치기 창을 띄운다.
      if (command.type === 'end') { if (alwaysRef.current) void finishFromPopupRef.current('back'); else endEarlyRef.current(); }
      if (command.type === 'back' || command.type === 'finish' || command.type === 'other') void finishFromPopupRef.current(command.type);
      if (command.type === 'expire') setObservedTime(Date.now());
    });
  }, [enabled, hasSession]);

  function open() {
    if (!enabled || editingRef.current) return;
    if (current.current.session) { void showPopup(); return; }
    lock();
    editingRef.current = true;
    setEditing(true);
  }

  function cancel() {
    editingRef.current = false;
    setEditing(false);
    setError('');
    unlock();
  }

  function start({ name, minutes, action, returnActivityId }) {
    if (!editingRef.current || current.current.session) return;
    const startTs = Date.now();
    const endTs = minutes === null ? null : startTs + minutes * minute;
    if (!save({ ...current.current, minutes, session: { startTs, endTs, name, action, returnActivityId } })) return;
    setObservedTime(startTs);
    editingRef.current = false;
    setEditing(false);
    // 공부 타이머를 시작할 때와 같이 메인 창을 내린다(팝업은 session 효과가 연다).
    window.electronAPI?.minimizeMain?.();
  }

  // 기록 타이머를 정지한 순간 설정 창 없이 바로 휴식을 시작한다(Flowtime 연결, 팝업의 휴식 계획).
  // 기본 휴식 시간(store.minutes)은 직접 고른 값으로 남겨 둔다(remember: 팝업 휴식 계획에서 직접 고른 시간이면 저장). minutes가 null이면 제한 없이 쉰다.
  function startNow({ minutes, returnActivityId, action = '', remember = false }) {
    if (!enabled || editingRef.current || current.current.session || !isDuration(minutes) || typeof action !== 'string') return false;
    const startTs = Date.now();
    const returnId = availableActivities.some(item => item.id === returnActivityId) ? returnActivityId : undefined;
    const endTs = minutes === null ? null : startTs + minutes * minute;
    if (!save({ ...current.current, ...(remember ? { minutes } : {}), session: { startTs, endTs, name: restName, action: action.trim().slice(0, 150), returnActivityId: returnId } })) return false;
    lock();
    setObservedTime(startTs);
    window.electronAPI?.minimizeMain?.();
    return true;
  }

  function extend(minutes) {
    const active = current.current.session;
    const timestamp = Date.now();
    if (!active || active.finalizing || !hasEnded(active, timestamp) || !isDuration(minutes)) return;
    if (endedElsewhere(active)) { closeHere(); return; }
    const endTs = minutes === null ? null : timestamp + minutes * minute;
    if (save({ ...current.current, session: { ...active, endTs, stopped: false } })) setObservedTime(timestamp);
  }

  async function finish(returnToWork) {
    const now = Date.now();
    let active = current.current.session;
    if (!active || savingRef.current || !hasEnded(active, now)) return false;
    if (endedElsewhere(active)) { closeHere(); return false; }
    // Keep the interval fixed across retries, including after an app restart.
    // 끝난 뒤에도 쉬고 있었으면(+지난 시간) 마친 지금까지 기록한다.
    if (!active.finalizing) {
      active = { ...active, endTs: active.stopped ? active.endTs : Math.max(active.endTs, now), finalizing: true };
      if (!save({ ...current.current, session: active })) return false;
    }

    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const { startTs, endTs, name } = active;
      let segments = timerSegments(startTs, endTs);
      if (!segments.length && endTs > startTs) {
        const firstMinute = Math.floor(startTs / minute) * minute;
        segments = timerSegments(firstMinute, firstMinute + minute);
      }
      if (segments.length) {
        const result = await sendTimerRecord(uid, {
          startTs, control: true, segments,
          metadata: { activityId: null, customName: name, customColor: controlColor('controlled'), group: 'controlled' },
        }, onSaveTimer);
        if (result === 'elsewhere') { closeHere(); return false; }
      }
    } catch {
      setError('휴식 기록을 저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.');
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }

    if (!save({ ...current.current, session: null })) return false;
    unlock();
    // 휴식 팝업은 마칠 때 닫는다('항상'이면 멈춤 팝업으로 바뀐다).
    window.electronAPI?.closeRestPopup?.();
    if (returnToWork) onReturn?.(active.returnActivityId);
    return true;
  }

  const panel = editing ? <RestDialog key="setup" mode="setup" title="휴식 계획" error={error} onCancel={cancel}>
    <RestSetup store={store} returnActivities={availableActivities} onStart={start} onCancel={cancel} />
  </RestDialog> : finishingInPopup ? null : reviewing ? <RestDialog key="review" mode="review" title={session.action ? '복귀 후 첫 행동' : '휴식 종료'} error={error}
    reveal={session.stopped === true && !session.finalizing}>
    <RestReview action={session.action} saving={saving} finalizing={session.finalizing}
      onEnd={() => finish(false)} onReturn={() => finish(true)} onExtend={extend} />
  </RestDialog> : session && (popupError || error) ? <p role="alert">{popupError || error}</p>
    : session && isWebApp ? <p role="status" className="rest-web-status">
      🛌 {session.name} 중{session.endTs !== null ? ` · ${clockTime(session.endTs)}에 끝나요` : ''}
      <button type="button" className="btn-signout" onClick={endEarly}>지금 끝내기</button>
    </p> : null;
  const float = session && !reviewing && floatEnabled && !window.electronAPI
    ? <RestFloat session={session} position={popupPosition} compact={popupCompact} pet={popupPet} onEnd={endEarly} /> : null;

  return { open, startNow, busy: Boolean(editing || session), active: Boolean(session), panel: <>{panel}{float}</> };
}

export const restTimer = { optionId, restName, findRest, isRestName, read, useReturnTimer, Shortcut, useTimer };
