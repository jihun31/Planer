import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import PetSettingsDialog from '../../src/components/pet/PetSettingsDialog.jsx';
import { PetTimerGoal, PetTimerSlot } from '../../src/components/pet/PetStatusCard.jsx';
import { petProgress, stageArtForPet } from '../../src/features/pet/petModel.mjs';
import { usePetPreferences } from '../../src/features/pet/usePetPreferences.js';
import '../../src/styles/index.js';

function Harness() {
  const [prefs, updatePrefs] = usePetPreferences('pet-test-user');
  const [studying, setStudying] = useState(true);
  const progress = petProgress({
    pet: prefs.pet,
    todayMinutes: 240,
    goalMinutes: 240,
    started: true,
    studying,
    stageArt: stageArtForPet(prefs, prefs.pet),
  });
  return (
    <div style={{ padding: 16 }}>
      <label>
        <input type="checkbox" id="toggle-studying" checked={studying} onChange={e => setStudying(e.target.checked)} />
        공부 중
      </label>
      <div className="pet-test-timer">
        <PetTimerSlot progress={progress} />
        <div className="pet-timer-stage">{progress.stage}단계 · {progress.pct}% · {progress.stageName}</div>
        <PetTimerGoal progress={progress} />
      </div>
      <PetSettingsDialog prefs={prefs} onUpdate={updatePrefs} onClose={() => {}} />
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Harness />);
