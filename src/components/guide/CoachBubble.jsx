import { useLayoutEffect, useRef, useState } from 'react';

// 다음 할 버튼 말풍선: 대상 옆에 따로 띄운다(탭 줄 같은 스크롤 영역을 늘리지 않고, 버튼 자신의 ::after와도 겹치지 않는다).
export default function CoachBubble({ mark }) {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (ref.current) setSize({ w: ref.current.offsetWidth, h: ref.current.offsetHeight });
  }, [mark.text]);
  const { rect, side, text } = mark, gap = 14;
  let left, top, arrow = 0;
  if (side === 'right') {
    left = rect.right + gap; top = rect.top + rect.height / 2 - size.h / 2;
  } else {
    left = Math.min(Math.max(8, rect.left + rect.width / 2 - size.w / 2), window.innerWidth - size.w - 8);
    top = rect.bottom + gap; arrow = rect.left + rect.width / 2 - left;
  }
  return <div ref={ref} className={`coach-bubble is-${side}`} style={{ left, top, '--arrow-x': `${arrow}px` }} role="note">{text}</div>;
}
