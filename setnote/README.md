# SetNote(세트노트) · Graphite

iPhone에서 웨이트 운동을 빠르게 기록하고, 부위별 운동량을 비교하는 한국어 앱입니다.
React Native + **Expo SDK 58** + TypeScript + **expo-sqlite**. 기록은 기기 안의 SQLite(`setnote-graphite.db`)에만 저장됩니다. 같은 이름의 표가 다른 구조로 이미 있으면(이전 버전 앱의 DB 등) 지우지 않고 `legacy_<표>_<시각>`으로 보관한 뒤 새 표를 만듭니다.

| 홈 | 진행 중 운동 · 휴식 타이머 | 추세 |
|---|---|---|
| ![](docs/screenshots/04-home-after-finish.png) | ![](docs/screenshots/02-rest-timer.png) | ![](docs/screenshots/06-trends.png) |

## 빠른 시작

```bash
npm install
npm start            # Expo 개발 서버 → iPhone의 Expo Go(SDK 58)로 QR 스캔
npm run web          # 브라우저로 실행 (expo-sqlite 웹: wasm + COOP/COEP 헤더, metro.config.js에 설정됨)
```

PC 없이 검증하는 명령(클라우드·CI에서 그대로 동작):

```bash
npm test             # Jest: 도메인·SQLite 저장소·마이그레이션·CSV·저장 큐 (33개)
npm run typecheck    # tsc --noEmit
npx expo lint        # ESLint (eslint-config-expo)
npm run export:native  # iOS·Android 프로덕션 번들 (dist-native/)
npm run export:web     # 웹 정적 빌드 (dist-web/)
npm run serve:web      # dist-web을 교차 출처 격리 헤더와 함께 :8081로 제공
npm run e2e            # Playwright(Chromium)로 실제 앱을 열어 60개 흐름 검증 (serve:web 실행 중이어야 함)
```

## 화면

- **홈**: 응원 카드(이번 주 월요일~오늘 완료 본세트 vs 지난주 같은 요일까지), 빠른 기록 / 진행 중 운동 이어서 기록 / 지난 운동 다시 하기, 주간 그래프(가슴·등·하체·이두·삼두 — 본세트 녹색 막대·왼쪽 축 "세트", 볼륨 주황색 선·오른쪽 축 "kg"), 총 세트·총 볼륨 카드와 7개 부위 표(어깨·복부 포함). 기록이 없어도 0축 차트와 안내가 보입니다.
- **기록**: 월별 운동 목록 → 눌러서 날짜·중량·반복·완료·워밍업 수정, 운동 삭제.
- **추세**: 부위·종목 필터, 최근 8주 / 최근 6개월, 세트 막대 + 볼륨 선, 이전 기간(직전 8주/6개월) 대비 증감과 %, 기간별 수치 표(직전 기간 대비 증감), 현재 주/월 진행 중 안내.
- **운동 시작**: 부위 선택 → 부위마다 가장 최근 종료 운동의 완료 세트를 계획으로 미리 보기(출처 날짜 표시) → 모두 미완료 상태로 시작. 빈 운동으로 바로 시작도 가능.
- **설정 · 백업**: CSV 내보내기/가져오기, 예시 기록 넣기/지우기, 집계 규칙.

## 기록 규칙

- 행마다 중량(kg), 반복 수, 워밍업(번호 버튼), 완료 ✓, 삭제. 음수 중량·소수/음수 반복 수는 빨간 테두리와 문구로 표시하고 저장하지 않습니다. 반복 0이면 완료할 수 없고, 완료된 세트의 반복을 0으로 바꾸면 완료가 해제됩니다.
- 기존 종목 추가 시 그 종목의 최근 완료 세트를 채움(없으면 빈 세트 1개). 세트 추가 시 바로 앞 세트의 중량·반복 복사.
- 볼륨: 총중량 = 중량×반복 · 양손 덤벨/한쪽씩(`per_side`) = 한쪽 입력값×반복×2 · 맨몸(`bodyweight`) = 추가 중량×반복. 본세트는 체크한 세트당 1개(양쪽 운동도 1개). 종목은 주동근 한 곳에만 집계.
- 집계 대상: **종료된 실제 운동의 완료 본세트**만. 진행 중 운동, 예시 기록, 워밍업, 미완료 세트는 제외.
- 날짜는 기기 현지 날짜(`YYYY-MM-DD`)로 저장·계산합니다.
- 자동 저장: 입력마다 순서대로 저장(`src/state/saveQueue.ts`). 실패하면 화면 입력을 유지한 채 "저장하지 못했어요 · 다시 시도" 배너를 보여주고, 다시 시도하면 남은 저장을 이어서 처리합니다.
- 진행 중 운동은 하나만(SQLite 부분 유니크 인덱스 `workouts_one_active` + 저장소 검사).

