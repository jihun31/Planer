import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MEDIA_LIMITS, addMediaItem, archiveMedia, changeMediaItem, filterMedia, groupMedia, markMediaSeen, mediaFinished,
  mediaFromForm, moveMediaItem, moveMediaItemTo, normalizeMediaUrl, progressLabel, readMediaItems, removeMediaItem,
  restoreMedia, seenLabel, stepMediaProgress, undoMediaSeen, updateMediaItem, mediaInitials, mediaColor, progressPercent,
  storyStatus,
} from '../src/features/media/mediaList.mjs';

const fresh = { lastSeen: '', prevSeen: '', done: 0, total: 0, unit: '', next: '', archived: false };
const media = (id, kind, mode, extra = {}) => ({ id, name: id, url: '', kind, mode, memo: '', ...fresh, ...extra });
const ids = items => items.map(item => item.id);
const list = [
  media('valley', 'once', 'learn'),
  media('youtube', 'upload', 'learn'),
  media('x', 'daily', 'rest'),
  media('book', 'once', 'learn'),
  media('space', 'daily', 'learn'),
];

test('links open only as http(s); a bare address gets https:// and a blank link stays blank', () => {
  assert.equal(normalizeMediaUrl(''), '');
  assert.equal(normalizeMediaUrl('   '), '');
  assert.equal(normalizeMediaUrl('youtube.com/@channel'), 'https://youtube.com/@channel');
  assert.equal(normalizeMediaUrl(' https://x.com/someone '), 'https://x.com/someone');
  assert.equal(normalizeMediaUrl('http://example.com'), 'http://example.com/');
  assert.equal(normalizeMediaUrl('javascript:alert(1)'), null);
  assert.equal(normalizeMediaUrl('file:///C:/a.txt'), null);
  assert.equal(normalizeMediaUrl('not a link'), null);
  assert.equal(normalizeMediaUrl(`https://a.com/${'x'.repeat(MEDIA_LIMITS.url)}`), null);
});

test('the form needs a name, a usable link, a kind and learn or rest; progress and notes are optional', () => {
  const ok = { name: '  Valley 강의 ', url: 'valley.example.com/course', kind: 'once', mode: 'learn', memo: ' 출퇴근길 ',
    done: ' 12', total: '40 ', unit: ' 강 ', next: ' 13강 매매일지 ' };
  assert.deepEqual(mediaFromForm(ok).value, { name: 'Valley 강의', url: 'https://valley.example.com/course', kind: 'once',
    mode: 'learn', memo: '출퇴근길', done: 12, total: 40, unit: '강', next: '13강 매매일지' });
  assert.deepEqual(mediaFromForm({ name: 'X', kind: 'daily', mode: 'rest' }).value,
    { name: 'X', url: '', kind: 'daily', mode: 'rest', memo: '', done: 0, total: 0, unit: '', next: '' });
  // 전체를 모르면 비워 둔다
  assert.equal(mediaFromForm({ ...ok, total: '' }).value.total, 0);
  assert.ok(mediaFromForm({ ...ok, name: '  ' }).error);
  assert.ok(mediaFromForm({ ...ok, name: 'x'.repeat(MEDIA_LIMITS.name + 1) }).error);
  assert.ok(mediaFromForm({ ...ok, url: 'javascript:alert(1)' }).error);
  assert.ok(mediaFromForm({ ...ok, kind: 'long' }).error);
  assert.ok(mediaFromForm({ ...ok, mode: 'focus' }).error);
  assert.ok(mediaFromForm({ ...ok, done: '41' }).error, 'done cannot pass total');
  assert.ok(mediaFromForm({ ...ok, done: '-1' }).error);
  assert.ok(mediaFromForm({ ...ok, total: '1.5' }).error);
  assert.ok(mediaFromForm({ ...ok, total: String(MEDIA_LIMITS.count + 1) }).error);
  assert.ok(mediaFromForm({ ...ok, unit: 'x'.repeat(MEDIA_LIMITS.unit + 1) }).error);
  assert.ok(mediaFromForm({ ...ok, next: 'x'.repeat(MEDIA_LIMITS.next + 1) }).error);
  assert.ok(mediaFromForm({ ...ok, memo: 'x'.repeat(MEDIA_LIMITS.memo + 1) }).error);
});

