import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";

// 휴대폰 웹앱(Firebase Hosting)에서는 로그인 처리 주소를 웹앱과 같은 도메인으로 둔다.
// 다른 도메인이면 Safari·Chrome의 제3자 저장소 차단 때문에 redirect 로그인이 끝나지 않는다. PC 앱은 그대로.
const HOSTED_DOMAINS = ["planer-f8cb7.web.app", "planer-f8cb7.firebaseapp.com"];
const hostedDomain = typeof location !== "undefined" && HOSTED_DOMAINS.includes(location.hostname) ? location.hostname : null;

export const firebaseConfig = {
  apiKey: "AIzaSyCVfR2Iy9HLivtiYfNKXWQFFxm3xKnM-m0",
  authDomain: hostedDomain || "planer-f8cb7.firebaseapp.com",
  projectId: "planer-f8cb7",
  storageBucket: "planer-f8cb7.firebasestorage.app",
  messagingSenderId: "406316957914",
  appId: "1:406316957914:web:1fd1e7fc8272efeafde5e3",
};

export const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
// 오프라인 저장: 인터넷이 끊긴 동안 저장한 내용(인증 등)을 디스크에 보관했다가, 연결되면 보냄.
// 앱 창과 타이머 창이 같은 저장소를 같이 쓰도록 여러 창 모드를 사용
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
