import { Suspense } from 'react';
import { orderTabs, tabAvailable } from '../../features/navigation/appTabs.mjs';
import { FeatureDialog, HelpDialog, PetSettingsWindow, ScheduleSettings } from '../../features/navigation/lazyViews';
import { isWebApp } from '../../lib/platform';
import ErrorBoundary from '../ErrorBoundary';

// 앱 위에 뜨는 창들(설정·도움말·기능 추가·펫). dialogs는 useAppDialogs의 값이다.
// 창 하나가 깨지면 다른 화면은 두고 창만 닫는다(ErrorBoundary).
export default function AppDialogs({ uid, dialogs, schedule, discord, serverInfo, push, features, pet }) {
  const { settingsUser, setSettingsUser, helpOpen, setHelpOpen, featuresOpen, setFeaturesOpen, petDialogOpen, setPetDialogOpen } = dialogs;
  const { tabOrder, setTabOrder, tabContext, tabVisibility, onChange } = features;
  return <ErrorBoundary scope="창" resetKey={`${uid}-${settingsUser}-${helpOpen}-${featuresOpen}-${petDialogOpen}`}
    onReset={() => { setSettingsUser(null); setHelpOpen(false); setFeaturesOpen(false); setPetDialogOpen(false); }}>
    <Suspense fallback={null}>
      {settingsUser === uid && <ScheduleSettings key={uid} uid={uid} history={schedule.history}
        ready={schedule.ready} error={schedule.error} onClose={() => setSettingsUser(null)} discord={discord} serverInfo={serverInfo}
        push={isWebApp ? push : null} />}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      {featuresOpen && <FeatureDialog tabs={orderTabs(tabOrder).filter(tab => tabAvailable(tab, tabContext))} context={tabContext} visibility={tabVisibility}
        onChange={onChange} order={tabOrder} onOrderChange={setTabOrder} onClose={() => setFeaturesOpen(false)} />}
      {petDialogOpen && <PetSettingsWindow uid={uid} showControl={pet.showControl} prefs={pet.prefs} onUpdate={pet.onUpdate}
        onClose={() => setPetDialogOpen(false)} />}
    </Suspense>
  </ErrorBoundary>;
}
