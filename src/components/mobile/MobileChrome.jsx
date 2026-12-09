import { useEffect, useRef, useState } from 'react';

// 휴대폰 웹앱의 위 머리줄(이름 + 프로필 메뉴)과 아래 메뉴(홈·전체 서비스).
// 도움말·설정·펫·로그아웃은 오른쪽 프로필 메뉴에 모은다.
export function MobileHeader({ user, settingsReady, onHelp, onSettings, onPet, onLogout }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const button = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    const escape = event => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); };
  }, [open]);

  const pick = action => () => { setOpen(false); action(); };
  const initial = (user.displayName || '나').trim().slice(0, 1);
  return <header className="header m-header">
    <span className="brand-name">Planner</span>
    <div className="m-profile" ref={root}>
      <button type="button" ref={button} className="m-profile-button" aria-label="프로필 메뉴" aria-haspopup="menu"
        aria-expanded={open} aria-controls="m-profile-menu" onClick={() => setOpen(value => !value)}>
        {user.photoURL ? <img src={user.photoURL} alt="" className="avatar" /> : <span aria-hidden="true">{initial}</span>}
      </button>
      {open && <div className="m-profile-menu" id="m-profile-menu" role="menu" aria-label="프로필 메뉴">
        {user.displayName && <p className="m-profile-name">{user.displayName}</p>}
        <button type="button" role="menuitem" onClick={pick(onHelp)}>도움말</button>
        <button type="button" role="menuitem" disabled={!settingsReady} onClick={pick(onSettings)}>설정</button>
        <button type="button" role="menuitem" onClick={pick(onPet)}>펫</button>
        <button type="button" role="menuitem" onClick={pick(onLogout)}>로그아웃</button>
      </div>}
    </div>
  </header>;
}

const NAV = [
  { id: 'home', label: '홈', icon: '⌂' },
  { id: 'services', label: '전체 서비스', icon: '▦' },
];

export function MobileNav({ current, onNavigate }) {
  return <nav className="m-nav" aria-label="모바일 메뉴">
    {NAV.map(item => <button key={item.id} type="button" aria-current={current === item.id ? 'page' : undefined}
      onClick={() => onNavigate(item.id)}>
      <span className="m-nav-icon" aria-hidden="true">{item.icon}</span>{item.label}
    </button>)}
  </nav>;
}
