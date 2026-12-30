// 시즌 보드 작업 목록: 어떤 작업이든 두 번 적용해도 결과가 같고, 대상이 없거나 예상과 다르면 null이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonEdit } from '../src/features/season/seasonEdits.mjs';
import { STARTER_STATS, normalizeSeasonBoard } from '../src/features/season/seasonModel.mjs';

const today = '2026-12-31';
const form = { tier: 'main', statId: 's1', skillId: 'k1', newStatName: '', newStatEmoji: '✨', newStatColor: '#222222', newStatActivityId: '', newStatKind: 'multi',
  title: ' 새 퀘스트 ', mode: 'check', activityId: 'a', mediaId: 'm', target: '20', unit: '강', difficulty: 4, dueDate: '', subText: '하나\n\n둘' };
const season = { title: '봄', startDate: '2027-01-01', endDate: '2027-02-28', focusStatIds: ['s1'], compass: { toward: '꾸준히' } };
const board = normalizeSeasonBoard({
  season: { number: 1, title: '겨울', startDate: '2026-11-01', endDate: '2026-12-31', focusStatIds: ['s1'] },
  stats: [
    { id: 's1', name: '공부', emoji: '📚', color: '#111111', kind: 'multi', rankIdx: 1, rankHours: 20, xp: 0, seasonXp: 0 },
    { id: 's2', name: '운동', emoji: '🏃', color: '#333333', kind: 'multi', rankIdx: 1, xp: 0, seasonXp: 0 },
    { id: 's3', name: '보관', kind: 'multi', archived: true, rankIdx: 1, xp: 0, seasonXp: 0 },
  ],
  skillBook: { s1: [{ id: 'k1', icon: '📘', name: '문법', items: [{ id: 'i1', title: '1권', difficulty: 2, completed: false }] }, { id: 'k2', icon: '🗣️', name: '말하기', items: [] }] },
  activeQuests: [{ id: 'q1', title: '강의', statId: 's1', color: '#111111', rewardXp: 120, subquests: [{ id: 'a', title: '1강', done: false }] }],
  completedQuests: [{ id: 'q0', title: '끝난 것', statId: 's1' }],
  vault: [{ id: 'v1', title: '기타', statId: 's1' }],
});
const item = { statId: 's1', skillId: 'k1', itemId: 'i1' };

