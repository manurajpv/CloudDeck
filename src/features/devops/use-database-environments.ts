'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Environment } from './types';

export function useDatabaseEnvironments(enabled: boolean) {
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string>();

  const reload = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const response = await fetch('/api/environments', {
        credentials: 'same-origin',
      });
      const payload = (await response.json()) as {
        environments?: Environment[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? 'Could not load environments');
      }
      setEnvironments(payload.environments ?? []);
      setError(undefined);
    } catch (cause) {
      setEnvironments([]);
      setError(
        cause instanceof Error ? cause.message : 'Could not load environments',
      );
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { environments, loading, error, reload };
}