## 세트 완료 연동 휴식 타이머

- 진행 중 운동에서 유효한 본세트를 ✓하는 순간 하단에 60초 타이머가 시작(시작 버튼 없음). `+30초`, `닫기`(세트 완료는 유지). 0초가 되면 "휴식 완료"와 진동.
- 다음 본세트 완료 시 60초부터 다시. 워밍업 완료·과거 기록 편집에서는 시작하지 않음. 타이머를 시작한 세트의 완료 취소·삭제, 운동 종료 시 닫힘.
- 종료 시각(`endsAt`) 기준으로 남은 시간을 계산하고, 앱이 다시 활성화되면(`AppState`) 즉시 갱신 → 화면 잠금·앱 전환 후에도 실제 경과 시간이 반영됩니다. 상태는 진행 중 운동 화면이 소유합니다(`src/domain/restTimer.ts` 리듀서).

## CSV 백업

내보내기는 항상 **현재 형식(v2)**, UTF-8 BOM 포함. 가져오기는 현재·구형 형식을 자동 판별합니다.

현재 형식 헤더(한 행 = 한 세트, 세트 없는 종목·종목 없는 운동도 보존):

```
workout_id,date,status,started_at,ended_at,is_sample,exercise_id,exercise_name,body_part,load_mode,is_custom,entry_id,entry_order,set_id,set_order,weight_kg,reps,is_warmup,is_done
```

구형 형식 헤더(한국어):

```
날짜,운동ID,종목,부위,세트,중량(kg),반복,워밍업,완료
```

구형은 모두 종료된 실제 운동으로 가져오고, 종목은 이름으로 기본/사용자 종목과 매칭(없으면 사용자 종목 생성), ID는 `legacy-<운동ID>…`로 결정적으로 만들어 다시 가져와도 같은 행을 갱신합니다.

가져오기 절차: 파일 전체 파싱·검증(행 번호와 이유 표시) → 오류가 하나라도 있으면 **아무것도 바꾸지 않고 거부** → 통과하면 **한 트랜잭션**으로 upsert(같은 ID는 갱신, 파일에 없는 기존 기록은 보존). DB 단계에서 실패해도 롤백됩니다.

테스트 데이터: `tests/fixtures/` — `current.csv`, `legacy.csv`, `invalid-negative.csv`, `invalid-mixed.csv`, `invalid-legacy.csv`, `invalid-header.csv`.

## 구조

```
src/app/            Expo Router 화면 (홈·기록·추세 탭, start, workout/[id], settings)
src/domain/         순수 로직: 날짜, 볼륨/검증, 집계·응원 문구·추세, 휴식 타이머, CSV, 기본 종목
src/db/             SQLite 스키마/마이그레이션(PRAGMA user_version), 저장소, 직렬화 래퍼
src/state/          저장소 컨텍스트, 운동 편집 훅(자동 저장·타이머), 저장 큐, CSV 파일 입출력
src/ui/             Graphite 테마, 공통 컴포넌트, 이중 축 차트(react-native-svg), 세트 행, 종목 선택
tests/              Jest (node:sqlite로 같은 SQL을 실제 실행)
scripts/            웹 정적 서버, Playwright E2E
```

데이터 모델: `exercises`(주동근 `body_part`, `load_mode`, `is_custom`) · `workouts`(`date`, `status` active/finished, `is_sample`) · `workout_exercises`(순서) · `sets`(`weight`, `reps`, `is_warmup`, `is_done`, `CHECK(is_done = 0 OR reps > 0)`).

## EAS Update 미리보기 (계정 로그인 필요)

`app.json`은 `owner: ted_kang`, `slug: setnote-graphite-rebuilt`로 맞춰 두었습니다. Expo 계정이 로그인된 환경에서:

```bash
npx eas-cli@latest login            # 또는 EXPO_TOKEN 환경 변수
npx eas-cli@latest update:configure # projectId·updates.url을 app.json에 기록
npx eas-cli@latest update --branch preview-graphite --message "SetNote Graphite preview"
```

출력되는 `https://expo.dev/preview/update?...` 링크/QR을 iPhone의 Expo Go(SDK 58)로 열면 됩니다. 사용한 네이티브 모듈(expo-sqlite, react-native-svg, expo-document-picker, expo-file-system, expo-sharing, expo-router)은 모두 Expo Go에 포함되어 있습니다.

## 검증용 훅

`globalThis.__SETNOTE_FAIL_SAVES = n`을 설정하면 다음 n번의 저장이 실패합니다(E2E에서 저장 실패·다시 시도 흐름 확인용).
