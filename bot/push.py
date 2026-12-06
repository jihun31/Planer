"""
휴대폰 웹앱 푸시 알림 (docs/web-app.md).

웹앱에서 알림을 허용한 기기는 pushUsers/{uid}/pushTokens/{토큰 해시}에 FCM 토큰을 남긴다.
매시간 점검(cogs/settlement.py)에서 알림 시각이 지금인 사람에게, 아직 인증하지 않은 계획을 한 번에 묶어 보낸다.
  - 돈까스 계획: 디스코드와 연동한 사람(members.uid == uid)만. 디스코드 알림과 같은 규칙(core.find_todo_plans)
  - 친구 그룹 계획: 가입한 모든 앱 전용 친구 그룹(friendGroups, uid 기준)의 내 계획. 같은 규칙
  - 알림 시각: 디스코드와 연동했으면 디스코드 알림과 같은 members.alertHour, 아니면 pushUsers/{uid}.alertHour (기본 2시)
디스코드 알림(send_hourly_alerts)은 그대로 두고, 푸시는 따로 보낸다.

FCM HTTP v1 API로 데이터 메시지 {title, body, view, tag}를 보내고, 웹앱의 서비스 워커(web/sw.js)가 알림을 띄운다.
더는 쓸 수 없는 토큰(앱 삭제·알림 차단 등)은 지운다.
"""
import asyncio
import json
import os
import traceback

from google.cloud.firestore_v1.base_query import FieldFilter

import core
from core import CATEGORY_KR, PLAN_CATEGORIES, day_str

DEFAULT_ALERT_HOUR = 2
FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
TITLE = "🔔 인증할 시간이에요!"
MAX_BODY_LINES = 6

def valid_hour(value):
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= 23

# ---------- 미인증 계획 (순수 함수) ----------

def group_view(plans, check_ins, off_days, uid):
    """친구 그룹 하나에서 내 데이터를 core.py가 쓰는 유저 뷰 모양으로 (store.all_views와 같은 모양)"""
    history = {}
    for c in check_ins:
        if c.get("ownerId") == uid and c.get("planId") and c.get("date"):
            history.setdefault(c["planId"], []).append(c["date"])
    view = {"completed_goals": [], "rest_history": [], "exemptions": [], "fines": 0, "alert_time": DEFAULT_ALERT_HOUR}
    for plan_id, doc in sorted(plans, key=lambda kv: (kv[1].get("startDate", ""), kv[0])):
        if doc.get("ownerId") != uid or doc.get("category") not in PLAN_CATEGORIES or "content" not in doc:
            continue
        if doc.get("status", "active") != "active":   # 끝낸 계획(deleted)·달성한 목표(completed)는 알리지 않음
            continue
        plan = dict(doc)
        plan.update(id=plan_id, history=sorted(history.get(plan_id, [])), created_at=doc.get("startDate", "2000-01-01"),
                    completed=False)
        view.setdefault(doc["category"], []).append(plan)
    for off in off_days:
        if off.get("ownerId") == uid and off.get("date"):
            view["rest_history"].append(off["date"])
    view["rest_history"].sort()
    return view

def todo_lines(view, alert_date, label):
    """알림 날짜에 아직 인증 안 한 계획을 '라벨 [일일] 운동, 독서' 줄로. 휴식·면책한 날이면 빈 목록"""
    alert_date_str = day_str(alert_date)
    if alert_date_str in view.get("rest_history", []) or alert_date_str in view.get("exemptions", []):
        return []
    todo = core.find_todo_plans(view, alert_date)
    return [f"{label} [{CATEGORY_KR[c]}] {', '.join(todo[c])}" for c in PLAN_CATEGORIES if todo[c]]

def build_message(tonkatsu_lines, group_lines):
    """보낼 데이터 메시지. 보낼 것이 없으면 None. 누르면 돈까스가 있으면 인증 탭, 아니면 친구 그룹 탭을 연다"""
    lines = tonkatsu_lines + group_lines
    if not lines:
        return None
    shown = lines[:MAX_BODY_LINES]
    if len(lines) > MAX_BODY_LINES:
        shown.append(f"외 {len(lines) - MAX_BODY_LINES}줄")
    return {"title": TITLE, "body": "\n".join(shown), "view": "checkin" if tonkatsu_lines else "groups",
            "tag": "planer-checkin"}

# ---------- Firestore 읽기 ----------

async def load_devices(db):
    """{uid: {"hour": pushUsers의 알림 시각 또는 None, "tokens": [(토큰 문서 참조, 토큰)]}}"""
    devices = {}
    async for snap in db.collection_group("pushTokens").stream():
        parent = snap.reference.parent.parent
        token = (snap.to_dict() or {}).get("token")
        if parent is None or parent.parent.id != "pushUsers" or not isinstance(token, str) or not token:
            continue
        devices.setdefault(parent.id, {"hour": None, "tokens": []})["tokens"].append((snap.reference, token))
    for uid, device in devices.items():
        snap = await db.collection("pushUsers").document(uid).get()
        hour = (snap.to_dict() or {}).get("alertHour") if snap.exists else None
        device["hour"] = hour if valid_hour(hour) else None
    return devices

