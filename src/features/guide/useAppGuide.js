import { useEffect, useState } from 'react';
import { isWebApp } from '../../lib/platform';
import { introsForChanges } from './startGuide.mjs';
import { useCoachMarks } from './useCoachMarks';
import { useGuideState } from './useGuideState';
import { useStartGuide } from './useStartGuide';

// 처음 설치 안내: 시작 체크리스트와 키 힌트는 새 계정에만 보이고, 기능 소개는 어느 계정이든 화면을 처음 켤 때 한 번 본다.
// viewShown은 지금 보이는 보기, activateView(보기 id)는 안내의 버튼이 그 화면을 연다. openGoal은 하루 목표 창을 연다.
// onFeatureChange(changes)는 기능 추가 창에서 바꾼 켜짐·꺼짐을 저장하고, 새로 켠 기능의 소개 카드를 쌓는다.
export function useAppGuide({ uid, newAccount, learning, runningTimerStart, viewShown, activateView, tabVisibility, setTabVisible, featuresOpen, openGoal }) {
  const [guide, updateGuide] = useGuideState(uid);
  const startGuideOn = newAccount && !guide.startClosed && learning.ready;
  const startSteps = useStartGuide({ enabled: startGuideOn, guide, updateGuide, learning, runningTimerStart });
  const startShown = startGuideOn && (viewShown === 'planner' || viewShown === 'season');
  const coachMarks = useCoachMarks(startShown, startShown ? startSteps.find(step => !step.done)?.id : null, viewShown);
  const startActions = {
    record: () => { if (viewShown === 'planner') document.querySelector('.planner-right')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); else activateView('planner'); },
    goal: openGoal,
  };
  const [intros, setIntros] = useState([]);
  useEffect(() => { setIntros([]); }, [uid]);
  const onFeatureChange = changes => {
    setTabVisible(changes);
    const { intros: fresh, seen } = introsForChanges(changes, tabVisibility, guide.introsSeen);
    if (!fresh.length) return;
    updateGuide({ introsSeen: seen });
    setIntros(previous => [...previous, ...fresh]);
  };
  // 소개 카드는 기능 추가 창이 닫힌 뒤에 보인다(창이 열려 있는 동안은 모달에 가려진다).
  const shownIntro = featuresOpen ? null : intros[0];
  const nextIntro = () => setIntros(previous => previous.slice(1));
  const showTabHint = newAccount && !isWebApp && !guide.tabHintUsed;
  const arrowHint = newAccount && !isWebApp && !guide.arrowHintUsed;
  return { updateGuide, startShown, startSteps, startActions, coachMarks, shownIntro, nextIntro, onFeatureChange, showTabHint, arrowHint };
}
