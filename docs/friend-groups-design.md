# 앱 전용 친구 그룹 설계 (계획 인증·벌금 + 실시간 공부 현황)

확정 의도 문서: [2026-11-29_앱-전용-친구-그룹.md](intent/2026-11-29_%EC%95%B1-%EC%A0%84%EC%9A%A9-%EC%B9%9C%EA%B5%AC-%EA%B7%B8%EB%A3%B9.md)  
참고 설계: [tonkatsu-integration.md](tonkatsu-integration.md)

디스코드 없이 Planner 앱만으로 친구들과 함께 계획을 인증하고, 미인증 벌금을 정산·납부 관리하며, 열품타 방식으로 실시간 공부 현황을 공유하는 기능의 설계 문서입니다.

---

## 1. 핵심 원칙과 제약

| 항목 | 결정 |
|---|---|
| Firebase 요금제 | **Spark(무료) 전용** — Cloud Functions·별도 서버 없음 |
| 기존 돈까스봇 분리 | 기존 컬렉션(`members`, `plans`, `checkIns`, `offDays`, `fineEvents`, `links`, `linkCodes`, `votes`, `server`, `botState`)과 `🔥 인증` 탭은 **건드리지 않음** |
| 날짜·벌금·휴식 규칙 | `src/features/tonkatsu/tonkatsuCore.mjs`(및 `bot/core.py`)와 동일 — **한국 시간 새벽 5시 하루 경계**, **1일 미인증 3,000원**, **월 1회 휴식권**, **낮 12시 정산 마감** |
| 인증 방식 | ① 양심 버튼 인증(`manual`), ② 타이머·학습 기록 연동 자동 인증(`study`) |
| 제외 범위 | 사진 인증, 면책 투표, 앱 내 실제 송금·결제, 유료 Firebase 기능 |

---

## 2. 데이터 구조 (Firestore)

기존 돈까스 컬렉션과 완전히 분리된 최상위 컬렉션 2개(`friendGroups`, `friendGroupInvites`)와 하위 컬렉션을 사용합니다. 모든 날짜는 한국 시간 새벽 5시 기준 `'YYYY-MM-DD'`, 시각은 Firestore `serverTimestamp()`입니다.

```
friendGroups/{groupId}
├─ members/{uid}
├─ plans/{planId}
├─ checkIns/{checkInId}
├─ offDays/{offDayId}
├─ payments/{paymentId}
└─ presence/{uid}

friendGroupInvites/{code}
```

### 2.1 `friendGroups/{groupId}` (그룹 정보)

| 필드 | 형식 | 설명 |
|---|---|---|
| `name` | string (1~40자) | 그룹 이름 |
| `ownerUid` | string | 그룹 생성자 Firebase `uid` |
| `memberUids` | string[] (최대 30명, 중복 불가) | 현재 활성 멤버 `uid` 목록 (`array-contains` 조회용) |
| `inviteCode` | string (`^[A-HJ-NP-Z2-9]{8}$`) | 현재 유효한 8자리 초대 코드 |
| `fineAmount` | int (`3000`) | 1일 정산 벌금 액수 (기존 돈까스봇과 동일) |
| `createdDate` | `'YYYY-MM-DD'` | 생성일 (규칙이 오늘로 고정) |
| `createdAt`, `updatedAt` | timestamp | 서버 시각 |

### 2.2 `friendGroupInvites/{code}` (초대 코드 조회 테이블)

- 문서 ID: 8자리 코드(`A-HJ-NP-Z2-9`, 헷갈리는 `0/O/1/I` 제외, 32^8 ≈ 1조 경우의 수)
- 필드: `{ groupId, createdBy, createdAt }`
- **`allow get`만 허용하고 `allow list`는 금지**합니다. 코드를 아는 사람만 `getDoc`으로 `groupId`를 조회할 수 있어 외부인이 그룹 목록을 열거할 수 없습니다.

### 2.3 `friendGroups/{groupId}/members/{uid}` (멤버)

