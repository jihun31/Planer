import { useState } from 'react';

const ACTION_LABELS = { record: '시간표로 이동', goal: '학습 기록으로 가기' };

// 시작 체크리스트: 팝업이 아니라 기록·학습 기록 화면 위에 놓이는, 접고 닫을 수 있는 카드.
// actions: 단계 id → 그 단계의 이동 버튼 동작
export default function StartChecklist({ steps, actions, onClose }) {
  const [collapsed, setCollapsed] = useState(false);
  const done = steps.filter(step => step.done).length;
  const current = steps.findIndex(step => !step.done);
  return <section className="start-list" aria-label="시작 체크리스트">
    <header>
      <strong>시작하기 <span>{done}/{steps.length}</span></strong>
      <progress max={steps.length} value={done} aria-label="시작 진행도" />
      <button type="button" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? '펼치기' : '접기'}>{collapsed ? '▸' : '▾'}</button>
      <button type="button" onClick={onClose} aria-label="닫기">✕</button>
    </header>
    {!collapsed && <ol>
      {steps.map((step, index) => <li key={step.id} className={`${step.done ? 'is-done' : ''} ${index === current ? 'is-current' : ''}`}>
        <span className="start-check">{step.done ? '✔' : index + 1}</span>
        <div><b>{step.title}</b>{index === current && <em>지금 할 일</em>}
          {(!step.done || step.doneText) && <p>{step.done ? step.doneText : step.text}</p>}
          {actions[step.id] && !step.done && <button type="button" onClick={actions[step.id]}>{ACTION_LABELS[step.id]}</button>}</div>
      </li>)}
    </ol>}
    {!collapsed && current === -1 && <p className="start-finish">모두 끝났어요! 이제 펫이 목표 달성률에 맞춰 자라요. <button type="button" onClick={onClose}>카드 닫기</button></p>}
  </section>;
}
