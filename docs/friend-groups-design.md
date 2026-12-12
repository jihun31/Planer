# 앱 전용 친구 그룹 설계 (계획 인증·벌금 + 실시간 공부 현황)

확정 의도 문서: [2026-11-29_앱-전용-친구-그룹.md](intent/2026-11-29_%EC%95%B1-%EC%A0%84%EC%9A%A9-%EC%B9%9C%EA%B5%AC-%EA%B7%B8%EB%A3%B9.md)  
참고 설계: [tonkatsu-integration.md](tonkatsu-integration.md)

디스코드 없이 Planner 앱만으로 친구들과 함께 계획을 인증하고, 미인증 벌금을 정산해 그래프로 보여 주며, 열품타 방식으로 실시간 공부 현황을 공유하는 기능의 설계 문서입니다.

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
├─ presence/{uid}
└─ nudges/{fromUid}_{toUid}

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
| `planSlot` | `'' \| '오전' \| '오후' \| '저녁'` | 하루 계획에 고정할 칸(`''`·필드 없음 = 고정 안 함). `manual`이고 `Limit`이 아닌 계획만 칸을 가질 수 있다. 정산과 무관해 활성 계획이면 언제든 바꿀 수 있다. 새 계획은 앱이 `'오전'`으로 켜서 시작한다 |
| `createdAt`, `updatedAt` | timestamp | 서버 시각 |

하루 계획에 고정한 계획(`src/features/groups/groupDayPlan.mjs`)은 인증이 필요한 날에만 하루 계획의 그 칸에 올라온다: 매일·요일·N일마다는 해당하는 날, 주 N회·월 N회는 횟수를 채우기 전까지, 목표는 마감일(달성한 날은 완료로). 따로 할 일 문서를 만들지 않고, 하루 계획에서 체크·해제하면 그룹 탭과 같은 인증 기록(`checkIns`)을 만들고 지운다(인증 허용 구간도 같다).

### 2.5 `friendGroups/{groupId}/checkIns/{checkInId}` (인증 기록)

- 문서 ID: 제한 계획(`Limit`)이 아니면 **`{planId}_{date}`**로 고정(하루 1회 강제·중복 방지). `Limit`은 자동 ID.
- 필드: `planId`, `ownerId`, `date`, `source`(`'manual' | 'auto'`), `achievedMinutes`(`source == 'auto'`일 때만, `>= plan.targetMinutes`), `createdAt`.

### 2.6 `friendGroups/{groupId}/offDays/{offDayId}` (휴식권)

- 문서 ID: **`{uid}_rest_{YYYY-MM}`** (문서 ID로 월 1회 강제).
- 필드: `{ ownerId, type: 'rest', date, createdAt }`.

### 2.7 `friendGroups/{groupId}/payments/{paymentId}` (옛 납부 장부, 읽기 전용)

납부 기능(신고·확인·반려)은 2026-11-30에 삭제했습니다. 저장된 과거 기록은 지우지 않고, 앱을 업데이트하지 않은 친구의 화면이 깨지지 않도록 그룹 멤버 읽기만 허용합니다. 새 앱은 이 컬렉션을 구독하지 않으며, 보안 규칙은 모든 쓰기를 거절합니다. 아래는 남아 있는 문서의 모양입니다.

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
| `petType` | `'cat'`·`'owl'`·`'shiba'`·`'dragon'`·`'redpanda'`·`'pigs'`·`'bremen'`·`'hedgehog'`·`'octopus'`·`'morten'`·`'bookfox'`·`'maomao'`·`'frieren'`·`'esther'`·`'chidori'`·`'corgi'`·`'amy'`·`'elma'`·`'gento'`·`'gento2'`·`'nininsho'`·`'yorumembers'` (규칙은 앱에서 없앤 `'plant'`·`'fire'`도 이전 버전 앱이 보내므로 계속 받는다) | null (선택) | 공유하는 펫 종류. 펫을 껐으면 null |
| `petStage` | int (0~5) | null (선택) | 오늘 펫 단계. 각자 화면과 같은 `petProgress` 규칙으로 계산한 값 |
| `recentMinutes` | int(0~1440) 7칸 배열 \| null (선택) | `baseDate` 포함 최근 7일 하루 총 공부 시간(분, 오래된 날 → `baseDate`). 마지막 칸은 `todayBaseMinutes`와 같음. 학습 기록을 아직 못 읽었으면 null |

