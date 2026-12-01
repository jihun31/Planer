import { useEffect, useState } from 'react';
import { subscribeMyGroupPlanData } from './groupService';

/**
 * 내가 속한 모든 친구 그룹에서 내 계획·인증·휴식만 구독한다.
 * 학습 기록 자동 인증(useGroupBackgroundSync)과 하루 계획 고정(TodayMain)이 같은 구독을 나눠 쓴다.
 * 반환: { [groupId]: { plans, checkIns, offDays } }. 그룹에 가입하지 않았으면 아무 리스너도 열지 않는다.
 */
export function useMyGroupPlanData(uid, groups) {
  const groupIdsKey = groups.map((g) => g.id).sort().join(',');
  const [state, setState] = useState({ key: '', data: {} });
  const key = uid && groupIdsKey ? `${uid}|${groupIdsKey}` : '';

  useEffect(() => {
    if (!key) return undefined;
    let active = true;
    const stops = groupIdsKey.split(',').map((groupId) =>
      subscribeMyGroupPlanData(
        groupId,
        uid,
        (name, docs) => {
          if (!active) return;
          setState((prev) => {
            const data = prev.key === key ? prev.data : {};
            return { key, data: { ...data, [groupId]: { ...(data[groupId] || {}), [name]: docs } } };
          });
        },
        () => {}
      )
    );
    return () => {
      active = false;
      stops.forEach((stop) => stop());
    };
  }, [key, uid, groupIdsKey]);

  return state.key === key ? state.data : EMPTY;
}

const EMPTY = {};
