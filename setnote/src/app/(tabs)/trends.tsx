import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BODY_PART_LABEL, BODY_PARTS } from '../../domain/bodyParts';
import { localDateString } from '../../domain/dates';
import { percentChange, trend, type TrendPeriod } from '../../domain/stats';
import type { BodyPart, Exercise, StatRow } from '../../domain/types';
import { formatVolume } from '../../domain/volume';
import { useRepo } from '../../state/RepoContext';
import { ComboChart } from '../../ui/ComboChart';
import { Card, Chip, SectionTitle, Segmented } from '../../ui/components';
import { C, F } from '../../ui/theme';

function Delta({ value, unit, testID }: { value: number | null; unit: string; testID?: string }) {
  if (value === null) return <Text style={st.dNone}>–</Text>;
  const color = value > 0 ? C.green : value < 0 ? C.red : C.muted;
  const sign = value > 0 ? '+' : value < 0 ? '−' : '±';
  return (
    <Text style={[st.d, { color }]} testID={testID}>
      {sign}
      {unit === 'kg' ? formatVolume(Math.abs(value)) : Math.abs(value)}
      {unit}
    </Text>
  );
}

export default function TrendsScreen() {
  const { repo, version } = useRepo();
  const [rows, setRows] = useState<StatRow[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [part, setPart] = useState<BodyPart | null>(null);
  const [exerciseId, setExerciseId] = useState<string | null>(null);
  const [period, setPeriod] = useState<TrendPeriod>('week8');

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([repo.statRows(), repo.listExercises()]).then(([r, e]) => {
        if (!alive) return;
        setRows(r);
        setExercises(e);
      });
      return () => {
        alive = false;
      };
      // version: 다른 화면에서 데이터가 바뀌면 다시 읽기 위한 의존성
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [repo, version]),
  );

  const today = localDateString();
  const t = useMemo(() => trend(rows, { period, part, exerciseId }, today), [rows, period, part, exerciseId, today]);

  // 선택 부위에서 기록이 있는 종목만
  const exOptions = useMemo(() => {
    const used = new Set(rows.filter((r) => !part || r.bodyPart === part).map((r) => r.exerciseId));
    return exercises.filter((e) => used.has(e.id) && (!part || e.bodyPart === part));
  }, [rows, exercises, part]);

  const unitLabel = period === 'week8' ? '주' : '월';
  const pctSets = percentChange(t.totalSets, t.prevTotalSets);
  const pctVol = percentChange(t.totalVolume, t.prevTotalVolume);

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} testID="trends">
      <Segmented
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'week8', label: '최근 8주' },
          { value: 'month6', label: '최근 6개월' },
        ]}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip label="전체 부위" selected={!part} onPress={() => (setPart(null), setExerciseId(null))} testID="trend-part-all" />
        {BODY_PARTS.map((p) => (
          <Chip key={p} label={BODY_PART_LABEL[p]} selected={part === p} onPress={() => (setPart(p), setExerciseId(null))} testID={`trend-part-${p}`} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip label="전체 종목" selected={!exerciseId} onPress={() => setExerciseId(null)} />
        {exOptions.map((e) => (
          <Chip key={e.id} label={e.name} selected={exerciseId === e.id} onPress={() => setExerciseId(e.id)} testID={`trend-ex-${e.id}`} />
        ))}
      </ScrollView>

      <Card>
        <Text style={st.cardTitle}>
          {period === 'week8' ? '최근 8주' : '최근 6개월'} 합계 · 이전 {period === 'week8' ? '8주' : '6개월'} 대비
        </Text>
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={st.lbl}>본세트</Text>
            <Text style={[st.big, { color: C.green }]} testID="trend-total-sets">
              {t.totalSets}
            </Text>
            <Text style={st.cmp}>
              이전 {t.prevTotalSets} · <Delta value={t.totalSets - t.prevTotalSets} unit="세트" />
              {pctSets !== null ? ` (${pctSets > 0 ? '+' : ''}${pctSets}%)` : ''}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={st.lbl}>볼륨</Text>
            <Text style={[st.big, { color: C.orange }]}>
              {formatVolume(t.totalVolume)}
              <Text style={{ fontSize: 14, color: C.sub }}> kg</Text>
            </Text>
            <Text style={st.cmp}>
              이전 {formatVolume(t.prevTotalVolume)} · <Delta value={t.totalVolume - t.prevTotalVolume} unit="kg" />
              {pctVol !== null ? ` (${pctVol > 0 ? '+' : ''}${pctVol}%)` : ''}
            </Text>
          </View>
        </View>
        {t.currentInProgress && (
          <Text style={st.progress} testID="trend-in-progress">
            이번 {unitLabel}은 아직 진행 중이에요 · 마지막 막대는 오늘까지의 값
          </Text>
        )}
      </Card>

      <Card>
        <ComboChart
          labels={t.buckets.map((b) => b.label)}
          bars={t.buckets.map((b) => b.sets)}
          line={t.buckets.map((b) => Math.round(b.volume))}
          inProgressIndex={t.currentInProgress ? t.buckets.length - 1 : null}
          testID="trend-chart"
        />
      </Card>

      <SectionTitle>기간별 수치</SectionTitle>
      <Card style={{ paddingVertical: 8 }} testID="trend-table">
        <View style={[st.tr, st.th]}>
          <Text style={[st.c1, st.thText]}>{period === 'week8' ? '주 시작' : '월'}</Text>
          <Text style={[st.c2, st.thText]}>세트</Text>
          <Text style={[st.c3, st.thText]}>증감</Text>
          <Text style={[st.c4, st.thText]}>볼륨(kg)</Text>
          <Text style={[st.c5, st.thText]}>증감</Text>
        </View>
        {[...t.buckets].reverse().map((b) => (
          <View key={b.start} style={st.tr}>
            <Text style={st.c1}>
              {b.label}
              {b.inProgress ? <Text style={{ color: C.warm, fontSize: 11 }}> 진행 중</Text> : null}
            </Text>
            <Text style={[st.c2, { color: C.green }]}>{b.sets}</Text>
            <View style={st.c3w}>
              <Delta value={b.deltaSets} unit="" />
            </View>
            <Text style={[st.c4, { color: C.orange }]}>{formatVolume(b.volume)}</Text>
            <View style={st.c5w}>
              <Delta value={b.deltaVolume} unit="" />
            </View>
          </View>
        ))}
      </Card>
      <Text style={st.foot}>종료된 실제 운동의 완료 본세트만 집계해요. 진행 중 운동·예시 기록·워밍업·미완료 세트는 제외돼요.</Text>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  cardTitle: { color: C.sub, fontWeight: '700' },
  lbl: { color: C.muted, fontSize: 12, fontWeight: '700' },
  big: { fontSize: F.numL + 4, fontWeight: '900', fontVariant: ['tabular-nums'] },
  cmp: { color: C.muted, fontSize: 13, marginTop: 2 },
  d: { fontWeight: '800', fontVariant: ['tabular-nums'], fontSize: 13 },
  dNone: { color: C.muted, fontSize: 13 },
  progress: { color: C.warm, fontSize: 13, marginTop: 12, fontWeight: '600' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  th: { paddingVertical: 6 },
  thText: { color: C.muted, fontSize: 12, fontWeight: '700' },
  c1: { flex: 1.4, color: C.text, fontWeight: '700' },
  c2: { flex: 0.7, textAlign: 'right', fontWeight: '800', fontVariant: ['tabular-nums'] },
  c3: { flex: 0.8, textAlign: 'right' },
  c3w: { flex: 0.8, alignItems: 'flex-end' },
  c4: { flex: 1.2, textAlign: 'right', fontWeight: '800', fontVariant: ['tabular-nums'] },
  c5: { flex: 1.1, textAlign: 'right' },
  c5w: { flex: 1.1, alignItems: 'flex-end' },
  foot: { color: C.muted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
});
