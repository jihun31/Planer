# 휴대폰 웹앱(PWA)과 푸시 알림

의도: `docs/intent/2026-12-06_웹앱-PWA-휴대폰-푸시.md`

PC 앱과 같은 `src/` 코드로 휴대폰 웹앱을 만든다. 주소는 <https://planer-f8cb7.web.app> (Firebase Hosting, 무료 범위).
같은 Google 계정으로 로그인하면 PC와 같은 데이터를 쓰고, 알림 시각까지 인증하지 않은 계획이 있거나 친구가 깨우기·같이 집중을 보내면 휴대폰으로 알림이 온다.

## 구조

| 부분 | 파일 | 하는 일 |
|---|---|---|
| 실행 환경 구분 | `src/lib/platform.js` | `desktopApi()`(PC 앱의 `window.electronAPI`, 브라우저면 `null`), `isWebApp`(웹앱 배포본이면 `true`), iPhone·홈 화면 앱 판별, 알림을 눌러 열 화면 받기 |
| 웹앱 빌드 | `vite.web.config.mjs` | `vite.config.mjs`(PC 앱)를 그대로 쓰고 `mode: 'web'`, `base: '/'`, 출력 `dist-web`. `index.html`에 manifest·아이콘을 붙이고 CSP에 Google 로그인(apis.google.com, 로그인 처리 창)을 허용. `web/`의 서비스 워커·manifest·아이콘을 넣는다 |
| 홈 화면 설치·푸시 수신 | `web/sw.js`, `web/manifest.webmanifest`, `web/icons/` | 화면은 인터넷에서 먼저 받고 끊기면 마지막 화면. 푸시 데이터 메시지 `{title, body, view, tag}`로 알림을 띄우고, 누르면 `view` 탭(인증·친구 그룹)을 연다 |
| 휴대폰 폭 스타일 | `src/styles/web-app.css` | `<html class="web-app">`(웹앱에서만 `main.jsx`가 붙임) 아래에서만 적용 → PC 앱 화면은 그대로 |
| 휴대폰 화면 틀 | `src/components/mobile/`, `src/features/navigation/mobileServices.mjs` | 위 탭 줄 대신 **홈**(바로가기 카드)과 **전체 서비스**(3열 격자, 검색창 없음)를 아래 메뉴로 오간다. 홈 기본 바로가기는 매체·음악 갤러리·인증이고, **편집**에서 개수 제한 없이 추가·삭제·순서 변경 후 저장한다(이 기기에 계정별로 `planer:mobile-shortcuts:<uid>`). 머리줄에는 이름과 오른쪽 프로필 메뉴(도움말·설정·펫·로그아웃)만 둔다. 탭 숨김 설정에서 숨긴 화면은 서비스 목록에서도 빠진다. PC에서 기본 숨김인 여가(매체)는 웹앱에서는 기본으로 보인다 |
| 웹 로그인 | `src/features/auth/authService.js`, `src/firebase/config.js` | PC 앱은 예전처럼 Electron 로그인. 웹앱은 휴대폰·홈 화면 앱이면 `signInWithRedirect`, 아니면 팝업. 웹앱 도메인에서는 `authDomain`을 그 도메인으로 둬서 제3자 저장소 차단에 걸리지 않게 한다 |
| 기기 등록 | `src/features/push/` , `src/components/push/PushSettings.jsx` | 알림 허용(버튼) → FCM 토큰을 `pushUsers/{uid}/pushTokens/{토큰 SHA-256}`에 저장. 이미 허용한 기기는 로그인할 때마다 조용히 갱신. 로그아웃하면 지운다 |
| 발송 | `bot/push.py` (`cogs/settlement.py` 매시간 점검) | 알림 시각이 된 사람에게 미인증 계획을 한 번에 묶어 FCM HTTP v1으로 보냄. 깨우기·같이 집중은 `FriendPush`가 실시간으로 받아 바로 보냄. 못 쓰는 토큰은 지움 |
| 배포 | `.github/workflows/release.yml`의 `web` 작업 | PC 앱 릴리스가 끝나면 같은 커밋으로 `dist-web`을 Hosting에 올린다 |

빌드: `npx vite build --config vite.web.config.mjs` → `dist-web/`. 로컬 확인: `npx vite preview --config vite.web.config.mjs`
(로그인은 승인된 도메인에서만 되므로 `localhost`에서는 팝업 로그인으로 확인한다).

## 웹앱에서 빠지는 PC 전용 기능