- **펫 공유**: 펫 종류와 단계만 저장하고 목표 학습 시간·달성률은 저장하지 않습니다. `petType`·`petStage`는 선택 필드라 이전 버전 앱이 두 필드 없이 쓴 문서도 규칙을 통과하며, 이때 친구 화면에는 프로필 사진이나 이름 첫 글자가 보입니다.
- **갱신 시점**: 따로 쓰지 않고 presence 문서에 함께 실어 보냅니다. 단계·펫 종류·펫 켜기/끄기가 바뀌면 presence 내용이 달라지므로, 타이머가 돌지 않을 때도 1.5초 디바운스 뒤 한 번 씁니다(하루 몇 번 수준이라 Spark 한도에 영향이 거의 없음). 타이머가 돌 때는 기존 즉시 전송·3분 heartbeat에 같이 실립니다.
- **최근 7일 공유**(2026-11-30, 친구들 탭 D안): 하루 총 공부 시간만 공유하고 활동별 비율·공부 시간대는 저장하지 않습니다. 값은 `todayBaseMinutes`와 같은 계산(학습 통계 `learningStats`의 `days[날짜].minutes`, 학습에 포함하는 활동 기준)이며, 요약 모드에서도 읽는 최근 30일 블록으로 만듭니다. 새 문서·쓰기를 만들지 않고 presence 문서에 함께 실으므로 쓰기·읽기 횟수가 늘지 않습니다. 오늘 값이 바뀔 때는 원래 presence를 다시 쓰고, 지난 날짜 값은 앱을 켠 뒤 학습 기록을 다 읽은 첫 쓰기에 채워집니다(업데이트 직후에도 7일이 바로 찹니다). 학습 기록을 읽기 전에는 지난 날짜를 0으로 덮지 않도록 null을 보냅니다. 앱 창을 닫을 때의 쓰기도 마지막 값을 그대로 싣습니다. `recentMinutes`는 선택 필드라 이전 버전 앱이 필드 없이 쓴 문서도 규칙을 통과합니다.
- **7일 막대 날짜 맞추기**(`sharedWeekOf`): 칸은 언제나 보는 사람의 오늘 기준 7일입니다. 친구 문서의 `baseDate`가 오늘이 아니면(오늘 앱을 아직 안 켬) 날짜 차이만큼 밀어서 놓으므로 어제까지의 값이 오늘 칸으로 밀려 보이지 않고, 오늘 칸은 0입니다. 오늘 칸은 실시간 값(`effectiveMemberPresence`)을 씁니다. 필드가 없는 문서(이전 버전 앱)는 "이전 버전을 쓰고 있어서 지난 기록이 아직 없어요", null이거나 문서가 없으면 "지난 기록이 아직 없어요"를 보입니다.
- **표시 규칙**: `baseDate`가 오늘이 아니면(새벽 5시 이후 아직 기록 전) 0단계(시작 전)로 보입니다. 펫 목록을 늘리면 `firestore.rules`의 `petType` 목록(`validSharedPet`, presence와 깨우기가 함께 씀)도 함께 고칩니다(`tests/friend-groups.test.mjs`가 두 목록이 같은지 검사). 펫을 없앨 때는 이전 버전 앱이 계속 쓰므로 규칙 목록에서는 빼지 않습니다(식물·모닥불).

### 2.9 `friendGroups/{groupId}/nudges/{fromUid}_{toUid}` (깨우기)

확정 의도 문서: [2026-11-30_친구-그룹-깨우기.md](intent/2026-11-30_%EC%B9%9C%EA%B5%AC-%EA%B7%B8%EB%A3%B9-%EA%B9%A8%EC%9A%B0%EA%B8%B0.md)

보낸 사람·받는 사람 한 쌍에 문서 하나를 두고, 다시 깨우면 덮어씁니다. 기록 목록은 남기지 않습니다. 순수 로직은 `src/features/groups/nudgeModel.mjs`에 있습니다.

