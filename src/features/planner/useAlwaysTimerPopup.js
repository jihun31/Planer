import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { planChangeEvent, read as readRestPlan } from '../../components/planner/restTimerCore.mjs';
import { useTimerCompactPreference, useTimerPopupMode, useTimerPopupPosition } from './timerPreferences';
import { openAlwaysPrompt, setAlwaysPrompt, useAlwaysPrompt, useRecentActivities, useSwitchGroups } from './alwaysPopupStore';
import { useTimerPet } from '../pet/useTimerPet';

// 타이머 팝업 '항상'(PC 앱만): 타이머가 멈춰 있어도 팝업을 띄워 두고(electron/main.js의 멈춤 팝업),
// 팝업에서 고른 활동·휴식을 기존 시작 경로(useTimerHandoff)로 넘긴다.
// 다음 활동 배지는 기록 화면이 올리므로, 아직 열지 않았으면 기록 화면을 붙여 둔다(보이는 화면은 그대로).
function subscribeRestPlan(onChange) {
  window.addEventListener(planChangeEvent, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(planChangeEvent, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function useAlwaysTimerPopup({ uid, timerPet, openView, switchTimer, startFlowRest, todayPlans }) {
  const api = typeof window !== 'undefined' ? window.electronAPI : null;
  const [mode] = useTimerPopupMode(uid);
  const enabled = Boolean(uid && api?.setAlwaysPopup) && mode === 'always';
  const [compact] = useTimerCompactPreference(uid);
  const [position] = useTimerPopupPosition(uid);
  const groups = useSwitchGroups();
  const prompt = useAlwaysPrompt(uid);
  useEffect(() => openAlwaysPrompt(uid), [uid]);
  const recentIds = useRecentActivities(uid);
  // 휴식 계획 칸이 처음 고르고 있을 시간: 마지막으로 고른 휴식 시간(null이면 제한 없음).
  const restMinutes = useSyncExternalStore(subscribeRestPlan, () => (uid ? readRestPlan(uid).minutes : null), () => null);
  // 멈춤 팝업 펫: 휴식 팝업처럼 0단계 그림(시각과 상관없이 같은 그림이라 시작 시각은 아무 값이나 된다).
  const buildPet = useTimerPet(enabled ? timerPet : null, true, null);
  const [petStart] = useState(Date.now);

  useEffect(() => { if (enabled && !groups) openView('planner'); }, [enabled, groups, openView]);

  const plans = todayPlans?.due ?? null;
  const data = useMemo(() => {
    if (!enabled) return null;
    const lists = groups ?? [];
    const recent = recentIds.map(item => {
      const activity = lists.find(group => group.view === item.view)?.activities.find(entry => entry.id === item.id && !entry.rest);
      return activity ? { ...activity, view: item.view } : null;
    }).filter(Boolean).slice(0, 2);
    return {
      groups: lists, recent, plans, restMinutes, compact, position, pet: compact ? null : buildPet(petStart, null),
      prompt: prompt ? { key: prompt.key, finished: prompt.finished, rest: prompt.rest ? { minutes: prompt.rest.minutes } : null } : null,
    };
  }, [enabled, groups, plans, recentIds, restMinutes, compact, position, buildPet, petStart, prompt]);

  // 바뀔 때마다 보내고, 끄거나 나갈 때만 null을 보낸다(중간에 null을 보내면 팝업이 닫혔다 다시 열린다).
  useEffect(() => { if (data) api.setAlwaysPopup(data); }, [api, data]);
  useEffect(() => (enabled ? () => api.setAlwaysPopup(null) : undefined), [api, enabled]);

  const latest = useRef(null);
  latest.current = { switchTimer, startFlowRest, prompt, todayPlans };
  useEffect(() => api?.onAlwaysPopupCommand?.(command => {
    // 남은 계획 체크는 다음 활동 칸을 그대로 둔다(아래에서 요청을 지우지 않는다).
    if (command?.type === 'plan') { latest.current.todayPlans?.setChecked(command.key, command.checked); return; }
    const { switchTimer: start, startFlowRest: rest, prompt: asked } = latest.current;
    if (command?.type === 'pick') start(command.view, command.activityId, { activate: true });
    if (command?.type === 'flowrest' && asked?.rest) rest({ minutes: asked.rest.minutes, returnActivityId: asked.rest.returnActivityId });
    if (command?.type === 'rest') rest({ minutes: command.minutes, returnActivityId: command.returnActivityId ?? undefined, action: command.action, remember: true });
    setAlwaysPrompt(uid, null);
  }), [api, uid]);
}
