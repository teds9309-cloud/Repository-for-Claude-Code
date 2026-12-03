# SetNote(세트노트) · Graphite

iPhone·Android에서 웨이트 운동을 빠르게 기록하고, 부위별 운동량을 비교하는 한국어 앱입니다.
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
scripts/            웹 정적 서버, Playwright E2E, 아이콘 생성
store/              Play 스토어 아이콘·그래픽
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

## Android 출시 (Google Play)

### 준비된 것

| 항목 | 위치 / 값 |
|---|---|
| 패키지 이름 | `com.tedkang.setnote.graphite` (Play에 한 번 올리면 바꿀 수 없음) |
| 앱 아이콘 | `assets/icon.png` (1024) |
| 적응형 아이콘 | `assets/android-icon-foreground.png`(안전 영역 안 모티프) · `-background.png` · `-monochrome.png`(테마 아이콘) |
| 스플래시 | `expo-splash-screen` 플러그인, 배경 `#141619`, `assets/splash-icon.png` 180dp |
| 스토어 그래픽 | `store/play-icon-512.png`(512×512), `store/feature-graphic-1024x500.png` |
| 마스크 미리보기 | `store/icon-preview.png` (원형·둥근 사각·물방울·테마 아이콘) |
| 권한 | `INTERNET`, `VIBRATE`(휴식 완료 진동)만. `SYSTEM_ALERT_WINDOW`, 저장소 읽기/쓰기는 `blockedPermissions`로 제거(CSV는 시스템 공유 시트·파일 선택기 사용) |
| 다크 모드 | `expo-system-ui` (`userInterfaceStyle: dark` 적용) |

아이콘·그래픽은 `node scripts/make-icons.js`로 다시 생성합니다(SVG → Playwright Chromium으로 PNG).

### EAS 빌드 프로필 (`eas.json`)

| 프로필 | 산출물 | 용도 |
|---|---|---|
| `preview` | APK, 내부 배포 | 휴대폰에 바로 설치해 확인 (링크/QR로 다운로드) |
| `production` | AAB(app-bundle), `versionCode` 자동 증가(원격 관리) | Play Console 업로드 |

```bash
npx eas-cli@latest build --platform android --profile preview      # 설치용 APK
npx eas-cli@latest build --platform android --profile production   # Play 업로드용 AAB
```

서명 키(keystore)는 첫 빌드 때 EAS가 만들어 Expo 서버에 보관합니다. 저장소에 키 파일을 넣지 않습니다.

### Play Console 첫 출시 순서

1. Google Play Console 개발자 계정 등록(1회 25달러, 신원 확인).
2. 앱 만들기 → 기본 언어 한국어, 앱 이름 "SetNote", 무료.
3. 스토어 등록정보: 아이콘 `store/play-icon-512.png`, 그래픽 이미지 `store/feature-graphic-1024x500.png`, 휴대폰 스크린샷 2장 이상(앱에서 캡처).
4. 앱 콘텐츠: 개인정보처리방침 URL(필수), 데이터 보안 양식 — 이 앱은 기록을 기기 밖으로 보내지 않으므로 "수집·공유하는 데이터 없음", 광고 없음, 콘텐츠 등급 설문, 타깃 연령.
5. **첫 AAB는 Play Console에서 직접 업로드**(테스트 → 내부 테스트 → 새 버전). 그 뒤부터는 서비스 계정 키를 EAS에 등록하면 `eas submit --platform android`로 올릴 수 있습니다(`submit.production`은 내부 테스트 트랙·초안으로 설정됨).
6. 2023-11 이후 만든 **개인** 개발자 계정은 프로덕션 출시 전에 **비공개 테스트(테스터 12명 이상, 14일 이상)**를 거쳐야 합니다.

### Expo Go 기록 옮기기

설치형 앱은 Expo Go와 저장 공간이 달라 기록이 자동으로 넘어오지 않습니다. Expo Go에서 **설정 · 백업 → CSV 내보내기** 후, 설치한 앱에서 **CSV 가져오기**를 하면 같은 ID로 그대로 복원됩니다.

### OTA 업데이트 주의

`runtimeVersion` 정책은 `sdkVersion`입니다(Expo Go 미리보기와 호환). 설치형 앱은 같은 채널(`preview-graphite`/`production`)의 업데이트를 받으므로, **네이티브 모듈을 추가한 변경은 `eas update`가 아니라 새 빌드로** 배포해야 합니다.

## 검증용 훅

`globalThis.__SETNOTE_FAIL_SAVES = n`을 설정하면 다음 n번의 저장이 실패합니다(E2E에서 저장 실패·다시 시도 흐름 확인용).
