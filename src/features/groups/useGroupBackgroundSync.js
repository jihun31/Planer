import { useEffect, useMemo, useRef, useState } from 'react';
import { useBaseDate } from '../tonkatsu/useTonkatsu';
import { useRunningStudyTimer, useTimerQuestionOpen } from '../planner/runningTimer';
import { isStudyBlock } from '../planner/blockKind.mjs';
import { excludeStudyTime } from '../planner/controlTime.mjs';
import { timerSegments } from '../planner/scheduleTime.mjs';
import { HEARTBEAT_INTERVAL_MS, recentDailyMinutes } from './presenceModel.mjs';
import { findAutoCheckInCandidates, findAutoCheckInRevocations } from './studyAutoCheckIn.mjs';
import { cancelFriendCheckIn, checkInFriendPlan, writeFriendPresence } from './groupService';
import { subscribeGroupRaid, syncGroupRaidContribution } from './useGroupRaid';
import { computeRaidStudyDamage, computeRaidSyncPatch } from '../season/seasonModel.mjs';

// 레이드 기여도가 줄어든 값을 쓰기 전에 기다리는 시간(타이머 정지 뒤 저장한 기록이 통계에 들어오는 시간).
const RAID_DECREASE_DELAY_MS = 3000;

/**
 * 가입된 친구 그룹이 있을 때 백그라운드로 동작하는 동기화 훅:
 * 1. 실시간 공부 현황(presence): 학습 타이머 시작·정지·3분 heartbeat·오늘 학습 시간 변동 시 각 그룹에 전송.
 *    펫 종류·단계(pet: { type, stage } | null)가 바뀔 때도 같은 문서를 1.5초 디바운스로 한 번 고쳐 쓴다(하루 몇 번).
 *    최근 7일 하루 총 공부 시간(recentMinutes)도 같은 문서에 싣는다. 오늘 값이 바뀌거나 날짜가 넘어갈 때
 *    이미 쓰는 문서라 쓰기가 늘지 않고, 앱을 켠 뒤 첫 쓰기에 지난 날짜가 채워진다.
 * 2. 학습 기록 연동 자동 인증: 타이머·학습 블록이 목표 공부 시간에 도달하면 자동으로 checkIn 저장.
 *    블록을 지워 마감 전 날짜의 학습 시간이 목표 아래로 내려가면 그 자동 인증을 취소한다.
 *    그룹별 내 계획·인증·휴식(groupDataById)은 useMyGroupPlanData가 구독해 넘겨준다.
 * 그룹에 가입하지 않은 사용자는 아무 리스너·쓰기도 실행하지 않습니다.
 */
