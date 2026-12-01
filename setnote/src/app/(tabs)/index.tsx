import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { WorkoutListItem } from '../../db/repo';
import { BODY_PART_LABEL, BODY_PARTS, CHART_PARTS } from '../../domain/bodyParts';
import { formatKoreanDate, localDateString, relativeDayLabel } from '../../domain/dates';
import { encouragement, type Encouragement, weekSummary, type WeekSummary } from '../../domain/stats';
import type { WorkoutDetail } from '../../domain/types';
import { formatVolume } from '../../domain/volume';
import { useRepo } from '../../state/RepoContext';
import { ComboChart } from '../../ui/ComboChart';
import { Badge, Button, Card, SectionTitle, Stat } from '../../ui/components';
import { confirm, notify } from '../../ui/dialog';
import { C, F, R } from '../../ui/theme';

const ENCOURAGE_COLOR: Record<Encouragement['kind'], string> = {
  first: C.sub,
  building: C.green,
  resumed: C.green,
  rest_prompt: C.orange,
  comeback_prompt: C.orange,
  ahead: C.green,
  even: C.text,
  behind: C.orange,
};

export default function HomeScreen() {
  const { repo, version, bump } = useRepo();
  const [week, setWeek] = useState<WeekSummary | null>(null);
  const [enc, setEnc] = useState<Encouragement | null>(null);
  const [active, setActive] = useState<WorkoutDetail | null>(null);
  const [last, setLast] = useState<WorkoutListItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = localDateString();

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        try {
          const rows = await repo.statRows();
          const activeId = await repo.getActiveWorkoutId();
          const act = activeId ? await repo.getWorkout(activeId) : null;
          const list = await repo.listWorkouts();
          if (!alive) return;
          const t = localDateString();
          setWeek(weekSummary(rows, t));
          setEnc(encouragement(rows, t));
          setActive(act);
          setLast(list.find((w) => w.status === 'finished' && !w.isSample && w.doneSets > 0) ?? null);
          setError(null);
        } catch (e) {
          if (alive) setError(e instanceof Error ? e.message : String(e));
        }
      })();
      return () => {
        alive = false;
      };
      // version: 다른 화면에서 데이터가 바뀌면 다시 읽기 위한 의존성
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [repo, version]),
  );

  async function repeatLast() {
    if (!last) return;
    if (active) {
      notify('진행 중인 운동이 있어요', '먼저 이어서 기록하고 종료해 주세요.');
      return;
    }
    const ok = await confirm('지난 운동 다시 하기', `${formatKoreanDate(last.date)} 운동의 완료 세트를 오늘 계획으로 불러와요.`, '불러오기');
    if (!ok) return;
    try {
      const id = await repo.repeatWorkout(last.id, localDateString());
      bump();
      router.push(`/workout/${id}`);
    } catch (e) {
      notify('시작하지 못했어요', e instanceof Error ? e.message : String(e));
    }
  }

  const activeDone = active?.exercises.reduce((a, e) => a + e.sets.filter((s) => s.isDone && !s.isWarmup).length, 0) ?? 0;
  const activeTotal = active?.exercises.reduce((a, e) => a + e.sets.filter((s) => !s.isWarmup).length, 0) ?? 0;

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={st.content} testID="home">
      {error && (
        <Card style={{ borderColor: C.red }}>
          <Text style={{ color: C.red }}>불러오지 못했어요: {error}</Text>
        </Card>
      )}

      {enc && (
        <Card style={st.encCard} testID="encourage-card">
          <Text style={st.encEyebrow}>이번 주 · 월요일부터 오늘까지</Text>
          <Text style={[st.encTitle, { color: ENCOURAGE_COLOR[enc.kind] }]} testID="encourage-title">
            {enc.title}
          </Text>
          <Text style={st.encMsg}>{enc.message}</Text>
          <View style={st.encNums}>
            <View>
              <Text style={st.encNumLabel}>이번 주</Text>
              <Text style={st.encNum} testID="encourage-this-week">
                {enc.thisWeekSets}
                <Text style={st.encNumUnit}> 세트</Text>
              </Text>
            </View>
            <View>
              <Text style={st.encNumLabel}>지난주 같은 요일까지</Text>
              <Text style={[st.encNum, { color: C.sub }]}>
                {enc.lastWeekSets}
                <Text style={st.encNumUnit}> 세트</Text>
              </Text>
            </View>
          </View>
        </Card>
      )}

      {active ? (
        <Card style={st.activeCard} testID="active-card">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Badge label="진행 중" color={C.green} bg={C.greenDim} />
            <Text style={{ color: C.sub }}>{formatKoreanDate(active.date)}</Text>
          </View>
          <Text style={st.activeNum}>
            {activeDone}
            <Text style={st.activeNumSub}> / {activeTotal} 본세트 완료</Text>
          </Text>
          <Button title="이어서 기록" variant="primary" big onPress={() => router.push(`/workout/${active.id}`)} testID="resume-workout" />
        </Card>
      ) : (
        <Button title="빠른 기록 시작" variant="primary" big onPress={() => router.push('/start')} testID="quick-start" style={{ marginBottom: 12 }} />
      )}

      {last && (
        <Card testID="repeat-card">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={st.lastLabel}>지난 운동 · {relativeDayLabel(last.date, today)}</Text>
              <Text style={st.lastTitle} numberOfLines={1}>
                {last.parts.map((p) => BODY_PART_LABEL[p]).join(' · ')}
              </Text>
              <Text style={st.lastSub} numberOfLines={1}>
                {last.doneSets}세트 · {formatVolume(last.volume)}kg · {last.exerciseNames.slice(0, 3).join(', ')}
              </Text>
            </View>
            <Button title="다시 하기" onPress={repeatLast} testID="repeat-last" />
          </View>
        </Card>
      )}

      <SectionTitle>이번 주 부위별 운동량</SectionTitle>
      <Card testID="weekly-chart">
        <ComboChart
          labels={CHART_PARTS.map((p) => BODY_PART_LABEL[p])}
          bars={CHART_PARTS.map((p) => week?.parts[p].sets ?? 0)}
          line={CHART_PARTS.map((p) => Math.round(week?.parts[p].volume ?? 0))}
        />
        {week && week.totalSets === 0 && (
          <Text style={st.emptyHint}>세트를 ✓ 완료하고 운동을 종료하면 이 그래프에 집계돼요.</Text>
        )}
      </Card>

      <View style={st.totals}>
        <Card style={{ flex: 1 }} testID="total-sets">
          <Stat label="총 세트 (7개 부위)" value={String(week?.totalSets ?? 0)} unit="세트" color={C.green} />
        </Card>
        <Card style={{ flex: 1 }} testID="total-volume">
          <Stat label="총 볼륨 (7개 부위)" value={formatVolume(week?.totalVolume ?? 0)} unit="kg" color={C.orange} />
        </Card>
      </View>
      <Card>
        {BODY_PARTS.map((p) => (
          <View key={p} style={st.partRow}>
            <Text style={st.partName}>{BODY_PART_LABEL[p]}</Text>
            <Text style={[st.partVal, { color: C.green }]}>{week?.parts[p].sets ?? 0}세트</Text>
            <Text style={[st.partVal, { color: C.orange, width: 110 }]}>{formatVolume(week?.parts[p].volume ?? 0)}kg</Text>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  encCard: { backgroundColor: '#1C2420', borderColor: '#2C3B31' },
  encEyebrow: { color: C.muted, fontSize: 12, fontWeight: '700' },
  encTitle: { fontSize: F.title, fontWeight: '900', marginTop: 6 },
  encMsg: { color: C.sub, fontSize: 15, marginTop: 6, lineHeight: 21 },
  encNums: { flexDirection: 'row', gap: 28, marginTop: 14 },
  encNumLabel: { color: C.muted, fontSize: 12, fontWeight: '600' },
  encNum: { color: C.text, fontSize: F.numXL, fontWeight: '900', fontVariant: ['tabular-nums'] },
  encNumUnit: { fontSize: 15, color: C.sub, fontWeight: '700' },
  activeCard: { borderColor: C.green, gap: 10 },
  activeNum: { color: C.text, fontSize: F.numXL, fontWeight: '900', fontVariant: ['tabular-nums'] },
  activeNumSub: { color: C.sub, fontSize: 16, fontWeight: '700' },
  lastLabel: { color: C.muted, fontSize: 12, fontWeight: '700' },
  lastTitle: { color: C.text, fontSize: 18, fontWeight: '800', marginTop: 2 },
  lastSub: { color: C.sub, fontSize: 13, marginTop: 2 },
  emptyHint: { color: C.muted, fontSize: 13, marginTop: 8, textAlign: 'center' },
  totals: { flexDirection: 'row', gap: 12 },
  partRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
    borderRadius: R.sm,
  },
  partName: { color: C.text, fontSize: 15, fontWeight: '700', flex: 1 },
  partVal: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'right', width: 70 },
});
