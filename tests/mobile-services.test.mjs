// 휴대폰 웹앱 홈 바로가기·전체 서비스 목록 (src/features/navigation/mobileServices.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SHORTCUTS, MOBILE_SERVICES, addShortcut, availableServices, moveShortcut, readShortcuts, removeShortcut, serviceOfView }
  from '../src/features/navigation/mobileServices.mjs';
import { allViews } from '../src/features/navigation/appTabs.mjs';

test('home shortcuts default to media, music gallery and groups, or to 기록 alone for a new account', () => {
  assert.deepEqual(DEFAULT_SHORTCUTS, ['media', 'music', 'groups']);
  assert.deepEqual(readShortcuts(null), DEFAULT_SHORTCUTS);
  assert.deepEqual(readShortcuts('broken'), DEFAULT_SHORTCUTS);
  assert.deepEqual(readShortcuts('{"a":1}'), DEFAULT_SHORTCUTS);
  assert.deepEqual(readShortcuts(null, true), ['time']);
  assert.deepEqual(readShortcuts('["media"]', true), ['media'], 'a saved list is kept');
});

test('saved shortcuts keep their order, drop unknown and repeated ids, and may be empty', () => {
  assert.deepEqual(readShortcuts(JSON.stringify(['time', 'nope', 'music', 'time'])), ['time', 'music']);
  assert.deepEqual(readShortcuts('[]'), []);
  const every = MOBILE_SERVICES.map(service => service.id);
  assert.deepEqual(readShortcuts(JSON.stringify(every)), every, 'there is no limit on how many shortcuts are kept');
});

test('editing moves, adds and removes shortcuts without going past either end', () => {
  const list = ['media', 'music', 'groups'];
  assert.deepEqual(moveShortcut(list, 'music', -1), ['music', 'media', 'groups']);
  assert.deepEqual(moveShortcut(list, 'music', 1), ['media', 'groups', 'music']);
  assert.equal(moveShortcut(list, 'media', -1), list);
  assert.equal(moveShortcut(list, 'groups', 1), list);
  assert.deepEqual(addShortcut(list, 'time'), ['media', 'music', 'groups', 'time']);
  assert.equal(addShortcut(list, 'music'), list);
  assert.equal(addShortcut(list, 'unknown'), list);
  assert.deepEqual(removeShortcut(list, 'music'), ['media', 'groups']);
});

test('services follow the visible views, and 여가 › 매체·음악 are turned on separately', () => {
  const ids = services => services.map(service => service.id);
  assert.deepEqual(ids(availableServices([])), []);
  assert.deepEqual(ids(availableServices(['planner'])), ['time']);
  assert.deepEqual(availableServices(['planner']).map(service => service.label), ['기록']);
  assert.deepEqual(ids(availableServices(['media', 'planner'])), ['media', 'time']);
  assert.deepEqual(ids(availableServices(['music', 'works', 'planner'])), ['music', 'time']);
  const shown = availableServices(['today', 'planner', 'media', 'music', 'habits']);
  assert.deepEqual(ids(shown), ['media', 'music', 'today', 'time', 'habits']);
  assert.deepEqual(shown.find(service => service.id === 'time').views, ['planner'], 'a hidden sub-view is left out');
  assert.deepEqual(shown.find(service => service.id === 'habits').views, ['habits']);
});

test('every app view the web app can open belongs to exactly one mobile service', () => {
  for (const view of allViews().filter(view => view.requires !== 'desktop')) assert.ok(serviceOfView(view.id), view.id);
  assert.equal(serviceOfView('works'), null, '작품 is PC only');
  assert.equal(serviceOfView('control'), 'time');
  assert.equal(serviceOfView('music'), 'music');
  assert.equal(serviceOfView('season'), 'season');
  assert.equal(serviceOfView('groups-focus'), 'groups');
  assert.equal(serviceOfView('nope'), null);
  const all = MOBILE_SERVICES.flatMap(service => service.views);
  assert.equal(new Set(all).size, all.length);
});
