// 시즌 보드 저장소를 여는 탭 하나. 서버는 테스트의 Electron 메인 프로세스가 들고 있다(season-tabs-service-stub).
import { openSeasonBoard } from '../../src/features/season/seasonBoardStore.js';
import { seasonEdit } from '../../src/features/season/seasonEdits.mjs';

Object.assign(globalThis, {
  seasonEdit,
  openTab() {
    globalThis.tab?.close();
    globalThis.problem = null;
    globalThis.tab = openSeasonBoard('alice', {
      show: board => { globalThis.board = board; },
      report: next => { globalThis.problem = typeof next === 'function' ? next(globalThis.problem) : next; },
    });
  },
  check: done => globalThis.tab.update(seasonEdit('setSubquestDone', { questId: 'q1', subId: 's1', done })),
  kept: () => Object.keys(localStorage).filter(key => key.startsWith('planer-season-edit:')).length,
});
globalThis.loaded = true;
