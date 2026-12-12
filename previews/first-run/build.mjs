// 처음 설치 시뮬레이션을 파일 하나(previews/first-run-guide.html)로 묶는다: node previews/first-run/build.mjs
// 실제 PlannerTab·LearningTab·펫 계산을 가짜 데이터(data.jsx)로 띄운 화면이며, 스크립트·스타일·그림을 모두 HTML 안에 넣어 브라우저에서 바로 열린다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const mock = path.join(here, 'data.jsx');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'first-run-'));

try {
  await build({
    configFile: false, root, base: './', logLevel: 'warn', plugins: [{
      name: 'first-run-data', enforce: 'pre', resolveId(source) {
        if (['/features/planner/usePlanner', '/features/planner/useControl', '/features/plans/useDayPlans'].some(suffix => source.endsWith(suffix))) return mock;
      },
    }, react()],
    build: { outDir: out, emptyOutDir: true, assetsInlineLimit: 100_000_000, cssCodeSplit: false, chunkSizeWarningLimit: 100_000,
      rollupOptions: { input: path.join(here, 'harness.html'), output: { inlineDynamicImports: true } } },
  });
  const dir = path.join(out, 'previews', 'first-run');
  const htmlPath = fs.existsSync(path.join(dir, 'harness.html')) ? path.join(dir, 'harness.html') : path.join(out, 'harness.html');
  let html = fs.readFileSync(htmlPath, 'utf8');
  const read = href => fs.readFileSync(path.join(out, href.replace(/^(\.\/|\/)+/, '').replace(/^(\.\.\/)+/, '')), 'utf8');
  html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_m, href) => `<style>${read(href)}</style>`);
  const scripts = [];
  html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_m, src) => { scripts.push(read(src)); return ''; });
  html = html.replace(/<link rel="modulepreload"[^>]*>/g, '');
  // 치환 문자열이 아니라 함수로 넣는다(코드 안의 $& $' 같은 글자가 치환 기호로 해석되지 않게).
  html = html.replace('</body>', () => `${scripts.map(code => `<script type="module">${code.replace(/<\/script/gi, '<\\/script')}</script>`).join('')}</body>`);
  const target = path.join(root, 'previews', 'first-run-guide.html');
  fs.writeFileSync(target, html);
  console.log('saved', path.relative(root, target), `${(html.length / 1024 / 1024).toFixed(1)}MB`);
} finally {
  fs.rmSync(out, { recursive: true, force: true });
}
