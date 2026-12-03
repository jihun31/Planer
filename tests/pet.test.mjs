import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PET_PREFERENCES,
  PET_IDS,
  PET_LAYOUTS,
  PET_TYPES,
  isDayStarted,
  petProgress,
  readPetPreferences,
} from '../src/features/pet/petModel.mjs';
import { petSvgMarkup } from '../src/features/pet/petSvg.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PET_ASSETS_DIR = path.resolve(__dirname, '..', 'src', 'assets', 'pets');

test('펫 목록은 보석을 제외한 7종이고 배치는 타이머 내부·좌우 분할·학습 요약 순서의 3종이다', () => {
  assert.deepEqual(PET_IDS, ['cat', 'owl', 'shiba', 'dragon', 'plant', 'fire', 'maomao']);
  assert.equal(PET_IDS.includes('gem'), false);
  // 화면의 안 A·C 순서를 바꿔도 저장 값(id)의 뜻은 그대로다.
  assert.deepEqual(PET_LAYOUTS.map(item => [item.id, item.label]), [
    ['C', '안 A · 타이머 내부'], ['B', '안 B · 상단 좌우 분할'], ['A', '안 C · 학습 요약 통합'],
  ]);
  assert.equal(PET_TYPES.every(item => item.names.length === 6), true);
});

test('readPetPreferences는 기본값과 잘못된 입력 폴백을 처리한다', () => {
  assert.deepEqual(readPetPreferences(null), DEFAULT_PET_PREFERENCES);
  assert.deepEqual(readPetPreferences('not-json'), DEFAULT_PET_PREFERENCES);
  assert.deepEqual(readPetPreferences({ pet: 'gem', layout: 'Z', enabled: 'yes' }), DEFAULT_PET_PREFERENCES);
  assert.deepEqual(
    readPetPreferences(JSON.stringify({ pet: 'owl', layout: 'C', enabled: false })),
    { pet: 'owl', layout: 'C', enabled: false },
  );
  assert.deepEqual(
    readPetPreferences({ pet: 'maomao', layout: 'C', enabled: true }),
    { pet: 'maomao', layout: 'C', enabled: true },
  );
});

test('isDayStarted는 오늘 활동 블록이나 실행 중 타이머가 있으면 true를 반환한다', () => {
  const today = '2026-11-29';
  const yesterdayOnly = [{ date: '2026-11-28', startMin: 60, endMin: 120 }];
  assert.equal(isDayStarted(yesterdayOnly, null, today), false);

  const withTodayBlock = [...yesterdayOnly, { date: today, startMin: 0, endMin: 30 }];
  assert.equal(isDayStarted(withTodayBlock, null, today), true);

  const runningToday = new Date('2026-11-29T09:10:00').getTime();
  assert.equal(isDayStarted(yesterdayOnly, runningToday, today), true);
});

test('petProgress는 하루 일과를 시작하면 바로 1단계가 되고 2~5단계는 목표 시간 %로 구분한다', () => {
  const goal = 240;
  assert.equal(petProgress({ pet: 'cat', todayMinutes: 0, goalMinutes: goal, started: false }).stage, 0);
  assert.equal(petProgress({ pet: 'cat', todayMinutes: 0, goalMinutes: goal, started: true }).stage, 1);
  assert.equal(petProgress({ pet: 'cat', todayMinutes: 59, goalMinutes: goal, started: true }).stage, 1);
  assert.equal(petProgress({ pet: 'cat', todayMinutes: 60, goalMinutes: goal, started: true }).stage, 2);
  assert.equal(petProgress({ pet: 'cat', todayMinutes: 120, goalMinutes: goal, started: true }).stage, 3);
  assert.equal(petProgress({ pet: 'cat', todayMinutes: 180, goalMinutes: goal, started: true }).stage, 4);
  assert.equal(petProgress({ pet: 'cat', todayMinutes: 240, goalMinutes: goal, started: true }).stage, 5);
  assert.equal(petProgress({ pet: 'cat', todayMinutes: 300, goalMinutes: goal, started: true }).stage, 5);

  const noGoal = petProgress({ pet: 'dragon', todayMinutes: 15, goalMinutes: 0, started: true });
  assert.equal(noGoal.stage, 1);
  assert.equal(noGoal.hasGoal, false);
});

test('petSvgMarkup은 SVG 펫 6종 × 6단계 SVG를 생성하고 0단계에만 z Z가 있으며, 이미지 펫에는 예외를 던진다', () => {
  const svgPets = PET_TYPES.filter(item => item.art !== 'image');
  assert.deepEqual(svgPets.map(item => item.id), ['cat', 'owl', 'shiba', 'dragon', 'plant', 'fire']);
  for (const pet of svgPets) {
    for (let stage = 0; stage <= 5; stage++) {
      const svg = petSvgMarkup(pet.id, stage, `t-${pet.id}-${stage}-`);
      assert.equal(svg.startsWith('<svg '), true, `${pet.id} stage ${stage} should start with <svg`);
      assert.equal(svg.endsWith('</svg>'), true, `${pet.id} stage ${stage} should end with </svg>`);
      const hasZzz = svg.includes('>z</text>') && svg.includes('>Z</text>');
      assert.equal(hasZzz, stage === 0, `${pet.id} stage ${stage} zzz presence should be ${stage === 0}`);
    }
  }
  assert.throws(() => petSvgMarkup('maomao', 1, 't-maomao-'), /No SVG renderer/);
});

test('이미지 펫은 0~5단계 그림 파일이 모두 있다', () => {
  const imagePets = PET_TYPES.filter(item => item.art === 'image');
  assert.equal(imagePets.length > 0, true);
  for (const pet of imagePets) {
    for (let stage = 0; stage <= 5; stage++) {
      const file = path.join(PET_ASSETS_DIR, `${pet.id}-${stage}.webp`);
      assert.equal(fs.existsSync(file), true, `${pet.id}-${stage}.webp should exist`);
    }
  }
});
