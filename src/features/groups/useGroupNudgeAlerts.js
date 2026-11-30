import { useEffect, useRef, useState } from 'react';
import { useBaseDate } from '../tonkatsu/useTonkatsu';
import { petPngDataUrl } from '../pet/petPng';
import { nudgeShowKey, nudgeText, nudgesToShow } from './nudgeModel.mjs';
import { markFriendNudgeSeen, subscribeFriendNudges } from './groupService';

/**
 * 나에게 온 깨우기를 Windows 알림으로 띄우고 받았다고 표시한다(보낸 사람 화면의 '전달됨').
 * 앱이 켜져 있으면 바로, 꺼져 있었다면 같은 날(새벽 5시 기준) 안에 앱을 켤 때 띄운다. 지난 날짜의 깨우기는 띄우지 않는다.
 * 그룹마다 '받는 사람 == 나' 구독 하나만 두고, 쓰기는 받음 표시 한 번뿐이다.
 * Windows 알림을 띄울 수 없는 환경(브라우저)에서는 받았다고 표시하지 않는다.
 */
export function useGroupNudgeAlerts({ uid, groups }) {
  const today = useBaseDate();
  const groupIdsKey = groups.map((g) => g.id).sort().join(',');
  const [received, setReceived] = useState({});
  const shownRef = useRef(new Set());
  const canAlert = typeof window !== 'undefined' && Boolean(window.electronAPI?.showNudgeAlert);

  useEffect(() => {
    if (!uid || !groupIdsKey || !canAlert) return undefined;
    let active = true;
    const stops = groupIdsKey.split(',').map((groupId) =>
      subscribeFriendNudges(
        groupId,
        'toUid',
        uid,
        (docs) => active && setReceived((prev) => ({ ...prev, [groupId]: docs })),
        () => {}
      )
    );
    return () => {
      active = false;
      stops.forEach((stop) => stop());
    };
  }, [uid, groupIdsKey, canAlert]);

  useEffect(() => {
    if (!uid || !canAlert) return;
    const ids = groupIdsKey ? groupIdsKey.split(',') : [];
    for (const groupId of ids) {
      for (const nudge of nudgesToShow(received[groupId], uid, today)) {
        const key = nudgeShowKey(groupId, nudge);
        if (shownRef.current.has(key)) continue;
        shownRef.current.add(key);
        const icon = nudge.petType ? petPngDataUrl(nudge.petType, nudge.petStage ?? 0) : Promise.resolve(null);
        icon
          .then((png) => {
            window.electronAPI.showNudgeAlert({ id: `${groupId}-${nudge.fromUid}`, text: nudgeText(nudge), icon: png });
            return markFriendNudgeSeen(groupId, nudge.id);
          })
          .catch(() => {});
      }
    }
  }, [uid, canAlert, groupIdsKey, received, today]);
}
