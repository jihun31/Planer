import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { isNewAccount, readTabOrder, readTabVisibility } from '../src/features/navigation/tabVisibility.mjs';
import { APP_TABS, DEFAULT_TAB_ORDER, HIDEABLE_IDS, LEGACY_TAB_ORDER, availableViews, normalizeTabOrder, orderTabs, placeTab,
  resolveView, stepSubView, tabAvailable, viewForTab, viewOrder, visibleTabs } from '../src/features/navigation/appTabs.mjs';

const allShown = {today:true,calendar:true,control:true,learning:true,habits:true,arrival:true,notes:true,media:true,works:true,music:true,groups:true,checkin:true};
const allHidden = Object.fromEntries(Object.keys(allShown).map(id => [id,false]));
const newDefault = {...allHidden,learning:true};
const topIds = tabs => tabs.map(tab => tab.id);
const views = (tabs,id) => tabs.find(tab => tab.id === id).views.map(view => view.id);

test('six features; control·learning, calendar, arrival, check-in and works·music live inside them', () => {
  assert.equal(new Set(APP_TABS.map(tab => tab.id)).size,APP_TABS.length);
  assert.deepEqual(HIDEABLE_IDS,['today','calendar','control','learning','habits','arrival','notes','media','works','music','groups','checkin']);
  const tabs = visibleTabs(allShown,{discord:false});
  assert.deepEqual(topIds(tabs),['today','time','habits','memo','media','groups']);
  assert.deepEqual(tabs.map(tab => tab.label),['📋 할 일','🕐 기록','🔁 습관','📝 메모','🎈 여가','👥 친구']);
  assert.deepEqual(views(tabs,'time'),['planner','control','learning']);
  assert.deepEqual(views(tabs,'today'),['today','calendar']);
  assert.deepEqual(views(tabs,'habits'),['habits','arrival']);
  assert.deepEqual(views(tabs,'groups'),['groups','checkin']);
  assert.deepEqual(views(tabs,'memo'),['notes']);
  // 작품은 PC 앱에서만 열린다
  assert.deepEqual(views(tabs,'media'),['media','music']);
  assert.deepEqual(views(visibleTabs(allShown,{desktop:true}),'media'),['media','works','music']);
  assert.ok(APP_TABS.every(tab => tab.desc),'every feature has a one-line description');
  assert.deepEqual(viewOrder(tabs),['today','calendar','planner','control','learning','habits','arrival','notes','media','music','groups','checkin']);
  assert.deepEqual(availableViews({discord:false}).map(view => view.id),viewOrder(tabs));
  assert.equal(tabAvailable(APP_TABS.find(tab => tab.id === 'groups'),{discord:false}),true);
});

test('a new account starts with 기록 and 학습 기록 (통제 off); older accounts keep the old defaults', () => {
  // 새 계정: 저장한 값이 없으면 학습 기록만 켜짐 → 기록 탭에 기록·학습 기록 두 화면
  assert.deepEqual(readTabVisibility(null,{newAccount:true}),newDefault);
  assert.deepEqual(viewOrder(visibleTabs(readTabVisibility(null,{newAccount:true}),{discord:true})),['planner','learning']);
  assert.deepEqual(readTabVisibility(null,{newAccount:true,webApp:true}).media,false);
  assert.deepEqual(readTabVisibility('{"habits":true}',{newAccount:true}),{...newDefault,habits:true});
  // 예전 계정: 습관·아침 도착·여가·학습 기록만 꺼짐(웹앱은 매체가 보임)
  const legacy = {...allShown,habits:false,arrival:false,media:false,works:false,music:false,learning:false};
  assert.deepEqual(readTabVisibility(null),legacy);
  assert.deepEqual(readTabVisibility('invalid'),legacy);
  assert.equal(readTabVisibility(null,{webApp:true}).media,true);
  assert.equal(readTabVisibility(null,{webApp:true}).music,true);
  // 작품·음악은 예전 여가 설정을 이어받고, 따로 저장하면 그 값을 쓴다
  assert.deepEqual(readTabVisibility('{"media":true}'),{...legacy,media:true,works:true,music:true});
  assert.deepEqual(readTabVisibility('{"media":true,"works":false}'),{...legacy,media:true,music:true});
  assert.deepEqual(readTabVisibility('{"media":false,"music":true}'),{...legacy,music:true});
  assert.deepEqual(readTabVisibility('{"notes":false,"learning":true}'),{...legacy,notes:false,learning:true});
  // 저장한 설정은 계정 종류와 상관없이 그대로
  const saved = JSON.stringify({today:true,control:false,groups:false,checkin:true});
  assert.deepEqual(readTabVisibility(saved,{newAccount:true}),{...newDefault,today:true,checkin:true});
  assert.equal(readTabVisibility(saved).control,false);
  assert.equal(isNewAccount({metadata:{creationTime:'Sat, 12 Dec 2026 01:00:00 GMT'}}),true);
  assert.equal(isNewAccount({metadata:{creationTime:'Wed, 01 Jan 2025 00:00:00 GMT'}}),false);
  assert.equal(isNewAccount({}),false);
  assert.equal(isNewAccount(null),false);
});

