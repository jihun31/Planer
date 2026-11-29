import { useEffect, useRef } from 'react';
import { PET_LAYOUTS, PET_TYPES, STAGE_LABELS, petTypeById } from '../../features/pet/petModel.mjs';
import PetArt from './PetArt';

export default function PetSettingsDialog({ prefs, onUpdate, onClose }) {
  const dialogRef = useRef(null);
  const selectedType = petTypeById(prefs.pet);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const close = () => dialogRef.current?.close();

  return (
    <dialog
      ref={dialogRef}
      className="pet-dialog"
      onClose={onClose}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}
    >
      <div className="pet-dialog-heading">
        <div>
          <h2>🐾 펫 설정</h2>
          <p className="pet-dialog-sub">시간 관리(기록) 화면에 표시할 펫과 배치를 고릅니다.</p>
        </div>
        <button type="button" className="help-dialog-close" aria-label="닫기" onClick={close}>×</button>
      </div>

      <label className="pet-toggle-row">
        <input
          type="checkbox"
          checked={prefs.enabled}
          onChange={event => onUpdate({ enabled: event.target.checked })}
        />
        <span>시간 관리 화면에 펫 표시</span>
      </label>

      <section className="pet-dialog-section">
        <h3>배치 선택</h3>
        <div className="pet-layout-grid" role="radiogroup" aria-label="펫 배치 선택">
          {PET_LAYOUTS.map(item => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={prefs.layout === item.id}
              className={`pet-choice-card${prefs.layout === item.id ? ' is-selected' : ''}`}
              onClick={() => onUpdate({ layout: item.id })}
            >
              <strong>{item.label}</strong>
              <span>{item.desc}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="pet-dialog-section">
        <h3>펫 선택</h3>
        <div className="pet-type-grid" role="radiogroup" aria-label="펫 종류 선택">
          {PET_TYPES.map(item => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={prefs.pet === item.id}
              className={`pet-type-card${prefs.pet === item.id ? ' is-selected' : ''}`}
              style={{ '--pet-accent': item.accent }}
              onClick={() => onUpdate({ pet: item.id })}
            >
              <PetArt pet={item.id} stage={4} size={46} />
              <strong>{item.emoji} {item.label}</strong>
            </button>
          ))}
        </div>
      </section>

      <section className="pet-dialog-section">
        <h3>성장 단계 미리보기 ({selectedType.label})</h3>
        <p className="pet-dialog-note">하루 일과를 시작하면 바로 1단계가 되며, 2~5단계는 오늘 학습 목표 시간의 %로 구분됩니다.</p>
        <div className="pet-preview-grid">
          {selectedType.names.map((name, stage) => (
            <div key={stage} className="pet-preview-step">
              <PetArt pet={selectedType.id} stage={stage} size={48} />
              <strong>{stage}단계 · {name}</strong>
              <small>{STAGE_LABELS[stage]}</small>
            </div>
          ))}
        </div>
      </section>
    </dialog>
  );
}
