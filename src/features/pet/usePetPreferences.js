import { useMemo, useSyncExternalStore } from 'react';
import { DEFAULT_PET_PREFERENCES, readPetPreferences } from './petModel.mjs';

const changeEvent = 'planer:pet-preferences';

function subscribe(onChange) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function usePetPreferences(uid) {
  const key = uid ? `planer:pet-preferences:${uid}` : null;
  const read = () => {
    try { return key ? window.localStorage.getItem(key) : null; }
    catch { return null; }
  };
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const prefs = useMemo(() => (key ? readPetPreferences(raw) : { ...DEFAULT_PET_PREFERENCES }), [key, raw]);

  const updatePrefs = patch => {
    if (!key) return;
    const next = readPetPreferences({ ...readPetPreferences(read()), ...patch });
    window.localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(changeEvent));
  };

  return [prefs, updatePrefs];
}
