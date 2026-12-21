import { useEffect } from 'react';
import LearningGoalEditor from './LearningGoalEditor.jsx';

// 시간 관리 위 학습 요약을 누르면 뜨는 하루 목표 창.
export default function LearningGoalDialog({ learning, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="modal-overlay" onClick={onClose}>
    <div className="modal-box learning-goal-dialog" role="dialog" aria-modal="true" aria-label="하루 목표" onClick={e => e.stopPropagation()}>
      <div className="modal-hdr">
        <span className="modal-ttl">하루 목표</span>
        <button type="button" className="modal-close" onClick={onClose} aria-label="닫기">✕</button>
      </div>
      {learning.error ? <p role="alert">학습 기록을 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.</p>
        : learning.ready ? <LearningGoalEditor learning={learning} onSaved={onClose} />
          : <p role="status">학습 기록을 불러오는 중…</p>}
    </div>
  </div>;
}
