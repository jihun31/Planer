import { useState } from 'react';
import { dateShift, duration, goalForDate, weekStart } from '../../features/learning/learningStats.mjs';
import { useArrowKeys } from '../../features/navigation/useArrowKeys';
import { badgeTier, tierLabel } from '../../features/learning/badgeAppearance.mjs';
import LearningMedal from '../learning/LearningMedal.jsx';
import LearningBadgeFrame from '../learning/LearningBadgeFrame.jsx';
import PersonalRecords from '../learning/PersonalRecords.jsx';
import LearningGoalEditor from '../learning/LearningGoalEditor.jsx';
import '../../styles/learning.css';

const shortDate = date => `${Number(date.slice(5,7))}/${Number(date.slice(8,10))}`;
const weekdays = ['월','화','수','목','금','토','일'];
const remainingTime = minutes => `${Math.floor(minutes/60)}시간 ${minutes%60}분`;
function highlightCaption(badge) {
  if (!badge.repeated) return '새 배지 획득';
  if (badge.remaining === null) return '최고 목표 달성';
  return `다음 목표까지 ${badge.type === 'week' ? remainingTime(badge.remaining) : `${badge.remaining}일`}`;
}

export default function LearningTab({ learning, active = false }) {
  const { stats:s, history, ready, error } = learning;
  const [weekOffset,setWeekOffset] = useState(0);
  useArrowKeys(active, delta => setWeekOffset(current => delta < 0 ? current - 1 : Math.min(0, current + 1)));
  const [editing,setEditing] = useState(false);
  const [message,setMessage] = useState('');
  const week = dateShift(weekStart(s.today),weekOffset*7);
  const selectedWeekMinutes = s.weeks[week] || 0;
  const selectedWeekBadge = s.badges.filter(b => b.type === 'week' && selectedWeekMinutes >= b.target)
    .sort((a,b) => b.target-a.target)[0];
  const selectedWeekTier = selectedWeekBadge && badgeTier(selectedWeekBadge.type,selectedWeekBadge.target);
  const weekTopActivities = s.weekTopActivities[week] || [];
  const dates = Array.from({length:7},(_,i) => dateShift(week,i));
  const maxMinutes = Math.max(60, ...dates.map(d => s.days[d]?.minutes || 0));
  const nextWeek = dateShift(weekStart(s.today),7);
  const pending = goalForDate(history,nextWeek);
  const heatStart = dateShift(weekStart(s.today),-42);
  const nextWeeklyBadge = s.badges.find(b => b.type === 'week' && b.target > s.weekMinutes);
  function toggleEditor() { setMessage(''); setEditing(value => !value); }
  if (!ready) return <p role="status" className="learning-notice">학습 기록을 불러오는 중…</p>;
  if (error) return <div className="learning-notice" role="alert">
    <h2>학습 기록을 불러오지 못했습니다</h2>
    <p>{error.code === 'permission-denied' ? 'Firebase 콘솔에서 새 learningGoals 규칙을 적용한 뒤 다시 시도해 주세요.' : '인터넷 연결을 확인한 뒤 다시 시도해 주세요.'}</p>
    <button type="button" className="learning-button" onClick={learning.retry}>다시 시도</button>
  </div>;
  return <div className="learning-page">
    <header className="learning-heading">
      <div><h1>학습 기록</h1><p className="learning-eyebrow">차곡차곡 쌓이는 나의 시간</p></div>
      <button className="learning-button" type="button" onClick={toggleEditor}>{editing ? '닫기' : s.goal ? `하루 목표 ${duration(s.goal.minutes)} · 변경` : '하루 목표 설정'}</button>
    </header>
    {editing && <LearningGoalEditor learning={learning} onSaved={text => { setMessage(text); setEditing(false); }} />}
    {pending && pending.effectiveDate > s.today && <p className="learning-inline-note">예약된 목표: {pending.effectiveDate}부터 하루 {duration(pending.minutes)}</p>}
    {message && <p role="status" className="learning-inline-note">{message}</p>}
    <section className="learning-metrics" aria-label="학습 요약">
      <article className="learning-metric learning-streak"><span>지금 이어가는 기록</span><strong>{s.streak}<small>일 연속 학습중</small></strong><p>{s.days[s.today]?.achieved ? '오늘 목표까지 달성했어요' : s.streak ? '오늘 목표를 채워 기록을 이어가세요' : '하루 목표를 달성하며 시작해 보세요'}</p></article>
      <article className="learning-metric"><span>이번 주 학습</span><strong>{duration(s.weekMinutes)}</strong><p>월요일부터 오늘까지</p></article>
      <article className="learning-metric learning-week-achievements"><span>이번 주 성과</span>
        {s.weekHighlights.length ? <div className="learning-highlight-list">{s.weekHighlights.map(b => <div className="learning-highlight" key={b.id}>
          <LearningMedal tier={badgeTier(b.type,b.target)} />
          <div><strong>{b.label}</strong><small className={b.repeated && b.remaining !== null ? 'learning-highlight-remaining' : undefined}>{highlightCaption(b)}</small></div>
        </div>)}</div> : <><strong>{nextWeeklyBadge ? `${duration(nextWeeklyBadge.target - s.weekMinutes)} 남음` : '이번 주를 시작해 보세요'}</strong>
          <p>{nextWeeklyBadge ? `${nextWeeklyBadge.label} 배지까지` : '학습을 기록하면 성과가 표시됩니다'}</p></>}
        <a href="#learning-badges" className="learning-highlight-link">전체 배지 보기 →</a>
      </article>
    </section>
    <div className="learning-charts">
      <section className="learning-card learning-week-card">
        <div className="learning-card-heading learning-week-heading">
          <div className="learning-week-title">
            <div className="learning-week-title-row"><h2>한 주의 학습</h2>
              {selectedWeekBadge && <div className={`learning-week-badge learning-badge-${selectedWeekTier}`}>
                <LearningMedal tier={selectedWeekTier} /><strong>{selectedWeekBadge.label}</strong>
              </div>}
            </div>
            <p>{shortDate(week)} – {shortDate(dateShift(week,6))} · {duration(selectedWeekMinutes)}</p>
          </div>
          <div className="learning-week-nav"><button type="button" aria-label="이전 주" onClick={() => setWeekOffset(v => v-1)}>‹</button>
            <button type="button" onClick={() => setWeekOffset(0)} disabled={!weekOffset}>이번 주</button>
            <button type="button" aria-label="다음 주" disabled={weekOffset === 0} onClick={() => setWeekOffset(v => Math.min(0,v+1))}>›</button></div>
        </div>
        <div className="learning-bars" role="img" aria-label={dates.map((d,i) => `${weekdays[i]} ${duration(s.days[d]?.minutes || 0)}`).join(', ')}>
          {dates.map((d,i) => <div className={`learning-bar-column ${d === s.today ? 'is-today' : ''}`} key={d}>
            <span className="learning-bar-value">{d > s.today ? '—' : duration(s.days[d]?.minutes || 0)}</span>
            <div className="learning-bar-track"><div className={s.days[d]?.achieved ? 'is-achieved' : ''} style={{height:`${(s.days[d]?.minutes || 0)/maxMinutes*100}%`}} /></div>
            <span>{weekdays[i]}{s.days[d]?.achieved ? ' ✓' : ''}</span><small>{shortDate(d)}</small>
          </div>)}
        </div>
        <p className="learning-caption">초록색은 그날의 목표를 달성한 기록입니다.</p>
        <div className="learning-week-activities">
          <span className="learning-week-activities-label">이 주의 활동:</span>
          {weekTopActivities.length > 0 ? <ol aria-label="선택한 주에 가장 많이 한 활동 3개">
            {weekTopActivities.map(activity => <li key={activity.key}>
              <span className="learning-week-activity-dot" style={{background:activity.color}} />
              <span className="learning-week-activity-name" title={activity.name}>{activity.name}</span>
              <span className="learning-week-activity-time">{duration(activity.minutes)}</span>
            </li>)}
          </ol> : <span className="learning-week-activity-empty">기록 없음</span>}
        </div>
      </section>
      <section className="learning-card"><div className="learning-card-heading"><div><h2>꾸준함의 흔적</h2><p>최근 7주</p></div></div>
        <div className="learning-heatmap">
          <table aria-label="최근 7주 학습 기록 달력"><thead><tr><th scope="col">주</th>{weekdays.map(d => <th scope="col" key={d}>{d}</th>)}</tr></thead>
            <tbody>{Array.from({length:7},(_,w) => <tr key={w}><th scope="row">{shortDate(dateShift(heatStart,w*7))}</th>{Array.from({length:7},(_,d) => {
              const date = dateShift(heatStart,w*7+d), day = s.days[date];
              const label = `${weekdays[d]}요일: ${date > s.today ? '아직 지나지 않은 날' : `${duration(day?.minutes || 0)}${day?.achieved ? ', 목표 달성' : ''}`}`;
              return <td tabIndex={0} aria-label={`${date} ${label}`} title={label} key={date} className={`learning-heat-cell ${date === s.today ? 'is-today' : ''} ${date > s.today ? 'is-future' : day?.achieved ? 'is-achieved' : day?.minutes ? 'is-recorded' : ''}`} />;
            })}</tr>)}</tbody>
          </table>
        </div>
        <p className="learning-legend"><span>□ 기록 없음</span><span>▧ 학습 기록</span><span>🟩 목표 달성</span></p>
      </section>
    </div>
    <PersonalRecords records={s.personalRecords} />
    <section className="learning-card learning-badges" id="learning-badges"><div className="learning-card-heading"><div><h2>나의 배지 <span>{s.badges.filter(b => b.earnedDate).length} / {s.badges.length}</span></h2><p>목표 달성일 총 {s.qualifiedCount}일 · 최장 {s.bestStreak}일 연속</p></div></div>
      {['week','streak'].map(type => <div className="learning-badge-group" key={type}>
        <h3>{type === 'week' ? '한 주의 몰입' : '꾸준한 발걸음'}</h3>
        <div className={`learning-badge-grid learning-badge-grid-${type}`}>{s.badges.filter(b => b.type === type).sort((a,b) => b.target-a.target).map(b => {
          const tier = badgeTier(b.type,b.target);
          return <article key={b.id} className={`learning-badge learning-badge-${tier} ${b.earnedDate ? 'is-earned' : ''}`}>
          <LearningBadgeFrame tier={tier} />
          <span className="learning-badge-tier">{tierLabel[tier]}</span>
          <span className="learning-badge-icon"><LearningMedal tier={tier} /></span><strong>{b.label}</strong>
          <small>{b.earnedDate ? `${b.lastEarnedDate} 달성` : type === 'week' ? `이번 주 ${duration(b.progress)}` : `현재 ${b.progress} / ${b.target}일`}</small>
          <progress aria-label={`${b.label} 진행도`} max={b.target} value={b.earnedDate ? b.target : Math.min(b.progress,b.target)} />
        </article>; })}</div>
      </div>)}
      <p className="learning-caption">저장된 학습 시간만 반영하며, 겹치는 시간은 한 번만 계산합니다. 기록을 수정하거나 삭제하면 배지와 연속 기록도 다시 계산됩니다.</p>
    </section>
  </div>;
}
