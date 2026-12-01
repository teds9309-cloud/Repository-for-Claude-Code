import { useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Repo } from '../db/repo';
import { BODY_PART_LABEL, BODY_PARTS, LOAD_MODE_LABEL, LOAD_MODES } from '../domain/bodyParts';
import { searchExercises } from '../domain/catalog';
import type { BodyPart, Exercise, LoadMode } from '../domain/types';
import { Badge, Button, Chip } from './components';
import { C, R } from './theme';

interface PickerProps {
  repo: Repo;
  initialPart?: BodyPart | null;
  onClose: () => void;
  onPick: (exerciseId: string) => void;
}

/** 열릴 때마다 본문을 새로 마운트해 검색어·입력 상태가 초기화된다 */
export function ExercisePicker({ visible, ...props }: PickerProps & { visible: boolean }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      {visible && <PickerBody {...props} />}
    </Modal>
  );
}

function PickerBody({ repo, initialPart, onClose, onPick }: PickerProps) {
  const insets = useSafeAreaInsets();
  const [all, setAll] = useState<Exercise[]>([]);
  const [query, setQuery] = useState('');
  const [part, setPart] = useState<BodyPart | null>(initialPart ?? null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPart, setNewPart] = useState<BodyPart>(initialPart ?? 'chest');
  const [newMode, setNewMode] = useState<LoadMode>('total');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    repo.listExercises().then(setAll, (e) => setError(String(e)));
  }, [repo]);

  const results = useMemo(() => searchExercises(all, query, part), [all, query, part]);

  async function createCustom() {
    try {
      setError(null);
      const e = await repo.addCustomExercise(newName, newPart, newMode);
      setNewName('');
      onPick(e.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <View style={[st.wrap, { paddingTop: 16 + (insets.top > 20 ? 0 : insets.top), paddingBottom: insets.bottom }]} testID="exercise-picker">
        <View style={st.head}>
          <Text style={st.title}>{adding ? '사용자 종목 추가' : '종목 추가'}</Text>
          <Pressable onPress={onClose} hitSlop={10} testID="picker-close">
            <Text style={{ color: C.sub, fontSize: 16, fontWeight: '700' }}>닫기</Text>
          </Pressable>
        </View>

        {!adding ? (
          <>
            <TextInput
              testID="picker-search"
              value={query}
              onChangeText={setQuery}
              placeholder="종목 검색 (예: 벤치, 컬)"
              placeholderTextColor={C.muted}
              style={st.search}
              autoCorrect={false}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={st.chips}>
              <Chip label="전체" selected={!part} onPress={() => setPart(null)} />
              {BODY_PARTS.map((p) => (
                <Chip key={p} label={BODY_PART_LABEL[p]} selected={part === p} onPress={() => setPart(p)} />
              ))}
            </ScrollView>
            <FlatList
              data={results}
              keyExtractor={(e) => e.id}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<Text style={st.empty}>검색 결과가 없어요. 사용자 종목으로 추가해 보세요.</Text>}
              renderItem={({ item }) => (
                <Pressable style={st.item} onPress={() => onPick(item.id)} testID={`pick-${item.id}`} accessibilityRole="button">
                  <Text style={st.itemName}>{item.name}</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {item.isCustom && <Badge label="사용자" color={C.orange} bg={C.orangeDim} />}
                    <Badge label={BODY_PART_LABEL[item.bodyPart]} />
                    {item.loadMode !== 'total' && <Badge label={LOAD_MODE_LABEL[item.loadMode]} />}
                  </View>
                </Pressable>
              )}
            />
            <Button
              title="＋ 사용자 종목 만들기"
              testID="picker-open-custom"
              onPress={() => {
                setNewName(query);
                setNewPart(part ?? initialPart ?? 'chest');
                setAdding(true);
              }}
              style={{ marginTop: 8 }}
            />
          </>
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={st.label}>이름</Text>
            <TextInput
              testID="custom-name"
              value={newName}
              onChangeText={setNewName}
              placeholder="예: 랜드마인 프레스"
              placeholderTextColor={C.muted}
              style={st.search}
            />
            <Text style={st.label}>주동근 (한 곳에만 집계)</Text>
            <View style={st.wrapChips}>
              {BODY_PARTS.map((p) => (
                <Chip key={p} label={BODY_PART_LABEL[p]} selected={newPart === p} onPress={() => setNewPart(p)} testID={`custom-part-${p}`} />
              ))}
            </View>
            <Text style={st.label}>중량 입력 방식</Text>
            <View style={st.wrapChips}>
              {LOAD_MODES.map((m) => (
                <Chip key={m} label={LOAD_MODE_LABEL[m]} selected={newMode === m} onPress={() => setNewMode(m)} testID={`custom-mode-${m}`} />
              ))}
            </View>
            <Text style={st.help}>
              총중량: 중량×반복 · 한쪽 기준: 양손 덤벨/한쪽씩, 한쪽 입력값×반복×2 · 맨몸: 추가 중량×반복
            </Text>
            {error && <Text style={st.error}>{error}</Text>}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <Button title="취소" onPress={() => setAdding(false)} style={{ flex: 1 }} />
              <Button title="추가" variant="primary" onPress={createCustom} style={{ flex: 2 }} testID="custom-save" disabled={!newName.trim()} />
            </View>
          </ScrollView>
        )}
        {!adding && error && <Text style={st.error}>{error}</Text>}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg, paddingHorizontal: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { color: C.text, fontSize: 22, fontWeight: '800' },
  search: {
    backgroundColor: C.card,
    color: C.text,
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 14,
    height: 48,
    fontSize: 17,
  },
  chips: { gap: 8, paddingVertical: 12 },
  wrapChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  item: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  itemName: { color: C.text, fontSize: 17, fontWeight: '600', flexShrink: 1 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 24 },
  label: { color: C.sub, fontWeight: '700', marginTop: 16, marginBottom: 8 },
  help: { color: C.muted, fontSize: 13, marginTop: 12, lineHeight: 19 },
  error: { color: C.red, marginTop: 10, fontWeight: '600' },
});