// 작업 → [값, 확인할 곳, 기대하는 값, 대상을 못 찾게 바꾼 값(없으면 null이 되는 경우가 없는 작업)]
const cases = {
  updateSeason: [{ ...season, number: 1 }, b => [b.season.number, b.season.title, b.season.compass.toward], [1, '봄', '꾸준히'], { number: 2 }],
  closeSeason: [{ number: 1, next: { ...season, vaultQuestIds: ['q1'] } }, b => [b.season.number, b.activeQuests.length, b.vault.length, b.completedQuests.length], [2, 0, 2, 0], { number: 5 }],
  addQuest: [{ form, today }, b => [b.activeQuests[1].title, b.activeQuests[1].subquests.length, b.activeQuests[1].rewardXp, b.activeQuests[1].emoji, b.activeQuests[1].dueDate, b.skillBook.s1[0].items.length], ['새 퀘스트', 2, 160, '📘', '2026-12-31', 2]],
  editQuest: [{ questId: 'q1', form: { ...form, statId: '__new__', newStatName: '투자' }, today }, b => [b.activeQuests[0].title, b.stats.length, b.activeQuests[0].color], ['새 퀘스트', 4, '#222222'], { questId: '없음' }],
  deleteQuest: [{ questId: 'q1' }, b => b.activeQuests.length, 0],
  completeQuest: [{ questId: 'q1', finalLabel: '1 / 1 완료', today }, b => [b.activeQuests.length, b.completedQuests[1].finalLabel, b.completedQuests[1].completedAt, b.stats[0].xp], [0, '0 / 1 완료', today, 120], { questId: '없음' }],
  restoreQuest: [{ questId: 'q0' }, b => [b.activeQuests.map(q => q.id), b.completedQuests.length], [['q1', 'q0'], 0], { questId: '없음' }],
  shareQuest: [{ questId: 'q1', shared: true }, b => b.sharedQuestIds, ['q1']],
  addSubquest: [{ questId: 'q1', title: '2강' }, b => b.activeQuests[0].subquests.map(s => s.title), ['1강', '2강'], { questId: '없음' }],
  deleteSubquest: [{ questId: 'q1', subId: 'a' }, b => b.activeQuests[0].subquests, [], { questId: '없음' }],
  setSubquestDone: [{ questId: 'q1', subId: 'a', done: true }, b => [b.activeQuests[0].subquests[0].done, b.stats[0].xp], [true, 5], { subId: '없음' }],
  addVaultItem: [{ item: { title: '드럼' } }, b => b.vault.map(v => v.title), ['기타', '드럼']],
  renameVaultItem: [{ itemId: 'v1', title: '드럼' }, b => b.vault[0].title, '드럼', { itemId: '없음' }],
  deleteVaultItem: [{ itemId: 'v1' }, b => b.vault, []],
  moveQuestToVault: [{ questId: 'q1' }, b => [b.activeQuests.length, b.vault.map(v => v.title)], [0, ['기타', '강의']], { questId: '없음' }],
  promoteVaultItem: [{ itemId: 'v1', tier: 'side', today }, b => [b.vault.length, b.activeQuests[1].tier, b.activeQuests[1].dueDate, b.activeQuests[1].color], [0, 'side', '2026-12-31', '#111111'], { itemId: '없음' }],
  addStat: [{ stat: { name: ' 투자 ', emoji: '', color: '', kind: 'single', activityId: 'act' }, today }, b => [b.stats[3].name, b.stats[3].activityId, b.stats[3].linkedFrom], ['투자', 'act', today]],
  editStat: [{ statId: 's1', name: '학습', emoji: '✏️', color: '#444444' }, b => [b.stats[0].name, b.activeQuests[0].color], ['학습', '#444444'], { statId: '없음' }],
  archiveStat: [{ statId: 's1' }, b => [b.stats[0].archived, b.season.focusStatIds], [true, []], { statId: '없음' }],
  restoreStat: [{ statId: 's3' }, b => Boolean(b.stats[2].archived), false, { statId: '없음' }],
  deleteStat: [{ statId: 's1' }, b => [b.stats.length, 's1' in b.skillBook, b.season.focusStatIds], [2, false, []]],
  convertStatToSingle: [{ statId: 's2' }, b => [b.stats[1].kind, b.skillBook.s2.length], ['single', 1], { statId: '없음' }],
  convertStatToMulti: [{ statId: 's2' }, b => b.stats[1].kind, 'multi', { statId: '없음' }],
  moveStat: [{ statId: 's1', delta: 1, neighborId: 's2' }, b => b.stats.map(s => s.id), ['s2', 's1', 's3'], { statId: '없음' }],
  linkActivity: [{ statId: 's1', activityId: 'act', today }, b => [b.stats[0].activityId, b.stats[0].linkedFrom], ['act', today], { statId: '없음' }],
  rankUp: [{ statId: 's1', fromRank: 1, today }, b => [b.stats[0].rankIdx, b.stats[0].xp, b.seasonPromotions.length], [2, 60, 1], { fromRank: 5 }],
  addSkill: [{ statId: 's1', icon: '✨', name: '쓰기' }, b => b.skillBook.s1.map(sk => sk.name), ['문법', '말하기', '쓰기'], { statId: '없음' }],
  editSkill: [{ statId: 's1', skillId: 'k1', name: '문장', icon: '' }, b => [b.skillBook.s1[0].name, b.skillBook.s1[0].icon], ['문장', '📘'], { skillId: '없음' }],
  deleteSkill: [{ statId: 's1', skillId: 'k1' }, b => b.skillBook.s1.map(sk => sk.id), ['k2']],
  addMilestone: [{ statId: 's1', skillId: 'k1', title: '2권', difficulty: 3 }, b => b.skillBook.s1[0].items.map(it => it.title), ['1권', '2권'], { skillId: '없음' }],
  editMilestone: [{ ...item, title: '개정판', difficulty: 5 }, b => [b.skillBook.s1[0].items[0].title, b.skillBook.s1[0].items[0].difficulty], ['개정판', 5], { itemId: '없음' }],
  deleteMilestone: [item, b => b.skillBook.s1[0].items, []],
  setMilestoneDone: [{ ...item, done: true }, b => [b.skillBook.s1[0].items[0].completed, b.stats[0].xp], [true, 15], { itemId: '없음' }],
  launchMilestone: [{ ...item, tier: 'side', today }, b => [b.activeQuests.length, b.activeQuests[1].title, b.activeQuests[1].id === b.skillBook.s1[0].items[0].questId], [2, '1권', true], { itemId: '없음' }],
};

