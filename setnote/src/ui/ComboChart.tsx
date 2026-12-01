import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { formatCompact } from '../domain/volume';
import { C } from './theme';

const FONT = Platform.OS === 'web' ? 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' : undefined;

function niceMax(v: number, minimum: number): number {
  const m = Math.max(v, minimum);
  const pow = Math.pow(10, Math.floor(Math.log10(m)));
  for (const k of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
    if (k * pow >= m) return k * pow;
  }
  return 10 * pow;
}

/** 세트 축은 4등분했을 때 정수가 되게 */
function niceIntMax(v: number): number {
  const m = Math.max(4, Math.ceil(v));
  return Math.ceil(m / 4) * 4;
}

export interface ComboChartProps {
  labels: string[];
  bars: number[];
  line: number[];
  /** 진행 중(미완료) 기간 인덱스: 흐리게 표시 */
  inProgressIndex?: number | null;
  height?: number;
  testID?: string;
}

/**
 * 본세트 수 = 녹색 막대(왼쪽 축, 세트), 볼륨 = 주황색 선(오른쪽 축, kg)
 */
export function ComboChart({ labels, bars, line, inProgressIndex = null, height = 210, testID }: ComboChartProps) {
  const [width, setWidth] = useState(0);
  const padL = 34;
  const padR = 44;
  const padT = 22;
  const padB = 28;
  const plotW = Math.max(0, width - padL - padR);
  const plotH = height - padT - padB;
  const maxBar = niceIntMax(Math.max(0, ...bars));
  const maxLine = niceMax(Math.max(0, ...line), 1000);
  const n = labels.length;
  const slot = n > 0 ? plotW / n : 0;
  const barW = Math.min(28, slot * 0.5);
  const x = (i: number) => padL + slot * i + slot / 2;
  const yBar = (v: number) => padT + plotH - (v / maxBar) * plotH;
  const yLine = (v: number) => padT + plotH - (v / maxLine) * plotH;
  const ticks = [0, 1, 2, 3, 4];
  const path = line.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${yLine(v).toFixed(1)}`).join(' ');
  const empty = bars.every((b) => b === 0) && line.every((l) => l === 0);

  return (
    <View testID={testID}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: C.green }} />
          <Text style={{ color: C.sub, fontSize: 12, fontWeight: '600' }}>본세트 (세트)</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 14, height: 3, borderRadius: 2, backgroundColor: C.orange }} />
          <Text style={{ color: C.sub, fontSize: 12, fontWeight: '600' }}>볼륨 (kg)</Text>
        </View>
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height}>
            {/* 축 단위 */}
            <SvgText fontFamily={FONT} x={padL - 6} y={12} fill={C.green} fontSize={10} fontWeight="700" textAnchor="end">
              세트
            </SvgText>
            <SvgText fontFamily={FONT} x={width - padR + 6} y={12} fill={C.orange} fontSize={10} fontWeight="700" textAnchor="start">
              kg
            </SvgText>
            {ticks.map((t) => {
              const y = padT + plotH - (t / 4) * plotH;
              return (
                <G key={t}>
                  <Line x1={padL} x2={width - padR} y1={y} y2={y} stroke={C.border} strokeWidth={1} strokeDasharray={t === 0 ? undefined : '3,4'} />
                  <SvgText fontFamily={FONT} x={padL - 6} y={y + 4} fill={C.green} fontSize={10} textAnchor="end">
                    {String((maxBar * t) / 4)}
                  </SvgText>
                  <SvgText fontFamily={FONT} x={width - padR + 6} y={y + 4} fill={C.orange} fontSize={10} textAnchor="start">
                    {formatCompact((maxLine * t) / 4)}
                  </SvgText>
                </G>
              );
            })}
            {bars.map((v, i) => {
              const top = yBar(v);
              const h = padT + plotH - top;
              const dim = inProgressIndex === i;
              return (
                <G key={`b${i}`}>
                  {h > 0 && (
                    <Rect
                      x={x(i) - barW / 2}
                      y={top}
                      width={barW}
                      height={h}
                      rx={4}
                      fill={C.green}
                      opacity={dim ? 0.45 : 0.9}
                      stroke={dim ? C.green : undefined}
                      strokeDasharray={dim ? '3,3' : undefined}
                    />
                  )}
                  {v > 0 && (
                    <SvgText fontFamily={FONT} x={x(i)} y={top - 4} fill={C.text} fontSize={11} fontWeight="700" textAnchor="middle">
                      {String(v)}
                    </SvgText>
                  )}
                  <SvgText fontFamily={FONT} x={x(i)} y={height - 8} fill={dim ? C.muted : C.sub} fontSize={11} fontWeight="600" textAnchor="middle">
                    {labels[i]}
                  </SvgText>
                </G>
              );
            })}
            {n > 1 && <Path d={path} stroke={C.orange} strokeWidth={2.5} fill="none" strokeLinejoin="round" />}
            {line.map((v, i) => (
              <Circle key={`c${i}`} cx={x(i)} cy={yLine(v)} r={3.5} fill={C.bg} stroke={C.orange} strokeWidth={2} />
            ))}
          </Svg>
        )}
        {empty && width > 0 && (
          <View
            pointerEvents="none"
            style={{ position: 'absolute', left: padL, right: padR, top: padT + plotH / 2 - 14, alignItems: 'center' }}
          >
            <Text style={{ color: C.muted, fontSize: 13, backgroundColor: C.card, paddingHorizontal: 8 }}>
              아직 집계된 본세트가 없어요
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}
