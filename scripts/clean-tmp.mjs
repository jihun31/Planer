#!/usr/bin/env node
// .tmp/ 안에서 오래된 작업 파일(검증용 설치 사본·로그·스크린샷)을 지운다. 설치본 백업(app-backups)은 install-local.mjs가 따로 관리한다.
//
//   node scripts/clean-tmp.mjs            2일 넘게 손대지 않은 항목을 지움 → npm run clean:tmp
//   node scripts/clean-tmp.mjs --days 0   전부 지움(app-backups 제외)
//   node scripts/clean-tmp.mjs --dry-run  지울 목록만 출력

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEEP = new Set(['app-backups']);

// 폴더는 안쪽 파일 중 가장 최근에 바뀐 시각으로 판단한다(다른 세션이 쓰는 중인 폴더를 지우지 않게).
function lastModified(target) {
  const stat = fs.statSync(target);
  if (!stat.isDirectory()) return stat.mtimeMs;
  let latest = stat.mtimeMs;
  for (const name of fs.readdirSync(target)) latest = Math.max(latest, lastModified(path.join(target, name)));
  return latest;
}

export function cleanTmp({ dir = path.join(root, '.tmp'), days = 2, dryRun = false, log = console.log } = {}) {
  if (!fs.existsSync(dir)) return [];
  const cutoff = Date.now() - days * 24 * 3600e3;
  const removed = [];
  for (const name of fs.readdirSync(dir)) {
    if (KEEP.has(name)) continue;
    const target = path.join(dir, name);
    try {
      if (lastModified(target) > cutoff) continue;
      if (!dryRun) fs.rmSync(target, { recursive: true, force: true });
      removed.push(name);
    } catch (error) {
      log(`건너뜀: .tmp/${name} (${error.code || error.message})`);
    }
  }
  if (removed.length) log(`${dryRun ? '지울 항목' : '.tmp 정리'}: ${removed.length}개 (${days}일 넘게 안 쓴 것)`);
  return removed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const index = args.indexOf('--days');
  const days = index >= 0 ? Number(args[index + 1]) : 2;
  if (!Number.isFinite(days) || days < 0) { console.error('--days 뒤에 0 이상의 숫자를 적어 주세요'); process.exit(1); }
  const removed = cleanTmp({ days, dryRun: args.includes('--dry-run') });
  if (args.includes('--dry-run')) for (const name of removed) console.log(`  .tmp/${name}`);
}