| 필드 | 형식 | 설명 |
|---|---|---|
| `uid` | string | 문서 ID와 동일한 Firebase `uid` |
| `displayName` | string (1~30자) | 그룹 내 표시 이름 |
| `photoURL` | string \| null | 프로필 사진 URL (최대 500자) |
| `role` | `'owner' \| 'member'` | 방장 여부 |
| `status` | `'active' \| 'left'` | 탈퇴 시 삭제하지 않고 `'left'`로 표시(과거 정산 이력 보존) |
| `joinedDate` | `'YYYY-MM-DD'` | 최초 가입일 (규칙이 오늘로 고정, 변경 불가) |
| `inviteCode` | string | 가입 시 검증한 초대 코드 |
| `joinedAt`, `updatedAt`, `leftAt` | timestamp | 서버 시각 |

### 2.4 `friendGroups/{groupId}/plans/{planId}` (인증 계획)

기존 돈까스 7종 카테고리(`Daily`, `Routine`, `Weekly`, `Monthly`, `Interval`, `OneTime`, `Limit`)를 그대로 쓰되, 사진 필수 옵션 대신 **학습 기록 자동 인증(`verifyMode`)**을 추가합니다.

| 필드 | 형식 | 설명 |
|---|---|---|
| `ownerId` | string | Firebase `uid` |
| `category` | string | `Daily`, `Routine`, `Weekly`, `Monthly`, `Interval`, `OneTime`, `Limit` |
| `content` | string (1~80자) | 계획 이름 |
| `verifyMode` | `'manual' \| 'study'` | 양심 버튼(`manual`) 또는 학습 기록 자동 인증(`study`). `Limit`은 `'manual'` 고정 |
| `targetMinutes` | int (1~1440) | `verifyMode == 'study'`일 때 하루 목표 공부 분 |
| `activityId` | string \| null | `verifyMode == 'study'`일 때 특정 학습 활동 ID (`null`이면 전체 학습 시간) |
| `activityName` | string (0~80자) | 친구 화면 표시용 활동 이름 스냅샷 (예: `전체 학습`, `알고리즘`) |
| `count` / `days` / `interval` / `deadline` / `period` / `limit` | 기존과 동일 | 카테고리별 조건 |
| `startDate` | `'YYYY-MM-DD'` | 등록일 (규칙이 오늘로 고정, 변경 불가) |
| `status` | `'active' \| 'completed' \| 'deleted'` | 계획 상태 (문서 삭제 금지) |
| `completedAt` | `'YYYY-MM-DD'` | `OneTime` 달성 날짜 |
| `deletedDate` | `'YYYY-MM-DD'` | 종료(삭제) 날짜 (규칙이 오늘로 고정, 되살리기 불가) |
| `createdAt`, `updatedAt` | timestamp | 서버 시각 |

### 2.5 `friendGroups/{groupId}/checkIns/{checkInId}` (인증 기록)

- 문서 ID: 제한 계획(`Limit`)이 아니면 **`{planId}_{date}`**로 고정(하루 1회 강제·중복 방지). `Limit`은 자동 ID.
- 필드: `planId`, `ownerId`, `date`, `source`(`'manual' | 'auto'`), `achievedMinutes`(`source == 'auto'`일 때만, `>= plan.targetMinutes`), `createdAt`.

### 2.6 `friendGroups/{groupId}/offDays/{offDayId}` (휴식권)

- 문서 ID: **`{uid}_rest_{YYYY-MM}`** (문서 ID로 월 1회 강제).
- 필드: `{ ownerId, type: 'rest', date, createdAt }`.

### 2.7 `friendGroups/{groupId}/payments/{paymentId}` (납부 장부)

| 필드 | 형식 | 설명 |
|---|---|---|
| `payerUid` | string | 납부 신고자 `uid` |
| `amount` | int (1~1,000,000) | 납부 금액 (원) |
| `date` | `'YYYY-MM-DD'` | 신고 날짜 (오늘 고정) |
| `memo` | string (0~120자) | 송금 수단·메모 (예: `카카오페이 송금`) |
| `status` | `'pending' \| 'confirmed' \| 'rejected'` | 확인 상태 |
| `createdAt` | timestamp | 신고 서버 시각 |
| `confirmedBy` | string | 확인/반려한 **다른 멤버** `uid` |
| `confirmedAt` | timestamp | 확인/반려 서버 시각 |