test('features turn off view by view; a feature disappears only when all its views are off', () => {
  const order = visibility => viewOrder(visibleTabs(visibility,{}));
  // 기록은 끌 수 없다
  assert.deepEqual(order({...allHidden,planner:false,time:false}),['planner']);
  assert.deepEqual(order({...allShown,control:false,calendar:false}),['today','planner','learning','habits','arrival','notes','media','music','groups','checkin']);
  // 친구 그룹을 꺼도 인증이 켜져 있으면 친구 탭에 인증만 남는다(예전 계정의 인증 탭 설정 유지)
  assert.deepEqual(views(visibleTabs({...allShown,groups:false},{}),'groups'),['checkin']);
  assert.equal(visibleTabs({...allShown,groups:false,checkin:false},{}).some(tab => tab.id === 'groups'),false);
  assert.deepEqual(views(visibleTabs({...allShown,today:false},{}),'today'),['calendar']);
  assert.deepEqual(views(visibleTabs({...allShown,media:false},{desktop:true}),'media'),['works','music']);
  assert.equal(visibleTabs({...allShown,media:false,works:false,music:false},{desktop:true}).some(tab => tab.id === 'media'),false);
});

test('Tab toggles sub-views inside a tab only, remembers the last one per tab, and falls back to the first tab', () => {
  const tabs = visibleTabs(allShown,{});
  assert.equal(stepSubView(tabs,'planner',1),'control');
  assert.equal(stepSubView(tabs,'control',1),'learning');
  assert.equal(stepSubView(tabs,'learning',1),'planner');
  assert.equal(stepSubView(tabs,'planner',-1),'learning');
  assert.equal(stepSubView(tabs,'today',1),'calendar');
  assert.equal(stepSubView(tabs,'groups',1),'checkin');
  assert.equal(stepSubView(tabs,'habits',-1),'arrival');
  assert.equal(stepSubView(tabs,'notes',1),null);
  assert.equal(stepSubView(tabs,'media',1),'music');
  const desktop = visibleTabs(allShown,{desktop:true});
  assert.equal(stepSubView(desktop,'media',1),'works');
  assert.equal(stepSubView(desktop,'works',1),'music');
  assert.equal(stepSubView(desktop,'music',1),'media');
  assert.equal(stepSubView(visibleTabs({...allShown,works:false,music:false},{desktop:true}),'media',1),null);
  assert.equal(stepSubView(visibleTabs({...allShown,control:false,learning:false},{}),'planner',1),null);
  assert.equal(viewForTab(tabs.find(tab => tab.id === 'time'),{time:'learning'}),'learning');
  assert.equal(viewForTab(visibleTabs({...allShown,learning:false},{}).find(tab => tab.id === 'time'),{time:'learning'}),'planner');
  assert.equal(resolveView(tabs,'checkin'),'checkin');
  assert.equal(resolveView(visibleTabs({...allShown,checkin:false},{}),'checkin'),'groups');
  assert.equal(resolveView(visibleTabs({...allShown,arrival:false},{}),'arrival'),'habits');
  // 탭째 안 보이거나 모르는 보기, 처음 열 때(null)는 맨 앞 탭의 첫 보기(홈)
  assert.equal(resolveView(tabs,null),'today');
  assert.equal(resolveView(tabs,'unknown'),'today');
  assert.equal(resolveView(visibleTabs({...allShown,media:false},{}),'media'),'music');
  assert.equal(resolveView(visibleTabs({...allShown,media:false,music:false},{}),'media'),'today');
  assert.equal(resolveView(visibleTabs(allHidden,{}),null),'planner');
  assert.equal(resolveView(visibleTabs(allHidden,{}),'today'),'planner');
  assert.equal(resolveView(visibleTabs(allShown,{},orderTabs(['memo'])),null),'planner');
  assert.equal(resolveView(visibleTabs(allShown,{},orderTabs(['memo','today','time'])),null),'notes');
});

