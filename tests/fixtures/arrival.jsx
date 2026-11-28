import React from 'react';
import { createRoot } from 'react-dom/client';
import ArrivalTab from '../../src/components/tabs/ArrivalTab.jsx';
import ArrivalTargetSetting from '../../src/components/habits/ArrivalTargetSetting.jsx';
import { useSettingHelp } from '../../src/components/SettingHelp.jsx';
import { UI_COPY } from '../../src/features/copy/uiCopy.mjs';
import '../../src/styles/index.js';

const copy = { editing: false, field: key => UI_COPY.settings[key], value: key => UI_COPY.settings[key] };
function Settings() {
  const help = useSettingHelp();
  return <div className="schedule-settings"><ArrivalTargetSetting uid="arrival-user" copy={copy} help={help} /></div>;
}
createRoot(document.getElementById('root')).render(<>
  <Settings />
  <ArrivalTab uid="arrival-user" />
</>);
