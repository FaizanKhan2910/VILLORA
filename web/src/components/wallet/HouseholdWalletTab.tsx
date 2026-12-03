import { type FormEvent, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Lock, PlusCircle, RefreshCw, Unlock, Wallet } from 'lucide-react';
import { topupWallet, type HouseholdWallet, type WalletTransaction } from '../../lib/walletApi';

interface HouseholdWalletTabProps {
  wallet: HouseholdWallet | null;
  transactions: WalletTransaction[];
  txFilter: string;
  onFilterChange: (filter: string) => void;
  onRefresh: () => Promise<void>;
  showAddMoneyModal: boolean;
  onToggleAddMoneyModal: (open: boolean) => void;
}

const TX_FILTERS = [
  { key: 'ALL', label: 'All Transactions' },
  { key: 'TOPUP', label: 'Top-ups' },
  { key: 'RESERVE', label: 'Reserved' },
  { key: 'CAPTURE', label: 'Captured' },
  { key: 'RELEASE', label: 'Released' },
  { key: 'REFUND', label: 'Refunds' },
] as const;

function txMeta(type: WalletTransaction['type']): { label: string; color: string; bg: string; sign: '+' | '-' | '' } {
  switch (type) {
    case 'TOPUP_MANUAL_DEMO':
      return { label: 'Manual Top-up (Demo)', color: '#15803d', bg: '#dcfce7', sign: '+' };
    case 'RESERVE':
      return { label: 'Reserved for Order', color: '#b45309', bg: '#fef3c7', sign: '-' };
    case 'CAPTURE':
      return { label: 'Payment Captured', color: '#1d4ed8', bg: '#dbeafe', sign: '-' };
    case 'RELEASE':
      return { label: 'Reservation Released', color: '#0f766e', bg: '#ccfbf1', sign: '+' };
    case 'REFUND':
      return { label: 'Refunded', color: '#15803d', bg: '#dcfce7', sign: '+' };
    default:
      return { label: type, color: '#475569', bg: '#f1f5f9', sign: '' };
  }
}

