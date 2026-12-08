import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_STAGE_ART,
  PET_GROUPS,
  PET_TYPES,
  STAGE_LABELS,
  badgeArtStage,
  hasActivityStageArt,
  isDefaultStageArt,
  isImagePet,
  petTypeById,
  stageArtFor,
  stageArtForPet,
  stopStageArtAt,
  withActivityPet,
  withActivityStageArt,
  withHiddenPet,
  withStageArt,
} from '../../features/pet/petModel.mjs';
import PetArt from './PetArt';

// 펫 카드 그림: 이미지 펫은 5단계 그림, 기본 SVG 펫은 4단계 그림.
const cardArtStage = item => (isImagePet(item) ? 5 : 4);

// 맨 위 배지 줄에서 대상(기본 펫 또는 활동)을 고르고, 아래 펫 카드와 구간별 그림 설정을 그 대상에 저장한다.
// activityGroups: [{ id, label, activities: [{ id, name, color }] }] — 기록·통제(id 'control') 활동(보관한 활동 제외).
export default function PetSettingsDialog({ prefs, onUpdate, onClose, activityGroups = [] }) {
  const dialogRef = useRef(null);
  const [editingStage, setEditingStage] = useState(null);
  // 선택한 대상: null이면 기본 펫, 아니면 활동 id. 삭제된 활동이면 기본 펫으로 본다.
  const [targetId, setTargetId] = useState(null);
  // 숨기기 편집 모드: 숨긴 펫도 흐리게 보이고, 카드를 누르면 숨김/보임이 바뀐다(펫 지정은 하지 않음).
  const [hiding, setHiding] = useState(false);
  const shownGroups = activityGroups.filter(group => group.activities?.length);
  const controlIds = new Set(shownGroups.filter(group => group.id === 'control').flatMap(group => group.activities.map(activity => activity.id)));
  const target = targetId ? shownGroups.flatMap(group => group.activities).find(activity => activity.id === targetId) ?? null : null;
  // 통제 활동은 생활 타이머처럼 0단계 구간 그림만 쓰므로 0단계만 설정한다.
  const controlTarget = Boolean(target && controlIds.has(target.id));
  const ownPet = target ? prefs.petByActivity?.[target.id] ?? null : prefs.pet;
  const selectedType = petTypeById(ownPet ?? prefs.pet);
  const stageArt = target ? stageArtFor(prefs, selectedType.id, target.id) : stageArtForPet(prefs, selectedType.id);
  const isDefault = target ? !hasActivityStageArt(prefs, target.id, selectedType.id) : isDefaultStageArt(stageArt);
  const shownStages = controlTarget ? [0] : stageArt.map((_, stage) => stage);
  const hiddenPets = prefs.hiddenPets ?? [];
  // 평소에는 숨긴 펫을 빼고, 펫이 하나도 남지 않은 그룹은 제목까지 숨긴다.
  const petGroups = PET_GROUPS
    .map(group => ({ ...group, pets: PET_TYPES.filter(item => item.group === group.id && (hiding || !hiddenPets.includes(item.id))) }))
    .filter(group => group.pets.length);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const close = () => dialogRef.current?.close();
  const selectTarget = id => { setTargetId(id); setEditingStage(null); };
  const updateStageArt = nextArr => onUpdate(target
    ? { stageArtByActivity: withActivityStageArt(prefs.stageArtByActivity, target.id, selectedType.id, nextArr) }
    : { stageArtByPet: { ...prefs.stageArtByPet, [selectedType.id]: nextArr } });
  const resetStageArt = () => updateStageArt(target ? null : DEFAULT_STAGE_ART);
  const pickPet = petId => {
    onUpdate(target ? { petByActivity: withActivityPet(prefs.petByActivity, target.id, petId) } : { pet: petId });
    setEditingStage(null);
  };
  const toggleHidden = petId => onUpdate({ hiddenPets: withHiddenPet(hiddenPets, petId, !hiddenPets.includes(petId)) });

  const followCard = (
    <button
      type="button"
      role="radio"
      aria-checked={!ownPet}
      className={`pet-type-card is-follow${ownPet ? '' : ' is-selected'}`}
      onClick={() => pickPet('')}
    >
      <span className="pet-follow-icon" aria-hidden="true">↩︎</span>
      <strong>기본 펫 따르기</strong>
    </button>
  );
  const showFollow = Boolean(target) && !hiding;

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
          <p className="pet-dialog-sub">시간 관리(기록) 화면에 표시할 펫을 고릅니다. 펫은 타이머 시간 왼쪽에 표시됩니다.</p>
        </div>
        <div className="pet-dialog-actions">
          <button
            type="button"
            className={`pet-inline-btn pet-hide-toggle${hiding ? ' is-active' : ''}`}
            aria-pressed={hiding}
            onClick={() => setHiding(on => !on)}
          >
            {hiding ? '완료' : '숨기기'}
          </button>
          <button type="button" className="help-dialog-close" aria-label="닫기" onClick={close}>×</button>
        </div>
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
        <h3>펫 고르기</h3>
        <p className="pet-pick-note">배지를 누른 뒤 아래에서 펫을 누르면 그 배지에 지정됩니다. 활동 펫은 그 활동 타이머가 도는 동안 보입니다.</p>
        <div className="pet-target-badges">
          <button type="button" className={`pet-target-badge is-default${target ? '' : ' is-selected'}`} aria-pressed={!target}
            onClick={() => selectTarget(null)}>
            🐾 기본 펫 <PetArt pet={prefs.pet} stage={badgeArtStage(prefs, prefs.pet)} size={20} />
          </button>
        </div>
        {shownGroups.map(group => (
          <div key={group.id} className="pet-target-group">
            <h4>{group.label}</h4>
            <div className="pet-target-badges">
              {group.activities.map(activity => {
                const petId = prefs.petByActivity?.[activity.id];
                const selected = target?.id === activity.id;
                return (
                  <button key={activity.id} type="button" className={`pet-target-badge${selected ? ' is-selected' : ''}`}
                    aria-pressed={selected} title={activity.name} onClick={() => selectTarget(activity.id)}>
                    <span className="pet-target-dot" style={{ background: activity.color || 'var(--primary)' }} />
                    <span className="pet-target-name">{activity.name}</span>
                    {petId && <PetArt pet={petId} stage={badgeArtStage(prefs, petId, activity.id, controlIds.has(activity.id))} size={20} />}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        <h4 className="pet-pick-title">{target ? `${target.name}에 보일 펫` : '기본 펫'}</h4>
        {hiding && <p className="pet-pick-note">펫을 누르면 숨기거나 다시 보입니다. 지정한 펫은 숨겨도 계속 나옵니다.</p>}
        {showFollow && !petGroups.length && <div className="pet-type-grid">{followCard}</div>}
        {petGroups.map((group, index) => (
          <div key={group.id} className="pet-type-group">
            <h4>{group.label}</h4>
            <div
              className="pet-type-grid"
              role={hiding ? 'group' : 'radiogroup'}
              aria-label={`${group.label} 펫 ${hiding ? '숨기기' : '선택'}`}
            >
              {showFollow && index === 0 && followCard}
              {group.pets.map(item => {
                const hidden = hiddenPets.includes(item.id);
                const art = (
                  <>
                    <PetArt pet={item.id} stage={cardArtStage(item)} size={46} />
                    <strong>{item.emoji} {item.label}</strong>
                  </>
                );
                return hiding ? (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={hidden}
                    title={hidden ? '누르면 다시 보입니다' : '누르면 숨깁니다'}
                    className={`pet-type-card${hidden ? ' is-hidden' : ''}`}
                    style={{ '--pet-accent': item.accent }}
                    onClick={() => toggleHidden(item.id)}
                  >
                    {art}
                    {hidden && <small className="pet-hidden-tag">숨김</small>}
                  </button>
                ) : (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={ownPet === item.id}
                    className={`pet-type-card${ownPet === item.id ? ' is-selected' : ''}`}
                    style={{ '--pet-accent': item.accent }}
                    onClick={() => pickPet(item.id)}
                  >
                    {art}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      <section className="pet-dialog-section">
        <div className="pet-section-head">
          <h3>구간별 그림 설정 ({selectedType.label})</h3>
          <button
            type="button"
            className="pet-inline-btn"
            disabled={isDefault}
            onClick={resetStageArt}
          >
            기본값으로
          </button>
        </div>
        <p className="pet-dialog-note">
          {controlTarget
            ? '통제 활동은 시작 전 구간 그림만 씁니다.'
            : '구간을 눌러 보여줄 그림을 바꿀 수 있습니다. 하루 일과를 시작하면 1단계, 2~5단계는 오늘 학습 목표의 %로 구분됩니다.'}
          {!controlTarget && isImagePet(selectedType) && ' 학습 타이머가 돌지 않을 때는 시작 전 구간 그림이 표시됩니다.'}
          {target && ` ${target.name}에만 적용됩니다.`}
        </p>
        <div className="pet-preview-grid" style={{ '--pet-accent': selectedType.accent }}>
          {shownStages.map(stage => {
            const art = stageArt[stage];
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
              {!controlTarget && (
                <button
                  type="button"
                  className="pet-inline-btn"
                  disabled={editingStage === 5}
                  title={editingStage === 5 ? '마지막 구간입니다' : '뒤 구간을 모두 현재 그림으로 채웁니다'}
                  onClick={() => updateStageArt(stopStageArtAt(stageArt, editingStage))}
                >
                  여기서 멈추기
                </button>
              )}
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
