import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildViews } from '../tonkatsu/tonkatsuCore.mjs';
import { useBaseDate } from '../tonkatsu/useTonkatsu';
import { computeGroupLedger } from './groupSettlement.mjs';
import { subscribeGroupData, subscribeMyGroups } from './groupService';

const DATA_KEYS = ['members', 'plans', 'checkIns', 'offDays', 'presence', 'fineAdjustments'];
const EMPTY_DATA = {};
const storageKey = (uid) => `planer:active-friend-group:${uid}`;

function readSelectedGroup(uid) {
  if (!uid || typeof window === 'undefined') return null;
  try { return window.localStorage.getItem(storageKey(uid)) || null; }
  catch { return null; }
}

function saveSelectedGroup(uid, groupId) {
  if (!uid || typeof window === 'undefined') return;
  try {
    if (groupId) window.localStorage.setItem(storageKey(uid), groupId);
    else window.localStorage.removeItem(storageKey(uid));
  } catch { /* 저장 공간 제한 무시 */ }
}

/** 내가 속한 친구 그룹 목록과 현재 선택된 그룹 관리 */
export function useMyFriendGroups(uid) {
  const [state, setState] = useState({ uid: null, groups: [], ready: false, error: null });
  const [selectedByUid, setSelectedByUid] = useState({ uid: null, groupId: null });

  useEffect(() => {
    if (!uid) return undefined;
    let active = true;
    const stop = subscribeMyGroups(
      uid,
      (groups) => active && setState({ uid, groups, ready: true, error: null }),
      (error) => active && setState((prev) => ({ uid, groups: prev.uid === uid ? prev.groups : [], ready: true, error }))
    );
    return () => { active = false; stop(); };
  }, [uid]);

  const groups = useMemo(() => (state.uid === uid ? state.groups : []), [state.uid, state.groups, uid]);
  const ready = Boolean(uid) && state.uid === uid && state.ready;
  const error = state.uid === uid ? state.error : null;

  const preferredId = selectedByUid.uid === uid ? selectedByUid.groupId : readSelectedGroup(uid);
  const activeGroup = useMemo(() => {
    if (!groups.length) return null;
    return groups.find((g) => g.id === preferredId) || groups[0];
  }, [groups, preferredId]);

  const selectGroup = useCallback((groupId) => {
    if (!uid) return;
    setSelectedByUid({ uid, groupId });
    saveSelectedGroup(uid, groupId);
  }, [uid]);

  return { groups, ready, error, activeGroup, activeGroupId: activeGroup?.id || null, selectGroup };
}

/** 선택한 친구 그룹의 상세 데이터(멤버·계획·인증·휴식·공부현황) 구독 */
export function useFriendGroupDetail(group, enabled) {
  const today = useBaseDate();
  const groupId = group?.id && enabled ? group.id : null;
  const [state, setState] = useState({ groupId: null, data: {}, error: null });
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!groupId) return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 60 * 1000);
    return () => clearInterval(timer);
  }, [groupId]);

  useEffect(() => {
    if (!groupId) return undefined;
    let active = true;
    const stop = subscribeGroupData(
      groupId,
      (name, docs) => active && setState((s) => ({
        groupId,
        data: { ...(s.groupId === groupId ? s.data : {}), [name]: docs },
        error: null,
      })),
      (error) => active && setState((s) => ({ ...s, groupId, error }))
    );
    return () => { active = false; stop(); };
  }, [groupId]);

  const data = state.groupId === groupId ? state.data : EMPTY_DATA;
  const ready = Boolean(groupId) && DATA_KEYS.every((k) => Boolean(data[k]));
  const members = useMemo(() => data.members || [], [data.members]);
  const plans = useMemo(() => data.plans || [], [data.plans]);
  const checkIns = useMemo(() => data.checkIns || [], [data.checkIns]);
  const offDays = useMemo(() => data.offDays || [], [data.offDays]);
  const presence = useMemo(() => data.presence || [], [data.presence]);
  const fineAdjustments = useMemo(() => data.fineAdjustments || [], [data.fineAdjustments]);

  const views = useMemo(
    () => (ready ? buildViews({ plans, checkIns, offDays, members }) : {}),
    [ready, plans, checkIns, offDays, members]
  );

  const ledger = useMemo(
    () => (ready
      ? computeGroupLedger({
          members,
          plans,
          checkIns,
          offDays,
          fineAdjustments,
          fineAmount: group?.fineAmount ?? 3000,
          nowMs,
        })
      : { latestSettled: '', byMember: {}, entries: [] }),
    [ready, members, plans, checkIns, offDays, fineAdjustments, group?.fineAmount, nowMs]
  );

  return {
    ready,
    today,
    nowMs,
    error: state.groupId === groupId ? state.error : null,
    members,
    plans,
    checkIns,
    offDays,
    presence,
    views,
    ledger,
  };
}
