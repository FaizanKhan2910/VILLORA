import { api } from './api';
import type { SupplierProfile } from './supplierApi';

export interface FarmerProduceItem {
  id: string | number;
  supplier_id: string | number;
  name: string;
  name_kn?: string | null;
  category: string;
  unit: string;
  selling_price: number;
  available_stock: number;
  reserved_stock: number;
  min_order_qty: number;
  description?: string | null;
  images: string[];
  harvest_date?: string | null;
  expected_availability_date?: string | null;
  availability_status: 'AVAILABLE' | 'PAUSED' | 'UNAVAILABLE' | string;
  farm_location?: string | null;
  delivery_available: boolean;
  delivery_fee: number;
  is_active: boolean;
  out_of_stock: boolean;
  farmer_name?: string;
  farm_name?: string;
  farmer_village?: string;
  farmer_district?: string;
  farmer_verification_status?: string;
  farmer_is_verified?: boolean;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface FarmerDashboardMetrics {
  total_listings: number;
  active_listings: number;
  available_quantity: number;
  total_orders: number;
  pending_orders: number;
  confirmed_orders: number;
  completed_orders: number;
  sold_quantity: number;
  revenue: number;
}

export interface DirectFarmerOrder {
  id: string | number;
  order_type: string;
  order_number: string;
  produce_id: string | number;
  produce_name: string;
  category?: string;
  unit: string;
  qty: number;
  unit_price: number;
  total_amount: number;
  farmer_supplier_id: string | number;
  farmer_name?: string;
  farmer_village?: string;
  buyer_user_id: string | number;
  buyer_name?: string;
  buyer_village?: string;
  fulfilment_mode: 'PICKUP' | 'DELIVERY' | string;
  delivery_address?: string | null;
  notes?: string | null;
  status: string;
  payment_status: string;
  rejection_reason?: string | null;
  created_at?: string | null;
  confirmed_at?: string | null;
  completed_at?: string | null;
}

export interface FarmerEarningsResponse {
  summary: {
    completed_revenue: number;
    pending_order_value: number;
    completed_orders_count: number;
  };
  completed_orders: DirectFarmerOrder[];
}

export async function fetchFarmerCategories(): Promise<{ categories: string[]; units: string[] }> {
  return api('/api/farmer/categories');
}

export async function fetchFarmerDashboard(): Promise<{ farmer: SupplierProfile; metrics: FarmerDashboardMetrics }> {
  return api('/api/farmer/dashboard');
}

export async function fetchFarmerProduce(params?: {
  q?: string;
  category?: string;
  status?: string;
}): Promise<{ items: FarmerProduceItem[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.category && params.category !== 'all') qs.set('category', params.category);
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
  const query = qs.toString();
  return api(`/api/farmer/produce${query ? `?${query}` : ''}`);
}

export async function createFarmerProduce(payload: {
  name: string;
  name_kn?: string;
  category: string;
  unit: string;
  selling_price: number;
  available_stock: number;
  description?: string;
  images?: string[];
  harvest_date?: string;
  expected_availability_date?: string;
  availability_status?: string;
  farm_location?: string;
  delivery_available?: boolean;
  delivery_fee?: number;
}): Promise<{ ok: boolean; produce: FarmerProduceItem }> {
  return api('/api/farmer/produce', { method: 'POST', body: payload });
}

export async function updateFarmerProduce(
  produceId: string | number,
  updates: Partial<{
    name: string;
    name_kn: string;
    category: string;
    unit: string;
    selling_price: number;
    available_stock: number;
    description: string;
    images: string[];
    harvest_date: string;
    expected_availability_date: string;
    availability_status: string;
    farm_location: string;
    delivery_available: boolean;
    delivery_fee: number;
  }>
): Promise<{ ok: boolean; produce: FarmerProduceItem }> {
  return api(`/api/farmer/produce/${produceId}`, { method: 'PATCH', body: updates });
}

export async function deleteFarmerProduce(produceId: string | number): Promise<{ ok: boolean; deleted: boolean }> {
  return api(`/api/farmer/produce/${produceId}`, { method: 'DELETE' });
}

export async function fetchFarmerOrders(status?: string): Promise<{ orders: DirectFarmerOrder[] }> {
  const qs = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
  return api(`/api/farmer/orders${qs}`);
}

export async function acceptFarmerOrder(orderId: string | number): Promise<{ ok: boolean; order: DirectFarmerOrder }> {
  return api(`/api/farmer/orders/${orderId}/accept`, { method: 'POST' });
}

export async function rejectFarmerOrder(
  orderId: string | number,
  reason: string
): Promise<{ ok: boolean; order: DirectFarmerOrder }> {
  return api(`/api/farmer/orders/${orderId}/reject`, { method: 'POST', body: { reason } });
}

export async function updateFarmerOrderStatus(
  orderId: string | number,
  status: 'PREPARING' | 'READY_FOR_PICKUP' | 'DISPATCHED' | 'COMPLETED'
): Promise<{ ok: boolean; order: DirectFarmerOrder }> {
  return api(`/api/farmer/orders/${orderId}/status`, { method: 'POST', body: { status } });
}

export async function fetchFarmerEarnings(): Promise<FarmerEarningsResponse> {
  return api('/api/farmer/earnings');
}

export async function fetchFarmerMarketplaceProduce(params?: {
  q?: string;
  category?: string;
  location?: string;
  min_price?: number;
  max_price?: number;
  availability?: string;
}): Promise<{ items: FarmerProduceItem[]; total: number; categories: string[] }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.category && params.category !== 'All') qs.set('category', params.category);
  if (params?.location) qs.set('location', params.location);
  if (params?.min_price !== undefined) qs.set('min_price', String(params.min_price));
  if (params?.max_price !== undefined) qs.set('max_price', String(params.max_price));
  if (params?.availability && params.availability !== 'ALL') qs.set('availability', params.availability);
  const query = qs.toString();
  return api(`/api/farmer-market/produce${query ? `?${query}` : ''}`);
}

export async function fetchFarmerProduceDetail(
  produceId: string | number
): Promise<{ item: FarmerProduceItem }> {
  return api(`/api/farmer-market/produce/${produceId}`);
}

export async function placeDirectFarmerOrder(payload: {
  produce_id: string | number;
  qty: number;
  fulfilment_mode?: 'PICKUP' | 'DELIVERY';
  delivery_address?: string;
  notes?: string;
  idempotency_key?: string;
}): Promise<{ ok: boolean; idempotent_replay: boolean; order: DirectFarmerOrder }> {
  return api('/api/farmer-market/orders', { method: 'POST', body: payload });
}

export async function fetchBuyerFarmerOrders(): Promise<{ orders: DirectFarmerOrder[] }> {
  return api('/api/farmer-market/orders');
}

export async function cancelBuyerFarmerOrder(
  orderId: string | number
): Promise<{ ok: boolean; order: DirectFarmerOrder }> {
  return api(`/api/farmer-market/orders/${orderId}/cancel`, { method: 'POST' });
}
