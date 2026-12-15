import { logout } from '../../features/auth/authService';
import { isWebApp } from '../../lib/platform';
import { MobileHeader } from '../mobile/MobileChrome';

// 앱 맨 위 머리줄. 휴대폰 웹앱은 이름 + 프로필 메뉴, PC 앱은 이름·도움말·설정·펫·로그아웃 버튼이다.
export default function AppHeader({ user, settingsReady, onHelp, onSettings, onPet }) {
  if (isWebApp) return <MobileHeader user={user} settingsReady={settingsReady} onHelp={onHelp} onSettings={onSettings} onPet={onPet} onLogout={logout} />;
  return <header className="header">
    <div className="header-brand">
      <span className="brand-icon">🗓</span>
      <span className="brand-name">Planner</span>
    </div>
    <div className="header-user">
      {user.photoURL && (
        <img src={user.photoURL} alt="프로필" className="avatar" />
      )}
      <span className="user-name">{user.displayName}</span>
      <button type="button" className="header-help" aria-label="사용법 보기" title="사용법"
        onClick={onHelp}>?</button>
      <button className="btn-signout" onClick={onSettings} disabled={!settingsReady}>⚙ 설정</button>
      <button className="btn-signout" onClick={onPet}>🐾 펫</button>
      <button className="btn-signout" onClick={logout}>로그아웃</button>
    </div>
  </header>;
}