### 2.8 `friendGroups/{groupId}/presence/{uid}` (실시간 공부 현황)

| 필드 | 형식 | 설명 |
|---|---|---|
| `uid` | string | 멤버 `uid` |
| `baseDate` | `'YYYY-MM-DD'` | 한국 시간 새벽 5시 기준 날짜 |
| `studying` | boolean | 현재 학습 타이머 실행 중 여부 (`control` 통제 타이머는 제외) |
| `sessionStartedAt` | int \| null | 현재 실행 중 학습 타이머 시작 시각(epoch ms) |
| `activityName` | string (0~80자) | 현재 공부 중인 활동명 |
| `activityColor` | `#RRGGBB` \| `''` | 활동 색상 |
| `todayBaseMinutes` | int (0~1440) | 오늘 저장 완료된 누적 학습 분 |
| `heartbeatAt` | timestamp | 마지막 생존 신호 서버 시각 (유령 공부 차단) |

---

## 3. 서버 없는 정산 방식과 조작 방지 설계

Cloud Functions 없이 Spark 요금제만으로 공정한 벌금 정산을 유지하기 위해 **"불변 원본 기록 + 결정적 순수 함수 계산 + Firestore 보안 규칙 시간 잠금 + 상호 납부 확인"** 4단계 구조를 사용합니다.

### 3.1 결정적 정산 계산 (`settleDate` / `computeGroupLedger`)

- 별도의 `fineEvents` 문서를 클라이언트가 쓰지 않습니다. 대신 모든 앱이 같은 순수 함수로 그룹의 `plans`, `checkIns`, `offDays`를 읽어 **동일한 벌금 내역**을 계산합니다.
- **정산 마감 시각(한국 시간 낮 12:00)**:
  - 날짜 `D`의 하루는 `D 05:00 KST ~ D+1 05:00 KST`입니다.
  - 어제 깜빡한 인증은 `D+1 12:00 KST` 전까지만 허용합니다.
  - 정산 완료 기준일(`latestSettledDate`):
    - 현재 시각이 `05:00 ~ 11:59 KST` → `addDays(today, -2)` (어제는 12시 마감 전이라 아직 미정산)
    - 현재 시각이 `12:00 ~ 04:59 KST` → `addDays(today, -1)` (어제 12시 마감 완료)
  - 각 멤버별로 `earliestPlanStartDate`부터 `latestSettledDate`까지 하루씩 순회하며 `tonkatsuCore.mjs`의 `settleUser`(기존 `bot/core.py`와 동일 규칙)를 실행합니다.
    - 일일(`Daily`)·요일(`Routine`)·목표(`OneTime` 마감일): 매일 정산
    - 주간(`Weekly`)·주간 제한(`Limit week`): `D`가 일요일일 때(= 정산일 월요일)
    - 월간(`Monthly`)·월간 제한(`Limit month`): `D`가 말일일 때(= 정산일 1일)
    - 하루 미인증·제한 초과 항목이 하나라도 있으면 그날 `fineAmount`(3,000원) 1건 부과(중복 없음). 휴식일은 미인증만 면제하고 제한 초과는 면제하지 않음.
- **잔여 벌금**: `총 누적 벌금 − sum(status == 'confirmed' 인 payments.amount)`.

### 3.2 조작 시나리오별 보안 규칙 차단 매트릭스

