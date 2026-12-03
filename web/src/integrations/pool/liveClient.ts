import { ApiError, api, fetchPool, submitPoolOrder } from '../../lib/api';
import type { Pool } from '../../types/api';
import type { OrderView, PoolClient, PoolState, PoolSummary } from './types';

function mapState(raw: string): PoolState {
  const upper = raw.toUpperCase();
  if (
    upper === 'OPEN' ||
    upper === 'BIDDING' ||
    upper === 'AWARDED' ||
    upper === 'IN_DELIVERY' ||
    upper === 'SETTLED' ||
    upper === 'FAILED'
  ) {
    return upper;
  }
  return 'OPEN';
}

function toSummary(p: Pool): PoolSummary {
  return {
    id: p.id,
    village: p.village,
    product: p.product,
    unit: p.unit,
    state: mapState(p.state),
    shop_price: p.shop_price,
    total_qty: p.total_qty,
    households: p.households,
    current_unit_price: p.current_unit_price ?? p.shop_price,
    next_tier_qty: p.next_tier_qty,
    next_tier_price: p.next_tier_price,
    tiers: p.tiers,
    closes_at: p.closes_at ?? null,
  };
}

export const livePoolClient: PoolClient = {
  async getPoolForProduct(slug: string): Promise<PoolSummary | null> {
    const pools = await api<Pool[]>('/api/pools');
    const clean = slug.toLowerCase().replace(/-/g, ' ');
    const hit =
      pools.find((p) => p.product?.toLowerCase().includes(clean)) ?? pools[0] ?? null;
    return hit ? toSummary(hit) : null;
  },

  async listPools(): Promise<PoolSummary[]> {
    const pools = await api<Pool[]>('/api/pools');
    return pools.map(toSummary);
  },

  async getPoolById(poolId: number): Promise<PoolSummary | null> {
    try {
      const p = await fetchPool(poolId);
      return toSummary(p);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },

  async placeOrder({ poolId, memberRef, qty, limitPrice }) {
    const hhId = Number.parseInt(memberRef, 10);
    if (!Number.isFinite(hhId) || hhId <= 0) {
      return { ok: false, reason: 'Member household reference is not linked yet.' };
    }
    try {
      const res = await submitPoolOrder(poolId, {
        household_id: hhId,
        qty,
        limit_price: limitPrice,
      });
      return { ok: true, orderRef: res.order_id };
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : 'Order failed' };
    }
  },

  async listMyOrders(memberRef: string): Promise<OrderView[]> {
    const orders = await api<
      Array<{
        id: string;
        household_id: number;
        qty: number;
        hold: number;
        charged: number;
        refunded: number;
        status: string;
      }>
    >('/api/pools/1/orders');
    const hhId = Number.parseInt(memberRef, 10);
    return orders
      .filter((o) => o.household_id === hhId)
      .map((o) => ({
        id: o.id,
        product: 'Pool #1',
        qty: o.qty,
        status: o.status,
        hold: o.hold,
        charged: o.charged,
        refunded: o.refunded,
      }));
  },

  subscribe(poolId: number, cb: (p: PoolSummary) => void): () => void {
    let active = true;
    const poll = async () => {
      try {
        const p = await fetchPool(poolId);
        if (active) cb(toSummary(p));
      } catch {
        // Keep last-known snapshot across transient failures
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  },

  async commitBid(poolId: number, supplierId: number, hash: string): Promise<void> {
    await api(`/api/pools/${poolId}/bids/commit`, {
      method: 'POST',
      body: { supplier_id: supplierId, commit_hash: hash },
    });
  },

  async revealBid(
    poolId: number,
    supplierId: number,
    bid: unknown,
    nonce: string
  ): Promise<{ valid: boolean }> {
    return api<{ valid: boolean }>(`/api/pools/${poolId}/bids/reveal`, {
      method: 'POST',
      body: { supplier_id: supplierId, bid, nonce },
    });
  },
};
