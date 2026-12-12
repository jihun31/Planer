import { useEffect, useState } from 'react';

const visible = selector => [...document.querySelectorAll(selector)].find(el => el.getBoundingClientRect().width > 0) ?? null;

// 지금 할 단계의 버튼 옆에 띄울 말풍선 자리를 찾는다. 화면은 다른 컴포넌트가 그리므로 선택자로 찾고,
// 테두리가 필요한 대상(outline)에는 data-coach 속성만 붙였다 뗀다. step이 없거나 enabled가 아니면 빈 목록이다.
function coachTargets(step, view) {
  if (step === 'activity' && view === 'planner') return [{ el: visible('.act-manager form button[type=submit]'), text: '이름을 적고 눌러요', outline: true }];
  if (step === 'record' && view === 'planner') {
    const cell = visible('[data-schedule-minute]');
    return [
      { el: visible('.act-chip'), text: '이름을 눌러 타이머 시작', side: 'right', outline: true },
      // 시간표 칸은 화면 안에 보일 때만 가리킨다(밀려 있으면 체크리스트의 「시간표로 이동」으로 안내한다).
      { el: cell && cell.getBoundingClientRect().top < window.innerHeight - 60 ? cell : null, text: '또는 시간표 칸을 눌러 기록' },
    ];
  }
  if (step === 'goal') {
    if (view === 'learning') {
      const save = visible('.learning-goal .learning-primary');
      return [{ el: save || visible('.learning-heading .learning-button'), text: save ? '목표를 저장해요' : '하루 목표를 정해요', outline: true }];
    }
    return [{ el: visible('[data-view="learning"]'), text: '여기서 목표 설정', outline: true }];
  }
  return [];
}

export function useCoachMarks(enabled, step, view) {
  const [marks, setMarks] = useState([]);
  useEffect(() => {
    const clear = () => document.querySelectorAll('[data-coach]').forEach(el => el.removeAttribute('data-coach'));
    if (!enabled || !step) { clear(); setMarks([]); return undefined; }
    const mark = () => {
      clear();
      const next = coachTargets(step, view).filter(target => target.el).map(({ el, text, side = 'bottom', outline }) => {
        if (outline) el.setAttribute('data-coach', '');
        const box = el.getBoundingClientRect();
        return { text, side, rect: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height } };
      });
      setMarks(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    mark();
    const timer = setInterval(mark, 300);
    window.addEventListener('scroll', mark, true);
    window.addEventListener('resize', mark);
    return () => { clearInterval(timer); window.removeEventListener('scroll', mark, true); window.removeEventListener('resize', mark); clear(); setMarks([]); };
  }, [enabled, step, view]);
  return marks;
}
