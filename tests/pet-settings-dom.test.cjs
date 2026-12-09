const fs = require('node:fs');
const path = require('node:path');
// 펫 설정 창 DOM 테스트: 구간별 그림 선택, 여기서 멈추기, 펫별 분리 저장, 기본값 복원, 이미지 펫 공부 중/아님 표시, 활동별 펫(배지·활동 구간 그림), 배지 그림, 통제 0단계 설정, 펫 숨기기.
if (!process.versions.electron) {
  (async () => {
    const { createServer } = await import('vite');
    const { default: react } = await import('@vitejs/plugin-react');
    const root = path.resolve(__dirname, '..');
    const temporary = path.join(root, '.tmp');
    fs.mkdirSync(temporary, { recursive: true });
    const profile = fs.mkdtempSync(path.join(temporary, 'pet-settings-'));
    const server = await createServer({
      configFile: false,
      root,
      cacheDir: path.join(profile, 'vite-cache'),
      plugins: [react()],
      optimizeDeps: { entries: ['tests/fixtures/pet-settings.html'] },
      server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/.tmp/**', '**/local-data/**'] } },
      clearScreen: false,
    });
    try {
      await server.listen();
      const env = {
        ...process.env,
        PLANER_PET_PROFILE: profile,
        PLANER_PET_URL: `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/pet-settings.html`,
      };
      delete env.ELECTRON_RUN_AS_NODE;
      const child = require('node:child_process').spawn(require('electron'), [__filename], { env, stdio: 'inherit' });
      const timeout = setTimeout(() => child.kill(), 45000);
      process.exitCode = await new Promise((resolve, reject) => {
        child.once('exit', code => resolve(code ?? 1));
        child.once('error', reject);
      });
      clearTimeout(timeout);
    } finally {
      await server.close();
      if (path.dirname(profile) === temporary && path.basename(profile).startsWith('pet-settings-')) {
        fs.rmSync(profile, { recursive: true, force: true });
      }
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow } = require('electron');
  app.setPath('userData', process.env.PLANER_PET_PROFILE);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const win = new BrowserWindow({
      show: false,
      width: 820,
      height: 860,
      webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
    });
    try {
      await win.loadURL(process.env.PLANER_PET_URL);
      const result = await win.webContents.executeJavaScript(`(async () => {
        try {
          const assert = (value, message) => { if (!value) throw Error(message); };
          const tick = () => new Promise(resolve => setTimeout(resolve, 60));
          const wait = async (pred, msg = 'UI timed out') => {
            const start = Date.now();
            while (!pred()) {
              if (Date.now() - start > 5000) throw Error(msg);
              await tick();
            }
          };
          const steps = () => [...document.querySelectorAll('.pet-preview-step')];
          const options = () => [...document.querySelectorAll('.pet-art-option')];
          const btnByText = text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text);
          const readSaved = () => JSON.parse(localStorage.getItem('planer:pet-preferences:pet-test-user') || '{}');

          await wait(() => steps().length === 6, 'Stage buttons did not render');
          assert(!document.querySelector('.pet-layout-grid'), 'Layout picker should be removed');
          const groups = [...document.querySelectorAll('.pet-type-group h4')].map(h => h.textContent);
          assert(JSON.stringify(groups) === JSON.stringify(['기본 SVG', '캐릭터', '요루시카']), 'Pet groups wrong: ' + groups);
          assert([...document.querySelectorAll('.pet-type-card')].some(b => b.textContent.includes('이인칭')), 'Nininsho pet missing');

          // 1) 마오마오 선택 → 이미지 펫 안내 문구 표시
          const maomaoBtn = [...document.querySelectorAll('.pet-type-card')].find(b => b.textContent.includes('마오마오'));
          assert(maomaoBtn, 'Maomao button missing');
          maomaoBtn.click();
          await tick();
          assert(document.querySelector('.pet-dialog-note').textContent.includes('시작 전 구간 그림'), 'Image pet idle note missing');

          // 2) 3단계(목표 50%) 클릭 → 그림 6장 편집기 표시 → '여기서 멈추기'
          steps()[3].click();
          await wait(() => options().length === 6, 'Art picker did not open');
          btnByText('여기서 멈추기').click();
          await tick();
          assert(steps()[4].textContent.includes('몰래 건 경고'), 'Stage 4 not filled: ' + steps()[4].textContent);
          assert(steps()[5].textContent.includes('몰래 건 경고'), 'Stage 5 not filled: ' + steps()[5].textContent);
          assert(JSON.stringify(readSaved().stageArtByPet?.maomao) === '[0,1,2,3,3,3]', 'Saved maomao stageArt wrong: ' + JSON.stringify(readSaved()));

          // 타이머 펫 표시: 실제 단계(5단계 · 100%, 목표 달성!)는 유지하고 그림 이름만 '몰래 건 경고'
          const card = document.querySelector('.pet-test-timer');
          assert(card.textContent.includes('5단계 · 100%'), 'Card stage/pct wrong: ' + card.textContent);
          assert(card.textContent.includes('몰래 건 경고'), 'Card name wrong: ' + card.textContent);
          assert(card.textContent.includes('목표 달성!'), 'Card nextText wrong: ' + card.textContent);

          // 공부 중 해제 → 마오마오는 시작 전 구간 그림('출근 전')으로 전환, 5단계·100%는 유지
          document.getElementById('toggle-studying').click();
          await tick();
          assert(card.textContent.includes('출근 전') && card.textContent.includes('5단계 · 100%'), 'Idle image pet card wrong: ' + card.textContent);

          // 3) 고양이로 전환 → 펫별 분리 저장 확인 + 순서 변경 + 기본값으로 복원
          const catBtn = [...document.querySelectorAll('.pet-type-card')].find(b => b.textContent.includes('고양이'));
          catBtn.click();
          await tick();
          assert(!document.querySelector('.pet-art-picker'), 'Picker should close on pet switch');
          assert(btnByText('기본값으로').disabled, 'Reset should be disabled for default cat');
          steps()[2].click();
          await wait(() => options().length === 6, 'Cat art picker did not open');
          options()[5].click(); // 2단계에 5번 그림(왕관 마스터) 선택
          await tick();
          assert(steps()[2].textContent.includes('왕관 마스터'), 'Cat stage 2 not updated');
          assert(JSON.stringify(readSaved().stageArtByPet?.cat) === '[0,1,5,3,4,5]', 'Cat stageArt not saved');
          assert(JSON.stringify(readSaved().stageArtByPet?.maomao) === '[0,1,2,3,3,3]', 'Maomao stageArt overwritten');

          btnByText('기본값으로').click();
          await tick();
          assert(btnByText('기본값으로').disabled, 'Reset should disable after restoring default');
          assert(!readSaved().stageArtByPet?.cat, 'Cat default should be removed from map');
          assert(JSON.stringify(readSaved().stageArtByPet?.maomao) === '[0,1,2,3,3,3]', 'Maomao should remain after cat reset');

          // 마오마오 3단계 편집기 연 상태에서 레이아웃 크기·줄넘침 확인
          maomaoBtn.click();
          await tick();
          steps()[3].click();
          await wait(() => options().length === 6, 'Picker reopen failed');
          const dialog = document.querySelector('dialog.pet-dialog');
          assert(dialog && dialog.open, 'Dialog not open');
          assert(dialog.scrollWidth <= dialog.clientWidth + 1, 'Dialog overflows horizontally: ' + dialog.scrollWidth + ' > ' + dialog.clientWidth);
          const picker = document.querySelector('.pet-art-picker');
          assert(picker && picker.getBoundingClientRect().height > 60, 'Picker did not render with visible height');
          assert(options().every(o => o.getBoundingClientRect().width > 40 && o.getBoundingClientRect().height > 40), 'Art option boxes too small');

          // 4) 활동별 펫(배지): 배지를 고르고 펫 카드를 누르면 그 활동에 지정, 「기본 펫 따르기」로 해제.
          //    구간 그림은 활동·펫 단위로 따로 저장되고 「기본값으로」는 그 활동 값을 지운다.
          const groupHeads = [...document.querySelectorAll('.pet-target-group h4')].map(h => h.textContent);
          assert(JSON.stringify(groupHeads) === JSON.stringify(['기록', '통제']), 'Activity groups wrong: ' + groupHeads);
          const badge = name => [...document.querySelectorAll('.pet-target-badge')].find(b => b.textContent.includes(name));
          const petCard = name => [...document.querySelectorAll('.pet-type-card')].find(b => b.textContent.includes(name));
          const title = () => document.querySelector('.pet-section-head h3').textContent;
          const shown = () => document.getElementById('shown-pet').textContent;
          const running = document.getElementById('running-activity');
          const choose = (select, value) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); };
          assert(badge('기본 펫').getAttribute('aria-pressed') === 'true', 'Default badge should start selected');
          assert(!petCard('기본 펫 따르기'), 'Follow card should be hidden for default badge');
          assert(shown() === 'maomao', 'Default pet should show before any activity pet: ' + shown());

          badge('독서').click();
          await tick();
          assert(badge('독서').getAttribute('aria-pressed') === 'true', 'Reading badge not selected');
          assert(document.querySelector('.pet-pick-title').textContent === '독서에 보일 펫', 'Pick title wrong');
          assert(petCard('기본 펫 따르기')?.getAttribute('aria-checked') === 'true', 'Follow card should be checked');
          assert(title().includes('마오마오'), 'Following activity should show default pet art: ' + title());
          petCard('프리렌').click();
          await tick();
          assert(readSaved().pet === 'maomao', 'Default pet must not change: ' + JSON.stringify(readSaved()));
          assert(JSON.stringify(readSaved().petByActivity) === JSON.stringify({ reading: 'frieren' }), 'Activity pet not saved: ' + JSON.stringify(readSaved()));
          assert(title().includes('프리렌'), 'Stage art title should follow activity pet: ' + title());
          assert(badge('독서').querySelector('.pet-art'), 'Assigned badge should show small art');
          assert(btnByText('기본값으로').disabled, 'Reset should be disabled without activity art');

          // 활동 구간 그림: 4단계를 3번 그림(투키스)으로
          steps()[4].click();
          await wait(() => options().length === 6, 'Activity art picker did not open');
          options()[3].click();
          await tick();
          assert(JSON.stringify(readSaved().stageArtByActivity) === JSON.stringify({ reading: { frieren: [0, 1, 2, 3, 3, 5] } }), 'Activity art not saved: ' + JSON.stringify(readSaved()));
          assert(!readSaved().stageArtByPet?.frieren, 'Activity art must not change pet art');
          assert(!btnByText('기본값으로').disabled, 'Reset should be enabled with activity art');

          // 통제 활동도 지정
          badge('운동').click();
          await tick();
          petCard('웰시코기').click();
          await tick();
          assert(JSON.stringify(readSaved().petByActivity) === JSON.stringify({ reading: 'frieren', gym: 'corgi' }), 'Control activity pet not saved');

          // 타이머: 독서 → 프리렌(활동 그림), 수학(미지정) → 기본 펫, 꺼짐 → 기본 펫
          const timerCard = document.querySelector('.pet-test-timer');
          if (!document.getElementById('toggle-studying').checked) document.getElementById('toggle-studying').click();
          choose(running, 'reading');
          await tick();
          assert(shown() === 'frieren', 'Reading timer should show reading pet: ' + shown());
          assert(timerCard.textContent.includes('5단계 · 100%') && timerCard.textContent.includes('푸른 꽃밭'), 'Activity art wrong: ' + timerCard.textContent);
          choose(running, 'math');
          await tick();
          assert(shown() === 'maomao', 'Activity without pet should show default pet');
          choose(running, '');
          await tick();
          assert(shown() === 'maomao', 'Stopping should return to default pet');

          // 독서 → 기본값으로(활동 그림 지움) → 기본 펫 따르기(지정 해제)
          badge('독서').click();
          await tick();
          btnByText('기본값으로').click();
          await tick();
          assert(!readSaved().stageArtByActivity?.reading, 'Reset should remove activity art: ' + JSON.stringify(readSaved()));
          petCard('기본 펫 따르기').click();
          await tick();
          assert(JSON.stringify(readSaved().petByActivity) === JSON.stringify({ gym: 'corgi' }), 'Follow should remove entry');
          assert(!badge('독서').querySelector('.pet-art'), 'Unassigned badge should not show art');
          badge('기본 펫').click();
          await tick();
          assert(!petCard('기본 펫 따르기') && title().includes('마오마오'), 'Default badge should show default pet');
          assert(dialog.scrollWidth <= dialog.clientWidth + 1, 'Dialog overflows with badges');

          // 5) 펫 카드: 이미지 펫은 5단계 그림, SVG 펫은 SVG 그대로
          const cardImg = name => petCard(name)?.querySelector('img')?.alt || '';
          assert(cardImg('마오마오').includes('연회 단장'), 'Image pet card should show stage 5 art: ' + cardImg('마오마오'));
          assert(petCard('고양이').querySelector('svg') && !petCard('고양이').querySelector('img'), 'SVG pet card should stay SVG');

          // 6) 배지 그림: 기록 배지는 5단계 구간 그림(멈추기 반영), 통제 배지는 0단계 구간 그림, 기본 펫도 5단계 구간 그림
          const badgeImg = name => badge(name)?.querySelector('img')?.alt || '';
          assert(badgeImg('기본 펫').includes('몰래 건 경고'), 'Default badge should show stopped stage-5 art: ' + badgeImg('기본 펫'));
          assert(badgeImg('운동').includes('카푸치노 낮잠'), 'Control badge should show stage 0 art: ' + badgeImg('운동'));
          badge('독서').click();
          await tick();
          petCard('프리렌').click();
          await tick();
          assert(badgeImg('독서').includes('푸른 꽃밭'), 'Reading badge should show stage 5 art: ' + badgeImg('독서'));
          steps()[1].click();
          await wait(() => options().length === 6, 'Reading picker did not open');
          btnByText('여기서 멈추기').click();
          await tick();
          assert(badgeImg('독서').includes('마도서 수집'), 'Reading badge should show stopped stage 1 art: ' + badgeImg('독서'));

          // 7) 통제 배지: 구간 설정은 0단계 하나, 「여기서 멈추기」 없음, 고르면 배지 그림도 바뀐다
          badge('운동').click();
          await tick();
          assert(steps().length === 1 && steps()[0].textContent.includes('0단계'), 'Control target should show only stage 0: ' + steps().length);
          steps()[0].click();
          await wait(() => options().length === 6, 'Control picker did not open');
          assert(!btnByText('여기서 멈추기'), 'Stop button should be hidden for control target');
          options()[4].click();
          await tick();
          assert(JSON.stringify(readSaved().stageArtByActivity?.gym) === JSON.stringify({ corgi: [4, 1, 2, 3, 4, 5] }), 'Control stage 0 art not saved: ' + JSON.stringify(readSaved()));
          assert(badgeImg('운동').includes('종이비행기'), 'Control badge should follow stage 0 art: ' + badgeImg('운동'));
          badge('독서').click();
          await tick();
          assert(steps().length === 6, 'Study target should show 6 stages');

          // 8) 숨기기 편집 모드: 카드를 누르면 숨김만 바뀌고 펫 지정은 그대로, 완료하면 숨긴 펫·빈 그룹이 사라진다
          badge('기본 펫').click();
          await tick();
          assert(!btnByText('완료'), 'Edit mode should start off');
          assert(!document.querySelector('.pet-type-card .pet-hidden-tag'), 'No hide controls on normal cards');
          btnByText('숨기기').click();
          await tick();
          assert(btnByText('완료'), 'Hide toggle should switch to 완료');
          const svgNames = ['고양이', '부엉이', '시바견', '아기 용', '식물', '모닥불'];
          for (const name of svgNames) { petCard(name).click(); await tick(); }
          assert(JSON.stringify(readSaved().hiddenPets) === JSON.stringify(['cat', 'owl', 'shiba', 'dragon', 'plant', 'fire']), 'Hidden pets not saved: ' + JSON.stringify(readSaved().hiddenPets));
          assert(svgNames.every(name => petCard(name)?.classList.contains('is-hidden')), 'Hidden pets should stay dimmed in edit mode');
          petCard('마오마오').click();
          await tick();
          petCard('마오마오').click();
          await tick();
          assert(readSaved().pet === 'maomao' && !readSaved().hiddenPets.includes('maomao'), 'Edit mode must not pick pets');
          // 기본 펫을 숨겨도 지정은 유지
          petCard('마오마오').click();
          await tick();
          btnByText('완료').click();
          await tick();
          const groupsAfter = [...document.querySelectorAll('.pet-type-group h4')].map(h => h.textContent);
          assert(JSON.stringify(groupsAfter) === JSON.stringify(['캐릭터', '요루시카']), 'Empty SVG group should hide: ' + groupsAfter);
          assert(!petCard('고양이') && !petCard('마오마오'), 'Hidden pets should leave the grid');
          assert(readSaved().pet === 'maomao' && shown() === 'maomao', 'Hidden default pet must stay assigned');
          assert(badgeImg('기본 펫').includes('몰래 건 경고'), 'Hidden default pet still shows on badge');
          badge('독서').click();
          await tick();
          assert(petCard('기본 펫 따르기') && document.querySelectorAll('.pet-type-group')[0].contains(petCard('기본 펫 따르기')), 'Follow card should move to first shown group');
          // 다시 꺼내기
          btnByText('숨기기').click();
          await tick();
          assert(!petCard('기본 펫 따르기'), 'Follow card hidden in edit mode');
          petCard('고양이').click();
          await tick();
          petCard('마오마오').click();
          await tick();
          btnByText('완료').click();
          await tick();
          assert(petCard('고양이') && petCard('마오마오') && !petCard('부엉이'), 'Unhidden pets should return');
          assert(JSON.stringify(readSaved().hiddenPets) === JSON.stringify(['owl', 'shiba', 'dragon', 'plant', 'fire']), 'Unhide not saved');
          assert(dialog.scrollWidth <= dialog.clientWidth + 1, 'Dialog overflows after hiding');

          return { ok: true, maomaoStopAt3: true, idleFallback: true, perPetSave: true, resetToDefault: true, layoutOk: true, activityPets: true, badgeArt: true, controlStage0: true, hiding: true };
        } catch (error) {
          return { ok: false, error: error.stack || error.message };
        }
      })()`);
      if (!result.ok) {
        console.error(result.error);
        app.exit(1);
        return;
      }
      console.log(JSON.stringify(result));
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    } finally {
      win.destroy();
    }
  });
}
