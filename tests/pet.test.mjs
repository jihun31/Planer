import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PET_PREFERENCES,
  DEFAULT_STAGE_ART,
  PET_IDS,
  PET_GROUPS,
  PET_TYPES,
  isDayStarted,
  isDefaultStageArt,
  isImagePet,
  normalizeStageArt,
  petProgress,
  readPetPreferences,
  sharedPetFromProgress,
  stageArtForPet,
  stopStageArtAt,
  withStageArt,
} from '../src/features/pet/petModel.mjs';
import { petSvgMarkup } from '../src/features/pet/petSvg.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PET_ASSETS_DIR = path.resolve(__dirname, '..', 'src', 'assets', 'pets');

test('펫 목록은 보석을 제외한 17종이고 기본 SVG·캐릭터·요루시카로 나뉜다', () => {
  assert.deepEqual(PET_IDS, ['cat', 'owl', 'shiba', 'dragon', 'plant', 'fire', 'maomao', 'frieren', 'esther', 'chidori', 'corgi', 'amy', 'elma', 'gento', 'gento2', 'nininsho', 'yorumembers']);
  assert.equal(PET_IDS.includes('gem'), false);
  assert.deepEqual(PET_GROUPS.map(group => [group.id, PET_TYPES.filter(item => item.group === group.id).map(item => item.id)]), [
    ['svg', ['cat', 'owl', 'shiba', 'dragon', 'plant', 'fire']],
    ['character', ['maomao', 'frieren', 'esther']],
    ['yorushika', ['chidori', 'corgi', 'amy', 'elma', 'gento', 'gento2', 'nininsho', 'yorumembers']],
  ]);
  assert.equal(PET_TYPES.every(item => item.names.length === 6), true);
});

test('readPetPreferences는 기본값과 잘못된 입력 폴백을 처리한다', () => {
  assert.deepEqual(readPetPreferences(null), DEFAULT_PET_PREFERENCES);
  assert.deepEqual(readPetPreferences('not-json'), DEFAULT_PET_PREFERENCES);
  assert.deepEqual(readPetPreferences({ pet: 'gem', enabled: 'yes' }), DEFAULT_PET_PREFERENCES);
  assert.deepEqual(
    readPetPreferences(JSON.stringify({ pet: 'owl', layout: 'B', enabled: false })),
    { pet: 'owl', enabled: false, stageArtByPet: {} },
  );
  assert.deepEqual(
    readPetPreferences({ pet: 'maomao', enabled: true }),
    { pet: 'maomao', enabled: true, stageArtByPet: {} },
  );
});

