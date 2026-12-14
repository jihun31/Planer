// 처음 설치 안내(시작 체크리스트·키 힌트·기능 소개)의 판정과 문구. 화면 없이 계산만 한다.
import { APP_TABS, tabViews } from '../navigation/appTabs.mjs';

// 계정별로 저장하는 안내 진행 상태. 값이 없거나 깨졌으면 모두 처음 상태다.
export const DEFAULT_GUIDE_STATE = Object.freeze({
  startClosed: false, // 시작 체크리스트를 닫았다
  timerDone: false, // 시작 체크리스트의 타이머 연습을 끝냈다
  tabHintUsed: false, // Tab 키로 하위 화면을 바꿔 봤다
  arrowHintUsed: false, // ← → 로 날짜를 옮겨 봤다
  introsSeen: Object.freeze([]), // 기능 소개를 이미 보인 화면 id
});

export function readGuideState(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw); } catch { data = null; }
  }
  const flag = key => data?.[key] === true;
  return {
    startClosed: flag('startClosed'), timerDone: flag('timerDone'), tabHintUsed: flag('tabHintUsed'), arrowHintUsed: flag('arrowHintUsed'),
    introsSeen: Array.isArray(data?.introsSeen) ? data.introsSeen.filter(id => typeof id === 'string') : [],
  };
}

/**
 * 시작 체크리스트 단계. 완료는 앱 데이터로 판정한다.
 * - 활동이 하나라도 있으면 1단계, 기록이 있거나 타이머를 연습했으면 2단계, 하루 목표가 있으면 3단계.
 * keyboard가 false(휴대폰 웹앱)면 Tab 키 안내를 뺀다.
 */
export function startGuideSteps({ activityCount = 0, blockCount = 0, timerDone = false, goalCount = 0, keyboard = true } = {}) {
  return [
    { id: 'activity', title: '활동 추가', done: activityCount > 0,
      text: '아래 칸에 이름을 적고 「＋ 추가」를 눌러요. (예: 강의, 독서, 운동, 영어)' },
    { id: 'record', title: '첫 기록 남기기', done: timerDone || blockCount > 0,
      doneText: timerDone ? '잘했어요! 연습이라 타이머는 바로 정지했어요.' : '잘했어요! 첫 기록을 남겼어요.',
      text: '방법이 두 가지예요. ① 활동 이름을 누르면 타이머가 시작돼요. ② 시간표에서 시작 칸과 끝 칸을 차례로 누른 뒤 활동 이름을 누르면 그 시간이 바로 기록돼요.' },
    { id: 'goal', title: '하루 목표 시간 설정', done: goalCount > 0,
      text: `「학습 기록」 화면에서 정해요.${keyboard ? ' Tab 키로도 기록 ↔ 학습 기록을 오갈 수 있어요.' : ''}` },
  ];
}

// 켜는 화면마다 한 번 보이는 짧은 소개. 키는 화면 id(appTabs.mjs)다.
export const FEATURE_INTROS = Object.freeze({
  control: { title: '통제', text: '필요하거나 계획한 활동은 「통제」, 줄이고 싶은 낭비 시간은 「어리석음」으로 나눠 기록해요. 활동 이름을 누르면 바로 타이머가 시작돼요.', tip: 'Tab 키로 기록 ↔ 통제를 오갈 수 있어요.' },
  season: { title: '목표', text: '기간이 정해진 시즌 안에서 메인·사이드 퀘스트와 별자리 스킬 맵을 운영하고, 리포트에서 학습 기록과 배지를 확인해요.', tip: 'Tab 키로 목표 ↔ 할 일을 오갈 수 있어요.' },
  today: { title: '할 일', text: '하루 계획(오전·오후·저녁)과 월간 캘린더, 오늘 습관을 한 화면에서 관리해요.' },
  habits: { title: '습관', text: '이미 하는 일 뒤에 붙일 작은 행동을 습관으로 만들어요. 하루 빠져도 괜찮고, 두 번 연속만 피하면 연속 기록이 이어져요.' },
  arrival: { title: '아침 도착', text: '새벽 5시 이후 처음 시작한 활동의 시각이 그날의 도착 시각이 돼요.', tip: 'Tab 키로 습관 ↔ 아침 도착을 오갈 수 있어요.' },
  notes: { title: '메모', text: '메모를 폴더로 나눠 정리해요.' },
  media: { title: '매체', text: '빈 시간에 볼 매체를 골라요.', tip: 'Tab 키로 매체 ↔ 작품 ↔ 음악을 오갈 수 있어요.' },
  works: { title: '작품', text: '책·영화 등을 표지로 모아 보는 갤러리예요.' },
  music: { title: '음악', text: '오늘의 아침 음악을 들어요.' },
  groups: { title: '파티', text: '친구들과 합산형 협동 레이드와 시즌 퀘스트를 함께 즐겨요.', tip: 'Tab 키로 파티 ↔ 계획 ↔ 벌금 ↔ 집중을 오갈 수 있어요.' },
  'groups-plans': { title: '계획', text: '친구 그룹 내 계획과 돈까스 인증을 한곳에서 처리해요.' },
  'groups-ledger': { title: '벌금', text: '그룹 벌금 장부와 모임 통장을 확인해요.' },
  'groups-focus': { title: '집중', text: '친구들과 실시간으로 같이 집중해요.' },
});

/**
 * 기능 추가 창에서 바뀐 값(changes)에서 새로 켠 화면의 소개를 고른다.
 * 이미 켜져 있던 화면·이미 소개한 화면은 뺀다. 같은 탭에서 여러 화면이 한꺼번에 켜지면 한 카드로 묶는다.
 * 돌려주는 값: { intros: 카드 목록(첫 화면 view 포함), seen: 소개한 화면 id를 더한 목록 }
 */
export function introsForChanges(changes, visibility, seen = []) {
  const groups = [];
  const nextSeen = [...seen];
  for (const [id, visible] of Object.entries(changes ?? {})) {
    if (!visible || visibility?.[id] || !FEATURE_INTROS[id] || nextSeen.includes(id)) continue;
    const tab = APP_TABS.find(item => tabViews(item).some(view => view.id === id));
    let group = groups.find(item => item.tabId === tab?.id);
    if (!group) { group = { tabId: tab?.id, view: id, items: [] }; groups.push(group); }
    group.items.push(FEATURE_INTROS[id]);
    nextSeen.push(id);
  }
  return { intros: groups.map(group => ({ ...group, label: group.items.map(item => item.title).join('·') })), seen: nextSeen };
}

// 시작 체크리스트가 타이머를 켜 보는 단계를 끝내면 연습이라 바로 정지하라고 TimerBlock에 보내는 신호
export const GUIDE_STOP_TIMER_EVENT = 'planer:guide-stop-timer';
