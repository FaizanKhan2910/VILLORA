export type PoolLanguage = 'en' | 'kn';

export type PoolState = 'OPEN' | 'BIDDING' | 'AWARDED' | 'CLOSED';

export type MaterialType = 'cooking_oil' | 'shampoo' | 'rice' | 'wheat' | 'milk';

/**
 * Agreed backend/frontend Pool API contract.
 * Field names must remain unchanged for Full-stack A integration.
 */
export interface PoolContract {
  id: number | string;
  product_id: string;
  cluster_id: string;
  state: PoolState;
  opens_at: string;
  closes_at: string;
  total_qty: number;
  households: number;
  shop_price: number;
  current_unit_price: number;
  next_tier_qty: number | null;
  next_tier_price: number | null;
}

export interface PriceTier {
  minQty: number;
  price: number;
  label: {
    en: string;
    kn: string;
  };
}

export interface PoolProductConfig {
  id: MaterialType;
  product_id: string;
  material: MaterialType;
  name: {
    en: string;
    kn: string;
  };
  shortName: {
    en: string;
    kn: string;
  };
  description: {
    en: string;
    kn: string;
  };
  category: {
    en: string;
    kn: string;
  };
  unit: {
    en: string;
    kn: string;
  };
  image: string;
  shop_price: number;
  target_qty: number;
  initial_qty: number;
  initial_households: number;
  tiers: PriceTier[];
}

export interface PoolActivityItem {
  id: string;
  type: 'joined' | 'increased' | 'milestone';
  householdName: {
    en: string;
    kn: string;
  };
  qtyDelta?: number;
  unitLabel?: {
    en: string;
    kn: string;
  };
  milestonePrice?: number;
  timeAgo: {
    en: string;
    kn: string;
  };
}