def linked_members(store):
    """{uid: (디스코드 ID, 멤버 문서)} 디스코드와 연동한 사람"""
    return {m["uid"]: (discord_id, m) for discord_id, m in store.data["members"].items() if m.get("uid")}

async def load_group_lines(db, uid, alert_date):
    lines = []
    groups = db.collection("friendGroups").where(filter=FieldFilter("memberUids", "array_contains", uid))
    async for group in groups.stream():
        mine = FieldFilter("ownerId", "==", uid)
        ref = group.reference
        plans = [(d.id, d.to_dict()) async for d in ref.collection("plans").where(filter=mine).stream()]
        if not plans:
            continue
        check_ins = [d.to_dict() async for d in ref.collection("checkIns").where(filter=mine).stream()]
        off_days = [d.to_dict() async for d in ref.collection("offDays").where(filter=mine).stream()]
        name = (group.to_dict() or {}).get("name") or "친구 그룹"
        lines += todo_lines(group_view(plans, check_ins, off_days, uid), alert_date, name)
    return lines

# ---------- 보내기 ----------

async def send_push_alerts(store, sender, now):
    """지금이 알림 시각인 사람에게 미인증 계획 푸시. (보낸 사람 수, 지운 토큰 수)를 돌려줌"""
    if sender is None:
        return 0, 0
    db = store.db
    alert_date = core.get_base_date(now)  # 새벽 0~4시는 전날 기록을 검사 (디스코드 알림과 같음)
    devices = await load_devices(db)
    linked = linked_members(store)
    sent = removed = 0
    for uid, device in devices.items():
        try:
            discord_id, member = linked.get(uid, (None, None))
            hour = member.get("alertHour", DEFAULT_ALERT_HOUR) if member else device["hour"]
            if (hour if valid_hour(hour) else DEFAULT_ALERT_HOUR) != now.hour:
                continue
            tonkatsu = todo_lines(store.view(discord_id), alert_date, "돈까스") if discord_id else []
            message = build_message(tonkatsu, await load_group_lines(db, uid, alert_date))
            if message is None:
                continue
            delivered = False
            for ref, token in device["tokens"]:
                result = await sender.send(token, message)
                if result == "ok":
                    delivered = True
                elif result == "invalid":
                    await ref.delete()
                    removed += 1
            sent += delivered
        except Exception:
            print(f"🚨 휴대폰 알림 중 오류 (앱 계정 {uid}), 이 사람은 건너뜁니다:")
            traceback.print_exc()
    return sent, removed

class FcmSender:
    """FCM HTTP v1으로 한 기기에 보냄. 결과: 'ok' / 'invalid'(토큰을 지워야 함) / 'error'(이번만 실패)"""

    def __init__(self, credentials, project_id):
        from google.auth.transport.requests import AuthorizedSession
        self.session = AuthorizedSession(credentials.with_scopes([FCM_SCOPE]))
        self.url = f"https://fcm.googleapis.com/v1/projects/{project_id}/messages:send"

    def _post(self, body):
        response = self.session.post(self.url, json=body, timeout=20)
        if response.status_code == 200:
            return "ok"
        try:
            error = response.json().get("error", {})
        except ValueError:
            error = {}
        codes = {error.get("status")} | {d.get("errorCode") for d in error.get("details", []) if isinstance(d, dict)}
        if response.status_code == 404 or codes & {"UNREGISTERED", "SENDER_ID_MISMATCH"} \
                or (response.status_code == 400 and "registration token" in str(error.get("message", "")).lower()):
            return "invalid"
        print(f"⚠️ 휴대폰 알림 전송 실패 ({response.status_code}): {json.dumps(error, ensure_ascii=False)[:300]}")
        return "error"

    async def send(self, token, message):
        body = {"message": {"token": token, "data": {k: str(v) for k, v in message.items()},
                            "webpush": {"headers": {"Urgency": "high", "TTL": "21600"}}}}
        try:
            return await asyncio.to_thread(self._post, body)
        except Exception as e:
            print(f"⚠️ 휴대폰 알림 전송 중 오류: {e}")
            return "error"

def make_sender(project_id=None, credentials_path=None):
    """봇의 서비스 계정으로 FCM에 보내는 객체. 에뮬레이터(테스트)나 키가 없으면 None → 푸시를 건너뜀"""
    if os.getenv("FIRESTORE_EMULATOR_HOST"):
        return None
    from store import DEFAULT_PROJECT_ID
    credentials_path = credentials_path or os.getenv("FIREBASE_CREDENTIALS")
    if not credentials_path or not os.path.isfile(credentials_path):
        return None
    from google.oauth2 import service_account
    credentials = service_account.Credentials.from_service_account_file(credentials_path)
    return FcmSender(credentials, project_id or os.getenv("FIREBASE_PROJECT_ID") or DEFAULT_PROJECT_ID)
