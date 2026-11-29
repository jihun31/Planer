// 친구 그룹 벌금 탭 그래프용 데이터 (순수 함수).
// 첫 벌금 기록일부터 오늘까지 하루 단위로 그룹·멤버별 누적 벌금을 만든다.
import { addDays } from '../tonkatsu/tonkatsuCore.mjs';

// 색 5개 × 모양 5개 × 선 무늬 6개. 색을 새로 만들지 않고 조합으로 30명(그룹 최대 인원)까지 모두 다르게 한다.
export const MARK_COLORS = ['var(--fg-c1)', 'var(--fg-c2)', 'var(--fg-c3)', 'var(--fg-c4)', 'var(--fg-c5)'];
export const MARK_SHAPES = ['circle', 'square', 'triangle', 'diamond', 'ring'];
export const MARK_DASHES = ['', '9 4', '3 3', '13 4 3 4', '2 6', '16 5'];

/** i번째 사람의 표식. j = i % 5(색), k = ⌊i/5⌋일 때 모양 (j+k)%5, 무늬 (j+k)%6 → 30명까지 서로 다르다. */
export function memberMark(index) {
  const j = index % MARK_COLORS.length;
  const k = Math.floor(index / MARK_COLORS.length);
  return {
    color: MARK_COLORS[j],
    shape: MARK_SHAPES[(j + k) % MARK_SHAPES.length],
    dash: MARK_DASHES[(j + k) % MARK_DASHES.length],
  };
}

const millis = (v) => v?.toMillis?.() ?? (typeof v === 'number' ? v : 0);

/**
 * 표식을 붙일 사람 순서: 가입한 순(가입일 → 가입 시각 → uid), 멤버 문서가 없는 계획 주인은 맨 뒤에 uid 순.
 * 금액 순위가 바뀌어도 같은 사람은 같은 색·모양·무늬를 쓴다.
 */
export function markOrder(members, extraIds = []) {
  const joined = [...members]
    .map((m) => ({ uid: m.uid || m.id, date: m.joinedDate || '', ms: millis(m.joinedAt) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.ms - b.ms || a.uid.localeCompare(b.uid))
    .map((m) => m.uid);
  const known = new Set(joined);
  const rest = [...new Set(extraIds)].filter((id) => !known.has(id)).sort();
  return [...joined, ...rest];
}

/** 그래프 모델. 벌금 기록이 없으면 days가 비고 total이 0이다. */
export function buildFineChart({ ledger, members = [], today }) {
  const entries = ledger.entries || [];
  const order = markOrder(members, Object.keys(ledger.byMember || {}));
  const days = [];
  if (entries.length) {
    let first = today;
    for (const e of entries) if (e.date < first) first = e.date;
    for (let d = first, guard = 0; d <= today && guard < 3700; d = addDays(d, 1), guard += 1) days.push(d);
  }
  const index = new Map(days.map((d, i) => [d, i]));
  const cumulative = (list) => {
    const daily = new Array(days.length).fill(0);
    for (const e of list) {
      const i = index.get(e.date);
      if (i !== undefined) daily[i] += e.amount;
    }
    let sum = 0;
    return daily.map((v) => (sum += v));
  };
  const series = order.map((uid, i) => {
    const info = ledger.byMember?.[uid];
    const own = entries.filter((e) => e.uid === uid);
    return {
      id: uid,
      name: info?.displayName || uid,
      left: info?.status === 'left',
      total: own.reduce((s, e) => s + e.amount, 0),
      values: cumulative(own),
      ...memberMark(i),
    };
  });
  return {
    days,
    total: entries.reduce((s, e) => s + e.amount, 0),
    values: cumulative(entries),
    members: series,
  };
}

/** y축 눈금 간격: 눈금이 6개 안팎이 되도록 */
export function niceStep(max) {
  for (const s of [3000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000]) if (max / s <= 6.2) return s;
  return Math.ceil(max / 6e6) * 1e6;
}
