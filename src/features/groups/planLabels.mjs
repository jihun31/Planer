// 친구 그룹 계획 한 줄 표시(일정 + 진행 상황) 글자 만들기 (순수 함수).
import { LIMIT_PERIOD_KR, PLAN_CATEGORIES, progressLine } from '../tonkatsu/tonkatsuCore.mjs';

const inside = (text, open, close) => {
  const start = text.indexOf(open);
  const end = text.indexOf(close, start + 1);
  return start >= 0 && end > start ? text.slice(start + 1, end) : '';
};

/** 계획의 일정만 (예: 매일, 월 · 수 · 금, 주 3회, 3일마다, 2026-12-05까지, 🚫 제한) */
export function planScheduleText(category, plan) {
  if (category === 'Daily') return '매일';
  if (category === 'Routine') return (plan.days || []).join(' · ') || '요일';
  if (category === 'Weekly') return `주 ${plan.count}회`;
  if (category === 'Monthly') return `월 ${plan.count}회`;
  if (category === 'Interval') return `${plan.interval ?? 2}일마다`;
  if (category === 'OneTime') return `${plan.deadline}까지`;
  if (category === 'Limit') return '🚫 제한';
  return '';
}

/** 그날 진행 상황만 (예: 이번 주 1/3, D-2, 하루 1/2회). 매일·요일 계획은 표시가 곧 상태라 빈 글자. */
export function planStatusText(category, text, plan = {}) {
  const body = inside(text, '[', ']');
  if (category === 'Weekly') return `이번 주 ${body.replace('회', '')}`;
  if (category === 'Monthly') return `이번 달 ${body.replace('회', '')}`;
  if (category === 'Interval') {
    const state = inside(text, '(', ')');
    return state === '오늘 마감!' ? '오늘 마감' : state || '아직 기록 없음';
  }
  if (category === 'Limit') return body.replace(/^제한\s*/, '') || `${LIMIT_PERIOD_KR[plan.period] || ''} ${plan.limit}회 이하`.trim();
  if (category === 'OneTime') {
    if (body === '목표달성') return '목표 달성';
    if (body === '오늘마감') return '오늘 마감';
    return body.replace('마감지남', '마감 지남');
  }
  return '';
}

/** 그날의 표시(이모지)와 '일정 · 진행 상황' 한 줄 */
export function planLine(view, category, plan, date) {
  const [mark, text] = progressLine(view, category, plan, date);
  const line = [planScheduleText(category, plan), planStatusText(category, text, plan)].filter(Boolean).join(' · ');
  return { mark, line };
}

/** 뷰의 활성 계획을 화면 순서(매일 → … → 제한)대로 [{ category, plan }] */
export function planItemsOf(view) {
  return PLAN_CATEGORIES.flatMap((category) => (view?.[category] || []).map((plan) => ({ category, plan })));
}
