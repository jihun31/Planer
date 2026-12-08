// 숨은 개발자 모드 켜기: 버전 글자 7번 연달아 누르기 (src/features/devMode/devModeTaps.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEV_MODE_TAPS, DEV_MODE_TAP_GAP_MS, nextDevModeTap } from '../src/features/devMode/devModeTaps.mjs';

const tapAll = (times, startMs = 0, gapMs = 200, prev = null) => {
  let state = prev;
  const toggles = [];
  for (let i = 0; i < times; i++) {
    state = nextDevModeTap(state, startMs + i * gapMs);
    toggles.push(state.toggle);
  }
  return { state, toggles };
};

test('7번 연달아 누르면 한 번 바뀌고, 다시 처음부터 센다', () => {
  assert.equal(DEV_MODE_TAPS, 7);
  const { state, toggles } = tapAll(7);
  assert.deepEqual(toggles, [false, false, false, false, false, false, true]);
  assert.equal(state.count, 0);
  // 이어서 7번 더 누르면 다시 한 번(끄기)
  const again = tapAll(7, 2000, 200, state);
  assert.equal(again.toggles.filter(Boolean).length, 1);
  assert.equal(again.toggles[6], true);
});

test('누르는 사이가 1초를 넘으면 처음부터 다시 센다', () => {
  const { state } = tapAll(6);
  const late = nextDevModeTap(state, state.atMs + DEV_MODE_TAP_GAP_MS + 1);
  assert.equal(late.count, 1);
  assert.equal(late.toggle, false);
  assert.equal(tapAll(6, 0, DEV_MODE_TAP_GAP_MS + 1).state.count, 1);
});