test('stored items are read defensively: broken entries and duplicate ids are skipped', () => {
  assert.deepEqual(readMediaItems(undefined), []);
  assert.deepEqual(readMediaItems('x'), []);
  const read = readMediaItems([
    media('a', 'upload', 'rest', { memo: 'm', lastSeen: '2026-12-04', prevSeen: '2026-12-01' }),
    null,
    { id: 'no-name', name: ' ' },
    { name: 'no id' },
    media('a', 'daily', 'learn'),
    { id: 'b', name: 'odd', kind: 'weird', url: 3, lastSeen: '2026-13-40', done: -2, total: 'x', archived: 'yes', unit: 7 },
    { id: 'c', name: 'over', kind: 'once', done: 50, total: 40 },
    { id: 'd', name: 'rest', kind: 'once', mode: 'weird', focus: 'rest' },
    { id: 'e', name: 'new wins', kind: 'once', mode: 'learn', focus: 'rest' },
  ]);
  assert.deepEqual(read, [
    media('a', 'upload', 'rest', { memo: 'm', lastSeen: '2026-12-04', prevSeen: '2026-12-01' }),
    { id: 'b', name: 'odd', url: '', kind: 'once', mode: 'learn', memo: '', ...fresh },
    { id: 'c', name: 'over', url: '', kind: 'once', mode: 'learn', memo: '', ...fresh, done: 40, total: 40 },
    { id: 'd', name: 'rest', url: '', kind: 'once', mode: 'rest', memo: '', ...fresh },
    { id: 'e', name: 'new wins', url: '', kind: 'once', mode: 'learn', memo: '', ...fresh },
  ]);
});

test('media saved before kinds existed read as "once", focus/light as learn and rest as rest, dropping the old fields', () => {
  // 사용자가 실제로 등록해 둔 매체와 같은 모양(길이만 있고 종류가 없음)
  const stored = [
    { id: '1', name: 'Valley 글매실', url: 'https://valley.example.com/a', length: 'long', focus: 'focus', memo: '3강부터' },
    { id: '2', name: '엉드루', url: 'https://www.youtube.com/@x', length: 'medium', focus: 'light', memo: '' },
    { id: '3', name: 'X (돈스 등)', url: 'https://x.com/a', length: 'short', focus: 'rest', memo: '' },
    { id: '4', name: 'Valley 스페이스', url: '', length: 'short', focus: 'light', memo: '' },
    { id: '5', name: 'Valley 포트폴리오', url: '', length: 'long', focus: 'focus', memo: '' },
    { id: '6', name: 'Valley 신가치투자', url: '', length: 'long', focus: 'focus', memo: '' },
    { id: '7', name: 'SixSigma', url: 'https://www.youtube.com/@s', length: 'medium', focus: 'focus', memo: '' },
  ];
  const read = readMediaItems(stored);
  assert.deepEqual(ids(read), ids(stored));
  for (const [index, item] of read.entries()) {
    const { length, focus, ...kept } = stored[index];
    assert.ok(length && focus);
    assert.deepEqual(item, { ...kept, kind: 'once', mode: focus === 'rest' ? 'rest' : 'learn', ...fresh });
    assert.equal('length' in item || 'focus' in item, false);
  }
  // 다시 읽어도 그대로(저장 → 읽기가 안정적)
  assert.deepEqual(readMediaItems(read), read);
});

test('add, edit and delete keep the user\'s order; new media start unseen and not archived', () => {
  const added = addMediaItem(list, 'music', { name: '음악', url: '', kind: 'upload', mode: 'rest', memo: '' });
  assert.deepEqual(ids(added), ['valley', 'youtube', 'x', 'book', 'space', 'music']);
  assert.deepEqual(added.at(-1), { id: 'music', name: '음악', url: '', kind: 'upload', mode: 'rest', memo: '',
    lastSeen: '', prevSeen: '', archived: false });
  const seen = changeMediaItem(list, 'x', markMediaSeen('2026-12-07'));
  const edited = updateMediaItem(seen, 'x', { name: 'X 계정', kind: 'daily', id: 'ignored' });
  assert.deepEqual(ids(edited), ids(list));
  assert.deepEqual(edited[2], media('x', 'daily', 'rest', { name: 'X 계정', lastSeen: '2026-12-07' }), 'editing keeps the seen date');
  assert.deepEqual(ids(removeMediaItem(edited, 'valley')), ['youtube', 'x', 'book', 'space']);
});

