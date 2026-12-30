import { useState } from 'react';
import {
  NEUTRAL_QUEST_COLOR,
  STAT_PALETTE,
  addStat,
  difficultyOfXp,
  linkQuestToSkill,
  linkedSkillOf,
  questDifficultyXp,
  setStatActivity,
} from '../../features/season/seasonModel.mjs';
import { ColorSwatchPicker, DifficultySelect, EmojiPickerGrid, EmojiWinHint } from './EmojiColorPickers';
import StatActivitySelect from './StatActivitySelect';

// 퀘스트 추가·수정 창. quest를 주면 그 퀘스트를 고치고, 없으면 새로 만든다.
export default function QuestFormModal({ quest, board, actStats, activeActivities, statActivityGroups, progressMedia, today, saveBoard, onNotice, onClose }) {
  const [qForm, setQForm] = useState(() => (quest ? {
    tier: quest.tier || 'main',
    statId: quest.statId || '',
    skillId: linkedSkillOf(board, quest.id)?.skillId || '',
    newStatName: '',
    newStatEmoji: '✨',
    newStatColor: STAT_PALETTE[0],
    newStatActivityId: '',
    newStatKind: 'multi',
    title: quest.title,
    mode: quest.mode || 'check',
    activityId: quest.activityId || '',
    // 빈 값이면 매체 칸이 첫 매체를 보여 주기만 하고 ''로 저장하므로, 새 퀘스트처럼 첫 매체를 채운다
    mediaId: quest.mediaId || progressMedia[0]?.id || '',
    target: quest.target || 20,
    unit: quest.unit || '시간',
    difficulty: difficultyOfXp(quest.rewardXp),
    dueDate: quest.dueDate || board.season?.endDate || '',
    subText: '',
  } : {
    tier: 'main',
    statId: '',
    skillId: '',
    newStatName: '',
    newStatEmoji: '✨',
    newStatColor: STAT_PALETTE[board.stats.length % STAT_PALETTE.length],
    newStatActivityId: '',
    newStatKind: 'multi',
    title: '',
    mode: 'check',
    activityId: activeActivities[0]?.id || '',
    mediaId: progressMedia[0]?.id || '',
    target: 20,
    unit: '시간',
    difficulty: 4,
    dueDate: board.season?.endDate || '',
    subText: '',
  }));

  // 분야를 고르면 그 분야에 연결된 기록 활동을 '기록 활동 시간 연동'의 기본값으로 쓴다
  const pickQuestStat = statId => {
    const linked = board.stats.find(s => s.id === statId)?.activityId;
    const usable = activeActivities.some(a => a.id === linked);
    setQForm(f => ({ ...f, statId, skillId: '', activityId: usable ? linked : f.activityId }));
  };

  const handleSaveQuest = async e => {
    e.preventDefault();
    if (!qForm.title.trim()) return;
    const saved = await saveBoard((prev, now) => {
      if (quest && !prev.activeQuests.some(q => q.id === quest.id)) return null;
      let base = prev;
      let statId = qForm.statId;

      if (statId === '__new__' && qForm.newStatName.trim()) {
        const created = addStat(prev, { name: qForm.newStatName, emoji: qForm.newStatEmoji, color: qForm.newStatColor, kind: qForm.newStatKind }, now);
        statId = created.stat.id;
        base = setStatActivity(created.board, statId, qForm.newStatActivityId || '', today);
      }

      // 연결 스탯을 '없음'으로 두면 statId ''로 저장하고 중립 색·아이콘을 쓴다.
      const st = base.stats.find(s => s.id === statId);
      const skill = st && base.skillBook?.[st.id]?.find(sk => sk.id === qForm.skillId);
      const emoji = skill?.icon || st?.emoji || '🎯';
      const color = st?.color || NEUTRAL_QUEST_COLOR;
      const questId = quest?.id || `q-${now}`;
      base = linkQuestToSkill(base, { questId, title: qForm.title.trim(), statId: st?.id || '', skillId: skill?.id || '', difficulty: qForm.difficulty, now });

      if (quest) {
        return {
          ...base,
          activeQuests: base.activeQuests.map(q => (q.id === quest.id ? {
            ...q,
            tier: qForm.tier,
            statId: st?.id || '',
            emoji,
            color,
            title: qForm.title.trim(),
            mode: qForm.mode,
            activityId: qForm.mode === 'record' ? qForm.activityId : '',
            mediaId: qForm.mode === 'media' ? qForm.mediaId : '',
            target: Number(qForm.target) || 10,
            unit: qForm.mode === 'record' ? '시간' : qForm.unit,
            rewardXp: questDifficultyXp(qForm.difficulty),
            dueDate: qForm.dueDate,
          } : q)),
        };
      }

      const subs = qForm.subText
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean)
        .map((title, idx) => ({ id: `sq-${now}-${idx}`, title, done: false }));

      const newQ = {
        id: questId,
        tier: qForm.tier,
        statId: st?.id || '',
        emoji,
        color,
        title: qForm.title.trim(),
        mode: qForm.mode,
        activityId: qForm.mode === 'record' ? qForm.activityId : '',
        mediaId: qForm.mode === 'media' ? qForm.mediaId : '',
        current: 0,
        target: Number(qForm.target) || 10,
        unit: qForm.mode === 'record' ? '시간' : qForm.unit,
        rewardXp: questDifficultyXp(qForm.difficulty),
        startDate: today,
        dueDate: qForm.dueDate || prev.season?.endDate || '',
        subquests: subs,
      };
      return { ...base, activeQuests: [...base.activeQuests, newQ] };
    });
    if (!saved) return;
    onClose();
  };

  const handleDeleteQuest = async () => {
    if (!window.confirm(`"${quest.title}" 퀘스트를 삭제할까요? 되돌릴 수 없어요.`)) return;
    const saved = await saveBoard(prev => ({
      ...prev,
      activeQuests: prev.activeQuests.filter(q => q.id !== quest.id),
    }));
    if (!saved) return;
    onClose();
    onNotice(`🗑️ "${quest.title}"을(를) 삭제했어요.`);
  };

  return (
    <div className="modal-overlay">
      {/* 바깥을 눌러도 닫지 않는다: 쓰던 입력이 사라지지 않게 ✕·취소로만 닫는다 */}
      <form className="modal-box" role="dialog" aria-modal="true" onSubmit={handleSaveQuest}>
        <div className="modal-hdr">
          <span className="modal-ttl">{quest ? '✏️ 퀘스트 수정' : '⚔️ 새 퀘스트'}</span>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-bdy" style={{ display: 'flex', flexDirection: 'column', gap: 11, maxHeight: '72vh', overflowY: 'auto' }}>
          <div className="season-field-row-2">
            <label className="season-field">
              구분
              <select value={qForm.tier} onChange={e => setQForm(f => ({ ...f, tier: e.target.value }))}>
                <option value="main">⚔️ 메인 퀘스트</option>
                <option value="side">🌿 사이드 퀘스트</option>
              </select>
            </label>
            <label className="season-field">
              연결 스탯
              <select value={qForm.statId} onChange={e => pickQuestStat(e.target.value)}>
                <option value="">없음 (연결 안 함)</option>
                {actStats.map(st => <option key={st.id} value={st.id}>{st.emoji} {st.name}</option>)}
                <option value="__new__">+ 새 분야(스탯) 바로 만들기…</option>
              </select>
            </label>
          </div>

          {(board.skillBook?.[qForm.statId]?.length || 0) > 0 && (
            <label className="season-field">
              하위 스탯
              <select value={qForm.skillId} onChange={e => setQForm(f => ({ ...f, skillId: e.target.value }))}>
                <option value="">없음 (연결 안 함)</option>
                {board.skillBook[qForm.statId].map(sk => <option key={sk.id} value={sk.id}>{sk.icon} {sk.name}</option>)}
              </select>
            </label>
          )}

          {qForm.statId === '__new__' && (
            <div style={{ background: 'var(--bg)', border: '1px solid #c7d2fe', borderRadius: 9, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--primary-dark)' }}>✨ 새 분야(스탯) 정보 <EmojiWinHint /></div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input value={qForm.newStatEmoji} maxLength={4} onChange={e => setQForm(f => ({ ...f, newStatEmoji: e.target.value }))}
                  style={{ width: 48, textAlign: 'center', fontSize: '1rem', border: '1px solid var(--border)', borderRadius: 7, padding: 6 }} />
                <input value={qForm.newStatName} onChange={e => setQForm(f => ({ ...f, newStatName: e.target.value }))}
                  placeholder="분야 이름 (예: 투자, 기타, 러닝)" required
                  style={{ flex: 1, border: '1px solid var(--border)', borderRadius: 7, padding: '7px 9px', fontSize: '0.84rem' }} />
              </div>
              <select value={qForm.newStatKind} aria-label="새 분야 구조" onChange={e => setQForm(f => ({ ...f, newStatKind: e.target.value }))}
                style={{ border: '1px solid var(--border)', borderRadius: 7, padding: '7px 9px', fontSize: '0.84rem' }}>
                <option value="multi">2단 재능 (하위 스킬로 세분화)</option>
                <option value="single">1단 단일 스킬 (바로 누적)</option>
              </select>
              <EmojiPickerGrid value={qForm.newStatEmoji} onChange={newStatEmoji => setQForm(f => ({ ...f, newStatEmoji }))} />
              <ColorSwatchPicker value={qForm.newStatColor} onChange={newStatColor => setQForm(f => ({ ...f, newStatColor }))} />
              <label className="season-field">
                기록 연결
                <StatActivitySelect className="" groups={statActivityGroups} value={qForm.newStatActivityId || ''} label="새 분야 기록 활동" onChange={newStatActivityId => setQForm(f => ({ ...f, newStatActivityId }))} />
              </label>
            </div>
          )}

          <label className="season-field">
            퀘스트 이름
            <input value={qForm.title} onChange={e => setQForm(f => ({ ...f, title: e.target.value }))} placeholder="예: 기업분석 강의 완강 & 3개 리포트" required />
          </label>

          <div className="season-field-row-2">
            <div className="season-field">
              <span>난이도 (완료 보상)</span>
              <DifficultySelect label="퀘스트 난이도" unit="XP" value={qForm.difficulty} onChange={difficulty => setQForm(f => ({ ...f, difficulty }))} />
            </div>
            <label className="season-field">
              마감일
              <input type="date" value={qForm.dueDate} onChange={e => setQForm(f => ({ ...f, dueDate: e.target.value }))} />
            </label>
          </div>

          <label className="season-field">
            진행도 계산 방식
            <select value={qForm.mode} onChange={e => setQForm(f => ({ ...f, mode: e.target.value }))}>
              <option value="check">☑️ 세부 퀘스트 체크리스트</option>
              <option value="record">🕐 기록 탭 활동 시간 자동 연동</option>
              <option value="media">🎈 여가 탭 매체 진도 자동 연동</option>
            </select>
          </label>

          {qForm.mode === 'record' && (
            <div className="season-field-row-2">
              <label className="season-field">
                연동할 기록 활동
                <select value={qForm.activityId} onChange={e => setQForm(f => ({ ...f, activityId: e.target.value }))}>
                  <option value="">전체 학습 시간</option>
                  {activeActivities.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
              <label className="season-field">
                목표 누적 시간 (시간)
                <input type="number" min={1} max={1000} value={qForm.target} onChange={e => setQForm(f => ({ ...f, target: e.target.value }))} />
              </label>
            </div>
          )}

          {qForm.mode === 'media' && (
            <label className="season-field">
              연동할 여가 매체
              <select value={qForm.mediaId} onChange={e => setQForm(f => ({ ...f, mediaId: e.target.value }))}>
                {progressMedia.length === 0 && <option value="">여가 탭에 등록된 매체가 없어요</option>}
                {progressMedia.map(m => <option key={m.id} value={m.id}>{m.name} ({m.done || 0}/{m.total || 0}{m.unit || ''})</option>)}
              </select>
            </label>
          )}

          {!quest && (
            <label className="season-field">
              초기 세부 퀘스트 (줄바꿈으로 구분 · 선택)
              <textarea rows={3} value={qForm.subText} onChange={e => setQForm(f => ({ ...f, subText: e.target.value }))} placeholder={'예:\n1~5강 듣고 요약\n실전 분석 리포트 작성'} />
            </label>
          )}
        </div>
        <div className="modal-ftr">
          {quest && (
            <button type="button" className="season-btn-outline" style={{ marginRight: 'auto', color: '#dc2626' }} onClick={handleDeleteQuest}>🗑️ 삭제</button>
          )}
          <button type="button" className="season-btn-outline" onClick={onClose}>취소</button>
          <button type="submit" className="season-btn-primary">{quest ? '저장' : '추가'}</button>
        </div>
      </form>
    </div>
  );
}
