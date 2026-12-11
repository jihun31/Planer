import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import FriendGroupsTab from '../../src/components/tabs/FriendGroupsTab';
import TodayMain from '../../src/components/today/TodayMain';
import TaskReminder from '../../src/components/planner/TaskReminder';
import { toggleFriendDayPlan } from '../../src/features/groups/groupService';
import { plannerDate } from '../../src/features/planner/scheduleTime.mjs';
import { useMyGroupPlanData } from '../../src/features/groups/useMyGroupPlanData';
import { useMyFriendGroups } from '../../src/features/groups/useFriendGroups';
import { useGroupBackgroundSync } from '../../src/features/groups/useGroupBackgroundSync';
import { useGroupNudgeAlerts } from '../../src/features/groups/useGroupNudgeAlerts';
import { useFocusSessions } from '../../src/features/groups/useFocusSessions';
import { useFocusSessionAlerts } from '../../src/features/groups/useFocusSessionAlerts';
import FocusBanner from '../../src/components/groups/FocusBanner';
import { publishRunningTimer, useRunningStudyTimer } from '../../src/features/planner/runningTimer';
import { __shiftFocus, throwFocusEmoji } from './focus-session-service-stub.mjs';
import { addDays, baseDate } from '../../src/features/tonkatsu/tonkatsuCore.mjs';
import { __getStoreSnapshot, __putNudge } from './friend-groups-service-stub.mjs';
import '../../src/styles/friend-groups.css';
import '../../src/styles/focus-session.css';
import '../../src/styles/focus-train.css';
import '../../src/styles/pet.css';

// Windows 알림 대신 띄운 알림을 모아 둔다(useGroupNudgeAlerts가 window.electronAPI.showNudgeAlert를 부른다).
window.__fgAlerts = [];
window.electronAPI = { showNudgeAlert: (data) => window.__fgAlerts.push(data) };

const USERS = {
  alice: { uid: 'alice-uid', displayName: '앨리스', photoURL: null },
  bob: { uid: 'bob-uid', displayName: '밥', photoURL: null },
};

