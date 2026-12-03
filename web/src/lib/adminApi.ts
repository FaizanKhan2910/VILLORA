import { api } from './api';

export interface AdminOverviewResponse {
  kpis: {
    total_villagers: number;
    verified_households: number;
    pending_verifications: number;
    total_shgs: number;
    total_shg_members: number;
    registered_suppliers: number;
    active_suppliers: number;
    pending_suppliers: number;
    suspended_suppliers: number;
    total_products: number;
    moderated_products: number;
    active_pools: number;
    completed_pools: number;
    active_orders: number;
    completed_orders: number;
    pending_deliveries: number;
    pending_settlements: number;
    open_complaints: number;
    total_savings: number;
    monthly_savings: number;
  };
  pending_actions: {
    household_verifications: number;
    supplier_approvals: number;
    open_complaints: number;
    pending_settlements: number;
    moderated_products: number;
  };
  recent_activity: {
    registrations: Array<{ id: string | number; name: string; role: string; village?: string; created_at?: string }>;
    pools: Array<{ id: string | number; village: string; brand: string; state: string; created_at?: string }>;
    orders: Array<{ id: string; pool_id: string | number; qty: number; hold: number; status: string; created_at?: string }>;
    generated_at: string;
  };
  village_participation: Array<{
    id: string | number;
    name: string;
    district?: string;
    households: number;
    villagers: number;
    pools: number;
  }>;
  savings_summary: {
    total_savings: number;
    monthly_savings: number;
    completed_orders: number;
    by_product: Array<{ product: string; brand: string; orders: number; saved: number; shop_total: number; paid_total: number }>;
  };
}

export interface AdminShgItem {
  id: string | number;
  name: string;
  village_id?: string | number;
  village_name?: string;
  leader_name?: string;
  leader_phone?: string;
  member_count: number;
  linked_households: number;
  is_active: boolean;
  created_at?: string;
}

export interface AdminSupplierItem {
  id: string | number;
  name: string;
  business_name?: string;
  phone?: string;
  village_or_town?: string;
  verification_status: string;
  is_active?: boolean;
  is_categorised?: boolean;
  supplier_category?: string | null;
  is_farmer?: boolean;
  products_count: number;
  pools_count: number;
  assignments_count: number;
  farmer_orders_count?: number;
  rating?: number;
  created_at?: string;
}

export interface AdminProductItem {
  id: string | number;
  supplier_id: string | number;
  supplier_name: string;
  name: string;
  brand: string;
  category: string;
  unit: string;
  available_stock: number;
  is_active: boolean;
  moderation_reason?: string | null;
}

export interface AdminPoolItem {
  id: string | number;
  supplier_id?: string | number;
  supplier_name: string;
  product: string;
  brand: string;
  village: string;
  unit: string;
  total_qty: number;
  minimum_demand: number;
  maximum_demand?: number | null;
  current_unit_price: number | null;
  shop_price: number;
  households: number;
  state: string;
  created_at?: string;
  closes_at?: string;
}

export interface AdminOrderItem {
  id: string;
  pool_id: string | number;
  household_id: string | number;
  household_name: string;
  supplier_name: string;
  product: string;
  qty: number;
  unit: string;
  hold_amount: number;
  charged_amount: number;
  refunded_amount: number;
  status: string;
  payment_status: string;
  delivery_status?: string | null;
  otp_status?: string | null;
  created_at?: string;
}

export interface AdminWalletOversight {
  summary: {
    wallet_count: number;
    total_balance: number;
    total_reserved: number;
    total_available: number;
    completed_captures: number;
    total_refunds_releases: number;
    failed_transactions: number;
  };
  transactions: Array<{
    id: string;
    household_id: string | number;
    order_id?: string | null;
    pool_id?: string | number | null;
    type: string;
    amount: number;
    status: string;
    description?: string;
    idempotency_key?: string;
    created_at?: string;
  }>;
}

export interface AdminDeliveriesSettlements {
  deliveries: Array<{
    id: string;
    order_id: string;
    pool_id: string | number;
    supplier_name: string;
    household_name: string;
    delivery_status: string;
    otp_status: string;
    otp_attempts: number;
    delivered_at?: string | null;
    complaint_status: string;
  }>;
  settlements: Array<{
    id: string | number;
    pool_id: string | number;
    supplier_name: string;
    product_name: string;
    total_amount: number;
    released_amount: number;
    pending_amount: number;
    settlement_status: string;
    complaint_window_status: string;
    delivery_completed_at?: string | null;
    window_ends_at?: string | null;
  }>;
}

export interface AdminComplaintItem {
  id: string;
  source: string;
  order_id?: string | null;
  pool_id?: string | number | null;
  category: string;
  description: string;
  status: string;
  admin_notes: Array<{ admin_name?: string; note: string; status: string; timestamp: string }>;
  created_at?: string;
}

export interface AdminVillagesVerifiers {
  villages: Array<{
    id: string | number;
    name: string;
    district?: string;
    state?: string;
    households: number;
    villagers: number;
    shgs: number;
    active_pools: number;
    orders: number;
  }>;
  verifiers: Array<{
    id: string | number;
    name: string;
    phone: string;
    role: string;
    village_id?: string | number | null;
    village_name?: string | null;
    assigned_village_ids: Array<string | number>;
    is_authorized_verifier: boolean;
    is_active: boolean;
    verification_actions: number;
  }>;
  village_requests: Array<{
    id: string;
    village_name?: string;
    district?: string;
    status?: string;
    created_at?: string;
  }>;
}

