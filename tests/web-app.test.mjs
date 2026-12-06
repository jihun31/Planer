// 휴대폰 웹앱(docs/web-app.md): 빌드 설정·알림 시각 규칙·실행 환경 구분
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { webIndexHtml } from '../vite.web.config.mjs';
import { DEFAULT_PUSH_ALERT_HOUR, alertHourLabel, isAlertHour } from '../src/features/push/pushModel.mjs';
import { desktopApi, isWebApp, takeOpenViewFromUrl } from '../src/lib/platform.js';

test('the web build adds install tags and allows Google sign-in only in its own index.html', () => {
  const source = fs.readFileSync('index.html', 'utf8');
  const html = webIndexHtml(source);
  assert.match(html, /<link rel="manifest" href="\/manifest.webmanifest" \/>/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/icons\/apple-touch-icon.png" \/>/);
  assert.match(html, /script-src 'self' https:\/\/apis.google.com;/);
  assert.match(html, /frame-src 'self' https:\/\/planer-f8cb7.firebaseapp.com https:\/\/accounts.google.com;/);
  assert.match(html, /viewport-fit=cover/);
  // PC 앱이 쓰는 index.html 자체는 그대로다
  assert.doesNotMatch(source, /manifest|apis\.google\.com/);
});

test('the web files the build copies all exist', () => {
  const manifest = JSON.parse(fs.readFileSync('web/manifest.webmanifest', 'utf8'));
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.ok(fs.existsSync(`web${icon.src}`), icon.src);
  for (const file of ['web/sw.js', 'web/icons/apple-touch-icon.png']) assert.ok(fs.existsSync(file), file);
  const hosting = JSON.parse(fs.readFileSync('firebase.json', 'utf8')).hosting;
  assert.equal(hosting.public, 'dist-web');
});

test('push alert hours follow the Discord alert hour rules', () => {
  assert.equal(DEFAULT_PUSH_ALERT_HOUR, 2);
  assert.ok(isAlertHour(0) && isAlertHour(23));
  assert.ok(!isAlertHour(24) && !isAlertHour(-1) && !isAlertHour(1.5) && !isAlertHour('2') && !isAlertHour(null));
  assert.equal(alertHourLabel(2), '새벽 2시 (그날 밤)');
  assert.equal(alertHourLabel(23), '23시');
});

test('outside the web build the platform layer stays out of the way', () => {
  assert.equal(isWebApp, false);
  assert.equal(desktopApi(), null);
  assert.equal(takeOpenViewFromUrl(), null);
});
