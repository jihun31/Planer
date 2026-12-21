import { useMemo, useState } from 'react';
import { duration, editorGoalConfiguration, learningStats, newActivityIds, validGoal } from '../../features/learning/learningStats.mjs';
import { isStudyBlock } from '../../features/planner/blockKind.mjs';
import { archivedActivityReferences } from '../../features/learning/archivedActivity.mjs';
import '../../styles/learning.css';

// 하루 목표와 학습에 포함할 활동을 정하는 칸. 학습 기록 화면과 시간 관리 위 학습 요약의 창이 같이 쓴다.
// 저장하면 onSaved(안내 문구)를 부른다. learning은 전체 기록을 불러온 useLearning이어야 저장할 수 있다.
export default function LearningGoalEditor({ learning, onSaved }) {
  const { stats:s, history, blocks, activities, saveGoal, setCustomLearning, permanentlyDeleteArchivedActivity } = learning;
  const [lastSavedGoal,setLastSavedGoal] = useState(null);
  const selection = useMemo(() => editorGoalConfiguration(history,lastSavedGoal), [history,lastSavedGoal]);
  const [minutes,setMinutes] = useState(() => String(selection?.minutes ?? s.goal?.minutes ?? 60));
  const [includedIds,setIncludedIds] = useState(() => {
    if (!selection) return activities.map(a => a.id);
    const availableIds = new Set(activities.map(activity => activity.id));
    // Activities created after the last save were never offered, so they start checked.
    return [...new Set([...selection.includedActivityIds.filter(id => availableIds.has(id)), ...newActivityIds(selection,activities)])];
  });
  const [showCustomRecords,setShowCustomRecords] = useState(false);
  const [visibleCustomCount,setVisibleCustomCount] = useState(50);
  const [customBusy,setCustomBusy] = useState(null);
  const [archiveBusyId,setArchiveBusyId] = useState(null);
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState('');
  const [saveError,setSaveError] = useState('');
  const customBlocks = useMemo(() => blocks.filter(block => isStudyBlock(block) && !block.activityId
    && typeof block.id === 'string' && typeof block.date === 'string')
    .sort((a,b) => b.date.localeCompare(a.date) || (b.startMin ?? 0)-(a.startMin ?? 0)), [blocks]);
  const numericMinutes = Number(minutes);
  const validDraftMinutes = validGoal(numericMinutes);
  const preview = useMemo(() => {
    if (selection || !validDraftMinutes) return null;
    return learningStats(blocks,[...history,{
      minutes:numericMinutes, effectiveDate:s.today,
      includedActivityIds:includedIds, activityTargets:{}, changedAt:Number.MAX_SAFE_INTEGER,
    }]);
  }, [selection,validDraftMinutes,blocks,history,numericMinutes,s.today,includedIds]);
  function toggleActivity(id) {
    setIncludedIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current,id]);
  }
  async function submit(event) {
    event.preventDefault();
    setSaving(true); setSaveError(''); setMessage('');
    try {
      const saved = await saveGoal(numericMinutes,includedIds);
      setLastSavedGoal(saved);
      onSaved(`오늘부터 하루 ${duration(saved.minutes)} 목표가 적용됩니다.${selection ? '' : ' 첫 활동 선택은 과거 기록에도 적용됩니다.'}`);
    } catch (err) {
      setSaveError(err.code === 'permission-denied' ? '목표를 저장하려면 Firebase의 새 학습 기록 규칙을 먼저 적용해 주세요.' : err.message || '저장하지 못했습니다. 입력값과 인터넷 연결을 확인해 주세요.');
    } finally { setSaving(false); }
  }
  async function toggleCustomBlock(block) {
    setCustomBusy(block.id); setSaveError('');
    try { await setCustomLearning(block.id,block.learningIncluded !== true); }
    catch { setSaveError('직접 입력 기록의 학습 포함 여부를 저장하지 못했습니다.'); }
    finally { setCustomBusy(null); }
  }
  async function purgeArchivedActivity(activity) {
    const references = archivedActivityReferences(blocks,activity.id).length;
    if (!window.confirm(`보관된 활동 '${activity.name}'을 삭제할까요? 연결된 과거 기록 ${references}개에는 활동 이름과 색을 남깁니다. 이 삭제는 되돌릴 수 없습니다.`)) return;
    setArchiveBusyId(activity.id); setSaveError(''); setMessage('');
    try {
      await permanentlyDeleteArchivedActivity(activity.id);
      setIncludedIds(current => current.filter(id => id !== activity.id));
      setMessage(`'${activity.name}'을 삭제했습니다. 과거 기록은 유지됩니다.`);
    } catch (err) {
      setSaveError(err.message || '보관된 활동을 삭제하지 못했습니다. 다시 시도해 주세요.');
    } finally { setArchiveBusyId(null); }
  }
  return <form className="learning-goal" onSubmit={submit}>
    <div className="learning-goal-intro"><strong>나의 학습일 기준</strong><p>선택한 활동의 합계가 하루 목표에 도달하면 학습일로 기록됩니다. 하루는 오전 5시에 시작합니다.</p>
      <p>{history.length ? '저장하면 오늘부터 적용되고, 어제까지의 기록은 그대로입니다.' : '첫 하루 목표는 기존 학습 기록에도 적용됩니다.'} {selection ? '' : '첫 활동 선택은 과거 기록에도 적용됩니다.'}</p></div>
    <div className="learning-goal-actions"><label>하루 <input type="number" min="5" max="1440" step="1" value={minutes} onChange={e => setMinutes(e.target.value)} required disabled={saving} /> 분</label>
      <button className="learning-button learning-primary" disabled={saving}>{saving ? '저장 중…' : '목표 저장'}</button></div>
    <div className="learning-activity-settings">
      <div className="learning-activity-heading"><strong>학습에 포함할 활동</strong></div>
      {activities.length ? <div className="learning-activity-list">{activities.map(activity => <div className="learning-activity-row" key={activity.id}>
        <label><input type="checkbox" checked={includedIds.includes(activity.id)} onChange={() => toggleActivity(activity.id)} disabled={saving} />
          <span className="learning-activity-dot" style={{background:activity.color || '#6b7280'}} />{activity.name}{activity.archived && <small>보관됨</small>}</label>
        <span className="learning-activity-today">오늘 {duration(s.activityMinutes[activity.id] || 0)}</span>
        {activity.archived ? <button type="button" className="learning-purge" onClick={() => purgeArchivedActivity(activity)}
          disabled={!!archiveBusyId || saving}>삭제</button> : <span />}
      </div>)}</div> : <p>기록 화면에서 활동을 등록하면 여기에서 선택할 수 있습니다.</p>}
      {preview && <p className="learning-goal-preview">첫 활동 선택을 과거에 적용하면 이번 주 학습 시간이 {duration(s.weekMinutes)} → {duration(preview.weekMinutes)}로 바뀝니다.</p>}
    </div>
    {customBlocks.length > 0 && <div className="learning-custom-settings">
      <button type="button" className="learning-custom-toggle" onClick={() => setShowCustomRecords(value => !value)}>
        직접 입력·미분류 기록 검토 {customBlocks.length}개 {showCustomRecords ? '접기' : '펼치기'}
      </button>
      {showCustomRecords && <><p>활동을 등록하지 않고 입력한 기록은 아래에서 하나씩 학습에 포함할 수 있습니다. 첫 활동 선택을 저장하면 체크하지 않은 기존 직접 입력 기록은 학습 시간에서 제외됩니다. 선택은 즉시 저장됩니다.</p>
        <div className="learning-custom-list">{customBlocks.slice(0,visibleCustomCount).map(block => <label key={block.id}>
          <input type="checkbox" checked={block.learningIncluded === true}
            onChange={() => toggleCustomBlock(block)} disabled={customBusy === block.id} />
          <span>{block.date} · {block.customName || block.activityName || '직접 입력'}</span>
        </label>)}</div>
        {visibleCustomCount < customBlocks.length && <button type="button" className="learning-button" onClick={() => setVisibleCustomCount(count => count+50)}>더 보기</button>}
      </>}
    </div>}
    {message && <p role="status" className="learning-inline-note">{message}</p>}
    {saveError && <p role="alert">{saveError}</p>}
  </form>;
}