function Harness() {
  const [account, setAccount] = useState('alice');
  const [blocks, setBlocks] = useState([]);
  const [todayMinutes, setTodayMinutes] = useState(0);
  const [pets, setPets] = useState({}); // 계정별 공유 펫 { type, stage } (없으면 펫 끔)
  const [pastDays, setPastDays] = useState({}); // 계정별 지난 날짜 학습 분 { [며칠 전]: 분 }
  const user = USERS[account];
  const activities = [{ id: 'act-algo', name: '알고리즘', color: '#2563eb' }];
  const today = baseDate();
  const days = Object.fromEntries(
    Object.entries(pastDays[account] || {}).map(([back, minutes]) => [addDays(today, -Number(back)), { minutes }])
  );
  days[today] = { minutes: todayMinutes };
  const learning = {
    ready: true,
    blocks,
    history: [],
    activities,
    stats: { todayMinutes, today, days },
  };
  const friendGroups = useMyFriendGroups(user.uid);
  const myGroupPlanData = useMyGroupPlanData(user.uid, friendGroups.groups);
  useGroupBackgroundSync({ uid: user.uid, groups: friendGroups.groups, groupDataById: myGroupPlanData, learning, pet: pets[account] || null });
  // 하루 계획(TodayTab과 같은 연결): 고정한 그룹 계획을 체크하면 그룹 인증·인증 취소
  const toggleGroupPlan = (item, action, date) => toggleFriendDayPlan(item, action, user.uid, date);
  useGroupNudgeAlerts({ uid: user.uid, groups: friendGroups.groups });
  // 같이 집중 세션(App.jsx와 같은 연결): 웹앱 배너를 누르면 그 그룹의 "같이 집중" 화면을 연다.
  const runningStudyTimer = useRunningStudyTimer(user.uid);
  const focus = useFocusSessions({ uid: user.uid, groups: friendGroups.groups, runStart: runningStudyTimer?.startTs ?? null, pet: pets[account] || null });
  const focusAlerts = useFocusSessionAlerts({ uid: user.uid, focus });
  const [focusRequest, setFocusRequest] = useState(null);

  // 테스트 스크립트에서 계정 전환·학습 기록 추가·타이머 시작/정지를 제어할 수 있게 노출
  window.__fgTest = {
    switchAccount: (name) => setAccount(name),
    // 같이 집중: 시간이 minutes분 흐른 것처럼 세션을 당긴다 / 웹앱처럼 Windows 알림 없이 띄운다
    shiftFocus: (minutes) => __shiftFocus([...__getStoreSnapshot().groups.keys()][0], minutes),
    // 같이 집중: 다른 계정이 이모지를 count번 연타한 것처럼 쓴다(그 계정 화면을 보지 않을 때)
    friendEmoji: (uid, emoji, count) => throwFocusEmoji([...__getStoreSnapshot().groups.keys()][0], uid, emoji, count),
    webMode: (on) => { window.electronAPI = on ? {} : { showNudgeAlert: (data) => window.__fgAlerts.push(data) }; },
    setPet: (name, pet) => setPets((prev) => ({ ...prev, [name]: pet })),
    setPastMinutes: (name, byDaysAgo) => setPastDays((prev) => ({ ...prev, [name]: byDaysAgo })),
    // 저장된 presence 문서를 직접 고쳐(이전 버전 앱·어제 마지막으로 쓴 친구 흉내) 구독자에게 다시 보낸다.
    patchPresence: (uid, patch) => {
      const store = __getStoreSnapshot();
      const [groupId] = [...store.groups.keys()];
      const sub = store.sub.get(groupId);
      const next = { ...sub.presence.get(uid) };
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) delete next[k];
        else next[k] = v;
      }
      sub.presence.set(uid, next);
      const listeners = store.subListeners.get(groupId);
      if (listeners) for (const fn of listeners) fn('presence', [...sub.presence.values()]);
    },
    // 저장된 깨우기 문서를 직접 넣는다(지난 날짜에 보낸 깨우기 흉내).
    putNudge: (nudge) => {
      const [groupId] = [...__getStoreSnapshot().groups.keys()];
      __putNudge(groupId, nudge);
    },
    addStudyBlock: (minutes) => {
      const today = baseDate();
      // 현재 한국 시간 05:00(-180분)부터 minutes분 기록 (항상 과거 시각이라 즉시 반영)
      setBlocks((prev) => [
        ...prev,
        { id: `blk-${prev.length + 1}`, kind: 'study', date: today, startMin: -180, endMin: -180 + minutes, activityId: 'act-algo' },
      ]);
      setTodayMinutes((m) => m + minutes);
    },
    startStudyTimer: (uid, activityName = '알고리즘') =>
      publishRunningTimer(uid, Date.now() - 5000, { kind: 'study', activityId: 'act-algo', activityName, activityColor: '#2563eb' }),
    seedMissedPlanForAlice: () => {
      const store = __getStoreSnapshot();
      const [groupId] = [...store.groups.keys()];
      const sub = store.sub.get(groupId);
      const startDate = addDays(baseDate(), -2); // 그제 시작, 미인증 → 최소 1일 정산 벌금 3,000원 발생
      sub.plans.set('p-missed', {
        id: 'p-missed', ownerId: USERS.alice.uid, category: 'Daily', content: '미인증테스트',
        verifyMode: 'manual', startDate, status: 'active',
      });
      const listeners = store.subListeners.get(groupId);
      if (listeners) for (const fn of listeners) fn('plans', [...sub.plans.values()]);
    },
  };

  return (
    <div style={{ padding: 16 }}>
      <div data-testid="active-account">{account}</div>
      <FocusBanner banners={focusAlerts.banners} onDismiss={focusAlerts.dismiss}
        onOpen={(item) => { focusAlerts.dismiss(item.key); setFocusRequest({ groupId: item.groupId }); }} />
      <FriendGroupsTab key={user.uid} user={user} friendGroups={friendGroups} learning={learning} pet={pets[account] || null}
        focus={focus} focusRequest={focusRequest} />
      {/* 시간 관리 상단 줄은 PC 날짜(새벽 5시 기준)를 쓴다. 한국 시간과 날짜가 같을 때만 그룹 계획 비교가 맞는다. */}
      <section id="fg-reminder" data-same-day={String(plannerDate() === today)}>
        <TaskReminder tasks={[]} onToggle={() => {}} uid={user.uid} groupPlans={{ groups: friendGroups.groups, dataById: myGroupPlanData }}
          onToggleGroupPlan={toggleGroupPlan} />
      </section>
      <section id="fg-today-plan">
        <TodayMain tasks={[]} selectedDate={today} uid={user.uid} groupPlans={{ groups: friendGroups.groups, dataById: myGroupPlanData }}
          onToggleGroupPlan={toggleGroupPlan} onAdd={async () => {}} onToggle={() => {}} onDelete={() => {}} onDateChange={() => {}} />
      </section>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Harness />);
