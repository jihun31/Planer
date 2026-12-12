// 같이 집중 세션 화면(DOM) 테스트: 두 계정(앨리스·밥)으로 세션 열기·알림(PC 알림·웹 배너)·로비·늦은 합류·
// 자리 비움(잠자는 그림)·불꽃·과목 공개·완주(이모지 연타·채팅 로그, 저절로 닫히지 않음)·'한 번 더'(먼저 누른 사람이 정하고 나머지는 자동 참가)·세션 나가기,
// 기차 테마(터널 지나 역 도착·승차권 도장·완주 승차권)까지 확인한다.
// 시간은 스텁의 shiftFocus로 세션을 앞당겨 흐르게 한다.

const { runDomTest } = require('./helpers/dom-harness.cjs');

runDomTest(__filename, {
  fixture: 'tests/fixtures/friend-groups.html',
  stubs: {
    '/features/groups/groupService': 'tests/fixtures/friend-groups-service-stub.mjs',
    './groupService': 'tests/fixtures/friend-groups-service-stub.mjs',
    './focusSessionService': 'tests/fixtures/focus-session-service-stub.mjs',
  },
  timeout: 150000,
}, async ({ win }) => {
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
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text));
      const click = (text) => {
        const b = button(text);
        assert(b, 'Button not found: ' + text);
        assert(!b.disabled, 'Button is disabled: ' + text);
        b.click();
      };
      const body = () => document.body.textContent;
      const switchTo = async (name) => {
        window.__fgTest.switchAccount(name);
        await wait(() => document.querySelector('[data-testid="active-account"]')?.textContent === name, 'Account did not switch to ' + name);
        await tick();
      };
      const tab = (id) => document.querySelector('[role="tab"][data-tab="' + id + '"]');
      const openFocusTab = async () => {
        await wait(() => tab('focus'), 'Focus tab missing');
        tab('focus').click();
        await wait(() => document.querySelector('.fs'), 'Focus view did not render');
      };
      const seat = (uid) => document.querySelector('.fs-seat[data-uid="' + uid + '"]');
      const statusOf = (uid) => seat(uid)?.querySelector('.fs-status')?.textContent || '';
      const flameScale = () => Number(document.querySelector('.fs-scene').style.getPropertyValue('--fire-scale'));
      const stageNow = () => document.querySelector('.fs-scene').dataset.stage;
      const themeNames = () => [...document.querySelectorAll('.fs-theme')].map((b) => b.querySelector('.fs-theme-name').firstChild.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''));
      const out = {};

      // 0. 그룹: 앨리스가 만들고 밥이 가입
      await wait(() => body().includes('새 그룹 만들기'), 'Onboarding did not render');
      setInput(document.querySelector('input[placeholder*="빡공방"]'), '시험기간 스터디');
      await tick();
      click('그룹 만들고 초대 코드 받기');
      await wait(() => body().includes('TEST-2345'), 'Group not created');
      await switchTo('bob');
      await wait(() => body().includes('초대 코드로 가입하기'), 'Bob onboarding not shown');
      setInput(document.querySelector('input[placeholder="ABCD-2345"]'), 'test-2345');
      await tick();
      click('그룹 가입하기');
      await wait(() => body().includes('멤버 2명'), 'Bob failed to join');
      window.__fgTest.setPet('bob', { type: 'maomao', stage: 2 });

      // 1. 앨리스: 세션 열기 폼 — 테마는 모닥불(기본)·꽃 언덕·기차, 과목 공개 기본 켜짐, 길이 직접 입력 검사, "정각에" 없음
      await switchTo('alice');
      window.__fgTest.setPet('alice', { type: 'cat', stage: 3 });
      await openFocusTab();
      await wait(() => body().includes('같이 집중 세션 열기'), 'Open form missing');
      assert(JSON.stringify(themeNames()) === JSON.stringify(['호숫가 모닥불*', '꽃피는 언덕', '새벽 기차 여행']), 'Themes: ' + themeNames());
      assert(document.querySelector('.fs-switch').getAttribute('aria-checked') === 'true', 'Subject reveal must default to on');
      assert(document.querySelector('[aria-label="친구들에게 알리기"]').getAttribute('aria-checked') === 'true', 'Notify friends must default to on');
      assert(button('세션 열기') && !body().includes('세션 열기 · 친구들에게 알리기'), 'Open button is separate from notify switch');
      const startLabels = [...document.querySelectorAll('[aria-label="시작"] .fs-chip')].map((b) => b.textContent);
      assert(JSON.stringify(startLabels) === JSON.stringify(['지금 바로', '5분 후', '10분 후', '직접 입력']), 'Start choices: ' + startLabels);
      click('직접 입력');
      await wait(() => document.querySelector('input[aria-label="길이(분)"]'), 'Custom length input missing');
      setInput(document.querySelector('input[aria-label="길이(분)"]'), '0');
      await wait(() => body().includes('1분 이상'), 'Length error missing');
      assert(button('세션 열기').disabled, 'Open must be disabled for 0 minutes');
      setInput(document.querySelector('input[aria-label="길이(분)"]'), '30');
      // 시작 "직접 입력"은 시각이 아니라 지금부터 몇 분 뒤(숫자)로 받는다
      document.querySelector('[aria-label="시작"] .fs-chip:last-child').click();
      await wait(() => document.querySelector('input[aria-label="시작까지(분)"]'), 'Start minutes input missing');
      assert(!document.querySelector('input[type="time"]'), 'Start must not ask for a clock time');
      setInput(document.querySelector('input[aria-label="시작까지(분)"]'), '0');
      await wait(() => body().includes('1분 뒤부터'), 'Start minutes error missing');
      assert(button('세션 열기').disabled, 'Open must be disabled for 0 minutes start');
      setInput(document.querySelector('input[aria-label="시작까지(분)"]'), '45');
      await wait(() => body().includes('30분 · 45분 후 시작'), 'Start minutes summary wrong');
      click('5분 후');
      setInput(document.querySelector('.fs-field input[type="text"]'), '벼락치기 클럽');
      await wait(() => body().includes('"벼락치기 클럽" · 30분 · 5분 후 시작'), 'Summary line wrong');
      click('세션 열기');

      // 2. 로비: 카운트다운, 불 꺼짐(불씨), 앨리스는 앉고 밥은 점선 자리, 탭에 빨간 점
      await wait(() => document.querySelector('.fs[data-phase="lobby"]'), 'Lobby did not open');
      assert(document.querySelector('.fs-hud-time small').textContent === '시작까지', 'Lobby countdown label');
      assert(/^0[45]:\\d\\d$/.test(document.querySelector('.fs-hud-time b').textContent), 'Lobby countdown: ' + document.querySelector('.fs-hud-time b').textContent);
      assert(flameScale() === 0, 'Fire must be unlit in lobby');
      assert(statusOf('alice-uid') === '준비 완료' && seat('bob-uid').classList.contains('is-wait') && seat('bob-uid').querySelector('.fs-ghost'), 'Lobby seats wrong');
      assert(tab('focus').querySelector('.fs-live'), 'Live dot missing on focus tab');
      out.lobby = 'ok';

      // 3. 밥(PC 앱): Windows 알림 한 번, 로비 참가 카드. 앨리스는 세션을 취소하고 다시 연다
      await switchTo('bob');
      await wait(() => window.__fgAlerts.some((a) => a.id.startsWith('focus-')), 'Desktop alert not shown');
      const alert = window.__fgAlerts.find((a) => a.id.startsWith('focus-'));
      assert(/^🔥 앨리스님이 '벼락치기 클럽' 같이 집중을 열었어요 · 30분 · \\d\\d:\\d\\d 시작$/.test(alert.text), 'Alert text: ' + alert.text);
      assert(!document.querySelector('.fs-banner'), 'Desktop must not show the web banner');
      await switchTo('alice');
      await openFocusTab();
      click('세션 취소');
      await wait(() => body().includes('같이 집중 세션 열기'), 'Cancel did not return to form');
      setInput(document.querySelector('.fs-field input[type="text"]'), '벼락치기 클럽');
      click('직접 입력');
      await wait(() => document.querySelector('input[aria-label="길이(분)"]'));
      setInput(document.querySelector('input[aria-label="길이(분)"]'), '30');
      click('5분 후');
      await tick();
      click('세션 열기');
      await wait(() => document.querySelector('.fs[data-phase="lobby"]'), 'Second session did not open');

      // 4. 밥(웹앱): 탭 안 배너 → 누르면 "같이 집중" 화면
      window.__fgTest.webMode(true);
      const alertCount = window.__fgAlerts.length;
      await switchTo('bob');
      await wait(() => document.querySelector('.fs-banner'), 'Web banner not shown');
      assert(document.querySelector('.fs-banner').textContent.includes("앨리스님이 '벼락치기 클럽' 같이 집중을 열었어요"), 'Banner text');
      assert(tab('friends').getAttribute('aria-selected') === 'true', 'Bob should start on friends tab');
      click('보러 가기');
      await wait(() => tab('focus').getAttribute('aria-selected') === 'true' && document.querySelector('.fs-join'), 'Banner did not open focus view');
      assert(!document.querySelector('.fs-banner'), 'Banner must close after opening');
      assert(window.__fgAlerts.length === alertCount, 'Web mode must not send desktop alerts');
      window.__fgTest.webMode(false);
      out.alerts = 'ok';

      // 5. 시작 시각이 지나 진행 중 → 밥이 늦게 합류(과목 비공개). 펫이 걸어 들어오고 막대 앞부분은 빗금
      window.__fgTest.shiftFocus(8); // 시작 후 3분
      await wait(() => document.querySelector('.fs[data-phase="live"]') && button('지금 합류하기'), 'Live join card missing');
      const joinSwitch = document.querySelector('.fs-join .fs-switch');
      joinSwitch.click();
      await wait(() => joinSwitch.getAttribute('aria-checked') === 'false', 'Join reveal toggle did not switch off');
      click('지금 합류하기');
      await wait(() => seat('bob-uid'), 'Bob seat missing after join');
      assert(seat('bob-uid').classList.contains('is-enter'), 'Late joiner should walk in');
      assert(seat('bob-uid').querySelector('.fs-miss'), 'Late joiner bar needs hatched part');
      // 펫은 presence(1.5초 디바운스)로 올라온 그림. 쉬는 중에는 0단계(잠자는 그림, 그림 속 z Z)
      await wait(() => seat('bob-uid').querySelector('img')?.src.includes('maomao-0'), 'Away Bob should show sleeping stage 0 art');
      assert(body().includes('학습 타이머를 켜면'), 'Timer hint missing for joined but not studying');
      // 둘 다 쉬는 중: 자리 비움(잠자는 그림, 흐림 없음), 불꽃은 최소 불씨
      assert(statusOf('alice-uid') === '잠깐 쉬는 중' && seat('alice-uid').classList.contains('is-away'), 'Alice should be away');
      const awayFilter = getComputedStyle(seat('bob-uid').querySelector('.pet-art')).filter;
      assert(!awayFilter.includes('blur') && !awayFilter.includes('grayscale'), 'Away pet art must not be dimmed: ' + awayFilter);
      assert(Math.abs(flameScale() - 0.42) < 0.01, 'Flame must stay as ember when nobody focuses: ' + flameScale());

      // 6. 밥이 학습 타이머를 켬 → 집중 중(과목 비공개라 활동명 대신 "중간 합류"), 불꽃 커짐
      window.__fgTest.startStudyTimer('bob-uid');
      await wait(() => statusOf('bob-uid').startsWith('중간 합류 · '), 'Bob should be focusing (subject hidden): ' + statusOf('bob-uid'));
      assert(!statusOf('bob-uid').includes('알고리즘'), 'Hidden subject leaked');
      assert(seat('bob-uid').classList.contains('is-focus'), 'Bob focus seat');
      await wait(() => seat('bob-uid').querySelector('img')?.src.includes('maomao-2'), 'Focusing Bob should show his stage 2 art');
      await wait(() => Math.abs(flameScale() - 0.71) < 0.01, 'Flame should grow to half: ' + flameScale());

      // 7. 앨리스 화면: 밥의 과목은 숨김, 앨리스가 타이머를 켜면 활동명이 보이고 불꽃 최대
      await switchTo('alice');
      await openFocusTab();
      await wait(() => statusOf('bob-uid').includes('분째'), 'Alice should see Bob focusing');
      assert(!statusOf('bob-uid').includes('알고리즘'), 'Bob subject must stay hidden for Alice');
      window.__fgTest.startStudyTimer('alice-uid');
      await wait(() => statusOf('alice-uid').startsWith('알고리즘 · '), 'Alice subject should show: ' + statusOf('alice-uid'));
      await wait(() => flameScale() === 1, 'Flame should be full');
      assert(document.querySelector('.fs-scene.is-campfire .forest') && stageNow() === '0', 'Campfire scene at start');
      window.__fgTest.shiftFocus(14); // 30분 중 17분 남짓
      await wait(() => stageNow() === '2', 'Lanterns should light with time');
      assert(document.querySelector('.fs-measure').textContent.startsWith('랜턴 2/5개'), 'Measure: ' + document.querySelector('.fs-measure').textContent);
      out.live = 'ok';

      // 8. 끝: 완주 화면(펫은 완주 그림), 요약, 서로 한마디 — 이모지 연타·채팅. 쉬는 시간은 없고 저절로 닫히지 않는다
      window.__fgTest.shiftFocus(13.2);
      await wait(() => document.querySelector('.fs[data-phase="done"]'), 'Done screen did not show');
      assert(!body().includes('쉬는 시간'), 'No break period any more');
      assert(document.querySelector('.fs-hud-time b').textContent === '완주!', 'Done label');
      assert(statusOf('alice-uid').startsWith('완주 · ') && document.querySelector('.fs-confetti'), 'Done seats');
      assert(seat('bob-uid').querySelector('img')?.src.includes('maomao-5'), 'Done art should be stage 5');
      assert(stageNow() === '5', 'All lanterns at end');
      const stats = [...document.querySelectorAll('.fs-stat b')].map((b) => b.textContent);
      assert(stats[0] === '2명' && stats[1] === '30분' && stats[3].startsWith('랜턴 5개'), 'Summary: ' + stats);
      // 이모지 연타: 누를 때마다 바로 떠오른다(쿨다운 없음)
      for (let i = 0; i < 5; i += 1) click('🔥');
      await wait(() => [...document.querySelectorAll('.fs-float-emoji')].filter((f) => f.textContent === '🔥').length === 5, 'Every tap should float an emoji');
      // 채팅: 보낸 말이 교체되지 않고 이어 쌓인다
      const chatLines = () => [...document.querySelectorAll('.fs-chat li')].map((li) => li.textContent);
      const say = async (text) => {
        setInput(document.querySelector('input[aria-label="한마디 보내기"]'), text);
        await tick();
        click('보내기');
        await wait(() => document.querySelector('input[aria-label="한마디 보내기"]').value === '', 'Chat input should clear after sending');
      };
      await say('  통계 3장   끝! ');
      await say('다음엔 40분 가자');
      await wait(() => JSON.stringify(chatLines()) === JSON.stringify(['앨리스 통계 3장 끝!', '앨리스 다음엔 40분 가자']), 'Chat log should keep both lines: ' + chatLines());
      window.__fgTest.shiftFocus(60); // 한 시간이 지나도 끝난 세션 화면 그대로
      await new Promise((r) => setTimeout(r, 300));
      assert(document.querySelector('.fs[data-phase="done"]') && chatLines().length === 2, 'Done session must not close by itself');
      out.done = 'ok';

      // 9. '한 번 더': 앨리스가 먼저 누르면 같은 화면에 다음 세션 폼(이름·길이 미리 채움)
      click('👍 한 번 더');
      await wait(() => document.querySelector('form[aria-label="다음 세션 정하기"]'), 'Planner form did not open for the first presser');
      assert(document.querySelector('.fs-field input[type="text"]').value === '벼락치기 클럽', 'Next form keeps the name');
      assert(document.querySelector('input[aria-label="길이(분)"]').value === '30', 'Next form keeps the length');
      // 밥: 앨리스가 정하는 중 → 한 번 더를 누르면 열릴 때 자동 참여
      await switchTo('bob');
      await openFocusTab();
      await wait(() => chatLines().length === 2, 'Bob should see the chat log');
      await new Promise((r) => setTimeout(r, 300));
      assert(!document.querySelector('.fs-float-emoji'), 'Emojis thrown before opening the view must not replay');
      // 앨리스가 연타한 수만큼 밥 화면에도 떠오른다: 30개까지, 장면 곳곳에 고르게
      window.__fgTest.friendEmoji('alice-uid', '👏', 20);
      window.__fgTest.friendEmoji('alice-uid', '👏', 15);
      const claps = () => [...document.querySelectorAll('.fs-float-emoji')].filter((f) => f.textContent === '👏');
      await wait(() => claps().length === 30, 'Friend burst should float 30 at once: ' + claps().length);
      const lefts = claps().map((f) => parseFloat(f.style.left));
      const bottoms = claps().map((f) => parseFloat(f.style.bottom));
      assert(Math.max(...lefts) - Math.min(...lefts) > 70 && Math.max(...bottoms) - Math.min(...bottoms) > 50, 'Burst should spread over the scene');
      assert(new Set(lefts.map((l) => Math.round(l))).size >= 25, 'Burst emojis should not pile up on the same spot');
      await say('수고했어!');
      await wait(() => JSON.stringify(chatLines()) === JSON.stringify(['앨리스 통계 3장 끝!', '앨리스 다음엔 40분 가자', '밥 수고했어!']), 'Bob reply should append: ' + chatLines());
      await wait(() => body().includes('앨리스님이 다음 세션의 길이와 시작 시간을 정하고 있어요'), 'Bob should see Alice is planning');
      assert(!document.querySelector('form[aria-label="다음 세션 정하기"]'), 'Only the first presser plans');
      click('👍 한 번 더');
      await wait(() => body().includes('열리면 자동으로 참여해요') && button('한 번 더 취소'), 'Bob press not shown');
      // 앨리스: 길이 25분·10분 후로 다음 세션을 연다 → 밥은 자동 참가. 기다리지 않고 '바로 시작'
      await switchTo('alice');
      await openFocusTab();
      await wait(() => document.querySelector('form[aria-label="다음 세션 정하기"]'), 'Planner form missing after switch');
      assert(themeNames()[0] === '호숫가 모닥불*', 'Next form keeps the theme: ' + themeNames());
      [...document.querySelectorAll('.fs-theme')][1].click();
      click('25분');
      click('10분 후');
      await tick();
      click('다음 세션 열기');
      await wait(() => document.querySelector('.fs[data-phase="lobby"]') && button('바로 시작'), 'Next session lobby with start-now button missing');
      assert(/^(10:0\\d|09:5\\d)$/.test(document.querySelector('.fs-hud-time b').textContent), 'Lobby countdown: ' + document.querySelector('.fs-hud-time b').textContent);
      click('바로 시작');
      await wait(() => document.querySelector('.fs[data-phase="live"]') && seat('alice-uid'), 'Start-now did not start the session');
      assert(/^2[45]:\\d\\d$/.test(document.querySelector('.fs-hud-time b').textContent), 'Full length should run from start-now: ' + document.querySelector('.fs-hud-time b').textContent);
      assert(document.querySelector('.fs-scene.is-garden .flower-hill') && !document.querySelector('.forest') && document.querySelector('.fs-measure').textContent.startsWith('꽃밭 0/5곳'), 'Garden scene for the next session');
      // 언덕의 풀·꽃밭은 그림 한 장씩(<use>를 그대로 끼우면 채팅 입력이 밀린다). 꽃밭 5곳은 지난 시간에 따라 하나씩 보인다.
      const hill = document.querySelector('.fs-scene.is-garden .flower-hill');
      assert(hill.querySelectorAll('use').length === 0, 'Garden still renders ' + hill.querySelectorAll('use').length + ' <use> shapes');
      const pictures = [...hill.querySelectorAll('image')];
      const fields = pictures.filter((p) => p.classList.contains('milestone'));
      assert(pictures.length === 6 && fields.length === 5, 'Garden pictures: ' + pictures.length + '/' + fields.length);
      assert(fields.every((f, i) => f.getAttribute('style').startsWith('--lit:var(--m' + (i + 1) + ')') && getComputedStyle(f).opacity === '0'), 'Flower fields should be hidden before they bloom');
      for (const picture of pictures) {
        const img = new Image();
        img.src = picture.getAttribute('href');
        await img.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: 300, height: 150 });
        const context = canvas.getContext('2d');
        context.drawImage(img, 0, 0, 300, 150);
        assert(img.naturalWidth === 1200 && context.getImageData(0, 0, 300, 150).data.some((v, i) => i % 4 === 3 && v > 0), 'Garden picture is empty');
      }
      assert(document.querySelector('.fs-hud-title small').textContent.includes('25분') && document.querySelector('.fs-hud-title small').textContent.includes('방장 앨리스'), 'Next session length and host');
      await switchTo('bob');
      await openFocusTab();
      await wait(() => seat('alice-uid') && seat('bob-uid'), 'Bob should auto-join the next session');
      out.again = 'ok';

      // 10. 진행 중 세션 나가기: 확인 → 자리 사라짐, 다시 합류 카드. 나간 세션은 "친구가 열었어요" 알림이 다시 뜨지 않는다
      await switchTo('bob');
      await openFocusTab();
      await wait(() => seat('bob-uid') && button('세션 나가기'), 'Leave button missing');
      const alertsBeforeLeave = window.__fgAlerts.length;
      click('세션 나가기');
      await wait(() => document.querySelector('.fs-leave'), 'Leave confirm missing');
      click('계속 집중하기');
      await wait(() => !document.querySelector('.fs-leave') && seat('bob-uid'), 'Cancel leave should keep the seat');
      click('세션 나가기');
      await wait(() => button('나가기'), 'Leave confirm button missing');
      click('나가기');
      await wait(() => !seat('bob-uid') && button('지금 합류하기'), 'Bob should leave and see the join card');
      await new Promise((r) => setTimeout(r, 600));
      assert(window.__fgAlerts.length === alertsBeforeLeave, 'Leaving must not re-alert the same session');
      click('지금 합류하기');
      await wait(() => seat('bob-uid'), 'Bob should be able to rejoin');
      out.leave = 'ok';

      // 11. 남은 사람이 모두 나가면 세션이 닫힌다: 밥이 한 번 더 나가고, 마지막인 앨리스가 나가면 세션 열기 화면으로
      await wait(() => button('세션 나가기'), 'Leave button missing');
      click('세션 나가기');
      await wait(() => button('나가기'), 'Leave confirm missing');
      click('나가기');
      await wait(() => !seat('bob-uid') && seat('alice-uid'), 'Bob left again, Alice remains');
      assert(document.querySelector('.fs[data-phase="live"]'), 'Session stays while someone remains');
      await switchTo('alice');
      await openFocusTab();
      await wait(() => button('세션 나가기'), 'Leave button missing');
      click('세션 나가기');
      await wait(() => button('나가기'), 'Leave confirm missing');
      click('나가기');
      await wait(() => body().includes('남은 사람이 없어 세션을 닫았어요.') && body().includes('같이 집중 세션 열기'), 'Last leave should close the session');
      await switchTo('bob');
      await openFocusTab();
      await wait(() => body().includes('같이 집중 세션 열기') && !tab('focus').querySelector('.fs-live'), 'Bob should see the session closed');
      out.closeEmpty = 'ok';

      // 12. 기차 테마: 로비(출발역) → 바로 시작 → 시간이 지나면 터널을 지나 역에 도착해 도장 → 완주 승차권
      const slowWait = async (pred, msg) => {
        const start = Date.now();
        while (!pred()) {
          if (Date.now() - start > 20000) throw Error(msg);
          await tick();
        }
      };
      const stamps = () => document.querySelectorAll('.fst-stamp.is-on').length;
      await switchTo('alice');
      await openFocusTab();
      setInput(document.querySelector('.fs-field input[type="text"]'), '기차 여행');
      [...document.querySelectorAll('.fs-theme')][2].click();
      click('25분');
      click('5분 후');
      await tick();
      click('세션 열기');
      await wait(() => document.querySelector('.fs-scene.is-train .fst.is-wait .fst-car .fs-seat[data-uid="alice-uid"]'), 'Train lobby should seat Alice in the car');
      assert(seat('bob-uid').closest('.fst-car') && seat('bob-uid').querySelector('.fs-ghost'), 'Waiting friend gets an empty window');
      click('바로 시작');
      await slowWait(() => document.querySelector('.fst.is-cruise'), 'Train should leave the start station');
      assert(stamps() === 0 && document.querySelector('.fs-measure').textContent.startsWith('역 0/5곳'), 'No stamps at departure');
      window.__fgTest.shiftFocus(5.2); // 25분 중 5분 남짓 → 첫 역
      await wait(() => document.querySelector('.fst.is-tunnel .fst-tunnel'), 'Next stop should start with a tunnel');
      await slowWait(() => document.querySelector('.fst.is-dwell') && stamps() === 1, 'Lake station stamp');
      assert(document.querySelector('.fst-banner').textContent.includes('호수역 도착'), 'Arrival banner');
      window.__fgTest.shiftFocus(25);
      await wait(() => document.querySelector('.fs[data-phase="done"]'), 'Train session did not finish');
      await slowWait(() => document.querySelector('.fst-ticket'), 'Completion ticket should open at the terminal');
      assert(stamps() === 5 && document.querySelector('.fst-ticket').textContent.includes('1명 함께'), 'Ticket content: ' + document.querySelector('.fst-ticket').textContent);
      document.querySelector('.fst-ticket button').click();
      await wait(() => !document.querySelector('.fst-ticket') && document.querySelector('.fst-reopen'), 'Ticket should close and stay reopenable');
      // 다시 들어와도 이미 본 도착은 다시 재생하지 않는다
      await switchTo('bob');
      await switchTo('alice');
      await openFocusTab();
      await wait(() => document.querySelector('.fst.is-rest') && stamps() === 5 && !document.querySelector('.fst-ticket'), 'Seen arrival must not replay');
      // 종착역 장면: 역에 서 있는 펫·떠다니는 이모지(✨🌷🦋) 없이, 그려진 나비만 날아다닌다
      const trainText = document.querySelector('.fst').textContent;
      assert(!document.querySelector('.fst-guest') && !/[✨🌷🦋]/u.test(trainText), 'No platform pets or floating emoji: ' + trainText);
      assert(document.querySelectorAll('.fst-butterfly').length === 5 && [...document.querySelectorAll('.fst-butterfly')].every((el) => el.textContent === '' && el.querySelectorAll('i').length === 2), 'Butterflies are drawn, not emoji');
      out.train = 'ok';
      return out;
    } catch (error) {
      return { error: error.message, body: document.body.textContent.slice(0, 1500) };
    }
  })()`);
  if (result.error) throw new Error(result.error + '\n' + result.body);
  return result;
});
