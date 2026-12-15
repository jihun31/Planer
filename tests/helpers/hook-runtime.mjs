// React 없이 실제 훅을 돌리는 작은 실행기. importService에 넘길 가짜 React 훅(useState 등)과 렌더·정리 함수를 준다.
// useEffect는 render가 끝난 뒤 실행하고, 의존값이 바뀌면 이전 정리 함수를 먼저 부른다.
//
//   const rt = createHookRuntime();
//   const { useTasks } = await importService('src/features/tasks/useTasks.js', { ...rt.react, subscribeTasks });
//   rt.render(useTasks, 'alice');   rt.close();
export function createHookRuntime() {
  const slots = [], pending = [];
  let cursor = 0;
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const memo = (compute, deps) => {
    const i = cursor++;
    if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { value: compute(), deps };
    return slots[i].value;
  };
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!slots[i]) slots[i] = { value: typeof initial === 'function' ? initial() : initial };
      return [slots[i].value, value => { slots[i].value = typeof value === 'function' ? value(slots[i].value) : value; }];
    },
    useRef(initial) {
      const i = cursor++;
      if (!slots[i]) slots[i] = { value: { current: initial } };
      return slots[i].value;
    },
    useCallback: (fn, deps) => memo(() => fn, deps),
    useMemo: memo,
    useEffect(fn, deps) {
      const i = cursor++;
      if (!slots[i] || !same(slots[i].deps, deps)) {
        slots[i]?.cleanup?.();
        slots[i] = { fn, deps };
        pending.push(() => { slots[i].cleanup = fn(); });
      }
    },
  };
  return {
    react,
    render(hook, ...args) {
      cursor = 0;
      const result = hook(...args);
      pending.splice(0).forEach(run => run());
      return result;
    },
    close() { slots.forEach(slot => slot?.cleanup?.()); },
  };
}

// 구독 함수 대역: 호출마다 감시자를 기록하고, 정리하면 stopped가 true가 된다.
export function createWatchers() {
  const watchers = [];
  const subscribe = (uid, next, onError) => {
    const watcher = { uid, next, onError, stopped: false };
    watchers.push(watcher);
    return () => { watcher.stopped = true; };
  };
  return { watchers, subscribe };
}

export const flush = () => new Promise(resolve => queueMicrotask(resolve));