| 기능 | 웹앱에서 |
|---|---|
| 별도 타이머 창, 휴식 타이머 창 | 타이머는 화면 안에서 돈다. 시간 관리에서 타이머를 시작하면 바로 **집중 화면**(활동 이름·경과 시간·접기·정지 & 기록)이 열리고, 떠 있는 타이머 카드는 띄우지 않는다. 접어도 타이머는 계속 돌고 "집중 화면 열기"로 다시 연다. 정지하면 PC와 같은 저장 흐름(다음 활동 창 등)을 탄다. 설정의 "별도 타이머 창" 항목을 숨기고, 휴식 중에는 화면 안에 끝나는 시각과 "지금 끝내기"를 보여 준다 |
| 음악 갤러리의 데이터 폴더·다시 불러오기 | 버튼이 없다. 음악 갤러리는 여가 탭의 "음악" 버튼 대신 홈·전체 서비스에서 따로 연다 |
| Windows 인증·깨우기·같이 집중 알림 | 설정에 "인증 안 했을 때 PC 알림" 대신 "📱 휴대폰 알림". 알림은 봇의 푸시로 받는다 |
| 메모 사진(이 PC에 저장) | 첨부하면 "Windows 앱에서 사진을 첨부할 수 있어요" 안내 (예전 브라우저 동작 그대로) |
| 링크 미리보기·YouTube 제목 | 주소만 보인다 (예전 브라우저 동작 그대로) |
| 작품 갤러리 | 여가에는 매체만 보인다(작품·음악 버튼 없음) |
| 자동 업데이트 | 없음 (웹앱은 다시 열면 새 버전) |
| 설정·도움말 문구 편집 | 수정 버튼을 숨김 |

## 푸시 알림 규칙

- **대상**: 웹앱에서 알림을 허용한 기기가 있는 사람. 따로 켜는 설정은 없다(브라우저가 허용 버튼 누름을 요구하므로 로그인 뒤 "알림 켜기" 안내를 한 번 띄운다).
- **계획**: ① 디스코드와 연동했으면 돈까스 계획 ② 가입한 모든 앱 전용 친구 그룹의 내 계획. 둘을 알림 하나로 묶는다.
- **미인증 판단**: 디스코드 알림과 같은 `core.find_todo_plans`. 휴식·면책한 날(친구 그룹은 그 그룹의 휴식권)은 빼고, 끝낸 계획·달성한 목표도 뺀다.
- **알림 시각**: 디스코드와 연동했으면 디스코드 알림 시간 `members/{디스코드ID}.alertHour`를 같이 쓴다(웹앱 설정에서 바꾸면 디스코드 알림도 바뀜). 연동하지 않았으면 `pushUsers/{uid}.alertHour`. 둘 다 기본은 새벽 2시. 새벽 0~4시는 하루 기준(새벽 5시)상 그날 밤이다.
- **한 번만**: 봇이 매시간 정각에 한 번 확인한다. 봇을 다시 켜면 다음 정각부터 확인하므로 같은 시각에 두 번 가지 않는다.
- **디스코드 알림**은 그대로 따로 간다.

## 깨우기·같이 집중 푸시

봇이 `collectionGroup('nudges')`와 `collectionGroup('focusSessions')`를 실시간으로 지켜본다(`bot/push.py`의 `FriendPush`). 봇이 켜져 있어야 가고, 알림을 허용한 휴대폰이 있는 사람만 받는다. 누르면 친구 그룹 탭을 연다. 알림 시각 설정과는 상관없다.

- **깨우기**: 받는 사람에게 PC 알림과 같은 한 줄. 아직 안 봤고 오늘(새벽 5시 기준) 보낸 것만. 보냈으면 `seenAt`을 채워 보낸 사람 화면에 `✓ 전달됨`이 뜬다. 그래서 휴대폰으로 받은 깨우기는 나중에 켠 PC 앱에서 다시 띄우지 않는다.
- **같이 집중**: 새 세션이 열리면 방장, 이미 참가한 사람, '한 번 더'로 자동 참가할 사람을 뺀 그룹원에게 한 번. 끝난 세션은 보내지 않고, 휴대폰이 꺼져 있으면 세션이 끝날 때까지만 전달을 시도한다. 보낸 세션 ID는 `botState/state`의 `pushed_focus`에 남겨 봇을 다시 켜도 또 보내지 않는다.
- 봇이 꺼져 있던 동안의 깨우기·세션은 켤 때 위 조건에 맞는 것만 보낸다.

## Firestore 데이터

