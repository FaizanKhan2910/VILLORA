export type PoolState = 'OPEN' | 'BIDDING' | 'AWARDING' | 'AWARDED' | 'FAILED';

export interface PoolTier {
  from_qty: number;
  to_qty: number | null;
  price: number;
}

export interface Pool {
  id: number;
  village: string;
  product_id?: number;
  product: string;
  product_kn?: string | null;
  unit: string;
  state: PoolState;
  shop_price: number;
  total_qty: number;
  households: number;
  order_count?: number;
  current_unit_price: number | null;
  next_tier_qty: number | null;
  next_tier_price: number | null;
  tiers: PoolTier[];
}

export interface PlaceOrderInput {
  household_id: number;
  qty: number;
  limit_price?: number;
}

export interface PlaceOrderResponse extends Pool {
  order_id?: string;
}

export interface Household {
  id: number;
  village: string;
  name: string;
  phone?: string;
  shg_code?: string;
  status?: string;
}

const KNOWN_STATES: ReadonlySet<string> = new Set([
  'OPEN',
  'BIDDING',
  'AWARDING',
  'AWARDED',
  'FAILED',
]);

export function normalizePoolState(raw: unknown): PoolState {
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase();
    if (KNOWN_STATES.has(upper)) {
      return upper as PoolState;
    }
  }
  return 'OPEN';
}

export function normalizePool<T extends Pool>(raw: T): T {
  const tiers = Array.isArray(raw.tiers)
    ? [...raw.tiers].sort((a, b) => a.from_qty - b.from_qty)
    : [];

  return {
    ...raw,
    state: normalizePoolState(raw.state),
    total_qty: typeof raw.total_qty === 'number' && Number.isFinite(raw.total_qty) ? raw.total_qty : 0,
    households: typeof raw.households === 'number' && Number.isFinite(raw.households) ? raw.households : 0,
    tiers,
  };
}
