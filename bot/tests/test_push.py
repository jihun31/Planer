"""휴대폰 웹앱 푸시 (push.py): 대상·시각·묶음·토큰 정리"""
from datetime import datetime

from google.cloud import firestore

import core
import push
from conftest import FakeUser

ALICE = FakeUser(111, "앨리스")   # 디스코드 연동 + 친구 그룹
FRIEND_UID = "push-friend-uid"     # 디스코드 없이 앱 전용 친구 그룹만
ALICE_UID = "push-alice-uid"
TOKEN_A = "a" * 64
TOKEN_B = "b" * 64
# 2026-11-12(목) 밤 23시. 알림 날짜도 11-12
NIGHT = datetime(2026, 11, 12, 23, 0, tzinfo=core.KST)
DAWN = datetime(2026, 11, 13, 2, 0, tzinfo=core.KST)   # 새벽 2시 → 알림 날짜는 전날(11-12)

class FakeSender:
    def __init__(self, invalid=()):
        self.sent = []
        self.invalid = set(invalid)
    async def send(self, token, message):
        if token in self.invalid:
            return "invalid"
        self.sent.append((token, message))
        return "ok"

def add_device(raw, uid, token_id, token, hour=None):
    if hour is not None:
        raw.collection("pushUsers").document(uid).set({"alertHour": hour, "updatedAt": firestore.SERVER_TIMESTAMP})
    raw.collection("pushUsers").document(uid).collection("pushTokens").document(token_id).set(
        {"token": token, "updatedAt": firestore.SERVER_TIMESTAMP})

def add_group(raw, group_id, name, members, plans, check_ins=(), off_days=()):
    ref = raw.collection("friendGroups").document(group_id)
    ref.set({"name": name, "memberUids": members})
    for plan_id, data in plans.items():
        ref.collection("plans").document(plan_id).set({"status": "active", "startDate": "2026-10-01", **data})
    for i, data in enumerate(check_ins):
        ref.collection("checkIns").document(f"c{i}").set(data)
    for i, data in enumerate(off_days):
        ref.collection("offDays").document(f"o{i}").set({"type": "rest", **data})

def test_group_view_skips_ended_plans_and_other_people():
    plans = [
        ("p1", {"ownerId": "me", "category": "Daily", "content": "공부", "status": "active", "startDate": "2026-10-01"}),
        ("p2", {"ownerId": "me", "category": "Daily", "content": "끝냄", "status": "deleted", "startDate": "2026-10-01"}),
        ("p3", {"ownerId": "other", "category": "Daily", "content": "남의 것", "status": "active"}),
        ("p4", {"ownerId": "me", "category": "OneTime", "content": "달성", "status": "completed", "deadline": "2026-11-12"}),
    ]
    view = push.group_view(plans, [{"ownerId": "me", "planId": "p1", "date": "2026-11-11"}],
                           [{"ownerId": "me", "date": "2026-11-01"}, {"ownerId": "other", "date": "2026-11-12"}], "me")
    assert [p["content"] for p in view["Daily"]] == ["공부"]
    assert view["Daily"][0]["history"] == ["2026-11-11"]
    assert view["rest_history"] == ["2026-11-01"]
    assert "OneTime" not in view

def test_todo_lines_and_message():
    view = push.group_view([("p1", {"ownerId": "me", "category": "Daily", "content": "공부", "startDate": "2026-10-01"})],
                           [], [], "me")
    day = datetime(2026, 11, 12, tzinfo=core.KST)
    assert push.todo_lines(view, day, "스터디") == ["스터디 [일일] 공부"]
    rested = push.group_view([("p1", {"ownerId": "me", "category": "Daily", "content": "공부"})], [],
                             [{"ownerId": "me", "date": "2026-11-12"}], "me")
    assert push.todo_lines(rested, day, "스터디") == []
    assert push.build_message([], []) is None
    assert push.build_message([], ["스터디 [일일] 공부"])["view"] == "groups"
    message = push.build_message(["돈까스 [일일] 운동"], ["스터디 [일일] 공부"])
    assert message["view"] == "checkin" and message["body"] == "돈까스 [일일] 운동\n스터디 [일일] 공부"
    long = push.build_message([f"줄{i}" for i in range(9)], [])
    assert long["body"].splitlines()[-1] == "외 3줄"

async def test_no_sender_means_no_push(store):
    assert await push.send_push_alerts(store, None, NIGHT) == (0, 0)

async def test_app_only_friend_gets_group_plans_at_saved_hour(store, raw):
    add_device(raw, FRIEND_UID, TOKEN_A, "friend-token", hour=23)
    add_group(raw, "g1", "아침 스터디", [FRIEND_UID], {
        "gp1": {"ownerId": FRIEND_UID, "category": "Daily", "content": "영단어"},
        "gp2": {"ownerId": FRIEND_UID, "category": "Daily", "content": "운동"},
    }, check_ins=[{"ownerId": FRIEND_UID, "planId": "gp2", "date": "2026-11-12"}])

    sender = FakeSender()
    assert await push.send_push_alerts(store, sender, NIGHT) == (1, 0)
    assert sender.sent == [("friend-token", {"title": push.TITLE, "body": "아침 스터디 [일일] 영단어",
                                             "view": "groups", "tag": "planer-checkin"})]
    # 다른 시각에는 보내지 않음
    other = FakeSender()
    await push.send_push_alerts(store, other, DAWN)
    assert other.sent == []