test('구간별 그림 설정은 펫별로 저장되고 잘못된 저장 값은 기본 순서 [0..5]로 읽는다', () => {
  assert.deepEqual(DEFAULT_STAGE_ART, [0, 1, 2, 3, 4, 5]);
  assert.equal(isDefaultStageArt([0, 1, 2, 3, 4, 5]), true);
  assert.equal(isDefaultStageArt([0, 1, 2, 3, 3, 3]), false);

  const saved = readPetPreferences({
    pet: 'maomao',
    enabled: true,
    stageArtByPet: {
      maomao: [0, 1, 2, 3, 3, 3],
      cat: [5, 4, 3, 2, 1, 0],
      owl: [0, 1, 2, 3, 4, 5], // 기본 순서는 생략
      shiba: [0, 1, 2], // 길이 부족
      dragon: [0, 1, 2, 3, 4, 6], // 범위 초과
      plant: [0, 1, 2, 3.5, 4, 5], // 정수 아님
      fire: ['0', 1, 2, 3, 4, 5], // 문자열
      gem: [1, 1, 1, 1, 1, 1], // 없는 펫
    },
  });
  assert.deepEqual(saved.stageArtByPet, {
    maomao: [0, 1, 2, 3, 3, 3],
    cat: [5, 4, 3, 2, 1, 0],
  });
  assert.deepEqual(stageArtForPet(saved, 'maomao'), [0, 1, 2, 3, 3, 3]);
  assert.deepEqual(stageArtForPet(saved, 'cat'), [5, 4, 3, 2, 1, 0]);
  assert.deepEqual(stageArtForPet(saved, 'owl'), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(stageArtForPet(saved, 'shiba'), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(normalizeStageArt(null), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(readPetPreferences({ pet: 'cat', stageArtByPet: 'broken' }).stageArtByPet, {});
});

test('withStageArt와 stopStageArtAt으로 순서 변경·중복·여기서 멈추기를 계산한다', () => {
  const swapped = withStageArt(DEFAULT_STAGE_ART, 2, 5);
  assert.deepEqual(swapped, [0, 1, 5, 3, 4, 5]);

  const stopped = stopStageArtAt(DEFAULT_STAGE_ART, 3);
  assert.deepEqual(stopped, [0, 1, 2, 3, 3, 3]);

  const stoppedWithCustom = stopStageArtAt(swapped, 2);
  assert.deepEqual(stoppedWithCustom, [0, 1, 5, 5, 5, 5]);

  const stoppedExplicit = stopStageArtAt(DEFAULT_STAGE_ART, 1, 4);
  assert.deepEqual(stoppedExplicit, [0, 4, 4, 4, 4, 4]);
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
  assert.equal(noGoal.artStage, 1);
  assert.equal(noGoal.hasGoal, false);
});

test('구간별 그림을 바꿔도 진행 표시(stage·pct·남은 시간·목표 달성)는 실제 단계를 유지한다', () => {
  const stoppedAt3 = stopStageArtAt(DEFAULT_STAGE_ART, 3); // [0, 1, 2, 3, 3, 3]
  const at75 = petProgress({
    pet: 'maomao',
    todayMinutes: 180,
    goalMinutes: 240,
    started: true,
    studying: true,
    stageArt: stoppedAt3,
  });
  assert.equal(at75.stage, 4);
  assert.equal(at75.artStage, 3);
  assert.equal(at75.stageName, '동충하초 발견');
  assert.equal(at75.pct, 75);
  assert.equal(at75.nextMinutes, 60);
  assert.equal(at75.nextText, '다음 단계까지 1시간');

  const at100 = petProgress({
    pet: 'maomao',
    todayMinutes: 240,
    goalMinutes: 240,
    started: true,
    studying: true,
    stageArt: stoppedAt3,
  });
  assert.equal(at100.stage, 5);
  assert.equal(at100.artStage, 3);
  assert.equal(at100.stageName, '동충하초 발견');
  assert.equal(at100.pct, 100);
  assert.equal(at100.nextText, '목표 100% 달성!');
});

test('이미지 펫은 공부 중이 아닐 때 시작 전 구간 그림을 보이고, SVG 펫은 현재 구간 그림을 유지한다', () => {
  assert.equal(isImagePet('maomao'), true);
  assert.equal(isImagePet('cat'), false);
  assert.equal(isImagePet({ id: 'future-pet', art: 'image' }), true);

  // 이미지 펫: 공부 중이 아니면 시작 전 구간(기본 0) 그림과 이름
  const maomaoIdle = petProgress({
    pet: 'maomao',
    todayMinutes: 180,
    goalMinutes: 240,
    started: true,
    studying: false,
  });
  assert.equal(maomaoIdle.stage, 4);
  assert.equal(maomaoIdle.artStage, 0);
  assert.equal(maomaoIdle.idleArtStage, 0);
  assert.equal(maomaoIdle.stageName, '출근 전');

  // 이미지 펫: 시작 전 구간 그림을 커스텀(2번)으로 바꾼 경우
  const customStart = withStageArt(DEFAULT_STAGE_ART, 0, 2);
  const maomaoIdleCustom = petProgress({
    pet: 'maomao',
    todayMinutes: 180,
    goalMinutes: 240,
    started: true,
    studying: false,
    stageArt: customStart,
  });
  assert.equal(maomaoIdleCustom.artStage, 2);
  assert.equal(maomaoIdleCustom.stageName, '약재 손질');

  // 이미지 펫: 공부 중이면 현재 구간 그림, idleArtStage는 시작 전 구간 그림
  const maomaoStudying = petProgress({
    pet: 'maomao',
    todayMinutes: 180,
    goalMinutes: 240,
    started: true,
    studying: true,
    stageArt: customStart,
  });
  assert.equal(maomaoStudying.stage, 4);
  assert.equal(maomaoStudying.artStage, 4);
  assert.equal(maomaoStudying.idleArtStage, 2);
  assert.equal(maomaoStudying.stageName, '독 맛보기');

  // SVG 펫: 공부 중이 아니어도 현재 구간 그림 유지
  const catIdle = petProgress({
    pet: 'cat',
    todayMinutes: 180,
    goalMinutes: 240,
    started: true,
    studying: false,
    stageArt: [0, 1, 2, 5, 5, 5],
  });
  assert.equal(catIdle.stage, 4);
  assert.equal(catIdle.artStage, 5);
  assert.equal(catIdle.idleArtStage, 5);
  assert.equal(catIdle.stageName, '왕관 마스터');
});

test('sharedPetFromProgress는 실제 단계가 아니라 표시 중인 그림 번호와 비학습 그림 번호를 공유한다', () => {
  const stoppedAt3 = stopStageArtAt(DEFAULT_STAGE_ART, 3);
  const studying = petProgress({
    pet: 'maomao',
    todayMinutes: 240,
    goalMinutes: 240,
    started: true,
    studying: true,
    stageArt: stoppedAt3,
  });
  assert.deepEqual(sharedPetFromProgress(studying), { type: 'maomao', stage: 3, idleStage: 0 });

  const idle = petProgress({
    pet: 'maomao',
    todayMinutes: 240,
    goalMinutes: 240,
    started: true,
    studying: false,
    stageArt: stoppedAt3,
  });
  assert.deepEqual(sharedPetFromProgress(idle), { type: 'maomao', stage: 0, idleStage: 0 });

  assert.equal(sharedPetFromProgress(null), null);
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
