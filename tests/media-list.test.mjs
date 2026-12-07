import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  MEDIA_LIMITS, addMediaItem, filterMedia, mediaFromForm, moveMediaItem, moveMediaItemTo, normalizeMediaUrl,
  readMediaItems, removeMediaItem, updateMediaItem,
} from '../src/features/media/mediaList.mjs';

const media = (id, length, focus, extra = {}) => ({ id, name: id, url: '', length, focus, memo: '', ...extra });
const ids = items => items.map(item => item.id);
const list = [
  media('valley', 'long', 'focus'),
  media('youtube', 'short', 'light'),
  media('x', 'short', 'rest'),
  media('book', 'medium', 'focus'),
  media('netflix', 'long', 'rest'),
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

test('the form needs a name, a usable link, a length and a focus; memo is optional', () => {
  const ok = { name: '  Valley 강의 ', url: 'valley.example.com/course', length: 'long', focus: 'focus', memo: ' 3강부터 ' };
  assert.deepEqual(mediaFromForm(ok).value,
    { name: 'Valley 강의', url: 'https://valley.example.com/course', length: 'long', focus: 'focus', memo: '3강부터' });
  assert.deepEqual(mediaFromForm({ ...ok, url: '', memo: undefined }).value,
    { name: 'Valley 강의', url: '', length: 'long', focus: 'focus', memo: '' });
  assert.ok(mediaFromForm({ ...ok, name: '  ' }).error);
  assert.ok(mediaFromForm({ ...ok, name: 'x'.repeat(MEDIA_LIMITS.name + 1) }).error);
  assert.ok(mediaFromForm({ ...ok, url: 'javascript:alert(1)' }).error);
  assert.ok(mediaFromForm({ ...ok, length: 'huge' }).error);
  assert.ok(mediaFromForm({ ...ok, focus: undefined }).error);
  assert.ok(mediaFromForm({ ...ok, memo: 'x'.repeat(MEDIA_LIMITS.memo + 1) }).error);
});

test('stored items are read defensively: broken entries and duplicate ids are skipped', () => {
  assert.deepEqual(readMediaItems(undefined), []);
  assert.deepEqual(readMediaItems('x'), []);
  const read = readMediaItems([
    media('a', 'short', 'rest', { memo: 'm' }),
    null,
    { id: 'no-name', name: ' ' },
    { name: 'no id' },
    media('a', 'long', 'focus'),
    { id: 'b', name: 'old', length: 'weird', url: 3 },
  ]);
  assert.deepEqual(read, [
    { id: 'a', name: 'a', url: '', length: 'short', focus: 'rest', memo: 'm' },
    { id: 'b', name: 'old', url: '', length: 'medium', focus: 'light', memo: '' },
  ]);
});

test('add, edit and delete keep the user\'s order', () => {
  const added = addMediaItem(list, 'music', { name: '음악', url: '', length: 'short', focus: 'rest', memo: '' });
  assert.deepEqual(ids(added), ['valley', 'youtube', 'x', 'book', 'netflix', 'music']);
  const edited = updateMediaItem(added, 'x', { name: 'X 계정', length: 'medium', id: 'ignored' });
  assert.deepEqual(ids(edited), ids(added));
  assert.deepEqual(edited[2], { ...media('x', 'medium', 'rest'), name: 'X 계정' });
  assert.deepEqual(ids(removeMediaItem(edited, 'valley')), ['youtube', 'x', 'book', 'netflix', 'music']);
});

test('filtering by time and state keeps the user\'s order so the first match is on top', () => {
  assert.deepEqual(ids(filterMedia(list)), ids(list));
  assert.deepEqual(ids(filterMedia(list, { length: 'short', focus: 'all' })), ['youtube', 'x']);
  assert.deepEqual(ids(filterMedia(list, { length: 'all', focus: 'focus' })), ['valley', 'book']);
  assert.deepEqual(ids(filterMedia(list, { length: 'long', focus: 'rest' })), ['netflix']);
  assert.deepEqual(ids(filterMedia(list, { length: 'medium', focus: 'rest' })), []);
  // 순서를 바꾸면 맨 위 매체도 바뀐다
  assert.equal(filterMedia(moveMediaItemTo(list, 'x', 'youtube'), { length: 'short' })[0].id, 'x');
});

test('up/down swaps with the neighbour that is shown, leaving hidden items in place', () => {
  assert.deepEqual(ids(moveMediaItem(list, 'youtube', -1)), ['youtube', 'valley', 'x', 'book', 'netflix']);
  assert.deepEqual(ids(moveMediaItem(list, 'valley', -1)), ids(list));
  assert.deepEqual(ids(moveMediaItem(list, 'netflix', 1)), ids(list));
  assert.deepEqual(ids(moveMediaItem(list, 'ghost', 1)), ids(list));
  // 집중만 보일 때: 강의와 책만 자리를 바꾸고 나머지는 그대로
  const shown = ['valley', 'book'];
  assert.deepEqual(ids(moveMediaItem(list, 'book', -1, shown)), ['book', 'youtube', 'x', 'valley', 'netflix']);
  assert.deepEqual(ids(moveMediaItem(list, 'book', 1, shown)), ids(list));
  // 화면에서 본 목록에 지워진 항목이 남아 있어도 남은 항목끼리 옮긴다
  assert.deepEqual(ids(moveMediaItem(list, 'book', -1, ['valley', 'gone', 'book'])), ['book', 'youtube', 'x', 'valley', 'netflix']);
});

test('dragging puts the item where it was dropped, before or after the target', () => {
  assert.deepEqual(ids(moveMediaItemTo(list, 'valley', 'x')), ['youtube', 'x', 'valley', 'book', 'netflix']);
  assert.deepEqual(ids(moveMediaItemTo(list, 'netflix', 'youtube')), ['valley', 'netflix', 'youtube', 'x', 'book']);
  assert.deepEqual(ids(moveMediaItemTo(list, 'book', 'book')), ids(list));
  assert.deepEqual(ids(moveMediaItemTo(list, 'ghost', 'book')), ids(list));
});

test('the media tab opens links in a new window and lets the user drag by touch', () => {
  const tab = fs.readFileSync('src/components/tabs/MediaTab.jsx', 'utf8');
  assert.match(tab, /target="_blank" rel="noopener noreferrer"/);
  assert.match(tab, /onPointerDown=/);
  assert.match(fs.readFileSync('src/styles/media.css', 'utf8'), /\.media-drag \{[^}]*touch-action: none/);
});
