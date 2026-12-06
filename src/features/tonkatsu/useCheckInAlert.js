import { useEffect, useSyncExternalStore } from 'react';
import {
  DEFAULT_ALERT_TIME,
  alertDateDue,
  allGroupsLoaded,
  combinedAlertMessage,
  dueTodayGroupPlans,
  dueTodayPlans,
  parseAlertTime,
} from './checkInAlert.mjs';

const changeEvent = 'planer:checkin-alert';
function subscribe(onChange) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener('storage', onChange);
  };
}
const read = key => { try { return key ? window.localStorage.getItem(key) : null; } catch { return null; } };

/** 인증 PC 알림 시각 ('HH:MM', 끄면 null). 이 기기·계정에만 저장하고 기본은 00:30 */
export function useCheckInAlertTime(uid) {
  const key = uid ? `planer:checkin-alert:${uid}` : null;
  const time = useSyncExternalStore(subscribe, () => {
    const value = read(key);
    if (value === 'off') return null;
    return parseAlertTime(value) ? value : DEFAULT_ALERT_TIME;
  }, () => DEFAULT_ALERT_TIME);
  const setTime = value => {
    if (!key || (value !== null && !parseAlertTime(value))) throw new Error('Invalid alert time');
    window.localStorage.setItem(key, value ?? 'off');
    window.dispatchEvent(new Event(changeEvent));
  };
  return [time, setTime];
}

// 이번 실행에서 알림을 확인한 계정. 앱을 다시 켜면 비어서, 그날 이미 보냈어도 인증이 남았으면 한 번 더 띄운다
const checkedThisLaunch = new Set();

/** 알림 시각이 지났는데 오늘 할 인증(돈까스·친구 그룹)이 남았으면 Windows 알림을 띄운다 (앱이 켜져 있을 때만, 하루 한 번 + 앱을 켤 때마다 한 번) */
export function useCheckInAlert(uid, discordId, tonkatsu, time, { groups = [], groupsReady = true, groupDataById = {} } = {}) {
  const api = typeof window !== 'undefined' ? window.electronAPI : null;
  const { ready, me } = tonkatsu;
  const hasTonkatsu = Boolean(discordId);
  const hasGroups = groups.length > 0;
  const groupPlansReady = groupsReady && allGroupsLoaded(groups, groupDataById);
  useEffect(() => {
    if (!uid || !time || !api?.showCheckInAlert) return undefined;
    if (!groupsReady) return undefined;
    if (!hasTonkatsu && !hasGroups) return undefined;
    if (hasTonkatsu && !ready) return undefined;
    if (hasGroups && !groupPlansReady) return undefined;
    const sentKey = `planer:checkin-alert-sent:${uid}`;
    const check = () => {
      const date = alertDateDue(time, checkedThisLaunch.has(uid) ? read(sentKey) : null);
      if (!date) return;
      try { window.localStorage.setItem(sentKey, date); } catch { return; } // 기록을 못 남기면 반복될 수 있어 보내지 않음
      checkedThisLaunch.add(uid);
      const tonkatsuDue = hasTonkatsu ? dueTodayPlans(me, date) : [];
      const groupDue = hasGroups ? dueTodayGroupPlans(groups, groupDataById, uid, date) : [];
      if (tonkatsuDue.length || groupDue.length) {
        api.showCheckInAlert(combinedAlertMessage({ tonkatsuDue, groupDue }));
      }
    };
    check();
    const timer = setInterval(check, 20 * 1000);
    return () => clearInterval(timer);
  }, [uid, hasTonkatsu, hasGroups, groupsReady, groupPlansReady, time, ready, me, groups, groupDataById, api]);
}