| 필드 | 형식 | 설명 |
|---|---|---|
| `fromUid` | string | 보낸 사람 `uid` (= 로그인한 사람, 문서 ID 앞부분) |
| `toUid` | string | 받는 사람 `uid` (그룹의 현재 멤버, 자기 자신 금지, 문서 ID 뒷부분) |
| `fromName` | string | 보낸 사람의 그룹 표시 이름 (규칙이 `members/{fromUid}.displayName`과 같은지 검사) |
| `message` | string (0~30자) | 한마디. 빈 문자열이면 기본 문구 |
| `petType` / `petStage` | presence와 같은 값 \| null | 보낸 때의 펫 종류·단계. 펫을 껐으면 둘 다 null |
| `sentDate` | `'YYYY-MM-DD'` | 보낸 날(새벽 5시 기준, 규칙이 오늘로 고정) |
| `sentAt` | timestamp | 보낸 서버 시각 |
| `seenAt` | timestamp \| null | 받는 사람 앱이 알림을 띄운 서버 시각. 보낼 때는 null |

- **보안 규칙**: 읽기는 그룹 멤버 중 보낸 사람·받는 사람만 합니다(목록 구독은 `fromUid == 나` 또는 `toUid == 나` 조건이 있어야 함). 보내기(만들기·덮어쓰기)는 위 모양을 모두 지켜야 합니다. 같은 친구에게 다시 보내는 5분 대기는 규칙이 아니라 앱 화면에서만 막습니다(숨은 개발자 모드는 대기 없이 보냄, `docs/intent/2026-12-08_개발자-모드-깨우기.md`). 받는 사람은 `seenAt`이 null일 때 `seenAt`만 서버 시각으로 한 번 채울 수 있습니다. 지우기는 막습니다. 테스트: `tests/friend-group-nudges.rules.test.mjs`.
- **보내는 쪽 화면**(`GroupFriendsBoard.jsx`): 친구 카드 오른쪽 위 `⏰ 깨우기` 버튼(나와 공부 중인 친구에게는 없음) → 한마디 입력 상자(30자, 알림 문구 미리보기, Enter 보내기·Esc 닫기). 보낸 뒤 이름 아래 `⏰ HH:MM 깨움 · 아직 안 봤어요` → 받는 쪽이 띄우면 `✓ 전달됨`. 5분 동안 버튼은 남은 시간(`⏰ 4:12`)을 보이며 눌리지 않습니다. 오늘 보낸 것만 보입니다. 앱 켜짐 여부는 알 수 없으므로 "보낸 뒤 봤는지"만 보여 줍니다. 내가 보낸 깨우기는 친구들 탭을 볼 때만 구독합니다.
- **숨은 개발자 모드**: ⚙ 설정 창 제목 `설정`(`ScheduleSettings.jsx`)을 1초 간격 안으로 7번 누르면 켜지고 꺼집니다(이 기기 `localStorage`의 `planer:dev-mode`). 켜져 있으면 친구들 탭 머리에 `🛠 개발자 모드` 배지가 보이고, 5분 대기 없이 다시 깨울 수 있으며 공부 중인 친구 카드에도 `⏰ 깨우기` 버튼이 나옵니다.
- **받는 쪽**(`useGroupNudgeAlerts.js`, 어느 탭에 있든 동작): 그룹마다 `toUid == 나` 구독 하나. 아직 안 봤고 `sentDate`가 오늘인 것만 Windows 알림으로 띄우고 `seenAt`을 씁니다. 앱이 꺼져 있었으면 같은 날 안에 켤 때 띄우고, 날짜가 지난 깨우기는 띄우지 않습니다(받음 표시도 하지 않음). Windows 알림을 띄울 수 없는 환경(브라우저)에서는 아무것도 하지 않습니다. 휴대폰에는 봇이 푸시로 보내고 `seenAt`을 채웁니다(docs/web-app.md "깨우기·같이 집중 푸시").
- **Windows 알림**(`electron/nudge-toast.cjs`, `groups:nudge-alert`): 한 줄(제목만): 기본 `⏰ {이름}님이 깨웠어요`, 한마디가 있으면 `⏰ {이름}: {한마디}`. 왼쪽 그림(`appLogoOverride`)은 렌더러가 펫 그림(webp)을 96px PNG로 그려(`src/features/pet/petPng.js`) 보내고, 메인 프로세스가 임시 폴더 `planer-nudge-icons`에 내용 해시 이름으로 저장해 씁니다. 펫을 껐으면 그림 없이 앱 기본 아이콘입니다. 보낸 사람마다 알림 하나(같은 사람이 다시 깨우면 바꿔 끼움)이고, 누르면 `planer://friends`로 실행 중인 앱의 친구 그룹 탭을 엽니다. 인증 알림처럼 앱을 끌 때 지웁니다.
- **Spark 비용**: 쓰기는 깨울 때 1회와 받음 표시 1회뿐입니다. 서버·FCM 푸시·상시 heartbeat는 쓰지 않습니다.

