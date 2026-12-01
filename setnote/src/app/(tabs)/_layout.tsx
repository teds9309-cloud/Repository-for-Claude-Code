import { Link, Tabs } from 'expo-router';
import { type ColorValue, Pressable, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { C } from '../../ui/theme';

function HomeIcon({ color }: { color: ColorValue }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      <Path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
    </Svg>
  );
}
function LogIcon({ color }: { color: ColorValue }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      <Rect x={4} y={3} width={16} height={18} rx={2} fill="none" stroke={color} strokeWidth={2} />
      <Path d="M8 8h8M8 12h8M8 16h5" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}
function TrendIcon({ color }: { color: ColorValue }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      <Path d="M4 20V10M10 20V6M16 20v-8" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
      <Path d="M3 9l6-4 6 5 6-5" fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      <Circle cx={21} cy={5} r={1.5} fill={color} />
    </Svg>
  );
}

function SettingsButton() {
  return (
    <Link href="/settings" asChild>
      <Pressable hitSlop={10} style={{ paddingHorizontal: 16 }} accessibilityRole="button" accessibilityLabel="설정" testID="open-settings">
        <Text style={{ color: C.sub, fontSize: 15, fontWeight: '700' }}>설정</Text>
      </Pressable>
    </Link>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: C.bg },
        headerTintColor: C.text,
        headerTitleStyle: { fontWeight: '800', fontSize: 20 },
        headerShadowVisible: false,
        headerRight: () => <SettingsButton />,
        tabBarStyle: { backgroundColor: '#181A1E', borderTopColor: C.border, height: 66 + insets.bottom, paddingTop: 4, paddingBottom: insets.bottom + 4 },
        tabBarActiveTintColor: C.green,
        tabBarInactiveTintColor: C.muted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: '홈', headerTitle: 'SetNote', tabBarIcon: HomeIcon }} />
      <Tabs.Screen name="history" options={{ title: '기록', tabBarIcon: LogIcon }} />
      <Tabs.Screen name="trends" options={{ title: '추세', tabBarIcon: TrendIcon }} />
    </Tabs>
  );
}