export function HouseholdWalletTab({
  wallet,
  transactions,
  txFilter,
  onFilterChange,
  onRefresh,
  showAddMoneyModal,
  onToggleAddMoneyModal,
}: HouseholdWalletTabProps) {
  const [amountInput, setAmountInput] = useState('500');
  const [confirmStep, setConfirmStep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const parsedAmount = Number(amountInput);

  const handleConfirmTopup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 50000) {
      setError('Enter a valid amount between ₹1 and ₹50,000.');
      return;
    }
    if (!confirmStep) {
      setConfirmStep(true);
      return;
    }
    setBusy(true);
    try {
      const res = await topupWallet(parsedAmount, 'Manual development wallet top-up');
      setNotice(`Added ₹${res.transaction.amount.toFixed(2)} (Manual Demo) to household wallet. Ref: ${res.transaction.reference}`);
      setConfirmStep(false);
      onToggleAddMoneyModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Top-up failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {error && <div className="hs-alert hs-alert-error">{error}</div>}
      {notice && <div className="hs-alert hs-alert-info" style={{ background: '#dcfce7', color: '#166534' }}>{notice}</div>}

      {/* Balance Summary Cards */}
      <div className="hs-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Wallet size={20} color="#15803d" />
            <div>
              <h2 className="hs-section-title" style={{ margin: 0 }}>Household Wallet</h2>
              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                One shared wallet per verified household · Currency: {wallet?.currency || 'INR'}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void onRefresh()}>
              <RefreshCw size={14} />
            </button>
            <button
              type="button"
              className="hs-btn hs-btn-primary hs-btn-sm"
              disabled={wallet ? !wallet.manual_topup_enabled : false}
              onClick={() => {
                setConfirmStep(false);
                setError(null);
                onToggleAddMoneyModal(true);
              }}
            >
              <PlusCircle size={14} style={{ marginRight: 5, verticalAlign: 'middle' }} />
              Add Money
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <div style={{ padding: 14, borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Total Balance</div>
            <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#0f172a', marginTop: 4 }}>
              ₹{(wallet?.total_balance ?? 0).toFixed(2)}
            </div>
          </div>
          <div style={{ padding: 14, borderRadius: 10, background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
            <div style={{ fontSize: '0.8rem', color: '#166534', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Unlock size={13} /> Available to Order
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#15803d', marginTop: 4 }}>
              ₹{(wallet?.available_balance ?? 0).toFixed(2)}
            </div>
          </div>
          <div style={{ padding: 14, borderRadius: 10, background: '#fffbeb', border: '1px solid #fde68a' }}>
            <div style={{ fontSize: '0.8rem', color: '#92400e', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Lock size={13} /> Reserved in Active Pools
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#b45309', marginTop: 4 }}>
              ₹{(wallet?.reserved_balance ?? 0).toFixed(2)}
            </div>
          </div>
        </div>
      </div>

      {/* Transaction History */}
      <div className="hs-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: '1rem' }}>Transaction History</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {TX_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`hs-btn hs-btn-sm ${txFilter === f.key ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
                onClick={() => onFilterChange(f.key)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {transactions.length === 0 ? (
          <p style={{ margin: 0, color: '#64748b', fontSize: '0.9rem' }}>No wallet transactions match this filter.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {transactions.map((tx) => {
              const meta = txMeta(tx.type);
              return (
                <div
                  key={tx.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 999,
                        background: meta.bg,
                        color: meta.color,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {meta.sign === '+' ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                    </span>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.92rem' }}>{meta.label}</strong>
                        <span className="hs-badge" style={{ background: meta.bg, color: meta.color, fontSize: '0.72rem' }}>
                          {tx.status}
                        </span>
                        {tx.is_simulated && (
                          <span className="hs-badge" style={{ background: '#f1f5f9', color: '#475569', fontSize: '0.72rem' }}>
                            MANUAL_DEMO
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.84rem', color: '#334155', marginTop: 2 }}>{tx.description}</div>
                      <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 2 }}>
                        {new Date(tx.created_at).toLocaleString()}
                        {tx.pool_id ? ` · Pool #${tx.pool_id}` : ''}
                        {tx.order_id ? ` · Order ${String(tx.order_id).slice(-6)}` : ''}
                        {tx.reference ? ` · Ref: ${tx.reference}` : ''}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 700, fontSize: '1rem', color: meta.color }}>
                      {meta.sign}₹{tx.amount.toFixed(2)}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      Avail: ₹{tx.balance_after_available.toFixed(2)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Money Modal (Manual Development Mode) */}
      {showAddMoneyModal && (
        <div className="hs-modal-backdrop" role="dialog" aria-modal="true">
          <form className="hs-modal" onSubmit={handleConfirmTopup}>
            <h3 style={{ marginTop: 0 }}>Add Money to Household Wallet</h3>
            <div className="hs-alert hs-alert-info" style={{ fontSize: '0.82rem', marginBottom: 12 }}>
              <strong>Manual / Development Top-Up Mode:</strong> Credits are simulated for testing and development. No real UPI or bank payment is processed.
            </div>
            {!confirmStep ? (
              <>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                  {[100, 250, 500, 1000, 2500].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`hs-btn hs-btn-sm ${Number(amountInput) === preset ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
                      onClick={() => setAmountInput(String(preset))}
                    >
                      +₹{preset}
                    </button>
                  ))}
                </div>
                <label className="hs-label">Enter Amount (INR)</label>
                <input
                  type="number"
                  min={1}
                  max={50000}
                  step="1"
                  className="hs-input"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  required
                />
              </>
            ) : (
              <div style={{ padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                <div>Amount to credit: <strong>₹{parsedAmount.toFixed(2)}</strong></div>
                <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 4 }}>
                  Method: MANUAL_DEMO (Simulated Development Credit)
                </div>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button
                type="button"
                className="hs-btn hs-btn-secondary hs-btn-sm"
                onClick={() => {
                  setConfirmStep(false);
                  onToggleAddMoneyModal(false);
                }}
              >
                Cancel
              </button>
              <button type="submit" className="hs-btn hs-btn-primary hs-btn-sm" disabled={busy}>
                {busy ? 'Crediting...' : confirmStep ? 'Confirm & Add Money' : 'Continue'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
