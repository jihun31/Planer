import { useEffect, useRef, useState } from 'react';
import { useMediaList } from '../../features/media/useMediaList';
import { calendarToday } from '../../features/calendar/calendarDates.mjs';
import {
  MEDIA_KINDS, MEDIA_LIMITS, MEDIA_MODES, archiveMedia, filterMedia, groupMedia, markMediaSeen,
  mediaFinished, mediaFromForm, moveMediaItem, moveMediaItemTo, progressLabel, restoreMedia, seenLabel, seenToday,
  stepMediaProgress, undoMediaSeen,
} from '../../features/media/mediaList.mjs';

// 메모 탭의 '매체' 화면. 위쪽에서 배움·휴식 중 한쪽을 고르고, 종류(매일·올라올 때만·한 번)별로 묶어
// 오늘 챙길 것을 위에 둔다. 매체 이름을 누르면 링크가 열린다(매일은 열면서 오늘 봄으로).
// 같은 탭의 캘린더와 같은 머리글·대화 상자 모양(event-dialog, calendar-button)을 쓴다.

const ALL = 'all';
const emptyForm = { name: '', url: '', kind: 'upload', mode: 'learn', memo: '', done: '', total: '', unit: '', next: '' };
const NETWORK = '인터넷 연결을 확인해 주세요.';

// 마지막으로 고른 배움·휴식은 이 기기에만 기억한다(저장소를 못 쓰면 배움부터).
const MODE_KEY = 'planer.media.mode';
const savedMode = () => {
  try { return MEDIA_MODES.some(option => option.id === localStorage.getItem(MODE_KEY)) ? localStorage.getItem(MODE_KEY) : 'learn'; }
  catch { return 'learn'; }
};
const rememberMode = mode => { try { localStorage.setItem(MODE_KEY, mode); } catch { /* 저장소를 못 쓰는 창 */ } };

function Segment({ label, options, value, onChange, withAll = false }) {
  const choices = withAll ? [{ id: ALL, label: '전체' }, ...options] : options;
  return <div className="media-segment-field">
    <span className="media-segment-label">{label}</span>
    <div className="media-segment" role="group" aria-label={label}>
      {choices.map(option => <button key={option.id} type="button" aria-pressed={value === option.id}
        onClick={() => onChange(option.id)}>{option.label}</button>)}
    </div>
  </div>;
}

// 저장된 매체 → 입력 칸(숫자는 글자로, 0은 빈칸)
const formOf = item => ({ ...item, done: item.done ? String(item.done) : '', total: item.total ? String(item.total) : '' });

