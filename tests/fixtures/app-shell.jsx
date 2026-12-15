import {createRoot} from 'react-dom/client';
import App from '../../src/App.jsx';
import '../../src/styles/index.js';

// 진짜 App.jsx를 그린다. 로그인 상태는 app-shell-auth-stub.mjs의 setAppAuth로, 서버는 닿지 않는 에뮬레이터 주소로 막는다.
createRoot(document.getElementById('root')).render(<App/>);
