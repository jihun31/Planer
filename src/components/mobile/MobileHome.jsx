import { useEffect, useRef, useState } from 'react';
import { addShortcut, moveShortcut, removeShortcut } from '../../features/navigation/mobileServices.mjs';

// 휴대폰 웹앱의 홈(바로가기 카드)·홈 편집·전체 서비스 격자.
// services: 지금 볼 수 있는 서비스(availableServices), shortcuts: 저장된 바로가기 id 순서.

function ServiceIcon({ service }) {
  return <span className="m-service-icon" aria-hidden="true">{service.icon}</span>;
}

function Heading({ title, children }) {
  const ref = useRef(null);
  // 화면이 바뀌면 제목으로 초점을 옮겨 화면 읽기 프로그램이 새 화면을 읽게 한다.
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, [title]);
  return <div className="m-heading"><h2 ref={ref} tabIndex={-1}>{title}</h2>{children}</div>;
}

function ShortcutEditor({ services, shortcuts, onSave, onCancel }) {
  const [draft, setDraft] = useState(shortcuts);
  const [error, setError] = useState('');
  const focusNext = useRef(null);
  const list = useRef(null);
  const byId = Object.fromEntries(services.map(service => [service.id, service]));
  // 볼 수 없는 서비스(숨긴 탭 등)는 목록에 보이지 않지만 저장하면 그대로 남는다.
  const current = draft.filter(id => byId[id]);
  const available = services.filter(service => !draft.includes(service.id));

  useEffect(() => {
    const selector = focusNext.current;
    focusNext.current = null;
    if (selector) list.current?.querySelector(selector)?.focus();
  });

  const change = (next, selector) => { setDraft(next); setError(''); focusNext.current = selector; };
  const move = (id, delta) => {
    const next = moveShortcut(draft, id, delta);
    const visible = next.filter(item => byId[item]);
    const at = visible.indexOf(id);
    const edge = delta < 0 ? at === 0 : at === visible.length - 1;
    change(next, `[data-row="${id}"] [data-move="${edge ? -delta : delta}"]`);
  };
  const remove = id => {
    const at = current.indexOf(id);
    const after = current.filter(item => item !== id);
    const neighbor = after[at] ?? after.at(-1);
    change(removeShortcut(draft, id), neighbor ? `[data-row="${neighbor}"] [data-remove]` : '[data-add]');
  };
  const add = id => {
    const rest = available.filter(service => service.id !== id);
    const at = available.findIndex(service => service.id === id);
    const neighbor = rest[at] ?? rest.at(-1);
    change(addShortcut(draft, id), neighbor ? `[data-add="${neighbor.id}"]` : '.m-editor-save');
  };
  const save = () => { if (!onSave(draft)) setError('이 기기에 저장하지 못했어요. 브라우저의 사이트 데이터 설정을 확인해 주세요.'); };

  return <section className="m-editor" ref={list} aria-label="홈 편집">
    <Heading title="홈 편집"><button type="button" className="m-text-button" onClick={onCancel}>취소</button></Heading>
    <h3 className="m-section-title">홈에 있는 서비스</h3>
    <ul className="m-sheet">
      {current.length ? current.map((id, index) => <li key={id} className="m-row" data-row={id}>
        <ServiceIcon service={byId[id]} /><span className="m-row-name">{byId[id].label}</span>
        <button type="button" className="m-move" data-move="-1" aria-label={`${byId[id].label} 위로`} disabled={index === 0}
          onClick={() => move(id, -1)}>↑</button>
        <button type="button" className="m-move" data-move="1" aria-label={`${byId[id].label} 아래로`} disabled={index === current.length - 1}
          onClick={() => move(id, 1)}>↓</button>
        <button type="button" className="m-text-button" data-remove aria-label={`${byId[id].label} 삭제`} onClick={() => remove(id)}>삭제</button>
      </li>) : <li className="m-empty">홈에 둔 서비스가 없어요.</li>}
    </ul>
    <h3 className="m-section-title">추가할 수 있는 서비스</h3>
    <ul className="m-sheet">
      {available.length ? available.map(service => <li key={service.id} className="m-row">
        <ServiceIcon service={service} /><span className="m-row-name">{service.label}</span>
        <button type="button" className="m-text-button" data-add={service.id} aria-label={`${service.label} 추가`}
          onClick={() => add(service.id)}>추가</button>
      </li>) : <li className="m-empty">모든 서비스를 홈에 두었어요.</li>}
    </ul>
    {error && <p role="alert" className="m-error">{error}</p>}
    <div className="m-editor-footer"><button type="button" className="btn btn-login m-editor-save" onClick={save}>저장</button></div>
  </section>;
}

// 홈·전체 서비스 끝에 붙는 "＋ 기능 추가"(꺼 둔 기능을 켜는 창을 연다)
const ADD_FEATURE = { icon: '＋', label: '기능 추가', hint: '꺼 둔 기능 켜기' };

export function MobileHome({ services, shortcuts, onSave, onOpen, onAddFeature }) {
  const [editing, setEditing] = useState(false);
  const byId = Object.fromEntries(services.map(service => [service.id, service]));
  if (editing) return <ShortcutEditor services={services} shortcuts={shortcuts} onCancel={() => setEditing(false)}
    onSave={list => { const ok = onSave(list); if (ok) setEditing(false); return ok; }} />;
  const cards = shortcuts.filter(id => byId[id]).map(id => byId[id]);
  return <section className="m-home" aria-label="홈">
    <Heading title="홈"><button type="button" className="m-text-button" aria-label="홈 바로가기 편집"
      onClick={() => setEditing(true)}>편집</button></Heading>
    {!cards.length && <p className="m-empty m-sheet">편집을 눌러 자주 쓰는 서비스를 홈에 추가해 보세요.</p>}
    <div className="m-home-grid">
      {[...cards, ADD_FEATURE].map(service => <button key={service.label} type="button" className={`m-card${service === ADD_FEATURE ? ' m-card-add' : ''}`}
        data-service={service.id} onClick={service === ADD_FEATURE ? onAddFeature : () => onOpen(service.id)}>
        <ServiceIcon service={service} />
        <span><strong>{service.label}</strong><small>{service.hint}</small></span>
      </button>)}
    </div>
  </section>;
}

export function MobileServices({ services, onOpen, onAddFeature }) {
  return <section className="m-services" aria-label="전체 서비스">
    <Heading title="전체 서비스" />
    <div className="m-directory">
      {[...services, ADD_FEATURE].map(service => <button key={service.label} type="button"
        className={`m-tile${service === ADD_FEATURE ? ' m-card-add' : ''}`} data-service={service.id}
        onClick={service === ADD_FEATURE ? onAddFeature : () => onOpen(service.id)}>
        <ServiceIcon service={service} /><strong>{service.label}</strong>
      </button>)}
    </div>
  </section>;
}

/** 서비스 화면 머리: 제목, 하위 화면 전환(시간 관리 › 기록·통제 등), 뒤로 */
export function MobileServiceHeading({ service, views, currentView, onView, onBack }) {
  return <>
    <Heading title={service.label}><button type="button" className="m-text-button" onClick={onBack}>뒤로</button></Heading>
    {views.length > 1 && <div className="m-segment" role="group" aria-label={`${service.label} 화면 선택`}>
      {views.map(view => <button key={view.id} type="button" aria-pressed={currentView === view.id}
        onClick={() => onView(view.id)}>{view.label}</button>)}
    </div>}
  </>;
}
