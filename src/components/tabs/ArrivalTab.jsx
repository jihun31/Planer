import { useState } from 'react';
import { useArrival } from '../../features/habits/useArrival';
import { formatClock, parseTargetTime } from '../../features/habits/arrivalCore.mjs';
import { plannerDate } from '../../features/planner/scheduleTime.mjs';
import { useSettingHelp } from '../SettingHelp';
import ArrivalTargetSetting from '../habits/ArrivalTargetSetting';
import '../../styles/habits.css';

const STATUS_LABEL = {
  success: '성공', late: '늦음', none: '기록 없음', waiting: '대기 중', missed: '아직 시작 안 함', future: '',
};
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// 이번 달 도착 시각 추이: 가로는 날짜, 세로는 시각(위가 이른 시각). 점선은 그날의 목표 시각.
function ArrivalChart({ days }) {
  const points = days.filter(day => day.arrival !== null);
  const targets = days.map(day => parseTargetTime(day.target));
  const values = [...points.map(day => day.arrival), ...targets];
  const top = Math.floor((Math.min(...values) - 30) / 60) * 60;
  const bottom = Math.ceil((Math.max(...values) + 30) / 60) * 60;
  const width = 640, height = 180, left = 44, right = 12, upper = 12, lower = 24;
  const x = day => left + ((day - 1) / Math.max(1, days.length - 1)) * (width - left - right);
  const y = minutes => upper + ((minutes - top) / Math.max(60, bottom - top)) * (height - upper - lower);
  const hours = [];
  const step = bottom - top > 360 ? 120 : 60;
  for (let minutes = top; minutes <= bottom; minutes += step) hours.push(minutes);
  // 목표가 바뀐 날이 있으면 계단 모양으로 그린다.
  const targetPath = days.map((day, index) => `${index ? 'L' : 'M'}${x(day.day)},${y(targets[index])}`).join(' ');
  const segments = [];
  points.forEach((day, index) => {
    const previous = points[index - 1];
    if (previous && previous.day === day.day - 1) segments.push([previous, day]);
  });
  return <figure className="arrival-chart">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="이번 달 도착 시각 추이">
      {hours.map(minutes => <g key={minutes} className="arrival-chart-grid">
        <line x1={left} x2={width - right} y1={y(minutes)} y2={y(minutes)} />
        <text x={left - 6} y={y(minutes)} dy="0.32em" textAnchor="end">{formatClock(minutes)}</text>
      </g>)}
      {[1, 8, 15, 22, days.length].filter((day, index, list) => list.indexOf(day) === index && day <= days.length)
        .map(day => <text key={day} className="arrival-chart-day" x={x(day)} y={height - 6} textAnchor="middle">{day}일</text>)}
      <path className="arrival-chart-target" d={targetPath} />
      {segments.map(([a, b]) => <line key={a.day} className="arrival-chart-line" x1={x(a.day)} y1={y(a.arrival)} x2={x(b.day)} y2={y(b.arrival)} />)}
      {points.map(day => <g key={day.day} className={`arrival-chart-point arrival-${day.status}`}>
        <circle className="arrival-chart-hit" cx={x(day.day)} cy={y(day.arrival)} r="10" />
        <circle cx={x(day.day)} cy={y(day.arrival)} r="4.5" />
        <title>{`${day.day}일 ${formatClock(day.arrival)} 도착 (목표 ${day.target}, ${STATUS_LABEL[day.status]})`}</title>
      </g>)}
    </svg>
    <figcaption className="arrival-chart-legend">
      <span><i className="arrival-key arrival-key-success" />목표 안 도착</span>
      <span><i className="arrival-key arrival-key-late" />늦은 도착</span>
      <span><i className="arrival-key arrival-key-target" />목표 시각</span>
    </figcaption>
  </figure>;
}

function MonthGrid({ days }) {
  const [year, month] = days[0].date.split('-').map(Number);
  const offset = new Date(year, month - 1, 1).getDay();
  return <div className="arrival-grid" role="table" aria-label="날짜별 도착 기록">
    <div role="row" className="arrival-grid-head">
      {WEEKDAYS.map(name => <span key={name} role="columnheader">{name}</span>)}
    </div>
    <div role="row" className="arrival-grid-days">
      {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} className="arrival-cell arrival-blank" aria-hidden="true" />)}
      {days.map(day => <span key={day.date} role="cell" data-date={day.date} className={`arrival-cell arrival-${day.status}`}
        title={day.arrival !== null ? `목표 ${day.target}` : undefined}>
        <span className="arrival-cell-day">{day.day}</span>
        <span className="arrival-cell-time">{day.arrival !== null ? formatClock(day.arrival) : ''}</span>
        <span className="arrival-cell-status">{day.status === 'success' ? '✓ ' : day.status === 'late' ? '△ ' : ''}{STATUS_LABEL[day.status]}</span>
      </span>)}
    </div>
  </div>;
}

