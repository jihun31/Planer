// 휴대폰 웹앱 푸시 알림 (docs/web-app.md).
// 기기마다 FCM 토큰을 pushUsers/{uid}/pushTokens/{토큰 해시}에 저장하면, 봇(bot/push.py)이 알림 시각에 보낸다.
// 디스코드와 연동하지 않은 사람의 알림 시각은 pushUsers/{uid}.alertHour에 둔다. 연동한 사람은 members.alertHour를 같이 쓴다.
import { deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { app, db } from '../../firebase/config';
import { isIos, isStandalone, isWebApp } from '../../lib/platform';
import { DEFAULT_PUSH_ALERT_HOUR, isAlertHour } from './pushModel.mjs';

export { DEFAULT_PUSH_ALERT_HOUR };

// 서비스 워커(web/sw.js). main.jsx가 웹앱에서만 등록한다.
export const SERVICE_WORKER_URL = '/sw.js';
// 이 기기에 마지막으로 등록한 (계정, 토큰 해시). 토큰이 바뀌면 옛 문서를 지운다.
const registeredKey = 'planer:push-registered';

/**
 * 이 기기에서 푸시를 받을 수 있는 상태.
 * 'unsupported' 브라우저가 지원하지 않음 / 'install' iPhone에서 홈 화면에 추가해야 함 /
 * 'default' 아직 묻지 않음 / 'granted' 허용 / 'denied' 차단
 */
export function pushStatus() {
  if (!isWebApp || typeof window === 'undefined') return 'unsupported';
  if (isIos() && !isStandalone()) return 'install';
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return 'unsupported';
  return Notification.permission;
}

async function messagingTools() {
  const messaging = await import('firebase/messaging');
  if (!(await messaging.isSupported())) return null;
  return { ...messaging, instance: messaging.getMessaging(app) };
}

async function tokenId(token) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const tokenRef = (uid, id) => doc(db, 'pushUsers', uid, 'pushTokens', id);

function readRegistered() {
  try { return JSON.parse(localStorage.getItem(registeredKey)) || null; } catch { return null; }
}
function writeRegistered(value) {
  try {
    if (value) localStorage.setItem(registeredKey, JSON.stringify(value));
    else localStorage.removeItem(registeredKey);
  } catch { /* 다음에 다시 등록하면 된다 */ }
}

/** 알림 허용을 이미 받았으면 이 기기를 등록(갱신)한다. 성공하면 true */
export async function registerPush(uid) {
  if (!uid || pushStatus() !== 'granted') return false;
  const tools = await messagingTools();
  if (!tools) return false;
  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL);
  await navigator.serviceWorker.ready;
  const token = await tools.getToken(tools.instance, { serviceWorkerRegistration: registration });
  if (!token) return false;
  const id = await tokenId(token);
  const previous = readRegistered();
  if (previous?.uid === uid && previous.id !== id) await deleteDoc(tokenRef(uid, previous.id)).catch(() => {});
  await setDoc(tokenRef(uid, id), { token, updatedAt: serverTimestamp() });
  writeRegistered({ uid, id });
  return true;
}

/** 알림 허용을 묻고(버튼을 눌렀을 때만 부른다) 허용하면 등록한다. 결과 상태를 돌려준다 */
export async function enablePush(uid) {
  if (pushStatus() === 'default') await Notification.requestPermission();
  const status = pushStatus();
  if (status === 'granted') await registerPush(uid);
  return status;
}

/** 로그아웃할 때: 이 기기의 등록을 지워 다른 계정으로 바꿔도 이전 계정 알림이 오지 않게 한다 */
export async function unregisterPush(uid) {
  const previous = readRegistered();
  writeRegistered(null);
  if (previous?.uid === uid) await deleteDoc(tokenRef(uid, previous.id)).catch(() => {});
  if (pushStatus() !== 'granted') return;
  const tools = await messagingTools();
  if (tools) await tools.deleteToken(tools.instance).catch(() => {});
}

// 알림 시각을 둔 문서: 디스코드와 연동했으면 디스코드 알림과 같은 members/{디스코드ID}.alertHour, 아니면 pushUsers/{uid}
const alertHourRef = ({ uid, discordId }) => discordId ? doc(db, 'members', discordId) : doc(db, 'pushUsers', uid);

/** 휴대폰 알림 시각 구독. onData(시각), 해제 함수를 돌려준다 */
export function subscribeAlertHour(owner, onData, onError) {
  return onSnapshot(alertHourRef(owner), snap => {
    const hour = snap.data()?.alertHour;
    onData(isAlertHour(hour) ? hour : DEFAULT_PUSH_ALERT_HOUR);
  }, onError);
}

export function saveAlertHour(owner, hour) {
  if (!isAlertHour(hour)) return Promise.reject(new Error('Invalid alert hour'));
  if (owner.discordId) return updateDoc(alertHourRef(owner), { alertHour: hour });
  return setDoc(alertHourRef(owner), { alertHour: hour, updatedAt: serverTimestamp() });
}
