// 타이머 팝업 '항상'의 정지 후 요청(alwaysPopupStore): 정지한 계정의 활동 이름이 다른 계정의 팝업에 뜨지 않는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { importWithFakes } from './helpers/fake-modules.mjs';
import { createHookRuntime } from './helpers/hook-runtime.mjs';

test('정지한 뒤 계정이 바뀌면 그 요청을 다른 계정에 보이지 않고, 다시 들어와도 버린다', async () => {
  const rt = createHookRuntime(), react = { ...rt.react, useSyncExternalStore: (_subscribe, read) => read() };
  const store = await importWithFakes('src/features/planner/alwaysPopupStore.js', { react });
  let sent = [];
  globalThis.window = { electronAPI: { setAlwaysPopup: value => { if (value) sent.push(value.prompt?.finished.name ?? null); } } };
  const { useAlwaysTimerPopup } = await importWithFakes('src/features/planner/useAlwaysTimerPopup.js', {
    react, '/alwaysPopupStore': store,
    '/timerPreferences': { useTimerPopupMode: () => ['always'], useTimerCompactPreference: () => [true], useTimerPopupPosition: () => ['left'] },
    '/useTimerPet': { useTimerPet: () => () => null },
    '/restTimerCore': { read: () => ({ minutes: 5 }), planChangeEvent: 'rest' },
  });
  // 그 계정으로 화면을 두 번 그리는 동안 팝업에 보낸 활동 이름(없으면 null)
  const names = uid => { sent = []; for (let i = 0; i < 2; i++) rt.render(useAlwaysTimerPopup, { uid, openView() {} }); return [...new Set(sent)]; };
  const stop = name => store.setAlwaysPrompt('A', { finished: { name }, rest: null });
  names('A'); stop('수학');
  assert.deepEqual(names('A'), ['수학']);
  assert.deepEqual(names('B'), [null], '바뀐 계정에 이전 계정의 활동이 보였다');
  // A의 저장이 계정이 바뀐 뒤에 끝났다.
  stop('늦은 저장');
  assert.ok(!names('B').includes('늦은 저장'), '다른 계정에 보냈다');
  assert.deepEqual(names('A'), [null], '지난 요청이 다시 떴다');
  rt.close();
});
