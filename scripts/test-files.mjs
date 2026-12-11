#!/usr/bin/env node
// tests/ 안의 테스트를 파일 이름으로 나눠 실행한다. 목록을 손으로 적지 않으므로 새 테스트도 자동으로 포함된다.
//
//   node scripts/test-files.mjs          단위 테스트 (*.test.mjs·*.test.cjs, 아래 두 종류 제외)   → npm test
//   node scripts/test-files.mjs --dom [파일...]  화면 테스트 (*-dom.test.cjs, 숨은 Electron 창, 최대 4개 동시) → npm run test:dom
//   node scripts/test-files.mjs --rules  Firestore 규칙 테스트 (*.rules.test.mjs, 에뮬레이터 필요)  → npm run test:rules
//   node scripts/test-files.mjs --list   어떤 파일이 어느 종류인지 출력

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const isTest = name => /\.test\.(mjs|cjs|js)$/.test(name);
export const isDomTest = name => /-dom\.test\.(mjs|cjs|js)$/.test(name);
export const isRulesTest = name => /\.rules\.test\.(mjs|cjs|js)$/.test(name);
export const isUnitTest = name => isTest(name) && !isDomTest(name) && !isRulesTest(name);

export function testFiles(filter = isTest) {
  return fs.readdirSync(path.join(root, 'tests'))
    .filter(name => filter(name))
    .sort()
    .map(name => `tests/${name}`);
}

function run(command, args) {
  console.log(`\n$ ${command} ${args.join(' ')}`);
  return spawnSync(command, args, { cwd: root, stdio: 'inherit' }).status ?? 1;
}

// 화면 테스트는 각자 임시 프로필·Vite 서버를 써서 겹치지 않는다. CI는 느린 가상 머신이라 하나씩 돌린다.
const DOM_JOBS = process.env.CI ? 1 : Math.max(1, Math.min(4, Math.floor(os.availableParallelism() / 2)));

// 출력이 섞이지 않게 테스트 하나가 끝날 때마다 모아서 보여 주고, 실패한 파일 목록을 돌려준다.
async function runDomFiles(files) {
  const queue = [...files];
  const failed = [];
  const worker = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      const started = Date.now();
      const chunks = [];
      const status = await new Promise(resolve => {
        const child = spawn(process.execPath, [file], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
        child.stdout.on('data', chunk => chunks.push(chunk));
        child.stderr.on('data', chunk => chunks.push(chunk));
        child.once('error', error => { chunks.push(Buffer.from(String(error))); resolve(1); });
        child.once('close', code => resolve(code ?? 1));
      });
      if (status !== 0) failed.push(file);
      console.log(`\n$ node ${file}  (${((Date.now() - started) / 1000).toFixed(1)}초${status ? ', 실패' : ''})`);
      process.stdout.write(Buffer.concat(chunks));
    }
  };
  await Promise.all(Array.from({ length: Math.min(DOM_JOBS, files.length) }, worker));
  return failed;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--list')) {
    for (const [label, filter] of [['단위', isUnitTest], ['화면(DOM)', isDomTest], ['Firestore 규칙', isRulesTest]]) {
      const files = testFiles(filter);
      console.log(`${label} ${files.length}개:\n  ${files.join('\n  ')}`);
    }
    return;
  }

  if (args.includes('--dom')) {
    const named = args.filter(arg => !arg.startsWith('--'));
    const files = named.length ? named : testFiles(isDomTest);
    const failed = await runDomFiles(files);
    console.log(`\n화면 테스트 ${files.length - failed.length}/${files.length}개 통과`);
    if (failed.length) {
      console.error(`실패:\n  ${failed.join('\n  ')}`);
      process.exit(1);
    }
    return;
  }

  const rules = args.includes('--rules');
  const files = testFiles(rules ? isRulesTest : isUnitTest);
  if (!files.length) { console.error(`${rules ? '규칙' : '단위'} 테스트 파일을 찾지 못했습니다`); process.exit(1); }
  process.exit(run(process.execPath, ['--test', ...files]));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
