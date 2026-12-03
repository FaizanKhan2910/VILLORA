export type PoolState =
  | 'OPEN'
  | 'TARGET_REACHED'
  | 'EXTENDED'
  | 'AWAITING_SUPPLIER'
  | 'CONFIRMED'
  | 'BIDDING'
  | 'REVEAL'
  | 'AWARDING'
  | 'AWARDED'
  | 'IN_DELIVERY'
  | 'COMPLETED'
  | 'SETTLED'
  | 'CANCELLED'
  | 'FAILED';

export interface PoolTier {
  from_qty: number;
  to_qty: number | null;
  price: number;
}

export interface PoolActivityRecord {
  id: string;
  type: string;
  household_name: string;
  qty: number;
  unit: string;
  created_at?: number | null;
}

export interface PoolAwardInfo {
  supplier_id: number | string;
  supplier: string;
  unit_price: number;
  delivery_fee: number;
  effective: number;
  total: number;
}

export interface Pool {
  id: number;
  village: string;
  cluster_id?: number | string | null;
  product_id?: number;
  product: string;
  product_kn?: string | null;
  description?: string | null;
  description_kn?: string | null;
  instructions?: string | null;
  brand?: string | null;
  category?: string | null;
  images?: string[];
  unit: string;
  state: PoolState;
  opens_at?: string | null;
  closes_at?: string | null;
  minimum_demand?: number;
  maximum_demand?: number | null;
  target_qty?: number;
  shop_price: number;
  total_qty: number;
  households: number;
  order_count?: number;
  current_unit_price: number | null;
  next_tier_qty: number | null;
  next_tier_price: number | null;
  remaining_to_next_tier?: number | null;
  tiers: PoolTier[];
  award?: PoolAwardInfo | null;
  recent_activities?: PoolActivityRecord[];
  active_viewers?: number;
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
  'REVEAL',
  'AWARDING',
  'AWARDED',
  'IN_DELIVERY',
  'SETTLED',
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