async def test_default_hour_is_2am_for_the_previous_day(store, raw):
    add_device(raw, FRIEND_UID, TOKEN_A, "friend-token")
    add_group(raw, "g1", "스터디", [FRIEND_UID], {"gp1": {"ownerId": FRIEND_UID, "category": "Daily", "content": "영단어"}},
              check_ins=[{"ownerId": FRIEND_UID, "planId": "gp1", "date": "2026-11-13"}])
    sender = FakeSender()
    await push.send_push_alerts(store, sender, DAWN)
    # 새벽 2시는 11-12 기준 → 11-13 인증은 상관없이 11-12가 미인증
    assert [m["body"] for _, m in sender.sent] == ["스터디 [일일] 영단어"]

async def test_linked_member_uses_discord_alert_hour_and_combines_both(store, raw):
    await store.ensure_member(ALICE.id, ALICE.display_name)
    await store.set_alert_hour(ALICE.id, 23)
    raw.collection("members").document(str(ALICE.id)).set({"uid": ALICE_UID}, merge=True)
    store.refresh_window(NIGHT)
    await store.add_plan(ALICE.id, "Daily", {"content": "운동"}, "2026-10-01")
    add_device(raw, ALICE_UID, TOKEN_A, "alice-phone", hour=5)   # 연동했으면 pushUsers 시각은 쓰지 않음
    add_group(raw, "g2", "코딩반", [ALICE_UID, FRIEND_UID], {
        "a1": {"ownerId": ALICE_UID, "category": "Daily", "content": "알고리즘"},
        "f1": {"ownerId": FRIEND_UID, "category": "Daily", "content": "친구 것"},
    })
    await store_has_uid(store, ALICE_UID)

    sender = FakeSender()
    await push.send_push_alerts(store, sender, NIGHT)
    assert [(t, m["body"], m["view"]) for t, m in sender.sent] == [
        ("alice-phone", "돈까스 [일일] 운동\n코딩반 [일일] 알고리즘", "checkin")]

async def test_nothing_left_means_no_push(store, raw):
    add_device(raw, FRIEND_UID, TOKEN_A, "friend-token", hour=23)
    add_group(raw, "g1", "스터디", [FRIEND_UID], {"gp1": {"ownerId": FRIEND_UID, "category": "Daily", "content": "영단어"}},
              check_ins=[{"ownerId": FRIEND_UID, "planId": "gp1", "date": "2026-11-12"}])
    sender = FakeSender()
    assert await push.send_push_alerts(store, sender, NIGHT) == (0, 0)

async def test_invalid_tokens_are_removed_and_others_still_get_it(store, raw):
    add_device(raw, FRIEND_UID, TOKEN_A, "dead-token", hour=23)
    add_device(raw, FRIEND_UID, TOKEN_B, "live-token")
    add_group(raw, "g1", "스터디", [FRIEND_UID], {"gp1": {"ownerId": FRIEND_UID, "category": "Daily", "content": "영단어"}})
    sender = FakeSender(invalid={"dead-token"})
    assert await push.send_push_alerts(store, sender, NIGHT) == (1, 1)
    assert [t for t, _ in sender.sent] == ["live-token"]
    tokens = raw.collection("pushUsers").document(FRIEND_UID).collection("pushTokens")
    assert [d.id for d in tokens.stream()] == [TOKEN_B]

async def store_has_uid(store, uid):
    from conftest import until
    await until(lambda: any(m.get("uid") == uid for m in store.data["members"].values()))


class FakeResponse:
    def __init__(self, status, error=None):
        self.status_code = status
        self.error = error
    def json(self):
        return {"error": self.error or {}}

class FakeSession:
    def __init__(self, response):
        self.response = response
        self.bodies = []
    def post(self, url, json, timeout):
        self.bodies.append(json)
        return self.response

async def test_fcm_sender_classifies_responses():
    def sender_with(response):
        s = push.FcmSender.__new__(push.FcmSender)
        s.session, s.url = FakeSession(response), "https://fcm.test"
        return s
    ok = sender_with(FakeResponse(200))
    assert await ok.send("tok", {"title": "t", "body": "b", "view": "groups", "tag": "x"}) == "ok"
    assert ok.session.bodies[0]["message"]["token"] == "tok"
    assert ok.session.bodies[0]["message"]["data"]["view"] == "groups"
    assert await sender_with(FakeResponse(404, {"status": "NOT_FOUND"})).send("tok", {}) == "invalid"
    gone = {"status": "NOT_FOUND", "details": [{"errorCode": "UNREGISTERED"}]}
    assert await sender_with(FakeResponse(404, gone)).send("tok", {}) == "invalid"
    bad_token = {"status": "INVALID_ARGUMENT", "message": "The registration token is not a valid FCM registration token"}
    assert await sender_with(FakeResponse(400, bad_token)).send("tok", {}) == "invalid"
    assert await sender_with(FakeResponse(403, {"status": "PERMISSION_DENIED"})).send("tok", {}) == "error"
    assert await sender_with(FakeResponse(500)).send("tok", {}) == "error"
