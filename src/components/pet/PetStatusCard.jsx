import PetArt from './PetArt';

export function PetSummarySlot({ progress }) {
  return (
    <span className="pet-slot-a" style={{ '--pet-accent': progress.type.accent }}>
      <PetArt pet={progress.pet} stage={progress.stage} size={40} />
      <span className="pet-stage-text">
        <small>{progress.stage}단계{progress.hasGoal ? ` · ${progress.pct}%` : ''}</small>
        <strong>{progress.stageName}</strong>
      </span>
    </span>
  );
}

export function PetStatusCard({ progress, onOpenSettings }) {
  return (
    <button
      type="button"
      className="pet-status-card"
      style={{ '--pet-accent': progress.type.accent }}
      onClick={onOpenSettings}
      title="펫 및 배치 설정 열기"
    >
      <PetArt pet={progress.pet} stage={progress.stage} size={44} />
      <span className="pet-stage-text">
        <small>{progress.stage}단계{progress.hasGoal ? ` · ${progress.pct}%` : ''}</small>
        <strong>{progress.stageName}</strong>
      </span>
      <span className="pet-steps">
        <span className="pet-dots" aria-hidden="true">
          {[1, 2, 3, 4, 5].map(step => (
            <i key={step} className={progress.stage >= step ? 'is-on' : ''} />
          ))}
        </span>
        <span className="pet-next">{progress.nextText}</span>
      </span>
    </button>
  );
}

export function PetTimerSlot({ progress }) {
  return (
    <div className="pet-timer-art" style={{ '--pet-accent': progress.type.accent }}>
      <PetArt pet={progress.pet} stage={progress.stage} size={64} />
    </div>
  );
}
