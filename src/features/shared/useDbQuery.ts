import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

import { subscribeDataChanged, type DataTopic } from '@/db/repositories';

export interface QueryState<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  reload: () => void;
}

/**
 * Runs `query` and re-runs it whenever a repository reports a change on one of `topics`
 * (all topics when omitted). Keeps the previous data while refreshing, so lists don't flash.
 */
export function useDbQuery<T>(
  query: (db: SQLiteDatabase) => Promise<T>,
  deps: DependencyList,
  topics?: readonly DataTopic[],
): QueryState<T> {
  const db = useSQLiteContext();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const run = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const q = useCallback(query, deps);

  const load = useCallback(() => {
    const id = ++run.current;
    setLoading(true);
    q(db)
      .then((d) => {
        if (id !== run.current) return;
        setData(d);
        setError(undefined);
      })
      .catch((e: unknown) => {
        if (id !== run.current) return;
        setError(e instanceof Error ? e : new Error(String(e)));
      })
      .finally(() => {
        if (id === run.current) setLoading(false);
      });
  }, [db, q]);

  useEffect(() => {
    load();
    return subscribeDataChanged((changed) => {
      if (!topics || topics.some((t) => changed.has(t))) load();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, topics?.join('|')]);

  return { data, error, loading: loading && data === undefined, reload: load };
}
