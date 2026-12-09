// 🔥 인증 탭을 가짜 데이터로 그려서 화면 내용 확인 (Firestore 쓰기 함수는 가짜로 바꿈)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let server, render, core;

before(async () => {
  server = await createServer({
    configFile: false, root, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    resolve: { alias: [{ find: /^.*\/tonkatsuService$/, replacement: path.join(root, 'tests/fixtures/tonkatsu-service-stub.mjs') },
      { find: /^.*\/groupService$/, replacement: path.join(root, 'tests/fixtures/group-checkin-service-stub.mjs') }] },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  core = await server.ssrLoadModule('/src/features/tonkatsu/tonkatsuCore.mjs');
  const { default: CheckInTab } = await server.ssrLoadModule('/src/components/tabs/CheckInTab.jsx');
  render = { check: (props) => renderToStaticMarkup(React.createElement(CheckInTab, props)) };
});
after(async () => { await server?.close(); });

function fakeData(today) {
  const yesterday = core.addDays(today, -1);
  const plans = [
    { id: 'p-daily', ownerId: 'A', category: 'Daily', content: '운동', photo: false, startDate: '2026-01-01', status: 'active' },
    { id: 'p-photo', ownerId: 'A', category: 'Daily', content: '사진운동', photo: true, startDate: '2026-01-01', status: 'active' },
    { id: 'p-limit', ownerId: 'A', category: 'Limit', content: '몬스터', period: 'day', limit: 1, photo: false, startDate: '2026-01-01', status: 'active' },
    { id: 'p-goal', ownerId: 'A', category: 'OneTime', content: '접수', deadline: core.addDays(today, 3), photo: false, startDate: '2026-01-01', status: 'completed', completedAt: today },
    { id: 'p-b', ownerId: 'B', category: 'Weekly', content: '독서', count: 2, photo: false, startDate: '2026-01-01', status: 'active' },
  ];
  const checkIns = [
    { id: 'p-daily_' + today, planId: 'p-daily', ownerId: 'A', date: today },
    { id: 'l1', planId: 'p-limit', ownerId: 'A', date: today }, { id: 'l2', planId: 'p-limit', ownerId: 'A', date: today },
    { id: 'p-goal_' + today, planId: 'p-goal', ownerId: 'A', date: today },
    { id: 'p-b_' + today, planId: 'p-b', ownerId: 'B', date: today, messageUrl: 'https://discord.com/channels/1/2/3' },
    { id: 'evil', planId: 'p-b', ownerId: 'B', date: yesterday, messageUrl: 'javascript:alert(1)' },
  ];
  const members = [{ id: 'A', displayName: '앨리스', fines: 3000, uid: 'u' }, { id: 'B', displayName: '밥', fines: 9000, uid: null }];
  const offDays = [{ id: 'B_exempt_' + today, ownerId: 'B', type: 'exempt', date: today }];
  const views = core.buildViews({ plans, checkIns, offDays, members });
  return {
    ready: true, error: null, today, views, members, checkIns, offDays,
    myFines: [{ id: 'f1', amount: 3000, date: yesterday, reason: '[일일]운동', kind: 'settlement' }, { id: 'f2', amount: -3000, date: today, reason: '납부', kind: 'admin' }],
    me: views.A,
  };
}

test('인증 탭: 인증 버튼·사진 안내·제한 횟수·달성 목표·벌금 내역', () => {
  const t = fakeData(core.baseDate());
  const html = render.check({ tonkatsu: t, discordId: 'A' });
  assert.match(html, /운동/);
  assert.match(html, /📸 디스코드에서 사진과 함께 인증/); // 사진 필수는 앱에서 인증 불가
  assert.match(html, /\+1 기록/);                         // 제한 계획은 여러 번
  assert.match(html, /\[제한 하루 2\/1회\]/);             // 초과 표시
  assert.match(html, /이날 달성한 목표/);
  assert.match(html, /되돌리기/);
  assert.match(html, /내 벌금 3,000원/);
  assert.match(html, /납부/);
  assert.match(html, /오늘 휴식하기/);
  // 운동은 이미 인증 → 인증 버튼 없이 취소만 (버튼 수: 사진운동 X, 운동 X, 몬스터 +1 기록)
  assert.equal((html.match(/>인증</g) || []).length, 0);
  assert.equal((html.match(/>취소</g) || []).length, 2); // 운동, 몬스터
  assert.doesNotMatch(html, /밥/); // 다른 사람 계획은 안 보임
  assert.equal((html.match(/title="계획 수정"/g) || []).length, 3); // 활성 계획마다 ✏️
  assert.doesNotMatch(html, /멤버/);
});

test('인증 탭: 불러오는 중·오류·계획 없음', () => {
  const t = fakeData(core.baseDate());
  assert.match(render.check({ tonkatsu: { ...t, ready: false }, discordId: 'A' }), /불러오는 중/);
  assert.match(render.check({ tonkatsu: { ...t, error: new Error('x') }, discordId: 'A' }), /불러오지 못했어요/);
  assert.match(render.check({ tonkatsu: { ...t, me: { completed_goals: [], rest_history: [], exemptions: [], fines: 0 } }, discordId: 'C' }), /등록된 계획이 없어요/);
});

// 친구 그룹 계획: 그룹 하나에 내 계획(인증 전·인증함·타이머 자동 인증)
function groupData(today) {
  const plans = [
    { id: 'g-walk', ownerId: 'me', category: 'Daily', content: '산책', verifyMode: 'manual', startDate: '2026-01-01', status: 'active' },
    { id: 'g-read', ownerId: 'me', category: 'Daily', content: '책 10쪽', verifyMode: 'manual', startDate: '2026-01-01', status: 'active' },
    { id: 'g-study', ownerId: 'me', category: 'Daily', content: '공부', verifyMode: 'study', targetMinutes: 60, activityName: '전체 학습', startDate: '2026-01-01', status: 'active' },
  ];
  const checkIns = [{ id: 'g-read_' + today, planId: 'g-read', ownerId: 'me', date: today, source: 'manual' }];
  return { g1: { plans, checkIns, offDays: [] } };
}

test('인증 탭: 디스코드 미연동 계정은 친구 그룹의 내 계획만 인증한다', () => {
  const t = { ...fakeData(core.baseDate()), ready: false };
  const today = t.today;
  const html = render.check({ tonkatsu: t, discordId: null, uid: 'me', groups: [{ id: 'g1', name: '아침 공부 모임' }], groupsReady: true,
    groupDataById: groupData(today) });
  assert.match(html, /친구 그룹/);
  assert.match(html, /아침 공부 모임/);
  assert.match(html, /산책/);
  assert.match(html, /책 10쪽/);
  assert.equal((html.match(/>인증</g) || []).length, 1); // 산책만 인증 버튼, 책 10쪽은 이미 인증
  assert.equal((html.match(/>취소</g) || []).length, 1);
  assert.match(html, /타이머 60분이면 자동 인증/);
  assert.doesNotMatch(html, /돈까스/);
  assert.doesNotMatch(html, /계획 등록/);
});

test('인증 탭: 디스코드 연동 계정은 친구 그룹과 돈까스 계획을 한 화면에서 인증한다', () => {
  const t = fakeData(core.baseDate());
  const html = render.check({ tonkatsu: t, discordId: 'A', uid: 'me', groups: [{ id: 'g1', name: '아침 공부 모임' }], groupsReady: true,
    groupDataById: groupData(t.today) });
  assert.ok(html.indexOf('아침 공부 모임') < html.indexOf('돈까스'), 'friend groups come first');
  assert.match(html, /산책/);
  assert.match(html, /운동/);
  assert.match(html, /\+ 계획 등록/);
});

test('인증 탭: 친구 그룹이 없거나 불러오는 중이면 안내한다', () => {
  const t = { ...fakeData(core.baseDate()), ready: false };
  assert.match(render.check({ tonkatsu: t, discordId: null, uid: 'me', groups: [], groupsReady: true }), /친구 그룹에 가입하면/);
  assert.match(render.check({ tonkatsu: t, discordId: null, uid: 'me', groups: [], groupsReady: false }), /친구 그룹을 불러오는 중/);
  assert.match(render.check({ tonkatsu: t, discordId: null, uid: 'me', groups: [{ id: 'g1', name: 'A' }], groupsReady: true, groupDataById: {} }), /불러오는 중/);
});
