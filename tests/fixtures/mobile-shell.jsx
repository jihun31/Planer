import {createRoot} from 'react-dom/client';
import PlannerTab from '../../src/components/tabs/PlannerTab.jsx';
import {MobileHeader,MobileNav} from '../../src/components/mobile/MobileChrome.jsx';
import {MobileHome,MobileServices} from '../../src/components/mobile/MobileHome.jsx';
import {availableServices} from '../../src/features/navigation/mobileServices.mjs';
import {useMobileShortcuts} from '../../src/features/navigation/useMobileShortcuts.js';
import '../../src/styles/index.js';

// 휴대폰 웹앱의 홈·편집·전체 서비스·프로필 메뉴와 시간 관리 집중 화면을 한 화면에 그린다(App.jsx 연결 없이 조각만 검사).
const calls=[];globalThis.mobileCalls=calls;
const services=availableServices(['season','today','planner','control','media','music','notes','groups','groups-plans','groups-ledger','groups-focus']);
const history=[{effectiveDate:'1000-01-01',startHour:8,endHour:3}];
function Harness(){
  const [shortcuts,save]=useMobileShortcuts('phone-user');
  const record=name=>()=>calls.push(name);
  return <div className="app">
    <MobileHeader user={{displayName:'지민'}} settingsReady onHelp={record('help')} onSettings={record('settings')} onPet={record('pet')} onLogout={record('logout')}/>
    <main className="main">
      <section id="home"><MobileHome services={services} shortcuts={shortcuts} onSave={save} onOpen={id=>calls.push('open:'+id)} onAddFeature={record('features')}/></section>
      <section id="services"><MobileServices services={services} onOpen={id=>calls.push('open:'+id)} onAddFeature={record('features')}/></section>
      <section id="timer"><PlannerTab uid="phone-user" scheduleHistory={history} settingsReady focusTimer/></section>
    </main>
    <MobileNav current="home" onNavigate={page=>calls.push('nav:'+page)}/>
  </div>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