test('a saved tab order reorders navigation, survives bad data, and folds old tabs into their new home', () => {
  // 기본 순서는 기록부터. 순서를 저장한 적 없는 예전 계정은 예전 기본 순서(할 일부터)를 그대로 쓴다
  assert.deepEqual(DEFAULT_TAB_ORDER,['time','today','habits','memo','media','groups']);
  assert.deepEqual(LEGACY_TAB_ORDER,['today','time','habits','memo','media','groups']);
  assert.deepEqual(readTabOrder(null,true),DEFAULT_TAB_ORDER);
  assert.deepEqual(readTabOrder(null),LEGACY_TAB_ORDER);
  assert.deepEqual(readTabOrder('not-json'),LEGACY_TAB_ORDER);
  assert.deepEqual(readTabOrder('{"a":1}',true),DEFAULT_TAB_ORDER);
  assert.deepEqual(readTabOrder('["groups","time"]',true),['groups','time','today','habits','memo','media']);
  assert.deepEqual(readTabOrder(JSON.stringify(DEFAULT_TAB_ORDER)),DEFAULT_TAB_ORDER);
  const legacy = order => normalizeTabOrder(order,LEGACY_TAB_ORDER);
  // 모르는 id·중복은 버리고 빠진 탭은 기본 순서상 앞 탭 뒤에 끼운다
  assert.deepEqual(legacy(['memo','today','ghost','memo']),['memo','media','groups','today','time','habits']);
  // 합친 탭: 학습 기록 → 기록, 인증 → 친구, 캘린더 → 할 일, 메모 → 메모. 먼저 나온 자리를 이어받는다
  assert.deepEqual(legacy(['today','time','habits','memo','media','learning','groups','checkin']),LEGACY_TAB_ORDER);
  assert.deepEqual(legacy(['learning','today','time','checkin','groups']),['time','habits','memo','media','today','groups']);
  assert.deepEqual(legacy(['calendar','time','notes']),['today','time','habits','memo','media','groups']);
  const tabs = visibleTabs(allShown,{},orderTabs(['groups','time']));
  assert.deepEqual(topIds(tabs),['groups','time','today','habits','memo','media']);
});

test('dragging a tab places it at the drop slot among the tabs shown in the feature dialog', () => {
  assert.deepEqual(placeTab(null,'groups',0),['groups','time','today','habits','memo','media']);
  assert.deepEqual(placeTab(null,'time',2),['today','habits','time','memo','media','groups']);
  assert.deepEqual(placeTab(LEGACY_TAB_ORDER,'time',0),DEFAULT_TAB_ORDER);
  assert.deepEqual(placeTab(null,'time',0),DEFAULT_TAB_ORDER);
  assert.deepEqual(placeTab(null,'groups',6),DEFAULT_TAB_ORDER);
  assert.deepEqual(placeTab(null,'ghost',1),DEFAULT_TAB_ORDER);
  // 창에 없는 탭(조건이 안 맞는 탭 등)은 제자리에 두고 보이는 탭끼리만 자리를 바꾼다
  const shown = DEFAULT_TAB_ORDER.filter(id => id !== 'media');
  assert.deepEqual(placeTab(null,'groups',3,shown),['time','today','habits','groups','media','memo']);
});

