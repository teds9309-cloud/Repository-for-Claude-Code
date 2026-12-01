import { memo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { LoadMode, WorkoutSet } from '../domain/types';
import { C, F, R } from './theme';

interface Props {
  set: WorkoutSet;
  label: string;
  weight: string;
  reps: string;
  weightError: string | null;
  repsError: string | null;
  loadMode: LoadMode;
  onWeight: (v: string) => void;
  onReps: (v: string) => void;
  onToggleWarmup: () => void;
  onToggleDone: () => void;
  onDelete: () => void;
  testID?: string;
}

const WEIGHT_HINT: Record<LoadMode, string> = { total: 'kg', per_side: 'kg/쪽', bodyweight: '+kg' };

function SetRowBase(p: Props) {
  const err = p.weightError ?? p.repsError;
  const repsZero = !p.repsError && (p.reps.trim() === '' || Number(p.reps) === 0);
  return (
    <View testID={p.testID}>
      <View style={[st.row, p.set.isDone && st.rowDone]}>
        <Pressable
          onPress={p.onToggleWarmup}
          accessibilityRole="button"
          accessibilityLabel={p.set.isWarmup ? '워밍업 해제' : '워밍업으로 표시'}
          testID={p.testID ? `${p.testID}-warmup` : undefined}
          style={[st.idx, p.set.isWarmup && st.idxWarm]}
        >
          <Text style={[st.idxText, p.set.isWarmup && { color: C.warm }]}>{p.set.isWarmup ? 'W' : p.label}</Text>
        </Pressable>
        <View style={[st.field, p.weightError ? st.fieldErr : null]}>
          <TextInput
            testID={p.testID ? `${p.testID}-weight` : undefined}
            accessibilityLabel="중량"
            value={p.weight}
            onChangeText={p.onWeight}
            placeholder="0"
            placeholderTextColor={C.muted}
            keyboardType="decimal-pad"
            selectTextOnFocus
            style={[st.input, p.weightError ? { color: C.red } : null]}
          />
          <Text style={st.unit}>{WEIGHT_HINT[p.loadMode]}</Text>
        </View>
        <Text style={st.times}>×</Text>
        <View style={[st.field, st.fieldReps, p.repsError ? st.fieldErr : null]}>
          <TextInput
            testID={p.testID ? `${p.testID}-reps` : undefined}
            accessibilityLabel="반복 수"
            value={p.reps}
            onChangeText={p.onReps}
            placeholder="0"
            placeholderTextColor={C.muted}
            keyboardType="number-pad"
            selectTextOnFocus
            style={[st.input, p.repsError ? { color: C.red } : null]}
          />
          <Text style={st.unit}>회</Text>
        </View>
        <Pressable
          onPress={p.onToggleDone}
          testID={p.testID ? `${p.testID}-done` : undefined}
          accessibilityRole="checkbox"
          accessibilityLabel={p.set.isDone ? '완료 취소' : '세트 완료'}
          accessibilityState={{ checked: p.set.isDone }}
          aria-checked={p.set.isDone}
          style={[st.check, p.set.isDone && st.checkOn, !p.set.isDone && (err || repsZero) ? st.checkBlocked : null]}
        >
          <Text style={[st.checkText, p.set.isDone && { color: C.onPrimary }]}>✓</Text>
        </Pressable>
        <Pressable
          onPress={p.onDelete}
          testID={p.testID ? `${p.testID}-delete` : undefined}
          accessibilityRole="button"
          accessibilityLabel="세트 삭제"
          hitSlop={8}
          style={st.del}
        >
          <Text style={st.delText}>✕</Text>
        </Pressable>
      </View>
      {err ? (
        <Text style={st.err} testID={p.testID ? `${p.testID}-error` : undefined}>
          {err}
        </Text>
      ) : null}
    </View>
  );
}

export const SetRow = memo(SetRowBase);

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, paddingHorizontal: 6, borderRadius: R.md },
  rowDone: { backgroundColor: C.greenDim },
  idx: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: C.cardHi,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.border,
  },
  idxWarm: { backgroundColor: C.warmDim, borderColor: C.warm },
  idxText: { color: C.sub, fontWeight: '800', fontSize: 15 },
  field: {
    flex: 1.25,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.bg,
    borderRadius: R.sm,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 8,
    height: 48,
  },
  fieldReps: { flex: 1 },
  fieldErr: { borderColor: C.red, backgroundColor: C.redDim },
  input: {
    flex: 1,
    minWidth: 0,
    color: C.text,
    fontSize: F.numM + 2,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    paddingVertical: 0,
  },
  unit: { color: C.muted, fontSize: 12, marginLeft: 4, fontWeight: '600' },
  times: { color: C.muted, fontSize: 16 },
  check: {
    width: 48,
    height: 48,
    borderRadius: R.md,
    borderWidth: 2,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.cardHi,
  },
  checkOn: { backgroundColor: C.green, borderColor: C.green },
  checkBlocked: { opacity: 0.45 },
  checkText: { color: C.sub, fontSize: 22, fontWeight: '900' },
  del: { width: 24, alignItems: 'center' },
  delText: { color: C.muted, fontSize: 16 },
  err: { color: C.red, fontSize: 13, fontWeight: '600', marginLeft: 48, marginBottom: 4 },
});
