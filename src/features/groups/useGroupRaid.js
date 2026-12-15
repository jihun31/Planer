import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { computeRaidSyncPatch } from '../season/seasonModel.mjs';

const raidRef = groupId => doc(db, 'friendGroups', groupId, 'raid', 'main');

export function subscribeGroupRaid(groupId, onNext, onError) {
  if (!groupId) return () => {};
  return onSnapshot(
    raidRef(groupId),
    snap => onNext(snap.exists() ? snap.data() : null),
    onError,
  );
}

/**
 * 내 기여도와 로그를 서버의 최신 레이드 문서 기준으로 고친다(트랜잭션).
 * 다른 멤버가 그사이 쓴 로그를 덮지 않고, 새 레이드가 시작됐으면 그 시작일로 데미지를 다시 계산한다.
 * damageOf(raid): 그 레이드 기간의 내 누적 공부 데미지.
 */
export async function syncGroupRaidContribution(groupId, uid, memberName, damageOf) {
  if (!groupId || !uid) return;
  const ref = raidRef(groupId);
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const raid = snap.data();
    const patch = computeRaidSyncPatch({ raid, uid, memberName, rawDamage: damageOf(raid) });
    if (!patch) return;
    tx.update(ref, {
      [`contributions.${uid}`]: patch.nextMine,
      logs: patch.nextLogs,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  });
}

const raidSettings = raid => ({
  bossEmoji: String(raid.bossEmoji || '🐉').slice(0, 12),
  bossName: String(raid.bossName || '협동 레이드').slice(0, 60),
  targetHours: Math.max(1, Math.min(5000, Number(raid.targetHours) || 120)),
  daysTotal: Math.max(1, Math.min(365, Math.round(Number(raid.daysTotal) || 14))),
  rewardText: String(raid.rewardText || '').slice(0, 120),
  penaltyText: String(raid.penaltyText || '').slice(0, 120),
});

// 새 레이드 시작·다음 보스: 기여도를 비우고 문서를 새로 쓴다.
async function startGroupRaid(groupId, uid, raid) {
  if (!groupId || !uid) return;
  await setDoc(raidRef(groupId), {
    active: true,
    ...raidSettings(raid),
    startDate: raid.startDate,
    contributions: {},
    logs: Array.isArray(raid.logs) ? raid.logs.slice(0, 20) : [],
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

// 진행 중 레이드의 설정·종료: 기여도와 로그는 건드리지 않는다.
async function updateGroupRaid(groupId, uid, fields) {
  if (!groupId || !uid) return;
  await updateDoc(raidRef(groupId), { ...fields, updatedBy: uid, updatedAt: serverTimestamp() });
}

export function useGroupRaid(groupId, uid) {
  const [raid, setRaid] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!groupId) {
      setRaid(null);
      setReady(false);
      return undefined;
    }
    setReady(false);
    return subscribeGroupRaid(
      groupId,
      data => { setRaid(data); setReady(true); },
      () => { setReady(true); },
    );
  }, [groupId]);

  const start = useCallback(next => startGroupRaid(groupId, uid, next), [groupId, uid]);
  const saveSettings = useCallback(next => updateGroupRaid(groupId, uid, raidSettings(next)), [groupId, uid]);
  const end = useCallback(() => updateGroupRaid(groupId, uid, { active: false }), [groupId, uid]);

  return { raid, ready, start, saveSettings, end };
}
