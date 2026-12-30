import { useCallback, useEffect, useState } from 'react';
import { claimTimer, forgetTimer, listKeptTimers } from './timerKeeper';
import { findTimerRecord, saveTimerRecord, watchTimerRecord } from './timerRecords';
import { adoptTimerSave, discardTimerSave } from './timerSaves';

// 이 기기에 남은 타이머를 계정마다 정리한다. 다른 창에서 켜 둔 타이머는(이 창을 연 뒤에 켠 것도) 그 창이 꺼질 때까지 건드리지 않는다.
// - 서버가 이미 받은 기록이면 조용히 지운다.
// - 정지했지만 보내지 못한 기록이면 timerSaves에 넘긴다(보내는 중이면 결과를 지켜보고, 저장되지 않았으면 TimerSaveAlert가 알린다).
// - 켜 둔 채 꺼진 타이머면 돌려줘 사용자에게 묻는다(TimerRecovery).
export function useTimerRecovery(uid) {
  const [questions, setQuestions] = useState([]); // { timer, free }
  useEffect(() => {
    const stops = new Map(); // 지켜보는 타이머 → 그만두는 함수
    const track = timer => {
      let active = true, unwatch = () => {};
      const settle = (kept, state) => {
        if (state === 'synced' || kept.segments?.length === 0) { forgetTimer(uid, kept); free(); }
        else if (state === 'queued') {
          const save = adoptTimerSave(uid, kept, 'queued', saveTimerRecord, free);
          unwatch = watchTimerRecord(uid, kept, next => {
            if (next === 'queued') return;
            unwatch();
            if (next === 'synced') discardTimerSave(save);
            else settle(kept, null);
          });
        } else if (kept.segments) adoptTimerSave(uid, kept, 'rejected', saveTimerRecord, free);
        else setQuestions(list => [...list, { timer: kept, free }]);
      };
      const free = claimTimer(uid, timer, async kept => {
        const state = await findTimerRecord(uid, kept).catch(() => null);
        if (active) settle(kept, state);
      });
      return () => { active = false; unwatch(); free(); };
    };
    const refresh = () => {
      for (const timer of listKeptTimers(uid)) {
        const id = `${timer.control}:${timer.startTs}`;
        if (!stops.has(id) && timer.startTs <= Date.now()) stops.set(id, track(timer));
      }
    };
    refresh();
    window.addEventListener('storage', refresh);
    return () => { window.removeEventListener('storage', refresh); stops.forEach(stop => stop()); setQuestions([]); };
  }, [uid]);
  const answer = useCallback(question => {
    setQuestions(list => list.filter(item => item !== question));
    question.free();
  }, []);
  return [questions, answer];
}
