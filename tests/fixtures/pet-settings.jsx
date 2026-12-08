import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import PetSettingsDialog from '../../src/components/pet/PetSettingsDialog.jsx';
import { PetTimerGoal, PetTimerSlot } from '../../src/components/pet/PetStatusCard.jsx';
import { petProgress, stageArtForPet, visiblePetId } from '../../src/features/pet/petModel.mjs';
import { usePetPreferences } from '../../src/features/pet/usePetPreferences.js';
import '../../src/styles/index.js';

const activityGroups = [
  { id: 'study', label: '기록', activities: [{ id: 'reading', name: '독서', color: '#2563eb' }, { id: 'math', name: '수학', color: '#16a34a' }] },
  { id: 'control', label: '통제', activities: [{ id: 'gym', name: '운동', color: '#f59e0b' }] },
];

function Harness() {
  const [prefs, updatePrefs] = usePetPreferences('pet-test-user');
  const [studying, setStudying] = useState(true);
  // 켜 둔 타이머의 활동(없으면 null). 활동 펫이 있으면 기본 펫 대신 보인다.
  const [runningActivity, setRunningActivity] = useState(null);
  const shownPet = visiblePetId(prefs, runningActivity);
  const progress = petProgress({
    pet: shownPet,
    todayMinutes: 240,
    goalMinutes: 240,
    started: true,
    studying,
    stageArt: stageArtForPet(prefs, shownPet),
  });
  return (
    <div style={{ padding: 16 }}>
      <label>
        <input type="checkbox" id="toggle-studying" checked={studying} onChange={e => setStudying(e.target.checked)} />
        공부 중
      </label>
      <select id="running-activity" value={runningActivity ?? ''} onChange={e => setRunningActivity(e.target.value || null)}>
        <option value="">타이머 꺼짐</option>
        {activityGroups.flatMap(group => group.activities).map(activity => <option key={activity.id} value={activity.id}>{activity.name}</option>)}
      </select>
      <span id="shown-pet">{progress.pet}</span>
      <div className="pet-test-timer">
        <PetTimerSlot progress={progress} />
        <div className="pet-timer-stage">{progress.stage}단계 · {progress.pct}% · {progress.stageName}</div>
        <PetTimerGoal progress={progress} />
      </div>
      <PetSettingsDialog prefs={prefs} onUpdate={updatePrefs} onClose={() => {}} activityGroups={activityGroups} />
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Harness />);
