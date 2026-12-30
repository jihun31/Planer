// 화면(DOM) 테스트 공용 준비 코드. 테스트 파일 하나가 두 번 실행된다.
// 1) node로 실행: Vite 개발 서버로 fixture HTML을 띄우고, 같은 파일을 Electron으로 다시 실행한 뒤 종료 코드를 넘겨받는다.
// 2) Electron 안에서 실행: 숨은 창에 fixture를 열고 check({ win, app, BrowserWindow, profile, url })를 부른다.
//    check가 돌려준 값을 JSON으로 출력하고 0으로, 예외가 나면 1로 끝난다.
//
//   const { runDomTest } = require('./helpers/dom-harness.cjs');
//   runDomTest(__filename, {
//     fixture: 'tests/fixtures/habits.html',                         // 저장소 기준 경로
//     stubs: { '/features/todos/todoService': 'tests/fixtures/x.mjs' }, // import 경로 끝 → 대신 쓸 파일
//     timeout: 60000,                                                 // Electron이 이 시간 안에 안 끝나면 실패
//     window: { width: 1100, height: 900, offscreen: true },          // BrowserWindow 크기·옵션 (생략 가능)
//     load: true,                                                     // false면 창을 열지 않고 check에 맡긴다
//   }, async ({ win }) => win.webContents.executeJavaScript(`...`));
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const PROFILE_ENV = 'PLANER_DOM_PROFILE';
const URL_ENV = 'PLANER_DOM_URL';

async function serveAndLaunch(testFile, { fixture, stubs = {}, timeout = 60000, plugins = [] }) {
  const { createServer } = await import('vite');
  const { default: react } = await import('@vitejs/plugin-react');
  const temporary = path.join(root, '.tmp');
  fs.mkdirSync(temporary, { recursive: true });
  const prefix = `${path.basename(testFile).replace(/\.test\.cjs$/, '')}-`;
  const profile = fs.mkdtempSync(path.join(temporary, prefix));
  const stubEntries = Object.entries(stubs).map(([suffix, file]) => [suffix, path.resolve(root, file)]);
  const stubPlugin = {
    name: 'dom-test-stubs', enforce: 'pre',
    resolveId(source) { return stubEntries.find(([suffix]) => source.endsWith(suffix))?.[1]; },
  };
  const server = await createServer({
    configFile: false, root, cacheDir: path.join(profile, 'vite-cache'), clearScreen: false,
    plugins: [stubPlugin, ...plugins, react()],
    optimizeDeps: { entries: [fixture] },
    server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/.tmp/**', '**/local-data/**'] } },
  });
  try {
    await server.listen();
    const url = `http://127.0.0.1:${server.httpServer.address().port}/${fixture}`;
    const env = { ...process.env, [PROFILE_ENV]: profile, [URL_ENV]: url };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = require('node:child_process').spawn(require('electron'), [testFile], { env, stdio: 'inherit' });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeout);
    process.exitCode = await new Promise((resolve, reject) => {
      child.once('exit', (code, signal) => {
        // 검사가 끝난 뒤의 실패도 까닭을 알 수 있게 남긴다: 시간 초과 / Electron 종료 코드 / 아래의 정리 오류
        if (timedOut) console.error(`[dom-harness] 시간 초과: ${timeout}ms 안에 끝나지 않아 강제로 끝냈다(code ${code}, signal ${signal})`);
        else if (code !== 0) console.error(`[dom-harness] Electron이 실패로 끝났다(code ${code}, signal ${signal})`);
        resolve(code ?? 1);
      });
      child.once('error', reject);
    });
    clearTimeout(timer);
  } finally {
    const cleanup = async (name, run) => {
      try { await run(); } catch (error) { console.error(`[dom-harness] 정리 오류: ${name}`); throw error; }
    };
    await cleanup('Vite 서버 닫기', () => server.close());
    await cleanup('프로필 폴더 지우기', () => fs.rmSync(profile, { recursive: true, force: true }));
  }
}

function runInElectron({ window = {}, load = true }, check) {
  const { app, BrowserWindow } = require('electron');
  const profile = process.env[PROFILE_ENV], url = process.env[URL_ENV];
  app.setPath('userData', profile);
  app.disableHardwareAcceleration();
  // 재생 동작은 그대로 검사하되 PC 스피커로는 소리를 내지 않는다.
  app.on('web-contents-created', (_event, contents) => contents.setAudioMuted(true));
  app.whenReady().then(async () => {
    try {
      let win = null;
      if (load) {
        const { offscreen = false, webPreferences = {}, ...size } = window;
        win = new BrowserWindow({ show: false, ...size,
          webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, ...(offscreen ? { offscreen: true } : {}), ...webPreferences } });
        await win.loadURL(url);
      }
      const result = await check({ win, app, BrowserWindow, profile, url });
      console.log(JSON.stringify(result));
      app.exit(0);
    } catch (error) {
      console.error(error?.stack || String(error));
      app.exit(1);
    }
  });
}

function runDomTest(testFile, options, check) {
  if (process.versions.electron) return runInElectron(options, check);
  serveAndLaunch(testFile, options).catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { runDomTest };
