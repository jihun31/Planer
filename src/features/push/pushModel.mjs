// 휴대폰 푸시 알림 규칙 (bot/push.py와 같다).
// 알림 시각의 기본값은 디스코드 알림 시간(members.alertHour)의 기본값과 같은 새벽 2시다.
export const DEFAULT_PUSH_ALERT_HOUR = 2;

export function isAlertHour(value) {
  return Number.isInteger(value) && value >= 0 && value <= 23;
}

/** 시각 선택 상자에 보일 이름. 새벽 0~4시는 하루 기준(새벽 5시)상 그날 밤이다 */
export function alertHourLabel(hour) {
  return hour < 5 ? `새벽 ${hour}시 (그날 밤)` : `${hour}시`;
}