| 경로 | 필드 | 규칙 |
|---|---|---|
| `musicGalleries/{uid}` | `activeSeries`(시리즈의 파일 이름에서 확장자를 뺀 값), `selected`(직접 골랐는지) | 본인만 읽고 선택을 저장한다. |
| `musicGalleries/{uid}/series/{id}` 및 하위 `tracks/{trackId}` | 시리즈의 `name`, `order`(곡 ID 순서), `seen`(이전 앱과 호환하기 위한 본 곡 ID), `digest`(파일 지문), 선택 항목 `detailsReady`(상세 동기화 완료). 곡의 `title`, `artist`, `album`, `story`, `videoId`, 선택 항목 `details`(소개·배경·해석·출처) | 본인만 접근한다. PC가 JSON을 불러와 저장한다. |
| `musicGalleries/{uid}/series/{id}/reviews/{trackId}` | `rating`(1~5점 정수), `note`(200자 이내 한 줄 평). 각각 선택 사항 | 본인만 접근한다. 별점과 한 줄 평을 필드별로 저장하며 같은 곡 ID의 평가를 재가져오기 뒤에도 보관한다. |
| `musicGalleries/{uid}/days/{YYYY-MM-DD}` | `seriesName`, `number`, `track`(그날의 곡 내용), `liked`(이전 반응), 새 카드의 `seriesId`·`trackId`. 곡 ID를 찾을 수 없는 예전 카드의 `rating`·`note` | 본인만 접근한다. 하루 한 장의 곡 내용을 보관하고, 곡 ID가 있는 카드는 곡별 평가를 공유한다. [음악 갤러리 사용법](music-gallery.md) |
| `pushUsers/{uid}` | `alertHour`(0~23 정수), `updatedAt`(서버 시각) | 본인만 읽기·쓰기·삭제 |
| `pushUsers/{uid}/pushTokens/{토큰 SHA-256 16진수 64자}` | `token`(1~4096자), `updatedAt`(서버 시각) | 본인만 읽기·쓰기·삭제 |
| `mediaLists/{uid}` | `items`(매체 목록, 100개까지, 사용자가 정한 순서. 항목마다 `kind`(daily·upload·once, 없으면 once)·`mode`(learn·rest, 없으면 예전 `focus`가 rest면 rest, 아니면 learn)·`lastSeen`·`prevSeen`(현지 날짜)·`done`·`total`·`unit`·`next`·`archived`), `updatedAt`(서버 시각) | 본인만 읽기·쓰기·삭제. 여가의 매체 화면(동그라미 줄·진행 고리)이 PC 앱·웹앱에서 같은 모양으로 같이 쓴다 (`src/features/media/`) |

봇은 서비스 계정으로 `collectionGroup('pushTokens')`와 `pushUsers`, `friendGroups`(내 `memberUids`)를 읽는다.

## 콘솔에서 할 일 (처음 한 번)

1. **Google 로그인 redirect 주소**: [Google Cloud 콘솔 → 사용자 인증 정보](https://console.cloud.google.com/apis/credentials?project=planer-f8cb7)의 웹 클라이언트(“Web client (auto created by Google Service)”) → 승인된 리디렉션 URI에 `https://planer-f8cb7.web.app/__/auth/handler` 추가. (Firebase 승인 도메인에는 `planer-f8cb7.web.app`이 기본으로 들어 있다. Authentication → 설정 → 승인된 도메인에서 확인)
2. **FCM API**: [Firebase Cloud Messaging API](https://console.cloud.google.com/apis/library/fcm.googleapis.com?project=planer-f8cb7)가 사용 설정돼 있는지 확인.
3. **봇 서비스 계정 권한**: 봇이 쓰는 서비스 계정에 `Firebase Cloud Messaging API 관리자`(`roles/firebasecloudmessaging.admin`) 역할 추가 (`bot/README.md` 4번). 봇을 다시 시작하면 로그에 `📱 휴대폰 알림(FCM) 사용`이 나온다.
4. **자동 배포 비밀값**: Hosting 배포용 서비스 계정(역할 `Firebase Hosting 관리자`, 필요하면 `API 키 보기 권한자`)의 JSON 키 원문을 GitHub 저장소 비밀값 `FIREBASE_HOSTING_SERVICE_ACCOUNT`로 저장. 없으면 릴리스 때 웹앱 배포를 건너뛰고 경고만 남긴다.
5. VAPID 키는 따로 만들지 않는다. Firebase SDK의 기본 키를 쓴다(웹 푸시 인증서를 직접 만들었다면 `getToken`에 `vapidKey`를 넘기도록 `pushService.js`를 고친다).

## iPhone

웹 푸시는 iOS 16.4 이상에서 **홈 화면에 추가한 Planner**로 열었을 때만 된다. Safari에서 열면 "공유(□↑) → 홈 화면에 추가" 안내를 보여 준다.
