import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig } from 'vite'
import desktopConfig from './vite.config.mjs'

// 휴대폰 웹앱 배포본 (docs/web-app.md). `npm run build:web` → dist-web → Firebase Hosting(planer-f8cb7.web.app).
// PC 앱 빌드(vite.config.mjs → dist)와 같은 src/를 쓰고, 웹앱에만 필요한 것을 여기서 더한다.
// - import.meta.env.MODE === 'web' → src/lib/platform.js의 isWebApp
// - index.html: 홈 화면 설치(manifest·아이콘)와 Google 로그인(apis.google.com 스크립트, 로그인 처리 창)을 허용
// - web/의 서비스 워커·manifest·아이콘을 dist-web에 넣는다
const root = path.dirname(fileURLToPath(import.meta.url))
const WEB_FILES = ['sw.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png']

const HEAD_TAGS = `
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <meta name="theme-color" content="#4f46e5" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Planner" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  </head>`

function replaceOnce(html, from, to) {
  if (!html.includes(from)) throw new Error(`index.html에서 "${from}"을 찾지 못했습니다. vite.web.config.mjs를 함께 고쳐 주세요.`)
  return html.replace(from, to)
}

export function webIndexHtml(html) {
  html = replaceOnce(html, "script-src 'self'", "script-src 'self' https://apis.google.com")
  html = replaceOnce(html, "frame-src 'none'", "frame-src 'self' https://planer-f8cb7.firebaseapp.com https://accounts.google.com")
  html = replaceOnce(html, 'content="width=device-width, initial-scale=1.0"', 'content="width=device-width, initial-scale=1.0, viewport-fit=cover"')
  return replaceOnce(html, '\n  </head>', HEAD_TAGS)
}

const webApp = {
  name: 'planer-web-app',
  apply: 'build',
  transformIndexHtml: webIndexHtml,
  generateBundle() {
    for (const file of WEB_FILES) {
      this.emitFile({ type: 'asset', fileName: file, source: fs.readFileSync(path.join(root, 'web', file)) })
    }
  },
}

export default mergeConfig(desktopConfig, defineConfig({
  mode: 'web',
  base: '/',
  plugins: [webApp],
  build: { outDir: 'dist-web', emptyOutDir: true },
}))
