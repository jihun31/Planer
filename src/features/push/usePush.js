import { useCallback, useEffect, useState } from 'react';
import { isWebApp } from '../../lib/platform';
import { enablePush, pushStatus, registerPush } from './pushService';

/**
 * 웹앱의 푸시 상태. 이미 허용한 기기는 로그인할 때마다 조용히 등록(토큰 갱신)한다.
 * 알림 허용 요청은 브라우저가 버튼 누름에서만 받아 주므로 enable()을 버튼에 연결한다.
 */
export function usePush(uid) {
  const [status, setStatus] = useState(() => pushStatus());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isWebApp || !uid || pushStatus() !== 'granted') return;
    registerPush(uid).catch(() => setError('알림 등록에 실패했어요. 인터넷 연결을 확인한 뒤 다시 열어 주세요.'));
  }, [uid]);

  const enable = useCallback(async () => {
    if (!uid || busy) return;
    setBusy(true);
    setError('');
    try { setStatus(await enablePush(uid)); }
    catch { setError('알림을 켜지 못했어요. 잠시 후 다시 시도해 주세요.'); setStatus(pushStatus()); }
    finally { setBusy(false); }
  }, [uid, busy]);

  return { status, busy, error, enable };
}
