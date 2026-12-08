// 앱 전용 친구 그룹 화면(DOM) 테스트: 두 계정(앨리스·밥) 그룹 생성·가입·설정 메뉴·양심/자동 인증·⋯ 메뉴·휴식권·친구 카드(펫·펼치기)·벌금 그래프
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
      const timeout = setTimeout(() => child.kill(), 60000);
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

          const tabButton = (label) => document.querySelector('[role="tablist"] [role="tab"][data-tab="' + label + '"]');
          const openTab = async (id) => {
            await wait(() => tabButton(id), 'Tab not found: ' + id);
            tabButton(id).click();
            await wait(() => tabButton(id).getAttribute('aria-selected') === 'true', 'Tab did not open: ' + id);
          };
          const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
          const cardOf = (name) => [...document.querySelectorAll('.fg-fcard')].find((c) => c.querySelector('.fg-name')?.textContent.includes(name));

          // 3. 앨리스로 전환 → 상단 바는 그룹 선택·멤버 수·초대 코드 복사·설정만, 안쪽 탭은 3개
          await switchTo('alice');
          await wait(() => tabButton('friends') && body().includes('멤버 2명'), 'Alice group view not ready');
          const tabLabels = [...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent.trim());
          assert(JSON.stringify(tabLabels) === JSON.stringify(['친구들', '내 계획', '벌금']), 'Unexpected tabs: ' + tabLabels.join(','));
          assert(body().includes('🔗 초대 코드 복사'), 'Copy invite button missing');
          assert(!body().includes('그룹 나가기') && !body().includes('TEST-2345'), 'Settings items must stay inside the closed menu');

          // 3-0) 설정 메뉴: 열면 첫 항목에 포커스, ↓ 이동, Esc로 닫고 설정 버튼으로 포커스 복귀, 바깥 누르면 닫힘
          const settings = document.querySelector('button[aria-label="그룹 설정"]');
          settings.click();
          await wait(() => document.querySelector('[role="menu"]'), 'Settings menu did not open');
          assert(settings.getAttribute('aria-expanded') === 'true', 'Settings aria-expanded not true');
          assert(body().includes('초대 코드 TEST-2345'), 'Invite code not shown in settings menu');
          const menu = document.querySelector('[role="menu"]');
          await wait(() => menu.contains(document.activeElement), 'Menu did not focus its first item');
          assert(document.activeElement.textContent.includes('새 초대 코드 발급'), 'Owner should see rotate first');
          key(document.activeElement, 'ArrowDown');
          assert(document.activeElement.textContent.includes('내 표시 이름 변경'), 'ArrowDown did not move focus');
          key(document.activeElement, 'Escape');
          await wait(() => !document.querySelector('[role="menu"]'), 'Escape did not close the menu');
          assert(document.activeElement === settings, 'Focus did not return to settings button');
          settings.click();
          await wait(() => document.querySelector('[role="menu"]'), 'Settings menu did not reopen');
          document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
          await wait(() => !document.querySelector('[role="menu"]'), 'Outside click did not close the menu');

          // 3-0-1) 재발급은 메뉴 안에서 한 번 더 확인 (window.confirm 없음)
          settings.click();
          await wait(() => document.querySelector('[role="menu"]'), 'Settings menu did not open for rotate');
          clickButton('새 초대 코드 발급');
          await wait(() => body().includes('재발급 확인'), 'Rotate confirm step not shown');
          clickButton('재발급 확인');
          await wait(() => body().includes('새 초대 코드를 발급했어요') && body().includes('NEWC-6789'), 'Rotate did not complete');
          assert(document.querySelector('[role="menu"]'), 'Menu should stay open after rotating so the new code is visible');

          // 3-0-2) 표시 이름 변경: 설정 메뉴 → 입력 폼 → 저장
          clickButton('내 표시 이름 변경');
          await wait(() => document.querySelector('#fg-my-name'), 'Profile form did not open');
          assert(!document.querySelector('[role="menu"]'), 'Menu should close when the profile form opens');
          setInput(document.querySelector('#fg-my-name'), '앨리스2');
          await tick();
          clickButton('저장', true);
          await wait(() => body().includes('표시 이름을 바꿨어요') && cardOf('앨리스2'), 'Display name did not change');

          // 3-0-3) 나가기는 확인 단계까지만 열었다가 취소
          settings.click();
          await wait(() => document.querySelector('[role="menu"]'), 'Settings menu did not open for leave');
          clickButton('그룹 나가기');
          await wait(() => body().includes('탈퇴 확인'), 'Leave confirm step not shown');
          clickButton('취소', true);
          await wait(() => body().includes('그룹 나가기') && !body().includes('탈퇴 확인'), 'Leave cancel did not restore the menu');
          key(document.querySelector('[role="menu"]'), 'Escape');
          await wait(() => !document.querySelector('[role="menu"]'), 'Menu did not close');

          // 3-1) 내 계획: 양심 계획 등록 및 버튼 인증·인증 취소
          await openTab('my');
          await wait(() => body().includes('＋ 계획 등록'), 'My plans view did not open');
          clickButton('＋ 계획 등록', true);
          await wait(() => document.querySelector('input[aria-label="계획 내용"]'), 'Add form did not open');
          // 새 계획은 '하루 계획에 고정'이 켜진 채(오전) 시작한다
          assert(document.querySelector('.fg-addform [aria-label="하루 계획 칸"] button[aria-pressed="true"]')?.textContent === '오전',
            'New plans should start pinned to the 오전 slot');
          setInput(document.querySelector('input[aria-label="계획 내용"]'), '영단어 50개');
          await tick();
          clickButton('등록', true);
          await wait(() => body().includes('영단어 50개'), 'Manual plan did not appear');
          const planRow = (name) => [...document.querySelectorAll('.fg-plan')].find((li) => li.textContent.includes(name));
          const rowButton = (name, text) => [...planRow(name).querySelectorAll('button')].find((b) => b.textContent.trim() === text);
          rowButton('영단어 50개', '인증').click();
          await wait(() => planRow('영단어 50개').textContent.includes('✅') && rowButton('영단어 50개', '인증 취소'), 'Manual check-in failed');
          rowButton('영단어 50개', '인증 취소').click();
          await wait(() => planRow('영단어 50개').textContent.includes('⬜'), 'Check-in cancel failed');
          rowButton('영단어 50개', '인증').click();
          await wait(() => planRow('영단어 50개').textContent.includes('✅'), 'Manual re-check-in failed');

          // 3-1-0) 하루 계획 고정: 그룹 탭 인증이 하루 계획에 완료로 보이고, 하루 계획에서 체크·해제하면 그룹 인증도 같이 바뀐다
          const dayItem = (name) => [...document.querySelectorAll('#fg-today-plan .today-group-item')].find((li) => li.textContent.includes(name));
          const dayBox = (name) => dayItem(name)?.querySelector('input[type="checkbox"]');
          const laneOf = (name) => dayItem(name)?.closest('.today-lane')?.getAttribute('aria-label');
          await wait(() => dayBox('영단어 50개')?.checked && laneOf('영단어 50개') === '오전 할 일', 'Group check-in should show as done in the 오전 lane');
          assert(dayItem('영단어 50개').textContent.includes('빡공 스터디'), 'Day plan row should show the group name');
          dayBox('영단어 50개').click();
          await wait(() => !dayBox('영단어 50개')?.checked && !dayBox('영단어 50개').disabled && rowButton('영단어 50개', '인증'), 'Unchecking in the day plan should cancel the group check-in');
          dayBox('영단어 50개').click();
          await wait(() => dayBox('영단어 50개')?.checked && rowButton('영단어 50개', '인증 취소'), 'Checking in the day plan should check in the group plan');
          planRow('영단어 50개').querySelector('button[aria-label$="더보기"]').click();
          await wait(() => planRow('영단어 50개').querySelector('[role="menu"]'), 'Plan menu did not open (slot)');
          clickButton('하루 계획 칸', true);
          const slotGroup = () => planRow('영단어 50개').querySelector('[aria-label="하루 계획 칸"]');
          await wait(() => slotGroup(), 'Slot editor did not open');
          [...slotGroup().querySelectorAll('button')].find((b) => b.textContent === '저녁').click();
          await wait(() => laneOf('영단어 50개') === '저녁 할 일', 'Changing the slot should move the plan to the 저녁 lane');
          planRow('영단어 50개').querySelector('.fg-confirm input[type="checkbox"]').click();
          await wait(() => !dayItem('영단어 50개') && !slotGroup() && !planRow('영단어 50개').querySelector('.fg-confirm input[type="checkbox"]').disabled, 'Unpinning should remove the plan from the day plan');
          planRow('영단어 50개').querySelector('.fg-confirm input[type="checkbox"]').click();
          await wait(() => laneOf('영단어 50개') === '오전 할 일', 'Pinning again should put the plan back in the 오전 lane');
          [...planRow('영단어 50개').querySelectorAll('.fg-confirm button')].find((b) => b.textContent.trim() === '닫기').click();
          await wait(() => !planRow('영단어 50개').querySelector('.fg-confirm'), 'Slot editor did not close');

          // 3-1-0-1) 시간 관리 상단 줄에도 고정한 그룹 계획이 보이고, 체크·해제가 그룹 인증과 같이 바뀐다
          if (document.querySelector('#fg-reminder').dataset.sameDay === 'true') {
            const reminderBox = () => document.querySelector('#fg-reminder input[aria-label="영단어 50개 그룹 인증"]');
            await wait(() => reminderBox()?.checked && !reminderBox().disabled, 'Pinned group plan should show checked in the reminder line');
            reminderBox().click();
            await wait(() => !reminderBox().checked && !reminderBox().disabled && rowButton('영단어 50개', '인증') && !dayBox('영단어 50개').checked,
              'Unchecking in the reminder line should cancel the group check-in');
            reminderBox().click();
            await wait(() => reminderBox().checked && rowButton('영단어 50개', '인증 취소') && dayBox('영단어 50개').checked,
              'Checking in the reminder line should check in the group plan');
          }

          // 3-1-1) ⋯ 메뉴: 이름 수정, 계획 종료는 확인 단계 후 취소
          const more = () => planRow('영단어').querySelector('button[aria-label$="더보기"]');
          more().click();
          await wait(() => planRow('영단어').querySelector('[role="menu"]'), 'Plan menu did not open');
          clickButton('이름 수정');
          await wait(() => document.querySelector('input[aria-label="새 이름"]'), 'Rename form did not open');
          setInput(document.querySelector('input[aria-label="새 이름"]'), '영단어 60개');
          await tick();
          clickButton('저장', true);
          await wait(() => body().includes('영단어 60개') && !document.querySelector('input[aria-label="새 이름"]'), 'Rename failed');
          more().click();
          await wait(() => planRow('영단어').querySelector('[role="menu"]'), 'Plan menu did not reopen');
          clickButton('계획 종료');
          await wait(() => body().includes('종료 확인'), 'Delete confirm step not shown');
          [...planRow('영단어').querySelectorAll('button')].find((b) => b.textContent.trim() === '취소').click();
          await wait(() => !body().includes('종료 확인') && planRow('영단어 60개'), 'Delete cancel failed');

          // 3-1-2) 제한 계획은 매일·주간·월간에서만 고를 수 있다
          clickButton('＋ 계획 등록', true);
          await wait(() => document.querySelector('input[aria-label="계획 내용"]'), 'Add form did not open (limit)');
          const kindButton = (label) => [...document.querySelectorAll('[aria-label="계획 종류"] button')].find((b) => b.textContent.trim() === label);
          assert(body().includes('제한 계획 (N회를 넘기면 벌금)'), 'Limit option missing for 매일');
          kindButton('요일').click();
          await wait(() => !body().includes('제한 계획 (N회를 넘기면 벌금)') && document.querySelector('[aria-label="요일"]'), 'Limit option should hide for 요일');
          kindButton('목표').click();
          await wait(() => document.querySelector('input[type="date"]'), 'Deadline input missing for 목표');
          kindButton('N일마다').click();
          await wait(() => document.querySelector('input[type="number"][max="365"]'), 'Interval input missing');
          clickButton('닫기', true);
          await wait(() => !document.querySelector('input[aria-label="계획 내용"]'), 'Add form did not close');

          // 3-2) 학습 기록 연동 자동 인증 계획 등록 (최소 1분 입력 가능 + 알고리즘 1분 → 75분 학습 블록 추가 시 자동 인증!)
          clickButton('＋ 계획 등록', true);
          await wait(() => document.querySelector('input[aria-label="계획 내용"]'), 'Second add form did not open');
          setInput(document.querySelector('input[aria-label="계획 내용"]'), '알고리즘 1분');
          clickButton('⏱ 학습 기록 자동');
          await wait(() => document.querySelector('select[aria-label="연동할 학습 활동"]'), 'Study mode fields did not open');
          setInput(document.querySelector('select[aria-label="연동할 학습 활동"]'), 'act-algo');
          setInput(document.querySelector('input[type="number"][min="1"][max="1440"]'), '1');
          await tick();
          clickButton('등록', true);
          await wait(() => body().includes('알고리즘 1분') && body().includes('0/1분'), 'Auto study plan (1 min) not rendered');
          window.__fgTest.addStudyBlock(75);
          await wait(() => body().includes('자동 인증됨 (75분)'), 'Auto check-in did not trigger from study block');
          assert(!dayItem('알고리즘 1분'), 'Study (auto) plans must not be pinned to the day plan');

          // 3-3) 휴식권: 확인 단계 → 사용 → 취소
          clickButton('오늘 휴식하기');
          await wait(() => body().includes('휴식 확정'), 'Rest confirm step not shown');
          clickButton('휴식 확정');
          await wait(() => body().includes('휴식 중이에요') && body().includes('휴식 취소'), 'Rest was not taken');
          clickButton('휴식 취소');
          await wait(() => body().includes('오늘 휴식하기'), 'Rest cancel failed');

          // 4. 친구들(D안): 앨리스가 펫(부엉이 3단계)을 켜고 지난 기록(어제 90분·사흘 전 30분)과 함께 학습 타이머 시작
          //    → 밥 화면: 상단 오늘 누적 막대, 카드에 펫·공부 중·최근 7일 막대·계획별 인증 표시
          window.__fgTest.setPet('alice', { type: 'owl', stage: 3 });
          window.__fgTest.setPastMinutes('alice', { 1: 90, 3: 30 });
          await tick();
          const stopTimer = window.__fgTest.startStudyTimer('alice-uid', '알고리즘');
          await tick();
          await tick();
          await switchTo('bob');
          await wait(() => tabButton('friends')?.getAttribute('aria-selected') === 'true', 'Bob friends tab not default');
          await wait(() => body().includes('1명 공부 중') && body().includes('알고리즘'), 'Live study status not visible to Bob');
          await wait(() => cardOf('앨리스2')?.querySelector('.fg-face .pet-art svg'), 'Alice pet art not shown to Bob');
          const aliceCard = cardOf('앨리스2');
          assert(aliceCard.querySelector('.fg-face').title === '부엉이 · 학자 부엉이', 'Alice pet title should omit stage number: ' + aliceCard.querySelector('.fg-face').title);
          assert(!aliceCard.textContent.includes('3단계') && !aliceCard.querySelector('.fg-steps, .fg-segs'), 'Pet stage text/dots should be gone');
          assert(aliceCard.classList.contains('is-live'), 'Studying card not highlighted');
          assert(!aliceCard.querySelector('.fg-wake'), 'Studying friend should have no wake button');
          // 숨은 개발자 모드(이 기기 저장)를 켜면 공부 중인 친구도 깨울 수 있고 배지가 보인다. 끄면 원래대로.
          const setDevMode = (on) => {
            if (on) localStorage.setItem('planer:dev-mode', 'true'); else localStorage.removeItem('planer:dev-mode');
            window.dispatchEvent(new Event('planer:dev-mode'));
          };
          setDevMode(true);
          await wait(() => cardOf('앨리스2').querySelector('.fg-wake')?.textContent === '⏰ 깨우기' && body().includes('🛠 개발자 모드'), 'Dev mode should allow waking a studying friend');
          setDevMode(false);
          await wait(() => !cardOf('앨리스2').querySelector('.fg-wake') && !body().includes('🛠 개발자 모드'), 'Dev mode off should hide the studying wake button');
          // 계획별 인증 표시 2개(✅✅)와 '오늘 인증 끝' 배지, 'n/m' 숫자는 없음
          const marks = [...aliceCard.querySelectorAll('.fg-marks > span')].map((s) => s.textContent);
          assert(marks.length === 2 && marks.every((m) => m === '✅'), 'Per-plan marks wrong: ' + marks.join(','));
          assert(aliceCard.querySelector('.fg-badge')?.textContent === '오늘 인증 끝', 'All-done badge missing');
          assert(!/인증 \\d+\\/\\d+/.test(aliceCard.textContent), 'Check-in count text should be gone');
          // 최근 7일: 사흘 전 30분 · 어제 90분 · 오늘 75분 = 3시간 15분(타이머 몇 초 포함), 막대는 날짜 칸에 맞게
          await wait(() => /합계 3시간 1[56]분/.test(aliceCard.querySelector('.fg-week-h')?.textContent || ''), 'Week sum wrong: ' + aliceCard.querySelector('.fg-week')?.textContent);
          const bars = () => [...cardOf('앨리스2').querySelectorAll('.fg-bars i')];
          assert(bars().length === 7, 'Week bars count');
          const h = (i) => parseFloat(bars()[i].style.height);
          assert(h(5) > h(3) && h(3) > h(4) && h(4) === 2, 'Week bars not on their days: ' + bars().map((b) => b.style.height).join(','));
          assert(bars()[5].title.includes('1시간 30분'), 'Yesterday bar tooltip wrong: ' + bars()[5].title);
          assert(cardOf('앨리스2').querySelector('.fg-days .is-today')?.textContent === '오늘', 'Today label missing');
          // 상단: 오늘 그룹 누적을 친구별로 나눈 막대(공부 기록이 있는 앨리스만)
          //    밥 자신의 presence는 1.5초 디바운스 뒤에 써지므로 기다린다(하네스는 오늘 학습 75분을 계정끼리 공유).
          const bobCard = () => cardOf('밥');
          assert(bobCard().querySelector('.fg-face-initial')?.textContent === '밥', 'Pet-off member should show initial');
          await wait(() => bobCard().textContent.includes('계획 없음') && bobCard().querySelector('.fg-week-h'), 'Bob card week/plan wrong: ' + bobCard().textContent);
          const stack = [...document.querySelectorAll('.fg-stack i')];
          const aliceShare = stack.find((i) => i.textContent.startsWith('앨리스2 '));
          assert(stack.length === 2 && /^앨리스2 [12]:\\d\\d$/.test(aliceShare?.textContent || '') && /\\(\\d+%\\)/.test(aliceShare.title), 'Group stack wrong: ' + stack.map((i) => i.textContent + '/' + i.title).join('|'));
          assert(stack[0] === aliceShare, 'Stack should be ordered by today minutes');
          assert(body().includes('그룹 누적'), 'Group total missing');
          stopTimer();

          // 4-0) 이전 버전 친구(recentMinutes 없음)는 안내, 어제 마지막으로 쓴 친구는 어제 칸에 놓인다
          window.__fgTest.patchPresence('bob-uid', { recentMinutes: undefined });
          await wait(() => cardOf('밥').textContent.includes('이전 버전을 쓰고 있어서') && cardOf('밥').textContent.includes('지난 기록이 아직 없어요'), 'Legacy friend notice missing');
          const yesterdayDate = new Date(Date.now() + 9 * 3600e3 - 5 * 3600e3 - 86400e3).toISOString().slice(0, 10);
          window.__fgTest.patchPresence('alice-uid', { baseDate: yesterdayDate, studying: false, sessionStartedAt: null, recentMinutes: [0, 0, 0, 0, 0, 0, 40], todayBaseMinutes: 40 });
          await wait(() => /합계 40분/.test(cardOf('앨리스2')?.querySelector('.fg-week-h')?.textContent || ''), 'Shifted week not shown');
          assert(bars()[5].title.includes('40분') && h(6) === 2, 'Yesterday value slid into today: ' + bars().map((b) => b.title).join('|'));
          // 넓은 창은 인원 수만큼 칸(2명 → 2칸), 좁은 창은 한 칸
          const grid = document.querySelector('.fg-grid');
          const colCount = () => getComputedStyle(grid).gridTemplateColumns.split(' ').length;
          const friendsView = document.querySelector('.fg-friends');
          friendsView.style.width = '1160px';
          await wait(() => colCount() === 2, 'Wide grid should have 2 columns: ' + colCount());
          friendsView.style.width = '420px';
          await wait(() => colCount() === 1, 'Narrow grid should have 1 column: ' + colCount());
          friendsView.style.width = '';

          // 4-1) 카드를 누르면 오늘/어제 계획 목록이 펼쳐진다
          const opener = aliceCard.querySelector('button.fg-open');
          assert(opener.getAttribute('aria-expanded') === 'false', 'Card should start collapsed');
          opener.click();
          await wait(() => opener.getAttribute('aria-expanded') === 'true' && aliceCard.textContent.includes('영단어 60개'), 'Card did not expand with plans');
          assert(aliceCard.textContent.includes('자동 75분'), 'Auto minutes not shown in card detail');
          [...aliceCard.querySelectorAll('.fg-detail button')].find((b) => b.textContent.includes('어제')).click();
          await wait(() => aliceCard.querySelector('.fg-detail button[aria-pressed="true"]')?.textContent.includes('어제'), 'Yesterday toggle failed');
          opener.click();
          await wait(() => opener.getAttribute('aria-expanded') === 'false', 'Card did not collapse');

          // 4-2) 펫을 끄면 이름 첫 글자로 바뀐다 (타이머가 돌지 않을 때도 반영)
          await switchTo('alice');
          window.__fgTest.setPet('alice', null);
          await new Promise((r) => setTimeout(r, 2000)); // 타이머가 없을 때는 1.5초 뒤에 한 번 쓴다
          await switchTo('bob');
          await wait(() => cardOf('앨리스2')?.querySelector('.fg-face-initial'), 'Pet-off change not reflected without a running timer');

          // 5. 벌금 탭: 기록이 없으면 0원과 안내 → 미인증 시드 → 그룹·멤버 누적 그래프와 접어 둔 발생 내역
          await switchTo('alice');
          await openTab('ledger');
          const totalText = () => document.querySelector('.fg-total strong')?.textContent || '';
          await wait(() => totalText() === '0원' && body().includes('아직 벌금 기록이 없어요.'), 'Empty fine state not shown: ' + totalText());
          window.__fgTest.seedMissedPlanForAlice();
          // 그제 시작한 계획이라 정산된 날이 시각에 따라 1~2일 → 3,000원 또는 6,000원
          await wait(() => /^[36],000원$/.test(totalText()), 'Settled fine not shown: ' + totalText());
          await wait(() => document.querySelector('.fg-chart svg'), 'Fine chart not drawn');
          const fineText = totalText();
          ['내 남은 벌금', '납부', '확인 대기', '남은 벌금'].forEach((t) => assert(!body().includes(t), 'Payment UI still shown: ' + t));
          assert(!tabButton('ledger').querySelector('i'), 'Ledger tab badge should be gone');
          // 넓은 창: 선 끝 이름표(그룹·앨리스2·밥). 누르면 그 선만 진해지고 다시 누르면 풀린다.
          const picks = () => [...document.querySelectorAll('.fg-chart .fg-pick')];
          await wait(() => picks().length === 3, 'Line-end labels missing: ' + picks().length);
          const alicePick = picks().find((g) => g.getAttribute('aria-label').startsWith('앨리스2 '));
          assert(alicePick && alicePick.getAttribute('aria-label').includes(fineText), 'Alice label amount wrong');
          assert(picks().some((g) => g.getAttribute('aria-label').startsWith('밥 0원')), 'Zero-fine member label missing');
          alicePick.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await wait(() => alicePick.getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.fg-chart .fg-s.is-dim').length > 0, 'Focus on a line failed');
          alicePick.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await wait(() => !document.querySelector('.fg-chart .fg-s.is-dim'), 'Focus did not clear');
          // 키보드로 날짜를 옮기면 그날까지의 금액 툴팁
          const plot = document.querySelector('.fg-chart .fg-plot');
          // 숨긴 창에서는 focus()가 포커스 이벤트를 보내지 않아 직접 보낸다.
          plot.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
          await wait(() => document.querySelector('.fg-tip')?.textContent.includes('까지'), 'Tooltip did not open on focus');
          assert(document.querySelector('.fg-tip').textContent.includes(fineText), 'Tooltip total wrong');
          key(plot, 'ArrowLeft');
          await tick();
          plot.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
          await wait(() => !document.querySelector('.fg-tip'), 'Tooltip did not close');
          // 좁은 폭: 이름표 대신 그래프 아래 범례
          const fines = document.querySelector('.fg-fines');
          fines.style.width = '360px';
          await wait(() => document.querySelectorAll('.fg-legend button').length === 3 && picks().length === 0, 'Narrow legend not shown');
          fines.style.width = '';
          await wait(() => picks().length === 3, 'Wide labels did not come back');
          // 접어 둔 벌금 발생 내역: 날짜·사람·금액·사유
          const log = document.querySelector('details.fg-log');
          assert(/벌금 발생 내역 [12]건/.test(log.querySelector('summary').textContent), 'Log summary wrong: ' + log.querySelector('summary').textContent);
          log.querySelector('summary').click();
          await wait(() => log.querySelector('li'), 'Fine log did not open');
          const row = log.querySelector('li').textContent;
          assert(row.includes('앨리스2') && row.includes('+3,000원') && row.includes('미인증테스트'), 'Fine log row wrong: ' + row);
          // 5-1. 모임 통장: 벌금 | 모임 통장 전환 → 통장 시작 → 지출 적기·고치기·지우기 → 잔액 = 시작 + 회비 + 벌금 − 지출
          const segBtn = (id) => document.querySelector('.fg-seg [data-ledger="' + id + '"]');
          assert(segBtn('fines')?.getAttribute('aria-pressed') === 'true', 'Fines should be the default ledger view');
          segBtn('fund').click();
          await wait(() => body().includes('모임 통장을 시작해 볼까요?'), 'Fund empty state not shown');
          assert(!document.querySelector('.fg-chart'), 'Fine chart should hide in fund view');
          const fundBtn = (text) => [...document.querySelectorAll('.fg-fund button')].find((b) => b.textContent.trim() === text);
          fundBtn('통장 시작하기').click();
          const fundForm = () => document.querySelector('form.fg-fund-form');
          await wait(() => fundForm(), 'Fund settings form missing');
          const todayKst = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
          const startDate = new Date(Date.now() + 4 * 3600e3 - 3 * 86400e3).toISOString().slice(0, 8) + '01';
          const deposits = startDate.slice(0, 7) === todayKst.slice(0, 7) ? 1 : 2;
          const [startInput, startAmountInput, feeInput] = fundForm().querySelectorAll('input');
          assert(feeInput.value === '50,000', 'Default fee should be 50,000: ' + feeInput.value);
          setInput(startInput, startDate);
          setInput(startAmountInput, '10,000');
          fundForm().querySelector('button[type="submit"]').click();
          const balanceText = () => document.querySelector('.fg-fund .fg-total strong')?.textContent || '';
          const fineWon = Number(fineText.replace(/[^0-9]/g, ''));
          const expectBalance = (expense) => (10000 + 50000 * 2 * deposits + fineWon - expense).toLocaleString('ko-KR') + '원';
          await wait(() => balanceText() === expectBalance(0), 'Fund balance wrong: ' + balanceText() + ' vs ' + expectBalance(0));
          assert(!body().includes('회비 매월 1일'), 'Fee summary should be removed');
          const fundRows = () => [...document.querySelectorAll('.fg-fund-log li')].map((li) => li.textContent);
          assert(fundRows().some((t) => t.includes('회비 50,000 × 2명') && t.includes('+100,000')), 'Fee row missing: ' + fundRows().join(' | '));
          assert(fundRows().some((t) => t.includes('확정 벌금')), 'Fine row missing: ' + fundRows().join(' | '));
          // 지출 적기
          fundBtn('＋ 지출 적기').click();
          await wait(() => fundForm()?.getAttribute('aria-label') === '지출 적기', 'Expense form missing');
          const [, amountInput, memoInput] = fundForm().querySelectorAll('input');
          setInput(amountInput, '7,000');
          setInput(memoInput, '치킨');
          fundForm().querySelector('button[type="submit"]').click();
          await wait(() => balanceText() === expectBalance(7000), 'Expense not subtracted: ' + balanceText());
          assert(fundRows()[0].includes('치킨') && !fundRows()[0].includes('적음') && fundRows()[0].includes('−7,000'), 'Expense row wrong: ' + fundRows()[0]);
          assert(document.querySelector('.fg-fund-graph'), 'Balance graph missing');
          assert(!document.querySelector('.fg-fund-log button[aria-label="치킨 고치기"]'), 'Edit buttons should hide until pen is pressed');
          // 밥이 고치면 '밥 고침'이 붙는다
          await switchTo('bob');
          await openTab('ledger');
          segBtn('fund').click();
          await wait(() => balanceText() === expectBalance(7000), 'Bob sees a different balance: ' + balanceText());
          document.querySelector('.fg-fund-pen').click();
          await wait(() => document.querySelector('.fg-fund-log button[aria-label="치킨 고치기"]'), 'Pen did not show edit buttons');
          document.querySelector('.fg-fund-log button[aria-label="치킨 고치기"]').click();
          await wait(() => fundForm()?.getAttribute('aria-label') === '지출 고치기', 'Edit form missing');
          setInput(fundForm().querySelectorAll('input')[1], '8000');
          fundForm().querySelector('button[type="submit"]').click();
          await wait(() => balanceText() === expectBalance(8000), 'Expense edit not applied: ' + balanceText());
          // 지우기는 한 번 더 확인한다
          document.querySelector('.fg-fund-log button[aria-label="치킨 지우기"]').click();
          await wait(() => fundBtn('지우기 확인'), 'Delete confirm missing');
          fundBtn('지우기 확인').click();
          await wait(() => balanceText() === expectBalance(0) && !body().includes('치킨'), 'Expense delete failed: ' + balanceText());
          // 같은 버튼에서 '수입'을 고르면 잔액에 더한다(이자 등)
          fundBtn('＋ 지출 적기').click();
          await wait(() => fundForm()?.getAttribute('aria-label') === '지출 적기', 'Entry form missing');
          [...fundForm().querySelectorAll('.fg-seg button')].find((b) => b.textContent === '수입').click();
          await wait(() => fundForm()?.getAttribute('aria-label') === '수입 적기', 'Income type not selected');
          setInput(fundForm().querySelectorAll('input')[1], '1,234');
          setInput(fundForm().querySelectorAll('input')[2], '이자');
          fundForm().querySelector('button[type="submit"]').click();
          await wait(() => balanceText() === expectBalance(-1234), 'Income not added: ' + balanceText());
          assert(fundRows()[0].includes('수입') && fundRows()[0].includes('이자') && fundRows()[0].includes('+1,234'), 'Income row wrong: ' + fundRows()[0]);
          document.querySelector('.fg-fund-log button[aria-label="이자 지우기"]').click();
          await wait(() => fundBtn('지우기 확인'), 'Income delete confirm missing');
          fundBtn('지우기 확인').click();
          await wait(() => balanceText() === expectBalance(0), 'Income delete failed: ' + balanceText());
          segBtn('fines').click();
          await wait(() => document.querySelector('.fg-chart svg'), 'Fine chart did not come back');
          // 5-2. 벌금 고치기·지우기: 밥이 앨리스 벌금 한 건을 5,000원으로 고치면 누적·그래프에 바로 반영되고 앨리스에게도 보인다
          const openLog = async () => {
            const box = document.querySelector('details.fg-log');
            if (!box.open) box.querySelector('summary').click();
            await wait(() => box.querySelector('li[data-fine]'), 'Fine log did not open');
            return box;
          };
          const firstFine = (box) => box.querySelector('li[data-fine]');
          let fineLog = await openLog();
          const fineId = firstFine(fineLog).getAttribute('data-fine');
          const fineCount = fineLog.querySelectorAll('li[data-fine]').length;
          const fineRow = () => document.querySelector('details.fg-log li[data-fine="' + fineId + '"]');
          fineRow().querySelector('button[aria-label$="벌금 고치기"]').click();
          await wait(() => fineRow().querySelector('form.fg-fine-edit input'), 'Fine edit form missing');
          const fineInput = fineRow().querySelector('form.fg-fine-edit input');
          assert(fineInput.value === '3,000', 'Fine edit should start from the current amount: ' + fineInput.value);
          setInput(fineInput, '0');
          await tick();
          assert(fineRow().querySelector('button[type="submit"]').disabled && fineRow().textContent.includes('지우기를 눌러'), 'Zero amount should be refused');
          setInput(fineInput, '5,000');
          fineRow().querySelector('button[type="submit"]').click();
          const wonText = (n) => n.toLocaleString('ko-KR') + '원';
          await wait(() => totalText() === wonText(fineWon + 2000), 'Fine edit not reflected: ' + totalText());
          await wait(() => fineRow() && !fineRow().querySelector('form') && fineRow().textContent.includes('+5,000원') && fineRow().textContent.includes('수정됨'), 'Edited fine row wrong');
          assert(picks().find((g) => g.getAttribute('aria-label').startsWith('앨리스2 ')).getAttribute('aria-label').includes(wonText(fineWon + 2000)), 'Chart label not updated after edit');
          await switchTo('alice');
          await openTab('ledger');
          if (segBtn('fines')?.getAttribute('aria-pressed') !== 'true') segBtn('fines').click();
          await wait(() => totalText() === wonText(fineWon + 2000), 'Fine edit not synced to Alice: ' + totalText());
          // 앨리스가 지운다: 한 번 더 확인 → 내역에서 빠지고 누적에서 빠진다
          fineLog = await openLog();
          fineRow().querySelector('button[aria-label$="벌금 지우기"]').click();
          await wait(() => [...fineRow().querySelectorAll('button')].some((b) => b.textContent === '지우기 확인'), 'Fine delete confirm missing');
          [...fineRow().querySelectorAll('button')].find((b) => b.textContent === '지우기 확인').click();
          await wait(() => totalText() === wonText(fineWon - 3000) && !fineRow(), 'Fine delete not reflected: ' + totalText());
          assert(fineLog.querySelector('summary').textContent.includes('벌금 발생 내역 ' + (fineCount - 1) + '건'), 'Fine log count not updated');

          // 친구들 카드에 미납 표시가 없다
          await openTab('friends');
          await wait(() => cardOf('앨리스2'), 'Friend card missing');
          assert(!body().includes('미납'), 'Unpaid badge still shown on friends cards');

          // 6. 깨우기: 앨리스(펫 고양이 2단계)가 밥을 깨운다 → 밥 앱에 알림 한 번 → 앨리스 화면에 '전달됨'
          window.__fgTest.setPet('alice', { type: 'cat', stage: 2 });
          await tick();
          assert(!cardOf('앨리스2').querySelector('.fg-wake'), 'My own card should have no wake button');
          const wakeBtn = () => cardOf('밥').querySelector('.fg-wake');
          await wait(() => wakeBtn()?.textContent === '⏰ 깨우기', 'Wake button missing on Bob card');
          wakeBtn().click();
          await wait(() => cardOf('밥').querySelector('.fg-compose input'), 'Wake compose box did not open');
          const compose = () => cardOf('밥').querySelector('.fg-compose');
          assert(compose().querySelector('.fg-compose-preview').textContent.includes('⏰ 앨리스2님이 깨웠어요'), 'Default nudge preview wrong: ' + compose().textContent);
          compose().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await wait(() => !compose() && wakeBtn().getAttribute('aria-expanded') === 'false', 'Esc did not close compose');
          wakeBtn().click();
          await wait(() => compose(), 'Wake compose box did not reopen');
          setInput(compose().querySelector('input'), '  일어나   공부하자!  ');
          await wait(() => compose().querySelector('.fg-compose-preview').textContent.includes('⏰ 앨리스2: 일어나 공부하자!'), 'Custom nudge preview wrong: ' + compose().textContent);
          assert(compose().querySelector('input').maxLength === 30, 'Message should be limited to 30 chars');
          compose().querySelector('button[type="submit"]').click();
          await wait(() => !compose() && cardOf('밥').querySelector('.fg-nudge-status')?.textContent.includes('아직 안 봤어요'), 'Sent status not shown');
          assert(/^⏰ \\d\\d:\\d\\d 깨움/.test(cardOf('밥').querySelector('.fg-nudge-status').textContent), 'Sent time missing');
          assert(wakeBtn().disabled && /^⏰ [45]:\\d\\d$/.test(wakeBtn().textContent), 'Cooldown not shown: ' + wakeBtn().textContent);
          // 개발자 모드에서는 대기 없이 바로 다시 보낼 수 있다. 끄면 대기가 다시 보인다.
          setDevMode(true);
          await wait(() => !wakeBtn().disabled && wakeBtn().textContent === '⏰ 깨우기', 'Dev mode should skip the cooldown');
          assert(cardOf('밥').querySelector('.fg-nudge-status')?.textContent.includes('아직 안 봤어요'), 'Sent status should stay in dev mode');
          setDevMode(false);
          await wait(() => wakeBtn().disabled, 'Cooldown should come back when dev mode is off');
          // 지난 날짜에 앨리스에게 온 미확인 깨우기는 띄우지 않는다
          window.__fgTest.putNudge({
            id: 'bob-uid_alice-uid', fromUid: 'bob-uid', toUid: 'alice-uid', fromName: '밥', message: '', petType: null, petStage: null,
            sentDate: yesterdayDate, sentAt: { toMillis: () => Date.now() - 86400e3 }, seenAt: null,
          });
          await tick();
          assert(window.__fgAlerts.length === 0, 'Stale or own-sent nudges should not alert: ' + JSON.stringify(window.__fgAlerts));
          // 밥 앱: 알림 한 줄(왼쪽에 보낸 사람 펫 PNG)을 띄우고 받았다고 표시
          await switchTo('bob');
          await wait(() => window.__fgAlerts.length === 1, 'Bob did not get the nudge alert');
          const alert = window.__fgAlerts[0];
          assert(alert.text === '⏰ 앨리스2: 일어나 공부하자!', 'Alert text wrong: ' + alert.text);
          assert(/^data:image\\/png;base64,/.test(alert.icon || ''), 'Alert icon should be the sender pet PNG');
          assert(/^[A-Za-z0-9_-]+$/.test(alert.id), 'Alert id wrong: ' + alert.id);
          await switchTo('alice');
          await wait(() => cardOf('밥')?.querySelector('.fg-nudge-status')?.textContent.includes('✓ 전달됨'), 'Delivered status not shown');
          await switchTo('bob');
          await tick();
          assert(window.__fgAlerts.length === 1, 'Seen nudge should not alert again');
          // 밥 → 앨리스 깨우기는 바로 보낼 수 있다(쌍마다 따로). 펫을 끈 밥의 알림은 그림 없이 기본 문구
          await openTab('friends');
          const aliceWake = () => cardOf('앨리스2')?.querySelector('.fg-wake');
          await wait(() => aliceWake() && !aliceWake().disabled, 'Bob cannot wake Alice');
          aliceWake().click();
          await wait(() => cardOf('앨리스2').querySelector('.fg-compose'), 'Bob compose did not open');
          cardOf('앨리스2').querySelector('.fg-compose button[type="submit"]').click();
          await switchTo('alice');
          await wait(() => window.__fgAlerts.length === 2, 'Alice did not get Bob nudge');
          assert(window.__fgAlerts[1].text === '⏰ 밥님이 깨웠어요' && window.__fgAlerts[1].icon == null, 'Pet-off default alert wrong: ' + JSON.stringify(window.__fgAlerts[1]));

          return {
            groupCreatedAndJoined: true,
            settingsMenuKeyboard: true,
            manualCheckIn: true,
            planMenu: true,
            autoStudyCheckIn: true,
            restPass: true,
            liveStudyStatusVisible: true,
            memberPetVisible: true,
            cardExpand: true,
            fineChart: true,
            groupFund: true,
            wakeFriend: true,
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
