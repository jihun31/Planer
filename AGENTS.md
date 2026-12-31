# Planner 작업 지침

- 사용자에게 보이는 모든 글은 한국어로 쓴다. 답변 본문뿐 아니라 작업 목록, 요약 상자(recap), 질문과 선택 버튼, 선택지 설명, 확인 요청도 포함한다. 코드·명령어·파일 경로·커밋 메시지처럼 원문 그대로여야 하는 것만 예외로 한다.
- 사용자가 명시적으로 지시한 경우에만 GitHub에 push한다. GitHub 커넥터 등을 통한 원격 브랜치·커밋 업로드에도 같은 기준을 적용한다.
- 저장소는 `C:\Users\baek\Projects\Planer`, 설치된 앱은 `C:\Users\baek\AppData\Local\Programs\Planer`다. 설치 폴더 안에는 저장소·작업 파일·백업을 두지 않는다. 자동 업데이트 설치 프로그램이 설치 폴더를 통째로 지우고 다시 설치하기 때문이다(2026-11-20에 설치 폴더 안의 작업 폴더와 지침 파일이 이렇게 지워졌다). 설치본 백업은 저장소의 `.tmp/` 같은 설치 폴더 밖에 둔다.
- 릴리스 노트에는 무엇이 업데이트됐는지 반드시 적는다(2026-12-02 사용자 결정). 앱이 바뀐 커밋을 push하기 전에 `npm run release-notes:since`로 GitHub 태그를 받아 마지막 릴리스와 그 뒤 커밋을 확인하고, `docs/release-notes.md`를 그 커밋들의 바뀐 점으로 전부 새로 써서 함께 커밋한다. `git describe`를 바로 쓰지 않는다. 로컬에 최신 태그가 없으면 옛 태그를 잡아 이미 배포한 내용까지 다시 적게 된다. 앱을 쓰는 사람이 알아볼 말로 "새 기능 / 바뀐 점 / 고친 점"으로 나누고, 해당 없는 구역은 뺀다. 문서·테스트·내부 정리처럼 사용자가 느끼지 못하는 변경은 적지 않는다. `release.yml`이 이 내용을 GitHub 릴리스에 넣고, 파일을 갱신하지 않았으면 커밋 제목으로 대신한다. 릴리스가 끝나면 노트가 제대로 들어갔는지 확인한다.
- 앱 버전은 `scripts/app-version.mjs`가 `package.json`의 앞 두 자리와 커밋 수로 정한다. `package.json`의 마지막 자리는 손으로 올리지 않는다. 로컬 설치본은 `npm run check:version`이 통과해야 완료로 본다. 버전·릴리스 스크립트를 고치거나 버전 검사가 실패하면 `docs/versioning.md`를 먼저 읽는다.
- 휴대폰 웹앱은 PC 앱과 같은 `src/`를 `vite.web.config.mjs`로 빌드한다(`docs/web-app.md`). Electron 전용 기능(`window.electronAPI`)은 `src/lib/platform.js`의 `desktopApi()`·`isWebApp`으로 나눠 "PC면 Electron, 웹앱이면 대체하거나 숨김"으로 처리하고, PC 앱 동작은 바꾸지 않는다. 웹앱 전용 스타일은 `html.web-app` 아래(`src/styles/web-app.css`)에만 둔다.
- 앱 동작을 바꾸는 수정은 사용자가 따로 말하지 않아도 항상 사용자의 PC 설치본에 먼저 적용한다(사용자가 직접 업데이트하지 않아도 되게). 관련 테스트가 통과하면 로컬에 커밋하고 `npm run install:local`을 실행한다. 이 스크립트가 커밋된 소스로 그 커밋의 버전(`scripts/app-version.mjs`)으로 앱을 빌드하고, 설치본을 저장소 `.tmp/app-backups`에 백업한 뒤 교체하고, `check:version`을 돌리고, Planner를 다시 실행한다. 켜 둔 Planner는 빌드가 끝난 뒤 스크립트가 직접 끈다(`Planer.exe --quit-for-install`). 켜 둔 기록·통제 타이머가 있으면 앱이 지금까지 기록하고 정지한 뒤 저장이 끝나면 스스로 꺼진다(2026-12-21부터, 1.2.414 이후 설치본). 저장하지 못하면(오프라인 등) 종료를 거절하고 스크립트가 멈추므로, 그때만 사용자에게 기록 저장이나 타이머 정지를 요청한다. push·배포는 사용자가 지시할 때만 한다.
- Firestore 규칙(`firestore.rules`)은 앱이 저장하는 문서의 필드와 형식을 검사한다. 저장하는 데이터 모양(필드 추가·값 범위 등)을 바꾸면 같은 작업에서 규칙과 규칙 테스트도 고친다. `npm run test:rules`가 통과하면 사용자에게 묻지 않고 규칙을 배포한다(`npx firebase deploy --only firestore:rules`, 프로젝트 `planer-f8cb7`). 순서는 **규칙 커밋 → 규칙 배포 → `install:local`**이다. 새 규칙이 예전·새 모양을 모두 받아야 하고, 앱을 먼저 설치하면 옛 규칙이 새 필드를 거절한다. 배포 명령은 디스크의 파일을 올리므로 `git status`에 `firestore.rules` 변경이 없을 때(커밋된 상태)만 배포하고, 다른 세션이 규칙을 고치는 중이면 끝날 때까지 기다린다. 배포 후 문제가 생기면 이전 커밋의 규칙을 다시 배포해 되돌리고 사용자에게 알린다. 규칙 외의 Firebase 배포(호스팅·인덱스 등)는 여전히 사용자가 지시할 때만 한다. 단, 휴대폰 웹앱(`docs/web-app.md`)의 Hosting 배포는 `release.yml`이 PC 앱 릴리스와 같은 커밋으로 자동으로 한다(2026-12-06 사용자 결정). 이 자동 배포 말고 손으로 Hosting에 올리는 것은 지시할 때만 한다.
- 설치본은 커밋된 소스로만 만든다. 설치된 app.asar를 직접 열어 고치지 않는다. 그렇게 고치면 `check:version`의 빌드 검사가 실패한다.
- `package.json`의 `dependencies`에는 Electron 메인 프로세스(`electron/`)가 `require`하는 패키지만 둔다(지금은 `electron-updater`뿐). 여기 있는 패키지는 `node_modules`째로 app.asar에 들어가 설치본을 키운다. 화면 코드가 쓰는 패키지(react, firebase 등)는 Vite가 `dist`에 번들하므로 `devDependencies`에 둔다. 반대로 `electron/`에서 새 패키지를 `require`하면 반드시 `dependencies`에 넣는다. 안 넣으면 설치본에서만 모듈을 찾지 못한다.
- 수정 후에는 `npm run test:affected`로 변경 파일과 관련된 테스트만 실행한다. 직접 테스트를 고르지 않는다. 전체 테스트는 사용자가 요청한 경우나, 스크립트가 "영향 범위를 좁힐 수 없는 파일"을 알렸을 때 사용자에게 확인한 뒤 실행한다. 스크립트가 "자동 테스트가 닿지 않는 파일"로 알린 변경은 앱을 실행해 직접 확인하고 결과를 보고한다.
- 테스트 목록은 손으로 적지 않고 파일 이름으로 고른다(`scripts/test-files.mjs`). 새 테스트는 `tests/` 안에 이름 규칙대로 만들면 자동으로 포함된다: 단위 테스트 `*.test.mjs`·`*.test.cjs` → `npm test`, 화면 테스트 `*-dom.test.cjs` → `npm run test:dom`(Vite·Electron 준비는 `tests/helpers/dom-harness.cjs`의 `runDomTest`를 쓰고 복사하지 않는다. 사용자가 PC를 쓰는 중에 도므로 창은 `show:false`로 만들고(`window.open`을 허용할 때는 `overrideBrowserWindowOptions`에도), 소리는 harness가 끈다. 여러 화면 테스트가 동시에 돌므로 공용 포트·파일·OS 클립보드를 쓰지 않는다). Firebase·React를 쓰는 서비스·훅의 단위 테스트는 `tests/helpers/fake-modules.mjs`의 `importService(파일, {가짜 이름들})`로 실제 모듈을 불러오고, 소스 글자에서 import를 지워 `vm`으로 돌리지 않는다, Firestore 규칙 테스트 `*.rules.test.mjs` → `npm run test:rules`. 브랜치 push와 PR에서 `check.yml`이 lint·단위·화면·규칙·봇 검사를 실행하며, main push에 릴리스 대상 파일이 하나라도 있으면 `release.yml`이 이 검사를 한 번만 호출하고 통과한 뒤 릴리스한다.
- 버그를 고칠 때는 추측으로 바로 고치지 않고 다음 순서를 따른다. ① 먼저 재현한다: 가능하면 실패하는 테스트를 `tests/`에 이름 규칙대로 만들고, 어렵다면 앱에서 재현 절차를 확인해 적어 둔다. ② 원인 후보를 두 개 이상 세운다. ③ 로그·실행 결과 같은 실제 증거로 후보를 하나씩 지워 근본 원인을 찾는다. 증상만 가리는 수정(예외 삼키기, 특정 값만 피해 가기)은 하지 않는다. ④ 고친 뒤 처음의 재현 절차나 테스트를 다시 돌려, 고치기 전 실패와 고친 뒤 통과를 함께 보고한다. 같은 원인이 닿는 다른 곳도 확인한다. 재현하지 못했으면 고쳤다고 하지 않고 그 사실을 보고한다.
- 새 기능이나 화면의 방향을 고를 때는 `docs/principles.md`의 원칙 4개를 기준으로 삼는다(2026-12-31 사용자 결정).

