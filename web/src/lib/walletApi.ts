import { api } from './api';

export interface HouseholdWallet {
  id: string;
  household_id: string | number;
  total_balance: number;
  reserved_balance: number;
  available_balance: number;
  total_balance_paise: number;
  reserved_balance_paise: number;
  available_balance_paise: number;
  currency: string;
  status: 'ACTIVE' | 'FROZEN' | 'SUSPENDED';
  manual_topup_enabled: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface WalletTransaction {
  id: string;
  wallet_id: string;
  household_id: string | number;
  order_id?: string | number | null;
  pool_id?: string | number | null;
  type: 'TOPUP_MANUAL_DEMO' | 'RESERVE' | 'CAPTURE' | 'RELEASE' | 'REFUND';
  amount: number;
  amount_paise: number;
  status: 'COMPLETED' | 'FAILED' | 'REVERSED';
  method: string;
  is_simulated: boolean;
  reference?: string | null;
  description: string;
  balance_after_total: number;
  balance_after_reserved: number;
  balance_after_available: number;
  created_at: string;
}

export interface WalletDashboardResponse {
  wallet: HouseholdWallet;
  transactions: WalletTransaction[];
}

export async function fetchWallet(txType?: string): Promise<WalletDashboardResponse> {
  const params = txType && txType !== 'ALL' ? `?tx_type=${encodeURIComponent(txType)}` : '';
  return api<WalletDashboardResponse>(`/api/wallet${params}`);
}

export async function topupWallet(
  amount: number,
  note?: string,
  idempotencyKey?: string
): Promise<{ ok: boolean; wallet: HouseholdWallet; transaction: WalletTransaction }> {
  return api('/api/wallet/topup', {
    method: 'POST',
    body: {
      amount,
      note: note || undefined,
      idempotency_key: idempotencyKey || `topup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    },
  });
}

export async function fetchWalletTransactions(txType?: string, limit = 100): Promise<WalletTransaction[]> {
  const qs = new URLSearchParams();
  if (txType && txType !== 'ALL') qs.set('tx_type', txType);
  qs.set('limit', String(limit));
  const res = await api<{ transactions: WalletTransaction[] }>(`/api/wallet/transactions?${qs.toString()}`);
  return res.transactions;
}
