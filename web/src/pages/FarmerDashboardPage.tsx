import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Edit3,
  History,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Package,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Trash2,
  User,
  Warehouse,
  XCircle,
} from 'lucide-react';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../data/i18n';
import { BrandLogo } from '../components/BrandLogo';
import { HalliSantheLoader } from '../components/HalliSantheLoader';
import {
  acceptFarmerOrder,
  createFarmerProduce,
  deleteFarmerProduce,
  fetchFarmerCategories,
  fetchFarmerDashboard,
  fetchFarmerEarnings,
  fetchFarmerOrders,
  fetchFarmerProduce,
  rejectFarmerOrder,
  updateFarmerOrderStatus,
  updateFarmerProduce,
  type DirectFarmerOrder,
  type FarmerDashboardMetrics,
  type FarmerEarningsResponse,
  type FarmerProduceItem,
} from '../lib/farmerApi';
import { logoutSession } from '../lib/onboardingApi';
import type { SupplierProfile } from '../lib/supplierApi';
import '../styles/villager.css';

interface FarmerDashboardPageProps {
  lang: AppLanguage;
  onLangChange: (lang: AppLanguage) => void;
  onNavigate: (to: string) => void;
}

type FarmerTab =
  | 'overview'
  | 'produce'
  | 'add'
  | 'incoming'
  | 'history'
  | 'stock'
  | 'earnings'
  | 'profile';

const UNIT_LABELS: Record<string, string> = {
  kg: 'Kilogram (kg)',
  quintal: 'Quintal',
  ton: 'Ton',
  gram: 'Gram (g)',
  dozen: 'Dozen',
  bunch: 'Bunch',
  crate: 'Crate',
  piece: 'Piece',
  litre: 'Litre',
};

function badgeColor(status: string): string {
  const s = (status || '').toUpperCase();
  if (s === 'AVAILABLE' || s === 'COMPLETED' || s === 'VERIFIED' || s === 'CAPTURED') return '#15803d';
  if (s === 'PENDING' || s === 'PAUSED' || s === 'RESERVED') return '#b45309';
  if (s === 'CONFIRMED' || s === 'PREPARING' || s === 'READY_FOR_PICKUP' || s === 'DISPATCHED') return '#0369a1';
  if (s === 'REJECTED' || s === 'CANCELLED' || s === 'UNAVAILABLE' || s === 'SUSPENDED') return '#b91c1c';
  return '#475569';
}

