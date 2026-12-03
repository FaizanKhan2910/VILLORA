export type PoolState =
  | 'OPEN'
  | 'BIDDING'
  | 'AWARDED'
  | 'IN_DELIVERY'
  | 'SETTLED'
  | 'FAILED';

export interface PoolTier {
  from_qty: number;
  to_qty: number | null;
  price: number;
}

export interface PoolSummary {
  id: number;
  village: string;
  product: string;
  unit: string;
  state: PoolState;
  shop_price: number;
  total_qty: number;
  households: number;
  current_unit_price: number;
  next_tier_qty: number | null;
  next_tier_price: number | null;
  tiers: PoolTier[];
  closes_at?: string | null;
  expected_next_month_qty?: number | null;
}

export interface OrderView {
  id: string;
  product: string;
  qty: number;
  status: string;
  hold: number;
  charged: number;
  refunded: number;
  pickup_code?: string;
}

export interface PoolClient {
  getPoolForProduct(slug: string): Promise<PoolSummary | null>;
  listPools?(): Promise<PoolSummary[]>;
  getPoolById?(poolId: number): Promise<PoolSummary | null>;
  placeOrder(a: {
    poolId: number;
    memberRef: string;
    qty: number;
    limitPrice: number;
  }): Promise<{ ok: boolean; orderRef?: string; reason?: string }>;
  listMyOrders(memberRef: string): Promise<OrderView[]>;
  subscribe(poolId: number, cb: (p: PoolSummary) => void): () => void;
  commitBid(poolId: number, supplierId: number, hash: string): Promise<void>;
  revealBid(
    poolId: number,
    supplierId: number,
    bid: unknown,
    nonce: string
  ): Promise<{ valid: boolean }>;
}
