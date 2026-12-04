import { api } from './api';
import type { AppLanguage } from '../data/i18n';
import type { PoolTier } from '../types/api';

export type DashboardState =
  | 'NOT_REGISTERED'
  | 'PROFILE_INCOMPLETE'
  | 'FAMILY_PENDING'
  | 'FAMILY_NEEDS_CORRECTION'
  | 'FAMILY_REJECTED'
  | 'FAMILY_VERIFIED'
  | 'FAMILY_SUSPENDED';

export interface UserSummary {
  id: string | number;
  name: string;
  phone: string;
  email?: string | null;
  role: string;
  roles?: string[];
  supplier_id?: number | null;
  is_farmer?: boolean;
  preferred_language: AppLanguage;
  village_id?: string | number | null;
  village_name?: string | null;
  is_authorized_verifier?: boolean;
}

export interface VillageRecord {
  id: string | number;
  name: string;
  village_code: string;
  district: string;
  state: string;
  taluk?: string | null;
  name_kn?: string | null;
  pincode?: string | null;
  cluster_id: string | number;
}

export interface HouseholdSummary {
  id: string | number;
  household_code: string;
  village_id?: string | number | null;
  village: string;
  address?: string | null;
  head_of_household?: string | null;
  verification_status: string;
}

export interface FamilySummary {
  id: string | number;
  household_id: string | number;
  family_code: string;
  family_name: string;
  member_count: number;
  member_names?: string[];
  shg_vouching_reference?: string | null;
  verification_status: string;
  verification_evidence?: string | null;
  verification_notes?: string | null;
  verified_at?: string | null;
  is_active?: boolean;
  verification_history?: Array<{
    status: string;
    method: string;
    notes?: string | null;
    timestamp: string;
  }>;
}

export interface VillagerPoolItem {
  id: string | number;
  village: string;
  product_id: string | number;
  supplier_id?: string | number | null;
  supplier_name?: string | null;
  parent_offering_id?: string | number | null;
  is_area_instance?: boolean;
  product: string;
  product_kn?: string | null;
  brand: string;
  category: string;
  unit: string;
  images?: string[];
  state: string;
  closes_at?: string | null;
  minimum_quantity?: number;
  maximum_quantity?: number | null;
  progress_pct?: number;
  moq_reached?: boolean;
  shop_price: number;
  total_qty: number;
  households: number;
  current_unit_price: number | null;
  next_tier_qty: number | null;
  next_tier_price: number | null;
  remaining_to_next_tier: number | null;
  tiers: PoolTier[];
}

export interface VillagerOrderItem {
  id: string;
  pool_id: string | number;
  product: string;
  brand: string;
  unit: string;
  qty: number;
  limit_price: number;
  shop_price: number;
  hold_amount: number;
  charged_amount: number;
  refunded_amount: number;
  expected_unit_price: number;
  final_unit_price?: number | null;
  status: string;
  pool_state?: string;
  payment_status: string;
  delivery_status?: string | null;
  delivery_id?: string | null;
  pickup_otp?: string | null;
  pickup_location?: string | null;
}

