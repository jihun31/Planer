// 릴리스 노트를 만든다: node scripts/release-notes.mjs <저장할 파일>
// docs/release-notes.md를 쓴다. 지난 릴리스 뒤로 고치지 않았으면 옛 내용이 다시 나가지 않게 커밋 제목으로 대신한다.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const NOTES = 'docs/release-notes.md';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

const output = process.argv[2];
if (!output) throw new Error('저장할 파일 경로가 필요합니다.');

const previous = git('describe', '--tags', '--abbrev=0', '--match', 'v*');
const updated = git('diff', '--name-only', previous, 'HEAD', '--', NOTES) !== '' && fs.existsSync(NOTES);
let notes = updated ? fs.readFileSync(NOTES, 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim() : '';
if (!notes) {
  console.log(`::warning::${NOTES}가 ${previous} 뒤로 갱신되지 않아 커밋 제목으로 릴리스 노트를 만듭니다.`);
  notes = `## 바뀐 점\n\n${git('log', '--no-merges', '--format=- %s', `${previous}..HEAD`)}`;
}
fs.writeFileSync(output, `${notes}\n`, 'utf8');
