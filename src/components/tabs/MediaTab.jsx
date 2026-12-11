import { useEffect, useRef, useState } from 'react';
import { useMediaList } from '../../features/media/useMediaList';
import MusicGallery from '../../features/music/MusicGallery';
import { desktopApi } from '../../lib/platform';
import { calendarToday } from '../../features/calendar/calendarDates.mjs';
import {
  MEDIA_KINDS, MEDIA_LIMITS, MEDIA_MODES, archiveMedia, filterMedia, groupMedia, markMediaSeen, mediaColor,
  mediaFinished, mediaFromForm, mediaInitials, moveMediaItem, moveMediaItemTo, progressLabel, progressPercent, restoreMedia,
  seenToday, stepMediaProgress, storyStatus, undoMediaSeen,
} from '../../features/media/mediaList.mjs';

// 여가 탭. 위쪽에서 매체·작품·음악을 고른다. 매체(C안 · 동그라미 줄)는 배움 아래에 휴식을 이어서 보여 준다.
// 매일·올라올 때만은 인스타 스토리 같은 동그라미 줄(구분선으로 나눔, 누르면 링크가 열리고 오늘 본 것으로 기록),
// 한 번(긴 과정)은 진행 고리 격자로 보여 준다. 고치기·순서 바꾸기는 머리글의 '편집'에서.
// 추가·수정 대화 상자는 같은 탭의 캘린더와 같은 모양(event-dialog, calendar-button)을 쓴다.

const emptyForm = { name: '', url: '', kind: 'upload', mode: 'learn', memo: '', done: '', total: '', unit: '', next: '' };
const NETWORK = '인터넷 연결을 확인해 주세요.';

// 마지막으로 고른 화면은 이 기기에만 기억한다(저장소를 못 쓰거나 예전 값이면 매체).
const MODE_KEY = 'planer.media.mode';
const views = [{ id: 'media', label: '매체' }, { id: 'works', label: '작품' }, { id: 'music', label: '음악' }];
const MODE_HINTS = { learn: '공부하려고 보는 것', rest: '쉬려고 보는 것' };
const savedMode = () => {
  try { return views.some(option => option.id === localStorage.getItem(MODE_KEY)) ? localStorage.getItem(MODE_KEY) : 'media'; }
  catch { return 'media'; }
};
const rememberMode = mode => { try { localStorage.setItem(MODE_KEY, mode); } catch { /* 저장소를 못 쓰는 창 */ } };

function Segment({ label, options, value, onChange }) {
  return <div className="media-segment-field">
    <span className="media-segment-label">{label}</span>
    <div className="media-segment" role="group" aria-label={label}>
      {options.map(option => <button key={option.id} type="button" aria-pressed={value === option.id}
        onClick={() => onChange(option.id)}>{option.label}</button>)}
    </div>
  </div>;
}

// 저장된 매체 → 입력 칸(숫자는 글자로, 0은 빈칸)
const formOf = item => ({ ...item, done: item.done ? String(item.done) : '', total: item.total ? String(item.total) : '' });

function MediaDialog({ item, defaults, today, onSave, onArchive, onUndoSeen, onDelete, onClose }) {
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
            {form.kind === 'daily' ? '매일 챙겨 봐요. 동그라미를 눌러 열면 오늘 본 것으로 회색이 되고, 내일 다시 앞으로 와요.'
              : form.kind === 'upload' ? '새 글·영상이 올라올 때만 봐요. 동그라미를 눌러 열면 본 날을 기록해요.'
                : '강의·책처럼 한 번 끝까지 봐요. 진행 고리로 얼마나 봤는지 보여 줘요.'}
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
          {item.kind !== 'once' && seenToday(item, today) && <button type="button" className="calendar-button" disabled={busy}
            onClick={() => run(onUndoSeen, `되돌리지 못했습니다. ${NETWORK}`)}>오늘 본 것 취소</button>}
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

// 작품 갤러리(electron/gallery.html)는 PC 파일을 쓰므로 격리된 webview로 그대로 보여 준다(electron/gallery-view.cjs).
function WorksGallery() {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let active = true;
    Promise.resolve(desktopApi()?.galleryPageUrl()).then(value => { if (active) setUrl(value || ''); });
    return () => { active = false; };
  }, []);
  if (url === null) return null;
  return url ? <webview className="media-works" src={url} />
    : <div className="media-empty"><p>작품 갤러리는 데스크톱 Planner 앱에서 볼 수 있습니다.</p></div>;
}

