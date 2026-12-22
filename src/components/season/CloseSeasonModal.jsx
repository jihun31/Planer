import { useState } from 'react';
import { addDays } from '../../features/habits/habitCore.mjs';
import { activeStatsOf, seasonReport } from '../../features/season/seasonModel.mjs';
import { CompassFields } from './SeasonCompass';
import { FocusStatPicker, SeasonPeriodFields } from './SeasonFormFields';
import SeasonSummary from './SeasonSummary';

// 시즌 마무리: 결산을 보여 준 뒤 남은 퀘스트를 정하고 다음 시즌을 시작한다.
export default function CloseSeasonModal({ board, today, progressCtx, failure, onSubmit, onClose }) {
  const nextNumber = (board.season.number || 1) + 1;
  const [step, setStep] = useState('report');
  const [saving, setSaving] = useState(false);
  const [vaultQuestIds, setVaultQuestIds] = useState([]);
  const [form, setForm] = useState({
    title: `${today.slice(0, 4)} 시즌 ${nextNumber}`,
    startDate: today,
    endDate: addDays(today, 60),
    focusStatIds: board.season.focusStatIds || [],
    compass: board.season.compass,
  });
  const report = seasonReport(board, progressCtx);
  const progress = new Map(report.quests.map(q => [q.id, q.pct]));

  const submit = async e => {
    e.preventDefault();
    if (step === 'report') { setStep('next'); return; }
    if (!form.title.trim() || saving) return;
    setSaving(true);
    await onSubmit({ ...form, title: form.title.trim(), vaultQuestIds });
    setSaving(false);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <form className="modal-box report-modal-box" role="dialog" aria-modal="true" aria-label="시즌 마무리" onClick={e => e.stopPropagation()} onSubmit={submit}>
        <div className="modal-hdr">
          <span className="modal-ttl">{step === 'report' ? `🏁 ${board.season.title} 결산` : `⚔️ 시즌 ${nextNumber} 시작`}</span>
          <button type="button" className="modal-close" onClick={onClose} aria-label="닫기">✕</button>
        </div>

        <div className="report-scroll">
          {step === 'report' ? <SeasonSummary report={report} /> : (
            <>
              <SeasonPeriodFields form={form} setForm={setForm} />
              <FocusStatPicker stats={activeStatsOf(board.stats)} value={form.focusStatIds} onChange={focusStatIds => setForm(f => ({ ...f, focusStatIds }))} />
              <CompassFields form={form} setForm={setForm} note="지난 시즌에 적은 내용이 있으면 채워 뒀어요. 그대로 두거나 고쳐 주세요." />
              {board.activeQuests.length > 0 && (
                <div className="season-field">
                  <span>남은 퀘스트 ({board.activeQuests.length})</span>
                  {board.activeQuests.map(q => (
                    <div key={q.id} className="completed-row">
                      <span>{q.emoji} <b>{q.title}</b> <small>{progress.get(String(q.id))}%</small></span>
                      <select
                        aria-label={`${q.title} 처리`}
                        value={vaultQuestIds.includes(q.id) ? 'vault' : 'keep'}
                        onChange={e => {
                          const toVault = e.target.value === 'vault';
                          setVaultQuestIds(ids => (toVault ? [...ids, q.id] : ids.filter(id => id !== q.id)));
                        }}
                      >
                        <option value="keep">이어가기</option>
                        <option value="vault">보관함</option>
                      </select>
                    </div>
                  ))}
                  <span className="focus-chip-hint">보관함에는 이름만 남고 진행 상황과 세부 단계는 사라져요. 다 끝낸 퀘스트는 이 창을 닫고 「시즌 완료로 기록」을 먼저 누르면 XP를 받아요.</span>
                </div>
              )}
              <span className="focus-chip-hint">완료 기록·시즌 XP·승급 기록은 새로 시작하고, 분야 레벨과 스킬 도감은 그대로예요. 지난 결산은 📊 결산에서 다시 볼 수 있어요.</span>
            </>
          )}
          {failure && <p role="alert" className="habit-error">{failure}</p>}
        </div>

        <div className="modal-ftr">
          <button type="button" className="season-btn-outline" onClick={step === 'report' ? onClose : () => setStep('report')}>{step === 'report' ? '취소' : '이전'}</button>
          <button type="submit" className="season-btn-primary" disabled={saving}>{step === 'report' ? '다음' : `시즌 ${nextNumber} 시작하기`}</button>
        </div>
      </form>
    </div>
  );
}
