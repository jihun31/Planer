import { useRef, useState } from 'react';
import { useMediaList } from '../../features/media/useMediaList';
import {
  MEDIA_FOCUSES, MEDIA_LENGTHS, MEDIA_LIMITS, filterMedia, focusLabel, lengthLabel, mediaFromForm,
  moveMediaItem, moveMediaItemTo,
} from '../../features/media/mediaList.mjs';

const ALL = 'all';
const emptyForm = { name: '', url: '', length: 'medium', focus: 'light', memo: '' };

function Choice({ label, options, value, onChange, withAll = false }) {
  const choices = withAll ? [{ id: ALL, label: '전체' }, ...options] : options;
  return <div className="media-choice" role="group" aria-label={label}>
    <span className="media-choice-label">{label}</span>
    {choices.map(option => <button key={option.id} type="button" aria-pressed={value === option.id}
      className={`media-chip ${value === option.id ? 'media-chip-on' : ''}`} onClick={() => onChange(option.id)}>
      {option.label}
    </button>)}
  </div>;
}

function MediaForm({ initial, busy, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');
  const set = field => value => setForm(current => ({ ...current, [field]: value }));
  const submit = async event => {
    event.preventDefault();
    const result = mediaFromForm(form);
    if (result.error) { setError(result.error); return; }
    setError('');
    await onSubmit(result.value);
  };
  return <form className="media-form" onSubmit={submit}>
    <label className="media-field">이름
      <input value={form.name} maxLength={MEDIA_LIMITS.name} onChange={event => set('name')(event.target.value)}
        placeholder="예: 유튜브 ○○ 채널, Valley ○○ 강의" autoFocus />
    </label>
    <label className="media-field">링크 <span className="media-optional">(없으면 비워 두기)</span>
      <input value={form.url} inputMode="url" autoCapitalize="off" spellCheck={false}
        onChange={event => set('url')(event.target.value)} placeholder="https://" />
    </label>
    <Choice label="길이" options={MEDIA_LENGTHS} value={form.length} onChange={set('length')} />
    <Choice label="집중도" options={MEDIA_FOCUSES} value={form.focus} onChange={set('focus')} />
    <label className="media-field">메모 <span className="media-optional">(선택)</span>
      <input value={form.memo} maxLength={MEDIA_LIMITS.memo} onChange={event => set('memo')(event.target.value)}
        placeholder="예: 3강부터, 출퇴근길에" />
    </label>
    {error && <p className="media-error" role="alert">{error}</p>}
    <div className="media-form-actions">
      <button type="button" className="media-btn" onClick={onCancel}>취소</button>
      <button type="submit" className="media-btn media-btn-primary" disabled={busy}>{submitLabel}</button>
    </div>
  </form>;
}

const tagsOf = item => `${lengthLabel(item.length)} · ${focusLabel(item.focus)}`;

function OpenLink({ item, className, label, children }) {
  if (!item.url) return null;
  return <a className={className} href={item.url} target="_blank" rel="noopener noreferrer" aria-label={label}>{children}</a>;
}

export default function MediaTab({ uid }) {
  return <MediaPicker media={useMediaList(uid)} />;
}

// media: useMediaList의 결과 { items, loading, error, add, update, remove, reorder }
export function MediaPicker({ media }) {
  const [length, setLength] = useState(ALL);
  const [focus, setFocus] = useState(ALL);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  // 끌어서 옮기는 중인 항목과 지금 놓일 자리. 저장이 끝날 때까지 옮긴 순서를 먼저 보여 준다.
  // 포인터 이벤트는 다시 그리기 전에 이어서 올 수 있어 ref에도 둔다.
  const [drag, setDragState] = useState(null);
  const dragRef = useRef(null);
  const setDrag = value => { dragRef.current = value; setDragState(value); };
  const [pending, setPending] = useState(null);

  const perform = async action => {
    if (busy) return false;
    setBusy(true);
    setActionError('');
    try {
      await action();
      return true;
    } catch (error) {
      setActionError(error?.message === 'media-list-full'
        ? `매체는 ${MEDIA_LIMITS.items}개까지 담을 수 있어요.`
        : '저장하지 못했습니다. 인터넷 연결을 확인해 주세요.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  // 서버에서 새 목록이 오면(pending.base와 달라지면) 그 목록을 그대로 쓴다.
  const items = pending?.base === media.items ? pending.items : media.items;
  const filtered = filterMedia(items, { length, focus });
  const shown = drag && drag.overId !== drag.id ? moveMediaItemTo(filtered, drag.id, drag.overId) : filtered;
  const shownIds = filtered.map(item => item.id);
  const filtering = length !== ALL || focus !== ALL;

  const saveOrder = async reorder => {
    setPending({ base: media.items, items: reorder(items) });
    if (!await perform(() => media.reorder(reorder))) setPending(null);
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
    const drag = dragRef.current;
    if (!drag) return;
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-media-id]');
    const overId = row?.dataset.mediaId;
    if (overId && overId !== drag.overId) setDrag({ ...drag, overId });
  };
  const endDrag = () => {
    const drag = dragRef.current;
    if (!drag) return;
    const { id, overId } = drag;
    setDrag(null);
    if (overId !== id) saveOrder(list => moveMediaItemTo(list, id, overId));
  };

  const remove = item => {
    if (!window.confirm(`'${item.name}'을(를) 목록에서 지울까요?`)) return;
    perform(() => media.remove(item.id));
  };

  const [top, ...rest] = shown;

  return <div className="media-tab">
    <section className="media-pick" aria-label="지금 볼 매체 고르기">
      <Choice label="시간" options={MEDIA_LENGTHS} value={length} onChange={setLength} withAll />
      <Choice label="상태" options={MEDIA_FOCUSES} value={focus} onChange={setFocus} withAll />
    </section>

    {(media.error || actionError) && <p className="media-error" role="alert">
      {actionError || '매체 목록을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'}
    </p>}

    {media.loading ? <p className="media-empty" role="status">매체 목록을 불러오는 중…</p>
      : items.length === 0 ? <p className="media-empty">아직 담은 매체가 없어요. 자주 보는 강의·채널·책을 추가해 두면 남는 시간에 바로 고를 수 있어요.</p>
      : shown.length === 0 ? <p className="media-empty">이 조건에 맞는 매체가 없어요.
        <button type="button" className="media-link-btn" onClick={() => { setLength(ALL); setFocus(ALL); }}>조건 풀기</button></p>
      : !editing ? <>
        <article className="media-top" aria-label="지금은 이 매체">
          <span className="media-top-badge">지금은 이것</span>
          <h2 className="media-top-name">{top.name}</h2>
          <p className="media-tags">{tagsOf(top)}</p>
          {top.memo && <p className="media-memo">{top.memo}</p>}
          {top.url ? <OpenLink item={top} className="media-open">열기 ↗</OpenLink>
            : <p className="media-no-link">링크 없음</p>}
        </article>
        {rest.length > 0 && <ol className="media-list" start={2} aria-label={filtering ? '조건에 맞는 다른 매체' : '다른 매체'}>
          {rest.map(item => <li key={item.id} className="media-row">
            <div className="media-row-main">
              {item.url ? <OpenLink item={item} className="media-row-name">{item.name}</OpenLink>
                : <span className="media-row-name">{item.name}</span>}
              <span className="media-tags">{tagsOf(item)}</span>
              {item.memo && <span className="media-memo">{item.memo}</span>}
            </div>
            {item.url && <OpenLink item={item} className="media-row-open" label={`${item.name} 열기`}>↗</OpenLink>}
          </li>)}
        </ol>}
      </> : <ol className={`media-list media-list-edit ${drag ? 'media-dragging' : ''}`} aria-label="매체 순서와 수정">
        {shown.map((item, index) => editId === item.id
          ? <li key={item.id} className="media-row media-row-form">
            <MediaForm initial={item} busy={busy} submitLabel="저장" onCancel={() => setEditId(null)}
              onSubmit={async value => { if (await perform(() => media.update(item.id, value))) setEditId(null); }} />
          </li>
          : <li key={item.id} data-media-id={item.id}
            className={`media-row ${drag?.id === item.id ? 'media-row-drag' : ''}`}>
            <button type="button" className="media-drag" aria-label={`${item.name} 끌어서 순서 바꾸기`} title="끌어서 순서 바꾸기"
              disabled={busy} onPointerDown={startDrag(item.id)} onPointerMove={dragMove} onPointerUp={endDrag}
              onPointerCancel={() => setDrag(null)}>⠿</button>
            <div className="media-row-main">
              <span className="media-row-name">{item.name}</span>
              <span className="media-tags">{tagsOf(item)}</span>
            </div>
            <div className="media-row-actions">
              <button type="button" className="media-icon-btn" aria-label={`${item.name} 위로`} disabled={busy || index === 0}
                onClick={() => move(item.id, -1)}>↑</button>
              <button type="button" className="media-icon-btn" aria-label={`${item.name} 아래로`} disabled={busy || index === shown.length - 1}
                onClick={() => move(item.id, 1)}>↓</button>
              <button type="button" className="media-icon-btn" aria-label={`${item.name} 수정`} disabled={busy}
                onClick={() => { setAdding(false); setEditId(item.id); }}>✎</button>
              <button type="button" className="media-icon-btn media-icon-delete" aria-label={`${item.name} 삭제`} disabled={busy}
                onClick={() => remove(item)}>🗑</button>
            </div>
          </li>)}
      </ol>}

    {adding ? <MediaForm initial={{ ...emptyForm, ...(length !== ALL && { length }), ...(focus !== ALL && { focus }) }}
      busy={busy} submitLabel="추가" onCancel={() => setAdding(false)}
      onSubmit={async value => { if (await perform(() => media.add(value))) setAdding(false); }} />
      : <div className="media-toolbar">
        <button type="button" className="media-btn media-btn-primary" disabled={media.loading}
          onClick={() => { setEditId(null); setAdding(true); }}>＋ 매체 추가</button>
        {items.length > 0 && <button type="button" className="media-btn" aria-pressed={editing}
          onClick={() => { setEditing(!editing); setEditId(null); setDrag(null); }}>
          {editing ? '편집 끝내기' : '순서·수정'}
        </button>}
      </div>}
  </div>;
}
