// 활동별 펫 확인 화면: 실제 PlannerTab(기록·통제)·TimerBlock·펫 설정 창을 App.jsx와 같은 펫 연결로 띄운다.
// 기록·통제 데이터는 data.jsx로 바꿔 끼운다(로그인·Firestore 없이).
import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PlannerTab from '../../src/components/tabs/PlannerTab.jsx';
import PetSettingsDialog from '../../src/components/pet/PetSettingsDialog.jsx';
import PetArt from '../../src/components/pet/PetArt.jsx';
import { usePetPreferences } from '../../src/features/pet/usePetPreferences.js';
import { sharedPetFromProgress, visiblePetProgress } from '../../src/features/pet/petModel.mjs';
import { useRunningActivityId, useRunningStudyTimer } from '../../src/features/planner/runningTimer.js';
import { presenceDoc } from '../../src/features/groups/groupWrites.mjs';
import { nudgeDoc } from '../../src/features/groups/nudgeModel.mjs';
import '../../src/styles/index.js';

const uid = 'pet-user';
const history = [{ effectiveDate: '1000-01-01', startHour: 8, endHour: 3 }];
const activityGroups = [
  { id: 'study', label: '기록', activities: [{ id: 'lecture', name: '강의', color: '#ef4444' }, { id: 'reading', name: '독서', color: '#14b8a6' },
    { id: 'english', name: '영어', color: '#ec4899' }] },
  { id: 'control', label: '통제', activities: [{ id: 'youtube', name: '유튜브', color: '#dc2626' }, { id: 'move', name: '이동', color: '#2563eb' },
    { id: 'rest', name: '휴식', color: '#2563eb' }] },
];
// 오늘 기록 190분 / 목표 240분 → 4단계(75%)
const TODAY = 190, GOAL = 240;

function Harness() {
  const [prefs, updatePrefs] = usePetPreferences(uid);
  const [dialog, setDialog] = useState(false);
  // App.jsx처럼 기록 타이머 정지 후 휴식(Flowtime)을 통제 화면 휴식 타이머로 바로 시작한다.
  const [flowRest, setFlowRest] = useState(null);
  globalThis.startRest = () => setFlowRest({ minutes: 10 });
  const runningActivityId = useRunningActivityId(uid);
  const studying = Boolean(useRunningStudyTimer(uid));
  // App.jsx와 같은 계산
  const { current, idle } = visiblePetProgress(prefs, runningActivityId, { todayMinutes: TODAY, goalMinutes: GOAL, started: true, studying });
  const shared = sharedPetFromProgress(current, idle);
  const petEnabled = Boolean(current);
  const timerPet = useMemo(() => (petEnabled ? { prefs, todayMinutes: TODAY, goalMinutes: GOAL, counts: () => true } : null), [petEnabled, prefs]);
  const presence = presenceDoc({ uid, baseDate: '2026-12-08', studying, todayBaseMinutes: TODAY, pet: shared, ts: 0 });
  const nudge = nudgeDoc({ fromUid: uid, toUid: 'friend', fromName: '나', pet: shared, sentDate: '2026-12-08', ts: 0 });
  const props = { uid, scheduleHistory: history, settingsReady: true, timerPet };
  return <main style={{ maxWidth: 1280, margin: '16px auto' }}>
    <div id="status" style={{ display: 'flex', gap: 16, alignItems: 'center', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 10, marginBottom: 12 }}>
      <button type="button" className="btn-signout" id="open-pet" onClick={() => setDialog(true)}>🐾 펫</button>
      <span>켜 둔 타이머 활동: <b id="running">{runningActivityId ?? '없음'}</b></span>
      <span>보이는 펫: <b id="shown">{current?.pet}</b></span>
      <span id="friend" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>친구 카드(presence)
        {presence.petType && <PetArt pet={presence.petType} stage={presence.petStage} size={40} />}
        <code>petType={presence.petType} petStage={presence.petStage}</code></span>
      <span>깨우기: <code id="nudge">petType={nudge.petType} petStage={nudge.petStage}</code></span>
    </div>
    <section id="study"><PlannerTab {...props} petProgress={current} /></section>
    <section id="control" style={{ marginTop: 24 }}><PlannerTab {...props} control flowRestTarget={flowRest} /></section>
    {dialog && <PetSettingsDialog prefs={prefs} onUpdate={updatePrefs} onClose={() => setDialog(false)} activityGroups={activityGroups} />}
  </main>;
}
createRoot(document.getElementById('root')).render(<Harness />);
