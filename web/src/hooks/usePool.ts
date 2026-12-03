import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, fetchPool } from '../lib/api';
import type { Pool } from '../types/api';

export interface UsePoolResult {
  pool: Pool | null;
  loading: boolean;
  error: ApiError | null;
  isLive: boolean;
  lastUpdatedAt: number | null;
  refresh: () => Promise<Pool | null>;
}

/**
 * Polls `/api/pools/${poolId}` on a steady interval while preserving the last
 * known good pool snapshot across transient network/server hiccups so the UI
 * never flickers blank during a live village demo.
 */
export function usePool(poolId: number, intervalMs = 2000): UsePoolResult {
  const [pool, setPool] = useState<Pool | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const activePoolIdRef = useRef(poolId);
  activePoolIdRef.current = poolId;

  const loadPool = useCallback(
    async (force = false): Promise<Pool | null> => {
      if (!Number.isFinite(poolId) || poolId <= 0) {
        setLoading(false);
        setError(new ApiError('Invalid pool ID', 400));
        return null;
      }

      if (inFlightRef.current && !force) {
        return null;
      }

      inFlightRef.current = true;
      const targetId = poolId;

      try {
        const fresh = await fetchPool(targetId);
        if (mountedRef.current && activePoolIdRef.current === targetId) {
          setPool(fresh);
          setError(null);
          setLoading(false);
          setLastUpdatedAt(Date.now());
        }
        return fresh;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return null;
        }
        const apiErr =
          err instanceof ApiError
            ? err
            : new ApiError(err instanceof Error ? err.message : 'Failed to load pool', 0);

        if (mountedRef.current && activePoolIdRef.current === targetId) {
          // Intentionally keep previous `pool` state intact so transient hiccups never blank the screen
          setError(apiErr);
          setLoading(false);
        }
        return null;
      } finally {
        inFlightRef.current = false;
      }
    },
    [poolId]
  );

  useEffect(() => {
    mountedRef.current = true;
    setLoading((prev) => (pool === null ? true : prev));
    void loadPool(true);

    if (intervalMs <= 0) {
      return () => {
        mountedRef.current = false;
      };
    }

    const timer = window.setInterval(() => {
      void loadPool(false);
    }, intervalMs);

    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poolId, intervalMs, loadPool]);

  const refresh = useCallback(() => loadPool(true), [loadPool]);

  return {
    pool,
    loading,
    error,
    isLive: pool !== null && error === null,
    lastUpdatedAt,
    refresh,
  };
}
