// 돈까스 인증 알림의 Windows 알림 모양.
// 'reminder' 형식에 버튼을 달면 Windows가 몇 초 뒤 알림 센터로 넣지 않고, 사용자가 누르거나 닫을 때까지 화면에 남긴다.
// 누르면 planer://checkin 주소로 앱을 연다(protocol). foreground로 두면 Windows가 켜져 있는 앱에 알리지 않고
// exe를 새로 실행해, 새 프로세스는 단일 실행 잠금으로 바로 꺼지고 인증 탭은 열리지 않았다.
const CHECKIN_URL = 'planer://checkin';
const escapeXml = text => text.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch]);

function checkInToastXml(title, body) {
  return `<toast scenario="reminder" launch="${CHECKIN_URL}" activationType="protocol">
  <visual>
    <binding template="ToastGeneric">
      <text>${escapeXml(title)}</text>
      <text>${escapeXml(body)}</text>
    </binding>
  </visual>
  <actions>
    <action content="인증하러 가기" arguments="${CHECKIN_URL}" activationType="protocol"/>
    <action content="닫기" arguments="dismiss" activationType="system"/>
  </actions>
</toast>`;
}

// 실행 인자에 인증 탭 열기 주소가 있는지. Windows는 알림 주소 끝에 '/'를 붙여 넘긴다 (planer://checkin/)
function isCheckInUrl(arg) {
  try {
    const url = new URL(arg);
    return url.protocol === 'planer:' && url.hostname.toLowerCase() === 'checkin' && (url.pathname === '' || url.pathname === '/');
  } catch { return false; }
}

module.exports = { CHECKIN_URL, checkInToastXml, isCheckInUrl };