export interface SavingsSummary {
  total_savings: number;
  monthly_savings: number;
  completed_orders: number;
  by_product: Array<{
    product: string;
    brand: string;
    orders: number;
    saved: number;
    shop_total: number;
    paid_total: number;
  }>;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface DashboardPayload {
  dashboard_state: DashboardState;
  user: UserSummary;
  village: VillageRecord | null;
  household: HouseholdSummary | null;
  family: FamilySummary | null;
  pending_member_requests: Array<{
    id: string;
    user_name?: string;
    user_phone?: string;
    relationship: string;
  }>;
  pools: VillagerPoolItem[];
  orders: VillagerOrderItem[];
  savings: SavingsSummary;
  notifications: NotificationItem[];
}

export interface PendingVerificationItem extends FamilySummary {
  household: HouseholdSummary | null;
  village?: VillageRecord | null;
  sibling_family_count: number;
  sibling_families?: Array<{
    id: string | number;
    family_code: string;
    family_name: string;
    verification_status: string;
  }>;
  hours_pending?: number | null;
  created_at?: string;
  updated_at?: string;
  primary_contact: {
    id: string | number | null;
    name: string | null;
    phone: string | null;
  };
}

export interface VerificationAuditLogItem {
  id: string;
  family_id: string | number;
  family_code?: string;
  family_name?: string;
  household_id?: string | number;
  household_code?: string;
  village_id?: string | number;
  village_name?: string;
  verifier_id?: string | number;
  verifier_name?: string;
  verifier_role?: string;
  action: string;
  previous_status: string;
  new_status: string;
  reason?: string | null;
  method?: string;
  timestamp: string;
}

export interface ShgOverview {
  total_assigned: number;
  pending_count: number;
  needs_review_count: number;
  verified_count: number;
  rejected_count: number;
  revoked_count: number;
  total_completed: number;
  total_shgs?: number;
  total_households?: number;
  total_active_members?: number;
  can_revoke: boolean;
  recent_activity: VerificationAuditLogItem[];
  recent_registrations?: PendingVerificationItem[];
  village_pools?: Array<{
    id: string | number;
    village: string;
    product: string;
    brand: string;
    unit: string;
    state: string;
    shop_price?: number;
  }>;
  activity_by_date: Array<{ date: string; count: number }>;
}

export interface ShgProfile {
  id: string | number;
  shg_code: string;
  name: string;
  village_id: string | number;
  village_name: string;
  gram_panchayat?: string | null;
  district?: string | null;
  coordinator_name?: string | null;
  coordinator_role?: string | null;
  contact_number?: string | null;
  verification_status: string;
  meeting_schedule?: string | null;
  description?: string | null;
  registration_date?: string | null;
  associated_members_count: number;
  total_members_count: number;
  can_edit_profile: boolean;
  can_manage_members: boolean;
  members_summary: Array<{
    id: string | number;
    member_code?: string;
    name: string;
    shg_role: string;
    status: string;
  }>;
}

export interface ShgMember {
  id: string | number;
  shg_id: string | number;
  user_id?: string | number | null;
  member_code: string;
  name: string;
  phone: string;
  shg_role: string;
  status: string;
  can_verify?: boolean;
  can_manage_members?: boolean;
  notes?: string | null;
  deactivation_reason?: string | null;
  joined_at?: string | null;
  created_at?: string | null;
}

export interface ShgAuditLogItem {
  id: string;
  action_type: string;
  target_type: string;
  target_id: string | number;
  target_label: string;
  household_code?: string | null;
  village_name?: string | null;
  actor_name: string;
  actor_role: string;
  previous_state?: string | null;
  new_state?: string | null;
  reason?: string | null;
  timestamp: string;
}

export interface ShgReportData {
  summary: {
    total_families: number;
    verified_count: number;
    pending_count: number;
    needs_correction_count: number;
    rejected_count: number;
    revoked_count: number;
    active_shg_members: number;
    total_decisions_in_range: number;
  };
  monthly_trends: Array<{
    month: string;
    verified: number;
    rejected: number;
    revoked: number;
    correction: number;
    total: number;
  }>;
  verification_by_date: Array<{ date: string; count: number }>;
  member_activity: Array<{
    verifier_name: string;
    verifier_role: string;
    total_actions: number;
    verified: number;
    rejected: number;
    revoked: number;
  }>;
}

export interface FamilyVerificationDetail extends PendingVerificationItem {
  members?: Array<{ id: string; name: string; relationship: string; phone?: string }>;
  audit_logs?: VerificationAuditLogItem[];
  can_revoke?: boolean;
}

export interface ShgActivity {
  total_reviewed: number;
  verified_count: number;
  reverified_count: number;
  rejected_count: number;
  revoked_count: number;
  correction_count: number;
  currently_verified_in_scope: number;
  pending_in_scope: number;
  activity_by_date: Array<{ date: string; count: number }>;
  recent_actions: VerificationAuditLogItem[];
}

const TOKEN_KEY = 'villora_token';
const USER_KEY = 'villora_user';
const POST_AUTH_REDIRECT_KEY = 'villora_post_auth_redirect';

export function saveAuthUser(user: UserSummary | null): void {
  try {
    if (user) {
      window.localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(USER_KEY);
    }
    window.dispatchEvent(new CustomEvent('villora:auth-changed'));
  } catch {
    // ignore storage errors
  }
}

export function getAuthUser(): UserSummary | null {
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as UserSummary;
  } catch {
    return null;
  }
}

