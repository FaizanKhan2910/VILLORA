import { useCallback, useEffect, useRef, useState } from 'react';
import { Wallet } from 'lucide-react';
import { getAuthUser, hasAuthToken } from '../../lib/onboardingApi';
import { fetchWallet } from '../../lib/walletApi';
import { getUserRoleCategory } from '../DashboardSwitcher';

interface TopWalletPillProps {
  onNavigate?: (path: string) => void;
  variant?: 'dark' | 'light';
}

export function TopWalletPill({ onNavigate, variant = 'light' }: TopWalletPillProps) {
  const [balance, setBalance] = useState<number | null>(null);
  const forbiddenRef = useRef(false);
  const user = getAuthUser();
  const isHouseholdUser = hasAuthToken() && getUserRoleCategory(user) === 'member';

  const refresh = useCallback(() => {
    if (!hasAuthToken() || getUserRoleCategory(getAuthUser()) !== 'member' || forbiddenRef.current) {
      setBalance(null);
      return;
    }
    fetchWallet()
      .then((res) => setBalance(res.wallet.available_balance))
      .catch((err) => {
        if (err && typeof err === 'object' && 'status' in err && (err as { status?: number }).status === 403) {
          forbiddenRef.current = true;
        }
      });
  }, []);

  useEffect(() => {
    forbiddenRef.current = false;
    refresh();
    const onFocus = () => refresh();
    const onWalletEvent = () => {
      forbiddenRef.current = false;
      refresh();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('villora:wallet-updated', onWalletEvent);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('villora:wallet-updated', onWalletEvent);
    };
  }, [refresh]);

  if (!isHouseholdUser) return null;

  const isDark = variant === 'dark';

  return (
    <button
      type="button"
      onClick={() => {
        if (onNavigate) {
          onNavigate('/dashboard');
        } else {
          window.history.pushState({}, '', '/dashboard');
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
      }}
      title="Household Wallet Balance — Click to open Wallet"
      aria-label={`Wallet balance ₹${balance !== null ? balance.toFixed(2) : '0.00'}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 36,
        padding: '0 12px',
        borderRadius: 999,
        border: isDark
          ? '1px solid rgba(214, 184, 117, 0.55)'
          : '1px solid #c9decb',
        background: isDark
          ? 'rgba(21, 41, 33, 0.85)'
          : '#eef6f0',
        color: isDark ? '#e6c276' : '#184a2c',
        fontSize: '0.82rem',
        fontWeight: 700,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        flexShrink: 0,
        backdropFilter: isDark ? 'blur(8px)' : undefined,
      }}
    >
      <Wallet size={14} />
      <span>₹{balance !== null ? balance.toFixed(2) : '0.00'}</span>
    </button>
  );
}
