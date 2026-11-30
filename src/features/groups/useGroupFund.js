import { useEffect, useState } from 'react';
import { subscribeGroupFund } from './groupService';

const KEYS = ['fund', 'fees', 'expenses'];

/** 모임 통장 화면을 열었을 때만 그 그룹의 통장 문서를 구독한다. */
export function useGroupFund(groupId) {
  const [state, setState] = useState({ groupId: null, data: {}, error: null });

  useEffect(() => {
    if (!groupId) return undefined;
    let active = true;
    const stop = subscribeGroupFund(
      groupId,
      (name, value) => active && setState((s) => ({
        groupId,
        data: { ...(s.groupId === groupId ? s.data : {}), [name]: value },
        error: null,
      })),
      (error) => active && setState((s) => ({ ...s, groupId, error }))
    );
    return () => { active = false; stop(); };
  }, [groupId]);

  const data = state.groupId === groupId ? state.data : {};
  return {
    ready: KEYS.every((k) => k in data),
    error: state.groupId === groupId ? state.error : null,
    fund: data.fund ?? null,
    fees: data.fees ?? [],
    expenses: data.expenses ?? [],
  };
}