// desktop: PC 앱의 화면(작품·음악)을 둘지. 휴대폰 웹앱은 매체만 보이고, 음악 갤러리는 별도 서비스로 연다.
export default function MediaTab({ uid, visible = true, desktop = true }) {
  return <MediaPicker media={useMediaList(uid)} desktop={desktop} music={desktop && visible && <MusicGallery uid={uid} />} />;
}

// 동그라미(매일·올라올 때만): 누르면 링크가 열리고 오늘 본 것으로 기록된다. 편집 중에는 누르면 수정 창.
function Story({ item, today, editing, busy, onOpen, onEdit, mover }) {
  const seen = seenToday(item, today);
  const face = <>
    <span className="media-avatar" style={{ background: mediaColor(item.name) }} aria-hidden="true">
      {mediaInitials(item.name)}{editing && <span className="media-edit-badge">✎</span>}
    </span>
    <span className="media-story-name">{item.name}</span>
    <small className="media-story-status">{item.url || editing ? storyStatus(item, today) : '링크 넣기'}</small>
  </>;
  const className = `media-story media-story-${item.kind} ${seen ? 'media-story-seen' : ''}`;
  return <li data-media-id={item.id} className="media-story-item">
    {item.url && !editing
      ? <a className={className} href={item.url} target="_blank" rel="noopener noreferrer" title={item.name}
        aria-label={`${item.name} 열기, ${storyStatus(item, today)}`} onClick={onOpen} aria-disabled={busy || undefined}>{face}</a>
      : <button type="button" className={className} title={item.name}
        aria-label={editing ? `${item.name} 수정` : `${item.name} 링크 넣기`} onClick={onEdit}>{face}</button>}
    {mover}
  </li>;
}

// 긴 과정 카드: 고리 안에 퍼센트(전체를 모르면 지금까지 본 수), 아래에 이름과 12/40강, +1.
function Course({ item, editing, busy, onEdit, onStep, onFinish, mover }) {
  const percent = progressPercent(item);
  const ring = <span className="media-ring" aria-hidden="true"
    style={{ background: `conic-gradient(var(--primary) ${percent ?? 0}%, var(--primary-light) 0)` }}>
    <span>{percent === null ? `${item.done}${item.unit}` : `${percent}%`}</span>
    {editing && <span className="media-edit-badge">✎</span>}
  </span>;
  const progress = item.total > 0 ? `${item.done}/${item.total}${item.unit}` : item.done > 0 ? `${item.done}${item.unit}까지` : '아직 시작 전';
  return <li data-media-id={item.id} className="media-course">
    {item.url && !editing
      ? <a className="media-course-open" href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`${item.name} 열기`}>
        {ring}<b className="media-course-name">{item.name}</b></a>
      : <button type="button" className="media-course-open" aria-label={editing ? `${item.name} 수정` : `${item.name} 링크 넣기`} onClick={onEdit}>
        {ring}<b className="media-course-name">{item.name}</b></button>}
    <small className="media-course-progress" role="progressbar" aria-label={`${item.name} 진행`}
      aria-valuemin={0} aria-valuemax={item.total || undefined} aria-valuenow={item.done}>{progress}</small>
    {item.next && <small className="media-course-next" title={item.next}>다음: {item.next}</small>}
    {editing ? mover
      : mediaFinished(item)
        ? <button type="button" className="media-quick" disabled={busy} aria-label={`${item.name} 다 봄`} onClick={onFinish}>다 봄</button>
        : <button type="button" className="media-quick" disabled={busy} aria-label={`${item.name} 진행 +1`} onClick={onStep}>+1</button>}
  </li>;
}

