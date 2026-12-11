import { useEffect, useState } from 'react';
import { saveAlertHour, subscribeAlertHour } from '../../features/push/pushService';
import { alertHourLabel } from '../../features/push/pushModel.mjs';

const HOURS = Array.from({ length: 24 }, (_, h) => h);

// 알림을 받을 수 없을 때 할 일
const STATUS_NOTES = {
  install: 'iPhone은 Safari 공유 버튼(□↑) → "홈 화면에 추가"로 설치한 뒤, 홈 화면의 Planner에서 열어야 알림을 받을 수 있어요.',
  denied: '이 브라우저에서 알림이 차단돼 있어요. 브라우저(또는 휴대폰) 설정의 사이트 알림에서 Planner를 허용해 주세요.',
  unsupported: '이 브라우저는 알림을 지원하지 않아요. 휴대폰 Chrome이나, iPhone은 홈 화면에 추가한 Planner에서 열어 주세요.',
};

/** 로그인 뒤 화면 위에 띄우는 알림 켜기 안내 (웹앱에서만, 아직 묻지 않았거나 설치가 필요할 때) */
export function PushPrompt({ push }) {
  const [hidden, setHidden] = useState(false);
  if (hidden || !(push.status === 'default' || push.status === 'install')) return null;
  return <div className="push-prompt" role="status">
    <span>📱 {push.status === 'install'
      ? '홈 화면에 추가하면 깨우기·같이 집중·인증 안 한 계획을 휴대폰 알림으로 알려 드려요.'
      : '깨우기·같이 집중은 바로, 인증 안 한 계획은 알림 시각에 휴대폰으로 알려 드려요.'}</span>
    {push.status === 'default' && <button type="button" className="btn btn-login" disabled={push.busy} onClick={push.enable}>
      {push.busy ? '켜는 중…' : '알림 켜기'}</button>}
    {push.status === 'install' && <span className="push-prompt-note">{STATUS_NOTES.install}</span>}
    <button type="button" className="btn-signout" onClick={() => setHidden(true)}>닫기</button>
    {push.error && <p role="alert">{push.error}</p>}
  </div>;
}

/** 설정 창의 '휴대폰 알림' 영역 (웹앱에서만) */
export function PushSettingsSection({ uid, discordId, push }) {
  const [hour, setHour] = useState(null);
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!uid) return undefined;
    setHour(null);
    return subscribeAlertHour({ uid, discordId }, setHour, () => setFailure('알림 시각을 불러오지 못했어요.'));
  }, [uid, discordId]);

  const change = async event => {
    const next = Number(event.target.value);
    setSaving(true);
    setFailure('');
    try { await saveAlertHour({ uid, discordId }, next); }
    catch { setFailure('알림 시각을 저장하지 못했어요. 인터넷 연결을 확인해 주세요.'); }
    finally { setSaving(false); }
  };

  return <section className="schedule-settings-timer push-settings">
    <h3>📱 휴대폰 알림</h3>
    {push.status === 'granted' && <p>✅ 이 휴대폰에서 알림을 받아요.</p>}
    {push.status === 'default' && <button type="button" className="btn btn-login" disabled={push.busy} onClick={push.enable}>
      {push.busy ? '켜는 중…' : '알림 켜기'}</button>}
    {STATUS_NOTES[push.status] && <p className="push-settings-note">{STATUS_NOTES[push.status]}</p>}
    <label className="push-settings-hour">알림 시각
      <select value={hour ?? ''} disabled={hour === null || saving} onChange={change} aria-label="휴대폰 알림 시각">
        {hour === null && <option value="">불러오는 중…</option>}
        {HOURS.map(h => <option key={h} value={h}>{alertHourLabel(h)}</option>)}
      </select>
    </label>
    <p className="push-settings-note">이 시각까지 인증하지 않은 계획(돈까스·친구 그룹)이 있으면 알려 드려요. 새벽 5시 전은 그날 밤으로 쳐요.
      친구가 깨우거나 같이 집중을 열면 시각과 상관없이 바로 알려 드려요.
      {discordId && ' 디스코드 알림 시간과 같은 값이라, 여기서 바꾸면 디스코드 알림도 같이 바뀌어요.'}</p>
    {push.error && <p role="alert">{push.error}</p>}
    {failure && <p role="alert">{failure}</p>}
  </section>;
}
