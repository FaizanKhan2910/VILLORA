import { livePoolClient } from './liveClient';
import { mockPoolClient } from './mockClient';
import type { PoolClient } from './types';

export type { OrderView, PoolClient, PoolState, PoolSummary, PoolTier } from './types';
export { getMockPools, mockPoolClient } from './mockClient';
export { livePoolClient } from './liveClient';

export function getPoolMode(): 'mock' | 'live' {
  const mode = (import.meta.env.VITE_POOL_MODE as string | undefined)?.toLowerCase().trim();
  return mode === 'live' ? 'live' : 'mock';
}

export const poolClient: PoolClient =
  getPoolMode() === 'live' ? livePoolClient : mockPoolClient;