function MediaDialog({ item, defaults, onSave, onArchive, onDelete, onClose }) {
  const dialog = useRef(null);
  const nameInput = useRef(null);
  const [form, setForm] = useState(() => item ? formOf(item) : { ...emptyForm, ...defaults });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    // 링크만 넣으려고 연 경우 링크 칸부터
    (item && !item.url ? dialog.current.querySelector('input[name="url"]') : nameInput.current)?.focus();
  }, [item]);
  const set = field => value => { setFailure(''); setForm(current => ({ ...current, [field]: value })); };
  const run = async (action, message) => {
    setBusy(true); setFailure('');
    try { await action(); }
    catch (error) {
      setFailure(error?.message === 'media-list-full' ? `매체는 ${MEDIA_LIMITS.items}개까지 담을 수 있어요.` : message);
      setBusy(false);
    }
  };
  const save = event => {
    event.preventDefault();
    if (busy) return;
    const result = mediaFromForm(form);
    if (result.error) { setFailure(result.error); return; }
    run(() => onSave(result.value), `저장하지 못했습니다. ${NETWORK}`);
  };
  const remove = () => {
    if (busy || !window.confirm(`'${item.name}'을(를) 목록에서 지울까요?`)) return;
    run(onDelete, `지우지 못했습니다. ${NETWORK}`);
  };
  const once = form.kind === 'once';

  return <dialog ref={dialog} className="event-dialog media-dialog" aria-labelledby="media-dialog-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="event-dialog-heading">
      <h2 id="media-dialog-title">{item ? '매체 수정' : '매체 추가'}</h2>
      <button type="button" className="calendar-icon-button" aria-label="닫기" onClick={onClose} disabled={busy}>×</button>
    </div>
    <form onSubmit={save} noValidate>
      <fieldset disabled={busy}>
        <label>이름<input ref={nameInput} name="name" maxLength={MEDIA_LIMITS.name} value={form.name}
          placeholder="예: 유튜브 ○○ 채널, Valley ○○ 강의" onChange={event => set('name')(event.target.value)} /></label>
        <label><span>링크 <span className="calendar-muted">없으면 비워 두기</span></span>
          <input name="url" value={form.url} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}
            placeholder="youtube.com/@채널 처럼 주소만 붙여 넣어도 돼요" onChange={event => set('url')(event.target.value)} /></label>
        <div className="media-kind-field">
          <Segment label="종류" options={MEDIA_KINDS} value={form.kind} onChange={set('kind')} />
          <p className="calendar-muted media-kind-help">
            {form.kind === 'daily' ? '매일 챙겨 봐요. 오늘 봄을 누르면 내일 다시 위로 올라와요.'
              : form.kind === 'upload' ? '새 글·영상이 올라올 때만 봐요. 마지막으로 본 날을 보여 줘요.'
                : '강의·책처럼 한 번 끝까지 봐요. 어디까지 봤는지 적어 둬요.'}
          </p>
        </div>
        <Segment label="구분" options={MEDIA_MODES} value={form.mode} onChange={set('mode')} />
        {once && <>
          <div className="media-progress-field">
            <span className="media-segment-label">진행</span>
            <input name="done" aria-label="본 만큼" inputMode="numeric" value={form.done} placeholder="0"
              onChange={event => set('done')(event.target.value)} />
            <span aria-hidden="true">/</span>
            <input name="total" aria-label="전체" inputMode="numeric" value={form.total} placeholder="전체"
              onChange={event => set('total')(event.target.value)} />
            <input name="unit" aria-label="단위" maxLength={MEDIA_LIMITS.unit} value={form.unit} placeholder="강"
              onChange={event => set('unit')(event.target.value)} />
          </div>
          <label><span>다음에 볼 곳 <span className="calendar-muted">선택</span></span>
            <input name="next" maxLength={MEDIA_LIMITS.next} value={form.next}
              placeholder="예: 13강 매매일지부터" onChange={event => set('next')(event.target.value)} /></label>
        </>}
        <label><span>메모 <span className="calendar-muted">선택</span></span>
          <input name="memo" maxLength={MEDIA_LIMITS.memo} value={form.memo}
            placeholder="예: 출퇴근길에" onChange={event => set('memo')(event.target.value)} /></label>
      </fieldset>
      {failure && <p className="calendar-error" role="alert">{failure}</p>}
      <div className="event-dialog-footer">
        {item && <div className="media-dialog-extra">
          <button type="button" className="calendar-button calendar-danger" disabled={busy} onClick={remove}>삭제</button>
          {item.kind === 'once' && <button type="button" className="calendar-button" disabled={busy}
            onClick={() => run(onArchive, `옮기지 못했습니다. ${NETWORK}`)}>{item.archived ? '되살리기' : '다 봄'}</button>}
        </div>}
        <div className="event-dialog-actions">
          <button type="button" className="calendar-button" onClick={onClose} disabled={busy}>취소</button>
          <button type="submit" className="calendar-button calendar-primary" disabled={busy}>
            {busy ? '저장 중…' : item ? '변경 저장' : '추가'}
          </button>
        </div>
      </div>
    </form>
  </dialog>;
}