export interface AdminAuditLogsResponse {
  logs: Array<{
    id: string;
    source: string;
    action: string;
    actor?: string | number | null;
    details: unknown;
    timestamp?: string | null;
  }>;
  ledger_integrity: { ok: boolean; count: number; broken_at?: number | null };
}

export const fetchAdminOverview = () => api<AdminOverviewResponse>('/api/admin/overview');
export const fetchAdminShgs = (search = '') =>
  api<{ shgs: AdminShgItem[]; total: number }>(`/api/admin/shgs${search ? `?search=${encodeURIComponent(search)}` : ''}`);
export const fetchAdminShgDetail = (id: string | number) =>
  api<{ shg: Record<string, unknown>; members: Array<Record<string, unknown>>; activity_logs: Array<Record<string, unknown>> }>(`/api/admin/shgs/${id}`);
export const updateAdminShgStatus = (id: string | number, active: boolean, reason: string) =>
  api<{ ok: boolean }>(`/api/admin/shgs/${id}/status`, { method: 'POST', body: { active, reason } });

export const fetchAdminSuppliers = (status = 'ALL', search = '') => {
  const params = new URLSearchParams();
  if (status && status !== 'ALL') params.set('status', status);
  if (search) params.set('search', search);
  const qs = params.toString();
  return api<{ suppliers: AdminSupplierItem[]; total: number }>(`/api/admin/suppliers${qs ? `?${qs}` : ''}`);
};
export const fetchAdminSupplierDetail = (id: string | number) =>
  api<{
    supplier: Record<string, unknown>;
    is_farmer?: boolean;
    products: Array<Record<string, unknown>>;
    pools: Array<Record<string, unknown>>;
    assignments: Array<Record<string, unknown>>;
    farmer_orders?: Array<Record<string, unknown>>;
    complaints: Array<Record<string, unknown>>;
  }>(`/api/admin/suppliers/${id}`);
export const updateAdminSupplierStatus = (id: string | number, active: boolean, reason: string) =>
  api<{ ok: boolean }>(`/api/admin/suppliers/${id}/status`, { method: 'POST', body: { active, reason } });
export const addAdminSupplierNote = (id: string | number, note: string) =>
  api<{ ok: boolean }>(`/api/admin/suppliers/${id}/notes`, { method: 'POST', body: { note } });

export const fetchAdminCatalogue = (status = 'ALL', search = '') => {
  const params = new URLSearchParams();
  if (status && status !== 'ALL') params.set('status', status);
  if (search) params.set('search', search);
  const qs = params.toString();
  return api<{ products: AdminProductItem[]; total: number }>(`/api/admin/catalogue${qs ? `?${qs}` : ''}`);
};
export const moderateAdminProduct = (id: string | number, is_active: boolean, reason: string) =>
  api<{ ok: boolean }>(`/api/admin/catalogue/${id}/moderate`, { method: 'POST', body: { is_active, reason } });

export const fetchAdminPools = (state = 'ALL', search = '') => {
  const params = new URLSearchParams();
  if (state && state !== 'ALL') params.set('state', state);
  if (search) params.set('search', search);
  const qs = params.toString();
  return api<{ pools: AdminPoolItem[]; total: number }>(`/api/admin/pools${qs ? `?${qs}` : ''}`);
};
export const fetchAdminPoolDetail = (id: string | number) =>
  api<{ pool: Record<string, unknown>; supplier: Record<string, unknown> | null; product: Record<string, unknown>; orders: Array<Record<string, unknown>>; events: Array<Record<string, unknown>> }>(`/api/admin/pools/${id}`);

export const fetchAdminOrders = (status = 'ALL', search = '') => {
  const params = new URLSearchParams();
  if (status && status !== 'ALL') params.set('status', status);
  if (search) params.set('search', search);
  const qs = params.toString();
  return api<{ orders: AdminOrderItem[]; total: number }>(`/api/admin/orders${qs ? `?${qs}` : ''}`);
};
export const fetchAdminOrderDetail = (id: string) =>
  api<Record<string, unknown>>(`/api/admin/orders/${id}`);

export const fetchAdminWalletOversight = (txType = 'ALL') =>
  api<AdminWalletOversight>(`/api/admin/wallet-oversight${txType !== 'ALL' ? `?tx_type=${txType}` : ''}`);

export const fetchAdminDeliveriesSettlements = () =>
  api<AdminDeliveriesSettlements>('/api/admin/deliveries-settlements');

export const fetchAdminComplaints = (status = 'ALL') =>
  api<{ complaints: AdminComplaintItem[]; total: number }>(`/api/admin/complaints${status !== 'ALL' ? `?status=${status}` : ''}`);
export const updateAdminComplaint = (id: string, status: string, note: string) =>
  api<{ ok: boolean }>(`/api/admin/complaints/${id}`, { method: 'POST', body: { status, note } });

export const fetchAdminVillagesVerifiers = () =>
  api<AdminVillagesVerifiers>('/api/admin/villages-verifiers');
export const updateAdminVerifierAccess = (
  id: string | number,
  body: { is_authorized_verifier?: boolean; assigned_village_ids?: Array<string | number>; reason?: string }
) => api<{ ok: boolean }>(`/api/admin/verifiers/${id}/access`, { method: 'POST', body });

export const fetchAdminAuditLogs = (source = 'ALL') =>
  api<AdminAuditLogsResponse>(`/api/admin/audit-logs${source !== 'ALL' ? `?source=${source}` : ''}`);

export async function downloadAdminReportCsv(reportType: 'villages' | 'orders' | 'settlements'): Promise<void> {
  const token = typeof window !== 'undefined' ? window.localStorage.getItem('villora_token') : null;
  const res = await fetch(`/api/admin/reports/export?report_type=${reportType}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `halli-santhe-${reportType}-report.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
