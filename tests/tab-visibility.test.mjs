import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { readTabOrder, readTabVisibility } from '../src/features/navigation/tabVisibility.mjs';
import { APP_TABS, DEFAULT_TAB_ORDER, HIDEABLE_VIEW_IDS, HOME_VIEW, availableViews, moveTab, normalizeTabOrder, orderTabs,
  resolveView, stepSubView, tabAvailable, tabOfView, viewForTab, viewOrder, visibleTabs } from '../src/features/navigation/appTabs.mjs';

const allShown = {control:true,habits:true,arrival:true,notes:true,media:true,calendar:true,learning:true,groups:true,checkin:true};
const topIds = tabs => tabs.map(tab => tab.id);

test('one registry defines the tabs; planner/control and notes/calendar each live under one tab', () => {
  assert.equal(new Set(APP_TABS.map(tab => tab.id)).size,APP_TABS.length);
  assert.deepEqual(HIDEABLE_VIEW_IDS,['control','habits','arrival','notes','calendar','media','learning','groups','checkin']);
  const tabs = visibleTabs(allShown,{discord:false});
  // 학습 기록·친구 그룹은 기본적으로 인증 바로 왼쪽(맨 뒤쪽)
  assert.deepEqual(topIds(tabs),['today','time','habits','memo','media','learning','groups','checkin']);
  assert.deepEqual(tabs.find(tab => tab.id === 'time').views.map(view => view.id),['planner','control']);
  assert.deepEqual(tabs.find(tab => tab.id === 'memo').views.map(view => view.id),['notes','calendar']);
  assert.deepEqual(tabs.find(tab => tab.id === 'media').views.map(view => view.id),['media']);
  assert.deepEqual(tabs.find(tab => tab.id === 'habits').views.map(view => view.id),['habits','arrival']);
  assert.equal(tabOfView(tabs,'arrival').id,'habits');
  assert.equal(tabOfView(tabs,'calendar').id,'memo');
  assert.deepEqual(viewOrder(tabs),['today','planner','control','habits','arrival','notes','calendar','media','learning','groups','checkin']);
  assert.equal(tabOfView(tabs,'control').id,'time');
  // 인증은 디스코드 연동과 상관없이 보인다(친구 그룹 인증 + 연동했으면 돈까스 인증)
  assert.deepEqual(topIds(visibleTabs(allShown,{discord:true})),['today','time','habits','memo','media','learning','groups','checkin']);
  assert.deepEqual(availableViews({discord:false}).map(view => view.id),['today','planner','control','habits','arrival','notes','calendar','media','learning','groups','checkin']);
  assert.deepEqual(availableViews({}).filter(view => view.eager).map(view => view.id),['today']);
  assert.equal(tabAvailable(APP_TABS.find(tab => tab.id === 'checkin'),{discord:false}),true);
});

test('only optional views are hidden, preserving navigation order and the default visible views', () => {
  // 습관(습관·아침 도착)·여가·학습 기록은 설정에서 켜기 전까지 숨긴다
  const defaults = {...allShown,habits:false,arrival:false,media:false,learning:false};
  assert.deepEqual(readTabVisibility(null),defaults);
  assert.deepEqual(readTabVisibility('invalid'),defaults);
  const order = visibility => viewOrder(visibleTabs(visibility,{}));
  assert.deepEqual(readTabVisibility('{"notes":false}'),{...defaults,notes:false});
  assert.deepEqual(readTabVisibility('{"habits":true,"learning":true}'),{...defaults,habits:true,learning:true});
  // 오늘 할 일·시간 관리(기록)만 숨길 수 없다
  assert.deepEqual(viewOrder(visibleTabs({control:false,habits:false,arrival:false,notes:false,media:false,calendar:false,learning:false,groups:false,checkin:false},{discord:true})),
    ['today','planner']);
  assert.deepEqual(viewOrder(visibleTabs({today:false,planner:false,time:false},{})),viewOrder(visibleTabs(allShown,{})));
  assert.deepEqual(order({learning:false}),['today','planner','control','habits','arrival','notes','calendar','media','groups','checkin']);
  assert.deepEqual(order({groups:false}),['today','planner','control','habits','arrival','notes','calendar','media','learning','checkin']);
  assert.deepEqual(topIds(visibleTabs({checkin:false},{discord:true})),['today','time','habits','memo','media','learning','groups']);
  assert.deepEqual(order({control:false,notes:false}),['today','planner','habits','arrival','calendar','media','learning','groups','checkin']);
  assert.deepEqual(order({habits:false}),['today','planner','control','arrival','notes','calendar','media','learning','groups','checkin']);
  assert.deepEqual(order({habits:false,arrival:false}),['today','planner','control','notes','calendar','media','learning','groups','checkin']);
  assert.deepEqual(order({control:false,notes:true}),['today','planner','habits','arrival','notes','calendar','media','learning','groups','checkin']);
  assert.deepEqual(order({control:true,calendar:false,notes:true}),['today','planner','control','habits','arrival','notes','media','learning','groups','checkin']);
  // 통제를 숨겨도 시간 관리 탭은 남고 하위 화면은 기록 하나뿐
  const noControl = visibleTabs({control:false},{});
  assert.deepEqual(noControl.find(tab => tab.id === 'time').views.map(view => view.id),['planner']);
  // 메모·캘린더 중 하나만 숨기면 메모 탭에 남은 하나만, 둘 다 숨기면 탭째 사라진다. 여가는 따로 숨긴다
  assert.deepEqual(visibleTabs({calendar:false},{}).find(tab => tab.id === 'memo').views.map(view => view.id),['notes']);
  assert.equal(visibleTabs({notes:false,calendar:false},{}).some(tab => tab.id === 'memo'),false);
  assert.equal(visibleTabs({media:false},{}).some(tab => tab.id === 'media'),false);
});