## 작업 공간 정리 (2026-12-10 사용자 결정)

- 검증용 설치 사본·로그·스크린샷 같은 작업 파일은 세션의 임시 폴더(scratchpad)에 두고, 저장소의 `.tmp/`에는 스크립트가 쓰는 것(`app-backups`, 테스트 프로필)만 둔다. 어쩔 수 없이 `.tmp/`에 만들었으면 작업을 마칠 때 지운다. `install:local`이 끝날 때 2일 넘게 안 쓴 `.tmp/` 항목을 지우고, 손으로는 `npm run clean:tmp`(`--dry-run`으로 미리 보기)를 쓴다. 2026-12-10에 세션들이 남긴 설치 사본(하나에 약 900MB)이 쌓여 `.tmp/`가 2.3GB가 됐었다.
- 이 저장소 폴더(`main`)는 여러 세션이 같이 쓴다. 다른 세션이 동시에 고치는 작업은 `git worktree`나 Orca 워커로 따로 떨어진 작업 폴더에서 한다. 세션을 마칠 때 자기 변경은 커밋하거나 되돌려서, `git status`에 주인 없는 변경(스테이징만 해 둔 삭제, 남은 미리보기 파일 등)을 남기지 않는다. `install:local`은 작업 트리가 깨끗해야 돈다.
- 남의 변경이 남아 있어 `install:local`이 멈추면 그 변경을 커밋하거나 지우지 않는다. `git stash push --include-untracked -- <경로>`로 잠시 치우고 설치한 뒤 `git stash pop --index`로 스테이징 상태까지 되돌리고, 사용자에게 알린다.

