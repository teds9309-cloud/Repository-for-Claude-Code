import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { buildAiSummary, SUMMARY_PERIODS, type SummaryPeriod } from '../domain/aiSummary';
import { buildCurrentCsv, type ImportIssue, validateCsv } from '../domain/csv';
import { addDays, localDateString } from '../domain/dates';
import type { WorkoutDetail } from '../domain/types';
import { useRepo } from '../state/RepoContext';
import { pickCsvText, saveCsv } from '../state/csvFile';
import { Button, Card, SectionTitle, Segmented } from '../ui/components';
import { confirm } from '../ui/dialog';
import { C } from '../ui/theme';

type Result = { kind: 'ok'; text: string } | { kind: 'error'; text: string; issues?: ImportIssue[] };

export default function SettingsScreen() {
  const { repo, version, bump } = useRepo();
  const [counts, setCounts] = useState({ workouts: 0, sets: 0 });
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [aiWeeks, setAiWeeks] = useState<SummaryPeriod>(4);

  useFocusEffect(
    useCallback(() => {
      repo.counts().then(setCounts, () => undefined);
      // version: 다른 화면에서 데이터가 바뀌면 다시 읽기 위한 의존성
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [repo, version]),
  );

  async function onExport() {
    setBusy('export');
    setResult(null);
    try {
      const rows = await repo.exportRows();
      const csv = buildCurrentCsv(rows);
      const name = `setnote-${localDateString()}.csv`;
      await saveCsv(name, csv);
      setResult({ kind: 'ok', text: `${name} 내보내기 완료 · 운동 ${counts.workouts}개, 세트 ${counts.sets}개` });
    } catch (e) {
      setResult({ kind: 'error', text: `내보내지 못했어요: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(null);
    }
  }

  async function onImport() {
    setResult(null);
    let picked: { name: string; text: string } | null;
    try {
      picked = await pickCsvText();
    } catch (e) {
      setResult({ kind: 'error', text: `파일을 읽지 못했어요: ${e instanceof Error ? e.message : String(e)}` });
      return;
    }
    if (!picked) return;
    setBusy('import');
    try {
      const v = validateCsv(picked.text, await repo.listExercises());
      if (!v.ok) {
        setResult({ kind: 'error', text: `${picked.name}: 파일 전체를 거부했어요. 아무것도 바뀌지 않았어요.`, issues: v.errors });
        return;
      }
      const ok = await confirm(
        'CSV 가져오기',
        `${v.plan.format === 'legacy' ? '구형' : '현재'} 형식 · 운동 ${v.plan.workouts.length}개, 세트 ${v.plan.sets.length}개.\n같은 ID는 갱신하고 다른 기록은 그대로 둬요.`,
        '가져오기',
      );
      if (!ok) return;
      const r = await repo.applyImport(v.plan);
      bump();
      setResult({
        kind: 'ok',
        text: `가져오기 완료 (${v.plan.format === 'legacy' ? '구형' : '현재'} 형식) · 운동 ${r.workouts}개, 세트 ${r.sets}개, 사용자 종목 ${r.exercises}개`,
      });
    } catch (e) {
      setResult({ kind: 'error', text: `가져오지 못했어요 (변경 없음): ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(null);
    }
  }

  async function onAiSummary() {
    setBusy('ai');
    setResult(null);
    try {
      const today = localDateString();
      const from = addDays(today, -(aiWeeks * 7 - 1));
      const ids = (await repo.listWorkouts())
        .filter((w) => w.status === 'finished' && !w.isSample && w.date >= from && w.date <= today)
        .map((w) => w.id);
      const details = (await Promise.all(ids.map((id) => repo.getWorkout(id)))).filter(
        (w): w is WorkoutDetail => w !== null,
      );
      const text = buildAiSummary(details, { periodWeeks: aiWeeks, today });
      await Share.share({ message: text });
    } catch (e) {
      setResult({ kind: 'error', text: `요약을 공유하지 못했어요: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(null);
    }
  }

  async function onSample(add: boolean) {
    if (add) await repo.insertSampleData(localDateString());
    else await repo.deleteSampleData();
    bump();
    setResult({ kind: 'ok', text: add ? '예시 기록을 넣었어요 (집계에서는 제외돼요)' : '예시 기록을 지웠어요' });
  }

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} testID="settings">
      <SectionTitle>백업 (CSV)</SectionTitle>
      <Card style={{ gap: 10 }}>
        <Text style={st.text}>
          저장된 기록: 운동 <Text testID="count-workouts">{counts.workouts}</Text>개 · 세트 <Text testID="count-sets">{counts.sets}</Text>개
        </Text>
        <Button title="CSV 내보내기" variant="primary" onPress={onExport} loading={busy === 'export'} testID="export-csv" />
        <Button title="CSV 가져오기" onPress={onImport} loading={busy === 'import'} testID="import-csv" />
        <Text style={st.help}>
          현재 형식과 구형(한국어 헤더) 형식을 모두 읽어요. 파일 전체를 먼저 검증하고 한 번에 반영하며, 잘못된 행이 하나라도 있으면 아무것도
          바꾸지 않아요. 같은 ID는 갱신하고 다른 기록은 보존해요.
        </Text>
      </Card>

      {result && (
        <Card style={{ borderColor: result.kind === 'ok' ? C.green : C.red }} testID="csv-result">
          <Text style={{ color: result.kind === 'ok' ? C.green : C.red, fontWeight: '700' }} testID="csv-result-text">
            {result.text}
          </Text>
          {result.kind === 'error' && result.issues && (
            <View style={{ marginTop: 8, gap: 4 }}>
              {result.issues.slice(0, 20).map((i, k) => (
                <Text key={k} style={st.issue}>
                  {i.line}행: {i.message}
                </Text>
              ))}
              {result.issues.length > 20 && <Text style={st.issue}>…외 {result.issues.length - 20}개</Text>}
            </View>
          )}
        </Card>
      )}

      <SectionTitle>AI 분석용 요약</SectionTitle>
      <Card style={{ gap: 10 }}>
        <Text style={st.help}>
          최근 기록을 Claude·ChatGPT에 붙여넣기 좋은 텍스트로 정리해요. 공유 화면에서 '복사'를 누르거나 Claude 앱을 바로 고르세요.
        </Text>
        <Segmented
          value={String(aiWeeks)}
          options={SUMMARY_PERIODS.map((w) => ({ value: String(w), label: `최근 ${w}주` }))}
          onChange={(v) => setAiWeeks(Number(v) as SummaryPeriod)}
        />
        <Button title="요약 공유하기" variant="primary" onPress={onAiSummary} loading={busy === 'ai'} testID="ai-summary" />
        <Text style={st.help}>종료된 실제 운동의 완료 본세트만 담아요. 추정 1RM·세트 수는 앱이 계산하고, AI에는 해석만 맡겨요.</Text>
      </Card>

      <SectionTitle>예시 기록</SectionTitle>
      <Card style={{ gap: 10 }}>
        <Text style={st.help}>화면을 둘러볼 수 있는 예시 운동 2개를 넣어요. 예시 기록은 홈·추세 집계에 포함되지 않아요.</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="예시 넣기" onPress={() => onSample(true)} style={{ flex: 1 }} testID="sample-add" />
          <Button title="예시 지우기" onPress={() => onSample(false)} style={{ flex: 1 }} testID="sample-remove" />
        </View>
      </Card>

      <SectionTitle>집계 규칙</SectionTitle>
      <Card style={{ gap: 6 }}>
        <Text style={st.help}>• 종료된 실제 운동의 완료 본세트만 집계 (진행 중·예시·워밍업·미완료 제외)</Text>
        <Text style={st.help}>• 종목마다 주동근 한 곳에만 집계</Text>
        <Text style={st.help}>• 볼륨: 총중량 = 중량×반복 · 양손 덤벨/한쪽씩 = 한쪽 입력값×반복×2 · 맨몸 = 추가 중량×반복</Text>
        <Text style={st.help}>• 양쪽 운동도 체크한 세트당 본세트 1개</Text>
        <Text style={st.help}>• 기록은 이 기기 안의 SQLite에만 저장돼요</Text>
      </Card>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  text: { color: C.text, fontSize: 15, fontWeight: '600' },
  help: { color: C.muted, fontSize: 13, lineHeight: 19 },
  issue: { color: C.sub, fontSize: 13, fontVariant: ['tabular-nums'] },
});
