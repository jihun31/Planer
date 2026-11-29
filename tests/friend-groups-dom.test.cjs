// 앱 전용 친구 그룹 화면(DOM) 테스트: 두 계정(앨리스·밥) 그룹 생성·가입·양심/자동 인증·벌금·납부 확인·실시간 공부 현황
const fs = require('node:fs');
const path = require('node:path');

if (!process.versions.electron) {
  (async () => {
    const { createServer } = await import('vite');
    const { default: react } = await import('@vitejs/plugin-react');
    const root = path.resolve(__dirname, '..');
    const temporary = path.join(root, '.tmp');
    fs.mkdirSync(temporary, { recursive: true });
    const profile = fs.mkdtempSync(path.join(temporary, 'friend-groups-dom-'));
    const stub = path.join(root, 'tests/fixtures/friend-groups-service-stub.mjs');
    const server = await createServer({
      configFile: false,
      root,
      cacheDir: path.join(profile, 'vite-cache'),
      plugins: [
        {
          name: 'friend-groups-service-stub',
          enforce: 'pre',
          resolveId(source) {
            if (source.endsWith('/features/groups/groupService') || source === './groupService') return stub;
          },
        },
        react(),
      ],
      optimizeDeps: { entries: ['tests/fixtures/friend-groups.html'] },
      server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/.tmp/**', '**/local-data/**'] } },
      clearScreen: false,
    });
    try {
      await server.listen();
      const env = {
        ...process.env,
        PLANER_FG_PROFILE: profile,
        PLANER_FG_URL: `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/friend-groups.html`,
      };
      delete env.ELECTRON_RUN_AS_NODE;
      const child = require('node:child_process').spawn(require('electron'), [__filename], { env, stdio: 'inherit' });
      const timeout = setTimeout(() => child.kill(), 45000);
      process.exitCode = await new Promise((resolve, reject) => {
        child.once('exit', (code) => resolve(code ?? 1));
        child.once('error', reject);
      });
      clearTimeout(timeout);
    } finally {
      await server.close();
      if (path.dirname(profile) === temporary && path.basename(profile).startsWith('friend-groups-dom-')) {
        fs.rmSync(profile, { recursive: true, force: true });
      }
    }
  })().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.env.PLANER_FG_PROFILE);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      show: false,
      webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    try {
      await win.loadURL(process.env.PLANER_FG_URL);
      const result = await win.webContents.executeJavaScript(`(async () => {
        try {
          const assert = (v, m) => { if (!v) throw Error(m); };
          const tick = () => new Promise((r) => setTimeout(r, 60));
          const wait = async (pred, msg = 'UI timed out') => {
            const start = Date.now();
            while (!pred()) {
              if (Date.now() - start > 6000) throw Error(msg);
              await tick();
            }
          };
          const setInput = (el, value) => {
            const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
            Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          };
          const clickButton = (text, exact = false) => {
            const btn = [...document.querySelectorAll('button')].find((b) =>
              exact ? b.textContent.trim() === text : b.textContent.includes(text)
            );
            assert(btn, 'Button not found: ' + text);
            assert(!btn.disabled, 'Button is disabled: ' + text);
            btn.click();
          };
          const body = () => document.body.textContent;
          const switchTo = async (name) => {
            window.__fgTest.switchAccount(name);
            await wait(() => document.querySelector('[data-testid="active-account"]')?.textContent === name, 'Account did not switch to ' + name);
            await tick();
          };

          // 1. 앨리스: 온보딩에서 새 그룹 생성 → 초대 코드 TEST-2345 발급
          await wait(() => body().includes('새 그룹 만들기'), 'Onboarding did not render');
          const groupInput = document.querySelector('input[placeholder*="빡공방"]');
          setInput(groupInput, '빡공 스터디');
          await tick();
          clickButton('그룹 만들고 초대 코드 받기');
          await wait(() => body().includes('TEST-2345'), 'Invite code not shown after group creation');

          // 2. 밥으로 전환 → 초대 코드로 가입
          await switchTo('bob');
          await wait(() => body().includes('초대 코드로 가입하기'), 'Bob onboarding not shown');
          setInput(document.querySelector('input[placeholder="ABCD-2345"]'), 'test-2345');
          await tick();
          clickButton('그룹 가입하기');
          await wait(() => body().includes('멤버 2명'), 'Bob failed to join group');

          // 3. 앨리스로 전환 → 내 계획·인증 탭에서 양심 계획 + 학습 기록 자동 인증 계획 등록
          await switchTo('alice');
          await wait(() => body().includes('내 계획 · 인증'), 'Alice group view not ready');
          clickButton('내 계획 · 인증');
          await wait(() => body().includes('+ 계획 등록'), 'My plans view did not open');

          // 3-1) 양심 계획 등록 및 버튼 인증
          clickButton('+ 계획 등록', true);
          await wait(() => document.querySelector('input[aria-label="계획 내용"]'), 'Add form did not open');
          setInput(document.querySelector('input[aria-label="계획 내용"]'), '영단어 50개');
          await tick();
          clickButton('등록', true);
          await wait(() => body().includes('영단어 50개'), 'Manual plan did not appear');
          const manualRow = [...document.querySelectorAll('.tk-plan')].find((li) => li.textContent.includes('영단어 50개'));
          manualRow.querySelector('button.btn-login').click();
          await wait(() => manualRow.textContent.includes('✅'), 'Manual check-in failed');

          // 3-2) 학습 기록 연동 자동 인증 계획 등록 (최소 1분 입력 가능 + 알고리즘 1분 → 75분 학습 블록 추가 시 자동 인증!)
          clickButton('+ 계획 등록', true);
          await wait(() => document.querySelector('input[aria-label="계획 내용"]'), 'Second add form did not open');
          setInput(document.querySelector('input[aria-label="계획 내용"]'), '알고리즘 1분');
          const studyRadio = [...document.querySelectorAll('input[type="radio"]')][1];
          studyRadio.click();
          await tick();
          setInput(document.querySelector('select[aria-label="연동할 학습 활동"]'), 'act-algo');
          setInput(document.querySelector('input[type="number"][min="1"][max="1440"]'), '1');
          await tick();
          clickButton('등록', true);
          await wait(() => body().includes('알고리즘 1분') && body().includes('0/1분'), 'Auto study plan (1 min) not rendered');
          window.__fgTest.addStudyBlock(75);
          await wait(() => body().includes('자동 인증됨 (75분)'), 'Auto check-in did not trigger from study block');

          // 4. 실시간 공부 현황(열품타): 앨리스가 학습 타이머 시작 → 밥 화면에서 '공부 중' + '알고리즘' 확인
          const stopTimer = window.__fgTest.startStudyTimer('alice-uid', '알고리즘');
          await tick();
          await tick();
          await switchTo('bob');
          await wait(() => body().includes('실시간 공부 현황'), 'Bob study board not ready');
          clickButton('실시간 공부 현황');
          await wait(() => body().includes('1명 공부 중') && body().includes('알고리즘'), 'Live study status not visible to Bob');
          stopTimer();

          // 5. 벌금 장부 & 2자 납부 확인: 앨리스 미인증 시드 → 앨리스 납부 신고(셀프 확인 버튼 없음) → 밥이 확인 → 잔액 0원
          window.__fgTest.seedMissedPlanForAlice();
          await switchTo('alice');
          await wait(() => body().includes('벌금 장부'), 'Ledger tab not found');
          clickButton('벌금 장부');
          await wait(() => body().includes('3,000원'), 'Settled fine not shown in ledger');
          setInput(document.querySelector('input[aria-label="납부 금액"]'), '3000');
          setInput(document.querySelector('input[aria-label="납부 메모"]'), '카카오페이 송금');
          await tick();
          clickButton('납부 신고', true);
          await wait(() => body().includes('친구 확인 대기 중'), 'Pending payment status not shown');
          assert(!body().includes('✓ 납부 확인'), 'Self-confirm button must NOT appear for payer');

          // 밥으로 전환 → 납부 확인 클릭 → 확정됨!
          await switchTo('bob');
          await wait(() => body().includes('벌금 장부'), 'Bob ledger tab not found');
          clickButton('벌금 장부');
          await wait(() => body().includes('✓ 납부 확인'), 'Confirm button not shown for Bob');
          clickButton('✓ 납부 확인');
          await wait(() => body().includes('확인됨 (밥)'), 'Payment confirmation did not complete');

          return {
            groupCreatedAndJoined: true,
            manualCheckIn: true,
            autoStudyCheckIn: true,
            liveStudyStatusVisible: true,
            twoPartyFinePaymentConfirmed: true,
          };
        } catch (error) {
          return { failure: String((error && error.stack) || error) };
        }
      })()`);
      if (result.failure) throw Error(result.failure);
      console.log(JSON.stringify(result));
      app.exit(0);
    } catch (error) {
      console.error(error?.stack || String(error));
      app.exit(1);
    }
  });
}
