import { useEffect, useRef } from 'react';
import { stepSubView } from './appTabs.mjs';
import { hasVisibleModal, isEditingTarget } from './keyboardShortcuts.mjs';

// Tab / Shift+Tab: 하위 화면이 있는 탭 안에서 그 안의 화면을 바꾼다(탭 사이는 옮기지 않는다). onStep(보기 id)은 매번 최신 함수를 부른다.
// 글 입력 중이거나 창(모달)이 열려 있거나 보조키를 누른 경우는 건드리지 않는다.
export function useSubViewKeys(active, tabs, currentView, onStep) {
  const latest = useRef({ tabs, currentView, onStep });
  latest.current = { tabs, currentView, onStep };
  useEffect(() => {
    if (!active) return;
    const onKeyDown = event => {
      if (event.key !== 'Tab' || event.repeat || event.defaultPrevented || event.isComposing
        || event.altKey || event.ctrlKey || event.metaKey
        || isEditingTarget(event.target) || hasVisibleModal()) return;
      const next = stepSubView(latest.current.tabs, latest.current.currentView, event.shiftKey ? -1 : 1);
      if (!next) return;
      event.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      latest.current.onStep(next);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);
}