| 조작 시도 | 차단 방법 (Firestore 보안 규칙 및 계산 규칙) |
|---|---|
| 남의 계획·인증·휴식·현황 위조 | 모든 쓰기 규칙에서 `ownerId == request.auth.uid` / `uid == request.auth.uid` 강제 |
| 정산(낮 12시) 이후 어제 인증 뒤늦게 추가/삭제 | `checkIns` create·delete 모두 `settleableDay(date)` (`request.time < dayStart(date) + 27h`, 즉 `D+1 12:00 KST` 미만) 강제. 마감 후 영구 동결 |
| PC 시계를 바꿔서 과거/미래 날짜로 등록·인증 | 규칙이 클라이언트 시계가 아닌 Firestore 서버 시각(`request.time`)으로 `todayDay`/`settleableDay` 및 `createdAt == request.time` 검증 |
| 미인증 후 계획을 삭제해 과거 벌금 지우기 | 계획 문서 삭제(`allow delete: if false`) 금지. 종료 시 `status: 'deleted'`와 `deletedDate == 오늘`만 허용. 과거 날짜 `D < deletedDate`는 계속 정산됨. 제한 계획은 이미 초과한 기간이면 종료해도 벌금 유지 |
| 계획 조건(주 5회 → 주 1회, 마감일 연장 등)을 낮춰 과거 벌금 지우기 | 계획 조건 필드(`category`, `count`, `limit`, `period`, `days`, `interval`, `deadline`, `verifyMode`, `targetMinutes`, `startDate`)는 생성 후 **수정 불가**. 이름(`content`)만 수정 가능하며, 조건 변경이 필요하면 기존 계획을 종료하고 오늘부터 새 계획을 등록 |
| 본인 벌금 납부를 셀프 승인해 0원으로 만들기 | `payments` update 규칙에서 **`request.auth.uid != resource.data.payerUid`** 강제. 본인 외 다른 그룹 멤버가 확인해야만 `status: 'confirmed'`가 되며, 확정 후 수정·삭제 불가 |
| 그룹 탈퇴 후 재가입으로 벌금 초기화 | 탈퇴 시 `members/{uid}`는 `status: 'left'`로 남고 과거 `plans`/`checkIns`/`payments`가 유지되므로 재가입해도 잔여 벌금이 그대로 복원됨 |
| 초대 코드 없이 외부인이 그룹 가입·열람 | `friendGroups` 및 모든 하위 컬렉션은 `request.auth.uid in memberUids`일 때만 읽기 허용. `friendGroupInvites`는 `get`만 허용(`list` 금지). 가입 배치에서 `members/{uid}.inviteCode == group.inviteCode`와 `exists(friendGroupInvites/{code})`를 동시 검증 |
| 휴식권 한 달에 여러 번 쓰기 | `offDays` 문서 ID를 `{uid}_rest_{YYYY-MM}`로 고정해 월 1회 강제 |
| 제한 계획 외 하루 중복 인증 | `checkIns` 문서 ID를 `{planId}_{date}`로 고정 |

### 3.3 Spark 환경의 알려진 한계 (투명하게 기록)

- **자동 인증(`verifyMode: 'study'`)의 개인 학습 기록 교차 검증**: 각 사용자의 `scheduleBlocks`는 본인만 읽을 수 있는 개인 컬렉션이므로, Firestore 규칙이 타인의 `scheduleBlocks` 합계를 직접 합산해 검증할 수는 없습니다. 대신 보안 규칙이 `source == 'auto'`, `achievedMinutes >= plan.targetMinutes`, `settleableDay(date)`를 강제하고, 앱 UI에서는 자동 인증 계획의 수동 버튼을 비활성화하여 실제 학습 기록이 목표 분에 도달할 때만 자동으로 인증합니다.
- **주간·월간 계획의 기간 도중 종료**: 일요일 밤에 주간 계획을 종료하면 `deletedDate`가 그 주 안에 들어와 월요일 정산에서 빠질 수 있습니다(기존 돈까스봇의 `/계획 삭제`와 동일). 이를 서로 투명하게 볼 수 있도록 친구 인증 현황에 **최근 계획 등록·종료 기록**을 노출합니다.

---

## 4. 실시간 공부 현황 (열품타 방식) 및 Spark 비용 관리

