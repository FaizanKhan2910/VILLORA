import { commitHash } from '../../lib/canon';
import type { OrderView, PoolClient, PoolSummary } from './types';

const MOCK_POOLS: PoolSummary[] = [
  {
    id: 1,
    village: 'Chinnapura',
    product: 'Cooking oil (sunflower)',
    unit: 'litre',
    state: 'BIDDING',
    shop_price: 150,
    total_qty: 256,
    households: 128,
    current_unit_price: 125,
    next_tier_qty: 300,
    next_tier_price: 121,
    closes_at: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
    expected_next_month_qty: 310,
    tiers: [
      { from_qty: 0, to_qty: 49, price: 146 },
      { from_qty: 50, to_qty: 149, price: 131 },
      { from_qty: 150, to_qty: 299, price: 125 },
      { from_qty: 300, to_qty: null, price: 121 },
    ],
  },
  {
    id: 2,
    village: 'Kolar Collective',
    product: 'Sona Masoori rice',
    unit: 'kg',
    state: 'BIDDING',
    shop_price: 62,
    total_qty: 420,
    households: 8,
    current_unit_price: 55,
    next_tier_qty: 500,
    next_tier_price: 52,
    closes_at: new Date(Date.now() + 18 * 60 * 60 * 1000).toISOString(),
    expected_next_month_qty: 520,
    tiers: [
      { from_qty: 0, to_qty: 99, price: 60 },
      { from_qty: 100, to_qty: 299, price: 57 },
      { from_qty: 300, to_qty: 499, price: 55 },
      { from_qty: 500, to_qty: null, price: 52 },
    ],
  },
  {
    id: 3,
    village: 'Chinnapura',
    product: 'Toor dal',
    unit: 'kg',
    state: 'AWARDED',
    shop_price: 160,
    total_qty: 180,
    households: 64,
    current_unit_price: 141,
    next_tier_qty: null,
    next_tier_price: null,
    closes_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    expected_next_month_qty: 210,
    tiers: [
      { from_qty: 0, to_qty: 49, price: 155 },
      { from_qty: 50, to_qty: 149, price: 146 },
      { from_qty: 150, to_qty: 299, price: 141 },
      { from_qty: 300, to_qty: null, price: 136 },
    ],
  },
];

const MOCK_ORDERS_BY_MEMBER: Record<string, OrderView[]> = {
  '1': [
    {
      id: 'ord-mock-1',
      product: 'Cooking oil (sunflower)',
      qty: 2,
      status: 'held',
      hold: 300,
      charged: 0,
      refunded: 0,
    },
  ],
};

const COMMITS = new Map<string, string>();
const REVEALS = new Map<string, { valid: boolean; bid: unknown }>();

function clonePool(p: PoolSummary): PoolSummary {
  return { ...p, tiers: p.tiers.map((t) => ({ ...t })) };
}

export function getMockPools(): PoolSummary[] {
  return MOCK_POOLS.map(clonePool);
}

export const mockPoolClient: PoolClient = {
  async getPoolForProduct(slug: string): Promise<PoolSummary | null> {
    const clean = slug.toLowerCase();
    const hit =
      MOCK_POOLS.find((p) => p.product.toLowerCase().includes(clean.replace(/-/g, ' '))) ??
      MOCK_POOLS[0] ??
      null;
    return hit ? clonePool(hit) : null;
  },

  async listPools(): Promise<PoolSummary[]> {
    return getMockPools();
  },

  async getPoolById(poolId: number): Promise<PoolSummary | null> {
    const hit = MOCK_POOLS.find((p) => p.id === poolId);
    return hit ? clonePool(hit) : null;
  },

  async placeOrder({ poolId, memberRef, qty, limitPrice }) {
    const pool = MOCK_POOLS.find((p) => p.id === poolId);
    if (!pool) return { ok: false, reason: 'Pool not found' };
    if (pool.state !== 'OPEN') return { ok: false, reason: 'Pool is no longer open for orders' };
    const existing = MOCK_ORDERS_BY_MEMBER[memberRef] ?? [];
    const orderRef = `mock-ord-${Date.now()}`;
    MOCK_ORDERS_BY_MEMBER[memberRef] = [
      ...existing,
      {
        id: orderRef,
        product: pool.product,
        qty,
        status: 'held',
        hold: Number((qty * limitPrice).toFixed(2)),
        charged: 0,
        refunded: 0,
      },
    ];
    pool.total_qty = Number((pool.total_qty + qty).toFixed(2));
    pool.households += 1;
    return { ok: true, orderRef };
  },

  async listMyOrders(memberRef: string): Promise<OrderView[]> {
    return [...(MOCK_ORDERS_BY_MEMBER[memberRef] ?? [])];
  },

  subscribe(poolId: number, cb: (p: PoolSummary) => void): () => void {
    const hit = MOCK_POOLS.find((p) => p.id === poolId);
    if (hit) cb(clonePool(hit));
    const timer = window.setInterval(() => {
      const latest = MOCK_POOLS.find((p) => p.id === poolId);
      if (latest) cb(clonePool(latest));
    }, 2000);
    return () => window.clearInterval(timer);
  },

  async commitBid(poolId: number, supplierId: number, hash: string): Promise<void> {
    const key = `${poolId}:${supplierId}`;
    if (COMMITS.has(key)) {
      throw new Error('You have already sealed a bid for this pool.');
    }
    COMMITS.set(key, hash);
  },

  async revealBid(
    poolId: number,
    supplierId: number,
    bid: unknown,
    nonce: string
  ): Promise<{ valid: boolean }> {
    const key = `${poolId}:${supplierId}`;
    const committed = COMMITS.get(key);
    if (!committed) {
      throw new Error('No sealed commitment found for this pool.');
    }
    const actual = await commitHash(bid, nonce);
    const valid = actual === committed;
    if (valid) {
      REVEALS.set(key, { valid: true, bid });
    }
    return { valid };
  },
};
