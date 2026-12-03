import { api } from './api';
import type { DashboardState } from './onboardingApi';

export interface CatalogCategory {
  name: string;
  count: number;
}

export interface CatalogBrandOption {
  product_id: string | number;
  brand: string;
  unit: string;
  shop_price: number;
  description?: string | null;
  images?: string[];
  active_pool_id: string | number | null;
  active_pool_state: string | null;
}

export interface CatalogProduct {
  product_key: string;
  name_en: string;
  name_kn?: string | null;
  category: string;
  unit: string;
  images: string[];
  starting_price: number;
  active_pools_count: number;
  brands: CatalogBrandOption[];
}

export interface CatalogProductsResponse {
  products: CatalogProduct[];
  cluster_id: string | number | null;
  cluster_name: string | null;
  village_name: string | null;
}

export interface CatalogProductDetailResponse {
  product_key: string;
  name_en: string;
  name_kn?: string | null;
  category: string;
  unit: string;
  images: string[];
  brands: CatalogBrandOption[];
}

export interface MatchPoolResponse {
  pool_id: number | string;
  created: boolean;
  state: string;
  can_participate: boolean;
  participation_state: DashboardState;
}

export interface OrderLineContract {
  id: string;
  pool_id: number | string;
  household_id: number | string;
  qty: number;
  limit_price: number;
  hold_amount: number;
  status: string;
}

export interface PaymentContract {
  id: string;
  order_line_id: string;
  hold_amount: number;
  charged_amount: number;
  refunded_amount: number;
  status: 'held' | 'charged' | 'released' | 'refunded';
}

export interface MyPoolOrderResponse {
  dashboard_state: DashboardState;
  can_participate: boolean;
  cluster_id: string | number | null;
  participation: {
    order: OrderLineContract;
    payment: PaymentContract | null;
    charged_amount: number;
    refunded_amount: number;
  } | null;
}

export interface JoinPoolResponse {
  ok: boolean;
  idempotent_replay?: boolean;
  order_id: string;
  payment_id: string | null;
  hold_amount: number;
  order: OrderLineContract;
  payment: PaymentContract | null;
}

export async function fetchCatalogCategories(signal?: AbortSignal): Promise<CatalogCategory[]> {
  const data = await api<{ categories: CatalogCategory[] }>('/api/catalog/categories', { signal });
  return data.categories ?? [];
}

export async function fetchCatalogProducts(
  params: { category?: string; q?: string } = {},
  signal?: AbortSignal
): Promise<CatalogProductsResponse> {
  const qs = new URLSearchParams();
  if (params.category && params.category !== 'All') qs.set('category', params.category);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return api<CatalogProductsResponse>(`/api/catalog/products${suffix}`, { signal });
}

export async function fetchCatalogProductDetail(
  productKey: string,
  signal?: AbortSignal
): Promise<CatalogProductDetailResponse> {
  return api<CatalogProductDetailResponse>(`/api/catalog/products/${encodeURIComponent(productKey)}`, {
    signal,
  });
}

export async function matchBrandPool(input: {
  product_id: string | number;
  brand: string;
}): Promise<MatchPoolResponse> {
  return api<MatchPoolResponse>('/api/pools/match', {
    method: 'POST',
    body: input,
  });
}

export async function fetchMyPoolOrder(
  poolId: string | number,
  signal?: AbortSignal
): Promise<MyPoolOrderResponse> {
  return api<MyPoolOrderResponse>(`/api/pools/${poolId}/my-order`, { signal });
}

export async function joinPoolAuthenticated(
  poolId: string | number,
  input: { qty: number; limit_price?: number; idempotency_key?: string }
): Promise<JoinPoolResponse> {
  return api<JoinPoolResponse>(`/api/pools/${poolId}/join`, {
    method: 'POST',
    headers: input.idempotency_key ? { 'Idempotency-Key': input.idempotency_key } : undefined,
    body: {
      qty: input.qty,
      limit_price: input.limit_price,
      idempotency_key: input.idempotency_key,
    },
  });
}

export async function pingPoolPresence(
  poolId: string | number,
  viewerId: string
): Promise<{ active_viewers: number }> {
  return api<{ active_viewers: number }>(`/api/pools/${poolId}/presence`, {
    method: 'POST',
    body: { viewer_id: viewerId },
  });
}

export async function leavePoolPresence(
  poolId: string | number,
  viewerId: string
): Promise<void> {
  try {
    await api(`/api/pools/${poolId}/presence?viewer_id=${encodeURIComponent(viewerId)}`, {
      method: 'DELETE',
    });
  } catch {
    // Best-effort cleanup on unmount
  }
}
