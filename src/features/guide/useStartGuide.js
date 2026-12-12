import { useEffect, useMemo } from 'react';
import { GUIDE_STOP_TIMER_EVENT, startGuideSteps } from './startGuide.mjs';
import { isWebApp } from '../../lib/platform';

/**
 * 시작 체크리스트: 앱 데이터로 단계 완료를 판정하고, 타이머 연습은 켜는 순간 완료로 쳐서 잠시 뒤 정지시킨다.
 * enabled가 아니면(새 계정이 아니거나 이미 닫았으면) 아무것도 하지 않는다.
 */
export function useStartGuide({ enabled, guide, updateGuide, learning, runningTimerStart }) {
  const activityCount = learning.activities.filter(activity => !activity.archived).length;
  const steps = useMemo(() => startGuideSteps({
    activityCount, blockCount: learning.blocks.length, timerDone: guide.timerDone, goalCount: learning.history.length, keyboard: !isWebApp,
  }), [activityCount, learning.blocks.length, guide.timerDone, learning.history.length]);
  useEffect(() => {
    if (!enabled || guide.timerDone || runningTimerStart === null) return;
    updateGuide({ timerDone: true });
    // 정리 함수로 취소하지 않는다: 저장으로 이 효과가 다시 돌아도 정지 신호는 한 번 나가야 한다.
    setTimeout(() => window.dispatchEvent(new Event(GUIDE_STOP_TIMER_EVENT)), 1500);
  });
  return steps;
}