test('daily: seen today drops to the bottom, comes back the next local day, and can be undone', () => {
  const today = '2026-12-07';
  const before = groupMedia(list, today);
  assert.deepEqual(before.map(group => [group.id, ids(group.items)]),
    [['daily', ['x', 'space']], ['upload', ['youtube']], ['once', ['valley', 'book']]]);
  const seen = changeMediaItem(list, 'x', markMediaSeen(today));
  assert.deepEqual(groupMedia(seen, today).map(group => [group.id, ids(group.items)]),
    [['daily', ['space']], ['upload', ['youtube']], ['once', ['valley', 'book']], ['seen', ['x']]]);
  // 다음 날이 되면 다시 맨 위 묶음으로
  assert.deepEqual(ids(groupMedia(seen, '2026-12-08')[0].items), ['x', 'space']);
  // 연말·월말을 넘어도 날짜 비교만으로 돌아온다
  const lateSeen = changeMediaItem(list, 'x', markMediaSeen('2026-12-31'));
  assert.equal(groupMedia(lateSeen, '2026-12-31').at(-1).id, 'seen');
  assert.deepEqual(ids(groupMedia(lateSeen, '2027-01-01')[0].items), ['x', 'space']);
  // 두 번 눌러도 그 전에 본 날을 잃지 않고, 되돌리면 그 날로 돌아간다
  const yesterday = changeMediaItem(list, 'x', markMediaSeen('2026-12-06'));
  const twice = changeMediaItem(changeMediaItem(yesterday, 'x', markMediaSeen(today)), 'x', markMediaSeen(today));
  assert.equal(twice[2].prevSeen, '2026-12-06');
  const undone = changeMediaItem(twice, 'x', undoMediaSeen);
  assert.equal(undone[2].lastSeen, '2026-12-06');
  assert.deepEqual(ids(groupMedia(undone, today)[0].items), ['x', 'space']);
});

test('upload: seen records the day and shows how long ago, without reordering', () => {
  const today = '2026-12-07';
  assert.equal(seenLabel('', today), '아직 안 봄');
  assert.equal(seenLabel(today, today), '오늘 봄');
  assert.equal(seenLabel('2026-12-06', today), '어제 봄');
  assert.equal(seenLabel('2026-12-04', today), '3일 전에 봄');
  assert.equal(seenLabel('2026-11-30', today), '7일 전에 봄');
  assert.equal(seenLabel('2026-03-07', '2026-03-09'), '2일 전에 봄', 'daylight saving days count as whole days');
  assert.equal(seenLabel('2026-12-08', today), '오늘 봄', 'a date from a device ahead of time still reads as today');
  const items = [media('a', 'upload', 'learn'), media('b', 'upload', 'learn')];
  const seen = changeMediaItem(items, 'b', markMediaSeen(today));
  assert.equal(seen[1].lastSeen, today);
  assert.deepEqual(ids(groupMedia(seen, today)[0].items), ['a', 'b'], 'upload items keep the user order');
});

test('once: progress steps by one up to the total, can finish, archive and come back', () => {
  const course = media('c', 'once', 'learn', { done: 38, total: 40, unit: '강' });
  assert.equal(progressLabel(course), '38/40강');
  assert.equal(progressLabel({ ...course, total: 0, done: 12 }), '12강', 'total can be unknown');
  assert.equal(progressLabel({ ...course, total: 0, done: 0 }), '');
  let items = [course];
  items = changeMediaItem(items, 'c', stepMediaProgress(1));
  items = changeMediaItem(items, 'c', stepMediaProgress(1));
  items = changeMediaItem(items, 'c', stepMediaProgress(1));
  assert.equal(items[0].done, 40, 'never passes the total');
  assert.ok(mediaFinished(items[0]));
  assert.ok(!mediaFinished({ ...course, total: 0, done: 999 }), 'unknown total is never finished by itself');
  assert.equal(changeMediaItem([media('u', 'once', 'learn')], 'u', stepMediaProgress(1))[0].done, 1);
  items = changeMediaItem(items, 'c', archiveMedia);
  assert.deepEqual(groupMedia(items, '2026-12-07'), [], 'archived media leave the picker');
  items = changeMediaItem(items, 'c', restoreMedia);
  assert.deepEqual(ids(groupMedia(items, '2026-12-07')[0].items), ['c']);
});

