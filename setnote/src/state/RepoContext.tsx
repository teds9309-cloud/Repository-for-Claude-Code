import { useSQLiteContext } from 'expo-sqlite';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { wrapExpoDatabase } from '../db/expoDb';
import { createRepo, type Repo } from '../db/repo';

interface Ctx {
  repo: Repo;
  /** 데이터가 바뀔 때마다 증가 → 화면이 다시 읽는다 */
  version: number;
  bump: () => void;
}

const RepoCtx = createContext<Ctx | null>(null);

export function RepoProvider({ children }: { children: ReactNode }) {
  const sqlite = useSQLiteContext();
  const repo = useMemo(() => createRepo(wrapExpoDatabase(sqlite)), [sqlite]);
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const value = useMemo(() => ({ repo, version, bump }), [repo, version, bump]);
  return <RepoCtx.Provider value={value}>{children}</RepoCtx.Provider>;
}

export function useRepo(): Ctx {
  const c = useContext(RepoCtx);
  if (!c) throw new Error('RepoProvider 없음');
  return c;
}
