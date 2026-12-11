import { useCallback, useEffect, useMemo, useState } from 'react';
import { clockLabel } from '../planner/scheduleTime.mjs';
import { petPngDataUrl } from '../pet/petPng';
import { focusAlertText, shouldAlertFocus } from './focusSessionModel.mjs';

const storageKey = (uid) => `planer:focus-alerted:${uid}`;
const KEEP = 30;

function readAlerted(uid) {
  try { return JSON.parse(window.localStorage.getItem(storageKey(uid)) || '[]'); }
  catch { return []; }
}

/**
 * 친구가 같이 집중 세션을 열면 한 번 알린다(세션마다 한 번, 이 기기에 기록).
 * PC 앱은 깨우기와 같은 Windows 알림(누르면 친구 그룹 탭), 웹앱은 앱 안 배너(banners)로 보여 준다.
 * 앱을 닫은 휴대폰에는 봇이 푸시로 알린다(bot/push.py의 FriendPush).
 */
export function useFocusSessionAlerts({ uid, focus }) {
  const canToast = typeof window !== 'undefined' && Boolean(window.electronAPI?.showNudgeAlert);
  const [alerted, setAlerted] = useState({ uid: null, keys: [] });
  const keys = useMemo(() => (alerted.uid === uid ? alerted.keys : uid ? readAlerted(uid) : []), [alerted, uid]);

  const markAlerted = useCallback((alertKey) => {
    if (!uid) return;
    const next = [...readAlerted(uid).filter((k) => k !== alertKey), alertKey].slice(-KEEP);
    try { window.localStorage.setItem(storageKey(uid), JSON.stringify(next)); } catch { /* 저장 공간 제한 무시 */ }
    setAlerted({ uid, keys: next });
  }, [uid]);

  const { byGroup, now, offsetMs } = focus;
  const pending = useMemo(() => Object.entries(byGroup)
    .filter(([, { session, mine }]) => shouldAlertFocus({ session, myUid: uid, myParticipant: mine, nowMs: now }))
    .map(([groupId, { session }]) => ({ groupId, session, key: `${groupId}/${session.sessionId}` }))
    .filter((item) => !keys.includes(item.key)), [byGroup, uid, now, keys]);

  // 한 번 참가한 세션은 알린 것으로 친다(나간 뒤에 "친구가 세션을 열었어요"가 다시 뜨지 않게).
  const joinedKeys = useMemo(() => Object.entries(byGroup)
    .filter(([, { session, mine }]) => session && mine?.sessionId === session.sessionId)
    .map(([groupId, { session }]) => `${groupId}/${session.sessionId}`)
    .filter((key) => !keys.includes(key)), [byGroup, keys]);
  useEffect(() => { joinedKeys.forEach(markAlerted); }, [joinedKeys, markAlerted]);

  useEffect(() => {
    if (!canToast) return;
    for (const { groupId, session, key } of pending) {
      markAlerted(key);
      const text = focusAlertText(session, now, (ms) => clockLabel(ms - offsetMs));
      const icon = session.petType ? petPngDataUrl(session.petType, session.petStage ?? 0) : Promise.resolve(null);
      icon.catch(() => null).then((png) => window.electronAPI.showNudgeAlert({ id: `focus-${groupId}`, text, icon: png }));
    }
  }, [canToast, pending, markAlerted, now, offsetMs]);

  return { banners: canToast ? [] : pending, dismiss: markAlerted };
}
