const test = require('node:test');
const assert = require('node:assert/strict');
const { nudgeToastXml, readNudgeAlert, isFriendsUrl, focusEndToastXml, readFocusEndAlert } = require('../electron/nudge-toast.cjs');

const PNG = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString('base64');

test('깨우기 알림은 한 줄이고, 왼쪽 그림은 보낸 사람 펫, 누르면 planer://friends', () => {
  const xml = nudgeToastXml('⏰ 지훈: <공부> & "가자"', String.raw`C:\Users\me\AppData\Local\Temp\planer-nudge-icons\ab.png`);
  assert.match(xml, /<toast launch="planer:\/\/friends" activationType="protocol">/);
  assert.match(xml, /<image placement="appLogoOverride" src="file:\/\/\/C:\/Users\/me\/AppData\/Local\/Temp\/planer-nudge-icons\/ab.png"\/>/);
  assert.equal(xml.match(/<text>/g).length, 1, '제목과 내용을 나누지 않는다');
  assert.match(xml, /<text>⏰ 지훈: &lt;공부&gt; &amp; &quot;가자&quot;<\/text>/);
  assert.doesNotMatch(nudgeToastXml('⏰ 지훈님이 깨웠어요'), /<image/, '펫을 껐으면 앱 기본 아이콘');
});

test('렌더러 요청 검사: id·한 줄 글·PNG 그림만 받는다', () => {
  const ok = readNudgeAlert({ id: 'grp1-uidA', text: '⏰ 지훈님이\n깨웠어요', icon: PNG });
  assert.equal(ok.text, '⏰ 지훈님이 깨웠어요');
  assert.equal(ok.icon.readUInt32BE(0), 0x89504e47);
  assert.equal(readNudgeAlert({ id: 'g-u', text: 'hi' }).icon, null);
  assert.equal(readNudgeAlert({ id: 'g-u', text: 'hi', icon: 'data:image/png;base64,AAAA' }).icon, null, 'PNG 서명이 아니면 그림 없이');
  for (const bad of [null, {}, { id: '../x', text: 'hi' }, { id: 'g', text: '' }, { id: 'g', text: 'x'.repeat(121) },
    { id: 'g', text: 'hi', icon: 'data:image/svg+xml;base64,AAAA' }, { id: 'g', text: 'hi', icon: 'data:image/png;base64,' + 'A'.repeat(500 * 1024) }]) {
    assert.equal(readNudgeAlert(bad), null, JSON.stringify(bad)?.slice(0, 60));
  }
});

test('알림이 넘긴 주소는 끝의 / 유무와 관계없이 친구 그룹 열기로 본다', () => {
  for (const arg of ['planer://friends', 'planer://friends/', 'PLANER://FRIENDS/']) assert.equal(isFriendsUrl(arg), true, arg);
  for (const arg of ['planer://friends/x', 'planer://checkin/', 'https://friends/', '--flag', '']) assert.equal(isFriendsUrl(arg), false, arg);
});

test('같이 집중 세션 종료 알림은 소리 없이 제목·한 줄, 누르면 친구 그룹', () => {
  const xml = focusEndToastXml('🔥 25분 세션 끝!', '타이머는 계속 가요. <정지> & 끝');
  assert.match(xml, /<toast launch="planer:\/\/friends" activationType="protocol">/);
  assert.match(xml, /<audio silent="true"\/>/);
  assert.equal(xml.match(/<text>/g).length, 2);
  assert.match(xml, /<text>타이머는 계속 가요. &lt;정지&gt; &amp; 끝<\/text>/);
  assert.deepEqual(readFocusEndAlert({ title: ' 🔥 25분\n세션 끝! ', body: '수고했어요.' }), { title: '🔥 25분 세션 끝!', body: '수고했어요.' });
  for (const bad of [null, {}, { title: '', body: 'x' }, { title: 'x', body: ' ' }, { title: 'x'.repeat(121), body: 'x' }, { title: 'x', body: 3 }]) {
    assert.equal(readFocusEndAlert(bad), null, JSON.stringify(bad));
  }
});
