import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_STAGE_ART,
  PET_LAYOUTS,
  PET_TYPES,
  STAGE_LABELS,
  isDefaultStageArt,
  isImagePet,
  petTypeById,
  stageArtForPet,
  stopStageArtAt,
  withStageArt,
} from '../../features/pet/petModel.mjs';
import PetArt from './PetArt';

export default function PetSettingsDialog({ prefs, onUpdate, onClose }) {
  const dialogRef = useRef(null);
  const [editingStage, setEditingStage] = useState(null);
  const selectedType = petTypeById(prefs.pet);
  const stageArt = stageArtForPet(prefs, selectedType.id);
  const isDefault = isDefaultStageArt(stageArt);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const close = () => dialogRef.current?.close();
  const updateStageArt = nextArr => onUpdate({
    stageArtByPet: { ...prefs.stageArtByPet, [selectedType.id]: nextArr },
  });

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
              onClick={() => { onUpdate({ pet: item.id }); setEditingStage(null); }}
            >
              <PetArt pet={item.id} stage={4} size={46} />
              <strong>{item.emoji} {item.label}</strong>
            </button>
          ))}
        </div>
      </section>

      <section className="pet-dialog-section">
        <div className="pet-section-head">
          <h3>구간별 그림 설정 ({selectedType.label})</h3>
          <button
            type="button"
            className="pet-inline-btn"
            disabled={isDefault}
            onClick={() => updateStageArt(DEFAULT_STAGE_ART)}
          >
            기본값으로
          </button>
        </div>
        <p className="pet-dialog-note">
          구간을 눌러 보여줄 그림을 바꿀 수 있습니다. 하루 일과를 시작하면 1단계, 2~5단계는 오늘 학습 목표의 %로 구분됩니다.
          {isImagePet(selectedType) && ' 학습 타이머가 돌지 않을 때는 시작 전 구간 그림이 표시됩니다.'}
        </p>
        <div className="pet-preview-grid" style={{ '--pet-accent': selectedType.accent }}>
          {stageArt.map((art, stage) => {
            const active = editingStage === stage;
            return (
              <button
                key={stage}
                type="button"
                className={`pet-preview-step${active ? ' is-editing' : ''}${art !== stage ? ' is-custom' : ''}`}
                aria-pressed={active}
                onClick={() => setEditingStage(active ? null : stage)}
              >
                <PetArt pet={selectedType.id} stage={art} size={48} />
                <strong>{stage}단계 · {selectedType.names[art]}</strong>
                <small>{STAGE_LABELS[stage]}</small>
              </button>
            );
          })}
        </div>

        {editingStage !== null && (
          <div className="pet-art-picker" style={{ '--pet-accent': selectedType.accent }}>
            <div className="pet-art-picker-head">
              <strong>{editingStage}단계 ({STAGE_LABELS[editingStage]}) 그림 선택</strong>
              <button
                type="button"
                className="pet-inline-btn"
                disabled={editingStage === 5}
                title={editingStage === 5 ? '마지막 구간입니다' : '뒤 구간을 모두 현재 그림으로 채웁니다'}
                onClick={() => updateStageArt(stopStageArtAt(stageArt, editingStage))}
              >
                여기서 멈추기
              </button>
            </div>
            <div className="pet-art-options" role="radiogroup" aria-label={`${editingStage}단계 그림 선택`}>
              {selectedType.names.map((name, art) => {
                const selected = stageArt[editingStage] === art;
                return (
                  <button
                    key={art}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`pet-art-option${selected ? ' is-selected' : ''}`}
                    onClick={() => updateStageArt(withStageArt(stageArt, editingStage, art))}
                  >
                    <PetArt pet={selectedType.id} stage={art} size={44} />
                    <span>{name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </dialog>
  );
}
