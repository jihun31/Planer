"""
휴대폰 웹앱 푸시 알림 (docs/web-app.md).

웹앱에서 알림을 허용한 기기는 pushUsers/{uid}/pushTokens/{토큰 해시}에 FCM 토큰을 남긴다.
매시간 점검(cogs/settlement.py)에서 알림 시각이 지금인 사람에게, 아직 인증하지 않은 계획을 한 번에 묶어 보낸다.
  - 돈까스 계획: 디스코드와 연동한 사람(members.uid == uid)만. 디스코드 알림과 같은 규칙(core.find_todo_plans)
  - 친구 그룹 계획: 가입한 모든 앱 전용 친구 그룹(friendGroups, uid 기준)의 내 계획. 같은 규칙
  - 알림 시각: 디스코드와 연동했으면 디스코드 알림과 같은 members.alertHour, 아니면 pushUsers/{uid}.alertHour (기본 2시)
디스코드 알림(send_hourly_alerts)은 그대로 두고, 푸시는 따로 보낸다.

친구 그룹 깨우기(nudges)와 새 같이 집중 세션(focusSessions)은 매시간 점검과 상관없이 FriendPush가 실시간으로 받아 바로 보낸다.

FCM HTTP v1 API로 데이터 메시지 {title, body, view, tag}를 보내고, 웹앱의 서비스 워커(web/sw.js)가 알림을 띄운다.
더는 쓸 수 없는 토큰(앱 삭제·알림 차단 등)은 지운다.
"""
import asyncio
import json
import os
import traceback
from datetime import timedelta

from google.api_core import exceptions as gexc
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter
from google.cloud.firestore_v1.watch import ChangeType

import core
from core import CATEGORY_KR, PLAN_CATEGORIES, day_str

DEFAULT_ALERT_HOUR = 2
FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
TITLE = "🔔 인증할 시간이에요!"
MAX_BODY_LINES = 6
PUSH_TTL = 21600   # 휴대폰이 꺼져 있을 때 FCM이 들고 있는 시간(초)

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

def nudge_message(group_id, nudge):
    """깨우기 알림 한 줄. PC 알림(src/features/groups/nudgeModel.mjs의 nudgeText)과 같은 문구"""
    name = nudge.get("fromName") or "친구"
    text = nudge.get("message")
    return {"title": f"⏰ {name}: {text}" if text else f"⏰ {name}님이 깨웠어요", "body": "", "view": "groups",
            "tag": f"planer-nudge-{group_id}-{nudge.get('fromUid')}"}

def focus_times(session):
    """같이 집중 세션의 (시작, 끝) 시각. 아직 모르면 None. 앱의 focusSessionTimes와 같은 규칙"""
    created = session.get("createdAt")
    if created is None:
        return None
    start = session.get("startedAt") or created + timedelta(seconds=session.get("startOffsetSec") or 0)
    return start, start + timedelta(minutes=session.get("durationMin") or 0)

def focus_message(group_id, session, now):
    """새 세션 알림. PC 알림(focusSessionModel.mjs의 focusAlertText)과 같은 내용을 휴대폰용으로 두 줄에"""
    start, _ = focus_times(session)
    when = "지금 시작" if start <= now + timedelta(seconds=30) else f"{start.astimezone(core.KST):%H:%M} 시작"
    return {"title": f"🔥 {session.get('hostName') or '친구'}님이 같이 집중을 열었어요",
            "body": f"{session.get('title', '')} · {session.get('durationMin')}분 · {when}", "view": "groups",
            "tag": f"planer-focus-{group_id}"}

# ---------- Firestore 읽기 ----------

async def send_to_devices(sender, tokens, message, ttl=PUSH_TTL):
    """한 사람의 기기들 [(토큰 문서 참조, 토큰)]에 보내고 못 쓰는 토큰은 지움. (하나라도 보냈는지, 지운 수)"""
    delivered, removed = False, 0
    for ref, token in tokens:
        result = await sender.send(token, message, ttl)
        if result == "ok":
            delivered = True
        elif result == "invalid":
            await ref.delete()
            removed += 1
    return delivered, removed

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
            delivered, dropped = await send_to_devices(sender, device["tokens"], message)
            sent += delivered
            removed += dropped
        except Exception:
            print(f"🚨 휴대폰 알림 중 오류 (앱 계정 {uid}), 이 사람은 건너뜁니다:")
            traceback.print_exc()
    return sent, removed

# ---------- 깨우기·같이 집중: 실시간 ----------

