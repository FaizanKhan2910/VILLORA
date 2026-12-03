import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Download,
  Home,
  LogOut,
  MapPin,
  Mic,
  Package,
  PiggyBank,
  ShieldCheck,
  ShoppingBag,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { COPY, LANGUAGE_OPTIONS, type AppLanguage } from '../data/i18n';
import { api } from '../lib/api';
import {
  decideMemberRequest,
  fetchVillagerDashboard,
  hasAuthToken,
  logoutSession,
  markNotificationRead,
  saveProfile,
  type DashboardPayload,
} from '../lib/onboardingApi';
import { fetchWallet, type HouseholdWallet, type WalletTransaction } from '../lib/walletApi';
import { HouseholdWalletTab } from '../components/wallet/HouseholdWalletTab';
import { useRealtime } from '../hooks/useRealtime';
import '../styles/villager.css';

interface VillagerDashboardPageProps {
  lang: AppLanguage;
  onLangChange: (lang: AppLanguage) => void;
  onNavigate: (to: string) => void;
  accessNotice?: string | null;
}

type Tab = 'orders' | 'wallet' | 'savings' | 'family' | 'notifications';

export function VillagerDashboardPage({ lang, onLangChange, onNavigate, accessNotice }: VillagerDashboardPageProps) {
  const t = COPY[lang];
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [wallet, setWallet] = useState<HouseholdWallet | null>(null);
  const [walletTxs, setWalletTxs] = useState<WalletTransaction[]>([]);
  const [txFilter, setTxFilter] = useState('ALL');
  const [showAddMoney, setShowAddMoney] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('orders');
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const onLangChangeRef = useRef(onLangChange);
  onLangChangeRef.current = onLangChange;

  const loadWalletOnly = useCallback(async (filter = txFilter) => {
    try {
      const wRes = await fetchWallet(filter);
      setWallet(wRes.wallet);
      setWalletTxs(wRes.transactions);
    } catch {
      // household may not be linked yet during initial onboarding
    }
  }, [txFilter]);

  const load = useCallback(async () => {
    if (!hasAuthToken()) {
      setLoading(false);
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchVillagerDashboard();
      setData(payload);
      await loadWalletOnly(txFilter);
      try {
        if (!window.localStorage.getItem('villora_app_lang') && payload.user?.preferred_language) {
          onLangChangeRef.current(payload.user.preferred_language);
        }
      } catch {
        // ignore storage errors
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRealtime({
    enabled: Boolean(data),
    poolIds: (data?.orders ?? []).map((o) => o.pool_id),
    onWalletUpdate: (wData) => {
      setWallet(wData as unknown as HouseholdWallet);
      void loadWalletOnly(txFilter);
    },
    onPoolUpdate: () => {
      void load();
    },
  });

  const handleVoiceOrder = () => {
    const SpeechRec = (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNote('Voice input is not supported in this browser. Tap any active pool below to join.');
      return;
    }
    try {
      const rec = new SpeechRec() as {
        lang: string;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        start: () => void;
      };
      rec.lang = lang === 'kn' ? 'kn-IN' : lang === 'te' ? 'te-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
      rec.onresult = (ev) => {
        const transcript = ev.results[0]?.[0]?.transcript ?? '';
        setVoiceNote(`Heard: "${transcript}". Select quantity on the matching pool below.`);
      };
      rec.onerror = () => setVoiceNote('Could not capture audio. Please tap a pool below.');
      rec.start();
    } catch {
      setVoiceNote('Could not start voice recognition.');
    }
  };

  const handleLanguageSelect = async (newLang: AppLanguage) => {
    onLangChange(newLang);
    if (data?.user) {
      try {
        await saveProfile({ name: data.user.name, preferred_language: newLang });
      } catch {
        // non-blocking
      }
    }
  };

  if (loading) {
    return (
      <div className="hs-shell">
        <div className="hs-container">
          <div className="hs-card">Loading Halli Santhe...</div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="hs-shell">
        <header className="hs-topbar">
          <button type="button" className="hs-brand" onClick={() => onNavigate('/')}>
            <span>{t.brandTitle}</span>
          </button>
        </header>
        <main className="hs-container">
          <div className="hs-card">
            <h1 className="hs-title">{t.welcomeTitle}</h1>
            <p className="hs-subtitle">{t.welcomeSubtitle}</p>
            <button type="button" className="hs-btn hs-btn-primary" onClick={() => onNavigate('/register')}>
              {t.continueBtn}
            </button>
          </div>
        </main>
      </div>
    );
  }

  const { dashboard_state: state, user, village, household, family, orders, savings, notifications, pending_member_requests } = data;
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const isVerifier = user.role === 'CAPTAIN' || user.role === 'ADMIN' || ((user.role === 'SHG' || user.role === 'GRAM_SEVAK') && user.is_authorized_verifier);
  const villageDisplay = village?.name ?? user.village_name ?? 'Your Village';

  return (
    <div className="hs-shell">
      <header className="hs-topbar">
        <button type="button" className="hs-brand" onClick={() => onNavigate('/')}>
          <span>{t.brandTitle}</span>
        </button>
        <div className="hs-topbar-actions">
          <select
            aria-label="Language"
            className="hs-lang-select"
            value={lang}
            onChange={(e) => handleLanguageSelect(e.target.value as AppLanguage)}
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>{opt.nativeName}</option>
            ))}
          </select>
          {isVerifier && (
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => onNavigate('/verifier')}>
              <ShieldCheck size={16} />
            </button>
          )}
          <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setTab('notifications')} aria-label="Notifications">
            <Bell size={16} />
            {unreadCount > 0 && <span>{unreadCount}</span>}
          </button>
          <button
            type="button"
            className="hs-btn hs-btn-secondary hs-btn-sm"
            onClick={async () => {
              await logoutSession();
              onNavigate('/login');
            }}
            aria-label={t.logout}
          >
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <main className="hs-container">
        {/* Greeting + Verification Status */}
        <section className="hs-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <h1 className="hs-title">Namaste, {user.name}</h1>
              <div style={{ fontSize: '0.92rem', color: '#52473a' }}>
                {family ? `${family.family_name} • ` : ''}
                {village?.name ?? user.village_name ?? ''}
              </div>
            </div>
            <span
              className={`hs-badge ${
                state === 'FAMILY_VERIFIED'
                  ? 'hs-badge-verified'
                  : state === 'FAMILY_REJECTED' || state === 'FAMILY_SUSPENDED'
                  ? 'hs-badge-rejected'
                  : 'hs-badge-pending'
              }`}
            >
              {family?.verification_status ?? state}
            </span>
          </div>
        </section>

        {/* State-specific banners */}
        {state === 'PROFILE_INCOMPLETE' && (
          <div className="hs-alert hs-alert-warn">
            <strong>Registration incomplete.</strong> Complete your village, household, and family setup to join pools.
            <div style={{ marginTop: 10 }}>
              <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" onClick={() => onNavigate('/register')}>
                Resume Registration
              </button>
            </div>
          </div>
        )}

        {state === 'FAMILY_PENDING' && (
          <div className="hs-alert hs-alert-warn">
            <strong>{t.pendingBanner}</strong>
            <div>Family Code: <strong>{family?.family_code}</strong>. You can browse active village pools while your captain verifies your family.</div>
          </div>
        )}

        {state === 'FAMILY_NEEDS_CORRECTION' && (
          <div className="hs-alert hs-alert-warn">
            <strong>Correction requested:</strong> {family?.verification_notes || 'Please review your family details.'}
          </div>
        )}

        {(state === 'FAMILY_REJECTED' || state === 'FAMILY_SUSPENDED') && (
          <div className="hs-alert hs-alert-error">
            <strong>Account restricted ({state}):</strong> {family?.verification_notes || 'Please contact your village captain or SHG coordinator.'}
          </div>
        )}

        {accessNotice && <div className="hs-alert hs-alert-warn" role="status" data-testid="role-guard-notice">{accessNotice}</div>}
        {error && <div className="hs-alert hs-alert-error">{error}</div>}
        {voiceNote && <div className="hs-alert hs-alert-info">{voiceNote}</div>}

        {/* Household Wallet Summary Strip */}
        {wallet && (
          <section className="hs-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: '#f0fdf4', borderColor: '#bbf7d0' }}>
            <div>
              <div style={{ fontSize: '0.8rem', color: '#166534', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Wallet size={14} /> HOUSEHOLD WALLET
              </div>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 4, fontSize: '0.92rem' }}>
                <span>Available: <strong style={{ color: '#15803d' }}>₹{wallet.available_balance.toFixed(2)}</strong></span>
                <span>Reserved: <strong style={{ color: '#b45309' }}>₹{wallet.reserved_balance.toFixed(2)}</strong></span>
                <span>Total: <strong>₹{wallet.total_balance.toFixed(2)}</strong></span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="hs-btn hs-btn-secondary hs-btn-sm"
                onClick={() => setTab('wallet')}
              >
                Wallet History
              </button>
              <button
                type="button"
                className="hs-btn hs-btn-primary hs-btn-sm"
                onClick={() => {
                  setTab('wallet');
                  setShowAddMoney(true);
                }}
              >
                + Add Money
              </button>
            </div>
          </section>
        )}

        {/* Village Pool Entry Card */}
        <section className="hs-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', color: '#266b46', fontWeight: 700 }}>
              <MapPin size={15} />
              <span>{villageDisplay}</span>
            </div>
            <h2 className="hs-title" style={{ fontSize: '1.08rem', margin: '4px 0 2px' }}>
              Buy Together &amp; Save
            </h2>
            <p className="hs-subtitle" style={{ margin: 0 }}>
              Browse your village catalog, select a product and brand, and join its live pool.
            </p>
          </div>
          <button type="button" className="hs-btn hs-btn-primary" onClick={() => onNavigate('/catalog')}>
            <ShoppingBag size={18} />
            <span>Join Live Pool</span>
          </button>
        </section>

        {/* Quick Actions */}
        <section className="hs-quick-grid" aria-label="Quick actions">
          <button type="button" className="hs-quick-btn" onClick={() => onNavigate('/catalog')}>
            <ShoppingBag size={22} />
            <span>Join Live Pool</span>
          </button>
          <button type="button" className={`hs-quick-btn ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
            <Package size={22} />
            <span>{t.myOrders}</span>
          </button>
          <button type="button" className={`hs-quick-btn ${tab === 'wallet' ? 'active' : ''}`} onClick={() => setTab('wallet')}>
            <Wallet size={22} />
            <span>Wallet</span>
          </button>
          <button type="button" className={`hs-quick-btn ${tab === 'savings' ? 'active' : ''}`} onClick={() => setTab('savings')}>
            <PiggyBank size={22} />
            <span>{t.mySavings}</span>
          </button>
          <button type="button" className={`hs-quick-btn ${tab === 'family' ? 'active' : ''}`} onClick={() => setTab('family')}>
            <Users size={22} />
            <span>{t.familyDetails}</span>
          </button>
          <button type="button" className="hs-quick-btn" onClick={handleVoiceOrder}>
            <Mic size={22} />
            <span>{t.voiceOrder}</span>
          </button>
        </section>

        {/* Tab: My Orders & Pickup */}
        {tab === 'orders' && (
          <div>
            <h2 className="hs-title" style={{ fontSize: '1.1rem', marginBottom: 10 }}>{t.myOrders}</h2>
            {orders.length === 0 ? (
              <div className="hs-card">
                <p style={{ margin: '0 0 12px' }}>No orders yet. Browse the catalog to join a live pool in {villageDisplay}.</p>
                <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" onClick={() => onNavigate('/catalog')}>
                  <ShoppingBag size={15} />
                  <span>Join Live Pool</span>
                </button>
              </div>
            ) : (
              orders.map((o) => (
                <article key={o.id} className="hs-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong>{o.product} ({o.brand})</strong>
                    <span className="hs-badge hs-badge-verified">{o.status}</span>
                  </div>
                  <div style={{ fontSize: '0.9rem', marginTop: 6, color: '#453b2f' }}>
                    Qty: <strong>{o.qty} {o.unit}</strong> • Hold: ₹{o.hold_amount}
                    {o.final_unit_price ? ` • Final: ₹${o.final_unit_price}/${o.unit}` : ` • Expected: ₹${o.expected_unit_price}/${o.unit}`}
                  </div>
                  <div style={{ fontSize: '0.85rem', marginTop: 4, color: '#52473a' }}>
                    Payment: <strong>{o.payment_status === 'captured' ? `Completed (Paid ₹${o.charged_amount})` : o.payment_status}</strong>
                    {o.refunded_amount > 0 && ` (Refunded ₹${o.refunded_amount})`}
                    {o.pickup_location && ` • Pickup: ${o.pickup_location}`}
                    {o.pickup_otp && (
                      <span style={{ marginLeft: 8, padding: '2px 6px', background: '#fef3c7', color: '#92400e', borderRadius: 4, fontWeight: 700 }}>
                        Pickup OTP: {o.pickup_otp}
                      </span>
                    )}
                  </div>
                  <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="hs-btn hs-btn-secondary hs-btn-sm"
                      onClick={() => onNavigate(`/pool/${o.pool_id}/live`)}
                    >
                      Open Live Pool
                    </button>
                    {(o.status === 'completed' || o.status === 'charged') && (
                      <button
                        type="button"
                        className="hs-btn hs-btn-primary hs-btn-sm"
                        onClick={async () => {
                          try {
                            const inv = await api<{
                              invoice_number: string;
                              issued_at: string;
                              order_id: string;
                              pool_id: string;
                              product_name: string;
                              brand: string;
                              unit: string;
                              qty: number;
                              shop_unit_price: number;
                              final_unit_price: number;
                              hold_amount: number;
                              charged_amount: number;
                              refunded_amount: number;
                              savings_amount: number;
                              payment_status: string;
                              delivery_status: string;
                              delivered_at: string | null;
                              pickup_location: string | null;
                              supplier_name: string;
                              family_name: string;
                              village_name: string;
                            }>(`/api/orders/${o.id}/invoice`);
                            const html = `<!doctype html><html><head><meta charset="utf-8"><title>${inv.invoice_number}</title><style>body{font-family:system-ui,sans-serif;max-width:680px;margin:32px auto;padding:24px;color:#1f2937}h1{margin:0;color:#14532d}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{padding:10px;border-bottom:1px solid #e5e7eb;text-align:left}th{background:#f8fafc}.meta{display:flex;justify-content:space-between;margin-top:16px;font-size:14px;color:#4b5563}.total{font-size:18px;font-weight:700;color:#14532d}</style></head><body><h1>Halli Santhe — Tax &amp; Delivery Invoice</h1><div class="meta"><div><strong>Invoice:</strong> ${inv.invoice_number}<br><strong>Family:</strong> ${inv.family_name}<br><strong>Village:</strong> ${inv.village_name}</div><div><strong>Date:</strong> ${new Date(inv.issued_at).toLocaleString()}<br><strong>Supplier:</strong> ${inv.supplier_name}<br><strong>Payment:</strong> ${inv.payment_status}</div></div><table><thead><tr><th>Item</th><th>Qty</th><th>Shop Price</th><th>Pool Price</th><th>Paid</th></tr></thead><tbody><tr><td>${inv.product_name} (${inv.brand})</td><td>${inv.qty} ${inv.unit}</td><td>₹${inv.shop_unit_price}/${inv.unit}</td><td>₹${inv.final_unit_price}/${inv.unit}</td><td>₹${inv.charged_amount}</td></tr></tbody></table><p style="margin-top:16px"><strong>Wallet Hold:</strong> ₹${inv.hold_amount} &nbsp;|&nbsp; <strong>Refunded to Wallet:</strong> ₹${inv.refunded_amount} &nbsp;|&nbsp; <strong>Community Savings:</strong> ₹${inv.savings_amount}</p><p class="total">Total Paid: ₹${inv.charged_amount}</p></body></html>`;
                            const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `${inv.invoice_number}.html`;
                            document.body.appendChild(a);
                            a.click();
                            a.remove();
                            URL.revokeObjectURL(url);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to download invoice');
                          }
                        }}
                      >
                        <Download size={14} />
                        <span>Download Invoice</span>
                      </button>
                    )}
                    {o.status === 'held' && (!o.pool_state || !['CONFIRMED', 'IN_DELIVERY', 'COMPLETED', 'SETTLED'].includes(o.pool_state)) && (
                      <button
                        type="button"
                        className="hs-btn hs-btn-secondary hs-btn-sm"
                        style={{ color: '#b91c1c' }}
                        onClick={async () => {
                          try {
                            await api(`/api/orders/${o.id}/cancel`, { method: 'POST' });
                            await load();
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Failed to cancel order');
                          }
                        }}
                      >
                        Cancel &amp; Release Wallet
                      </button>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        )}

        {/* Tab: Household Wallet */}
        {tab === 'wallet' && (
          <HouseholdWalletTab
            wallet={wallet}
            transactions={walletTxs}
            txFilter={txFilter}
            onFilterChange={(next) => {
              setTxFilter(next);
              void loadWalletOnly(next);
            }}
            onRefresh={async () => {
              await loadWalletOnly(txFilter);
            }}
            showAddMoneyModal={showAddMoney}
            onToggleAddMoneyModal={setShowAddMoney}
          />
        )}

        {/* Tab: My Savings */}
        {tab === 'savings' && (
          <div>
            <h2 className="hs-title" style={{ fontSize: '1.1rem', marginBottom: 10 }}>{t.mySavings}</h2>
            <div className="hs-card">
              <div className="hs-price-row">
                <div>
                  <span className="hs-stat-label">{t.totalSavings}</span>
                  <span className="hs-stat-val" style={{ color: '#266b46' }}>₹{savings.total_savings}</span>
                </div>
                <div>
                  <span className="hs-stat-label">{t.monthlySavings}</span>
                  <span className="hs-stat-val">₹{savings.monthly_savings}</span>
                </div>
                <div>
                  <span className="hs-stat-label">{t.completedOrders}</span>
                  <span className="hs-stat-val">{savings.completed_orders}</span>
                </div>
              </div>
              {savings.by_product.length === 0 ? (
                <p style={{ fontSize: '0.9rem', color: '#52473a' }}>
                  Savings are calculated automatically when pools are awarded and settled.
                </p>
              ) : (
                savings.by_product.map((row) => (
                  <div key={`${row.product}-${row.brand}`} style={{ padding: '8px 0', borderTop: '1px solid #ece3d2' }}>
                    <strong>{row.product} ({row.brand})</strong> — Saved <strong>₹{row.saved}</strong> across {row.orders} order(s)
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab: Family & Household Info */}
        {tab === 'family' && (
          <div>
            <h2 className="hs-title" style={{ fontSize: '1.1rem', marginBottom: 10 }}>{t.familyDetails}</h2>
            <div className="hs-card">
              <p><strong>Family Name:</strong> {family?.family_name ?? '—'}</p>
              <p><strong>Family Code:</strong> {family?.family_code ?? '—'}</p>
              <p><strong>Members:</strong> {family?.member_count ?? 1}</p>
              {family?.member_names && family.member_names.length > 0 && (
                <p><strong>Member Names:</strong> {family.member_names.join(', ')}</p>
              )}
              <p><strong>Verification Status:</strong> {family?.verification_status ?? state}</p>
              <p><strong>Household Code:</strong> {household?.household_code ?? '—'}</p>
              <p><strong>Village:</strong> {village?.name ?? household?.village ?? '—'}</p>
            </div>

            {pending_member_requests.length > 0 && family && (
              <div className="hs-card">
                <h3 style={{ marginBottom: 10 }}>Pending Member Requests</h3>
                {pending_member_requests.map((req) => (
                  <div key={req.id} className="hs-row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <div>
                      <strong>{req.user_name ?? req.user_phone}</strong> ({req.relationship})
                    </div>
                    <div className="hs-row">
                      <button
                        type="button"
                        className="hs-btn hs-btn-primary hs-btn-sm"
                        onClick={async () => {
                          await decideMemberRequest(family.id, req.id, true);
                          load();
                        }}
                      >
                        <Check size={16} />
                      </button>
                      <button
                        type="button"
                        className="hs-btn hs-btn-danger hs-btn-sm"
                        onClick={async () => {
                          await decideMemberRequest(family.id, req.id, false);
                          load();
                        }}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab: Notifications */}
        {tab === 'notifications' && (
          <div>
            <h2 className="hs-title" style={{ fontSize: '1.1rem', marginBottom: 10 }}>{t.notifications}</h2>
            {notifications.length === 0 ? (
              <div className="hs-card">No notifications yet.</div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className="hs-card"
                  style={{ opacity: n.is_read ? 0.72 : 1 }}
                  onClick={async () => {
                    if (!n.is_read) {
                      await markNotificationRead(n.id);
                      load();
                    }
                  }}
                >
                  <strong>{n.title}</strong>
                  <p style={{ fontSize: '0.9rem', marginTop: 4 }}>{n.message}</p>
                </div>
              ))
            )}
          </div>
        )}
      </main>

      <nav className="hs-bottom-nav" aria-label="Villager navigation">
        <button type="button" className="hs-bottom-btn" onClick={() => onNavigate('/catalog')}>
          <ShoppingBag size={20} />
          <span>Join Live Pool</span>
        </button>
        <button type="button" className={`hs-bottom-btn ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
          <Package size={20} />
          <span>{t.myOrders}</span>
        </button>
        <button type="button" className={`hs-bottom-btn ${tab === 'wallet' ? 'active' : ''}`} onClick={() => setTab('wallet')}>
          <Wallet size={20} />
          <span>Wallet</span>
        </button>
        <button type="button" className={`hs-bottom-btn ${tab === 'savings' ? 'active' : ''}`} onClick={() => setTab('savings')}>
          <PiggyBank size={20} />
          <span>{t.mySavings}</span>
        </button>
        <button type="button" className={`hs-bottom-btn ${tab === 'family' ? 'active' : ''}`} onClick={() => setTab('family')}>
          <Home size={20} />
          <span>{t.familyDetails}</span>
        </button>
      </nav>
    </div>
  );
}
