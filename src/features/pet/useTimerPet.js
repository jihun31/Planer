import { useCallback, useEffect, useMemo, useState } from 'react';
import { petTimerArtWidth, petTimerSchedule, stageArtFor, visiblePetId } from './petModel.mjs';
import { petTrimmedArt } from './petPng';

/**
 * 타이머 팝업(Electron 항상 위 창·앱 안 떠 있는 카드)에 넣을 펫 그림.
 * timerPet: App이 넘기는 { prefs, todayMinutes, goalMinutes, counts(metadata) } 또는 펫이 꺼졌으면 null.
 * activityId: 타이머에서 고른(켜 둔) 활동. 그 활동에 정해 둔 펫(없으면 기본 펫)과 그 활동의 구간 그림(stageArtFor)을 쓴다.
 * 그림은 미리 잘라 두고, build(startTs, metadata)가 { arts, schedule }을 바로 만든다(그림이 준비 전이면 null).
 * metadata 활동의 펫·그림이 준비한 것과 다르면(활동을 고르자마자 시작) null을 돌려주고, 그림이 준비되면 다시 보낸다.
 * arts[n]은 n번 그림({ src, ratio, width }), schedule은 petTimerSchedule 결과에서 { at, art }만 남긴 것.
 */
export function useTimerPet(timerPet, control, activityId = null) {
  const prefs = timerPet?.prefs ?? null;
  const pet = prefs ? visiblePetId(prefs, activityId) : null;
  const artKey = pet ? stageArtFor(prefs, pet, activityId).join(',') : '';
  const needed = useMemo(() => (control ? [Number(artKey.split(',')[0])] : [...new Set(artKey.split(',').map(Number))]),
    [artKey, control]);
  const loadKey = pet ? `${pet}|${needed.join(',')}` : '';
  const [loaded, setLoaded] = useState({ key: '', arts: null });

  useEffect(() => {
    if (!loadKey) return undefined;
    let cancelled = false;
    Promise.all(needed.map(art => petTrimmedArt(pet, art))).then((results) => {
      if (cancelled) return;
      const arts = Array(6).fill(null);
      needed.forEach((art, index) => {
        const result = results[index];
        if (result) arts[art] = { ...result, width: petTimerArtWidth(result.ratio) };
      });
      setLoaded({ key: loadKey, arts });
    });
    return () => { cancelled = true; };
  }, [loadKey, pet, needed]);

  const arts = loadKey && loaded.key === loadKey ? loaded.arts : null;
  const todayMinutes = timerPet?.todayMinutes ?? 0;
  const goalMinutes = timerPet?.goalMinutes ?? 0;
  const counts = timerPet?.counts;

  return useCallback((startTs, metadata) => {
    if (!arts || !Number.isFinite(startTs)) return null;
    if (metadata) {
      const own = visiblePetId(prefs, metadata.activityId);
      if (own !== pet || stageArtFor(prefs, own, metadata.activityId).join(',') !== artKey) return null;
    }
    const schedule = petTimerSchedule({
      todayMinutes, goalMinutes, startTs,
      stageArt: artKey.split(',').map(Number),
      fixedStage: control ? 0 : null,
      live: !control && (counts ? counts(metadata ?? {}) : true),
    }).map(({ at, art }) => ({ at, art }));
    if (schedule.some(entry => !arts[entry.art])) return null;
    return { arts, schedule };
  }, [arts, artKey, control, todayMinutes, goalMinutes, counts, prefs, pet]);
}

/** 같은 그림·일정이면 같은 문자열: 바뀔 때만 Electron 창에 다시 보낸다. */
export function timerPetSignature(payload) {
  if (!payload) return 'none';
  return JSON.stringify([payload.schedule, payload.arts.map(art => (art ? art.width + ':' + art.src.length + ':' + art.src.slice(-24) : 0))]);
}
