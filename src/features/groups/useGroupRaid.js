import { useCallback, useEffect, useState } from 'react';
import { doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';

export function subscribeGroupRaid(groupId, onNext, onError) {
  if (!groupId) return () => {};
  return onSnapshot(
    doc(db, 'friendGroups', groupId, 'raid', 'main'),
    snap => onNext(snap.exists() ? snap.data() : null),
    onError,
  );
}

export async function syncGroupRaidContribution(groupId, uid, nextMine, nextLogs) {
  if (!groupId || !uid) return;
  await updateDoc(doc(db, 'friendGroups', groupId, 'raid', 'main'), {
    [`contributions.${uid}`]: nextMine,
    logs: Array.isArray(nextLogs) ? nextLogs.slice(0, 20) : [],
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

async function saveGroupRaid(groupId, uid, raid) {
  if (!groupId || !uid) return;
  await setDoc(doc(db, 'friendGroups', groupId, 'raid', 'main'), {
    active: Boolean(raid.active),
    bossEmoji: String(raid.bossEmoji || '🐉').slice(0, 12),
    bossName: String(raid.bossName || '협동 레이드').slice(0, 60),
    targetHours: Math.max(1, Math.min(5000, Number(raid.targetHours) || 120)),
    daysTotal: Math.max(1, Math.min(365, Math.round(Number(raid.daysTotal) || 14))),
    startDate: raid.startDate,
    rewardText: String(raid.rewardText || '').slice(0, 120),
    penaltyText: String(raid.penaltyText || '').slice(0, 120),
    contributions: raid.contributions && typeof raid.contributions === 'object' ? raid.contributions : {},
    logs: Array.isArray(raid.logs) ? raid.logs.slice(0, 20) : [],
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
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

  const save = useCallback(next => saveGroupRaid(groupId, uid, next), [groupId, uid]);

  return { raid, ready, save };
}