---

### 2.10 `friendGroups/{groupId}/focusSessions/current`·`focusParticipants/{uid}` (같이 집중 세션)

의도: `docs/intent/2026-12-10_같이-집중-세션.md`, 테마 장면: `src/components/groups/FocusScene.jsx`. 순수 로직은 `src/features/groups/focusSessionModel.mjs`.

- **세션 문서 하나를 덮어쓴다**(`focusSessions/current`) → 그룹당 진행 중인 세션은 1개. 필드: `sessionId`, `title`(1~20자), `theme`(`'campfire'` 호숫가 모닥불 | `'garden'` 꽃피는 언덕 | `'train'` 새벽 기차 여행, 예전 앱은 모르는 테마의 세션을 모닥불 화면으로 보여 준다), `hostUid`, `hostName`(방장의 그룹 표시 이름), `durationMin`(1분 이상 정수, 입력칸 4자리라 9999분까지), `startOffsetSec`(0~86400), `petType`·`petStage`(알림 그림), `prevSessionId`('한 번 더'로 연 세션이면 이전 세션 ID), `createdAt`(서버 시각), `startedAt`('바로 시작'을 누른 서버 시각, 없을 수 있음).
- 시작 = `startedAt`(있으면) 또는 `createdAt + startOffsetSec`, 종료 = 시작 + `durationMin`. 끝난 세션은 저절로 닫히지 않고 완주 화면(요약·이모지·채팅·'한 번 더')으로 남는다 — 누가 새 세션으로 덮어쓰거나 참가자가 모두 나가야 사라진다. 모두 서버 시각 기준이라 방장이 앱을 닫아도 그대로 흘러가고, 경과 시간은 각자 화면에서 계산한다(초 단위 쓰기 없음). 기기 시계 차이는 내가 쓴 서버 시각(`createdAt`·`joinedAt`·`startedAt`)을 서버에서 바로 읽어(`getDocFromServer`) 재고, 읽은 문서가 방금 쓴 세션일 때만 쓴다(구독 중인 캐시의 지난 세션 `createdAt`으로 재면 화면 시계가 그만큼 뒤로 밀려 '바로' 연 세션이 한참 뒤에 시작하는 것처럼 보였다).
- **바로 시작**: 시작 전(로비) 세션의 참가자 누구나 '바로 시작'을 누르면 `startedAt`을 서버 시각으로 한 번 찍는다(규칙: 그 필드만, `request.time`, 시작 전, 지금 세션 참가자). 길이는 그때부터 잰다. 예전 앱은 `startedAt`을 몰라 원래 시작 시각까지 로비로 보인다.
- 규칙: 그룹 멤버만 읽는다. 새 세션은 이전 세션이 끝난 뒤에만 덮어쓸 수 있고, 여는 사람이 방장이다. 앱은 보던 세션 ID를 들고 트랜잭션으로 열어, 그사이 다른 친구가 먼저 연 세션은 덮어쓰지 않는다. 방장은 언제든 지울 수 있다(앱은 시작 전 "세션 취소"만 보여 준다). 참가자는 언제든 자기 참가 문서를 지울 수 있다: 시작 전 "참가 취소", 진행 중 "세션 나가기"(한 번 더 확인, 자리와 쌓인 집중 막대가 사라지고 다시 합류하면 새로 쌓인다), 끝난 뒤 "세션 나가기". 방장이 나가도 세션은 시각대로 이어진다. 마지막 참가자가 나가면(참가 취소 포함) 앱이 남은 참가자가 없는지 확인하고 내 참가 문서와 세션 문서를 한 트랜잭션으로 지워 세션을 닫는다. 규칙은 '이 세션 참가자였고 같은 쓰기에서 내 참가 문서를 지움'만 확인한다(남은 사람 수는 규칙으로 셀 수 없다). 둘이 동시에 나가면 빈 세션이 끝 시각까지 남을 수 있다. 한 번 참가한 세션은 나간 뒤에도 "친구가 열었어요" 알림을 다시 띄우지 않는다. '한 번 더'는 세션이 끝난 뒤 참가자만 누른다(누른 시각 `againAt` = 서버 시각). 가장 먼저 누른 사람에게 같은 화면에서 다음 세션 폼(이름·길이 미리 채움, 길이·시작 시간을 새로 정함)이 열리고, 뒤에 누른 사람은 "OO님이 정하고 있어요"를 보다가 그 세션이 열리면 자동으로 참가한다(`shouldAutoJoin`). 정하던 사람이 '한 번 더 취소'를 누르거나 나가면 그다음에 누른 사람이 정한다. 규칙은 '이전 세션에서 한 번 더를 누른 참가자가 그 세션을 `prevSessionId`로 연다'만 확인한다. 안 누른 사람에게는 참가 카드가 "👍 한 번 더 · 참여하기"로 보인다. 참가하지 않았던 친구는 완주 화면에서 "새 세션 열기"를 쓴다. (정하던 사람이 앱을 그냥 닫으면 다른 사람이 대신 정할 수 없고, 그 사람이 돌아오거나 참가하지 않은 친구가 새 세션을 열어야 한다.)
- **참가자 문서**(`focusParticipants/{uid}`): 본인만 쓴다. `sessionId`가 지금 세션과 같아야 참가자로 보인다(지난 세션 문서는 다음 참가 때 덮어쓴다). 필드: `showSubject`(과목 공개, 기본 켜짐), `joinedAt`, `focusSec`, `countedRunStart`, `emoji`·`emojiAt`·`emojiCount`(던진 이모지 수, 한 번에 1~50씩 늘리기만, 선택), `note`(0~40자, 예전 앱의 한 줄 — 지금 앱은 쓰지 않음), `vote`(`''|'again'`, 예전 앱이 쓰던 `'stop'`도 허용), `againAt`(선택, '한 번 더'를 누른 서버 시각, 취소하면 null), `updatedAt`. 참가는 세션이 끝나기 전까지(늦은 합류 허용).
- **집중 판정은 presence를 읽는다**(`studying`, 2.8). 펫 그림은 presence의 펫 종류·단계이고, 쉬는 사람은 0단계(잠자는 그림, 그림 속 z Z)로 보여 준다. 이름표 아래 막대 = `focusSec`(본인 앱이 학습 타이머를 끌 때 그 타이머의 세션 안 구간을 한 번 더한다, `countedRunStart`로 중복 방지) + 지금 켠 타이머의 세션 안 구간. 세션 시간은 학습 기록에 따로 쌓지 않는다.
- - **이모지 연타**: 쿨다운 없이 누를 때마다 내 화면에 바로 떠오르고, 같은 이모지는 0.4초씩 모아 `emojiCount`를 한 번에 늘린다(`increment`). 친구 화면은 `emojiCount`가 늘어난 수만큼 띄운다(참가자마다 한 번에 30개까지, 화면을 연 뒤 늘어난 것만). 떠오르는 자리는 `focusFloatSpot`이 '누구:번호'를 R2 저불일치 수열에 넣어 장면 가로·세로로 고르게 흩는다(연달아 던진 것끼리 떨어지고, 사람마다 시작점이 다르다).
- **서로 한마디 채팅**(`focusChat/{자동 ID}`: `uid`, `sessionId`, `text`(1~100자), `createdAt`): 끝난 지금 세션의 참가자만 보내고 고칠 수 없다. 한 줄에 문서 하나라 보낸 순서대로 이어 쌓인다. 완주 화면을 볼 때만 `sessionId ==` 조건으로 구독한다(정렬은 앱에서, 복합 색인 없음). 지우기는 보낸 사람, 또는 지난 세션 것이면 그룹 멤버 누구나 — 새 세션을 연 사람의 앱이 지난 채팅을 한 번 치운다.
- 쓰기 횟수: 열기 1(트랜잭션) + 지난 채팅 치우기 1(배치), 참가·취소 각 1, 타이머를 끌 때 1, 이모지 0.4초 묶음마다 1, 채팅 한 줄마다 1, '한 번 더' 1. 알림은 PC 앱이면 깨우기와 같은 Windows 알림, 웹앱이면 앱 안 배너, 휴대폰은 봇 푸시(docs/web-app.md "깨우기·같이 집중 푸시"). 웹앱에서 세션 팝업이 떠 있을 때 기록 타이머를 시작하면 그 그룹의 같이 집중 화면으로 옮긴다(휴대폰의 집중 화면은 덮지 않음).

