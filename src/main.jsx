import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.js'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { isWebApp } from './lib/platform'
import { SERVICE_WORKER_URL } from './features/push/pushService'

const PRELOAD_RELOAD_KEY = 'planer-preload-reload'

// 휴대폰 웹앱: 휴대폰 폭 스타일(web-app.css)을 켜고, 홈 화면 설치·푸시용 서비스 워커를 등록한다.
if (isWebApp) {
  document.documentElement.classList.add('web-app')
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register(SERVICE_WORKER_URL).catch(() => {}) })
  }
  // 새 버전을 배포하면 옛 해시의 코드 파일이 사라져 화면 코드 받기가 실패한다. React.lazy는 실패를 기억해
  // ErrorBoundary의 "다시 시도"로는 복구되지 않으므로, 이때만 새로고침해 새 index.html을 받는다(무한 반복 방지: 1분에 한 번).
  window.addEventListener('vite:preloadError', (event) => {
    const last = Number(sessionStorage.getItem(PRELOAD_RELOAD_KEY) || 0)
    if (Date.now() - last < 60_000) return
    sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()))
    event.preventDefault()
    window.location.reload()
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary scope="앱" fullScreen>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
