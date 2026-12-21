import { lazy } from 'react';

// 할 일 말고는 처음 열 때 코드를 받는다. 시작 뒤 한가할 때 미리 받아 두어 탭 전환은 기다리지 않는다.
const lazyViews = {
  season: () => import('../../components/season/SeasonTab'),
  media: () => import('../../components/tabs/MediaTab'),
  planner: () => import('../../components/tabs/PlannerTab'),
  habits: () => import('../../components/tabs/HabitsTab'),
  arrival: () => import('../../components/tabs/ArrivalTab'),
  notes: () => import('../../components/tabs/NotesTab'),
  groups: () => import('../../components/tabs/FriendGroupsTab'),
  settings: () => import('../../components/ScheduleSettings'),
  help: () => import('../../components/HelpDialog'),
  features: () => import('../../components/FeatureDialog'),
  petDialog: () => import('../../components/pet/PetSettingsWindow'),
  goalDialog: () => import('../../components/learning/LearningGoalDialog'),
  music: () => import('../music/MusicGallery'),
};
export const SeasonTab = lazy(lazyViews.season);
export const MediaTab = lazy(lazyViews.media);
export const WorksGallery = lazy(() => lazyViews.media().then(module => ({ default: module.WorksGallery })));
export const PlannerTab = lazy(lazyViews.planner);
export const HabitsTab = lazy(lazyViews.habits);
export const ArrivalTab = lazy(lazyViews.arrival);
export const NotesTab = lazy(lazyViews.notes);
export const FriendGroupsTab = lazy(lazyViews.groups);
export const ScheduleSettings = lazy(lazyViews.settings);
export const HelpDialog = lazy(lazyViews.help);
export const FeatureDialog = lazy(lazyViews.features);
export const PetSettingsWindow = lazy(lazyViews.petDialog);
export const LearningGoalDialog = lazy(lazyViews.goalDialog);
export const MusicGallery = lazy(lazyViews.music);

export function preloadLazyViews() {
  const load = () => Object.values(lazyViews).forEach(loader => loader().catch(() => {}));
  if (typeof window.requestIdleCallback !== 'function') {
    const timer = setTimeout(load, 1500);
    return () => clearTimeout(timer);
  }
  const handle = window.requestIdleCallback(load, { timeout: 3000 });
  return () => window.cancelIdleCallback(handle);
}
