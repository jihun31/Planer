import test from 'node:test';
import assert from 'node:assert/strict';
import { importService } from './helpers/fake-modules.mjs';

async function load({ desktop = null, isWebApp = false, mobile = false, standalone = false, currentUser = null, unregisterPush } = {}) {
  const events = [];
  const auth = { currentUser };
  const googleProvider = { provider: 'google' };
  const service = await importService('src/features/auth/authService.js', {
    auth, googleProvider,
    signInWithPopup: async (...args) => { events.push(['popup', ...args]); return 'popup-user'; },
    signInWithRedirect: async (...args) => { events.push(['redirect', ...args]); return 'redirect'; },
    getRedirectResult: async () => { events.push(['redirectResult']); },
    signInWithCredential: async (_auth, credential) => { events.push(['credential', credential]); return 'desktop-user'; },
    GoogleAuthProvider: { credential: (idToken, accessToken) => ({ idToken, accessToken }) },
    signOut: async () => { events.push(['signOut']); },
    desktopApi: () => desktop, isWebApp, isMobileBrowser: () => mobile, isStandalone: () => standalone,
    unregisterPush: unregisterPush ?? (async uid => { events.push(['unregisterPush', uid]); }),
  });
  return { service, events };
}

test('로그인: PC 앱은 데스크톱 로그인의 액세스 토큰으로 Firebase에 로그인하고, 실패 코드는 그대로 오류로 던진다', async () => {
  const ok = await load({ desktop: { loginWithGoogle: async () => ({ ok: true, accessToken: 'tok' }) } });
  assert.equal(await ok.service.loginWithGoogle(), 'desktop-user');
  assert.deepEqual(ok.events, [['credential', { idToken: null, accessToken: 'tok' }]]);

  const failed = await load({ desktop: { loginWithGoogle: async () => ({ ok: false, code: 'desktop/timeout' }) } });
  await assert.rejects(failed.service.loginWithGoogle(), error => error.code === 'desktop/timeout' && error.message === 'desktop/timeout');
  assert.deepEqual(failed.events, [], '실패한 데스크톱 로그인은 Firebase 로그인을 시도하지 않는다');
});

async function firstAction(options) {
  const { service, events } = await load(options);
  await service.loginWithGoogle();
  return events[0][0];
}

test('로그인: 데스크톱 통로가 없으면 휴대폰·홈 화면 웹앱은 redirect, 그 밖의 브라우저는 팝업', async () => {
  assert.equal(await firstAction({ isWebApp: true, mobile: true }), 'redirect');
  assert.equal(await firstAction({ isWebApp: true, standalone: true }), 'redirect');
  assert.equal(await firstAction({ isWebApp: true }), 'popup');
  assert.equal(await firstAction({ isWebApp: false, mobile: true }), 'popup', 'PC 앱 개발 서버에서는 휴대폰 방식으로 가지 않는다');
  // 데스크톱 통로가 있어도 loginWithGoogle이 없으면(구버전 preload) 브라우저 방식으로 간다
  assert.equal(await firstAction({ desktop: {} }), 'popup');
});

test('redirect 로그인 마무리: 웹앱에서만 결과를 읽고, PC 앱은 아무것도 하지 않는다', async () => {
  const web = await load({ isWebApp: true });
  await web.service.finishRedirectLogin();
  assert.deepEqual(web.events, [['redirectResult']]);
  const pc = await load();
  await pc.service.finishRedirectLogin();
  assert.deepEqual(pc.events, []);
});

test('로그아웃: 진행 중 로그인과 타이머 팝업을 닫고, 웹앱은 알림 기기 등록을 지운 뒤에 로그아웃한다', async () => {
  const calls = [];
  const desktop = { cancelGoogleLogin: () => calls.push('cancel'), closeTimerPopup: () => calls.push('closeTimerPopup') };
  const web = await load({ desktop, isWebApp: true, currentUser: { uid: 'alice' } });
  await web.service.logout();
  assert.deepEqual(calls, ['cancel', 'closeTimerPopup']);
  assert.deepEqual(web.events, [['unregisterPush', 'alice'], ['signOut']]);

  const noUser = await load({ isWebApp: true, currentUser: null });
  await noUser.service.logout();
  assert.deepEqual(noUser.events, [['signOut']], '이미 로그아웃된 상태에서는 알림 등록 해제를 시도하지 않는다');

  const pc = await load({ currentUser: { uid: 'alice' } });
  await pc.service.logout();
  assert.deepEqual(pc.events, [['signOut']], 'PC 앱은 푸시 등록을 건드리지 않는다');
});

test('로그아웃: 알림 등록 해제가 실패해도 로그아웃은 끝까지 진행한다', async () => {
  const { service, events } = await load({ isWebApp: true, currentUser: { uid: 'alice' }, unregisterPush: async () => { throw new Error('offline'); } });
  await service.logout();
  assert.deepEqual(events, [['signOut']]);
});

test('로그인 오류 안내: 알려진 코드는 해당 문구, 모르는 코드·오류 없음은 기본 문구', async () => {
  const { service } = await load();
  const fallback = service.loginErrorMessage({ code: 'something/else' });
  assert.match(fallback, /로그인에 실패/);
  assert.equal(service.loginErrorMessage(undefined), fallback);
  assert.equal(service.loginErrorMessage(null), fallback);
  for (const code of ['desktop/config-missing', 'desktop/cancelled', 'desktop/timeout', 'desktop/busy', 'auth/popup-closed-by-user', 'auth/popup-blocked', 'auth/network-request-failed']) {
    assert.notEqual(service.loginErrorMessage({ code }), fallback, code);
  }
});