test('circles show initials and a colour made from the name, with a short seen status', () => {
  assert.equal(mediaInitials('Valley 스페이스'), 'V스');
  assert.equal(mediaInitials('X (돈스 등)'), 'X돈');
  assert.equal(mediaInitials('엉드루'), '엉');
  assert.equal(mediaInitials('SixSigma'), 'S');
  assert.equal(mediaInitials('유튜브 시장 브리핑'), '유');
  assert.equal(mediaInitials('  '), '?');
  assert.equal(mediaColor('엉드루'), mediaColor('엉드루'), 'the same name always gets the same colour');
  assert.match(mediaColor('SixSigma'), /^#[0-9a-f]{6}$/);
  const today = '2026-12-07';
  assert.equal(storyStatus(media('d', 'daily', 'learn'), today), '매일');
  assert.equal(storyStatus(media('d', 'daily', 'learn', { lastSeen: today }), today), '오늘 봄');
  assert.equal(storyStatus(media('u', 'upload', 'learn', { lastSeen: '2026-12-04' }), today), '3일 전');
  assert.equal(storyStatus(media('u', 'upload', 'learn', { lastSeen: '2026-12-06' }), today), '어제');
  assert.equal(storyStatus(media('u', 'upload', 'learn', { lastSeen: today }), today), '오늘 봄');
  assert.equal(storyStatus(media('u', 'upload', 'learn'), today), '아직 안 봄');
});

test('the progress ring shows a percentage only when the total is known', () => {
  assert.equal(progressPercent(media('c', 'once', 'learn', { done: 12, total: 40 })), 30);
  assert.equal(progressPercent(media('c', 'once', 'learn', { done: 119, total: 120 })), 99, 'never shows 100% before the end');
  assert.equal(progressPercent(media('c', 'once', 'learn', { done: 40, total: 40 })), 100);
  assert.equal(progressPercent(media('c', 'once', 'learn', { done: 3, total: 0 })), null);
});

test('filtering by kind and learn/rest keeps the user\'s order so the first match is on top', () => {
  assert.deepEqual(ids(filterMedia(list)), ids(list));
  assert.deepEqual(ids(filterMedia(list, { kind: 'daily' })), ['x', 'space']);
  // 배움·휴식은 섞이지 않는다
  assert.deepEqual(ids(filterMedia(list, { mode: 'learn' })), ['valley', 'youtube', 'book', 'space']);
  assert.deepEqual(ids(filterMedia(list, { mode: 'rest' })), ['x']);
  assert.deepEqual(ids(filterMedia(list, { kind: 'once', mode: 'learn' })), ['valley', 'book']);
  assert.deepEqual(ids(filterMedia(list, { kind: 'upload', mode: 'rest' })), []);
  // 순서를 바꾸면 맨 위 매체도 바뀐다
  assert.equal(filterMedia(moveMediaItemTo(list, 'space', 'x'), { kind: 'daily' })[0].id, 'space');
});

test('up/down swaps with the neighbour that is shown, leaving hidden items in place', () => {
  assert.deepEqual(ids(moveMediaItem(list, 'youtube', -1)), ['youtube', 'valley', 'x', 'book', 'space']);
  assert.deepEqual(ids(moveMediaItem(list, 'valley', -1)), ids(list));
  assert.deepEqual(ids(moveMediaItem(list, 'space', 1)), ids(list));
  assert.deepEqual(ids(moveMediaItem(list, 'ghost', 1)), ids(list));
  // 한 묶음(한 번)만 보일 때: 강의와 책만 자리를 바꾸고 나머지는 그대로
  const shown = ['valley', 'book'];
  assert.deepEqual(ids(moveMediaItem(list, 'book', -1, shown)), ['book', 'youtube', 'x', 'valley', 'space']);
  assert.deepEqual(ids(moveMediaItem(list, 'book', 1, shown)), ids(list));
  assert.deepEqual(ids(moveMediaItem(list, 'book', -1, ['valley', 'gone', 'book'])), ['book', 'youtube', 'x', 'valley', 'space']);
});

test('dragging puts the item where it was dropped, before or after the target', () => {
  assert.deepEqual(ids(moveMediaItemTo(list, 'valley', 'x')), ['youtube', 'x', 'valley', 'book', 'space']);
  assert.deepEqual(ids(moveMediaItemTo(list, 'space', 'youtube')), ['valley', 'space', 'youtube', 'x', 'book']);
  assert.deepEqual(ids(moveMediaItemTo(list, 'book', 'book')), ids(list));
  assert.deepEqual(ids(moveMediaItemTo(list, 'ghost', 'book')), ids(list));
});

test('the media tab opens links in a new window, lets the user drag by touch and follows the local date', () => {
  const tab = fs.readFileSync('src/components/tabs/MediaTab.jsx', 'utf8');
  assert.match(tab, /target="_blank" rel="noopener noreferrer"/);
  assert.match(tab, /onPointerDown=/);
  assert.match(tab, /calendarToday\(now\(\)\)/);
  assert.match(fs.readFileSync('src/styles/media.css', 'utf8'), /\.media-drag \{[^}]*touch-action: none/);
});
