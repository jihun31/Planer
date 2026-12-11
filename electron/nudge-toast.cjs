// 친구 그룹 깨우기의 Windows 알림 모양. 한 줄(제목만)로 띄우고, 왼쪽 그림(appLogoOverride)은 보낸 사람의 펫 PNG다.
// 누르면 planer://friends 주소로 앱을 연다(protocol). 켜져 있는 앱은 second-instance로 이 주소를 받는다(checkin-toast.cjs 참고).
const FRIENDS_URL = 'planer://friends';
const NUDGE_ID_PATTERN = /^[A-Za-z0-9_-]{1,300}$/;
const PNG_DATA_URL = 'data:image/png;base64,';
const MAX_ICON_LENGTH = 400 * 1024;
const escapeXml = text => text.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch]);

function nudgeToastXml(text, iconPath = null) {
  const logo = iconPath
    ? `\n      <image placement="appLogoOverride" src="${escapeXml(`file:///${iconPath.replace(/\\/g, '/')}`)}"/>`
    : '';
  return `<toast launch="${FRIENDS_URL}" activationType="protocol">
  <visual>
    <binding template="ToastGeneric">${logo}
      <text>${escapeXml(text)}</text>
    </binding>
  </visual>
</toast>`;
}

// 렌더러가 보낸 알림 요청 검사: { id, text, icon? } — icon은 PNG data URL
function readNudgeAlert(data) {
  if (!data || typeof data.id !== 'string' || !NUDGE_ID_PATTERN.test(data.id)) return null;
  if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 120) return null;
  let icon = null;
  if (data.icon != null) {
    if (typeof data.icon !== 'string' || !data.icon.startsWith(PNG_DATA_URL) || data.icon.length > MAX_ICON_LENGTH) return null;
    icon = Buffer.from(data.icon.slice(PNG_DATA_URL.length), 'base64');
    // PNG 서명이 아니면 그림 없이 띄운다
    if (icon.length < 8 || icon.readUInt32BE(0) !== 0x89504e47) icon = null;
  }
  return { id: data.id, text: data.text.replace(/\s+/g, ' ').trim(), icon };
}

// 같이 집중 세션이 끝났을 때의 알림: 제목·한 줄, 소리 없음. 누르면 친구 그룹 탭을 연다.
function focusEndToastXml(title, body) {
  return `<toast launch="${FRIENDS_URL}" activationType="protocol">
  <visual>
    <binding template="ToastGeneric">
      <text>${escapeXml(title)}</text>
      <text>${escapeXml(body)}</text>
    </binding>
  </visual>
  <audio silent="true"/>
</toast>`;
}

// 렌더러가 보낸 세션 종료 알림 검사: { title, body }
function readFocusEndAlert(data) {
  const clean = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
  const title = clean(data?.title), body = clean(data?.body);
  if (!title || title.length > 120 || !body || body.length > 200) return null;
  return { title, body };
}

// 실행 인자에 친구 그룹 열기 주소가 있는지. Windows는 알림 주소 끝에 '/'를 붙여 넘긴다 (planer://friends/)
function isFriendsUrl(arg) {
  try {
    const url = new URL(arg);
    return url.protocol === 'planer:' && url.hostname.toLowerCase() === 'friends' && (url.pathname === '' || url.pathname === '/');
  } catch { return false; }
}

module.exports = { FRIENDS_URL, escapeXml, nudgeToastXml, readNudgeAlert, isFriendsUrl, focusEndToastXml, readFocusEndAlert };
