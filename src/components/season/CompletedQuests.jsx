import { useState } from 'react';
import { restoreCompletedQuest } from '../../features/season/seasonModel.mjs';

// 이번 시즌 완료 기록 (접었다 펼치는 목록)
export default function CompletedQuests({ quests, saveBoard }) {
  const [completedOpen, setCompletedOpen] = useState(false);

  const handleRestoreCompleted = async q => {
    await saveBoard(prev => restoreCompletedQuest(prev, q.id));
  };

  if (!quests.length) return null;
  return (
    <section className="completed-strip" aria-label="이번 시즌 완료 기록">
      <button type="button" className="completed-strip-hdr" onClick={() => setCompletedOpen(v => !v)}>
        <span>🏆 이번 시즌 완료 기록 ({quests.length})</span>
        <span>{completedOpen ? '접기 ▲' : '펼치기 ▼'}</span>
      </button>
      {completedOpen && (
        <div className="completed-strip-list">
          {quests.map(q => (
            <div key={q.id} className="completed-row">
              <span>{q.emoji} <b>{q.title}</b> <small style={{ color: '#059669' }}>({q.finalLabel || '완료'})</small></span>
              <button type="button" className="quest-foot-btn" onClick={() => handleRestoreCompleted(q)}>↺ 복구</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
