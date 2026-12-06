import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.js'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { isWebApp } from './lib/platform'
import { SERVICE_WORKER_URL } from './features/push/pushService'

// 휴대폰 웹앱: 휴대폰 폭 스타일(web-app.css)을 켜고, 홈 화면 설치·푸시용 서비스 워커를 등록한다.
if (isWebApp) {
  document.documentElement.classList.add('web-app')
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register(SERVICE_WORKER_URL).catch(() => {}) })
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary scope="앱" fullScreen>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
