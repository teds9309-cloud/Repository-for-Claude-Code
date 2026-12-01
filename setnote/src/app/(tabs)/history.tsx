import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import type { WorkoutListItem } from '../../db/repo';
import { BODY_PART_LABEL } from '../../domain/bodyParts';
import { formatKoreanDate } from '../../domain/dates';
import { formatVolume } from '../../domain/volume';
import { useRepo } from '../../state/RepoContext';
import { Badge, Button } from '../../ui/components';
import { C, R } from '../../ui/theme';

export default function HistoryScreen() {
  const { repo, version } = useRepo();
  const [items, setItems] = useState<WorkoutListItem[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      repo.listWorkouts().then((l) => alive && setItems(l));
      return () => {
        alive = false;
      };
      // version: 다른 화면에서 데이터가 바뀌면 다시 읽기 위한 의존성
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [repo, version]),
  );

  const sections: { title: string; data: WorkoutListItem[] }[] = [];
  for (const w of items ?? []) {
    const title = `${w.date.slice(0, 4)}년 ${Number(w.date.slice(5, 7))}월`;
    const last = sections[sections.length - 1];
    if (last && last.title === title) last.data.push(w);
    else sections.push({ title, data: [w] });
  }

  return (
    <SectionList
      testID="history"
      style={{ backgroundColor: C.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      sections={sections}
      keyExtractor={(w) => w.id}
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) => <Text style={st.section}>{section.title}</Text>}
      ListEmptyComponent={
        items ? (
          <View style={st.empty}>
            <Text style={st.emptyTitle}>아직 기록이 없어요</Text>
            <Text style={st.emptyText}>첫 운동을 기록하면 여기에서 날짜·세트를 수정할 수 있어요.</Text>
            <Button title="빠른 기록 시작" variant="primary" onPress={() => router.push('/start')} style={{ marginTop: 16 }} />
          </View>
        ) : undefined
      }
      renderItem={({ item }) => (
        <Pressable style={st.item} onPress={() => router.push(`/workout/${item.id}`)} testID={`history-${item.date}`} accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={st.date}>{formatKoreanDate(item.date)}</Text>
              {item.status === 'active' && <Badge label="진행 중" color={C.green} bg={C.greenDim} />}
              {item.isSample && <Badge label="예시" color={C.orange} bg={C.orangeDim} />}
            </View>
            <Text style={st.parts} numberOfLines={1}>
              {item.parts.length ? item.parts.map((p) => BODY_PART_LABEL[p]).join(' · ') : '종목 없음'}
            </Text>
            <Text style={st.names} numberOfLines={1}>
              {item.exerciseNames.join(', ')}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={st.sets}>{item.doneSets}세트</Text>
            <Text style={st.vol}>{formatVolume(item.volume)}kg</Text>
          </View>
        </Pressable>
      )}
    />
  );
}

const st = StyleSheet.create({
  section: { color: C.muted, fontWeight: '800', marginTop: 12, marginBottom: 8 },
  item: {
    flexDirection: 'row',
    backgroundColor: C.card,
    borderRadius: R.lg,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    gap: 10,
  },
  date: { color: C.text, fontSize: 16, fontWeight: '800' },
  parts: { color: C.sub, marginTop: 4, fontWeight: '600' },
  names: { color: C.muted, marginTop: 2, fontSize: 13 },
  sets: { color: C.green, fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  vol: { color: C.orange, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  empty: { alignItems: 'center', marginTop: 60, paddingHorizontal: 20 },
  emptyTitle: { color: C.text, fontSize: 18, fontWeight: '800' },
  emptyText: { color: C.muted, marginTop: 8, textAlign: 'center' },
});