// media: useMediaList의 결과 { items, loading, error, add, update, change, remove, reorder }
// now: 지금 시각(테스트에서 날짜를 바꿔 보려고 받는다)
export function MediaPicker({ media, music, desktop = true, now = realNow }) {
  const today = useToday(now);
  const [savedChoice, setModeState] = useState(savedMode);
  const mode = desktop ? savedChoice : 'media';
  const setMode = value => { setModeState(value); rememberMode(value); };
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState(null); // null | { item } 수정 | { item: null, mode } 추가
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState(() => new Set());
  const [failure, setFailure] = useState('');
  const [undo, setUndo] = useState(null); // 방금 동그라미를 눌러 본 것으로 기록한 매체 { id, name }
  // 끌어서 옮기는 중인 항목과 지금 놓일 자리. 포인터 이벤트는 다시 그리기 전에 이어서 올 수 있어 ref에도 둔다.
  const [drag, setDragState] = useState(null);
  const dragRef = useRef(null);
  const setDrag = value => { dragRef.current = value; setDragState(value); };
  // 저장이 끝날 때까지 옮긴 순서를 먼저 보여 준다. 서버에서 새 목록이 오면(base와 달라지면) 그 목록을 쓴다.
  const [pending, setPending] = useState(null);

  useEffect(() => {
    if (!undo) return undefined;
    const timer = window.setTimeout(() => setUndo(null), 8000);
    return () => window.clearTimeout(timer);
  }, [undo]);

  const items = pending?.base === media.items ? pending.items : media.items;
  const shownItems = drag && drag.overId !== drag.id ? moveMediaItemTo(items, drag.id, drag.overId) : items;
  // 배움·휴식은 섞지 않고 위아래로 나눠 보여 준다. 보관한 것(다 본 것)도 각자 아래에.
  const sections = MEDIA_MODES.map(option => {
    const inMode = filterMedia(shownItems, { mode: option.id });
    const active = inMode.filter(item => !item.archived);
    return { ...option, inMode, active, archived: inMode.filter(item => item.archived), groups: groupMedia(active, today) };
  });
  // 순서를 바꿀 수 있는 묶음(같은 배움·휴식의 같은 종류). 끄는 중의 미리보기가 아니라 저장된 순서로 센다.
  const groupOf = new Map(MEDIA_MODES.flatMap(option => groupMedia(filterMedia(items, { mode: option.id }).filter(item => !item.archived), today))
    .flatMap(group => group.items.map(item => [item.id, group])));

  const saveOrder = async reorder => {
    if (busy) return;
    setPending({ base: media.items, items: reorder(items) });
    setBusy(true); setFailure('');
    try { await media.reorder(reorder); }
    catch { setPending(null); setFailure(`순서를 저장하지 못했습니다. ${NETWORK}`); }
    finally { setBusy(false); }
  };
  // 앞·뒤로는 같은 묶음(매일·올라올 때만·긴 과정) 안에서만 움직인다(묶음 순서는 종류가 정한다).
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
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-media-id]');
    const overId = target?.dataset.mediaId;
    if (overId && overId !== current.overId && groupOf.get(overId) === groupOf.get(current.id)) setDrag({ ...current, overId });
  };
  const endDrag = () => {
    const current = dragRef.current;
    if (!current) return;
    setDrag(null);
    if (current.overId !== current.id) saveOrder(list => moveMediaItemTo(list, current.id, current.overId));
  };

  // 본 것 기록·되돌리기·+1·다 봄·되살리기: 그 항목만 잠깐 잠그고 최신 값 기준으로 저장한다.
  const changeItem = async (id, change) => {
    if (rowBusy.has(id)) return false;
    setRowBusy(current => new Set(current).add(id)); setFailure('');
    try { await media.change(id, change); return true; }
    catch { setFailure(`저장하지 못했습니다. ${NETWORK}`); return false; }
    finally { setRowBusy(current => { const next = new Set(current); next.delete(id); return next; }); }
  };

  const closeDialog = () => setDialog(null);
  const editItem = item => () => setDialog({ item });
  // 동그라미를 눌러 열면 오늘 본 것으로(링크는 막지 않는다). 잘못 눌렀으면 아래 막대의 되돌리기.
  const openStory = item => async () => {
    if (seenToday(item, today)) return;
    if (await changeItem(item.id, markMediaSeen(today))) setUndo({ id: item.id, name: item.name });
  };
  const undoSeen = async () => {
    const current = undo;
    setUndo(null);
    if (current) await changeItem(current.id, undoMediaSeen);
  };

  const mover = (item, list) => {
    const index = list.findIndex(entry => entry.id === item.id);
    const group = groupOf.get(item.id)?.items ?? [];
    const at = group.findIndex(entry => entry.id === item.id);
    return index < 0 ? null : <span className="media-mover">
      <button type="button" className="media-move-btn" aria-label={`${item.name} 앞으로`} disabled={busy || at <= 0}
        onClick={() => move(item.id, -1)}>‹</button>
      <button type="button" className="media-drag" aria-label={`${item.name} 끌어서 순서 바꾸기`} title="끌어서 순서 바꾸기"
        disabled={busy} onPointerDown={startDrag(item.id)} onPointerMove={dragMove} onPointerUp={endDrag}
        onPointerCancel={() => setDrag(null)}>⠿</button>
      <button type="button" className="media-move-btn" aria-label={`${item.name} 뒤로`} disabled={busy || at === group.length - 1}
        onClick={() => move(item.id, 1)}>›</button>
    </span>;
  };

  const modeButtons = desktop && <div className="media-mode" role="group" aria-label="여가 화면 선택">
    {views.map(option => <button key={option.id} type="button" aria-pressed={mode === option.id}
      disabled={busy} onClick={() => setMode(option.id)}>{option.label}</button>)}
  </div>;
  if (mode !== 'media') return <section className="media-tab" aria-label="여가">
    <header className="media-toolbar">{modeButtons}</header>{mode === 'works' ? <WorksGallery /> : music}
  </section>;

  const add = addMode => setDialog({ item: null, mode: addMode });
  const renderSection = ({ id, label, inMode, active, archived, groups }) => {
    const byId = Object.fromEntries(groups.map(group => [group.id, group.items]));
    // 동그라미 줄: 안 본 매일 → 오늘 본 매일(회색) | 구분선 | 올라올 때만. 한쪽이 비면 구분선은 없다
    const dailyStories = [...(byId.daily ?? []), ...(byId.seen ?? [])];
    const uploadStories = byId.upload ?? [];
    const stories = [...dailyStories, ...uploadStories];
    const courses = byId.once ?? [];
    return <section key={id} className="media-block" aria-label={label}>
      <h2 className="media-block-title">{label}<small>{MODE_HINTS[id]}</small></h2>
      {inMode.length === 0 ? <div className="media-empty">
        <p>{id === 'learn'
          ? '강의·공부 채널·책처럼 배우려고 보는 것을 담아 두면, 남는 시간에 여기서 바로 골라 열 수 있어요.'
          : '넷플릭스·음악·편하게 보는 채널처럼 쉬려고 보는 것을 담아 두면, 여기서 바로 골라 열 수 있어요.'}</p>
        <button type="button" className="calendar-button calendar-primary" onClick={() => add(id)}>{label} 매체 추가</button>
      </div>
        : active.length === 0 ? <div className="media-empty"><p>지금 볼 매체를 모두 다 봤어요. 아래 다 본 것에서 되살릴 수 있어요.</p></div>
        : <>
          {stories.length > 0 && <section className="media-section" aria-label="매일 · 올라올 때만">
            <h3 className="media-section-title">매일 · 올라올 때만</h3>
            <ol className="media-stories">
              {[...dailyStories, ...(dailyStories.length && uploadStories.length ? ['divider'] : []), ...uploadStories].map(item =>
                item === 'divider' ? <li key="divider" className="media-story-divider" aria-hidden="true" />
                  : <Story key={item.id} item={item} today={today} editing={editing} busy={rowBusy.has(item.id)}
                    onOpen={openStory(item)} onEdit={editItem(item)} mover={editing && mover(item, stories)} />)}
            </ol>
            {undo && stories.some(item => item.id === undo.id) && <div className="media-undo" role="status">
              <span>‘{undo.name}’ 오늘 본 것으로 표시했어요.</span>
              <button type="button" onClick={undoSeen}>되돌리기</button>
            </div>}
          </section>}
          {courses.length > 0 && <section className="media-section" aria-label="긴 과정">
            <h3 className="media-section-title">긴 과정</h3>
            <ol className="media-courses">
              {courses.map(item => <Course key={item.id} item={item} editing={editing} busy={rowBusy.has(item.id)}
                onEdit={editItem(item)} onStep={() => changeItem(item.id, stepMediaProgress(1))}
                onFinish={() => changeItem(item.id, archiveMedia)} mover={editing && mover(item, courses)} />)}
            </ol>
          </section>}
        </>}

      {!editing && archived.length > 0 && <details className="media-archive">
        <summary>다 본 것 {archived.length}개</summary>
        <ol className="media-list">
          {archived.map(item => <li key={item.id} data-media-id={item.id} className="media-row media-row-seen">
            <div className="media-row-main">
              <span className="media-row-name">{item.name}</span>
              {progressLabel(item) && <span className="media-progress-text">{progressLabel(item)}</span>}
            </div>
            <div className="media-row-actions">
              <button type="button" className="media-quick" disabled={rowBusy.has(item.id)} aria-label={`${item.name} 되살리기`}
                onClick={() => changeItem(item.id, restoreMedia)}>되살리기</button>
              <button type="button" className="media-icon-btn" aria-label={`${item.name} 수정`} title="수정" onClick={editItem(item)}>✎</button>
            </div>
          </li>)}
        </ol>
      </details>}
    </section>;
  };

  return <section className={`media-tab ${drag ? 'media-dragging' : ''}`} aria-label="여가">
    <header className="media-toolbar">
      {modeButtons}
      <div className="media-toolbar-actions">
        {editing
          ? <button type="button" className="media-add" onClick={() => { setEditing(false); setDrag(null); }}>완료</button>
          : <>
            {sections.some(section => section.active.length > 0)
              && <button type="button" className="media-edit" onClick={() => { setEditing(true); setUndo(null); }}>편집</button>}
            <button type="button" className="media-add" disabled={media.loading} onClick={() => add('learn')}>＋ 추가</button>
          </>}
      </div>
    </header>

    {media.error && <p className="calendar-error" role="alert">매체 목록을 불러오지 못했습니다. {NETWORK}</p>}
    {failure && <p className="calendar-error" role="alert">{failure}</p>}
    {editing && <p className="media-hint">누르면 고칠 수 있어요. ‹ ›를 누르거나 ⠿를 끌면 순서가 바로 저장돼요(같은 묶음 안에서만).</p>}

    {!media.loading && sections.map(renderSection)}

    {dialog && <MediaDialog item={dialog.item} onClose={closeDialog} defaults={{ mode: dialog.mode }} today={today}
      onSave={async value => { await (dialog.item ? media.update(dialog.item.id, value) : media.add(value)); closeDialog(); }}
      onArchive={async () => { await media.change(dialog.item.id, dialog.item.archived ? restoreMedia : archiveMedia); closeDialog(); }}
      onUndoSeen={async () => { await media.change(dialog.item.id, undoMediaSeen); closeDialog(); }}
      onDelete={async () => { await media.remove(dialog.item.id); closeDialog(); }} />}
  </section>;
}
