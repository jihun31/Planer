import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { isNewAccount, readTabOrder, readTabVisibility } from '../src/features/navigation/tabVisibility.mjs';
import { APP_TABS, DEFAULT_TAB_ORDER, HIDEABLE_IDS, LEGACY_TAB_ORDER, availableViews, normalizeTabOrder, orderTabs, placeTab,
  resolveView, stepSubView, tabAvailable, viewForTab, viewOrder, visibleTabs } from '../src/features/navigation/appTabs.mjs';

const allShown = {
  season: true, today: true, control: true, habits: true, arrival: true, notes: true,
  media: true, works: true, music: true,
  groups: true, 'groups-plans': true, 'groups-ledger': true, 'groups-focus': true,
};
const allHidden = Object.fromEntries(Object.keys(allShown).map(id => [id, false]));
const newDefault = { ...allHidden, season: true };
const topIds = tabs => tabs.map(tab => tab.id);
const views = (tabs, id) => tabs.find(tab => tab.id === id).views.map(view => view.id);

test('six features; season·today, control, arrival, works·music and friend sub-views live inside them', () => {
  assert.equal(new Set(APP_TABS.map(tab => tab.id)).size, APP_TABS.length);
  assert.deepEqual(HIDEABLE_IDS, ['season', 'today', 'control', 'habits', 'arrival', 'notes', 'media', 'works', 'music', 'groups', 'groups-plans', 'groups-ledger', 'groups-focus']);
  const tabs = visibleTabs(allShown, { discord: false });
  assert.deepEqual(topIds(tabs), ['today', 'time', 'habits', 'memo', 'media', 'groups']);
  assert.deepEqual(tabs.map(tab => tab.label), ['⚔️ 계획', '🕐 기록', '🔁 습관', '📝 메모', '🎈 여가', '👥 친구']);
  assert.deepEqual(views(tabs, 'today'), ['season', 'today']);
  assert.deepEqual(views(tabs, 'time'), ['planner', 'control']);
  assert.deepEqual(views(tabs, 'habits'), ['habits', 'arrival']);
  assert.deepEqual(views(tabs, 'groups'), ['groups', 'groups-plans', 'groups-ledger', 'groups-focus']);
  assert.deepEqual(views(tabs, 'memo'), ['notes']);
  assert.deepEqual(views(tabs, 'media'), ['media', 'music']);
  assert.deepEqual(views(visibleTabs(allShown, { desktop: true }), 'media'), ['media', 'works', 'music']);
  assert.ok(APP_TABS.every(tab => tab.desc), 'every feature has a one-line description');
  assert.deepEqual(viewOrder(tabs), ['season', 'today', 'planner', 'control', 'habits', 'arrival', 'notes', 'media', 'music', 'groups', 'groups-plans', 'groups-ledger', 'groups-focus']);
  assert.deepEqual(availableViews({ discord: false }).map(view => view.id), viewOrder(tabs));
  assert.equal(tabAvailable(APP_TABS.find(tab => tab.id === 'groups'), { discord: false }), true);
});

test('a new account starts with 목표 and 기록; older accounts keep legacy defaults', () => {
  assert.deepEqual(readTabVisibility(null, { newAccount: true }), newDefault);
  assert.deepEqual(viewOrder(visibleTabs(readTabVisibility(null, { newAccount: true }), { discord: true })), ['season', 'planner']);
  assert.deepEqual(readTabVisibility(null, { newAccount: true, webApp: true }).media, false);
  assert.deepEqual(readTabVisibility('{"habits":true}', { newAccount: true }), { ...newDefault, habits: true });
  const legacy = { ...allShown, habits: false, arrival: false, media: false, works: false, music: false };
  assert.deepEqual(readTabVisibility(null), legacy);
  assert.deepEqual(readTabVisibility('invalid'), legacy);
  assert.equal(readTabVisibility(null, { webApp: true }).media, true);
  assert.equal(readTabVisibility(null, { webApp: true }).music, true);
  assert.deepEqual(readTabVisibility('{"media":true}'), { ...legacy, media: true, works: true, music: true });
  assert.deepEqual(readTabVisibility('{"media":true,"works":false}'), { ...legacy, media: true, music: true });
  assert.deepEqual(readTabVisibility('{"media":false,"music":true}'), { ...legacy, music: true });
  assert.deepEqual(readTabVisibility('{"notes":false}'), { ...legacy, notes: false });
  const saved = JSON.stringify({ today: true, control: false, groups: false });
  assert.deepEqual(readTabVisibility(saved, { newAccount: true }), { ...newDefault, today: true });
  assert.equal(readTabVisibility(saved).control, false);
  assert.equal(isNewAccount({ metadata: { creationTime: 'Sat, 12 Dec 2026 01:00:00 GMT' } }), true);
  assert.equal(isNewAccount({ metadata: { creationTime: 'Wed, 01 Jan 2025 00:00:00 GMT' } }), false);
  assert.equal(isNewAccount({}), false);
  assert.equal(isNewAccount(null), false);
});

