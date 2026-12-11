import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  focusEndNotice, focusPopupChoice, focusPopupChoices, focusPopupView, lastStudyActivityId, liveFocusEndMs, liveFocusKeys, pickFocusPopup,
} from '../../features/groups/focusPopupModel.mjs';
import { setFocusLiveEnd, setFocusPopup, useRestActive } from '../../features/groups/focusPopupStore';
import { useNow } from '../../features/groups/useFocusSessions';
import { useRunningStudyTimer, useRunningTimerStart } from '../../features/planner/runningTimer';
import { useTimerCompactPreference, useTimerPopupPosition, useTimerPopupPreference } from '../../features/planner/timerPreferences';
import { timerPetSignature, useTimerPet } from '../../features/pet/useTimerPet';
import { petArtAt } from '../../features/pet/petModel.mjs';
import FocusPopupCard from '../planner/FocusPopupCard';

const NOTICE_MS = 7000;
const addKey = (key) => (list) => (list.includes(key) ? list : [...list, key]);

/**
 * 같이 집중 · 세션 팝업 타이머(docs/intent/2026-12-11_같이-집중-세션-팝업.md). 앱 전체에 하나, 계정마다 key로 새로 그린다.
 * 참가한 세션이 진행 중이면 기존 팝업 타이머를 세션 모양으로 띄운다. 타이머를 켜고 끄는 일은 사용자만 한다.
 * - Electron: 항상 위 타이머 창에 세션 정보를 보내고(setFocusPopup), 창의 버튼(시작·활동 선택·숨기기·닫기)을 받는다.
 * - 웹: 타이머가 꺼져 있을 때의 카드를 여기서 그린다. 켜져 있으면 기록·통제 타이머 카드가, 휴식 중이면 휴식 카드가 세션 모양이 된다.
 * focus: useFocusSessions 결과. activities·blocks: 학습 활동·최근 기록(활동 선택 칸과 마지막 활동).
 * onStart(activityId): 기존 학습 타이머 시작 경로로 켠다.
 * onOpenSession(groupId): 그 그룹의 같이 집중 화면을 연다(웹에서 세션 중에 공부를 시작할 때, 끝난 뒤 정지·닫기를 할 때).
 */
