/** 웹앱: 친구가 같이 집중 세션을 열었을 때 앱 안 위쪽에 띄우는 배너(PC 앱은 Windows 알림을 쓴다). */
export default function FocusBanner({ banners, onOpen, onDismiss }) {
  const item = banners[0];
  if (!item) return null;
  const { session } = item;
  return (
    <div className="fs-banner" role="status">
      <p>🔥 <b>{session.hostName || '친구'}</b>님이 &apos;<b>{session.title}</b>&apos; 같이 집중을 열었어요 · {session.durationMin}분</p>
      <button type="button" className="fs-btn is-warm" onClick={() => onOpen(item)}>보러 가기</button>
      <button type="button" className="fs-close" aria-label="알림 닫기" onClick={() => onDismiss(item.key)}>×</button>
    </div>
  );
}