test('features turn off view by view; a feature disappears only when all its views are off', () => {
  const order = visibility => viewOrder(visibleTabs(visibility, {}));
  assert.deepEqual(order({ ...allHidden, planner: false, time: false }), ['planner']);
  assert.deepEqual(order({ ...allShown, control: false, today: false }), ['season', 'planner', 'habits', 'arrival', 'notes', 'media', 'music', 'groups', 'groups-plans', 'groups-ledger', 'groups-focus']);
  assert.deepEqual(views(visibleTabs({ ...allShown, groups: false }, {}), 'groups'), ['groups-plans', 'groups-ledger', 'groups-focus']);
  assert.equal(visibleTabs({ ...allShown, groups: false, 'groups-plans': false, 'groups-ledger': false, 'groups-focus': false }, {}).some(tab => tab.id === 'groups'), false);
  assert.deepEqual(views(visibleTabs({ ...allShown, season: false }, {}), 'today'), ['today']);
  assert.deepEqual(views(visibleTabs({ ...allShown, media: false }, { desktop: true }), 'media'), ['works', 'music']);
  assert.equal(visibleTabs({ ...allShown, media: false, works: false, music: false }, { desktop: true }).some(tab => tab.id === 'media'), false);
});

test('Tab toggles sub-views inside a tab only, remembers the last one per tab, and falls back to the first tab', () => {
  const tabs = visibleTabs(allShown, {});
  assert.equal(stepSubView(tabs, 'planner', 1), 'control');
  assert.equal(stepSubView(tabs, 'control', 1), 'planner');
  assert.equal(stepSubView(tabs, 'season', 1), 'today');
  assert.equal(stepSubView(tabs, 'today', 1), 'season');
  assert.equal(stepSubView(tabs, 'groups', 1), 'groups-plans');
  assert.equal(stepSubView(tabs, 'groups-focus', 1), 'groups');
  assert.equal(stepSubView(tabs, 'habits', -1), 'arrival');
  assert.equal(stepSubView(tabs, 'notes', 1), null);
  assert.equal(stepSubView(tabs, 'media', 1), 'music');
  const desktop = visibleTabs(allShown, { desktop: true });
  assert.equal(stepSubView(desktop, 'media', 1), 'works');
  assert.equal(stepSubView(desktop, 'works', 1), 'music');
  assert.equal(stepSubView(desktop, 'music', 1), 'media');
  assert.equal(stepSubView(visibleTabs({ ...allShown, works: false, music: false }, { desktop: true }), 'media', 1), null);
  assert.equal(stepSubView(visibleTabs({ ...allShown, control: false }, {}), 'planner', 1), null);
  assert.equal(viewForTab(tabs.find(tab => tab.id === 'today'), { today: 'today' }), 'today');
  assert.equal(viewForTab(visibleTabs({ ...allShown, today: false }, {}).find(tab => tab.id === 'today'), { today: 'today' }), 'season');
  assert.equal(resolveView(tabs, 'groups-plans'), 'groups-plans');
  assert.equal(resolveView(visibleTabs({ ...allShown, 'groups-plans': false }, {}), 'groups-plans'), 'groups');
  assert.equal(resolveView(visibleTabs({ ...allShown, arrival: false }, {}), 'arrival'), 'habits');
  assert.equal(resolveView(tabs, null), 'season');
  assert.equal(resolveView(tabs, 'unknown'), 'season');
  assert.equal(resolveView(visibleTabs({ ...allShown, media: false }, {}), 'media'), 'music');
  assert.equal(resolveView(visibleTabs({ ...allShown, media: false, music: false }, {}), 'media'), 'season');
  assert.equal(resolveView(visibleTabs(allHidden, {}), null), 'planner');
  assert.equal(resolveView(visibleTabs(allHidden, {}), 'today'), 'planner');
  assert.equal(resolveView(visibleTabs(allShown, {}, orderTabs(['memo', 'today', 'time'])), null), 'notes');
});

test('a saved tab order reorders navigation, survives bad data, and defaults to 계획 leftmost', () => {
  assert.deepEqual(DEFAULT_TAB_ORDER, ['today', 'time', 'habits', 'memo', 'media', 'groups']);
  assert.deepEqual(LEGACY_TAB_ORDER, ['today', 'time', 'habits', 'memo', 'media', 'groups']);
  assert.deepEqual(readTabOrder(null, true), DEFAULT_TAB_ORDER);
  assert.deepEqual(readTabOrder(null), LEGACY_TAB_ORDER);
  assert.deepEqual(readTabOrder('not-json'), LEGACY_TAB_ORDER);
  assert.deepEqual(readTabOrder('{"a":1}', true), DEFAULT_TAB_ORDER);
  assert.deepEqual(readTabOrder('["groups","time"]', true), ['today', 'groups', 'time', 'habits', 'memo', 'media']);
  const legacy = order => normalizeTabOrder(order, LEGACY_TAB_ORDER);
  assert.deepEqual(legacy(['memo', 'today', 'ghost', 'memo']), ['memo', 'media', 'groups', 'today', 'time', 'habits']);
  assert.deepEqual(legacy(['today', 'time', 'habits', 'memo', 'media', 'learning', 'groups', 'checkin']), LEGACY_TAB_ORDER);
  assert.deepEqual(legacy(['learning', 'today', 'time', 'checkin', 'groups']), ['time', 'habits', 'memo', 'media', 'today', 'groups']);
  assert.deepEqual(legacy(['calendar', 'time', 'notes']), ['today', 'time', 'habits', 'memo', 'media', 'groups']);
  const tabs = visibleTabs(allShown, {}, orderTabs(['groups', 'time']));
  assert.deepEqual(topIds(tabs), ['today', 'groups', 'time', 'habits', 'memo', 'media']);
});

