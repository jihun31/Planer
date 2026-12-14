// 앱 첫 화면(index.html)이 ErrorBoundary 크래시 없이 정상 마운트되는지 검증
const { runDomTest } = require('./helpers/dom-harness.cjs');

runDomTest(__filename, {
  fixture: 'index.html',
  timeout: 30000,
  window: { width: 1200, height: 800, offscreen: true },
}, async ({ win }) => {
  await new Promise(r => setTimeout(r, 2000));
  const text = await win.webContents.executeJavaScript('document.body.innerText');
  if (text.includes('문제가 발생했습니다')) {
    throw new Error('App crashed with ErrorBoundary: ' + text.slice(0, 200));
  }
  return 'app boot OK: ' + text.slice(0, 60).replace(/\n/g, ' ');
});
