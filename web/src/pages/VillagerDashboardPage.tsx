import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  ChevronRight,
  Download,
  Globe,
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
import { BrandLogo } from '../components/BrandLogo';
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
import { TopWalletPill } from '../components/wallet/TopWalletPill';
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
            <BrandLogo size={28} />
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

  const { dashboard_state: state, user, village, household, family, pools: areaPools = [], orders, savings, notifications, pending_member_requests } = data;
  const activeAreaPools = areaPools.filter((p) =>
    ['OPEN', 'TARGET_REACHED', 'EXTENDED'].includes(String(p.state || '').toUpperCase())
  );
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const isVerifier = user.role === 'CAPTAIN' || user.role === 'ADMIN' || ((user.role === 'SHG' || user.role === 'GRAM_SEVAK') && user.is_authorized_verifier);
  const villageDisplay = village?.name ?? user.village_name ?? 'Your Village';
  const activeTabLabel =
    tab === 'orders'
      ? t.myOrders
      : tab === 'wallet'
      ? 'Wallet'
      : tab === 'savings'
      ? t.mySavings
      : tab === 'family'
      ? t.familyDetails
      : t.notifications;

  return (
    <div className="vd-shell">
      {/* Left Dark-Green Sidebar */}
      <aside className="vd-sidebar" aria-label="Marketplace navigation">
        <div>
          <button type="button" className="vd-brand-btn" onClick={() => onNavigate('/')}>
            <span className="vd-brand-icon" style={{ background: 'transparent' }}>
              <BrandLogo size={32} />
            </span>
            <span className="vd-brand-text">{t.brandTitle}</span>
          </button>

          <div className="vd-nav-label">Marketplace</div>
          <nav className="vd-nav-list">
            <button type="button" className="vd-nav-item" onClick={() => onNavigate('/catalog')}>
              <span className="vd-nav-item-left">
                <ShoppingBag size={16} />
                <span>Join Live Pool</span>
              </span>
            </button>
            <button
              type="button"
              className={`vd-nav-item ${tab === 'orders' ? 'active' : ''}`}
              onClick={() => setTab('orders')}
            >
              <span className="vd-nav-item-left">
                <Package size={16} />
                <span>{t.myOrders}</span>
              </span>
              {tab === 'orders' && <ChevronRight size={14} />}
            </button>
            <button
              type="button"
              className={`vd-nav-item ${tab === 'wallet' ? 'active' : ''}`}
              onClick={() => setTab('wallet')}
            >
              <span className="vd-nav-item-left">
                <Wallet size={16} />
                <span>Wallet</span>
              </span>
              {tab === 'wallet' && <ChevronRight size={14} />}
            </button>
            <button
              type="button"
              className={`vd-nav-item ${tab === 'savings' ? 'active' : ''}`}
              onClick={() => setTab('savings')}
            >
              <span className="vd-nav-item-left">
                <PiggyBank size={16} />
                <span>{t.mySavings}</span>
              </span>
              {tab === 'savings' && <ChevronRight size={14} />}
            </button>
            <button
              type="button"
              className={`vd-nav-item ${tab === 'family' ? 'active' : ''}`}
              onClick={() => setTab('family')}
            >
              <span className="vd-nav-item-left">
                <Users size={16} />
                <span>{t.familyDetails}</span>
              </span>
              {tab === 'family' && <ChevronRight size={14} />}
            </button>
          </nav>
        </div>

        <div className="vd-sidebar-voice">
          <button type="button" className="vd-voice-btn" onClick={handleVoiceOrder}>
            <Mic size={15} />
            <span>{t.voiceOrder}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="vd-main">
        <header className="vd-topbar">
          <div className="vd-breadcrumb">
            <span>Marketplace</span>
            <ChevronRight size={13} />
            <strong>{activeTabLabel}</strong>
          </div>

          <div className="vd-topbar-actions">
            <TopWalletPill onNavigate={onNavigate} variant="light" />
            <div className="vd-lang-wrap">
              <Globe size={14} />
              <select
                aria-label="Language"
                className="vd-lang-select"
                value={lang}
                onChange={(e) => handleLanguageSelect(e.target.value as AppLanguage)}
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>{opt.nativeName}</option>
                ))}
              </select>
            </div>
            {isVerifier && (
              <button
                type="button"
                className="vd-icon-btn"
                onClick={() => onNavigate('/verifier')}
                title="Verifier Dashboard"
              >
                <ShieldCheck size={16} />
              </button>
            )}
            <button
              type="button"
              className="vd-icon-btn"
              onClick={() => setTab('notifications')}
              aria-label="Notifications"
            >
              <Bell size={15} />
              {unreadCount > 0 && <span className="vd-notif-pill">{unreadCount}</span>}
            </button>
            <button
              type="button"
              className="vd-icon-btn"
              onClick={async () => {
                await logoutSession();
                onNavigate('/login');
              }}
              aria-label={t.logout}
              title={t.logout}
            >
              <LogOut size={15} />
            </button>
          </div>
        </header>

        <main className="vd-content">
          {/* Household Overview Header */}
          <section>
            <div className="vd-hero-eyebrow">Household Overview</div>
            <h1 className="vd-hero-title">Namaste, {user.name}</h1>
            <div className="vd-hero-sub">
              <span>
                {family ? `${family.family_name} • ` : ''}
                {villageDisplay}
              </span>
              <span
                className={`vd-verified-pill ${
                  state === 'FAMILY_VERIFIED'
                    ? ''
                    : state === 'FAMILY_REJECTED' || state === 'FAMILY_SUSPENDED'
                    ? 'danger'
                    : 'warn'
                }`}
              >
                {state === 'FAMILY_VERIFIED' ? (
                  <>
                    <Check size={11} />
                    <span>Verified</span>
                  </>
                ) : (
                  family?.verification_status ?? state
                )}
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

          {/* Two-Column Hero: Buy Together & Save Banner + Household Wallet */}
          <section className="vd-top-grid">
            <div className="vd-banner">
              <div>
                <div className="vd-banner-loc">
                  <MapPin size={12} />
                  <span>{villageDisplay}</span>
                </div>
                <h2 className="vd-banner-title">Buy Together &amp; Save</h2>
                <p className="vd-banner-desc">
                  Browse your village catalog, select a product and brand, and join its live pool.
                </p>
                <button type="button" className="vd-banner-cta" onClick={() => onNavigate('/catalog')}>
                  <span>Join Live Pool</span>
                  <ArrowRight size={15} />
                </button>
              </div>

              <div className="vd-banner-art" aria-hidden="true">
                <svg viewBox="0 0 140 130" fill="none" className="w-full h-full">
                  <path d="M18 122 V62 C18 30 41 8 70 8 C99 8 122 30 122 62 V122 Z" fill="#D4A64A" opacity="0.88" />
                  <ellipse cx="70" cy="60" rx="22" ry="18" fill="#1C4D36" />
                  <path d="M52 58 C46 40 60 28 70 36 C80 28 94 40 88 58 Z" fill="#2A6E4D" />
                  <circle cx="56" cy="64" r="10" fill="#D95E38" />
                  <circle cx="72" cy="68" r="11" fill="#E37B35" />
                  <rect x="82" y="38" width="16" height="34" rx="5" fill="#F2EFE4" />
                  <rect x="85" y="34" width="10" height="5" rx="2" fill="#C9A24D" />
                  <path d="M30 70 H110 L101 116 C100 120 96 122 92 122 H48 C44 122 40 120 39 116 Z" fill="#EFE4CC" />
                  <path d="M27 66 H113 V74 H27 Z" rx="3" fill="#DECBA4" />
                  <path d="M35 84 H105 M37 96 H103 M39 108 H101" stroke="#CBB68C" strokeWidth="2" />
                  <path d="M50 74 V120 M70 74 V120 M90 74 V120" stroke="#CBB68C" strokeWidth="2" />
                </svg>
              </div>
            </div>

            <div className="vd-wallet-card">
              <div className="vd-wallet-head">
                <span className="vd-wallet-icon">
                  <Wallet size={15} />
                </span>
                <span>Household wallet</span>
              </div>

              <div>
                <div className="vd-wallet-label">Available balance</div>
                <div className="vd-wallet-amount">
                  ₹{(wallet?.available_balance ?? 0).toFixed(2)}
                </div>
              </div>

              <div className="vd-wallet-meta">
                <span>
                  Reserved <strong className="reserved">₹{(wallet?.reserved_balance ?? 0).toFixed(2)}</strong>
                </span>
                <span>
                  Total <strong className="total">₹{(wallet?.total_balance ?? 0).toFixed(2)}</strong>
                </span>
              </div>

              <div className="vd-wallet-actions">
                <button type="button" className="vd-btn-outline" onClick={() => setTab('wallet')}>
                  Wallet History
                </button>
                <button
                  type="button"
                  className="vd-btn-solid"
                  onClick={() => {
                    setTab('wallet');
                    setShowAddMoney(true);
                  }}
                >
                  + Add Money
                </button>
              </div>
            </div>
          </section>

          {/* Tab: My Orders & Pickup */}
          {tab === 'orders' && (
            <>
              {activeAreaPools.length > 0 && (
                <section style={{ marginBottom: 20 }}>
                  <div className="vd-section-head">
                    <h2 className="vd-section-title">Active Pools in {villageDisplay}</h2>
                    <span className="vd-count-pill">{activeAreaPools.length} pools</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                    {activeAreaPools.map((ap) => {
                      const moq = Number(ap.minimum_quantity ?? 0);
                      const collected = Number(ap.total_qty ?? 0);
                      const remaining = moq > 0 ? Math.max(0, Math.round((moq - collected) * 100) / 100) : 0;
                      const pct = ap.progress_pct ?? (moq > 0 ? Math.min(100, Math.round((collected / moq) * 1000) / 10) : 100);
                      const unitPriceVal = ap.current_unit_price ?? ap.shop_price;
                      return (
                        <article key={String(ap.id)} className="vd-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                            {ap.images && ap.images[0] && (
                              <img
                                src={ap.images[0]}
                                alt={ap.product}
                                style={{ width: 48, height: 48, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                              />
                            )}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                                <strong>{ap.product} ({ap.brand})</strong>
                                <span className="hs-badge hs-badge-verified">{ap.state.replace(/_/g, ' ')}</span>
                              </div>
                              <div style={{ fontSize: '0.82rem', color: '#5b5246' }}>
                                {ap.supplier_name ? `${ap.supplier_name} · ` : ''}{ap.village}
                              </div>
                            </div>
                          </div>
                          <div style={{ fontSize: '0.85rem', display: 'flex', justifyContent: 'space-between' }}>
                            <span>Price: <strong>₹{unitPriceVal}/{ap.unit}</strong></span>
                            <span>Collected: <strong>{collected}/{moq > 0 ? moq : '—'} {ap.unit}</strong></span>
                          </div>
                          {moq > 0 && (
                            <div>
                              <div style={{ height: 7, borderRadius: 999, background: '#e5e0d5', overflow: 'hidden' }}>
                                <div style={{ height: '100%', width: `${Math.min(100, pct)}%`, background: ap.moq_reached ? '#16a34a' : '#2563eb' }} />
                              </div>
                              <div style={{ fontSize: '0.78rem', color: '#5b5246', marginTop: 4, display: 'flex', justifyContent: 'space-between' }}>
                                <span>{pct}% of MOQ ({ap.households} households)</span>
                                <span>{remaining > 0 ? `${remaining} ${ap.unit} needed` : 'MOQ reached'}</span>
                              </div>
                            </div>
                          )}
                          {ap.closes_at && (
                            <div style={{ fontSize: '0.78rem', color: '#6b6256' }}>
                              Deadline: {new Date(ap.closes_at).toLocaleDateString()}
                            </div>
                          )}
                          <button
                            type="button"
                            className="vd-btn-solid"
                            onClick={() => onNavigate(`/pool/${ap.id}/live`)}
                          >
                            View &amp; Join Pool
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
              <section>
                <div className="vd-section-head">
                  <h2 className="vd-section-title">{t.myOrders}</h2>
                <span className="vd-count-pill">{orders.length} orders</span>
              </div>
              {orders.length === 0 ? (
                <div className="vd-empty-card">
                  <div className="vd-empty-icon">
                    <Package size={19} />
                  </div>
                  <div className="vd-empty-title">No orders yet</div>
                  <div className="vd-empty-desc">
                    Browse the catalog to join a live pool in {villageDisplay}.
                  </div>
                  <button type="button" className="vd-btn-outline" onClick={() => onNavigate('/catalog')}>
                    Browse catalog →
                  </button>
                </div>
              ) : (
                orders.map((o) => (
                  <article key={o.id} className="vd-card">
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
              </section>
            </>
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
            <section>
              <div className="vd-section-head">
                <h2 className="vd-section-title">{t.mySavings}</h2>
              </div>
              <div className="vd-card">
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
            </section>
          )}

          {/* Tab: Family & Household Info */}
          {tab === 'family' && (
            <section>
              <div className="vd-section-head">
                <h2 className="vd-section-title">{t.familyDetails}</h2>
              </div>
              <div className="vd-card">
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
                <div className="vd-card">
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
            </section>
          )}

          {/* Tab: Notifications */}
          {tab === 'notifications' && (
            <section>
              <div className="vd-section-head">
                <h2 className="vd-section-title">{t.notifications}</h2>
              </div>
              {notifications.length === 0 ? (
                <div className="vd-card">No notifications yet.</div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className="vd-card"
                    style={{ opacity: n.is_read ? 0.72 : 1, cursor: n.is_read ? 'default' : 'pointer' }}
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
              </section>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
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
