import { useEffect, useRef, useState } from 'react';
import { useRestActive } from '../../features/groups/focusPopupStore';
import { publishTimerQuestion, useRunningTimerStart } from '../../features/planner/runningTimer';
import { clockLabel, plannerDate, segmentTimes, timerSegments } from '../../features/planner/scheduleTime.mjs';
import { previewTimerRecord, saveTimerRecord } from '../../features/planner/timerRecords';
import { pendingOverlaps } from '../../features/planner/timerKeeper';
import { discardTimerSave, openTimerSaves, sendTimerRecord, useTimerSaves } from '../../features/planner/timerSaves';
import TimerSaveAlert from './TimerSaveAlert';
import { dateClock, fmtMins, segmentMinutes } from './plannerDisplay.mjs';

const MINUTE = 60000;
const dayClock = ts => (plannerDate(ts) === plannerDate() ? clockLabel(ts) : dateClock(ts));
// datetime-local 칸의 값(이 기기 시각, 분까지. 초는 버린다)
const inputTime = ts => new Date(ts - new Date(ts).getTimezoneOffset() * MINUTE).toISOString().slice(0, 16);
const nameOf = ({ metadata }) => metadata.activityName || metadata.customName;

// 켜 둔 채 꺼진 타이머를 어떻게 할지 묻는 창. 꺼져 있던 시간은 사용자가 고르기 전에는 기록하지 않는다.
// onHold: 답을 저장하기 시작했다(끝날 때까지 창을 남긴다). onDone: 답이 끝났다.
function RecoveryDialog({ item, failed, onResume, onRecorded, onHold, onDone }) {
  const dialog = useRef(null);
  useEffect(() => { const node = dialog.current; if (!node.open) node.showModal(); return () => node.close(); }, []);
  const { uid, data: { startTs, control, metadata, seenTs } } = item;
  // 기본값도 고를 수 있는 마지막 시각(지금)을 넘지 않는다. 바로 다시 켰거나 시계가 뒤로 갔어도 그대로 기록할 수 있게.
  const [end, setEnd] = useState(() => inputTime(Math.min(Date.now(), Math.round(Math.max(startTs, seenTs) / MINUTE) * MINUTE)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [plan, setPlan] = useState(null); // { end, minutes, waits }: 이미 기록한 시간을 뺀 분량, 뺀 시간에 서버가 아직 받지 않은 기록이 있는지
  const [recorded, setRecorded] = useState(null); // 보여 준 분량과 다르게 남았을 때 실제로 남긴 분
  // 다른 타이머나 휴식이 켜져 있으면 이어서 할 수 없다. 기록하거나 버리는 것은 된다.
  const running = useRunningTimerStart(uid) !== null;
  const resting = useRestActive();
  const endTs = new Date(end).getTime();
  const minutes = endTs <= Date.now() ? segmentMinutes(timerSegments(startTs, endTs)) : 0;
  const left = plan?.end === end ? plan.minutes : minutes;
  // 남길 것이 없어도 겹친 기록이 거절될 수 있으면 기록할 수 있다(timerSaves가 결과를 지켜보고 채운다).
  const waits = plan?.end === end && plan.waits;
  // 앞서 저장이 거절된 기록이면, 그사이 지운 시간은 끝난 시각을 바꿔도 남기지 않는다.
  const cut = useTimerSaves().find(({ id }) => id === item.id)?.data.cut;
  useEffect(() => {
    let active = true;
    const segments = timerSegments(startTs, new Date(end).getTime());
    if (segments.length) void previewTimerRecord(uid, { startTs, control, segments, cut }).then(next => { if (active) setPlan({ end, minutes: segmentMinutes(next.segments), waits: pendingOverlaps(next).length > 0 }); });
    return () => { active = false; };
  }, [uid, startTs, control, end, cut]);
  const record = async event => {
    event.preventDefault();
    if (busy || (!left && !waits)) return;
    setBusy(true); setError(''); onHold();
    const segments = timerSegments(startTs, endTs);
    let planned = segments;
    const save = (data, options) => saveTimerRecord(uid, data, { ...options, onPlan: next => { planned = next.segments; options.onPlan(next); } });
    try {
      await sendTimerRecord(uid, { startTs, control, segments, metadata }, save);
      if (!control) onRecorded?.(startTs, planned.filter(Boolean).map(segmentTimes));
      if (segmentMinutes(planned) === left) onDone();
      else setRecorded(segmentMinutes(planned));
    } catch {
      setError('기록을 저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.');
      setBusy(false);
    }
  };
  const discard = () => {
    if (!window.confirm(`${nameOf(item.data)} 타이머(${dateClock(startTs)} 시작)를 기록하지 않고 버릴까요? 되돌릴 수 없어요.`)) return;
    discardTimerSave(item); onDone();
  };
  return <dialog ref={dialog} className="study-gap-dialog timer-recovery-dialog" aria-labelledby="timer-recovery-title" onCancel={event => event.preventDefault()}>
    <h2 id="timer-recovery-title">켜 둔 타이머가 남아 있어요</h2>
    {recorded !== null ? <>
      <p role="status">{recorded ? `그사이 이미 기록된 시간을 빼고 ${fmtMins(recorded)}만 기록했어요.` : '그사이 모두 이미 기록된 시간이 되어 새로 남긴 기록은 없어요.'}</p>
      <div className="study-gap-actions"><button type="button" className="study-gap-primary" onClick={onDone}>확인</button></div>
    </> : <form onSubmit={record}>
      <p><strong>{nameOf(item.data)}</strong> · {dayClock(startTs)} 시작 · 마지막으로 켜져 있던 시각 {dayClock(seenTs)}</p>
      <p>꺼져 있던 시간은 자동으로 기록하지 않아요. 「이어서 하기」를 누르면 {dayClock(startTs)}부터 계속한 것으로 재고, 꺼져 있던 시간도 들어가요.</p>
      <label>끝난 시각<input type="datetime-local" value={end} min={inputTime(startTs)} max={inputTime(Date.now())} disabled={busy}
        onChange={event => setEnd(event.target.value)} required /></label>
      {!busy && (minutes > left || !left) && <p role="status">{!minutes ? '이 시각까지는 기록할 시간이 없어요. 끝난 시각을 확인해 주세요.'
        : left ? `${fmtMins(minutes)} 중 이미 기록한 ${fmtMins(minutes - left)}은 빼고 ${fmtMins(left)}만 남겨요.`
          : waits ? `${fmtMins(minutes)} 모두 아직 서버로 보내지 못한 기록과 겹쳐요. 「기록」을 누르면 지켜보다가 그 기록이 저장되지 않을 때 이 타이머로 남겨요.`
          : `${fmtMins(minutes)} 모두 이미 기록한 시간이라 남길 것이 없어요. 끝난 시각을 바꾸거나 버려 주세요.`}</p>}
      {(error || failed) && <p role="alert">{error || '이어서 하지 못했어요. 켜 둔 타이머를 먼저 정지해 주세요.'}</p>}
      <div className="study-gap-actions">
        <button type="button" className="study-gap-cancel" disabled={busy} onClick={discard}>버리기</button>
        <button type="button" disabled={busy || Boolean(error) || running || resting} onClick={onResume}>이어서 하기</button>
        <button type="submit" className="study-gap-primary" disabled={busy || (!left && !waits)}>{busy ? '저장 중…' : left ? `${fmtMins(left)} 기록` : '기록'}</button>
      </div>
    </form>}
  </dialog>;
}

// 앱이 꺼지며 남은 타이머를 되살리는 곳. 앱 전체에 하나, 계정마다 key로 새로 그린다.
// onResume(timer, onFail): 그 타이머를 원래 화면(기록·통제)에서 이어서 켠다. 켜지면 상태가 running이 되어 질문이 사라진다.
// onRecorded(시작, 구간들): 공부 기록을 남긴 뒤 실제로 남긴 구간으로 부른다.
export default function TimerRecovery({ uid, onResume, onRecorded }) {
  useEffect(() => openTimerSaves(uid), [uid]);
  const asking = useTimerSaves().filter(item => item.uid === uid && item.status === 'asking');
  const [held, setHeld] = useState(null); // 답을 저장하는 중인 질문
  const [resuming, setResuming] = useState(null); // { id, failed }
  const [, recheckClock] = useState(0);
  // 시작 시각이 지금보다 뒤면 기기 시계가 뒤로 간 것이다. 묻는 창으로 앱을 막지 않고 시계를 맞춘 뒤 다시 확인하게 한다.
  const early = asking.filter(item => item.data.startTs > Date.now());
  const question = held ?? asking.find(item => !early.includes(item));
  const resumingId = resuming?.id;
  const resumed = resumingId && !asking.some(item => item.id === resumingId);
  useEffect(() => { if (resumed) setResuming(null); }, [resumed]);
  // 답하기 전에는 이 타이머로 쌓은 레이드 기여도를 줄이지 않는다.
  const waiting = [...asking, held].some(item => item && !item.data.control);
  useEffect(() => (waiting ? publishTimerQuestion() : undefined), [waiting]);
  const attempt = question && resumingId === question.id ? resuming : null;
  return <>
    <TimerSaveAlert uid={uid} />
    {early.map(item => <div key={item.id} className="update-banner" role="alert">
      <span>⏱ {nameOf(item.data)} 타이머({dateClock(item.data.startTs)} 시작)가 남아 있는데, 기기 시각이 그보다 이르게 맞춰져 있어요. 시계를 맞춘 뒤 다시 확인해 주세요.</span>
      <button type="button" className="btn btn-login" onClick={() => recheckClock(count => count + 1)}>다시 확인</button>
    </div>)}
    {question && (!attempt || attempt.failed) && <RecoveryDialog key={question.id} item={question} failed={Boolean(attempt)} onRecorded={onRecorded}
      onHold={() => setHeld(question)} onDone={() => setHeld(null)}
      onResume={() => { setResuming({ id: question.id, failed: false }); onResume(question.data, () => setResuming({ id: question.id, failed: true })); }} />}
  </>;
}