test('Tab toggles sub-views inside a tab only, remembers the last one per tab, and falls back when hidden', () => {
  const tabs = visibleTabs(allShown,{});
  assert.equal(stepSubView(tabs,'planner',1),'control');
  assert.equal(stepSubView(tabs,'control',1),'planner');
  assert.equal(stepSubView(tabs,'control',-1),'planner');
  assert.equal(stepSubView(tabs,'notes',1),'calendar');
  assert.equal(stepSubView(tabs,'calendar',1),'notes');
  assert.equal(stepSubView(tabs,'media',1),null);
  assert.equal(stepSubView(tabs,'habits',1),'arrival');
  assert.equal(stepSubView(tabs,'arrival',1),'habits');
  assert.equal(stepSubView(tabs,'habits',-1),'arrival');
  assert.equal(stepSubView(visibleTabs({arrival:false},{}),'habits',1),null);
  assert.equal(resolveView(visibleTabs({arrival:false},{}),'arrival'),'habits');
  assert.equal(resolveView(visibleTabs({habits:false},{}),'habits'),'arrival');
  assert.equal(viewForTab(tabs.find(tab => tab.id === 'habits'),{habits:'arrival'}),'arrival');
  // 하위 화면이 하나뿐인 탭에서는 다른 탭으로 옮기지 않는다
  assert.equal(stepSubView(tabs,'today',1),null);
  assert.equal(stepSubView(tabs,'learning',1),null);
  assert.equal(stepSubView(tabs,'groups',1),null);
  assert.equal(stepSubView(visibleTabs({control:false},{}),'planner',1),null);
  assert.equal(stepSubView(visibleTabs({calendar:false},{}),'notes',1),null);
  const memo = tabs.find(tab => tab.id === 'memo');
  assert.equal(viewForTab(memo,{memo:'calendar'}),'calendar');
  assert.equal(resolveView(visibleTabs({notes:false},{}),'notes'),'calendar');
  assert.equal(resolveView(visibleTabs({media:false},{}),'media'),HOME_VIEW);
  const time = tabs.find(tab => tab.id === 'time');
  assert.equal(viewForTab(time,{}),'planner');
  assert.equal(viewForTab(time,{time:'control'}),'control');
  assert.equal(viewForTab(visibleTabs({control:false},{}).find(tab => tab.id === 'time'),{time:'control'}),'planner');
  assert.equal(resolveView(tabs,'control'),'control');
  assert.equal(resolveView(visibleTabs({control:false},{}),'control'),'planner');
  assert.equal(resolveView(visibleTabs({notes:false,calendar:false},{}),'notes'),HOME_VIEW);
  assert.equal(resolveView(tabs,'checkin'),'checkin');
  assert.equal(resolveView(visibleTabs({checkin:false},{}),'checkin'),HOME_VIEW);
  assert.equal(resolveView(tabs,'unknown'),HOME_VIEW);
});

test('a saved tab order reorders navigation, survives bad data, and keeps tabs added later', () => {
  assert.deepEqual(DEFAULT_TAB_ORDER,['today','time','habits','memo','media','learning','groups','checkin']);
  assert.deepEqual(readTabOrder(null),DEFAULT_TAB_ORDER);
  assert.deepEqual(readTabOrder('not-json'),DEFAULT_TAB_ORDER);
  assert.deepEqual(readTabOrder('{"a":1}'),DEFAULT_TAB_ORDER);
  // 모르는 id·중복은 버리고 빠진 탭은 기본 순서상 앞 탭 뒤에 끼운다
  assert.deepEqual(normalizeTabOrder(['learning','today','ghost','learning','time']),
    ['learning','groups','checkin','today','time','habits','memo','media']);
  assert.deepEqual(normalizeTabOrder(['memo']),['today','time','habits','memo','media','learning','groups','checkin']);
  // 여가 탭(id 'media')이 생기기 전에 저장한 순서에는 메모 뒤에 끼운다
  assert.deepEqual(normalizeTabOrder(['today','memo','time','habits','learning','groups','checkin']),
    ['today','memo','media','time','habits','learning','groups','checkin']);
  // 합치기 전에 저장한 순서: 메모·캘린더 중 앞선 자리를 메모 탭이 이어받는다
  assert.deepEqual(normalizeTabOrder(['calendar','today','time','habits','learning','notes','checkin']),
    ['memo','media','today','time','habits','learning','groups','checkin']);
  assert.deepEqual(readTabOrder(JSON.stringify(['learning','today','time','habits','arrival','notes','media','calendar','checkin'])),
    ['learning','groups','today','time','habits','memo','media','checkin']);
  const saved = ['learning','today','time','habits','memo','media','groups','checkin'];
  const tabs = visibleTabs(allShown,{},orderTabs(saved));
  assert.deepEqual(topIds(tabs),['learning','today','time','habits','memo','media','groups','checkin']);
  assert.deepEqual(viewOrder(tabs),['learning','today','planner','control','habits','arrival','notes','calendar','media','groups','checkin']);
});

