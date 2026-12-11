const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

async function readMusicFiles(folder) {
  await fs.mkdir(folder, { recursive: true });
  const entries = await fs.readdir(folder, { withFileTypes: true });
  const files = [];
  for (const entry of entries.filter(entry => entry.isFile() && /\.json$/i.test(entry.name))) {
    const file = path.join(folder, entry.name);
    const stat = await fs.stat(file);
    if (stat.size > 1024 * 1024) throw new Error(entry.name + ' 파일은 1MB 이하여야 해요.');
    const content = (await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '');
    let data;
    try { data = JSON.parse(content); }
    catch { throw new Error(entry.name + ' 파일의 JSON 형식을 확인해 주세요.'); }
    files.push({ filename: entry.name, data, modified: stat.mtimeMs,
      // 옛 앱이 format·가사·공부 카드를 빼고 올린 파일도 다시 올리도록, 읽는 형식이 바뀌면 앞의 표시를 바꾼다.
      digest: createHash('sha256').update('format2\n').update(content).digest('hex') });
  }
  return files.sort((a, b) => b.modified - a.modified || a.filename.localeCompare(b.filename));
}

module.exports = { readMusicFiles };