function loadHook(file,name,globals) {
  const storage = new Map(), events = [];
  const context = vm.createContext({...globals,Event,
    window:{localStorage:{getItem:key => storage.get(key) ?? null,setItem:(key,value) => storage.set(key,value),removeItem:key => storage.delete(key)},
      dispatchEvent:event => events.push(event.type)},
    useSyncExternalStore:(_subscribe,read) => read(),useMemo:create => create()});
  const source = fs.readFileSync(file,'utf8').replace(/import[^;]+;/g,'').replace('export function','function');
  vm.runInContext(source + `\nglobalThis.hook = ${name};`,context);
  return {hook:context.hook,events,storage};
}

test('feature choices survive reopening, remain account-specific, and notify mounted navigation', () => {
  const load = (isWebApp = false) => loadHook('src/features/navigation/useTabVisibility.js','useTabVisibility',{readTabVisibility,HIDEABLE_IDS,isWebApp});
  const {hook,events,storage} = load();
  const [value,set] = hook('alice');
  assert.equal(value.notes,true);
  set({notes:false,control:false});set({calendar:false});
  assert.equal(hook('alice')[0].notes,false);
  assert.equal(hook('alice')[0].control,false);
  assert.equal(hook('alice')[0].calendar,false);
  assert.equal(hook('bob')[0].notes,true);
  assert.throws(() => set({planner:false}));
  assert.throws(() => set({}));
  assert.throws(() => set({notes:'no'}));
  assert.deepEqual(events,['planer:tab-visibility','planer:tab-visibility']);
  // 새 계정은 기록·학습 기록만 켜진 채 시작하고, 켠 기능만 저장된다
  assert.equal(hook('carol',true)[0].today,false);
  hook('carol',true)[1]({habits:true});
  assert.deepEqual(JSON.parse(storage.get('planer:tab-visibility:carol')),{...newDefault,habits:true});
  // 예전 계정의 웹앱은 매체가 보이고, 다른 기능을 바꿔도 남고, 직접 끄면 꺼진다
  const web = load(true).hook;
  assert.equal(load(false).hook('alice')[0].media,false);
  assert.equal(web('alice')[0].media,true);
  web('alice')[1]({notes:false});
  assert.equal(web('alice')[0].media,true);
  web('alice')[1]({media:false});
  assert.equal(web('alice')[0].media,false);
});

test('tab order survives reopening per account and can be reset to the default', () => {
  const {hook,events,storage} = loadHook('src/features/navigation/useTabOrder.js','useTabOrder',{readTabOrder});
  const [order,set] = hook('alice');
  assert.deepEqual(order,LEGACY_TAB_ORDER);
  set(placeTab(order,'groups',4));
  assert.deepEqual(hook('alice')[0],['today','time','habits','memo','groups','media']);
  assert.deepEqual(hook('bob')[0],LEGACY_TAB_ORDER);
  assert.deepEqual(hook('carol',true)[0],DEFAULT_TAB_ORDER);
  set(['ghost','checkin']);
  assert.deepEqual(JSON.parse(storage.get('planer:tab-order:alice')),normalizeTabOrder(['groups'],LEGACY_TAB_ORDER));
  set(null);
  assert.equal(storage.has('planer:tab-order:alice'),false);
  assert.deepEqual(hook('alice')[0],LEGACY_TAB_ORDER);
  assert.throws(() => set('today'));
  assert.throws(() => hook(null)[1]([]));
  assert.deepEqual(events,['planer:tab-order','planer:tab-order','planer:tab-order']);
});