test('moving a tab swaps it with the neighbour shown in settings and stops at the ends', () => {
  assert.deepEqual(moveTab(null,'learning',-1),['today','time','habits','memo','learning','media','groups','checkin']);
  assert.deepEqual(moveTab(null,'time',-1),['time','today','habits','memo','media','learning','groups','checkin']);
  assert.deepEqual(moveTab(null,'today',-1),DEFAULT_TAB_ORDER);
  assert.deepEqual(moveTab(null,'checkin',1),DEFAULT_TAB_ORDER);
  assert.deepEqual(moveTab(null,'ghost',1),DEFAULT_TAB_ORDER);
  // 디스코드 미연동이면 인증 탭은 목록에 없으므로, 친구 그룹은 맨 뒤에서 더 내려가지 않는다
  const shown = DEFAULT_TAB_ORDER.filter(id => id !== 'checkin');
  assert.deepEqual(moveTab(null,'groups',1,shown),DEFAULT_TAB_ORDER);
  // 보이지 않는 탭을 건너뛰고 보이는 이웃과 자리를 바꾼다
  assert.deepEqual(moveTab(['today','checkin','time','habits','memo','media','learning','groups'],'time',-1,shown),
    ['time','checkin','today','habits','memo','media','learning','groups']);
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

test('tab choices survive reopening, remain account-specific, and notify mounted navigation', () => {
  const {hook,events} = loadHook('src/features/navigation/useTabVisibility.js','useTabVisibility',{readTabVisibility,HIDEABLE_VIEW_IDS,isWebApp:false});
  let [value,set] = hook('alice');
  assert.equal(value.notes,true);set('notes',false);set('control',false);set('calendar',false);
  assert.equal(hook('alice')[0].notes,false);
  assert.equal(hook('alice')[0].control,false);
  assert.equal(hook('alice')[0].calendar,false);
  assert.equal(hook('bob')[0].notes,true);
  assert.equal(hook('bob')[0].calendar,true);
  assert.throws(() => set('planner',false));
  assert.deepEqual(events,['planer:tab-visibility','planer:tab-visibility','planer:tab-visibility']);
});

test('the web app shows 매체 by default while the PC app keeps 여가 hidden', () => {
  const load = isWebApp => loadHook('src/features/navigation/useTabVisibility.js','useTabVisibility',
    {readTabVisibility,HIDEABLE_VIEW_IDS,isWebApp}).hook;
  assert.equal(load(false)('alice')[0].media,false);
  const web = load(true);
  assert.equal(web('alice')[0].media,true);
  // 다른 탭을 바꿔 저장해도 매체는 남고, 직접 끄면 꺼진다
  web('alice')[1]('notes',false);
  assert.equal(web('alice')[0].media,true);
  web('alice')[1]('media',false);
  assert.equal(web('alice')[0].media,false);
});

test('tab order survives reopening per account and can be reset to the default', () => {
  const {hook,events,storage} = loadHook('src/features/navigation/useTabOrder.js','useTabOrder',{readTabOrder});
  const [order,set] = hook('alice');
  assert.deepEqual(order,DEFAULT_TAB_ORDER);
  set(moveTab(order,'learning',-1));
  assert.deepEqual(hook('alice')[0],['today','time','habits','memo','learning','media','groups','checkin']);
  assert.deepEqual(hook('bob')[0],DEFAULT_TAB_ORDER);
  set(['ghost','calendar']);
  assert.deepEqual(JSON.parse(storage.get('planer:tab-order:alice')),normalizeTabOrder(['calendar']));
  set(null);
  assert.equal(storage.has('planer:tab-order:alice'),false);
  assert.deepEqual(hook('alice')[0],DEFAULT_TAB_ORDER);
  assert.throws(() => set('today'));
  assert.throws(() => hook(null)[1]([]));
  assert.deepEqual(events,['planer:tab-order','planer:tab-order','planer:tab-order']);
});