## 코드 군살 막기 (2026-12-10 사용자 결정)

- 새 함수·컴포넌트·훅을 만들기 전에 이미 있는 것부터 Grep으로 찾는다. 날짜·시간은 `src/features/planner/scheduleTime.mjs`, 키보드는 `src/features/navigation/`(`keyboardShortcuts.mjs`, ←/→ 이동은 `useArrowKeys.js`), 활동 "직접 입력" 칸은 `src/components/planner/CustomActivityFields.jsx`처럼, 비슷한 기능이 있으면 그것을 쓰거나 넓힌다. 같은 코드를 두 번째로 복사하게 되면 공용으로 빼낸다.
- 다른 파일이 쓰지 않는 값·함수는 `export`하지 않는다. 기능을 지우면 그 기능만 쓰던 함수·import·CSS도 같이 지운다. 테스트만 직접 불러 쓰는 export는 `/** @public 테스트가 직접 불러 쓴다 */`를 달아 knip이 넘어가게 한다.
- 커밋 전에 `npm run check:unused`(knip: 안 쓰는 파일·export·의존성)와 `npm run check:dupes`(jscpd: 8줄 이상 복사한 코드, 전체의 0.5%를 넘으면 실패)를 돌린다. CI(`check.yml`)도 둘을 검사한다. 새 진입 파일(Electron preload·HTML이 직접 부르는 스크립트 등)을 만들면 `knip.json`의 `entry`에 넣는다.
- 꼭 필요한 것만 만든다: 요청에 없는 옵션·설정·추상화·방어 코드를 미리 넣지 않는다.

## 토큰 절약

- 요청 하나(기능 하나, 버그 하나)를 마치면, 관련 없는 다음 작업은 새 세션에서 하도록 권한다. 세션이 길수록 매 턴 다시 읽는 컨텍스트가 커진다(2026-11-22 분석: 요청 19개를 한 세션에서 처리해 컨텍스트가 50만 토큰을 넘은 사례가 있었다).
- 300줄이 넘는 파일(`NoteTextEditor.jsx`, `firestore.rules`, `bot/store.py` 등)은 Grep으로 위치를 찾은 뒤 필요한 줄 범위만 읽는다. `cat A B C`처럼 여러 파일을 한꺼번에 출력하지 않는다.
- 화면 확인은 `get_page_text`·`read_page`로 글자와 구조를 먼저 본다. 스크린샷은 모양을 봐야 할 때만 축소(`scale` 0.5 안팎)해서 찍는다. 여러 화면을 오가는 UI 검증은 서브에이전트에 맡기고 결과만 받는다. 스크린샷은 한 번 찍으면 이후 모든 턴에 다시 실린다.
