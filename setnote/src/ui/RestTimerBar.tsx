import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { formatClock } from '../domain/restTimer';
import { C, R } from './theme';

export function RestTimerBar({
  remaining,
  done,
  onExtend,
  onDismiss,
  bottomInset = 0,
}: {
  remaining: number;
  done: boolean;
  onExtend: () => void;
  onDismiss: () => void;
  bottomInset?: number;
}) {
  const wasDone = useRef(done);
  useEffect(() => {
    if (done && !wasDone.current) Vibration.vibrate(400);
    wasDone.current = done;
  }, [done]);

  return (
    <View style={[st.wrap, { paddingBottom: 12 + bottomInset }, done && st.wrapDone]} testID="rest-timer">
      <View style={{ flex: 1 }}>
        <Text style={st.label}>{done ? '휴식 완료' : '휴식'}</Text>
        <Text style={[st.clock, done && { color: C.green }]} testID="rest-timer-clock">
          {done ? '다음 세트!' : formatClock(remaining)}
        </Text>
      </View>
      <Pressable onPress={onExtend} style={st.btn} testID="rest-timer-extend" accessibilityRole="button" accessibilityLabel="30초 추가">
        <Text style={st.btnText}>+30초</Text>
      </Pressable>
      <Pressable onPress={onDismiss} style={[st.btn, st.btnGhost]} testID="rest-timer-close" accessibilityRole="button" accessibilityLabel="타이머 닫기">
        <Text style={[st.btnText, { color: C.sub }]}>닫기</Text>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: '#23272C',
    borderTopWidth: 1,
    borderTopColor: C.border,
  },
  wrapDone: { backgroundColor: '#1B2E22', borderTopColor: C.green },
  label: { color: C.sub, fontSize: 13, fontWeight: '700' },
  clock: { color: C.text, fontSize: 36, fontWeight: '900', fontVariant: ['tabular-nums'] },
  btn: { paddingHorizontal: 16, height: 48, borderRadius: R.md, backgroundColor: C.cardHi, justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  btnGhost: { backgroundColor: 'transparent' },
  btnText: { color: C.text, fontSize: 16, fontWeight: '800' },
});
