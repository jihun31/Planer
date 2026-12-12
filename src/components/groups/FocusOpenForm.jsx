import { useState } from 'react';
import {
  FOCUS_LENGTHS,
  FOCUS_START_CHOICES,
  FOCUS_THEMES,
  FOCUS_TITLE_MAX,
  focusLengthError,
  focusStartOffset,
  focusThemeOf,
  focusTitleError,
} from '../../features/groups/focusSessionModel.mjs';

/** 켜고 끄는 스위치(같이 집중 화면 공용). 기본 켜짐인 "내 과목 공개하기"에 쓴다. */
export function SubjectSwitch({ checked, onChange, disabled = false }) {
  return (
    <div className="fs-toggle">
      <div>
        <b>내 과목 공개하기</b>
        <p className="fs-muted">끄면 친구들에게는 활동 이름 대신 "집중 중"만 보여요</p>
      </div>
      <button type="button" role="switch" className="fs-switch" aria-checked={checked} aria-label="내 과목 공개하기"
        disabled={disabled} onClick={() => onChange(!checked)} />
    </div>
  );
}

/**
 * 방장이 같이 집중 세션을 연다: 이름·길이·시작 시점·테마·과목 공개.
 * again이 있으면 끝난 세션의 '한 번 더': 그 세션의 이름·길이·테마를 미리 채우고, 취소(onCancel)할 수 있다.
 */
export default function FocusOpenForm({ busy, onOpen, again = null, onCancel = null }) {
  const presetLength = again && FOCUS_LENGTHS.includes(again.durationMin) ? again.durationMin : again ? 'custom' : 50;
  const [title, setTitle] = useState(again?.title || '같이 집중');
  const [length, setLength] = useState(presetLength);
  const [customLength, setCustomLength] = useState(presetLength === 'custom' ? String(again.durationMin) : '60');
  const [start, setStart] = useState('now');
  const [startMin, setStartMin] = useState('20');
  const [theme, setTheme] = useState(() => focusThemeOf(again?.theme));
  const [showSubject, setShowSubject] = useState(true);
  const [notify, setNotify] = useState(true);

  const minutes = length === 'custom' ? customLength : String(length);
  const offset = focusStartOffset(start, startMin);
  const error = focusTitleError(title) || focusLengthError(minutes) || offset.error;
  const startText = `${start === 'custom' ? `${startMin}분 후` : FOCUS_START_CHOICES.find((c) => c.id === start).label} 시작`;

  const submit = (e) => {
    e.preventDefault();
    const fresh = focusStartOffset(start, startMin);
    if (error || fresh.error || busy) return;
    onOpen({ title: title.trim(), theme: theme.id, durationMin: Number(minutes), startOffsetSec: fresh.sec, notify, showSubject });
  };

  return (
    <form className="fs-card" onSubmit={submit} aria-label={again ? '다음 세션 정하기' : '같이 집중 세션 열기'}>
      <h3>{again ? '👍 한 번 더 · 다음 세션 정하기' : '🔥 같이 집중 세션 열기'}</h3>
      <p className="fs-muted">
        {again
          ? '길이와 시작 시간을 정해 열면, "한 번 더"를 누른 친구들은 자동으로 참여하고 다른 친구들에게는 알림이 가요.'
          : '세션을 열면 그룹 친구들에게 알림이 가요(끌 수 있어요). 각자 학습 타이머를 켜면 "집중 중"으로 앉아요.'}
      </p>
      <label className="fs-field">
        <span className="fs-lab">세션 이름</span>
        <input type="text" className="fs-input" value={title} maxLength={FOCUS_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="fs-two">
        <div className="fs-field" role="group" aria-label="길이">
          <span className="fs-lab">길이</span>
          <div className="fs-chips">
            {FOCUS_LENGTHS.map((m) => (
              <button key={m} type="button" className="fs-chip" aria-pressed={length === m} onClick={() => setLength(m)}>{m}분</button>
            ))}
            <button type="button" className="fs-chip" aria-pressed={length === 'custom'} onClick={() => setLength('custom')}>직접 입력</button>
          </div>
          {length === 'custom' && (
            <label className="fs-row">
              <input type="text" inputMode="numeric" className="fs-input is-short" aria-label="길이(분)" value={customLength}
                onChange={(e) => setCustomLength(e.target.value.replace(/\D/g, '').slice(0, 4))} />
              분
            </label>
          )}
        </div>
        <div className="fs-field" role="group" aria-label="시작">
          <span className="fs-lab">시작</span>
          <div className="fs-chips">
            {FOCUS_START_CHOICES.map((c) => (
              <button key={c.id} type="button" className="fs-chip" aria-pressed={start === c.id} onClick={() => setStart(c.id)}>{c.label}</button>
            ))}
          </div>
          {start === 'custom' && (
            <label className="fs-row">
              <input type="text" inputMode="numeric" className="fs-input is-short" aria-label="시작까지(분)" value={startMin}
                onChange={(e) => setStartMin(e.target.value.replace(/\D/g, '').slice(0, 4))} />
              분 후 시작 <span className="fs-muted">(24시간 안)</span>
            </label>
          )}
        </div>
      </div>
      <div className="fs-field" role="group" aria-label="테마">
        <span className="fs-lab">테마</span>
        <div className="fs-themes">
          {FOCUS_THEMES.map((t) => (
            <button key={t.id} type="button" className="fs-theme" aria-pressed={t.id === theme.id} onClick={() => setTheme(t)}>
              <span className={`fs-theme-thumb is-${t.id}`} aria-hidden="true">{t.icon}</span>
              <span className="fs-theme-name">{t.label}<small>{t.hint}</small></span>
            </button>
          ))}
        </div>
      </div>
      <SubjectSwitch checked={showSubject} onChange={setShowSubject} />
      <p className="fs-muted" aria-live="polite">
        {error || `"${title.trim()}" · ${minutes}분 · ${startText} · ${theme.label} 테마 · 과목 ${showSubject ? '공개' : '비공개'}${notify ? '' : ' · 알리지 않음'}`}
      </p>
      <div className="fs-row">
        <button type="submit" className="fs-btn is-warm" disabled={Boolean(error) || busy}>
          {again ? '다음 세션 열기' : '세션 열기'}
        </button>
        <span className="fs-notify" title="끄면 알림 없이 세션만 열려요. 친구는 같이 집중 화면에서 보고 참가할 수 있어요">
          친구들에게 알리기
          <button type="button" role="switch" className="fs-switch" aria-checked={notify} aria-label="친구들에게 알리기" onClick={() => setNotify(!notify)} />
        </span>
        {onCancel && <button type="button" className="fs-btn is-ghost" disabled={busy} onClick={onCancel}>{again ? '한 번 더 취소' : '닫기'}</button>}
      </div>
    </form>
  );
}
