import { useEffect, useRef, useState } from 'react';
import { useRestActive } from '../../features/groups/focusPopupStore';
import { publishTimerQuestion, useRunningTimerStart } from '../../features/planner/runningTimer';
import { clockLabel, plannerDate, timerSegments } from '../../features/planner/scheduleTime.mjs';
import { forgetTimer, keepTimer } from '../../features/planner/timerKeeper';
import { saveTimerRecord } from '../../features/planner/timerRecords';
import { sendTimerRecord } from '../../features/planner/timerSaves';
import { useTimerRecovery } from '../../features/planner/useTimerRecovery';
import TimerSaveAlert from './TimerSaveAlert';
import { fmtMins } from './plannerDisplay.mjs';

const MINUTE = 60000;
const dayClock = ts => `${plannerDate(ts) === plannerDate() ? '' : `${new Date(ts).getMonth() + 1}월 ${new Date(ts).getDate()}일 `}${clockLabel(ts)}`;
// datetime-local 칸의 값(이 기기 시각, 분까지)
const inputTime = ts => `${new Date(ts - new Date(ts).getTimezoneOffset() * MINUTE).toISOString().slice(0, 16)}`;

// 켜 둔 채 꺼진 타이머를 어떻게 할지 묻는 창. 꺼져 있던 시간은 사용자가 고르기 전에는 기록하지 않는다.
function RecoveryDialog({ uid, timer, failed, onResume, onRecorded, onAnswer }) {
  const dialog = useRef(null);
  useEffect(() => { const node = dialog.current; if (!node.open) node.showModal(); return () => node.close(); }, []);
  const { startTs, control, metadata, seenTs } = timer;
  const [end, setEnd] = useState(() => inputTime(Math.round(Math.max(startTs, seenTs) / MINUTE) * MINUTE));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // 다른 타이머나 휴식이 켜져 있으면 이어서 할 수 없다. 기록하거나 버리는 것은 된다.
  const running = useRunningTimerStart(uid) !== null;
  const resting = useRestActive();
  const endTs = new Date(end).getTime();
  const segments = endTs <= Date.now() + MINUTE ? timerSegments(startTs, endTs) : [];
  const minutes = segments.reduce((sum, segment) => sum + segment.endMin - segment.startMin, 0);
  const record = async event => {
    event.preventDefault();
    if (busy || !minutes) return;
    setBusy(true); setError('');
    const data = { startTs, control, segments, metadata };
    keepTimer(uid, data);
    try {
      await sendTimerRecord(uid, data, (...args) => saveTimerRecord(uid, ...args));
      if (!control) onRecorded?.(startTs, endTs);
      onAnswer();
    } catch {
      setError('기록을 저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.');
      setBusy(false);
    }
  };
  return <dialog ref={dialog} className="study-gap-dialog timer-recovery-dialog" aria-labelledby="timer-recovery-title" onCancel={event => event.preventDefault()}>
    <h2 id="timer-recovery-title">켜 둔 타이머가 남아 있어요</h2>
    <form onSubmit={record}>
      <p><strong>{metadata.activityName || metadata.customName}</strong> · {dayClock(startTs)} 시작 · 마지막으로 켜져 있던 시각 {dayClock(seenTs)}</p>
      <p>꺼져 있던 시간은 자동으로 기록하지 않아요. 「이어서 하기」를 누르면 {dayClock(startTs)}부터 계속한 것으로 재고, 꺼져 있던 시간도 들어가요.</p>
      <label>끝난 시각<input type="datetime-local" value={end} min={inputTime(startTs)} max={inputTime(Date.now())} disabled={busy}
        onChange={event => setEnd(event.target.value)} required /></label>
      {(error || failed) && <p role="alert">{error || '이어서 하지 못했어요. 켜 둔 타이머를 먼저 정지해 주세요.'}</p>}
      <div className="study-gap-actions">
        <button type="button" className="study-gap-cancel" disabled={busy} onClick={() => { forgetTimer(uid, timer); onAnswer(); }}>버리기</button>
        <button type="button" disabled={busy || running || resting} onClick={onResume}>이어서 하기</button>
        <button type="submit" className="study-gap-primary" disabled={busy || !minutes}>{busy ? '저장 중…' : minutes ? `${fmtMins(minutes)} 기록` : '기록'}</button>
      </div>
    </form>
  </dialog>;
}

// 앱이 꺼지며 남은 타이머를 되살리는 곳. 앱 전체에 하나, 계정마다 key로 새로 그린다.
// onResume(timer, onFail): 그 타이머를 원래 화면(기록·통제)에서 이어서 켠다. onRecorded(시작, 끝): 공부 기록을 남긴 뒤 부른다.
export default function TimerRecovery({ uid, onResume, onRecorded }) {
  const [questions, answer] = useTimerRecovery(uid);
  const [resuming, setResuming] = useState(null); // { question, failed }
  const question = questions[0];
  const resumed = useRunningTimerStart(uid) === question?.timer.startTs;
  // 타이머 화면이 이어받아 켠 뒤에 놓는다. 먼저 놓으면 다른 창이 꺼진 타이머로 보고 또 묻는다.
  useEffect(() => { if (question && resumed) answer(question); }, [question, resumed, answer]);
  // 답하기 전에는 이 타이머로 쌓은 레이드 기여도를 줄이지 않는다.
  const waiting = questions.some(item => !item.timer.control);
  useEffect(() => (waiting ? publishTimerQuestion() : undefined), [waiting]);
  const attempt = resuming?.question === question ? resuming : null;
  return <>
    <TimerSaveAlert uid={uid} />
    {question && !resumed && !(attempt && !attempt.failed) && <RecoveryDialog key={`${question.timer.control}-${question.timer.startTs}`}
      uid={uid} timer={question.timer} failed={Boolean(attempt)} onRecorded={onRecorded} onAnswer={() => answer(question)}
      onResume={() => { setResuming({ question, failed: false }); onResume(question.timer, () => setResuming({ question, failed: true })); }} />}
  </>;
}
