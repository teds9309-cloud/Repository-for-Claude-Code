import { Stack } from 'expo-router';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { wrapExpoDatabase } from '../db/expoDb';
import { migrate } from '../db/schema';
import { RepoProvider } from '../state/RepoContext';
import { C } from '../ui/theme';

async function init(db: SQLiteDatabase) {
  await migrate(wrapExpoDatabase(db));
}

function Loading() {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={C.green} />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Suspense fallback={<Loading />}>
        <SQLiteProvider databaseName="setnote-graphite.db" onInit={init} useSuspense>
          <RepoProvider>
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: C.bg },
                headerTintColor: C.text,
                headerTitleStyle: { fontWeight: '800' },
                headerShadowVisible: false,
                contentStyle: { backgroundColor: C.bg },
                headerBackTitle: '뒤로',
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="start" options={{ title: '운동 시작' }} />
              <Stack.Screen name="workout/[id]" options={{ title: '운동' }} />
              <Stack.Screen name="settings" options={{ title: '설정 · 백업' }} />
            </Stack>
          </RepoProvider>
        </SQLiteProvider>
      </Suspense>
    </SafeAreaProvider>
  );
}