export default function ArrivalTab({ uid }) {
  const help = useSettingHelp();
  const [shown, setShown] = useState(() => { const [year, month] = plannerDate().split('-').map(Number); return { year, month: month - 1 }; });
  const data = useArrival(uid, shown.year, shown.month);
  const [todayYear, todayMonth] = data.today.split('-').map(Number);
  const isCurrentMonth = shown.year === todayYear && shown.month === todayMonth - 1;
  const move = delta => setShown(({ year, month }) => {
    const next = new Date(year, month + delta, 1);
    return { year: next.getFullYear(), month: next.getMonth() };
  });
  const todayStatus = data.month.days.find(day => day.date === data.today)?.status;
  const { month } = data;
  const todayText = data.todayArrival !== null ? `${formatClock(data.todayArrival)} 도착`
    : todayStatus === 'waiting' ? '아직 시작 전' : '아직 시작한 활동 없음';

  return <div className="habits-tab arrival-tab">
    <div className="habits-hdr">
      <div>
        <h2 className="habits-title setting-help-label">☀️ 아침 도착 기록{help.button('arrival', '아침 도착 기록')}</h2>
        {help.shown('arrival') && <p className="habits-intro">새벽 5시 이후 처음 시작한 활동(기록·통제 타이머나 시간표 기록)의 시각이 그날의 도착 시각이에요.
          목표 시각 안에 시작하면 성공이고, 목표 시각은 오른쪽에서 바꿀 수 있고(24시간제, 05:00~23:59), 바꾸면 지난 기록도 새 목표로 다시 판정해요.</p>}
      </div>
      <ArrivalTargetSetting uid={uid} />
    </div>

    {data.error && <p role="alert">활동 기록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.
      <button type="button" className="block-manage-btn" onClick={data.retry}>다시 시도</button></p>}

    <div className="arrival-summary">
      <div className={`arrival-stat arrival-${todayStatus}`}>
        <span className="arrival-stat-label">오늘</span>
        <strong>{data.loading ? '…' : todayText}</strong>
        <span className="arrival-stat-note">목표 {data.todayTarget}{todayStatus === 'success' ? ' · ✓ 성공' : todayStatus === 'late' ? ' · △ 늦음' : ''}</span>
      </div>
      <div className="arrival-stat">
        <span className="arrival-stat-label">연속 성공</span>
        <strong>{data.loading ? '…' : `${data.streak.days}일${data.streak.capped ? ' 이상' : ''}`}</strong>
        <span className="arrival-stat-note">{todayStatus === 'waiting' ? '오늘 성공하면 이어져요' : '목표 안에 시작한 날이 이어진 수'}</span>
      </div>
      <div className="arrival-stat">
        <span className="arrival-stat-label">{isCurrentMonth ? '이번 달' : `${shown.month + 1}월`} 성공</span>
        <strong>{data.loading ? '…' : `${month.successDays} / ${month.judgedDays}일`}</strong>
        <span className="arrival-stat-note">평균 도착 {month.averageArrival !== null ? formatClock(month.averageArrival) : '-'}</span>
      </div>
    </div>

    <section className="arrival-month">
      <div className="arrival-month-nav">
        <button type="button" className="block-manage-btn" aria-label="이전 달" onClick={() => move(-1)}>‹</button>
        <h3>{shown.year}년 {shown.month + 1}월</h3>
        <button type="button" className="block-manage-btn" aria-label="다음 달" disabled={isCurrentMonth} onClick={() => move(1)}>›</button>
      </div>
      {data.loading ? <p role="status" className="today-block-empty">불러오는 중…</p> : <>
        {month.arrivedDays > 0 ? <ArrivalChart days={month.days} />
          : <p className="today-block-empty">이 달에는 아직 도착 기록이 없어요.</p>}
        <MonthGrid days={month.days} />
      </>}
    </section>
  </div>;
}