- **학습 타이머만 반영**: 시간 관리의 `기록` 탭 타이머(`!control`)만 공부 중으로 표시합니다. `통제` 탭 타이머(휴식·딴짓 등)는 공부 중으로 표시하지 않습니다.
- **쓰기 횟수 최소화**:
  - 타이머 시작 시 1회, 실행 중 3분마다 heartbeat 1회(시간당 20회), 타이머 정지 시 1회, 오늘 학습 블록 수동 추가/삭제 시 디바운스 1회.
  - 화면의 `HH:MM:SS` 실시간 카운터는 `sessionStartedAt`과 `todayBaseMinutes`를 이용해 **로컬에서 1초마다 계산**(초당 Firestore 쓰기 0회).
- **유령 공부(크래시/연결 끊김) 차단**:
  - `heartbeatAt`이 6분 이상 갱신되지 않았거나 `baseDate !== today`이면 자동으로 휴식/오프라인 상태로 간주합니다.
  - 새벽 5시를 넘기면 `baseDate !== today`로 오늘 공부 시간이 0분으로 자동 초기화됩니다.
- **그룹 미가입 사용자 비용 0**: 로그인 시 `friendGroups`에서 본인 `memberUids` 쿼리 1회만 구독하며, 가입한 그룹이 없으면 추가 리스너·presence 쓰기를 일절 수행하지 않습니다.

---

## 5. 화면 구성

- 상단 탭 바에 **`👥 친구 그룹`** 탭을 추가합니다(`hideable: true`, 디스코드 연동 불필요).
- **미가입 상태**: `새 그룹 만들기` / `초대 코드로 가입` 2열 카드.
- **가입 상태**:
  - 상단 바: 그룹 선택(복수 그룹 지원), 그룹 추가/가입, 초대 코드 복사(방장은 재발급), 내 표시 이름 변경, 그룹 나가기.
  - 내부 보기 4개:
    1. **🔥 실시간 공부 현황**: 현재 공부 중 인원 수, 멤버별 라이브 타이머(`HH:MM:SS`)·현재 활동명·오늘 공부 시간·오늘 인증 달성률.
    2. **✅ 내 계획 & 인증**: 오늘/어제(12시 마감) 전환, 양심·자동 인증 계획 등록(기존 7종 카테고리), 양심 버튼 인증·취소, 자동 인증 진행률 표시, 월 1회 휴식권.
    3. **👥 친구 인증 현황**: 그룹 멤버별 오늘/어제 계획 진행률, 자동 인증 시간, 휴식 여부, 최근 계획 변경 기록.
    4. **💸 벌금 장부**: 멤버별 누적 벌금·납부 완료·확인 대기·남은 벌금 요약표, 납부 신고 폼, 다른 멤버 납부 확인/반려 버튼, 일별 정산+납부 통합 장부.

---

## 6. 구현 및 배포 순서

1. `tonkatsuCore.mjs`에 `FINE_AMOUNT`, `SETTLEMENT_HOUR`, `findMissedPlans`, `findExceededLimits`, `settleUser` 추가 및 기존 `bot/core.py` 규칙 일치 검증.
2. `src/features/groups/` 순수 로직(`groupSettlement.mjs`, `groupWrites.mjs`, `studyAutoCheckIn.mjs`, `presenceModel.mjs`) 및 단위 테스트 작성.
3. `firestore.rules`에 친구 그룹 규칙 추가 + `tests/friend-groups.rules.test.mjs` 에뮬레이터 테스트 작성 (`npm run test:rules` 통과 확인).
4. `runningTimer.js` 확장(학습 타이머 메타데이터 노출) + `src/features/groups/` 서비스·훅(`groupService.js`, `useFriendGroups.js`, `useGroupSync.js`) 구현.
5. `src/components/tabs/FriendGroupsTab.jsx` 및 하위 컴포넌트 + `appTabs.mjs`·`App.jsx` 연동 + DOM 화면 테스트(`tests/friend-groups-dom.test.cjs`) 작성.
6. `AGENTS.md` 절차에 따라 **규칙 커밋 → 규칙 배포(`npx firebase deploy --only firestore:rules`) → `npm run install:local`** 진행 후 두 계정 시나리오 검증.
