#!/usr/bin/env node
/* eslint-disable no-console */
// 실제 웹 빌드를 Playwright(Chromium)로 열어 주요 사용자 흐름을 검증한다.
// 사전: npm run export:web && npm run serve:web (다른 터미널)
// 사용: node scripts/e2e-web.js [http://localhost:8081]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.argv[2] || 'http://localhost:8081';
const OUT = path.join(__dirname, '..', 'e2e-artifacts');
const FIX = path.join(__dirname, '..', 'tests', 'fixtures');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) throw new Error(`검증 실패: ${name} ${detail}`);
}

async function newApp(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.clock.install();
  await page.goto(BASE);
  await page.getByTestId('home').waitFor({ timeout: 30000 });
  return { context, page, errors };
}

const tid = (page, id) => page.getByTestId(id);
async function eventually(fn, timeout = 5000) {
  const end = Date.now() + timeout;
  for (;;) {
    try {
      if (await fn()) return true;
    } catch {
      // 재시도
    }
    if (Date.now() > end) return false;
    await new Promise((r) => setTimeout(r, 150));
  }
}
const text = async (page, id) => (await tid(page, id).innerText()).trim();
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
const visible = async (page, id) => (await tid(page, id).count()) > 0 && tid(page, id).first().isVisible();

async function clockSeconds(page) {
  const t = await text(page, 'rest-timer-clock');
  const m = /^(\d+):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

async function pickExercise(page, query, id) {
  await tid(page, 'add-exercise').click();
  await tid(page, 'picker-search').fill(query);
  await tid(page, `pick-${id}`).click();
  await tid(page, 'exercise-picker').waitFor({ state: 'detached' }).catch(() => undefined);
}

async function importFile(page, file) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), tid(page, 'import-csv').click()]);
  await chooser.setFiles(file);
  await tid(page, 'csv-result-text').waitFor();
  await page.waitForTimeout(300);
  return text(page, 'csv-result-text');
}

async function exportCsv(page) {
  const [dl] = await Promise.all([page.waitForEvent('download'), tid(page, 'export-csv').click()]);
  const p = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(p);
  return fs.readFileSync(p, 'utf8');
}