for (const [type, [values, read, expected, missing]] of Object.entries(cases)) {
  test(`${type}: 한 번 적용한 결과와 두 번 적용한 결과가 같다`, () => {
    const edit = seasonEdit(type, values);
    const once = edit(board);
    assert.deepEqual(read(once), expected);
    assert.deepEqual(normalizeSeasonBoard(edit(once)), normalizeSeasonBoard(once));
    // 기기에 적었다가 다시 읽어도 같은 작업이다
    const { type: kept, args } = JSON.parse(JSON.stringify({ type: edit.type, args: edit.args }));
    assert.deepEqual(normalizeSeasonBoard(seasonEdit(kept, args)(board)), normalizeSeasonBoard(once));
    if (missing) assert.equal(seasonEdit(type, { ...values, ...missing })(board), null);
  });
}

test('첫 시즌은 시즌이 없을 때만 만들고, 기존 분야가 있으면 기본 분야를 넣지 않는다', () => {
  const start = seasonEdit('startFirstSeason', { ...season, starterStats: true });
  const empty = normalizeSeasonBoard(null);
  const first = start(empty);
  assert.deepEqual([first.season.number, first.season.title, first.stats.length], [1, '봄', STARTER_STATS.length]);
  assert.equal(start(first), first);
  assert.equal(start(board), null, '이미 있는 다른 시즌을 덮지 않는다');
  assert.equal(start({ ...empty, stats: board.stats }).stats.length, 3);
  assert.equal(seasonEdit('startFirstSeason', { ...season, starterStats: false })(empty).stats.length, 0);
});

test('완료한 새 퀘스트를 다시 추가하지 않고, 완료를 되돌린 뒤 공개를 끄는 것도 한 번만 적용한다', () => {
  const add = seasonEdit('addQuest', { form, today });
  const added = add(board);
  const questId = added.activeQuests[1].id;
  const done = seasonEdit('completeQuest', { questId, finalLabel: '끝', today })(added);
  assert.equal(add(done), done);
  assert.equal(done.skillBook.s1[0].items[1].completed, true, '연결된 이정표도 달성한다');
  const shared = seasonEdit('shareQuest', { questId: 'q1', shared: true })(board);
  assert.deepEqual(seasonEdit('shareQuest', { questId: 'q1', shared: false })(shared).sharedQuestIds, []);
});

test('같은 순간에 만든 작업도 새 항목의 id가 겹치지 않고, 첫 시즌과 마무리만 서버 확인이 필요하다', () => {
  const [a, b] = ['가', '나'].map(title => seasonEdit('addVaultItem', { item: { title } }));
  assert.equal(b(a(board)).vault.length, 3);
  assert.deepEqual(['startFirstSeason', 'closeSeason', 'updateSeason', 'addQuest'].map(type => seasonEdit(type).serverOnly), [true, true, false, false]);
  assert.throws(() => seasonEdit('없는 작업'));
  assert.throws(() => seasonEdit('addVaultItem')(board), '값이 빠진 작업이 빈 항목을 만들면 안 된다');
});

test('시즌 완료 문구: 체크리스트는 지금 보드의 단계로 세고, 기록 시간·매체는 화면이 계산한 문구를 쓴다', () => {
  const complete = (mode, done) => seasonEdit('completeQuest', { questId: 'q1', finalLabel: '12 / 20시간', today })(
    normalizeSeasonBoard({ ...board, activeQuests: [{ ...board.activeQuests[0], mode, subquests: [{ id: 'a', title: '1강', done }] }] }),
  ).completedQuests[1].finalLabel;
  assert.deepEqual([complete('check', true), complete('check', false), complete('record', true), complete('media', true)],
    ['1 / 1 완료', '0 / 1 완료', '12 / 20시간', '12 / 20시간']);
});
