import { signInWithPopup, signInWithRedirect, getRedirectResult, signInWithCredential, GoogleAuthProvider, signOut } from "firebase/auth";
import { auth, googleProvider } from "../../firebase/config";
import { desktopApi, isMobileBrowser, isStandalone, isWebApp } from "../../lib/platform";
import { unregisterPush } from "../push/pushService";

export async function loginWithGoogle() {
  const desktop = desktopApi();
  if (!desktop?.loginWithGoogle) {
    // 휴대폰·홈 화면 앱에서는 팝업이 막히거나 다른 창으로 열리므로 페이지를 옮겨 로그인한다.
    if (isWebApp && (isMobileBrowser() || isStandalone())) return signInWithRedirect(auth, googleProvider);
    return signInWithPopup(auth, googleProvider);
  }
  const response = await desktop.loginWithGoogle();
  if (!response.ok) {
    const error = new Error(response.code);
    error.code = response.code;
    throw error;
  }
  // Firebase validates Google's credential and resolves the existing Google UID.
  return signInWithCredential(auth, GoogleAuthProvider.credential(null, response.accessToken));
}

/** 웹앱에서 redirect 로그인을 마치고 돌아왔을 때 실패했으면 그 오류를 던진다 */
export async function finishRedirectLogin() {
  if (!isWebApp) return;
  await getRedirectResult(auth);
}

export function cancelLogin() {
  desktopApi()?.cancelGoogleLogin?.();
}

export async function logout() {
  cancelLogin();
  desktopApi()?.closeTimerPopup?.();
  // 이 휴대폰이 로그아웃한 계정의 알림을 계속 받지 않게 기기 등록을 먼저 지운다(로그인 상태여야 지울 수 있다).
  if (isWebApp && auth.currentUser) await unregisterPush(auth.currentUser.uid).catch(() => {});
  await signOut(auth);
}

export function loginErrorMessage(error) {
  const messages = {
    'desktop/config-missing': '앱의 Google 로그인 설정이 필요합니다. 배포 안내의 로그인 설정을 완료해 주세요.',
    'desktop/cancelled': '로그인을 취소했습니다.',
    'desktop/timeout': '로그인 시간이 초과되었습니다. 다시 시도해 주세요.',
    'desktop/busy': '이미 로그인을 진행 중입니다. 열린 브라우저를 확인해 주세요.',
    'desktop/browser-failed': '브라우저를 열지 못했습니다. 기본 브라우저 설정을 확인해 주세요.',
    'desktop/token-exchange-failed': 'Google 인증을 완료하지 못했습니다. 인터넷 연결과 앱 로그인 설정을 확인해 주세요.',
    'auth/popup-closed-by-user': '로그인 창이 닫혔습니다. 다시 시도해 주세요.',
    'auth/popup-blocked': '브라우저가 로그인 창을 막았습니다. 팝업을 허용한 뒤 다시 시도해 주세요.',
    'auth/unauthorized-domain': '이 주소에서는 로그인할 수 없습니다. planer-f8cb7.web.app 에서 열어 주세요.',
    'auth/web-storage-unsupported': '이 브라우저의 저장소가 막혀 로그인할 수 없습니다. 개인정보 보호(시크릿) 모드를 끄고 다시 시도해 주세요.',
    'auth/network-request-failed': '인터넷 연결을 확인한 뒤 다시 시도해 주세요.',
    'auth/invalid-credential': '로그인 인증을 확인하지 못했습니다. Google 로그인 설정을 확인해 주세요.',
    'auth/account-exists-with-different-credential': '이미 다른 로그인 방식으로 등록된 계정입니다. 기존 로그인 방식을 확인해 주세요.',
  };
  return messages[error?.code] || '로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.';
}
