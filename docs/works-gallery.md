# 작품 갤러리 (책·영화·음악) 안내

Planner의 **메모 탭 → `작품 갤러리` 버튼**으로 여는 독립 로컬 HTML 창입니다.
외부 API·로그인·Firestore 없이 PC 안의 JSON 파일과 표지 이미지 폴더만 사용합니다.

## 데이터 폴더 위치

```
C:\Users\baek\AppData\Roaming\planer\gallery
```

- 일반 Windows 규칙으로는 `%APPDATA%\planer\gallery` (`app.getPath('userData')/gallery`)입니다.
- 설치 폴더(`C:\Users\baek\AppData\Local\Programs\Planer`) 밖에 있어 자동 업데이트로 앱이 재설치되어도 데이터가 유지됩니다.
- 갤러리 창 상단의 **데이터 폴더** 버튼을 누르면 탐색기에서 바로 열 수 있습니다.

### 폴더 구성

- `works.json`: 작품 목록 JSON (UTF-8, 2칸 들여쓰기)
- `covers/`: PC에 내려받아 둔 표지 이미지 파일들 (`PNG`, `JPG`, `WEBP`, `GIF`, `BMP`, `AVIF`)
- `README.md`: 데이터 폴더 안에 자동 생성되는 형식 요약 안내서

## `works.json` 형식

```json
{
  "version": 1,
  "updatedAt": "2026-12-02T04:00:00.000Z",
  "works": [
    {
      "id": "dune-1",
      "type": "book",
      "title": "듄 1",
      "creator": "프랭크 허버트",
      "year": 1965,
      "cover": "covers/dune-1.jpg",
      "status": "done",
      "rating": 4,
      "progress": "완독 (1/6권)",
      "memo": "세계관과 사막 생태계 묘사가 압도적이었다.",
      "createdAt": "2026-12-02T04:00:00.000Z",
      "updatedAt": "2026-12-02T04:00:00.000Z"
    }
  ]
}
```

### 필드 규칙

| 필드 | 필수 | 형식 / 값 | 설명 |
| --- | --- | --- | --- |
| `id` | 권장 | 문자열 (예: `"dune-1"`) | 고유 ID. 생략해도 앱이 읽을 때 임시 ID를 부여합니다. |
| `type` | 필수 | `"book"` \| `"movie"` \| `"music"` \| `"other"` | 종류(책·영화·음악·기타). 한글(`"책"`, `"영화"`, `"음악"`, `"기타"`)도 자동 인식합니다. |
| `title` | 필수 | 문자열 | 작품 제목 |
| `creator` | 선택 | 문자열 | 저자 / 감독 / 아티스트 / 만든 이 |
| `year` | 선택 | 정수 또는 `null` | 출간·개봉·발매 연도 |
| `cover` | 선택 | `"covers/파일명.확장자"` | 데이터 폴더 기준 상대 경로. 링크가 깨지지 않도록 이미지를 `covers/`에 내려받아 저장합니다. |
| `status` | 필수 | `"planned"` \| `"in_progress"` \| `"done"` | 상태(볼 예정 / 보는 중 / 다 봄). 한글도 자동 인식합니다. |
| `rating` | 선택 | `0.5`~`5` 또는 `null` | 별점 |
| `progress` | 선택 | 문자열 | 진행 상황 (예: `"120/400쪽"`, `"3화까지"`) |
| `memo` | 선택 | 문자열 | 감상 메모 |
| `createdAt` | 선택 | ISO 8601 문자열 | 생성 시각 |
| `updatedAt` | 선택 | ISO 8601 문자열 | 수정 시각 |

## Claude와 갤러리 페이지가 함께 편집할 때의 안전 장치

1. **작품 단위 저장**: 갤러리 페이지에서 작품 하나를 추가·수정·삭제할 때는 디스크의 최신 `works.json`을 다시 읽은 뒤 그 작품만 반영합니다. 따라서 창을 열어 둔 사이에 Claude가 다른 작품을 추가했더라도 덮어쓰이지 않습니다.
2. **자동 다시 읽기**: 갤러리 창을 열 때, 창이 포커스를 받을 때, 그리고 `works.json` 파일이 외부에서 바뀔 때 자동으로 최신 목록을 다시 읽습니다.
3. **같은 작품 충돌 보호**: 편집 모달을 열어 둔 상태에서 Claude가 같은 작품을 수정한 경우, 덮어쓰지 않고 **최신 파일 내용 불러오기 / 내 입력으로 덮어쓰기** 선택을 보여 줍니다.
4. **손상된 JSON 보호**: `works.json` 문법 오류가 있으면 덮어쓰지 않고 오류 배너를 표시합니다.

## Claude에게 작품 추가·수정 시키는 방법

Claude에게 아래처럼 말하면 됩니다.

> `C:\Users\baek\AppData\Roaming\planer\gallery\works.json`에 작품 추가해 줘.
> "듄 1권, 프랭크 허버트, 다 읽음, 별 4개, 세계관이 압도적이었다."
> 표지 이미지도 찾아서 같은 폴더의 `covers/` 안에 내려받고 `cover` 필드에 상대 경로로 연결해 줘. 형식은 같은 폴더의 `README.md`를 참고해.
