// 릴리스 노트를 만든다: node scripts/release-notes.mjs <저장할 파일>   (release.yml이 씀)
// docs/release-notes.md를 쓴다. 지난 릴리스 뒤로 고치지 않았으면 옛 내용이 다시 나가지 않게 커밋 제목으로 대신한다.
//
// 노트를 쓰기 전에: npm run release-notes:since
//   GitHub의 태그를 먼저 받아 와서 마지막 릴리스 태그와 그 뒤 커밋을 보여 준다. 로컬에 최신 태그가 없으면
//   git describe가 더 옛날 태그를 잡아, 이미 배포한 내용까지 노트에 다시 적게 된다(2026-12-10에 실제로 생김).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const NOTES = 'docs/release-notes.md';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

const lastRelease = () => git('describe', '--tags', '--abbrev=0', '--match', 'v*');

if (process.argv[2] === '--since') {
  try { git('fetch', '--quiet', '--tags', 'origin'); }
  catch { console.warn('경고: GitHub에서 태그를 받지 못했습니다. 로컬 태그 기준이라 최신 릴리스가 아닐 수 있습니다.'); }
  const tag = lastRelease();
  console.log(`마지막 릴리스: ${tag}
그 뒤 커밋 (${NOTES}를 이 내용으로 전부 새로 쓴다):
${git('log', '--no-merges', '--format=  %h %s', `${tag}..HEAD`)}`);
  process.exit(0);
}

const output = process.argv[2];
if (!output) throw new Error('저장할 파일 경로가 필요합니다.');

const previous = lastRelease();
const updated = git('diff', '--name-only', previous, 'HEAD', '--', NOTES) !== '' && fs.existsSync(NOTES);
let notes = updated ? fs.readFileSync(NOTES, 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim() : '';
if (!notes) {
  console.log(`::warning::${NOTES}가 ${previous} 뒤로 갱신되지 않아 커밋 제목으로 릴리스 노트를 만듭니다.`);
  notes = `## 바뀐 점\n\n${git('log', '--no-merges', '--format=- %s', `${previous}..HEAD`)}`;
}
fs.writeFileSync(output, `${notes}\n`, 'utf8');
