import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BODY_PART_LABEL, LOAD_MODE_LABEL } from '../../domain/bodyParts';
import { addDays, formatKoreanDate, isValidDate } from '../../domain/dates';
import { parseReps, parseWeight, setVolume, formatVolume } from '../../domain/volume';
import { useRepo } from '../../state/RepoContext';
import { useWorkoutEditor } from '../../state/useWorkoutEditor';
import { Badge, Button, Card } from '../../ui/components';
import { confirm, notify } from '../../ui/dialog';
import { ExercisePicker } from '../../ui/ExercisePicker';
import { RestTimerBar } from '../../ui/RestTimerBar';
import { SetRow } from '../../ui/SetRow';
import { C, F, R } from '../../ui/theme';

function goHome() {
  if (router.canDismiss()) router.dismissTo('/');
  else router.replace('/');
}

export default function WorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, bump } = useRepo();
  const ed = useWorkoutEditor(repo, String(id), bump);
  const insets = useSafeAreaInsets();
  const [picker, setPicker] = useState(false);
  const [dateDraft, setDateDraft] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);

  useEffect(() => {
    if (!ed.notice) return;
    const t = setTimeout(ed.clearNotice, 3500);
    return () => clearTimeout(t);
  }, [ed.notice, ed.clearNotice]);

  const d = ed.detail;

  const summary = useMemo(() => {
    let sets = 0;
    let volume = 0;
    for (const e of d?.exercises ?? []) {
      for (const s of e.sets) {
        if (!s.isDone || s.isWarmup) continue;
        sets += 1;
        volume += setVolume(e.exercise.loadMode, s.weight, s.reps);
      }
    }
    return { sets, volume };
  }, [d]);

  if (ed.loadError) {
    return (
      <View style={st.center}>
        <Text style={{ color: C.red }}>{ed.loadError}</Text>
      </View>
    );
  }
  if (!d) return <View style={st.center} />;

  const dateValue = dateDraft ?? d.date;
  const dateInvalid = dateDraft !== null && !isValidDate(dateDraft);

  function commitDate(v: string) {
    setDateDraft(v);
    if (isValidDate(v) && v !== d!.date) ed.changeDate(v);
  }

  async function onFinish() {
    const unchecked = d!.exercises.reduce((a, e) => a + e.sets.filter((s) => !s.isDone).length, 0);
    const ok = await confirm(
      '운동 종료',
      unchecked > 0
        ? `완료하지 않은 세트 ${unchecked}개는 집계에서 빠져요. 종료할까요?`
        : `본세트 ${summary.sets}개 · ${formatVolume(summary.volume)}kg를 기록해요.`,
      '종료',
    );
    if (!ok) return;
    setFinishing(true);
    try {
      await ed.finish();
      goHome();
    } catch (e) {
      notify('종료하지 못했어요', `${e instanceof Error ? e.message : String(e)}\n입력은 그대로 있어요. 다시 시도해 주세요.`);
    } finally {
      setFinishing(false);
    }
  }

  async function onDelete() {
    const ok = await confirm('운동 삭제', `${formatKoreanDate(d!.date)} 운동과 모든 세트를 삭제할까요? 되돌릴 수 없어요.`, '삭제', true);
    if (!ok) return;
    try {
      await ed.remove();
      if (router.canGoBack()) router.back();
      else goHome();
    } catch (e) {
      notify('삭제하지 못했어요', e instanceof Error ? e.message : String(e));
    }
  }

  const saveLabel =
    ed.saveStatus === 'saving' ? '저장 중…' : ed.saveStatus === 'error' ? '저장 실패' : '자동 저장됨';

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen
        options={{
          title: ed.isLive ? '진행 중 운동' : '운동 편집',
          headerRight: () => (
            <Text testID="save-status" style={{ color: ed.saveStatus === 'error' ? C.red : C.muted, fontSize: 13, fontWeight: '700', paddingHorizontal: 12 }}>
              {saveLabel}
            </Text>
          ),
        }}
      />
      <ScrollView contentContainerStyle={[st.content, { paddingBottom: (ed.timer ? 120 : 40) + insets.bottom }]} keyboardShouldPersistTaps="handled" testID="workout-screen">
        {ed.saveStatus === 'error' && (
          <Card style={st.errCard} testID="save-error">
            <Text style={{ color: C.red, fontWeight: '800', fontSize: 15 }}>저장하지 못했어요</Text>
            <Text style={{ color: C.sub, marginTop: 4 }}>{ed.saveError} · 입력은 그대로 유지돼요.</Text>
            <Button title="다시 시도" variant="danger" onPress={ed.retrySave} style={{ marginTop: 10 }} testID="save-retry" />
          </Card>
        )}

        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            {ed.isLive ? <Badge label="진행 중" color={C.green} bg={C.greenDim} /> : <Badge label={d.isSample ? '예시 기록' : '종료된 운동'} />}
            <Text style={{ color: C.sub, fontWeight: '600' }}>{formatKoreanDate(d.date)}</Text>
          </View>
          <View style={st.dateRow}>
            <Pressable style={st.dayBtn} onPress={() => isValidDate(dateValue) && commitDate(addDays(dateValue, -1))} testID="date-prev" accessibilityLabel="하루 전">
              <Text style={st.dayBtnText}>−1일</Text>
            </Pressable>
            <TextInput
              testID="date-input"
              value={dateValue}
              onChangeText={commitDate}
              onBlur={() => !dateInvalid && setDateDraft(null)}
              style={[st.dateInput, dateInvalid && { borderColor: C.red, color: C.red }]}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={C.muted}
              maxLength={10}
              autoCorrect={false}
            />
            <Pressable style={st.dayBtn} onPress={() => isValidDate(dateValue) && commitDate(addDays(dateValue, 1))} testID="date-next" accessibilityLabel="하루 뒤">
              <Text style={st.dayBtnText}>+1일</Text>
            </Pressable>
          </View>
          {dateInvalid && <Text style={st.fieldErr}>날짜는 YYYY-MM-DD 형식의 실제 날짜여야 해요</Text>}
          <View style={st.sumRow}>
            <View>
              <Text style={st.sumLabel}>완료 본세트</Text>
              <Text style={[st.sumNum, { color: C.green }]} testID="summary-sets">
                {summary.sets}
              </Text>
            </View>
            <View>
              <Text style={st.sumLabel}>볼륨</Text>
              <Text style={[st.sumNum, { color: C.orange }]} testID="summary-volume">
                {formatVolume(summary.volume)}
                <Text style={{ fontSize: 15, color: C.sub }}> kg</Text>
              </Text>
            </View>
          </View>
        </Card>

        {ed.notice && (
          <View style={st.notice} testID="notice">
            <Text style={{ color: C.warm, fontWeight: '700' }}>{ed.notice}</Text>
          </View>
        )}

        {d.exercises.length === 0 && (
          <Card>
            <Text style={{ color: C.sub, textAlign: 'center' }}>아직 종목이 없어요. 아래에서 종목을 추가하세요.</Text>
          </Card>
        )}

        {d.exercises.map((e, ei) => {
          let working = 0;
          return (
            <Card key={e.id} testID={`entry-${ei}`} style={{ paddingHorizontal: 10 }}>
              <View style={st.exHead}>
                <View style={{ flex: 1 }}>
                  <Text style={st.exName}>{e.exercise.name}</Text>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                    <Badge label={BODY_PART_LABEL[e.exercise.bodyPart]} />
                    <Badge label={LOAD_MODE_LABEL[e.exercise.loadMode]} />
                  </View>
                </View>
                <Pressable
                  onPress={async () => {
                    if (await confirm('종목 삭제', `${e.exercise.name}와 세트 ${e.sets.length}개를 삭제할까요?`, '삭제', true)) ed.removeExercise(e.id);
                  }}
                  hitSlop={8}
                  testID={`entry-${ei}-remove`}
                >
                  <Text style={{ color: C.muted, fontWeight: '700' }}>종목 삭제</Text>
                </Pressable>
              </View>
              <Text style={st.hint}>번호를 누르면 워밍업 · ✓로 완료</Text>
              {e.sets.map((s, si) => {
                if (!s.isWarmup) working += 1;
                const dr = ed.drafts[s.id] ?? { weight: String(s.weight), reps: String(s.reps) };
                return (
                  <SetRow
                    key={s.id}
                    testID={`set-${ei}-${si}`}
                    set={s}
                    label={String(working)}
                    weight={dr.weight}
                    reps={dr.reps}
                    weightError={parseWeight(dr.weight).error}
                    repsError={parseReps(dr.reps).error}
                    loadMode={e.exercise.loadMode}
                    onWeight={(v) => ed.changeField(s.id, 'weight', v)}
                    onReps={(v) => ed.changeField(s.id, 'reps', v)}
                    onToggleWarmup={() => ed.toggleWarmup(s.id)}
                    onToggleDone={() => ed.toggleDone(s.id)}
                    onDelete={() => ed.deleteSet(s.id)}
                  />
                );
              })}
              <Button title="＋ 세트 추가" variant="ghost" onPress={() => ed.addSet(e.id)} testID={`entry-${ei}-add-set`} />
            </Card>
          );
        })}

        <Button title="＋ 종목 추가" onPress={() => setPicker(true)} testID="add-exercise" />

        <View style={{ gap: 10, marginTop: 12 }}>
          {ed.isLive && <Button title="운동 종료" variant="primary" big onPress={onFinish} loading={finishing} testID="finish-workout" />}
          <Button title="운동 삭제" variant="danger" onPress={onDelete} testID="delete-workout" />
        </View>
      </ScrollView>

      {ed.timer && (
        <RestTimerBar
          remaining={ed.timer.remaining}
          done={ed.timer.done}
          onExtend={ed.extendTimer}
          onDismiss={ed.dismissTimer}
          bottomInset={insets.bottom}
        />
      )}

      <ExercisePicker
        visible={picker}
        repo={repo}
        onClose={() => setPicker(false)}
        onPick={(exId) => {
          setPicker(false);
          void ed.addExercise(exId);
        }}
      />
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 12, gap: 12 },
  errCard: { borderColor: C.red, backgroundColor: C.redDim },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  dateLabel: { color: C.muted, fontWeight: '700', width: 32 },
  dateInput: {
    flex: 1,
    minWidth: 0,
    width: '100%',
    height: 40,
    borderRadius: R.sm,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.bg,
    color: C.text,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dayBtn: { paddingHorizontal: 10, height: 40, justifyContent: 'center', borderRadius: R.sm, backgroundColor: C.cardHi },
  dayBtnText: { color: C.sub, fontWeight: '700' },
  fieldErr: { color: C.red, fontSize: 13, marginTop: 6, fontWeight: '600' },
  sumRow: { flexDirection: 'row', gap: 32, marginTop: 14 },
  sumLabel: { color: C.muted, fontSize: 12, fontWeight: '700' },
  sumNum: { fontSize: F.numXL, fontWeight: '900', fontVariant: ['tabular-nums'] },
  notice: { backgroundColor: C.warmDim, borderRadius: R.md, padding: 12 },
  exHead: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 6, marginBottom: 4 },
  exName: { color: C.text, fontSize: 19, fontWeight: '800' },
  hint: { color: C.muted, fontSize: 12, paddingHorizontal: 6, marginBottom: 4 },
});