export function setPostAuthRedirect(path: string | null): void {
  try {
    if (path && path.startsWith('/') && path !== '/login' && path !== '/register') {
      window.sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, path);
    } else if (path === null) {
      window.sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function consumePostAuthRedirect(fallback = '/dashboard'): string {
  try {
    const saved = window.sessionStorage.getItem(POST_AUTH_REDIRECT_KEY);
    window.sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
    if (saved && saved.startsWith('/') && saved !== '/login' && saved !== '/register') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function saveAuthToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function hasAuthToken(): boolean {
  try {
    return Boolean(window.localStorage.getItem(TOKEN_KEY));
  } catch {
    return false;
  }
}

export async function requestRegisterOtp(phone: string, preferred_language: AppLanguage) {
  return api<{ ok: boolean; phone: string; simulated_otp?: string; expires_in_seconds: number }>(
    '/api/auth/register',
    { method: 'POST', body: { phone, preferred_language } }
  );
}

export async function requestLoginOtp(phone: string) {
  return api<{ ok: boolean; phone: string; simulated_otp?: string; expires_in_seconds: number }>(
    '/api/auth/login',
    { method: 'POST', body: { phone } }
  );
}

export async function verifyOtp(
  phone: string,
  otp: string,
  purpose: 'register' | 'login',
  preferred_language: AppLanguage,
  account_type: 'VILLAGER' | 'SUPPLIER' | 'SHG_LEADER' = 'VILLAGER'
) {
  const res = await api<{ token: string; dashboard_state: DashboardState; next_step: string; user: UserSummary; supplier?: unknown }>(
    '/api/auth/verify-otp',
    { method: 'POST', body: { phone, otp, purpose, preferred_language, account_type } }
  );
  saveAuthToken(res.token);
  saveAuthUser(res.user);
  return res;
}

export async function logoutSession() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } finally {
    saveAuthToken(null);
    saveAuthUser(null);
  }
}

export async function fetchRegistrationStatus() {
  const res = await api<{
    dashboard_state: DashboardState;
    next_step: string;
    user: UserSummary;
    supplier?: unknown;
    village: VillageRecord | null;
    household: HouseholdSummary | null;
    family: FamilySummary | null;
  }>('/api/registration/status');
  saveAuthUser(res.user);
  return res;
}

export async function saveProfile(input: {
  name: string;
  preferred_language: AppLanguage;
  email?: string;
  village_id?: string | number;
  ward?: string;
}) {
  return api<{ user: UserSummary }>('/api/registration/profile', { method: 'POST', body: input });
}

export async function fetchVillages() {
  return api<VillageRecord[]>('/api/villages');
}

export async function requestAddVillage(input: {
  village_name: string;
  district: string;
  state: string;
  pincode?: string;
}) {
  return api<{ id: string; status: string }>('/api/villages/requests', { method: 'POST', body: input });
}

export async function searchHouseholds(query: string) {
  return api<HouseholdSummary[]>(`/api/households/search?q=${encodeURIComponent(query)}`);
}

export async function createHousehold(input: {
  village_id: string | number;
  address: string;
  head_of_household?: string;
  landmark_description?: string;
}) {
  return api<HouseholdSummary>('/api/households', { method: 'POST', body: input });
}

export async function joinHousehold(household_id: string | number) {
  return api<{ household: HouseholdSummary; status: string }>('/api/households/join-request', {
    method: 'POST',
    body: { household_id },
  });
}

export async function createFamily(input: {
  household_id: string | number;
  family_name: string;
  member_count: number;
  member_names?: string[];
  shg_vouching_reference?: string;
  verification_evidence?: string;
}) {
  return api<FamilySummary>('/api/families', { method: 'POST', body: input });
}

export async function joinFamily(family_code: string, relationship: string) {
  return api('/api/families/join-request', {
    method: 'POST',
    body: { family_code, relationship },
  });
}

export async function decideMemberRequest(family_id: string | number, request_id: string, approve: boolean) {
  return api(`/api/families/${family_id}/members/${request_id}/approve`, {
    method: 'POST',
    body: { approve },
  });
}

export async function fetchVillagerDashboard() {
  return api<DashboardPayload>('/api/villager/dashboard');
}

export async function joinVillagerPool(pool_id: string | number, qty: number) {
  return api<{ ok: boolean; order_id: string; hold_amount: number }>(`/api/villager/pools/${pool_id}/join`, {
    method: 'POST',
    body: { qty },
  });
}

export async function markNotificationRead(notif_id: string) {
  return api(`/api/villager/notifications/${notif_id}/read`, { method: 'POST' });
}

export async function fetchPendingVerifications() {
  return api<PendingVerificationItem[]>('/api/verification/pending');
}

export async function decideVerification(
  family_id: string | number,
  action: 'approve' | 'reject' | 'request-correction',
  notes: string
) {
  return api<FamilySummary>(`/api/verification/${family_id}/${action}`, {
    method: 'POST',
    body: { notes, method: 'CAPTAIN_REVIEW' },
  });
}

export async function fetchShgOverview() {
  return api<ShgOverview>('/api/verification/overview');
}

export async function fetchShgFamilies(params: {
  status?: string;
  search?: string;
  village_id?: string;
  date_from?: string;
  date_to?: string;
  sort_order?: 'oldest' | 'newest';
  page?: number;
  page_size?: number;
}) {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.search) qs.set('search', params.search);
  if (params.village_id) qs.set('village_id', params.village_id);
  if (params.date_from) qs.set('date_from', params.date_from);
  if (params.date_to) qs.set('date_to', params.date_to);
  if (params.sort_order) qs.set('sort_order', params.sort_order);
  if (params.page) qs.set('page', String(params.page));
  if (params.page_size) qs.set('page_size', String(params.page_size));
  return api<{ items: PendingVerificationItem[]; total: number; page: number; page_size: number }>(
    `/api/verification/families?${qs.toString()}`
  );
}

export async function fetchFamilyVerificationDetail(family_id: string | number) {
  return api<FamilyVerificationDetail>(`/api/verification/families/${family_id}`);
}

export async function revokeVerification(
  family_id: string | number,
  category: string,
  reason: string
) {
  return api<FamilySummary>(`/api/verification/${family_id}/revoke`, {
    method: 'POST',
    body: { category, reason },
  });
}

export async function fetchVerificationHistory(params: {
  action?: string;
  family_code?: string;
  village_id?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  page_size?: number;
}) {
  const qs = new URLSearchParams();
  if (params.action) qs.set('action', params.action);
  if (params.family_code) qs.set('family_code', params.family_code);
  if (params.village_id) qs.set('village_id', params.village_id);
  if (params.date_from) qs.set('date_from', params.date_from);
  if (params.date_to) qs.set('date_to', params.date_to);
  if (params.page) qs.set('page', String(params.page));
  if (params.page_size) qs.set('page_size', String(params.page_size));
  return api<{ items: VerificationAuditLogItem[]; total: number; page: number; page_size: number }>(
    `/api/verification/history?${qs.toString()}`
  );
}

export async function fetchVerifierActivity() {
  return api<ShgActivity>('/api/verification/activity');
}

export async function fetchShgProfile() {
  return api<ShgProfile>('/api/shg/profile');
}

export async function updateShgProfile(input: {
  name?: string;
  gram_panchayat?: string;
  coordinator_name?: string;
  contact_number?: string;
  meeting_schedule?: string;
  description?: string;
}) {
  return api<ShgProfile>('/api/shg/profile', { method: 'PATCH', body: input });
}

export async function fetchShgMembers(params: { status?: string; search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.search) qs.set('search', params.search);
  return api<{ shg_id: string | number; shg_code?: string; can_manage_members: boolean; items: ShgMember[]; total: number }>(
    `/api/shg/members?${qs.toString()}`
  );
}

export async function addShgMember(input: {
  name: string;
  phone: string;
  shg_role: string;
  notes?: string;
}) {
  return api<ShgMember>('/api/shg/members', { method: 'POST', body: input });
}

export async function updateShgMember(
  member_id: string | number,
  input: { name?: string; phone?: string; shg_role?: string; notes?: string }
) {
  return api<ShgMember>(`/api/shg/members/${member_id}`, { method: 'PATCH', body: input });
}

export async function setShgMemberStatus(
  member_id: string | number,
  active: boolean,
  reason?: string
) {
  return api<ShgMember>(`/api/shg/members/${member_id}/status`, {
    method: 'POST',
    body: { active, reason },
  });
}

export async function fetchShgMemberActivity(member_id: string | number) {
  return api<{ member: ShgMember; activity: Array<Record<string, unknown>> }>(`/api/shg/members/${member_id}/activity`);
}

export async function fetchShgAuditLogs(params: {
  action_type?: string;
  search?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  page_size?: number;
}) {
  const qs = new URLSearchParams();
  if (params.action_type) qs.set('action_type', params.action_type);
  if (params.search) qs.set('search', params.search);
  if (params.date_from) qs.set('date_from', params.date_from);
  if (params.date_to) qs.set('date_to', params.date_to);
  if (params.page) qs.set('page', String(params.page));
  if (params.page_size) qs.set('page_size', String(params.page_size));
  return api<{ items: ShgAuditLogItem[]; total: number; page: number; page_size: number }>(
    `/api/shg/audit-logs?${qs.toString()}`
  );
}

export async function fetchShgReports(params: {
  date_from?: string;
  date_to?: string;
  village_id?: string;
} = {}) {
  const qs = new URLSearchParams();
  if (params.date_from) qs.set('date_from', params.date_from);
  if (params.date_to) qs.set('date_to', params.date_to);
  if (params.village_id) qs.set('village_id', params.village_id);
  return api<ShgReportData>(`/api/shg/reports?${qs.toString()}`);
}

export async function downloadShgReportCsv(params: {
  date_from?: string;
  date_to?: string;
  village_id?: string;
} = {}) {
  const qs = new URLSearchParams();
  if (params.date_from) qs.set('date_from', params.date_from);
  if (params.date_to) qs.set('date_to', params.date_to);
  if (params.village_id) qs.set('village_id', params.village_id);
  const token = window.localStorage.getItem('villora_token');
  const res = await fetch(`/api/shg/reports/export?${qs.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('Failed to export CSV report');
  return res.text();
}
