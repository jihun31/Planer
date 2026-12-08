const fs = require('node:fs');
const path = require('node:path');
// 펫 설정 창 DOM 테스트: 구간별 그림 선택, 여기서 멈추기, 펫별 분리 저장, 기본값 복원, 이미지 펫 공부 중/아님 표시, 활동별 펫.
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
          assert(steps()[4].textContent.includes('동충하초 발견'), 'Stage 4 not filled: ' + steps()[4].textContent);
          assert(steps()[5].textContent.includes('동충하초 발견'), 'Stage 5 not filled: ' + steps()[5].textContent);
          assert(JSON.stringify(readSaved().stageArtByPet?.maomao) === '[0,1,2,3,3,3]', 'Saved maomao stageArt wrong: ' + JSON.stringify(readSaved()));

          // 타이머 펫 표시: 실제 단계(5단계 · 100%, 목표 달성!)는 유지하고 그림 이름만 '동충하초 발견'
          const card = document.querySelector('.pet-test-timer');
          assert(card.textContent.includes('5단계 · 100%'), 'Card stage/pct wrong: ' + card.textContent);
          assert(card.textContent.includes('동충하초 발견'), 'Card name wrong: ' + card.textContent);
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

          // 4) 활동별 펫: 기록·통제 활동마다 고르고, 그 활동 타이머가 돌 때만 보인다. 기본 펫을 고르면 항목이 지워진다.
          const activityHeads = [...document.querySelectorAll('.pet-activity-group h4')].map(h => h.textContent);
          assert(JSON.stringify(activityHeads) === JSON.stringify(['기록', '통제']), 'Activity groups wrong: ' + activityHeads);
          const activitySelect = name => document.querySelector('select[aria-label="' + name + ' 펫"]');
          const choose = (select, value) => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); };
          assert(activitySelect('독서') && activitySelect('운동'), 'Activity pet selects missing');
          assert(activitySelect('독서').value === '' && activitySelect('독서').options[0].textContent === '기본 펫', 'Default option wrong');
          const shown = () => document.getElementById('shown-pet').textContent;
          const running = document.getElementById('running-activity');
          assert(shown() === 'maomao', 'Default pet should show before any activity pet: ' + shown());
          choose(activitySelect('독서'), 'frieren');
          choose(activitySelect('운동'), 'shiba');
          await tick();
          assert(JSON.stringify(readSaved().petByActivity) === JSON.stringify({ reading: 'frieren', gym: 'shiba' }), 'Activity pets not saved: ' + JSON.stringify(readSaved()));
          assert(activitySelect('독서').value === 'frieren', 'Reading select not updated');
          assert(shown() === 'maomao', 'Timer off should keep default pet');
          choose(running, 'reading');
          await tick();
          assert(shown() === 'frieren', 'Reading timer should show reading pet: ' + shown());
          assert(card.textContent.includes('5단계 · 100%'), 'Activity pet should keep the same stage: ' + card.textContent);
          choose(running, 'math');
          await tick();
          assert(shown() === 'maomao', 'Activity without pet should show default pet');
          choose(running, '');
          await tick();
          assert(shown() === 'maomao', 'Stopping should return to default pet');
          choose(activitySelect('독서'), '');
          await tick();
          assert(JSON.stringify(readSaved().petByActivity) === JSON.stringify({ gym: 'shiba' }), 'Default choice should remove entry');
          assert(dialog.scrollWidth <= dialog.clientWidth + 1, 'Dialog overflows with activity list');

          return { ok: true, maomaoStopAt3: true, idleFallback: true, perPetSave: true, resetToDefault: true, layoutOk: true, activityPets: true };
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
