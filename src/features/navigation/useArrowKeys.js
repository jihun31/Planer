import { useEffect, useRef } from 'react';
import { hasVisibleModal, isEditingTarget } from './keyboardShortcuts.mjs';

// 탭이 보일 때 ←/→ 키로 날짜·주·달을 넘긴다. onStep(-1 | 1)은 매번 최신 함수를 부른다.
// 글 입력 중이거나 창(모달)이 열려 있거나 보조키를 누른 경우는 건드리지 않는다.
export function useArrowKeys(active, onStep) {
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    if (!active) return;
    const onKeyDown = event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey
        || event.shiftKey || isEditingTarget(event.target) || hasVisibleModal()) return;
      event.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      step.current(event.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);
}