export function useGroupBackgroundSync({ uid, displayName = '', groups, groupDataById = {}, learning, pet = null, sharedParty = null, countsTimer = null }) {
  const today = useBaseDate();
  const runningStudyTimer = useRunningStudyTimer(uid);
  const timerQuestionOpen = useTimerQuestionOpen();
  const groupIdsKey = groups.map((g) => g.id).sort().join(',');
  const todayBaseMinutes = Math.max(0, Math.min(1440, Math.floor(learning?.stats?.todayMinutes || 0)));
  const petType = pet?.type || null;
  const petStage = petType ? pet.stage ?? 0 : null;
  // 타이머가 꺼졌을 때 보일 펫(활동 펫이 보이는 중이어도 기본 펫).
  const petIdleType = petType ? (pet.idleType || petType) : null;
  const petIdleStage = petType ? (pet.idleStage ?? petStage) : null;

  // 1) 실시간 공부 현황(presence) 동기화
  const lastPresenceRef = useRef(new Map());
  const learningReady = Boolean(learning?.ready);
  // 학습 기록을 다 읽기 전에는 지난 날짜를 0으로 덮어쓰지 않게 null로 보낸다.
  const recent = learningReady ? recentDailyMinutes(learning?.stats?.days, today, todayBaseMinutes) : null;
  const recentKey = recent ? recent.join(',') : '';
  const sharedPartyKey = sharedParty ? JSON.stringify(sharedParty) : '';
  useEffect(() => {
    if (!uid || !groupIdsKey) return undefined;
    if (!learningReady && !runningStudyTimer) return undefined;
    const ids = groupIdsKey.split(',');
    const parsedShared = sharedPartyKey ? JSON.parse(sharedPartyKey) : null;
    const payload = {
      uid,
      baseDate: today,
      studying: Boolean(runningStudyTimer),
      sessionStartedAt: runningStudyTimer?.startTs ?? null,
      activityName: runningStudyTimer?.activityName || '',
      activityColor: runningStudyTimer?.activityColor || '',
      todayBaseMinutes,
      recentMinutes: recentKey ? recentKey.split(',').map(Number) : null,
      pet: petType ? { type: petType, stage: petStage } : null,
      ...(parsedShared ? { sharedQuests: parsedShared.sharedQuests, topStat: parsedShared.topStat } : {}),
    };
    const signature = JSON.stringify(payload);

    const pushAll = (force = false) => {
      for (const groupId of ids) {
        if (!force && lastPresenceRef.current.get(groupId) === signature) continue;
        lastPresenceRef.current.set(groupId, signature);
        writeFriendPresence(groupId, payload).catch(() => {
          // 일시 실패 시 다음 갱신 때 재시도할 수 있게 캐시 비움
          lastPresenceRef.current.delete(groupId);
        });
      }
    };

    // 타이머 시작/정지는 즉시 전송, 일반 블록 수정·펫 변경은 1.5초 디바운스
    const immediate = Boolean(runningStudyTimer);
    const delayTimer = setTimeout(() => pushAll(false), immediate ? 0 : 1500);

    // 공부 중이면 3분마다 heartbeat 갱신 (유령 공부 차단 + Spark 쓰기 최소화)
    const heartbeat = runningStudyTimer ? setInterval(() => pushAll(true), HEARTBEAT_INTERVAL_MS) : null;
    return () => {
      clearTimeout(delayTimer);
      if (heartbeat) clearInterval(heartbeat);
    };
  }, [uid, groupIdsKey, learningReady, today, runningStudyTimer, todayBaseMinutes, recentKey, petType, petStage, sharedPartyKey]);

  // 앱 창을 닫을 때 공부 중이었다면 휴식 상태로 전환 시도 (기본 펫, 이미지 펫은 공부하지 않을 때 그림으로 내보냄)
  const cleanupRef = useRef({ uid, groupIdsKey, today, todayBaseMinutes, recentMinutes: null, idlePet: null, studying: false });
  useEffect(() => {
    cleanupRef.current = {
      uid, groupIdsKey, today, todayBaseMinutes,
      recentMinutes: recentKey ? recentKey.split(',').map(Number) : null,
      idlePet: petIdleType ? { type: petIdleType, stage: petIdleStage } : null,
      studying: Boolean(runningStudyTimer),
    };
  }, [uid, groupIdsKey, today, todayBaseMinutes, recentKey, petIdleType, petIdleStage, runningStudyTimer]);
  useEffect(() => {
    if (!uid || !groupIdsKey) return undefined;
    const onUnload = () => {
      const cur = cleanupRef.current;
      const ids = cur.groupIdsKey ? cur.groupIdsKey.split(',') : [];
      if (!cur.uid || !cur.studying || !ids.length) return;
      for (const groupId of ids) {
        writeFriendPresence(groupId, {
          uid: cur.uid, baseDate: cur.today, studying: false,
          sessionStartedAt: null, activityName: '', activityColor: '',
          todayBaseMinutes: cur.todayBaseMinutes, recentMinutes: cur.recentMinutes, pet: cur.idlePet,
        }).catch(() => {});
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [uid, groupIdsKey]);

  // 2) 학습 기록 연동 계획 자동 인증
  const inFlightRef = useRef(new Set());
  useEffect(() => {
    if (!uid || !groupIdsKey || !learning?.ready || learning?.error) return;
    const ids = groupIdsKey.split(',');
    const now = new Date();
    for (const groupId of ids) {
      const data = groupDataById[groupId];
      if (!data?.plans || !data?.checkIns || !data?.offDays) continue;
      const candidates = findAutoCheckInCandidates({
        plans: data.plans,
        checkIns: data.checkIns,
        offDays: data.offDays,
        ownerId: uid,
        blocks: learning.blocks,
        history: learning.history,
        activities: learning.activities,
        now,
      });
      for (const { plan, date, achievedMinutes } of candidates) {
        const key = `${groupId}:${plan.id}:${date}`;
        if (inFlightRef.current.has(key)) continue;
        inFlightRef.current.add(key);
        checkInFriendPlan(groupId, plan, uid, date, { source: 'auto', achievedMinutes })
          .catch(() => {})
          .finally(() => { inFlightRef.current.delete(key); });
      }
      const revocations = findAutoCheckInRevocations({
        plans: data.plans,
        checkIns: data.checkIns,
        ownerId: uid,
        blocks: learning.blocks,
        history: learning.history,
        activities: learning.activities,
        now,
      });
      for (const { plan, checkInId } of revocations) {
        const key = `${groupId}:${checkInId}:cancel`;
        if (inFlightRef.current.has(key)) continue;
        inFlightRef.current.add(key);
        cancelFriendCheckIn(groupId, plan, checkInId)
          .catch(() => {})
          .finally(() => { inFlightRef.current.delete(key); });
      }
    }
  }, [uid, groupIdsKey, groupDataById, learning?.ready, learning?.error, learning?.blocks, learning?.history, learning?.activities, today]);

  // 3) 협동 레이드 보스 데미지 자동 반영 (레이드 기간 누적 공부 시간 6분당 0.1 HP)
  const [raidsById, setRaidsById] = useState({});
  useEffect(() => {
    if (!uid || !groupIdsKey) {
      setRaidsById({});
      return undefined;
    }
    const ids = groupIdsKey.split(',');
    const unsubs = ids.map(groupId => subscribeGroupRaid(
      groupId,
      data => setRaidsById(prev => ({ ...prev, [groupId]: data })),
      () => {},
    ));
    return () => { unsubs.forEach(fn => fn()); };
  }, [uid, groupIdsKey]);

  const [timerNowMs, setTimerNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!runningStudyTimer) return undefined;
    setTimerNowMs(Date.now());
    const id = setInterval(() => setTimerNowMs(Date.now()), 60000);
    return () => clearInterval(id);
  }, [runningStudyTimer]);

  const raidInFlightRef = useRef(new Set());
  const raidDays = learning?.stats?.days;
  const timerCounts = Boolean(runningStudyTimer && (!countsTimer || countsTimer(runningStudyTimer)));
  // 켜 둔 타이머가 지금 정지하면 남길 조각. 이미 기록한 시간(raidDays에 들어 있다)은 저장할 때처럼 빼서 두 번 세지 않는다.
  const runStartTs = timerCounts && Number.isFinite(runningStudyTimer.startTs) ? runningStudyTimer.startTs : null;
  const learningBlocks = learning?.blocks;
  const runSegments = useMemo(() => (runStartTs === null ? []
    : excludeStudyTime(timerSegments(runStartTs, timerNowMs), (learningBlocks ?? []).filter(isStudyBlock))), [runStartTs, timerNowMs, learningBlocks]);

  useEffect(() => {
    if (!uid || !groupIdsKey || !learning?.ready || learning?.error) return undefined;
    const ids = groupIdsKey.split(',');
    const decreaseTimers = [];
    for (const groupId of ids) {
      const raid = raidsById[groupId];
      if (!raid?.active) continue;
      const damageOf = r => computeRaidStudyDamage({
        days: raidDays,
        startDate: r.startDate,
        daysTotal: r.daysTotal,
        today,
        // 레이드가 시작되기 전날부터 이어서 켠 타이머는 시작일 이후 분량만 센다(기간이 끝난 뒤에는 today로 걸러진다).
        extraMinutes: runSegments.reduce((sum, { date, startMin, endMin }) => (date >= r.startDate ? sum + endMin - startMin : sum), 0),
      });
      const memberName = displayName || '멤버';
      // 화면의 레이드로 먼저 걸러 쓰기가 필요할 때만 트랜잭션을 연다(트랜잭션 안에서 최신 문서로 다시 계산).
      const patch = computeRaidSyncPatch({ raid, uid, memberName, rawDamage: damageOf(raid) });
      if (!patch) continue;
      const write = () => {
        const key = `${groupId}:${patch.nextMine}`;
        if (raidInFlightRef.current.has(key)) return;
        raidInFlightRef.current.add(key);
        syncGroupRaidContribution(groupId, uid, memberName, damageOf)
          .catch(() => {})
          .finally(() => { raidInFlightRef.current.delete(key); });
      };
      // 타이머를 멈추면 실행 중 분이 먼저 빠지고 저장한 기록은 한 박자 늦게 들어온다. 줄어든 값은 잠깐 기다려 그 사이 다시 늘면 쓰지 않는다.
      // 앱이 꺼지며 남은 타이머를 묻는 동안은 이어서 할지 모르므로 답한 뒤에 다시 계산한다.
      if (patch.delta < 0) { if (!timerQuestionOpen) decreaseTimers.push(setTimeout(write, RAID_DECREASE_DELAY_MS)); }
      else write();
    }
    return () => { decreaseTimers.forEach(clearTimeout); };
  }, [uid, displayName, groupIdsKey, raidsById, learning?.ready, learning?.error, raidDays, today, runSegments, timerQuestionOpen]);
}