class FriendPush:
    """
    친구 그룹의 깨우기와 새 같이 집중 세션을 실시간으로 받아 휴대폰에 바로 보낸다.
    알림을 허용한 기기가 없는 사람에게는 아무것도 하지 않는다(PC 앱이 알림). 봇이 꺼져 있던 동안의 것은 켤 때 보낸다.
    - 깨우기: 아직 안 본 오늘(새벽 5시 기준) 것. 보냈으면 seenAt을 채운다(보낸 사람 화면의 '전달됨').
    - 같이 집중: 끝나지 않은 세션을 방장을 뺀 멤버에게 한 번. 보낸 세션 ID는 봇 상태에 남겨 다시 켜도 또 보내지 않는다.
    """

    def __init__(self, store, sender, state, save_state, now=core.get_now):
        self.store = store
        self.sender = sender
        self.state = state
        self.save_state = save_state
        self.now = now
        self._handlers = {"nudges": self.deliver_nudge, "focusSessions": self.deliver_focus}
        self._watches = {}
        self._loop = None
        self._handled_nudges = set()   # (문서 경로, sentAt): 보내는 중이거나 끝낸 깨우기

    def start(self):
        self._loop = asyncio.get_running_loop()
        self.ensure_watching()

    def ensure_watching(self):
        """아직 없거나 끊긴 리스너를 연결 (매시간 확인). 연결한 컬렉션 이름 목록"""
        started = []
        for name in self._handlers if self._loop is not None else ():
            watch = self._watches.get(name)
            if watch is None or getattr(watch, "_closed", False):
                self._watch(name)
                started.append(name)
        return started

    def _watch(self, name):
        deliver, loop = self._handlers[name], self._loop

        def on_snapshot(_docs, changes, _read_time):
            # 별도 스레드에서 옴 → 보내기는 이벤트 루프에서. 첫 스냅숏의 문서도 모두 ADDED로 온다.
            for change in changes:
                if change.type != ChangeType.REMOVED:
                    asyncio.run_coroutine_threadsafe(deliver(change.document), loop)

        self._watches[name] = self.store.sync.collection_group(name).on_snapshot(on_snapshot)

    def stop(self):
        for watch in self._watches.values():
            try:
                watch.unsubscribe()
            except Exception:
                pass
        self._watches.clear()

    async def _send(self, uid, message, ttl=PUSH_TTL):
        """한 사람의 모든 기기에 보냄. 하나라도 보냈으면 True"""
        devices = self.store.db.collection("pushUsers").document(uid).collection("pushTokens")
        tokens = [(d.reference, (d.to_dict() or {}).get("token")) async for d in devices.stream()]
        delivered, _ = await send_to_devices(self.sender, [(r, t) for r, t in tokens if t], message, ttl)
        return delivered

    async def deliver_nudge(self, snap):
        """깨우기 문서 하나를 보냄. 보냈으면 True"""
        try:
            nudge = snap.to_dict() or {}
            to_uid = nudge.get("toUid")
            today = core.day_str(core.get_base_date(self.now()))
            key = (snap.reference.path, str(nudge.get("sentAt")))
            if not to_uid or nudge.get("seenAt") is not None or nudge.get("sentDate") != today \
                    or key in self._handled_nudges:
                return False
            self._handled_nudges.add(key)
            if not await self._send(to_uid, nudge_message(snap.reference.parent.parent.id, nudge)):
                return False
            db = self.store.db
            try:
                # 그사이 PC 앱이 받았거나 새로 깨웠으면(문서가 바뀜) 건드리지 않음
                await db.document(snap.reference.path).update(
                    {"seenAt": firestore.SERVER_TIMESTAMP}, option=db.write_option(last_update_time=snap.update_time))
            except (gexc.FailedPrecondition, gexc.NotFound):
                pass
            print(f"📱 깨우기 휴대폰 알림 보냄 (앱 계정 {to_uid})")
            return True
        except Exception:
            print("🚨 깨우기 휴대폰 알림 중 오류:")
            traceback.print_exc()
            return False

    async def deliver_focus(self, snap):
        """같이 집중 세션 문서 하나를 그룹원에게 알림. 받은 사람 수"""
        try:
            session = snap.to_dict() or {}
            session_id, times, now = session.get("sessionId"), focus_times(session), self.now()
            if session.get("notify") is False:   # 방장이 "친구들에게 알리기"를 끄고 연 세션 (없는 예전 문서는 알림)
                return 0
            group_path = snap.reference.parent.parent.path
            group_id = snap.reference.parent.parent.id
            if not session_id or times is None or now >= times[1] \
                    or self.state.get("pushed_focus", {}).get(group_id) == session_id:
                return 0
            # 먼저 남겨 두어 '바로 시작'처럼 문서가 또 바뀌어도 한 번만 보냄
            self.state.setdefault("pushed_focus", {})[group_id] = session_id
            await self.save_state()
            group = self.store.db.document(group_path)
            members = ((await group.get()).to_dict() or {}).get("memberUids", [])
            joined = {d.id: d.to_dict() async for d in group.collection("focusParticipants").stream()}
            previous = session.get("prevSessionId")
            message = focus_message(group_id, session, now)
            ttl = max(60, int((times[1] - now).total_seconds()))   # 끝난 세션 알림이 뒤늦게 뜨지 않게
            sent = 0
            for uid in members:
                mine = joined.get(uid) or {}
                # 방장, 이미 참가한 사람, '한 번 더'를 눌러 자동으로 참가할 사람은 뺌 (앱의 shouldAlertFocus)
                again = previous and mine.get("sessionId") == previous and mine.get("vote") == "again"
                if uid == session.get("hostUid") or mine.get("sessionId") == session_id or again:
                    continue
                sent += await self._send(uid, message, ttl)
            if sent:
                print(f"📱 같이 집중 휴대폰 알림 {sent}명에게 보냄")
            return sent
        except Exception:
            print("🚨 같이 집중 휴대폰 알림 중 오류:")
            traceback.print_exc()
            return 0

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

    async def send(self, token, message, ttl=PUSH_TTL):
        body = {"message": {"token": token, "data": {k: str(v) for k, v in message.items()},
                            "webpush": {"headers": {"Urgency": "high", "TTL": str(ttl)}}}}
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
