import { useEffect, useRef, useState } from 'react';
import { useMediaList } from '../../features/media/useMediaList';
import {
  MEDIA_FOCUSES, MEDIA_LENGTHS, MEDIA_LIMITS, filterMedia, focusLabel, lengthLabel, mediaFromForm,
  moveMediaItem, moveMediaItemTo,
} from '../../features/media/mediaList.mjs';

// 메모 탭의 '매체' 화면. 남는 시간에 시간·상태로 거르고 맨 위 매체의 링크로 바로 간다.
// 같은 탭의 캘린더와 같은 머리글·대화 상자 모양(event-dialog, calendar-button)을 쓴다.

const ALL = 'all';
const emptyForm = { name: '', url: '', length: 'medium', focus: 'light', memo: '' };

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

function MediaDialog({ item, defaults, onSave, onDelete, onClose }) {
  const dialog = useRef(null);
  const nameInput = useRef(null);
  const [form, setForm] = useState(() => item ?? { ...emptyForm, ...defaults });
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
    run(() => onSave(result.value), '저장하지 못했습니다. 인터넷 연결을 확인해 주세요.');
  };
  const remove = () => {
    if (busy || !window.confirm(`'${item.name}'을(를) 목록에서 지울까요?`)) return;
    run(onDelete, '지우지 못했습니다. 인터넷 연결을 확인해 주세요.');
  };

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
        <Segment label="길이" options={MEDIA_LENGTHS} value={form.length} onChange={set('length')} />
        <Segment label="집중도" options={MEDIA_FOCUSES} value={form.focus} onChange={set('focus')} />
        <label><span>메모 <span className="calendar-muted">선택</span></span>
          <input name="memo" maxLength={MEDIA_LIMITS.memo} value={form.memo}
            placeholder="예: 3강부터, 출퇴근길에" onChange={event => set('memo')(event.target.value)} /></label>
      </fieldset>
      {failure && <p className="calendar-error" role="alert">{failure}</p>}
      <div className="event-dialog-footer">
        {item && <button type="button" className="calendar-button calendar-danger" disabled={busy} onClick={remove}>삭제</button>}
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

export default function MediaTab({ uid }) {
  return <MediaPicker media={useMediaList(uid)} />;
}

