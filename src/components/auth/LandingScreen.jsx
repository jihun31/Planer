import { cancelLogin } from '../../features/auth/authService';

export function SplashScreen() {
  return (
    <div className="splash">
      <div className="splash-dots">
        <span /><span /><span />
      </div>
    </div>
  );
}

export function LandingScreen({ busy, error, onLogin }) {
  return (
    <div className="landing-bg">
      <div className="landing-card">
        <div className="landing-icon">🗓</div>
        <h1 className="landing-title">Planner</h1>
        <p className="landing-desc">
          장기 목표부터 일상 할 일까지<br />
          모든 계획을 한 곳에서 관리하세요.
        </p>
        <div className="landing-features">
          <span>🕐 공부 시간 기록</span>
          <span>📋 할 일</span>
          <span>👥 친구와 같이 집중</span>
        </div>
        <button className="btn-google" onClick={onLogin} disabled={busy}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.716v2.259h2.908C16.658 14.025 17.64 11.716 17.64 9.2z"/>
            <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/>
            <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/>
            <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
          </svg>
          Google로 시작하기
        </button>
        {busy && <p role="status">브라우저에서 로그인을 완료해 주세요.
          <button type="button" onClick={cancelLogin}>취소</button>
        </p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  );
}
