import { useEffect, useId, useRef, useState } from 'react';
import { saveScheduleSettings } from '../features/planner/scheduleSettings';
import { plannerDate, rangeForDate } from '../features/planner/scheduleTime.mjs';
import { oppositeDisplayFromHistory } from '../features/planner/oppositeDisplay.mjs';
import { useTimerPopupPreference, useTimerCompactPreference, useStudyGapPreference, useTimerPopupPosition, useTimerSwitchPreference,
  useFlowRestPreference } from '../features/planner/timerPreferences';
import { useEditableCopy } from '../features/copy/useEditableCopy';
import DiscordLinkSection from './DiscordLinkSection';
import { useSettingHelp } from './SettingHelp';
import { PushSettingsSection } from './push/PushSettings';
import { isWebApp } from '../lib/platform';
import { useDevModeTaps } from '../features/devMode/devMode';
export default function ScheduleSettings({ uid, history, ready, error, onClose, discord, serverInfo, push }) {
  const copy = useEditableCopy('settings');
  const help = useSettingHelp(copy.editing);
  const devTaps = useDevModeTaps();
  const labelWithHelp = (labelKey, noteKey) => <span className="setting-help-label">{copy.field(labelKey)}{help.button(noteKey, copy.value(labelKey))}</span>;
  const close = () => {if (!saving && copy.canClose()) onClose();};
  const [timerPopupEnabled, setTimerPopupEnabled] = useTimerPopupPreference(uid);
  const [timerCompactEnabled, setTimerCompactEnabled] = useTimerCompactPreference(uid);
  const [timerPopupPosition, setTimerPopupPosition] = useTimerPopupPosition(uid);
  const [studyGapEnabled, setStudyGapEnabled] = useStudyGapPreference(uid);
  const [timerSwitchEnabled, setTimerSwitchEnabled] = useTimerSwitchPreference(uid);
  const [flowRestEnabled, setFlowRestEnabled] = useFlowRestPreference(uid);
  const [timerFailure, setTimerFailure] = useState('');
  const saveTimerPreference = apply => {
    try { apply(); setTimerFailure(''); }
    catch { setTimerFailure('타이머 설정을 저장하지 못했습니다. 이 기기의 저장 공간 접근을 확인해 주세요.'); }
  };
  const current = rangeForDate(history, plannerDate());
  const display = oppositeDisplayFromHistory(history);
  const [startHour, setStartHour] = useState(current.startHour);
  const [endHour, setEndHour] = useState(current.endHour);
  const [plannerOppositeDisplay, setPlannerOppositeDisplay] = useState(display.plannerOppositeDisplay);
  const [controlOppositeDisplay, setControlOppositeDisplay] = useState(display.controlOppositeDisplay);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const dialog = useRef(null);
  const formId = useId();
  const popupId = useId();
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!node.open) node.showModal();
    return () => { if (node.open) node.close(); };
  }, []);
  const save = async e => {
    e.preventDefault();
    if (saving || copy.editing || !ready || error) return;
    setSaving(true); setFailure('');
    try { await saveScheduleSettings(uid, { startHour, endHour, plannerOppositeDisplay, controlOppositeDisplay }); onClose(); }
    catch { setFailure('설정을 저장하지 못했습니다. 연결 상태와 Firebase 접근 규칙을 확인해 주세요.'); }
    finally { setSaving(false); }
  };
  const options = Array.from({length:24}, (_,h) => <option key={h} value={h}>{String(h).padStart(2,'0')}:00</option>);
  const displayOptions = <><option value="all">{copy.value('displayAll')}</option><option value="faded">{copy.value('displayFaded')}</option><option value="hidden">{copy.value('displayHidden')}</option><option value="blind">{copy.value('displayBlind')}</option></>;
  return <dialog ref={dialog} className="schedule-settings" onCancel={e => {e.preventDefault();close();}}>
    {/* 제목을 1초 간격 안으로 7번 누르면 숨은 개발자 모드를 켜고 끈다(문구 수정 중에는 제외) */}
    <div className="settings-dialog-heading"><h2 onClick={copy.editing ? undefined : devTaps.tap}>{copy.field('title')}</h2><div inert={saving ? true : undefined}>{copy.actions}</div></div>
    {devTaps.notice && <p role="status" className="dev-mode-notice">{devTaps.notice}</p>}
    {copy.status}
    <section className="schedule-settings-timer">
      <h3>{copy.field('timerHeading')}</h3>
      {/* 별도 타이머 창은 PC 앱에만 있다 */}
      {!isWebApp && <>
      {/* 팝업 기본 위치는 줄을 늘리지 않게 팝업 표시 체크칸 왼쪽의 작은 선택 칸으로 */}
      <div className="schedule-settings-row">
        <label htmlFor={popupId}>{copy.field('timerPopup')}</label>
        <span className="schedule-settings-row-controls">
          <select className="schedule-settings-mini-select" aria-label={copy.value('timerPopupPosition')} title={copy.value('timerPopupPosition')}
            value={timerPopupPosition} disabled={copy.editing} onChange={e => saveTimerPreference(() => setTimerPopupPosition(e.target.value))}>
            <option value="top-left">{copy.value('timerPopupTopLeft')}</option>
            <option value="left">{copy.value('timerPopupLeft')}</option>
            <option value="right">{copy.value('timerPopupRight')}</option>
          </select>
          <input id={popupId} type="checkbox" disabled={copy.editing} checked={timerPopupEnabled}
            onChange={e => saveTimerPreference(() => setTimerPopupEnabled(e.target.checked))} />
        </span>
      </div>
      <label>{copy.field('timerCompact')}<input type="checkbox" disabled={copy.editing} checked={timerCompactEnabled}
        onChange={e => saveTimerPreference(() => setTimerCompactEnabled(e.target.checked))} /></label>
      </>}
      <label>{labelWithHelp('studyGap','studyGapNote')}<input type="checkbox" disabled={copy.editing} checked={studyGapEnabled}
        onChange={e => saveTimerPreference(() => setStudyGapEnabled(e.target.checked))} /></label>
      {help.shown('studyGapNote') && <p>{copy.field('studyGapNote')}</p>}
      <label>{labelWithHelp('timerSwitch','timerSwitchNote')}<input type="checkbox" disabled={copy.editing} checked={timerSwitchEnabled}
        onChange={e => saveTimerPreference(() => setTimerSwitchEnabled(e.target.checked))} /></label>
      {help.shown('timerSwitchNote') && <p>{copy.field('timerSwitchNote')}</p>}
      <label>{labelWithHelp('flowRest','flowRestNote')}<input type="checkbox" disabled={copy.editing} checked={flowRestEnabled}
        onChange={e => saveTimerPreference(() => setFlowRestEnabled(e.target.checked))} /></label>
      {help.shown('flowRestNote') && <p>{copy.field('flowRestNote')}</p>}
      {timerFailure && <p role="alert">{timerFailure}</p>}
    </section>
    {/* 기록 캘린더(하루 시간 범위·반대편 블록 표시) → 디스코드 연동 → 휴대폰 알림 순. 저장·닫기는 맨 아래에 두고 form 속성으로 이 폼을 보낸다. */}
    <form id={formId} className="schedule-settings-calendar" onSubmit={save}>
      <h3 className="schedule-settings-calendar-title setting-help-label">{copy.field('calendarHeading')}{help.button('range', copy.value('calendarHeading'))}</h3>
      {help.shown('range') && <p>{copy.field('rangeNote')}</p>}
      <div className="schedule-settings-hours">
        <label>{copy.field('start')} <select value={startHour} onChange={e => setStartHour(Number(e.target.value))} disabled={saving || copy.editing}>{options}</select></label>
        <label>{copy.field('end')} <select value={endHour} onChange={e => setEndHour(Number(e.target.value))} disabled={saving || copy.editing}>{options}</select></label>
      </div>
      {help.shown('range') && <p>{copy.field('rangeHistory')}</p>}
      {help.shown('range') && (copy.editing || copy.value('dayBoundary')) && <p>{copy.field('dayBoundary')}</p>}
      <div className="schedule-settings-display">
        <label>{copy.field('plannerOpposite')}
          <select value={plannerOppositeDisplay} onChange={e => setPlannerOppositeDisplay(e.target.value)} disabled={saving || copy.editing}>{displayOptions}</select>
        </label>
        <label>{copy.field('controlOpposite')}
          <select value={controlOppositeDisplay} onChange={e => setControlOppositeDisplay(e.target.value)} disabled={saving || copy.editing}>{displayOptions}</select>
        </label>
      </div>
      {copy.editing && <div className="copy-option-editor"><p>선택 항목·버튼 문구</p>
        {['timerPopupPosition','timerPopupTopLeft','timerPopupLeft','timerPopupRight','displayAll','displayFaded','displayHidden','displayBlind','close','save','saving'].map(key => <div key={key}>{copy.field(key)}</div>)}
      </div>}
    </form>
    {discord && <DiscordLinkSection uid={uid} discord={discord} serverInfo={serverInfo} />}
    {push && <PushSettingsSection uid={uid} discordId={discord?.link?.discordId || null} push={push} />}
    {(!ready || error || failure) && <p role="alert">{failure || (error ? '설정을 불러오지 못했습니다. Firebase 규칙에 plannerSettings 접근 허용이 필요합니다.' : '설정을 불러오는 중…')}</p>}
    <div className="schedule-settings-actions">
      <button type="button" className="btn-signout" onClick={close} disabled={saving || copy.busy}>{copy.value('close')}</button>
      <button type="submit" form={formId} className="btn btn-login" disabled={saving || copy.editing || !ready || !!error}>{copy.value(saving ? 'saving' : 'save')}</button>
    </div>
  </dialog>;
}