test('dragging a tab places it at the drop slot among the tabs shown in the feature dialog', () => {
  assert.deepEqual(placeTab(null, 'groups', 0), ['groups', 'today', 'time', 'habits', 'memo', 'media']);
  assert.deepEqual(placeTab(null, 'time', 2), ['today', 'habits', 'time', 'memo', 'media', 'groups']);
  assert.deepEqual(placeTab(null, 'today', 0), DEFAULT_TAB_ORDER);
  assert.deepEqual(placeTab(null, 'groups', 6), DEFAULT_TAB_ORDER);
  assert.deepEqual(placeTab(null, 'ghost', 1), DEFAULT_TAB_ORDER);
  const shown = DEFAULT_TAB_ORDER.filter(id => id !== 'media');
  assert.deepEqual(placeTab(null, 'groups', 3, shown), ['today', 'time', 'habits', 'groups', 'media', 'memo']);
});

function loadHook(file, name, globals) {
  const storage = new Map(), events = [];
  const context = vm.createContext({ ...globals, Event,
    window: { localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
      dispatchEvent: event => events.push(event.type) },
    useSyncExternalStore: (_subscribe, read) => read(), useMemo: create => create() });
  const source = fs.readFileSync(file, 'utf8').replace(/import[^;]+;/g, '').replace('export function', 'function');
  vm.runInContext(source + `\nglobalThis.hook = ${name};`, context);
  return { hook: context.hook, events, storage };
}

test('feature choices survive reopening, remain account-specific, and notify mounted navigation', () => {
  const load = (isWebApp = false) => loadHook('src/features/navigation/useTabVisibility.js', 'useTabVisibility', { readTabVisibility, HIDEABLE_IDS, isWebApp });
  const { hook, events, storage } = load();
  const [value, set] = hook('alice');
  assert.equal(value.notes, true);
  set({ notes: false, control: false }); set({ today: false });
  assert.equal(hook('alice')[0].notes, false);
  assert.equal(hook('alice')[0].control, false);
  assert.equal(hook('alice')[0].today, false);
  assert.equal(hook('bob')[0].notes, true);
  assert.throws(() => set({ planner: false }));
  assert.throws(() => set({}));
  assert.throws(() => set({ notes: 'no' }));
  assert.deepEqual(events, ['planer:tab-visibility', 'planer:tab-visibility']);
  assert.equal(hook('carol', true)[0].today, false);
  assert.equal(hook('carol', true)[0].season, true);
  hook('carol', true)[1]({ habits: true });
  assert.deepEqual(JSON.parse(storage.get('planer:tab-visibility:carol')), { ...newDefault, habits: true });
  const web = load(true).hook;
  assert.equal(load(false).hook('alice')[0].media, false);
  assert.equal(web('alice')[0].media, true);
  web('alice')[1]({ notes: false });
  assert.equal(web('alice')[0].media, true);
  web('alice')[1]({ media: false });
  assert.equal(web('alice')[0].media, false);
});

test('tab order survives reopening per account and can be reset to the default', () => {
  const { hook, events, storage } = loadHook('src/features/navigation/useTabOrder.js', 'useTabOrder', { readTabOrder });
  const [order, set] = hook('alice');
  assert.deepEqual(order, LEGACY_TAB_ORDER);
  set(placeTab(order, 'groups', 4));
  assert.deepEqual(hook('alice')[0], ['today', 'time', 'habits', 'memo', 'groups', 'media']);
  assert.deepEqual(hook('bob')[0], LEGACY_TAB_ORDER);
  assert.deepEqual(hook('carol', true)[0], DEFAULT_TAB_ORDER);
  set(['ghost', 'checkin']);
  assert.deepEqual(JSON.parse(storage.get('planer:tab-order:alice')), normalizeTabOrder(['groups'], LEGACY_TAB_ORDER));
  set(null);
  assert.equal(storage.has('planer:tab-order:alice'), false);
  assert.deepEqual(hook('alice')[0], LEGACY_TAB_ORDER);
  assert.throws(() => set('today'));
  assert.throws(() => hook(null)[1]([]));
  assert.deepEqual(events, ['planer:tab-order', 'planer:tab-order', 'planer:tab-order']);
});

test('"할 일" is not a tab or sub-view name (it belongs to the day plan and the 나중에 할 일 block)', () => {
  const names = APP_TABS.flatMap(tab => [tab.label, ...tab.views.map(view => view.label)]);
  assert.deepEqual(names.filter(name => name.includes('할 일')), []);
  assert.equal(new Set(names).size, names.length);
});