// 현지 날짜. 자정을 넘기거나 다시 화면으로 돌아오면 바뀐다(어제 본 '매일'이 다시 위로 올라온다).
function useToday(now) {
  const [today, setToday] = useState(() => calendarToday(now()));
  useEffect(() => {
    const refresh = () => setToday(calendarToday(now()));
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [now]);
  return today;
}

const realNow = () => new Date();

export default function MediaTab({ uid }) {
  return <MediaPicker media={useMediaList(uid)} />;
}

// 각 매체 줄의 종류별 상태(본 날·진행)
function MediaStatus({ item, today }) {
  if (item.kind === 'upload') {
    return <span className={`media-seen ${seenToday(item, today) ? 'media-seen-today' : ''}`}>{seenLabel(item.lastSeen, today)}</span>;
  }
  if (item.kind === 'daily') return seenToday(item, today) ? <span className="media-seen media-seen-today">오늘 봄</span> : null;
  const progress = progressLabel(item);
  return progress ? <span className="media-progress-text">{progress}</span> : null;
}

// media: useMediaList의 결과 { items, loading, error, add, update, change, remove, reorder }
// now: 지금 시각(테스트에서 날짜를 바꿔 보려고 받는다)
export function MediaPicker({ media, now = realNow }) {
  const today = useToday(now);
  const [kind, setKind] = useState(ALL);
  const [mode, setModeState] = useState(savedMode);
  const setMode = value => { setModeState(value); rememberMode(value); };
  const [ordering, setOrdering] = useState(false);
  const [dialog, setDialog] = useState(null); // null | { item } (item 없으면 추가)
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState(() => new Set());
  const [failure, setFailure] = useState('');
  // 끌어서 옮기는 중인 항목과 지금 놓일 자리. 포인터 이벤트는 다시 그리기 전에 이어서 올 수 있어 ref에도 둔다.
  const [drag, setDragState] = useState(null);
  const dragRef = useRef(null);
  const setDrag = value => { dragRef.current = value; setDragState(value); };
  // 저장이 끝날 때까지 옮긴 순서를 먼저 보여 준다. 서버에서 새 목록이 오면(base와 달라지면) 그 목록을 쓴다.
  const [pending, setPending] = useState(null);

  const items = pending?.base === media.items ? pending.items : media.items;
  // 배움·휴식은 섞지 않는다. 보관한 것(다 본 것)도 고른 쪽만.
  const inMode = filterMedia(items, { mode });
  const active = inMode.filter(item => !item.archived);
  const archived = inMode.filter(item => item.archived);
  const filtered = filterMedia(active, { kind });
  const preview = drag && drag.overId !== drag.id ? moveMediaItemTo(filtered, drag.id, drag.overId) : filtered;
  const groups = groupMedia(preview, today);
  const groupOf = new Map(groupMedia(filtered, today).flatMap(group => group.items.map(item => [item.id, group])));
  const filtering = kind !== ALL;
  const modeLabel = MEDIA_MODES.find(option => option.id === mode).label;
  // 맨 위 강조는 아직 볼 것에만. 오늘 이미 본 매일만 남았으면 강조하지 않는다.
  const topId = !ordering && groups[0]?.id !== 'seen' ? groups[0]?.items[0]?.id : null;

  const saveOrder = async reorder => {
    if (busy) return;
    setPending({ base: media.items, items: reorder(items) });
    setBusy(true); setFailure('');
    try { await media.reorder(reorder); }
    catch { setPending(null); setFailure(`순서를 저장하지 못했습니다. ${NETWORK}`); }
    finally { setBusy(false); }
  };
  // ↑↓는 같은 묶음 안에서만 움직인다(묶음 순서는 종류가 정한다).
  const move = (id, delta) => saveOrder(list => moveMediaItem(list, id, delta, groupOf.get(id).items.map(item => item.id)));

  const startDrag = id => event => {
    if (busy || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    // 마우스는 손잡이 밖으로 나가도 계속 따라가게 잡는다(터치는 브라우저가 알아서 잡는다).
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* 이미 끝난 포인터 */ }
    setDrag({ id, overId: id });
  };
  const dragMove = event => {
    const current = dragRef.current;
    if (!current) return;
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-media-id]');
    const overId = row?.dataset.mediaId;
    if (overId && overId !== current.overId && groupOf.get(overId) === groupOf.get(current.id)) setDrag({ ...current, overId });
  };
  const endDrag = () => {
    const current = dragRef.current;
    if (!current) return;
    setDrag(null);
    if (current.overId !== current.id) saveOrder(list => moveMediaItemTo(list, current.id, current.overId));
  };

  // 봄·되돌리기·+1·다 봄·되살리기: 그 줄만 잠깐 잠그고 최신 값 기준으로 저장한다.
  const changeItem = async (id, change) => {
    if (rowBusy.has(id)) return;
    setRowBusy(current => new Set(current).add(id)); setFailure('');
    try { await media.change(id, change); }
    catch { setFailure(`저장하지 못했습니다. ${NETWORK}`); }
    finally { setRowBusy(current => { const next = new Set(current); next.delete(id); return next; }); }
  };

  const closeDialog = () => setDialog(null);
  const editItem = item => () => setDialog({ item });
  // 매일은 이름을 눌러 열면 바로 오늘 봄(열기는 막지 않는다).
  const openItem = item => () => {
    if (item.kind === 'daily' && !seenToday(item, today)) changeItem(item.id, markMediaSeen(today));
  };

  const quickAction = item => {
    const label = item.name;
    const disabled = rowBusy.has(item.id);
    if (item.kind === 'once') {
      return mediaFinished(item)
        ? <button type="button" className="media-quick" disabled={disabled} aria-label={`${label} 다 봄`}
          onClick={() => changeItem(item.id, archiveMedia)}>다 봄</button>
        : <button type="button" className="media-quick" disabled={disabled} aria-label={`${label} 진행 +1`}
          onClick={() => changeItem(item.id, stepMediaProgress(1))}>+1</button>;
    }
    if (seenToday(item, today)) {
      return <button type="button" className="media-quick media-quick-undo" disabled={disabled} aria-label={`${label} 본 것 되돌리기`}
        onClick={() => changeItem(item.id, undoMediaSeen)}>되돌리기</button>;
    }
    // 매일은 이름을 눌러 열 때만 오늘 봄이 된다(따로 누르는 버튼은 두지 않는다).
    return item.kind === 'daily' ? null
      : <button type="button" className="media-quick" disabled={disabled} aria-label={`${label} 봄`}
        onClick={() => changeItem(item.id, markMediaSeen(today))}>봄</button>;
  };

  const row = (item, group, index) => {
    const top = item.id === topId;
    const seen = group.id === 'seen';
    return <li key={item.id} data-media-id={item.id}
      className={`media-row ${top ? 'media-row-top' : ''} ${seen ? 'media-row-seen' : ''} ${drag?.id === item.id ? 'media-row-drag' : ''}`}
      aria-label={top ? `지금은 이것: ${item.name}` : undefined}>
      {ordering && <button type="button" className="media-drag" aria-label={`${item.name} 끌어서 순서 바꾸기`} title="끌어서 순서 바꾸기"
        disabled={busy} onPointerDown={startDrag(item.id)} onPointerMove={dragMove} onPointerUp={endDrag}
        onPointerCancel={() => setDrag(null)}>⠿</button>}
      <div className="media-row-main">
        {top && <span className="media-top-badge">지금은 이것</span>}
        {item.url && !ordering
          ? <a className="media-row-name media-row-link" href={item.url} target="_blank" rel="noopener noreferrer"
            title={item.kind === 'daily' ? '열면서 오늘 봄으로' : '링크 열기'} onClick={openItem(item)}>
            {item.name}</a>
          : <span className="media-row-name">{item.name}</span>}
        {(item.kind !== 'once' || progressLabel(item) || item.memo) && <span className="media-row-meta">
          <MediaStatus item={item} today={today} />
          {item.memo && <span className="media-memo">{item.memo}</span>}
        </span>}
        {item.kind === 'once' && item.total > 0 && <span className="media-progress-bar" role="progressbar"
          aria-label={`${item.name} 진행`} aria-valuemin={0} aria-valuemax={item.total} aria-valuenow={item.done}>
          <span style={{ width: `${Math.round(item.done / item.total * 100)}%` }} />
        </span>}
        {item.kind === 'once' && item.next && <span className="media-next">다음: {item.next}</span>}
      </div>
      {ordering ? <div className="media-row-actions">
        <button type="button" className="media-icon-btn" aria-label={`${item.name} 위로`} disabled={busy || index === 0}
          onClick={() => move(item.id, -1)}>↑</button>
        <button type="button" className="media-icon-btn" aria-label={`${item.name} 아래로`} disabled={busy || index === group.items.length - 1}
          onClick={() => move(item.id, 1)}>↓</button>
      </div> : <div className="media-row-actions">
        {quickAction(item)}
        {!item.url && <button type="button" className="media-link-btn" onClick={editItem(item)}>링크 넣기</button>}
        <button type="button" className="media-icon-btn" aria-label={`${item.name} 수정`} title="수정" onClick={editItem(item)}>✎</button>
      </div>}
    </li>;
  };

  return <section className="media-tab" aria-label="매체">
    <header className="media-toolbar">
      <h1 className="media-title">지금 볼 매체</h1>
      <div className="media-toolbar-actions">
        {ordering
          ? <button type="button" className="calendar-button calendar-primary" onClick={() => { setOrdering(false); setDrag(null); }}>완료</button>
          : <>
            {active.length > 1 && <button type="button" className="calendar-button" onClick={() => setOrdering(true)}>순서 변경</button>}
            <button type="button" className="calendar-button calendar-primary" disabled={media.loading}
              onClick={() => setDialog({ item: null })}>＋ 추가</button>
          </>}
      </div>
    </header>

    <div className="media-mode" role="group" aria-label="배움·휴식">
      {MEDIA_MODES.map(option => <button key={option.id} type="button" aria-pressed={mode === option.id}
        disabled={ordering && busy} onClick={() => setMode(option.id)}>{option.label}</button>)}
    </div>

    {(active.length > 0 || filtering) && <div className="media-filters">
      <Segment label="종류" options={MEDIA_KINDS} value={kind} onChange={setKind} withAll />
    </div>}

    {media.error && <p className="calendar-error" role="alert">매체 목록을 불러오지 못했습니다. {NETWORK}</p>}
    {failure && <p className="calendar-error" role="alert">{failure}</p>}
    {ordering && <p className="calendar-muted">⠿를 끌거나 ↑↓를 누르면 바로 저장돼요. 같은 묶음 안에서만 자리를 바꿔요.</p>}

    {media.loading ? null
      : inMode.length === 0 ? <div className="media-empty">
        <p>{mode === 'learn'
          ? '강의·공부 채널·책처럼 배우려고 보는 것을 담아 두면, 남는 시간에 여기서 바로 골라 열 수 있어요.'
          : '넷플릭스·음악·편하게 보는 채널처럼 쉬려고 보는 것을 담아 두면, 여기서 바로 골라 열 수 있어요.'}</p>
        <button type="button" className="calendar-button calendar-primary" onClick={() => setDialog({ item: null })}>{modeLabel} 매체 추가</button>
      </div>
      : groups.length === 0 ? <div className="media-empty">
        {filtering
          ? <><p>이 조건에 맞는 매체가 없어요.</p>
            <button type="button" className="calendar-button" onClick={() => setKind(ALL)}>조건 풀기</button></>
          : <p>지금 볼 매체를 모두 다 봤어요. 아래 다 본 것에서 되살릴 수 있어요.</p>}
      </div>
      : <div className={`media-list ${drag ? 'media-dragging' : ''}`} aria-label={ordering ? '매체 순서' : '매체 목록'}>
        {groups.map(group => <section key={group.id} className={`media-group media-group-${group.id}`} aria-label={group.label}>
          <h2 className="media-group-title">{group.label}<span>{group.items.length}</span></h2>
          <ol>{group.items.map((item, index) => row(item, group, index))}</ol>
        </section>)}
      </div>}

    {!ordering && archived.length > 0 && <details className="media-archive">
      <summary>다 본 것 {archived.length}개</summary>
      <ol className="media-list">
        {archived.map(item => <li key={item.id} data-media-id={item.id} className="media-row media-row-seen">
          <div className="media-row-main">
            <span className="media-row-name">{item.name}</span>
            {progressLabel(item) && <span className="media-row-meta"><span className="media-progress-text">{progressLabel(item)}</span></span>}
          </div>
          <div className="media-row-actions">
            <button type="button" className="media-quick" disabled={rowBusy.has(item.id)} aria-label={`${item.name} 되살리기`}
              onClick={() => changeItem(item.id, restoreMedia)}>되살리기</button>
            <button type="button" className="media-icon-btn" aria-label={`${item.name} 수정`} title="수정" onClick={editItem(item)}>✎</button>
          </div>
        </li>)}
      </ol>
    </details>}

    {dialog && <MediaDialog item={dialog.item} onClose={closeDialog}
      defaults={{ ...(kind !== ALL && { kind }), mode }}
      onSave={async value => { await (dialog.item ? media.update(dialog.item.id, value) : media.add(value)); closeDialog(); }}
      onArchive={async () => { await media.change(dialog.item.id, dialog.item.archived ? restoreMedia : archiveMedia); closeDialog(); }}
      onDelete={async () => { await media.remove(dialog.item.id); closeDialog(); }} />}
  </section>;
}