## 3. 서버 없는 정산 방식과 조작 방지 설계

Cloud Functions 없이 Spark 요금제만으로 공정한 벌금 정산을 유지하기 위해 **"불변 원본 기록 + 결정적 순수 함수 계산 + Firestore 보안 규칙 시간 잠금"** 3단계 구조를 사용합니다.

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
- **누적 벌금**: 멤버별·그룹 전체 정산 벌금의 합. 납부 차감은 없습니다.

### 3.2 조작 시나리오별 보안 규칙 차단 매트릭스

| 조작 시도 | 차단 방법 (Firestore 보안 규칙 및 계산 규칙) |
|---|---|
| 남의 계획·인증·휴식·현황 위조 | 모든 쓰기 규칙에서 `ownerId == request.auth.uid` / `uid == request.auth.uid` 강제 |
| 정산(낮 12시) 이후 어제 인증 뒤늦게 추가/삭제 | `checkIns` create·delete 모두 `settleableDay(date)` (`request.time < dayStart(date) + 27h`, 즉 `D+1 12:00 KST` 미만) 강제. 마감 후 영구 동결 |
| PC 시계를 바꿔서 과거/미래 날짜로 등록·인증 | 규칙이 클라이언트 시계가 아닌 Firestore 서버 시각(`request.time`)으로 `todayDay`/`settleableDay` 및 `createdAt == request.time` 검증 |
| 미인증 후 계획을 삭제해 과거 벌금 지우기 | 계획 문서 삭제(`allow delete: if false`) 금지. 종료 시 `status: 'deleted'`와 `deletedDate == 오늘`만 허용. 과거 날짜 `D < deletedDate`는 계속 정산됨. 제한 계획은 이미 초과한 기간이면 종료해도 벌금 유지 |
| 계획 조건(주 5회 → 주 1회, 마감일 연장 등)을 낮춰 과거 벌금 지우기 | 계획 조건 필드(`category`, `count`, `limit`, `period`, `days`, `interval`, `deadline`, `verifyMode`, `targetMinutes`, `startDate`)는 생성 후 **수정 불가**. 이름(`content`)만 수정 가능하며, 조건 변경이 필요하면 기존 계획을 종료하고 오늘부터 새 계획을 등록 |
| 그룹 탈퇴 후 재가입으로 벌금 초기화 | 탈퇴 시 `members/{uid}`는 `status: 'left'`로 남고 과거 `plans`/`checkIns`가 유지되므로 재가입해도 누적 벌금이 그대로 복원됨 |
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
- **가입 상태** (2026-11-29 카드형으로 정리):
  - 상단 바: 그룹 선택(복수 그룹 지원), 멤버 수, `🔗 초대 코드 복사`, `⚙ 설정` 메뉴. 설정 메뉴에 초대 코드 보기, 새 초대 코드 발급(방장, 메뉴 안에서 한 번 더 확인), 내 표시 이름 변경, 다른 그룹 만들기·가입, 그룹 나가기(메뉴 안에서 한 번 더 확인).
  - 메뉴(`⚙ 설정`, 계획 `⋯`)는 Enter·Space로 열고 Esc·바깥 누르기·바깥으로 Tab 이동으로 닫습니다. 확인 단계는 `window.confirm` 없이 화면 안 버튼으로 합니다.
  - 안쪽 탭 3개:
    1. **친구들** (2026-11-30 D안): 맨 위 상자에 오늘 그룹 누적 시간·공부 중 인원과, 그 누적을 친구별로 나눈 가로 막대(오늘 공부한 사람만, 많은 순, 조각에 이름·`H:MM`, 마우스를 올리면 시간과 비율). 아래 멤버 카드 격자(4명 이하는 인원 수만큼, 5명부터 3칸, 좁은 창은 2칸·1칸): 펫 그림 72px(단계 이름은 그림에 마우스를 올리면) 또는 프로필 사진·이름 첫 글자, 이름, 오른쪽 위 `⏰ 깨우기`(2.9), 라이브 타이머 `HH:MM:SS`, 현재 활동·휴식 상태, `최근 7일` 막대(오늘 칸만 진한 색, 합계, 막대 높이는 그룹 전체 최댓값 기준), 아랫줄에 계획별 인증 표시(✅⬜…, 마우스를 올리면 계획 이름·상태)와 `오늘 인증 끝`/`휴식권` 배지. 카드를 누르면 오늘/어제 계획 목록(자동 인증 시간·휴식 여부 포함)이 펼쳐집니다. 최근 14일 계획 등록·종료 기록은 접어 둡니다.
       - **친구 색**: 순위가 아니라 사람에 고정합니다. 순서는 벌금 그래프와 같은 `markOrder`(가입 순, 탈퇴 멤버 포함)이고, 색은 시안의 6색(`FRIEND_COLORS`)입니다. 7번째 사람부터는 같은 6색을 다시 쓰되 오늘 누적 막대 조각에 줄무늬(45°·-45°·90°·0° 4가지)를 넣어 구분합니다(6색 × 무늬 5가지 = 그룹 최대 30명까지 서로 다름, `friendSwatch`). 카드 속 7일 막대는 카드로 사람이 구분되므로 색만 씁니다.
    2. **내 계획**: 오늘/어제(낮 12시 마감, 새벽 5시 전 안내) 전환, `＋ 계획 등록`(기존 7종, 제한은 매일·주간·월간에서만), 계획 목록 하나(양심 인증·인증 취소, 자동 인증 진행률, 달성한 목표 되돌리기), 이름 수정·계획 종료는 `⋯` 메뉴, 월 1회 휴식권은 한 줄(사용 확인·휴식 취소).
    3. **벌금**: `그룹 누적 벌금` 합계와 첫 기록부터 오늘까지의 계단식 누적 그래프 하나(그룹 선 + 멤버 선, 탈퇴 멤버는 `(탈퇴)`). 멤버 선은 가입 순으로 사람에게 고정한 색·모양·선 무늬를 쓰고(`fineChart.mjs`), 선 끝 이름표(좁으면 그래프 아래 범례)를 누르면 그 선만 진해집니다. 마우스·좌우 화살표로 그날까지의 금액을 봅니다. 아래에 접어 둔 `벌금 발생 내역`(날짜·사람·금액·사유, 최신순).