export function FarmerDashboardPage({ lang, onLangChange, onNavigate }: FarmerDashboardPageProps) {
  const [tab, setTab] = useState<FarmerTab>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [farmer, setFarmer] = useState<SupplierProfile | null>(null);
  const [metrics, setMetrics] = useState<FarmerDashboardMetrics | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [units, setUnits] = useState<string[]>(Object.keys(UNIT_LABELS));
  const [produceList, setProduceList] = useState<FarmerProduceItem[]>([]);
  const [orders, setOrders] = useState<DirectFarmerOrder[]>([]);
  const [earnings, setEarnings] = useState<FarmerEarningsResponse | null>(null);

  const [searchQ, setSearchQ] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  // Add / Edit Produce form state
  const [editingId, setEditingId] = useState<string | number | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('Vegetables');
  const [formUnit, setFormUnit] = useState('kg');
  const [formPrice, setFormPrice] = useState('');
  const [formStock, setFormStock] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formImage, setFormImage] = useState('');
  const [formHarvestDate, setFormHarvestDate] = useState('');
  const [formAvailDate, setFormAvailDate] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formStatus, setFormStatus] = useState<'AVAILABLE' | 'PAUSED' | 'UNAVAILABLE'>('AVAILABLE');

  // Stock quick-edit state
  const [stockEdits, setStockEdits] = useState<Record<string, string>>({});

  // Reject reason modal/inline state
  const [rejectingOrderId, setRejectingOrderId] = useState<string | number | null>(null);
  const [rejectReason, setRejectReason] = useState('Insufficient harvest quality/quantity today');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashRes, catRes, prodRes, ordRes, earnRes] = await Promise.all([
        fetchFarmerDashboard(),
        fetchFarmerCategories(),
        fetchFarmerProduce({ q: searchQ || undefined, category: catFilter }),
        fetchFarmerOrders('ALL'),
        fetchFarmerEarnings(),
      ]);
      setFarmer(dashRes.farmer);
      setMetrics(dashRes.metrics);
      setCategories(catRes.categories);
      if (catRes.units?.length) setUnits(catRes.units);
      setProduceList(prodRes.items);
      setOrders(ordRes.orders);
      setEarnings(earnRes);
      if (!formLocation && dashRes.farmer?.village_or_town) {
        setFormLocation(dashRes.farmer.village_or_town);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load farmer dashboard');
    } finally {
      setLoading(false);
    }
  }, [searchQ, catFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const resetForm = () => {
    setEditingId(null);
    setFormName('');
    setFormCategory(categories[0] || 'Vegetables');
    setFormUnit('kg');
    setFormPrice('');
    setFormStock('');
    setFormDesc('');
    setFormImage('');
    setFormHarvestDate('');
    setFormAvailDate('');
    setFormStatus('AVAILABLE');
  };

  const handleSaveProduce = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        name: formName.trim(),
        category: formCategory,
        unit: formUnit,
        selling_price: Number(formPrice),
        available_stock: Number(formStock),
        description: formDesc.trim() || undefined,
        images: formImage.trim() ? [formImage.trim()] : [],
        harvest_date: formHarvestDate || undefined,
        expected_availability_date: formAvailDate || undefined,
        farm_location: formLocation.trim() || undefined,
        availability_status: formStatus,
      };
      if (editingId !== null) {
        await updateFarmerProduce(editingId, payload);
        setNotice('Produce listing updated.');
      } else {
        await createFarmerProduce(payload);
        setNotice('New produce listing published to Direct from Farmers Marketplace.');
      }
      resetForm();
      setTab('produce');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save produce');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (item: FarmerProduceItem) => {
    setEditingId(item.id);
    setFormName(item.name);
    setFormCategory(item.category);
    setFormUnit(item.unit);
    setFormPrice(String(item.selling_price));
    setFormStock(String(item.available_stock));
    setFormDesc(item.description || '');
    setFormImage(item.images?.[0] || '');
    setFormHarvestDate(item.harvest_date || '');
    setFormAvailDate(item.expected_availability_date || '');
    setFormLocation(item.farm_location || item.farmer_village || '');
    setFormStatus((item.availability_status as 'AVAILABLE' | 'PAUSED' | 'UNAVAILABLE') || 'AVAILABLE');
    setTab('add');
  };

  const handleTogglePause = async (item: FarmerProduceItem) => {
    setBusy(true);
    setError(null);
    try {
      const next = item.availability_status === 'PAUSED' ? 'AVAILABLE' : 'PAUSED';
      await updateFarmerProduce(item.id, { availability_status: next });
      setNotice(`Listing ${next === 'PAUSED' ? 'paused' : 'resumed'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickStockSave = async (item: FarmerProduceItem) => {
    const raw = stockEdits[String(item.id)];
    if (raw === undefined) return;
    const qty = Number(raw);
    if (!Number.isFinite(qty) || qty < 0) {
      setError('Enter a valid non-negative stock quantity');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateFarmerProduce(item.id, {
        available_stock: qty,
        availability_status: qty > 0 ? 'AVAILABLE' : 'UNAVAILABLE',
      });
      setNotice(`Updated stock for ${item.name} to ${qty} ${item.unit}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stock');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProduce = async (item: FarmerProduceItem) => {
    setBusy(true);
    setError(null);
    try {
      await deleteFarmerProduce(item.id);
      setNotice(`Deleted ${item.name}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete produce');
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptOrder = async (orderId: string | number) => {
    setBusy(true);
    setError(null);
    try {
      await acceptFarmerOrder(orderId);
      setNotice('Order confirmed.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept order');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectOrder = async (orderId: string | number) => {
    setBusy(true);
    setError(null);
    try {
      await rejectFarmerOrder(orderId, rejectReason);
      setRejectingOrderId(null);
      setNotice('Order rejected and buyer wallet reservation released.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject order');
    } finally {
      setBusy(false);
    }
  };

  const handleOrderStatus = async (
    orderId: string | number,
    next: 'PREPARING' | 'READY_FOR_PICKUP' | 'DISPATCHED' | 'COMPLETED'
  ) => {
    setBusy(true);
    setError(null);
    try {
      await updateFarmerOrderStatus(orderId, next);
      setNotice(`Order marked as ${next.replace(/_/g, ' ')}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update order status');
    } finally {
      setBusy(false);
    }
  };

  const incomingOrders = orders.filter((o) =>
    ['PENDING', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'DISPATCHED'].includes(o.status)
  );
  const historyOrders = orders.filter((o) => ['COMPLETED', 'REJECTED', 'CANCELLED'].includes(o.status));

  const navItems: Array<{ key: FarmerTab; label: string; icon: typeof LayoutDashboard; badge?: number }> = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'produce', label: 'My Produce', icon: Package },
    { key: 'add', label: editingId ? 'Edit Produce' : 'Add Produce', icon: Plus },
    { key: 'incoming', label: 'Incoming Orders', icon: ClipboardList, badge: incomingOrders.length },
    { key: 'history', label: 'Order History', icon: History },
    { key: 'stock', label: 'Stock & Availability', icon: Warehouse },
    { key: 'earnings', label: 'Earnings', icon: IndianRupee },
    { key: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="villager-page" data-testid="farmer-dashboard-page">
      <header className="villager-topbar">
        <div className="villager-topbar-left">
          <button type="button" className="btn-ghost" onClick={() => onNavigate('/')}>
            <ArrowLeft size={16} />
            <span>Home</span>
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BrandLogo size={34} />
            <div>
              <strong style={{ fontSize: 16 }}>Halli Santhe — Farmer Portal</strong>
              <div style={{ fontSize: 12, color: '#64748b' }}>
                {farmer?.owner_name || farmer?.name || 'Farmer Account'}
                {farmer?.village_or_town ? ` · ${farmer.village_or_town}` : ''}
              </div>
            </div>
          </div>
        </div>

        <div className="villager-topbar-right" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" className="btn-ghost" onClick={() => onNavigate('/farmers-market')}>
            <Sprout size={15} />
            <span>Direct Marketplace</span>
          </button>
          <select
            aria-label="Language"
            value={lang}
            onChange={(e) => onLangChange(e.target.value as AppLanguage)}
            className="input-sm"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.nativeName}
              </option>
            ))}
          </select>
          <button type="button" className="btn-ghost" onClick={loadAll} disabled={loading || busy}>
            <RefreshCw size={15} />
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={async () => {
              await logoutSession();
              onNavigate('/login');
            }}
          >
            <LogOut size={15} />
            <span>Logout</span>
          </button>
        </div>
      </header>

      <div style={{ maxWidth: 1200, margin: '20px auto', padding: '0 16px' }}>
        <nav
          aria-label="Farmer dashboard navigation"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 20,
            paddingBottom: 12,
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  if (item.key !== 'add' && editingId) resetForm();
                  setTab(item.key);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: active ? '1px solid #15803d' : '1px solid #cbd5e1',
                  background: active ? '#15803d' : '#ffffff',
                  color: active ? '#ffffff' : '#1e293b',
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                <Icon size={16} />
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    style={{
                      background: active ? '#ffffff' : '#15803d',
                      color: active ? '#15803d' : '#ffffff',
                      borderRadius: 999,
                      padding: '1px 7px',
                      fontSize: 12,
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {error && (
          <div style={{ padding: 12, marginBottom: 16, borderRadius: 10, background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' }}>
            {error}
          </div>
        )}
        {notice && (
          <div style={{ padding: 12, marginBottom: 16, borderRadius: 10, background: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0' }}>
            {notice}
          </div>
        )}

        {loading ? (
          <HalliSantheLoader fullScreen={false} subtitle="LOADING FARMER DASHBOARD" />
        ) : (
          <>
            {tab === 'overview' && metrics && (
              <section aria-label="Farmer Overview">
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: 14,
                    marginBottom: 20,
                  }}
                >
                  {[
                    { label: 'Active Produce Listings', value: metrics.active_listings, sub: `of ${metrics.total_listings} total` },
                    { label: 'Available Quantity', value: metrics.available_quantity, sub: 'across active listings' },
                    { label: 'Total Orders Received', value: metrics.total_orders, sub: 'direct buyer orders' },
                    { label: 'Pending Orders', value: metrics.pending_orders, sub: 'awaiting your confirmation' },
                    { label: 'Confirmed / Active', value: metrics.confirmed_orders, sub: 'preparing or ready' },
                    { label: 'Completed Orders', value: metrics.completed_orders, sub: `${metrics.sold_quantity} units sold` },
                    { label: 'Completed Revenue', value: `₹${metrics.revenue.toFixed(2)}`, sub: 'from captured payments' },
                  ].map((kpi) => (
                    <div key={kpi.label} className="card" style={{ padding: 16 }}>
                      <div style={{ fontSize: 13, color: '#64748b', marginBottom: 6 }}>{kpi.label}</div>
                      <div style={{ fontSize: 26, fontWeight: 700, color: '#0f172a' }}>{kpi.value}</div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{kpi.sub}</div>
                    </div>
                  ))}
                </div>

                <div className="card" style={{ padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>Sell your harvest directly to village buyers</h3>
                    <p style={{ margin: '4px 0 0', color: '#475569', fontSize: 14 }}>
                      List your produce with your own price and unit. Buyers order directly from you with no pool MOQ required.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      resetForm();
                      setTab('add');
                    }}
                  >
                    <Plus size={16} /> Add New Produce
                  </button>
                </div>
              </section>
            )}

            {tab === 'produce' && (
              <section aria-label="My Produce">
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
                  <input
                    type="search"
                    placeholder="Search produce..."
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1', minWidth: 220 }}
                  />
                  <select
                    value={catFilter}
                    onChange={(e) => setCatFilter(e.target.value)}
                    style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
                  >
                    <option value="all">All Categories</option>
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      resetForm();
                      setTab('add');
                    }}
                  >
                    <Plus size={16} /> Add Produce
                  </button>
                </div>

                {produceList.length === 0 ? (
                  <div className="card" style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>
                    No produce listings yet. Click "Add Produce" to publish your first farm item.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 14 }}>
                    {produceList.map((item) => (
                      <div key={String(item.id)} className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {item.images?.[0] && (
                          <img
                            src={item.images[0]}
                            alt={item.name}
                            style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 8 }}
                          />
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                          <div>
                            <strong style={{ fontSize: 16 }}>{item.name}</strong>
                            <div style={{ fontSize: 12, color: '#64748b' }}>{item.category}</div>
                          </div>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '3px 8px',
                              borderRadius: 999,
                              color: '#fff',
                              background: badgeColor(item.availability_status),
                            }}
                          >
                            {item.availability_status}
                          </span>
                        </div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: '#15803d' }}>
                          ₹{item.selling_price} / {item.unit}
                        </div>
                        <div style={{ fontSize: 13, color: '#334155' }}>
                          Available: <strong>{item.available_stock} {item.unit}</strong>
                          {item.reserved_stock > 0 ? ` (${item.reserved_stock} reserved)` : ''}
                        </div>
                        {item.harvest_date && (
                          <div style={{ fontSize: 12, color: '#64748b' }}>Harvested: {item.harvest_date}</div>
                        )}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 6 }}>
                          <button type="button" className="btn-ghost" onClick={() => startEdit(item)}>
                            <Edit3 size={14} /> Edit
                          </button>
                          <button type="button" className="btn-ghost" onClick={() => handleTogglePause(item)} disabled={busy}>
                            {item.availability_status === 'PAUSED' ? <PlayCircle size={14} /> : <PauseCircle size={14} />}
                            <span>{item.availability_status === 'PAUSED' ? 'Resume' : 'Pause'}</span>
                          </button>
                          <button type="button" className="btn-ghost" onClick={() => handleDeleteProduce(item)} disabled={busy}>
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === 'add' && (
              <section aria-label={editingId ? 'Edit Produce' : 'Add Produce'}>
                <form className="card" onSubmit={handleSaveProduce} style={{ padding: 20, maxWidth: 680, display: 'grid', gap: 14 }}>
                  <h2 style={{ margin: 0 }}>{editingId ? 'Edit Produce Listing' : 'Add New Farm Produce'}</h2>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <label style={{ display: 'grid', gap: 4 }}>
                      <span>Crop / Produce Name *</span>
                      <input required value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="e.g. Fresh Tomato" style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                    </label>
                    <label style={{ display: 'grid', gap: 4 }}>
                      <span>Agricultural Category *</span>
                      <select value={formCategory} onChange={(e) => setFormCategory(e.target.value)} style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }}>
                        {categories.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                    <label style={{ display: 'grid', gap: 4 }}>
                      <span>Available Quantity *</span>
                      <input type="number" step="0.01" min="0" required value={formStock} onChange={(e) => setFormStock(e.target.value)} placeholder="e.g. 50" style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                    </label>
                    <label style={{ display: 'grid', gap: 4 }}>
                      <span>Measurement Unit *</span>
                      <select value={formUnit} onChange={(e) => setFormUnit(e.target.value)} style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }}>
                        {units.map((u) => (
                          <option key={u} value={u}>{UNIT_LABELS[u] || u}</option>
                        ))}
                      </select>
                    </label>
                    <label style={{ display: 'grid', gap: 4 }}>
                      <span>Selling Price (₹ per unit) *</span>
                      <input type="number" step="0.01" min="0.01" required value={formPrice} onChange={(e) => setFormPrice(e.target.value)} placeholder="e.g. 32" style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                    </label>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <label style={{ display: 'grid', gap: 4 }}>
                      <span>Harvest Date</span>
                      <input type="date" value={formHarvestDate} onChange={(e) => setFormHarvestDate(e.target.value)} style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                    </label>
                    <label style={{ display: 'grid', gap: 4 }}>
                      <span>Expected Availability Date</span>
                      <input type="date" value={formAvailDate} onChange={(e) => setFormAvailDate(e.target.value)} style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                    </label>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <label style={{ display: 'grid', gap: 4 }}>
                      <span>Farm / Village Location</span>
                      <input value={formLocation} onChange={(e) => setFormLocation(e.target.value)} placeholder="e.g. Chinnapura" style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                    </label>
                    <label style={{ display: 'grid', gap: 4 }}>
                      <span>Listing Status</span>
                      <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as 'AVAILABLE' | 'PAUSED' | 'UNAVAILABLE')} style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }}>
                        <option value="AVAILABLE">Available</option>
                        <option value="PAUSED">Paused</option>
                        <option value="UNAVAILABLE">Unavailable</option>
                      </select>
                    </label>
                  </div>

                  <label style={{ display: 'grid', gap: 4 }}>
                    <span>Product Image URL</span>
                    <input value={formImage} onChange={(e) => setFormImage(e.target.value)} placeholder="https://..." style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                  </label>

                  <label style={{ display: 'grid', gap: 4 }}>
                    <span>Basic Product Description</span>
                    <textarea rows={3} value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="Freshly harvested produce..." style={{ padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                  </label>

                  <div style={{ display: 'flex', gap: 10 }}>
                    <button type="submit" className="btn-primary" disabled={busy}>
                      {busy ? 'Saving...' : editingId ? 'Update Listing' : 'Publish Produce'}
                    </button>
                    {editingId && (
                      <button type="button" className="btn-ghost" onClick={() => { resetForm(); setTab('produce'); }}>
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
              </section>
            )}

            {tab === 'incoming' && (
              <section aria-label="Incoming Orders">
                {incomingOrders.length === 0 ? (
                  <div className="card" style={{ padding: 24, color: '#64748b' }}>No incoming direct orders right now.</div>
                ) : (
                  <div style={{ display: 'grid', gap: 12 }}>
                    {incomingOrders.map((ord) => (
                      <div key={String(ord.id)} className="card" style={{ padding: 16 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                          <div>
                            <strong>{ord.order_number} — {ord.produce_name}</strong>
                            <div style={{ fontSize: 13, color: '#475569' }}>
                              Buyer: {ord.buyer_name || 'Buyer'} {ord.buyer_village ? `(${ord.buyer_village})` : ''} · Mode: {ord.fulfilment_mode}
                            </div>
                            <div style={{ fontSize: 14, marginTop: 4 }}>
                              Qty: <strong>{ord.qty} {ord.unit}</strong> × ₹{ord.unit_price} = <strong>₹{ord.total_amount}</strong>
                            </div>
                          </div>
                          <span style={{ alignSelf: 'flex-start', padding: '4px 10px', borderRadius: 999, color: '#fff', fontSize: 12, fontWeight: 700, background: badgeColor(ord.status) }}>
                            {ord.status}
                          </span>
                        </div>

                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                          {ord.status === 'PENDING' && (
                            <>
                              <button type="button" className="btn-primary" disabled={busy} onClick={() => handleAcceptOrder(ord.id)}>
                                <CheckCircle2 size={15} /> Accept Order
                              </button>
                              <button type="button" className="btn-ghost" disabled={busy} onClick={() => setRejectingOrderId(ord.id)}>
                                <XCircle size={15} /> Reject
                              </button>
                            </>
                          )}
                          {ord.status === 'CONFIRMED' && (
                            <button type="button" className="btn-primary" disabled={busy} onClick={() => handleOrderStatus(ord.id, 'PREPARING')}>
                              Mark Preparing
                            </button>
                          )}
                          {(ord.status === 'CONFIRMED' || ord.status === 'PREPARING') && (
                            <button type="button" className="btn-ghost" disabled={busy} onClick={() => handleOrderStatus(ord.id, ord.fulfilment_mode === 'DELIVERY' ? 'DISPATCHED' : 'READY_FOR_PICKUP')}>
                              {ord.fulfilment_mode === 'DELIVERY' ? 'Mark Dispatched' : 'Ready for Pickup'}
                            </button>
                          )}
                          {['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'DISPATCHED'].includes(ord.status) && (
                            <button type="button" className="btn-primary" disabled={busy} onClick={() => handleOrderStatus(ord.id, 'COMPLETED')}>
                              Complete Order & Capture Payment
                            </button>
                          )}
                        </div>

                        {rejectingOrderId === ord.id && (
                          <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <input
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="Reason for rejection"
                              style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1', minWidth: 260 }}
                            />
                            <button type="button" className="btn-primary" disabled={busy} onClick={() => handleRejectOrder(ord.id)}>
                              Confirm Reject
                            </button>
                            <button type="button" className="btn-ghost" onClick={() => setRejectingOrderId(null)}>
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === 'history' && (
              <section aria-label="Order History">
                {historyOrders.length === 0 ? (
                  <div className="card" style={{ padding: 24, color: '#64748b' }}>No completed, rejected, or cancelled orders yet.</div>
                ) : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {historyOrders.map((ord) => (
                      <div key={String(ord.id)} className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                        <div>
                          <strong>{ord.order_number} — {ord.produce_name}</strong>
                          <div style={{ fontSize: 13, color: '#475569' }}>
                            {ord.qty} {ord.unit} · ₹{ord.total_amount} · Buyer: {ord.buyer_name || 'Buyer'}
                          </div>
                          {ord.rejection_reason && <div style={{ fontSize: 12, color: '#b91c1c' }}>Reason: {ord.rejection_reason}</div>}
                        </div>
                        <span style={{ alignSelf: 'center', padding: '4px 10px', borderRadius: 999, color: '#fff', fontSize: 12, fontWeight: 700, background: badgeColor(ord.status) }}>
                          {ord.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === 'stock' && (
              <section aria-label="Stock and Availability">
                <div className="card" style={{ padding: 16, overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <th style={{ padding: 10 }}>Produce</th>
                        <th style={{ padding: 10 }}>Unit</th>
                        <th style={{ padding: 10 }}>Available Stock</th>
                        <th style={{ padding: 10 }}>Reserved</th>
                        <th style={{ padding: 10 }}>Status</th>
                        <th style={{ padding: 10 }}>Update Stock</th>
                      </tr>
                    </thead>
                    <tbody>
                      {produceList.map((item) => (
                        <tr key={String(item.id)} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: 10 }}><strong>{item.name}</strong></td>
                          <td style={{ padding: 10 }}>{item.unit}</td>
                          <td style={{ padding: 10 }}>{item.available_stock}</td>
                          <td style={{ padding: 10 }}>{item.reserved_stock}</td>
                          <td style={{ padding: 10 }}>
                            <span style={{ padding: '2px 8px', borderRadius: 999, color: '#fff', fontSize: 11, background: badgeColor(item.availability_status) }}>
                              {item.availability_status}
                            </span>
                          </td>
                          <td style={{ padding: 10, display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={stockEdits[String(item.id)] ?? String(item.available_stock)}
                              onChange={(e) => setStockEdits((prev) => ({ ...prev, [String(item.id)]: e.target.value }))}
                              style={{ width: 90, padding: 6, borderRadius: 6, border: '1px solid #cbd5e1' }}
                            />
                            <button type="button" className="btn-primary" disabled={busy} onClick={() => handleQuickStockSave(item)}>
                              Save
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {tab === 'earnings' && earnings && (
              <section aria-label="Farmer Earnings">
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, marginBottom: 16 }}>
                  <div className="card" style={{ padding: 16 }}>
                    <div style={{ fontSize: 13, color: '#64748b' }}>Completed Order Revenue</div>
                    <div style={{ fontSize: 26, fontWeight: 700, color: '#15803d' }}>₹{earnings.summary.completed_revenue.toFixed(2)}</div>
                  </div>
                  <div className="card" style={{ padding: 16 }}>
                    <div style={{ fontSize: 13, color: '#64748b' }}>Pending Active Order Value</div>
                    <div style={{ fontSize: 26, fontWeight: 700, color: '#b45309' }}>₹{earnings.summary.pending_order_value.toFixed(2)}</div>
                  </div>
                  <div className="card" style={{ padding: 16 }}>
                    <div style={{ fontSize: 13, color: '#64748b' }}>Completed Direct Orders</div>
                    <div style={{ fontSize: 26, fontWeight: 700 }}>{earnings.summary.completed_orders_count}</div>
                  </div>
                </div>
                <div className="card" style={{ padding: 16 }}>
                  <h3 style={{ marginTop: 0 }}>Settled Direct Orders</h3>
                  {earnings.completed_orders.length === 0 ? (
                    <div style={{ color: '#64748b' }}>No completed direct orders yet.</div>
                  ) : (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {earnings.completed_orders.map((o) => (
                        <div key={String(o.id)} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                          <span>{o.order_number} · {o.produce_name} ({o.qty} {o.unit})</span>
                          <strong style={{ color: '#15803d' }}>₹{o.total_amount.toFixed(2)}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {tab === 'profile' && farmer && (
              <section aria-label="Farmer Profile">
                <div className="card" style={{ padding: 20, maxWidth: 640, display: 'grid', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ margin: 0 }}>{farmer.owner_name || farmer.name}</h2>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 999, color: '#fff', fontSize: 12, fontWeight: 700, background: badgeColor(farmer.verification_status) }}>
                      <ShieldCheck size={14} />
                      {farmer.is_verified ? 'VERIFIED FARMER' : `VERIFICATION: ${farmer.verification_status}`}
                    </span>
                  </div>
                  <div><strong>Farm / Account Name:</strong> {farmer.business_name}</div>
                  <div><strong>Category:</strong> {farmer.supplier_category || 'FARMER'}</div>
                  <div><strong>Village / Town:</strong> {farmer.village_or_town || '—'}</div>
                  <div><strong>District:</strong> {farmer.district || '—'}</div>
                  <div><strong>Contact:</strong> {farmer.mobile_number || farmer.contact_info || '—'}</div>
                  <div><strong>Address:</strong> {farmer.address || '—'}</div>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