// media: useMediaList의 결과 { items, loading, error, add, update, remove, reorder }
export function MediaPicker({ media }) {
  const [length, setLength] = useState(ALL);
  const [focus, setFocus] = useState(ALL);
  const [ordering, setOrdering] = useState(false);
  const [dialog, setDialog] = useState(null); // null | { item } (item 없으면 추가)
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  // 끌어서 옮기는 중인 항목과 지금 놓일 자리. 포인터 이벤트는 다시 그리기 전에 이어서 올 수 있어 ref에도 둔다.
  const [drag, setDragState] = useState(null);
  const dragRef = useRef(null);
  const setDrag = value => { dragRef.current = value; setDragState(value); };
  // 저장이 끝날 때까지 옮긴 순서를 먼저 보여 준다. 서버에서 새 목록이 오면(base와 달라지면) 그 목록을 쓴다.
  const [pending, setPending] = useState(null);

  const items = pending?.base === media.items ? pending.items : media.items;
  const filtered = filterMedia(items, { length, focus });
  const shown = drag && drag.overId !== drag.id ? moveMediaItemTo(filtered, drag.id, drag.overId) : filtered;
  const shownIds = filtered.map(item => item.id);
  const filtering = length !== ALL || focus !== ALL;

  const saveOrder = async reorder => {
    if (busy) return;
    setPending({ base: media.items, items: reorder(items) });
    setBusy(true); setFailure('');
    try { await media.reorder(reorder); }
    catch { setPending(null); setFailure('순서를 저장하지 못했습니다. 인터넷 연결을 확인해 주세요.'); }
    finally { setBusy(false); }
  };
  const move = (id, delta) => saveOrder(list => moveMediaItem(list, id, delta, shownIds));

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
    if (overId && overId !== current.overId) setDrag({ ...current, overId });
  };
  const endDrag = () => {
    const current = dragRef.current;
    if (!current) return;
    setDrag(null);
    if (current.overId !== current.id) saveOrder(list => moveMediaItemTo(list, current.id, current.overId));
  };

  const closeDialog = () => setDialog(null);
  const editItem = item => () => setDialog({ item });
  const summary = media.loading ? '불러오는 중…' : media.error ? '목록을 불러오지 못함'
    : filtering ? `${items.length}개 중 ${filtered.length}개가 맞아요` : `매체 ${items.length}개`;

  return <section className="media-tab" aria-label="매체">
    <header className="media-toolbar">
      <div>
        <p className="calendar-eyebrow">남는 시간에</p>
        <h1 className="media-title">지금 볼 매체</h1>
        <p className="calendar-muted" role="status">{summary}</p>
      </div>
      <div className="media-toolbar-actions">
        {ordering
          ? <button type="button" className="calendar-button calendar-primary" onClick={() => { setOrdering(false); setDrag(null); }}>완료</button>
          : <>
            {items.length > 1 && <button type="button" className="calendar-button" onClick={() => setOrdering(true)}>순서 변경</button>}
            <button type="button" className="calendar-button calendar-primary" disabled={media.loading}
              onClick={() => setDialog({ item: null })}>＋ 추가</button>
          </>}
      </div>
    </header>

    {items.length > 0 && <div className="media-filters">
      <Segment label="시간" options={MEDIA_LENGTHS} value={length} onChange={setLength} withAll />
      <Segment label="상태" options={MEDIA_FOCUSES} value={focus} onChange={setFocus} withAll />
    </div>}

    {media.error && <p className="calendar-error" role="alert">매체 목록을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.</p>}
    {failure && <p className="calendar-error" role="alert">{failure}</p>}
    {ordering && <p className="calendar-muted">⠿를 끌거나 ↑↓를 누르면 바로 저장돼요.{filtering && ' 지금 보이는 매체끼리만 자리를 바꿔요.'}</p>}

    {media.loading ? null
      : items.length === 0 ? <div className="media-empty">
        <p>자주 보는 강의·유튜브 채널·X 계정·책을 담아 두면, 남는 시간에 여기서 바로 골라 열 수 있어요.</p>
        <button type="button" className="calendar-button calendar-primary" onClick={() => setDialog({ item: null })}>첫 매체 추가</button>
      </div>
      : shown.length === 0 ? <div className="media-empty">
        <p>이 조건에 맞는 매체가 없어요.</p>
        <button type="button" className="calendar-button" onClick={() => { setLength(ALL); setFocus(ALL); }}>조건 풀기</button>
      </div>
      : <ol className={`media-list ${drag ? 'media-dragging' : ''}`} aria-label={ordering ? '매체 순서' : '매체 목록'}>
        {shown.map((item, index) => {
          const top = !ordering && index === 0;
          return <li key={item.id} data-media-id={item.id}
            className={`media-row ${top ? 'media-row-top' : ''} ${drag?.id === item.id ? 'media-row-drag' : ''}`}
            aria-label={top ? `지금은 이것: ${item.name}` : undefined}>
            {ordering && <button type="button" className="media-drag" aria-label={`${item.name} 끌어서 순서 바꾸기`} title="끌어서 순서 바꾸기"
              disabled={busy} onPointerDown={startDrag(item.id)} onPointerMove={dragMove} onPointerUp={endDrag}
              onPointerCancel={() => setDrag(null)}>⠿</button>}
            <div className="media-row-main">
              {top && <span className="media-top-badge">지금은 이것</span>}
              {item.url && !ordering
                ? <a className="media-row-name" href={item.url} target="_blank" rel="noopener noreferrer">{item.name}</a>
                : <span className="media-row-name">{item.name}</span>}
              <span className="media-row-meta">
                <span className="media-tag">{lengthLabel(item.length)}</span>
                <span className="media-tag">{focusLabel(item.focus)}</span>
                {item.memo && <span className="media-memo">{item.memo}</span>}
              </span>
            </div>
            {ordering ? <div className="media-row-actions">
              <button type="button" className="media-icon-btn" aria-label={`${item.name} 위로`} disabled={busy || index === 0}
                onClick={() => move(item.id, -1)}>↑</button>
              <button type="button" className="media-icon-btn" aria-label={`${item.name} 아래로`} disabled={busy || index === shown.length - 1}
                onClick={() => move(item.id, 1)}>↓</button>
            </div> : <div className="media-row-actions">
              {item.url
                ? <a className={`media-open ${top ? 'media-open-top' : ''}`} href={item.url} target="_blank" rel="noopener noreferrer"
                  aria-label={`${item.name} 열기`}>열기 ↗</a>
                : <button type="button" className="media-link-btn" onClick={editItem(item)}>링크 넣기</button>}
              <button type="button" className="media-icon-btn" aria-label={`${item.name} 수정`} title="수정" onClick={editItem(item)}>✎</button>
            </div>}
          </li>;
        })}
      </ol>}

    {dialog && <MediaDialog item={dialog.item} onClose={closeDialog}
      defaults={{ ...(length !== ALL && { length }), ...(focus !== ALL && { focus }) }}
      onSave={async value => { await (dialog.item ? media.update(dialog.item.id, value) : media.add(value)); closeDialog(); }}
      onDelete={async () => { await media.remove(dialog.item.id); closeDialog(); }} />}
  </section>;
}
