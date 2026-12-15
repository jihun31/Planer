import { useEffect, useState } from 'react';
import { finishRedirectLogin, loginErrorMessage, loginWithGoogle } from './authService';

export function useGoogleLogin() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // 웹앱: 휴대폰은 Google 로그인 페이지로 옮겨 갔다 돌아온다. 실패했으면 돌아온 화면에 알린다.
  useEffect(() => { finishRedirectLogin().catch(err => setError(loginErrorMessage(err))); }, []);
  const login = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await loginWithGoogle(); }
    catch (err) { setError(loginErrorMessage(err)); }
    finally { setBusy(false); }
  };
  return { busy, error, login };
}
