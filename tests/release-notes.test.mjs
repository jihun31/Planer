import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/release-notes.mjs', import.meta.url));

test('릴리스 노트 파일을 쓰고, 지난 릴리스 뒤로 안 고쳤으면 커밋 제목으로 대신한다', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'planer-release-notes-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, stdio: 'pipe' });
  const commit = message => { git('add', '-A'); git('commit', '--allow-empty', '-m', message); };
  const write = text => fs.writeFileSync(path.join(cwd, 'docs/release-notes.md'), text);
  const build = () => {
    execFileSync(process.execPath, [script, 'out.md'], { cwd, stdio: 'pipe' });
    return fs.readFileSync(path.join(cwd, 'out.md'), 'utf8');
  };
  try {
    git('init', '-q');
    fs.mkdirSync(path.join(cwd, 'docs'));
    fs.writeFileSync(path.join(cwd, '.gitignore'), 'out.md\n');
    write('옛 내용');
    commit('첫 커밋');
    git('tag', 'v1.0.1');

    commit('버튼 색 바꾸기');
    assert.equal(build(), '## 바뀐 점\n\n- 버튼 색 바꾸기\n');

    write('<!-- 안내 -->\n\n## 새 기능\n\n- 갤러리\n');
    commit('노트 갱신');
    assert.equal(build(), '## 새 기능\n\n- 갤러리\n');
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