export default function FocusSessionPopup({ uid, focus, activities, blocks, timerPet = null, onStart, onOpenSession }) {
  const api = typeof window !== 'undefined' ? window.electronAPI : null;
  const isElectron = Boolean(api?.setFocusPopup);
  const [popupEnabled] = useTimerPopupPreference(uid);
  const [compact] = useTimerCompactPreference(uid);
  const [position] = useTimerPopupPosition(uid);
  const running = useRunningTimerStart(uid) != null;
  const resting = useRestActive();
  const { byGroup, now, offsetMs } = focus;

  // seen: 진행 중에 본 세션(끝난 뒤에도 팝업을 남긴다), closed: 끝난 뒤 정지·닫기를 한 세션, again: 세션 중에 타이머를 켠 적이 있는 세션
  const [seen, setSeen] = useState([]);
  const [closed, setClosed] = useState([]);
  const [again, setAgain] = useState([]);
  const liveKeys = liveFocusKeys(byGroup, now).join('|');
  useEffect(() => {
    if (liveKeys) liveKeys.split('|').forEach((key) => setSeen(addKey(key)));
  }, [liveKeys]);
  const liveEndMs = liveFocusEndMs(byGroup, now);
  const liveEnd = liveEndMs == null ? null : Math.round(liveEndMs - offsetMs);
  useEffect(() => { setFocusLiveEnd(liveEnd); }, [liveEnd]);
  const popup = popupEnabled ? pickFocusPopup({ byGroup, nowMs: now, seen, closed }) : null;
  const key = popup?.key ?? null;
  const groupId = popup?.groupId ?? null;
  const title = popup?.title ?? '';
  const durationMin = popup?.durationMin ?? 0;
  const endTs = popup ? Math.round(popup.endMs - offsetMs) : null;
  const ended = popup ? now >= popup.endMs : false;
  useEffect(() => { if (key && running) setAgain(addKey(key)); }, [key, running]);

  // ✕로 숨긴 팝업은 타이머·휴식을 켜거나 끌 때까지 숨긴다.
  const [hidden, setHidden] = useState(null);
  useEffect(() => { setHidden(null); }, [running, resting]);
  const isHidden = Boolean(key) && hidden === key;
  const hide = useCallback(() => setHidden(key), [key]);
  const show = useCallback(() => setHidden(null), []);

  const choices = useMemo(() => focusPopupChoices(activities), [activities]);
  const last = useMemo(() => lastStudyActivityId(blocks, choices), [blocks, choices]);
  const [picked, setPicked] = useState(null);
  const choice = focusPopupChoice(choices, picked, last);
  // 타이머가 꺼져 있을 때의 펫 그림: 고른 활동의 펫, 쉬는 그림(0단계)으로 고정
  const buildPet = useTimerPet(timerPet, true, choice);
  const pet = popup && !compact ? buildPet(Math.round(popup.startMs - offsetMs), { activityId: choice }) : null;

  const start = useCallback((activityId) => {
    if (!choices.some((c) => c.id === activityId)) return;
    setPicked(activityId);
    onStart(activityId);
  }, [choices, onStart]);

  // 기록·통제·휴식 카드와 같이 집중 화면이 보는 세션 팝업
  const shared = useMemo(() => (key ? { key, groupId, title, durationMin, endTs, hidden: isHidden, hide, show } : null),
    [key, groupId, title, durationMin, endTs, isHidden, hide, show]);
  useEffect(() => { setFocusPopup(shared); }, [shared]);
  useEffect(() => () => { setFocusPopup(null); setFocusLiveEnd(null); }, []);

  // 세션이 끝나면 작은 알림 한 번(소리·창 전환 없음). 진행 중에 본 세션만 여기까지 온다.
  const noticed = useRef(new Set());
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!key || !ended || noticed.current.has(key)) return;
    noticed.current.add(key);
    const text = focusEndNotice(durationMin, running);
    if (isElectron) api.showFocusEndAlert?.(text);
    else setNotice({ key, ...text });
  }, [key, ended, durationMin, running, isElectron, api]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // 웹: 세션 팝업이 떠 있을 때 공부(기록 타이머)를 시작하면 그 그룹의 같이 집중 화면으로 옮긴다.
  const studying = useRunningStudyTimer(uid) != null;
  const wasStudying = useRef(studying);
  useEffect(() => {
    const started = studying && !wasStudying.current;
    wasStudying.current = studying;
    if (started && !isElectron && key && !ended) onOpenSession?.(groupId);
  }, [studying, isElectron, key, ended, groupId, onOpenSession]);

  // 끝난 세션의 팝업을 닫고 그 그룹의 같이 집중 화면(완주 화면)을 띄운다.
  const finish = useCallback((doneKey, doneGroupId) => {
    setClosed(addKey(doneKey));
    setNotice(null);
    onOpenSession?.(doneGroupId);
  }, [onOpenSession]);
  // 타이머가 꺼진 채 끝난 팝업의 '닫기'·✕
  const close = () => { if (key) finish(key, groupId); };

  // 세션이 끝난 뒤 타이머를 정지해도 같다.
  // 타이머가 도는 동안 본 마지막 세션을 기억한다. 세션이 끝나며 팝업 정보가 사라져도(다음 세션 로비 등) 그 세션의 화면을 연다.
  const runFocus = useRef(null);
  useEffect(() => { if (running && key) runFocus.current = { key, groupId, endTs }; }, [running, key, groupId, endTs]);
  const wasRunning = useRef(running);
  useEffect(() => {
    const was = wasRunning.current;
    wasRunning.current = running;
    if (running) return;
    const last = runFocus.current;
    runFocus.current = null;
    if (!was || !last || Date.now() < last.endTs) return;
    finish(last.key, last.groupId);
  }, [running, finish]);

  // Electron 항상 위 창
  const payload = isElectron && popup ? {
    key: popup.key, title: popup.title, durationMin: popup.durationMin, endTs, hidden: isHidden, again: again.includes(popup.key),
    choices: choices.map(({ id, name }) => ({ id, name })), choice, compact, position,
  } : null;
  const signature = payload ? `${JSON.stringify(payload)}|${timerPetSignature(pet)}` : 'none';
  const latest = useRef({ payload, pet });
  latest.current = { payload, pet };
  useEffect(() => {
    if (!isElectron) return;
    const { payload: data, pet: art } = latest.current;
    api.setFocusPopup(data ? { ...data, pet: art } : null);
  }, [isElectron, signature, api]);
  useEffect(() => (isElectron ? () => window.electronAPI?.setFocusPopup?.(null) : undefined), [isElectron]);
  const commands = useRef(null);
  commands.current = (command) => {
    if (!command || command.key !== key) return;
    if (command.type === 'start') start(command.activityId);
    else if (command.type === 'pick' && choices.some((c) => c.id === command.activityId)) setPicked(command.activityId);
    else if (command.type === 'hide') hide();
    else if (command.type === 'close') close();
  };
  useEffect(() => (isElectron ? api.onFocusPopupCommand?.((command) => commands.current(command)) : undefined), [isElectron, api]);

  // 웹: 타이머가 꺼져 있을 때의 카드
  const showCard = !isElectron && Boolean(popup) && !running && !resting && !isHidden;
  const tick = useNow(1000, showCard);
  const cardNow = Math.max(tick, now - offsetMs);
  const view = showCard ? focusPopupView({ ...popup, endTs, now: cardNow, again: again.includes(popup.key) }) : null;
  const art = view && pet ? pet.arts[petArtAt(pet.schedule, cardNow).art] : null;
  return <>
    {view && <FocusPopupCard view={view} position={position} compact={compact} art={art} choices={choices} choice={choice}
      onPick={setPicked} onHide={hide} onAction={(action) => (action === 'start' ? start(choice) : close())} />}
    {!isElectron && notice && createPortal(<div role="status"
      className={`focus-end-toast${position === 'left' ? ' focus-end-toast-left' : ''}${compact ? ' focus-end-toast-low' : ''}`}>
      <b>{notice.title}</b>{notice.body}
    </div>, document.body)}
  </>;
}
