import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ActiveWorkoutExistsError, type PartPlan } from '../db/repo';
import { BODY_PART_LABEL, BODY_PARTS } from '../domain/bodyParts';
import { formatKoreanDate, localDateString } from '../domain/dates';
import type { BodyPart } from '../domain/types';
import { formatWeight } from '../domain/volume';
import { useRepo } from '../state/RepoContext';
import { Badge, Button, Card, Chip, SectionTitle } from '../ui/components';
import { C } from '../ui/theme';

export default function StartScreen() {
  const { repo, version, bump } = useRepo();
  const [selected, setSelected] = useState<BodyPart[]>([]);
  const [plans, setPlans] = useState<PartPlan[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      repo.getActiveWorkoutId().then(setActiveId, () => undefined);
      // version: 다른 화면에서 데이터가 바뀌면 다시 읽기 위한 의존성
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [repo, version]),
  );

  useEffect(() => {
    let alive = true;
    repo.planForParts(selected).then(
      (p) => alive && setPlans(p),
      (e) => alive && setError(String(e)),
    );
    return () => {
      alive = false;
    };
  }, [repo, selected, version]);

  const toggle = (p: BodyPart) =>
    setSelected((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p].sort((a, b) => BODY_PARTS.indexOf(a) - BODY_PARTS.indexOf(b))));

  async function start(empty: boolean) {
    setBusy(true);
    setError(null);
    try {
      const entries = empty ? [] : plans.flatMap((p) => p.entries.map((e) => ({ exerciseId: e.exercise.id, sets: e.sets })));
      const id = await repo.createWorkout(localDateString(), entries);
      bump();
      router.replace(`/workout/${id}`);
    } catch (e) {
      if (e instanceof ActiveWorkoutExistsError) setActiveId(e.activeId);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const totalSets = plans.reduce((a, p) => a + p.entries.reduce((b, e) => b + e.sets.length, 0), 0);

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} testID="start-screen">
      {activeId && (
        <Card style={{ borderColor: C.green, gap: 10 }}>
          <Text style={{ color: C.text, fontSize: 16, fontWeight: '700' }}>진행 중인 운동이 있어요. 진행 중 운동은 하나만 유지돼요.</Text>
          <Button title="이어서 기록" variant="primary" onPress={() => router.replace(`/workout/${activeId}`)} testID="start-resume" />
        </Card>
      )}

      <SectionTitle>오늘 운동할 부위</SectionTitle>
      <View style={st.chips}>
        {BODY_PARTS.map((p) => (
          <Chip key={p} label={BODY_PART_LABEL[p]} selected={selected.includes(p)} onPress={() => toggle(p)} testID={`part-${p}`} />
        ))}
      </View>

      {selected.length > 0 && (
        <>
          <SectionTitle>불러올 계획 · 부위별 최근 운동의 완료 세트</SectionTitle>
          {plans.map((p) => (
            <Card key={p.part} testID={`plan-${p.part}`}>
              <View style={st.planHead}>
                <Text style={st.planPart}>{BODY_PART_LABEL[p.part]}</Text>
                {p.sourceDate ? (
                  <Badge label={`${formatKoreanDate(p.sourceDate)} 기록`} color={C.green} bg={C.greenDim} />
                ) : (
                  <Badge label="기록 없음" />
                )}
              </View>
              {p.entries.length === 0 ? (
                <Text style={st.planEmpty}>불러올 기록이 없어요. 시작한 뒤 종목을 추가하세요.</Text>
              ) : (
                p.entries.map((e) => (
                  <View key={e.exercise.id} style={st.planRow}>
                    <Text style={st.planEx}>{e.exercise.name}</Text>
                    <Text style={st.planSets} numberOfLines={2}>
                      {e.sets.map((s) => `${s.isWarmup ? 'W ' : ''}${formatWeight(s.weight)}×${s.reps}`).join('  ')}
                    </Text>
                  </View>
                ))
              )}
            </Card>
          ))}
          <Text style={st.note}>불러온 세트는 모두 미완료 상태로 시작해요.</Text>
        </>
      )}

      {error && <Text style={{ color: C.red, fontWeight: '600' }}>{error}</Text>}

      <Button
        title={selected.length ? `운동 시작 · ${totalSets}세트 불러오기` : '부위를 고르세요'}
        variant="primary"
        big
        disabled={!selected.length || !!activeId}
        loading={busy}
        onPress={() => start(false)}
        testID="start-with-plan"
      />
      <Button title="빈 운동으로 바로 시작" onPress={() => start(true)} disabled={!!activeId || busy} testID="start-empty" />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  planHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  planPart: { color: C.text, fontSize: 18, fontWeight: '800' },
  planEmpty: { color: C.muted, fontSize: 14 },
  planRow: { paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  planEx: { color: C.text, fontSize: 15, fontWeight: '700' },
  planSets: { color: C.sub, fontSize: 14, marginTop: 2, fontVariant: ['tabular-nums'] },
  note: { color: C.muted, fontSize: 13, textAlign: 'center' },
});
