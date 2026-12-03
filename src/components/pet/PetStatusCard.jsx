import { duration } from '../../features/learning/learningStats.mjs';
import PetArt from './PetArt';

export function PetSummarySlot({ progress }) {
  return (
    <span className="pet-slot-a" style={{ '--pet-accent': progress.type.accent }}>
      <PetArt pet={progress.pet} stage={progress.artStage ?? progress.stage} size={40} />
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
      <PetArt pet={progress.pet} stage={progress.artStage ?? progress.stage} size={44} />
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
      <PetArt pet={progress.pet} stage={progress.artStage ?? progress.stage} size={96} />
    </div>
  );
}

/** 타이머 안의 오늘 학습 목표 막대. 눈금은 단계가 바뀌는 25·50·75%다. 목표가 없으면 안내 글만 보인다. */
export function PetTimerGoal({ progress }) {
  const { hasGoal, pct, stage, nextMinutes, nextText } = progress;
  let next = nextText;
  if (stage === 5) next = '목표 달성!';
  else if (hasGoal && nextMinutes) next = `다음까지 ${duration(nextMinutes)}`;
  return (
    <div className="pet-goal" style={{ '--pet-accent': progress.type.accent }}>
      <div className={`pet-goal-line${hasGoal ? '' : ' is-note'}`}>
        {hasGoal && <span>오늘 <strong>{pct}%</strong></span>}
        <span>{next}</span>
      </div>
      {hasGoal && (
        <div className="pet-goal-bar" role="progressbar" aria-label="오늘 학습 목표" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(pct, 100)}>
          <i style={{ width: `${Math.min(pct, 100)}%` }} />
          {[25, 50, 75].map(mark => <b key={mark} style={{ left: `${mark}%` }} />)}
        </div>
      )}
    </div>
  );
}
