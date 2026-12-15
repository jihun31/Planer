import { useMemo } from 'react';
import { activitySelectionForDate, countsAsLearning } from '../learning/learningStats.mjs';
import { useTimerElapsedMinutes } from '../planner/runningTimer';
import { isDayStarted, liveTodayMinutes, sharedPetFromProgress, visiblePetProgress } from './petModel.mjs';

// 켜 둔 타이머와 오늘 학습 시간으로 지금 보이는 펫을 정한다. 타이머 팝업 펫(timerPet)과 친구 그룹에 공유할 펫(sharedPet)도 여기서 만든다.
// countsTimer(metadata): 켜 둔 타이머의 기록이 오늘 학습 시간에 들어가는지(저장된 기록과 같은 기준: 학습 활동 선택·직접 입력 포함 여부).
export function useLivePet({ signedIn, petPrefs, learning, runningStudyTimer, runningTimerStart, runningActivityId }) {
  const studying = Boolean(runningStudyTimer);
  const countsTimer = useMemo(() => {
    const selection = activitySelectionForDate(learning.history, learning.stats.today);
    const activityMap = Object.fromEntries(learning.activities.map(activity => [activity.id, activity]));
    return metadata => countsAsLearning(learning.history, selection, activityMap, metadata);
  }, [learning.history, learning.activities, learning.stats.today]);
  // 공부 타이머를 켜 둔 동안 지난 분만큼 펫 단계가 실시간으로 오른다(시간 관리 타이머·친구 그룹 공유 펫).
  const studyElapsedMinutes = useTimerElapsedMinutes(runningStudyTimer?.startTs);
  const studyTimerCounts = Boolean(runningStudyTimer) && countsTimer(runningStudyTimer);
  // 켜 둔 타이머의 활동에 펫을 정해 뒀으면 기본 펫 대신 그 펫이 보인다(단계는 같은 하루 목표 달성률).
  // idlePet은 타이머가 꺼졌을 때 보일 기본 펫(앱을 닫을 때 친구에게 보낼 그림).
  const { current: currentPet, idle: idlePet } = useMemo(() => {
    if (!signedIn) return { current: null, idle: null };
    return visiblePetProgress(petPrefs, runningActivityId, {
      todayMinutes: liveTodayMinutes({ todayMinutes: learning.stats.todayMinutes, elapsedMinutes: studyElapsedMinutes, counts: studyTimerCounts }),
      goalMinutes: learning.stats.goal?.minutes ?? 0,
      started: isDayStarted(learning.blocks, runningTimerStart, learning.stats.today),
      studying,
    });
  }, [signedIn, petPrefs, runningActivityId, learning.blocks, learning.stats.today, learning.stats.todayMinutes, learning.stats.goal, runningTimerStart,
    studying, studyElapsedMinutes, studyTimerCounts]);
  // 타이머 팝업 펫: 저장된 기록 분에서 시작해 팝업이 경과 시간만큼 단계를 올린다(경과 분을 두 번 더하지 않게 저장된 값만 넘긴다).
  // 펫 종류는 타이머가 고른 활동으로 정한다(useTimerPet).
  const petEnabled = Boolean(currentPet);
  const timerPet = useMemo(() => {
    if (!petEnabled) return null;
    return {
      prefs: petPrefs,
      todayMinutes: learning.stats.todayMinutes,
      goalMinutes: learning.stats.goal?.minutes ?? 0,
      counts: countsTimer,
    };
  }, [petEnabled, petPrefs, learning.stats.todayMinutes, learning.stats.goal, countsTimer]);
  // 친구 그룹에는 펫 종류와 지금 보이는 그림 번호를 공유한다(펫을 껐으면 null).
  const sharedPet = useMemo(() => sharedPetFromProgress(currentPet, idlePet), [currentPet, idlePet]);
  return { countsTimer, currentPet, timerPet, sharedPet };
}
