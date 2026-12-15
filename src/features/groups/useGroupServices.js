import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildSharedPartySummary } from '../season/seasonModel.mjs';
import { useCheckInAlert } from '../tonkatsu/useCheckInAlert';
import { toggleFriendDayPlan } from './groupService';
import { useFocusSessionAlerts } from './useFocusSessionAlerts';
import { useFocusSessions } from './useFocusSessions';
import { useGroupBackgroundSync } from './useGroupBackgroundSync';
import { useGroupNudgeAlerts } from './useGroupNudgeAlerts';
import { useMyGroupPlanData } from './useMyGroupPlanData';

// 앱 전체에 붙여 두는 친구 그룹 처리: 내 계획·인증, 인증·콕 찌르기·같이 집중 알림, 그룹으로 보내는 백그라운드 동기화, 같이 집중 세션.
// 어느 화면을 보고 있든 돌아야 해서 App에서 한 번만 부른다. activateView(보기 id)는 알림을 눌렀을 때 그 화면을 연다.
export function useGroupServices({ user, discordId, tonkatsu, checkInAlertTime, friendGroups, learning, sharedPet, countsTimer,
  seasonBoard, mediaItems, runStart, activateView }) {
  const uid = user?.uid;
  // 모든 그룹의 내 계획·인증: 학습 기록 자동 인증과 하루 계획에 고정한 그룹 계획이 같이 쓴다.
  const myGroupPlanData = useMyGroupPlanData(uid, friendGroups.groups);
  useCheckInAlert(uid, discordId, tonkatsu, checkInAlertTime, {
    groups: friendGroups.groups,
    groupsReady: friendGroups.ready,
    groupDataById: myGroupPlanData,
  });
  const sharedParty = useMemo(
    () => buildSharedPartySummary(seasonBoard.board, { blocks: learning.blocks, mediaItems, season: seasonBoard.board.season }),
    [seasonBoard.board, learning.blocks, mediaItems],
  );
  useGroupBackgroundSync({
    uid,
    displayName: user?.displayName || '',
    groups: friendGroups.groups,
    groupDataById: myGroupPlanData,
    learning,
    pet: sharedPet,
    sharedParty,
    countsTimer,
  });
  // 하루 계획에 고정한 그룹 계획: 오늘 할 일 탭과 시간 관리 상단 줄이 같이 쓴다.
  const groupPlans = useMemo(() => ({ groups: friendGroups.groups, dataById: myGroupPlanData }), [friendGroups.groups, myGroupPlanData]);
  const toggleGroupPlan = useCallback((item, action, date) => toggleFriendDayPlan(item, action, uid, date), [uid]);
  useGroupNudgeAlerts({ uid, groups: friendGroups.groups });
  // 같이 집중 세션: 다른 탭에서 공부하는 동안에도 집중 시간 기록·이어 열기·알림이 돌아야 해서 앱 전체에 둔다.
  const focus = useFocusSessions({ uid, groups: friendGroups.groups, runStart, pet: sharedPet });
  const focusAlerts = useFocusSessionAlerts({ uid, focus });
  const [focusRequest, setFocusRequest] = useState(null);
  useEffect(() => window.electronAPI?.onCheckInAlertClick?.(() => activateView('groups-plans')), [activateView]);
  useEffect(() => window.electronAPI?.onNudgeAlertClick?.(() => activateView('groups')), [activateView]);
  const { dismiss: dismissFocusAlert } = focusAlerts;
  const openFocusAlert = useCallback((item) => {
    dismissFocusAlert(item.key);
    setFocusRequest({ groupId: item.groupId });
    activateView('groups-focus');
  }, [dismissFocusAlert, activateView]);
  // 그 그룹의 같이 집중 화면을 연다(웹에서 세션 중에 공부를 시작할 때, 세션이 끝난 뒤 정지·닫기를 할 때).
  const openFocusSession = useCallback(groupId => {
    setFocusRequest({ groupId });
    activateView('groups-focus');
  }, [activateView]);
  return { myGroupPlanData, groupPlans, toggleGroupPlan, focus, focusAlerts, focusRequest, openFocusAlert, openFocusSession };
}