(async () => {
  const browser = await chromium.launch();
  try {
    // ---------- 1. 빈 상태 ----------
    let { page, errors, context } = await newApp(browser);
    check('빈 상태: 첫 기록 문구', (await text(page, 'encourage-title')).includes('첫 기록'));
    check('빈 상태: 주간 차트 표시', await visible(page, 'weekly-chart'));
    await shot(page, '01-home-empty');

    // ---------- 2. 새 운동 시작 ----------
    await tid(page, 'quick-start').click();
    await tid(page, 'part-chest').click();
    await tid(page, 'plan-chest').waitFor();
    check('부위 선택: 기록 없으면 "기록 없음"', (await tid(page, 'plan-chest').innerText()).includes('기록 없음'));
    await tid(page, 'start-with-plan').click();
    await tid(page, 'workout-screen').waitFor();
    await pickExercise(page, '벤치', 'ex-bench-press');
    await tid(page, 'set-0-0').waitFor();

    // 반복 0 → 완료 불가
    await tid(page, 'set-0-0-done').click();
    check('반복 0이면 완료 안 됨', (await text(page, 'notice')).includes('0이면'));
    check('반복 0 체크 시 타이머 없음', !(await visible(page, 'rest-timer')));
    check('반복 0 세트는 미완료', (await tid(page, 'set-0-0-done').getAttribute('aria-checked')) === 'false');

    // 잘못된 값 표시
    await tid(page, 'set-0-0-weight').fill('-5');
    check('음수 중량 오류 표시', (await text(page, 'set-0-0-error')).includes('음수'));
    await tid(page, 'set-0-0-weight').fill('40');
    await tid(page, 'set-0-0-reps').fill('8.5');
    check('잘못된 반복 수 오류 표시', (await text(page, 'set-0-0-error')).includes('정수'));
    await tid(page, 'set-0-0-reps').fill('10');
    check('수정 후 오류 사라짐', (await tid(page, 'set-0-0-error').count()) === 0);

    // 워밍업 체크 → 타이머 없음
    await tid(page, 'set-0-0-warmup').click();
    await tid(page, 'set-0-0-done').click();
    check('워밍업 세트 완료', (await tid(page, 'set-0-0-done').getAttribute('aria-checked')) === 'true');
    check('워밍업 완료 시 타이머 시작 안 함', !(await visible(page, 'rest-timer')));

    // 세트 추가: 앞 세트 복사
    await tid(page, 'entry-0-add-set').click();
    check('세트 추가 시 앞 세트 중량 복사', (await tid(page, 'set-0-1-weight').inputValue()) === '40');
    check('세트 추가 시 앞 세트 반복 복사', (await tid(page, 'set-0-1-reps').inputValue()) === '10');
    await tid(page, 'set-0-1-weight').fill('60');
    await tid(page, 'set-0-1-reps').fill('8');

    // 본세트 ✓ → 60초 타이머
    await tid(page, 'set-0-1-done').click();
    await tid(page, 'rest-timer').waitFor();
    let sec = await clockSeconds(page);
    check('본세트 완료 즉시 60초 타이머', sec >= 59 && sec <= 60, `${sec}s`);
    await shot(page, '02-rest-timer');

    // +30초
    await tid(page, 'rest-timer-extend').click();
    sec = await clockSeconds(page);
    check('+30초', sec >= 88 && sec <= 90, `${sec}s`);

    // 닫기 → 세트 완료 유지
    await tid(page, 'rest-timer-close').click();
    check('닫기 → 타이머 사라짐', !(await visible(page, 'rest-timer')));
    check('닫아도 세트 완료 유지', (await tid(page, 'set-0-1-done').getAttribute('aria-checked')) === 'true');

    // 다음 세트 완료 → 60초부터 다시
    await tid(page, 'entry-0-add-set').click();
    await tid(page, 'set-0-2-done').click();
    await tid(page, 'rest-timer').waitFor();
    await page.clock.runFor(5000);
    sec = await clockSeconds(page);
    check('타이머 진행', sec >= 54 && sec <= 56, `${sec}s`);
    // 완료 취소 → 닫힘
    await tid(page, 'set-0-2-done').click();
    check('타이머 시작 세트 완료 취소 → 닫힘', !(await visible(page, 'rest-timer')));
    await tid(page, 'set-0-2-done').click();
    await page.clock.runFor(10000);
    await tid(page, 'entry-0-add-set').click();
    await tid(page, 'set-0-3-done').click();
    sec = await clockSeconds(page);
    check('다음 본세트 완료 시 60초부터 재시작', sec >= 59 && sec <= 60, `${sec}s`);

    // 화면 잠금/앱 전환 동안 시간 경과 (setInterval 없이 시계만 이동) → 실제 경과 반영
    await page.clock.fastForward('00:40');
    await page.waitForTimeout(400);
    sec = await clockSeconds(page);
    check('잠금 후 복귀: 실제 경과 시간 반영', sec >= 19 && sec <= 21, `${sec}s`);
    await page.clock.fastForward('00:30');
    await page.waitForTimeout(400);
    check('시간 종료 → "휴식 완료"', (await tid(page, 'rest-timer').innerText()).includes('휴식 완료'));
    await shot(page, '03-rest-done');

    // 타이머 세트 삭제 → 닫힘
    await tid(page, 'set-0-3-delete').click();
    check('타이머 시작 세트 삭제 → 닫힘', !(await visible(page, 'rest-timer')));

    // 덤벨(한쪽 ×2) 종목 추가 후 1세트
    await pickExercise(page, '덤벨 컬', 'ex-db-curl');
    await tid(page, 'set-1-0').waitFor();
    await tid(page, 'set-1-0-weight').fill('10');
    await tid(page, 'set-1-0-reps').fill('10');
    await tid(page, 'set-1-0-done').click();
    // 본세트: 60x8 + 60x8(set-0-2, 앞 세트 복사) + 10x10x2 = 480 + 480 + 200 = 1160
    check('진행 중 요약: 본세트 3', (await text(page, 'summary-sets')) === '3');
    check('진행 중 요약: 볼륨(덤벨 ×2) 1,160kg', (await text(page, 'summary-volume')).startsWith('1,160'), await text(page, 'summary-volume'));
    await page.waitForTimeout(300);
    check('자동 저장됨', (await text(page, 'save-status')) === '자동 저장됨');

    // 홈에서 진행 중 운동 이어서 기록
    await page.goto(BASE);
    await tid(page, 'active-card').waitFor();
    check('홈: 진행 중 운동 카드', (await tid(page, 'active-card').innerText()).includes('3'));
    check('진행 중 운동은 집계 제외', (await text(page, 'encourage-this-week')).startsWith('0'));
    await tid(page, 'resume-workout').click();
    await tid(page, 'workout-screen').waitFor();
    check('새로고침 후에도 기록 유지', (await tid(page, 'set-0-1-weight').inputValue()) === '60');

    // 자동 저장 실패 → 입력 유지 → 다시 시도
    await page.evaluate(() => (globalThis.__SETNOTE_FAIL_SAVES = 1));
    await tid(page, 'set-0-1-weight').fill('62.5');
    await tid(page, 'save-error').waitFor();
    check('저장 실패 배너', (await text(page, 'save-status')) === '저장 실패');
    check('실패해도 입력 유지', (await tid(page, 'set-0-1-weight').inputValue()) === '62.5');
    await tid(page, 'save-retry').click();
    await page.waitForTimeout(400);
    check('다시 시도 → 저장됨', (await text(page, 'save-status')) === '자동 저장됨');

    // 운동 종료
    await tid(page, 'set-1-0-done').click(); // 마지막 본세트 취소 후 다시 완료 → 타이머
    await tid(page, 'set-1-0-done').click();
    await tid(page, 'rest-timer').waitFor();
    await tid(page, 'finish-workout').click();
    await tid(page, 'home').waitFor();
    check('운동 종료 → 홈 이동, 진행 중 카드 없음', await eventually(async () => (await tid(page, 'active-card').count()) === 0));
    check('종료 후 타이머 닫힘', (await tid(page, 'rest-timer').count()) === 0);
    check('종료 후 집계: 이번 주 3세트', await eventually(async () => (await text(page, 'encourage-this-week')).startsWith('3')));
    check('응원 문구: 기준을 쌓는 중', (await text(page, 'encourage-title')).includes('기준'));
    check('총 볼륨 카드', (await text(page, 'total-volume')).includes('1,180'), await text(page, 'total-volume'));
    await shot(page, '04-home-after-finish');

    // ---------- 3. 부위 선택 시 최근 완료 세트 불러오기 ----------
    await tid(page, 'quick-start').click();
    await tid(page, 'part-chest').click();
    await tid(page, 'part-biceps').click();
    await page.waitForTimeout(400);
    const planChest = await tid(page, 'plan-chest').innerText();
    check('계획 출처 날짜 표시', planChest.includes('기록') && !planChest.includes('기록 없음'));
    check('계획: 완료 세트(워밍업 포함)만', planChest.includes('W 40×10') && planChest.includes('62.5×8') && planChest.includes('60×8'));
    await shot(page, '05-start-plan');
    await tid(page, 'start-with-plan').click();
    await tid(page, 'workout-screen').waitFor();
    const checks = await page.locator('[role="checkbox"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-checked')));
    check('복사된 세트는 미완료로 시작', checks.length === 4 && checks.every((c) => c === 'false'), JSON.stringify(checks));
    await page.goto(`${BASE}/start`);
    await tid(page, 'start-resume').waitFor();
    check('진행 중 운동은 하나만: 새 시작 대신 이어서 기록', await tid(page, 'start-with-plan').isDisabled().catch(() => true));
    await tid(page, 'start-resume').click();
    await tid(page, 'workout-screen').waitFor();
    await tid(page, 'delete-workout').click();
    await tid(page, 'home').waitFor().catch(() => undefined);

    // ---------- 4. 과거 기록 편집: 타이머 없음, 날짜 수정 ----------
    await page.goto(`${BASE}/history`);
    await tid(page, 'history').waitFor();
    await page.locator('[data-testid^="history-"]').first().click();
    await tid(page, 'workout-screen').waitFor();
    await tid(page, 'set-0-2-done').click(); // 취소
    await tid(page, 'set-0-2-done').click(); // 다시 완료
    check('과거 기록 편집에서는 타이머 없음', !(await visible(page, 'rest-timer')));
    await tid(page, 'date-input').fill('2026-13-01');
    check('잘못된 날짜 표시', (await tid(page, 'workout-screen').innerText()).includes('실제 날짜'));
    const before = await tid(page, 'date-input').inputValue();
    await tid(page, 'date-prev').click().catch(() => undefined);
    await tid(page, 'date-input').fill(new Date(Date.now() - 86400000 * 7).toISOString().slice(0, 10));
    await page.waitForTimeout(400);
    const moved = await tid(page, 'date-input').inputValue();
    check('과거 운동 날짜 수정 저장', (await text(page, 'save-status')) === '자동 저장됨', `${before} → ${moved}`);
    await page.goto(BASE);
    await tid(page, 'home').waitFor();
    check('날짜를 지난주로 옮기면 이번 주 집계에서 빠짐', await eventually(async () => (await text(page, 'encourage-title')).length > 0 && (await text(page, 'encourage-this-week')).startsWith('0')));

    // ---------- 5. 추세 ----------
    await page.goto(`${BASE}/trends`);
    await tid(page, 'trends').waitFor();
    check('추세: 최근 8주 합계 3세트', await eventually(async () => (await text(page, 'trend-total-sets')) === '3'), await text(page, 'trend-total-sets'));
    check('추세: 진행 중 주 안내', await visible(page, 'trend-in-progress'));
    await tid(page, 'trend-part-biceps').click();
    check('추세: 부위 필터(이두 1세트)', await eventually(async () => (await text(page, 'trend-total-sets')) === '1'));
    await tid(page, 'trend-part-chest').click();
    await tid(page, 'trend-ex-ex-bench-press').click();
    check('추세: 종목 필터(벤치 2세트)', await eventually(async () => (await text(page, 'trend-total-sets')) === '2'));
    await shot(page, '06-trends');

    // ---------- 6. CSV ----------
    await page.goto(`${BASE}/settings`);
    await tid(page, 'settings').waitFor();
    await eventually(async () => (await text(page, 'count-workouts')) !== '0');
    const countsBefore = `${await text(page, 'count-workouts')}/${await text(page, 'count-sets')}`;
    let msg = await importFile(page, path.join(FIX, 'invalid-negative.csv'));
    check('잘못된 CSV 거부', msg.includes('거부'), msg);
    check('거부 시 오류 행 표시', (await tid(page, 'csv-result').innerText()).includes('3행'));
    check('거부 시 부분 반영 없음', `${await text(page, 'count-workouts')}/${await text(page, 'count-sets')}` === countsBefore);
    msg = await importFile(page, path.join(FIX, 'legacy.csv'));
    check('구형 CSV 가져오기', msg.includes('구형') && msg.includes('운동 2개'), msg);
    msg = await importFile(page, path.join(FIX, 'current.csv'));
    check('현재 CSV 가져오기', msg.includes('현재') && msg.includes('운동 3개'), msg);
    msg = await importFile(page, path.join(FIX, 'current.csv'));
    check('같은 ID 재가져오기 → 중복 없음', (await text(page, 'count-workouts')) === '6', await text(page, 'count-workouts'));
    const exported = await exportCsv(page);
    const countsA = `${await text(page, 'count-workouts')}/${await text(page, 'count-sets')}`;
    check('내보내기 헤더(현재 형식)', exported.replace(/^﻿/, '').startsWith('workout_id,date,status'));
    await shot(page, '07-settings-csv');
    await context.close();

    // 새 기기(빈 DB)로 왕복
    ({ page, errors, context } = await newApp(browser));
    await page.goto(`${BASE}/settings`);
    await tid(page, 'settings').waitFor();
    // 방금 내보낸 내용 그대로 가져온다 (폴더에 남은 이전 실행의 파일을 집지 않도록)
    const exportedFile = path.join(OUT, 'roundtrip-export.csv');
    fs.writeFileSync(exportedFile, exported, 'utf8');
    await eventually(async () => (await text(page, 'count-workouts')) === '0');
    msg = await importFile(page, exportedFile);
    check('왕복: 새 DB로 가져오기', msg.includes('가져오기 완료'), msg);
    const exported2 = await exportCsv(page);
    check('왕복: 다시 내보낸 CSV가 동일', exported2 === exported, `${exported.length}B vs ${exported2.length}B`);
    const countsB = `${await text(page, 'count-workouts')}/${await text(page, 'count-sets')}`;
    check('왕복: 운동/세트 수 동일', countsA === countsB, `${countsA} vs ${countsB}`);
    check('페이지 오류 없음', errors.length === 0, errors.join(' | '));
    await context.close();

    const passed = results.filter((r) => r.ok).length;
    console.log(`\n${passed}/${results.length} checks passed`);
    fs.writeFileSync(path.join(OUT, 'e2e-results.json'), JSON.stringify(results, null, 2));
  } catch (e) {
    console.error(e);
    fs.writeFileSync(path.join(OUT, 'e2e-results.json'), JSON.stringify(results, null, 2));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