---

## 6. 구현 및 배포 순서

1. `tonkatsuCore.mjs`에 `FINE_AMOUNT`, `SETTLEMENT_HOUR`, `findMissedPlans`, `findExceededLimits`, `settleUser` 추가 및 기존 `bot/core.py` 규칙 일치 검증.
2. `src/features/groups/` 순수 로직(`groupSettlement.mjs`, `groupWrites.mjs`, `studyAutoCheckIn.mjs`, `presenceModel.mjs`) 및 단위 테스트 작성.
3. `firestore.rules`에 친구 그룹 규칙 추가 + `tests/friend-groups.rules.test.mjs` 에뮬레이터 테스트 작성 (`npm run test:rules` 통과 확인).
4. `runningTimer.js` 확장(학습 타이머 메타데이터 노출) + `src/features/groups/` 서비스·훅(`groupService.js`, `useFriendGroups.js`, `useGroupSync.js`) 구현.
5. `src/components/tabs/FriendGroupsTab.jsx` 및 하위 컴포넌트 + `appTabs.mjs`·`App.jsx` 연동 + DOM 화면 테스트(`tests/friend-groups-dom.test.cjs`) 작성.
6. `AGENTS.md` 절차에 따라 **규칙 커밋 → 규칙 배포(`npx firebase deploy --only firestore:rules`) → `npm run install:local`** 진행 후 두 계정 시나리오 검증.
