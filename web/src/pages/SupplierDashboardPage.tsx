import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Edit3,
  History,
  IndianRupee,
  Layers,
  LayoutDashboard,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import { COPY, LANGUAGE_OPTIONS, type AppLanguage } from '../data/i18n';
import { logoutSession } from '../lib/onboardingApi';
import {
  acceptSupplierOrder,
  createSupplierProduct,
  deleteSupplierProduct,
  fetchSupplierCancellations,
  fetchSupplierDashboard,
  fetchSupplierDeliveries,
  fetchSupplierOrders,
  fetchSupplierPools,
  fetchSupplierProducts,
  fetchSupplierSettlements,
  rejectSupplierOrder,
  releaseFinalSettlement,
  updateSupplierProduct,
  verifyDeliveryPickupOtp,
  verifyLedgerIntegrity,
  type SupplierCancellation,
  type SupplierDashboardMetrics,
  type SupplierDeliveryGroup,
  type SupplierOrderAssignment,
  type SupplierPool,
  type SupplierPriceTier,
  type SupplierProduct,
  type SupplierProfile,
  type SupplierSettlementsResponse,
} from '../lib/supplierApi';
import { SupplierPoolsTab } from '../components/supplier/SupplierPoolsTab';
import { useRealtime } from '../hooks/useRealtime';
import '../styles/villager.css';

interface SupplierDashboardPageProps {
  lang: AppLanguage;
  onLangChange: (lang: AppLanguage) => void;
  onNavigate: (to: string) => void;
}

type TabKey = 'overview' | 'pools' | 'catalogue' | 'orders' | 'deliveries' | 'settlements' | 'history';

const UNIT_OPTIONS = [
  { value: 'litre', label: 'Litre' },
  { value: 'ml', label: 'Millilitre (ml)' },
  { value: 'kg', label: 'Kilogram (kg)' },
  { value: 'gram', label: 'Gram (g)' },
  { value: 'piece', label: 'Piece' },
  { value: 'packet', label: 'Packet' },
  { value: 'box', label: 'Box' },
  { value: 'dozen', label: 'Dozen' },
  { value: 'bag', label: 'Bag' },
  { value: 'pack', label: 'Pack' },
];

const CATEGORY_OPTIONS = [
  'Milk and dairy',
  'Cooking oil',
  'Rice and grains',
  'Pulses',
  'Vegetables',
  'Daily essentials',
  'Other available village products',
];

function statusColor(status: string): string {
  const s = status.toUpperCase();
  if (s === 'VERIFIED' || s === 'COMPLETED' || s === 'DELIVERED' || s === 'RELEASED_100') return '#15803d';
  if (s === 'PENDING_ACCEPTANCE' || s === 'PENDING' || s === 'PARTIAL_70') return '#b45309';
  if (s === 'IN_DELIVERY' || s === 'ACCEPTED' || s === 'READY_FOR_PICKUP') return '#0369a1';
  if (s === 'REJECTED' || s === 'SUSPENDED' || s === 'CANCELLED') return '#b91c1c';
  return '#475569';
}

export function SupplierDashboardPage({ lang, onLangChange, onNavigate }: SupplierDashboardPageProps) {
  const t = COPY[lang];
  const [tab, setTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Data state
  const [supplier, setSupplier] = useState<SupplierProfile | null>(null);
  const [metrics, setMetrics] = useState<SupplierDashboardMetrics | null>(null);
  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [productsTotal, setProductsTotal] = useState(0);
  const [prodPage, setProdPage] = useState(1);
  const [prodSearch, setProdSearch] = useState('');
  const [prodCatFilter, setProdCatFilter] = useState('all');
  const [prodStatusFilter, setProdStatusFilter] = useState('all');

  const [incomingOrders, setIncomingOrders] = useState<SupplierOrderAssignment[]>([]);
  const [deliveries, setDeliveries] = useState<SupplierDeliveryGroup[]>([]);
  const [settlements, setSettlements] = useState<SupplierSettlementsResponse | null>(null);
  const [supplierPools, setSupplierPools] = useState<SupplierPool[]>([]);
  const [cancellations, setCancellations] = useState<SupplierCancellation[]>([]);
  const [ledgerOk, setLedgerOk] = useState<{ ok: boolean; broken_at: number | null } | null>(null);

  // Order history filters
  const [historyOrders, setHistoryOrders] = useState<SupplierOrderAssignment[]>([]);
  const [histStatus, setHistStatus] = useState('ALL');
  const [histProduct, setHistProduct] = useState('');
  const [histVillage, setHistVillage] = useState('');
  const [histDateFrom, setHistDateFrom] = useState('');
  const [histDateTo, setHistDateTo] = useState('');

  // OTP inputs per delivery_id
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});

  // Product editor modal
  const [editingProduct, setEditingProduct] = useState<SupplierProduct | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [pName, setPName] = useState('');
  const [pBrand, setPBrand] = useState('');
  const [pCategory, setPCategory] = useState('Milk and dairy');
  const [pUnit, setPUnit] = useState('litre');
  const [pDesc, setPDesc] = useState('');
  const [pImage, setPImage] = useState('');
  const [pStock, setPStock] = useState('100');
  const [pMinQty, setPMinQty] = useState('1');
  const [pMaxQty, setPMaxQty] = useState('5000');
  const [pDeliveryFee, setPDeliveryFee] = useState('0');
  const [pDeliveryAvail, setPDeliveryAvail] = useState(true);
  const [pVillages, setPVillages] = useState('Chinnapura, Hosahalli, Kodigehalli');
  const [pTiers, setPTiers] = useState<SupplierPriceTier[]>([
    { min_qty: 1, max_qty: 49, price_per_unit: 55 },
    { min_qty: 50, max_qty: 99, price_per_unit: 50 },
    { min_qty: 100, max_qty: null, price_per_unit: 46 },
  ]);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [dash, prodRes, ordRes, delRes, setRes, poolsRes, cancelRes] = await Promise.all([
        fetchSupplierDashboard(),
        fetchSupplierProducts({
          q: prodSearch || undefined,
          category: prodCatFilter !== 'all' ? prodCatFilter : undefined,
          status: prodStatusFilter !== 'all' ? prodStatusFilter : undefined,
          page: prodPage,
          page_size: 12,
        }),
        fetchSupplierOrders({ status: 'PENDING_ACCEPTANCE' }),
        fetchSupplierDeliveries(),
        fetchSupplierSettlements(),
        fetchSupplierPools(),
        fetchSupplierCancellations(),
      ]);
      setSupplier(dash.supplier);
      setMetrics(dash.metrics);
      setProducts(prodRes.items);
      setProductsTotal(prodRes.total);
      setIncomingOrders(ordRes.orders);
      setDeliveries(delRes.deliveries);
      setSettlements(setRes);
      setSupplierPools(poolsRes.pools);
      setCancellations(cancelRes.cancellations);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load supplier dashboard');
    } finally {
      setLoading(false);
    }
  }, [prodCatFilter, prodPage, prodSearch, prodStatusFilter]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetchSupplierOrders({
        status: histStatus !== 'ALL' ? histStatus : undefined,
        product: histProduct || undefined,
        village: histVillage || undefined,
        date_from: histDateFrom || undefined,
        date_to: histDateTo || undefined,
      });
      setHistoryOrders(res.orders);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load order history');
    }
  }, [histDateFrom, histDateTo, histProduct, histStatus, histVillage]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useRealtime({
    enabled: Boolean(supplier),
    poolIds: supplierPools.map((p) => p.id),
    onPoolUpdate: () => {
      void loadAll();
    },
  });

  useEffect(() => {
    if (tab === 'history') {
      void loadHistory();
    }
  }, [tab, loadHistory]);

  const openNewProductModal = () => {
    setEditingProduct(null);
    setPName('');
    setPBrand('');
    setPCategory('Milk and dairy');
    setPUnit('litre');
    setPDesc('');
    setPImage('');
    setPStock('100');
    setPMinQty('1');
    setPMaxQty('5000');
    setPDeliveryFee('0');
    setPDeliveryAvail(true);
    setPVillages((supplier?.available_delivery_locations ?? ['Chinnapura', 'Hosahalli', 'Kodigehalli']).join(', '));
    setPTiers([
      { min_qty: 1, max_qty: 49, price_per_unit: 55 },
      { min_qty: 50, max_qty: 99, price_per_unit: 50 },
      { min_qty: 100, max_qty: null, price_per_unit: 46 },
    ]);
    setShowProductModal(true);
  };

  const openEditProductModal = (p: SupplierProduct) => {
    setEditingProduct(p);
    setPName(p.name);
    setPBrand(p.brand);
    setPCategory(p.category);
    setPUnit(p.unit);
    setPDesc(p.description ?? '');
    setPImage(p.images[0] ?? '');
    setPStock(String(p.available_stock));
    setPMinQty(String(p.min_order_qty));
    setPMaxQty(String(p.max_supply_qty));
    setPDeliveryFee(String(p.delivery_fee));
    setPDeliveryAvail(p.delivery_available);
    setPVillages((p.serviceable_villages ?? []).join(', '));
    setPTiers(p.pricing_tiers.length > 0 ? p.pricing_tiers : [{ min_qty: 1, max_qty: null, price_per_unit: 50 }]);
    setShowProductModal(true);
  };

  const handleSaveProduct = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const payload = {
        name: pName.trim(),
        brand: pBrand.trim() || 'Standard',
        category: pCategory,
        unit: pUnit,
        description: pDesc.trim() || undefined,
        images: pImage.trim() ? [pImage.trim()] : [],
        available_stock: Number(pStock) || 0,
        min_order_qty: Number(pMinQty) || 1,
        max_supply_qty: Number(pMaxQty) || 5000,
        delivery_available: pDeliveryAvail,
        delivery_fee: Number(pDeliveryFee) || 0,
        serviceable_clusters: supplier?.serviceable_clusters ?? [1, 2],
        serviceable_villages: pVillages.split(',').map((s) => s.trim()).filter(Boolean),
        pricing_tiers: pTiers.map((tier) => ({
          min_qty: Number(tier.min_qty),
          max_qty: tier.max_qty ? Number(tier.max_qty) : null,
          price_per_unit: Number(tier.price_per_unit),
        })),
        is_active: true,
        out_of_stock: (Number(pStock) || 0) <= 0,
      };
      if (editingProduct) {
        await updateSupplierProduct(editingProduct.id, payload);
        setNotice(`Updated '${payload.name}' in your catalogue.`);
      } else {
        await createSupplierProduct(payload);
        setNotice(`Added '${payload.name}' to your catalogue.`);
      }
      setShowProductModal(false);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save product');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleProductActive = async (p: SupplierProduct) => {
    setBusy(true);
    setError(null);
    try {
      await updateSupplierProduct(p.id, { is_active: !p.is_active });
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update status');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleOutOfStock = async (p: SupplierProduct) => {
    setBusy(true);
    setError(null);
    try {
      await updateSupplierProduct(p.id, { out_of_stock: !p.out_of_stock });
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update stock flag');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProduct = async (p: SupplierProduct) => {
    setBusy(true);
    setError(null);
    try {
      await deleteSupplierProduct(p.id);
      setNotice(`Deleted '${p.name}' from catalogue.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cannot delete product');
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptOrder = async (a: SupplierOrderAssignment) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await acceptSupplierOrder(a.id);
      setNotice(`Accepted Pool #${a.pool_id} (${a.total_qty} ${a.unit} ${a.product_name}). Delivery is now active.`);
      await loadAll();
      setTab('deliveries');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to accept order');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectOrder = async (a: SupplierOrderAssignment) => {
    const reason = window.prompt('Reason for declining this fulfilment request:', 'Insufficient capacity for delivery window');
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await rejectSupplierOrder(a.id, reason);
      setNotice(`Declined Pool #${a.pool_id}. System will match the next eligible supplier.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reject order');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (deliveryId: string | number) => {
    const code = (otpInputs[String(deliveryId)] || '').trim();
    if (!code) {
      setError('Enter the household pickup OTP');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await verifyDeliveryPickupOtp(deliveryId, code);
      setNotice(
        res.pool_progress.all_delivered
          ? `OTP verified! All ${res.pool_progress.total} households collected. 70% payout (₹${res.released_70_amount}) released.`
          : `OTP verified! Progress: ${res.pool_progress.delivered}/${res.pool_progress.total} households.`
      );
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleReleaseFinal = async (assignmentId: string | number) => {
    setBusy(true);
    setError(null);
    try {
      const res = await releaseFinalSettlement(assignmentId);
      setNotice(`Final 30% (₹${res.released_30_amount}) released. Total settled: ₹${res.total_released}.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to release final settlement');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyLedger = async () => {
    try {
      const res = await verifyLedgerIntegrity();
      setLedgerOk(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ledger check failed');
    }
  };

  const handleLogout = async () => {
    await logoutSession();
    onNavigate('/login');
  };

  if (loading) {
    return (
      <div className="hs-shell">
        <div className="hs-container" style={{ textAlign: 'center', paddingTop: 60 }}>
          Loading supplier dashboard...
        </div>
      </div>
    );
  }

  const verStatus = supplier?.verification_status ?? 'PENDING';

  return (
    <div className="hs-shell">
      <header className="hs-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" className="hs-brand" onClick={() => onNavigate('/')}>
            <ArrowLeft size={18} />
            <span>{t.brandTitle}</span>
          </button>
          <span className="hs-badge" style={{ background: '#fef3c7', color: '#92400e' }}>
            Supplier Portal
          </span>
        </div>
        <div className="hs-topbar-actions">
          <select
            aria-label="Language"
            className="hs-lang-select"
            value={lang}
            onChange={(e) => onLangChange(e.target.value as AppLanguage)}
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.nativeName}
              </option>
            ))}
          </select>
          <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={handleLogout}>
            <LogOut size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
            Logout
          </button>
        </div>
      </header>

      <main className="hs-container" style={{ maxWidth: 1120 }}>
        {/* Supplier Identity & Verification Banner */}
        {supplier && (
          <div className="hs-card" style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <h1 className="hs-title" style={{ margin: 0 }}>{supplier.business_name}</h1>
              <p className="hs-subtitle" style={{ margin: '4px 0 0' }}>
                {supplier.owner_name ? `Owner: ${supplier.owner_name} · ` : ''}
                {supplier.village_or_town || 'Kolar'}, {supplier.district || 'Karnataka'} · {supplier.business_category || 'Wholesale Supplier'}
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                className="hs-badge"
                style={{
                  background: verStatus === 'VERIFIED' ? '#dcfce7' : verStatus === 'PENDING' ? '#fef3c7' : '#fee2e2',
                  color: statusColor(verStatus),
                }}
              >
                {verStatus === 'VERIFIED' ? <ShieldCheck size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} /> : <AlertTriangle size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />}
                {verStatus}
              </span>
              <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void loadAll()}>
                <RefreshCw size={14} />
              </button>
            </div>
          </div>
        )}

        {verStatus !== 'VERIFIED' && (
          <div className="hs-alert hs-alert-info" style={{ marginBottom: 16 }}>
            Your supplier account status is <strong>{verStatus}</strong>. You can set up your product catalogue and quantity pricing tiers now, and an SHG/Village Captain verifier will approve your account before live orders are assigned.
          </div>
        )}

        {error && <div className="hs-alert hs-alert-error" style={{ marginBottom: 14 }}>{error}</div>}
        {notice && <div className="hs-alert hs-alert-info" style={{ marginBottom: 14, background: '#dcfce7', color: '#166534' }}>{notice}</div>}

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
          {(
            [
              { key: 'overview', label: 'Overview', icon: LayoutDashboard },
              { key: 'pools', label: `Pools (${supplierPools.length})`, icon: Layers },
              { key: 'catalogue', label: `My Catalogue (${metrics?.total_products ?? products.length})`, icon: Package },
              { key: 'orders', label: `Incoming Orders (${incomingOrders.length})`, icon: ClipboardList },
              { key: 'deliveries', label: `Active Deliveries (${deliveries.length})`, icon: Truck },
              { key: 'settlements', label: 'Earnings & Settlements', icon: IndianRupee },
              { key: 'history', label: 'Order History', icon: History },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`hs-btn hs-btn-sm ${active ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
                onClick={() => setTab(item.key)}
              >
                <Icon size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* POOLS */}
        {tab === 'pools' && (
          <SupplierPoolsTab
            pools={supplierPools}
            cancellations={cancellations}
            products={products}
            isVerified={verStatus === 'VERIFIED'}
            onRefresh={loadAll}
            onNotice={setNotice}
            onError={setError}
          />
        )}

        {/* A. OVERVIEW */}
        {tab === 'overview' && metrics && (
          <section>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 18 }}>
              {[
                { label: 'Total Products Listed', value: metrics.total_products },
                { label: 'Active Products', value: metrics.active_products },
                { label: 'Pending Fulfilment Requests', value: metrics.pending_fulfilment_requests },
                { label: 'Active Deliveries', value: metrics.active_deliveries },
                { label: 'Completed Orders', value: metrics.completed_orders },
                { label: 'Total Earnings', value: `₹${metrics.total_earnings.toLocaleString('en-IN')}` },
                { label: 'Pending Settlements', value: `₹${metrics.pending_settlements.toLocaleString('en-IN')}` },
                { label: 'Supplier Rating', value: `${metrics.rating.toFixed(1)} ★ (${metrics.reliability_score}%)` },
              ].map((kpi) => (
                <div key={kpi.label} className="hs-card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 12, color: '#64748b', marginBottom: 6 }}>{kpi.label}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, color: '#0f172a' }}>{kpi.value}</div>
                </div>
              ))}
            </div>

            <div className="hs-card" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 16 }}>Quick Actions</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
                  Configure predefined quantity pricing tiers so village pools automatically match to your catalogue.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" onClick={openNewProductModal}>
                  <Plus size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                  Add Catalogue Product
                </button>
                <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setTab('orders')}>
                  Review Incoming Orders
                </button>
              </div>
            </div>
          </section>
        )}

        {/* B. MY CATALOGUE */}
        {tab === 'catalogue' && (
          <section>
            <div className="hs-card" style={{ marginBottom: 14, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, flex: 1 }}>
                <input
                  className="hs-input"
                  style={{ maxWidth: 220 }}
                  placeholder="Search product or brand..."
                  value={prodSearch}
                  onChange={(e) => { setProdSearch(e.target.value); setProdPage(1); }}
                />
                <select
                  className="hs-lang-select"
                  value={prodCatFilter}
                  onChange={(e) => { setProdCatFilter(e.target.value); setProdPage(1); }}
                >
                  <option value="all">All Categories</option>
                  {CATEGORY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select
                  className="hs-lang-select"
                  value={prodStatusFilter}
                  onChange={(e) => { setProdStatusFilter(e.target.value); setProdPage(1); }}
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active & In Stock</option>
                  <option value="inactive">Disabled</option>
                  <option value="out_of_stock">Out of Stock</option>
                </select>
              </div>
              <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" onClick={openNewProductModal}>
                <Plus size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                Add Product
              </button>
            </div>

            {products.length === 0 ? (
              <div className="hs-card" style={{ textAlign: 'center', padding: 32 }}>
                <p style={{ color: '#64748b', marginBottom: 12 }}>No products in your catalogue yet.</p>
                <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" onClick={openNewProductModal}>
                  Add Your First Product
                </button>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 14 }}>
                {products.map((p) => (
                  <div key={String(p.id)} className="hs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: 16 }}>{p.name}</h3>
                        <div style={{ fontSize: 12, color: '#64748b' }}>
                          {p.brand} · {p.category} · Unit: <strong>{p.unit}</strong>
                        </div>
                      </div>
                      <span
                        className="hs-badge"
                        style={{
                          background: !p.is_active ? '#f1f5f9' : p.out_of_stock ? '#fee2e2' : '#dcfce7',
                          color: !p.is_active ? '#475569' : p.out_of_stock ? '#b91c1c' : '#15803d',
                        }}
                      >
                        {!p.is_active ? 'Disabled' : p.out_of_stock ? 'Out of Stock' : 'Active'}
                      </span>
                    </div>

                    <div style={{ fontSize: 13, display: 'flex', justifyContent: 'space-between', background: '#f8fafc', padding: '8px 10px', borderRadius: 8 }}>
                      <span>Available Stock: <strong>{p.available_stock} {p.unit}</strong></span>
                      <span>Min Order: <strong>{p.min_order_qty} {p.unit}</strong></span>
                    </div>

                    {p.has_active_orders && (
                      <div style={{ fontSize: 12, color: '#0369a1', fontWeight: 600 }}>
                        Currently linked to active pool orders
                      </div>
                    )}

                    <div style={{ fontSize: 12 }}>
                      <div style={{ fontWeight: 600, marginBottom: 4, color: '#334155' }}>Quantity Pricing Tiers:</div>
                      <div style={{ display: 'grid', gap: 4 }}>
                        {p.pricing_tiers.map((tier, i) => (
                          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 8px', background: '#f1f5f9', borderRadius: 6 }}>
                            <span>
                              {tier.max_qty ? `${tier.min_qty}–${tier.max_qty} ${p.unit}` : `${tier.min_qty}+ ${p.unit}`}
                            </span>
                            <strong>₹{tier.price_per_unit}/{p.unit}</strong>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 'auto', paddingTop: 6 }}>
                      <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => openEditProductModal(p)}>
                        <Edit3 size={13} style={{ marginRight: 4 }} /> Edit
                      </button>
                      <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={busy} onClick={() => void handleToggleProductActive(p)}>
                        {p.is_active ? 'Disable' : 'Enable'}
                      </button>
                      <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={busy} onClick={() => void handleToggleOutOfStock(p)}>
                        {p.out_of_stock ? 'Mark In Stock' : 'Out of Stock'}
                      </button>
                      <button
                        type="button"
                        className="hs-btn hs-btn-secondary hs-btn-sm"
                        disabled={busy || Boolean(p.has_active_orders)}
                        title={p.has_active_orders ? 'Cannot delete product with active orders' : 'Delete product'}
                        onClick={() => void handleDeleteProduct(p)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {productsTotal > 12 && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 14 }}>
                <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={prodPage <= 1} onClick={() => setProdPage((p) => p - 1)}>
                  Previous
                </button>
                <span style={{ alignSelf: 'center', fontSize: 13 }}>Page {prodPage}</span>
                <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={prodPage * 12 >= productsTotal} onClick={() => setProdPage((p) => p + 1)}>
                  Next
                </button>
              </div>
            )}
          </section>
        )}

        {/* C. INCOMING ORDERS */}
        {tab === 'orders' && (
          <section>
            {incomingOrders.length === 0 ? (
              <div className="hs-card" style={{ textAlign: 'center', padding: 32, color: '#64748b' }}>
                No pending fulfilment requests right now. When a village pool closes and matches your catalogue, it will appear here.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {incomingOrders.map((o) => (
                  <div key={String(o.id)} className="hs-card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 14, alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>Pool #{o.pool_id} · {o.village}</div>
                      <h3 style={{ margin: '2px 0', fontSize: 17 }}>{o.product_name} ({o.brand})</h3>
                      <div style={{ fontSize: 13, color: '#334155', marginTop: 4 }}>
                        Quantity: <strong>{o.total_qty} {o.unit}</strong> ({o.household_count} households) · Agreed Rate: <strong>₹{o.unit_price}/{o.unit}</strong>
                        {o.delivery_fee > 0 ? ` + ₹${o.delivery_fee} delivery` : ''}
                      </div>
                      <div style={{ fontSize: 13, marginTop: 4 }}>
                        Total Order Value: <strong style={{ color: '#15803d' }}>₹{o.total_amount.toLocaleString('en-IN')}</strong> · Your Stock: <strong>{o.current_available_stock} {o.unit}</strong>
                      </div>
                      {!o.can_accept && (
                        <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>
                          Insufficient available stock ({o.current_available_stock} &lt; {o.total_qty} {o.unit}). Update stock or decline.
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="hs-btn hs-btn-primary hs-btn-sm"
                        disabled={busy || !o.can_accept}
                        onClick={() => void handleAcceptOrder(o)}
                      >
                        <CheckCircle2 size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                        Accept & Fulfil
                      </button>
                      <button
                        type="button"
                        className="hs-btn hs-btn-secondary hs-btn-sm"
                        disabled={busy}
                        onClick={() => void handleRejectOrder(o)}
                      >
                        <XCircle size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* D. ACTIVE DELIVERIES */}
        {tab === 'deliveries' && (
          <section>
            {deliveries.length === 0 ? (
              <div className="hs-card" style={{ textAlign: 'center', padding: 32, color: '#64748b' }}>
                No active deliveries. Accept an incoming order to begin household OTP-verified delivery.
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 16 }}>
                {deliveries.map((d) => (
                  <div key={String(d.assignment_id)} className="hs-card">
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                      <div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>Pool #{d.pool_id} · Pickup Village: {d.village}</div>
                        <h3 style={{ margin: '2px 0' }}>{d.product_name} ({d.brand}) — {d.total_qty} {d.unit}</h3>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>
                          {d.collected_count} / {d.total_households} households collected ({d.progress_pct}%)
                        </div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>
                          {d.collected_qty} / {d.total_qty} {d.unit} handed over
                        </div>
                      </div>
                    </div>

                    <div style={{ height: 8, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden', marginBottom: 14 }}>
                      <div style={{ width: `${d.progress_pct}%`, height: '100%', background: '#16a34a', transition: 'width 0.3s ease' }} />
                    </div>

                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                        <thead>
                          <tr style={{ textAlign: 'left', borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                            <th style={{ padding: '8px 6px' }}>Household / Family</th>
                            <th style={{ padding: '8px 6px' }}>Quantity</th>
                            <th style={{ padding: '8px 6px' }}>Status</th>
                            <th style={{ padding: '8px 6px' }}>OTP Verification</th>
                          </tr>
                        </thead>
                        <tbody>
                          {d.households.map((h) => {
                            const done = h.delivery_status === 'DELIVERED';
                            const did = String(h.delivery_id);
                            return (
                              <tr key={did} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                <td style={{ padding: '8px 6px', fontWeight: 600 }}>{h.household_name}</td>
                                <td style={{ padding: '8px 6px' }}>{h.qty} {h.unit}</td>
                                <td style={{ padding: '8px 6px' }}>
                                  <span style={{ color: statusColor(h.delivery_status), fontWeight: 600 }}>
                                    {h.delivery_status}
                                  </span>
                                </td>
                                <td style={{ padding: '8px 6px' }}>
                                  {done ? (
                                    <span style={{ color: '#15803d', fontWeight: 600 }}>Collected & Verified</span>
                                  ) : (
                                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                      <input
                                        className="hs-input"
                                        style={{ maxWidth: 120, padding: '6px 8px' }}
                                        placeholder="6-digit OTP"
                                        value={otpInputs[did] ?? ''}
                                        onChange={(e) => setOtpInputs((prev) => ({ ...prev, [did]: e.target.value }))}
                                      />
                                      <button
                                        type="button"
                                        className="hs-btn hs-btn-primary hs-btn-sm"
                                        disabled={busy}
                                        onClick={() => void handleVerifyOtp(h.delivery_id)}
                                      >
                                        Verify OTP
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* E. EARNINGS & SETTLEMENTS */}
        {tab === 'settlements' && settlements && (
          <section>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 16 }}>
              <div className="hs-card">
                <div style={{ fontSize: 12, color: '#64748b' }}>Total Order Value</div>
                <div style={{ fontSize: 22, fontWeight: 700 }}>₹{settlements.summary.total_order_value.toLocaleString('en-IN')}</div>
              </div>
              <div className="hs-card">
                <div style={{ fontSize: 12, color: '#64748b' }}>Amount Released (70% / 100%)</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: '#15803d' }}>₹{settlements.summary.amount_released.toLocaleString('en-IN')}</div>
              </div>
              <div className="hs-card">
                <div style={{ fontSize: 12, color: '#64748b' }}>Pending Settlement</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: '#b45309' }}>₹{settlements.summary.pending_amount.toLocaleString('en-IN')}</div>
              </div>
            </div>

            <div className="hs-card" style={{ marginBottom: 16 }}>
              <h3 style={{ marginTop: 0 }}>Order-Wise Settlement Breakdown</h3>
              {settlements.orders.length === 0 ? (
                <p style={{ color: '#64748b' }}>No settled or in-delivery orders yet.</p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                        <th style={{ padding: 8 }}>Pool</th>
                        <th style={{ padding: 8 }}>Product</th>
                        <th style={{ padding: 8 }}>Qty</th>
                        <th style={{ padding: 8 }}>Total</th>
                        <th style={{ padding: 8 }}>Released</th>
                        <th style={{ padding: 8 }}>Pending</th>
                        <th style={{ padding: 8 }}>Status</th>
                        <th style={{ padding: 8 }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {settlements.orders.map((row) => (
                        <tr key={String(row.assignment_id)} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: 8 }}>#{row.pool_id}</td>
                          <td style={{ padding: 8 }}>{row.product_name} ({row.brand})</td>
                          <td style={{ padding: 8 }}>{row.total_qty} {row.unit}</td>
                          <td style={{ padding: 8 }}>₹{row.total_amount}</td>
                          <td style={{ padding: 8, color: '#15803d', fontWeight: 600 }}>₹{row.released_amount}</td>
                          <td style={{ padding: 8, color: '#b45309' }}>₹{row.pending_amount}</td>
                          <td style={{ padding: 8 }}>{row.settlement_status}</td>
                          <td style={{ padding: 8 }}>
                            {row.settlement_status === 'PARTIAL_70' ? (
                              <button
                                type="button"
                                className="hs-btn hs-btn-primary hs-btn-sm"
                                disabled={busy}
                                onClick={() => void handleReleaseFinal(row.assignment_id)}
                              >
                                Release Final 30%
                              </button>
                            ) : (
                              <span style={{ fontSize: 12, color: '#64748b' }}>
                                {row.settlement_status === 'RELEASED_100' ? 'Settled' : 'Awaiting delivery'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="hs-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>Tamper-Evident Ledger History</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {ledgerOk && (
                    <span style={{ fontSize: 12, fontWeight: 700, color: ledgerOk.ok ? '#15803d' : '#b91c1c' }}>
                      {ledgerOk.ok ? 'Chain Verified OK' : `Broken at #${ledgerOk.broken_at}`}
                    </span>
                  )}
                  <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void handleVerifyLedger()}>
                    Verify Ledger Integrity
                  </button>
                </div>
              </div>
              {settlements.transactions.length === 0 ? (
                <p style={{ color: '#64748b' }}>No ledger entries recorded for your supplier account yet.</p>
              ) : (
                <div style={{ display: 'grid', gap: 6, fontSize: 12 }}>
                  {settlements.transactions.map((tx) => (
                    <div key={tx.seq} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: '#f8fafc', borderRadius: 6 }}>
                      <span><strong>#{tx.seq}</strong> · {tx.etype}</span>
                      <span style={{ color: '#64748b', fontFamily: 'monospace' }}>{tx.hash.slice(0, 14)}…</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* F. ORDER HISTORY */}
        {tab === 'history' && (
          <section>
            <div className="hs-card" style={{ marginBottom: 14, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <select className="hs-lang-select" value={histStatus} onChange={(e) => setHistStatus(e.target.value)}>
                <option value="ALL">All Statuses</option>
                <option value="PENDING_ACCEPTANCE">Pending Acceptance</option>
                <option value="IN_DELIVERY">In Delivery</option>
                <option value="COMPLETED">Completed</option>
                <option value="REJECTED">Rejected</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
              <input className="hs-input" style={{ maxWidth: 180 }} placeholder="Filter by product..." value={histProduct} onChange={(e) => setHistProduct(e.target.value)} />
              <input className="hs-input" style={{ maxWidth: 160 }} placeholder="Filter by village..." value={histVillage} onChange={(e) => setHistVillage(e.target.value)} />
              <input type="date" className="hs-input" style={{ maxWidth: 150 }} value={histDateFrom} onChange={(e) => setHistDateFrom(e.target.value)} />
              <input type="date" className="hs-input" style={{ maxWidth: 150 }} value={histDateTo} onChange={(e) => setHistDateTo(e.target.value)} />
              <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" onClick={() => void loadHistory()}>
                Apply Filters
              </button>
            </div>

            <div className="hs-card">
              {historyOrders.length === 0 ? (
                <p style={{ color: '#64748b', textAlign: 'center' }}>No order history matching your filters.</p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                        <th style={{ padding: 8 }}>Pool</th>
                        <th style={{ padding: 8 }}>Product</th>
                        <th style={{ padding: 8 }}>Village</th>
                        <th style={{ padding: 8 }}>Qty</th>
                        <th style={{ padding: 8 }}>Unit Price</th>
                        <th style={{ padding: 8 }}>Total</th>
                        <th style={{ padding: 8 }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyOrders.map((o) => (
                        <tr key={String(o.id)} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: 8 }}>#{o.pool_id}</td>
                          <td style={{ padding: 8 }}>{o.product_name} ({o.brand})</td>
                          <td style={{ padding: 8 }}>{o.village}</td>
                          <td style={{ padding: 8 }}>{o.total_qty} {o.unit}</td>
                          <td style={{ padding: 8 }}>₹{o.unit_price}/{o.unit}</td>
                          <td style={{ padding: 8 }}>₹{o.total_amount}</td>
                          <td style={{ padding: 8, fontWeight: 600, color: statusColor(o.status) }}>{o.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Add / Edit Product + Quantity Pricing Tier Modal */}
      {showProductModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 1000,
          }}
        >
          <div className="hs-card" style={{ width: '100%', maxWidth: 640, maxHeight: '90vh', overflowY: 'auto' }}>
            <h2 style={{ marginTop: 0 }}>{editingProduct ? 'Edit Catalogue Product' : 'Add Product to Catalogue'}</h2>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="hs-field">
                <label className="hs-label">Product Name *</label>
                <input className="hs-input" value={pName} onChange={(e) => setPName(e.target.value)} placeholder="e.g. Amul Milk" />
              </div>
              <div className="hs-field">
                <label className="hs-label">Brand *</label>
                <input className="hs-input" value={pBrand} onChange={(e) => setPBrand(e.target.value)} placeholder="e.g. Amul" />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="hs-field">
                <label className="hs-label">Category *</label>
                <select className="hs-input" value={pCategory} onChange={(e) => setPCategory(e.target.value)}>
                  {CATEGORY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="hs-field">
                <label className="hs-label">Measurement Unit *</label>
                <select className="hs-input" value={pUnit} onChange={(e) => setPUnit(e.target.value)}>
                  {UNIT_OPTIONS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <div className="hs-field">
                <label className="hs-label">Available Stock ({pUnit}) *</label>
                <input type="number" min="0" className="hs-input" value={pStock} onChange={(e) => setPStock(e.target.value)} />
              </div>
              <div className="hs-field">
                <label className="hs-label">Min Order ({pUnit})</label>
                <input type="number" min="1" className="hs-input" value={pMinQty} onChange={(e) => setPMinQty(e.target.value)} />
              </div>
              <div className="hs-field">
                <label className="hs-label">Max Supply ({pUnit})</label>
                <input type="number" min="1" className="hs-input" value={pMaxQty} onChange={(e) => setPMaxQty(e.target.value)} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="hs-field">
                <label className="hs-label">Delivery Fee (₹ per pool)</label>
                <input type="number" min="0" className="hs-input" value={pDeliveryFee} onChange={(e) => setPDeliveryFee(e.target.value)} />
              </div>
              <div className="hs-field">
                <label className="hs-label">Delivery Availability</label>
                <select className="hs-input" value={pDeliveryAvail ? 'yes' : 'no'} onChange={(e) => setPDeliveryAvail(e.target.value === 'yes')}>
                  <option value="yes">Delivery Available</option>
                  <option value="no">Pickup Only / Unavailable</option>
                </select>
              </div>
            </div>

            <div className="hs-field">
              <label className="hs-label">Serviceable Villages (comma-separated)</label>
              <input className="hs-input" value={pVillages} onChange={(e) => setPVillages(e.target.value)} />
            </div>

            <div className="hs-field">
              <label className="hs-label">Product Image URL (optional)</label>
              <input className="hs-input" value={pImage} onChange={(e) => setPImage(e.target.value)} placeholder="https://..." />
            </div>

            <div className="hs-field">
              <label className="hs-label">Description</label>
              <input className="hs-input" value={pDesc} onChange={(e) => setPDesc(e.target.value)} placeholder="Short product description" />
            </div>

            {/* Plain-language Quantity-Based Pricing Tier Editor */}
            <div style={{ background: '#f8fafc', padding: 12, borderRadius: 10, border: '1px solid #e2e8f0', marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong>Quantity-Based Pricing Tiers (₹ per {pUnit})</strong>
                <button
                  type="button"
                  className="hs-btn hs-btn-secondary hs-btn-sm"
                  onClick={() => {
                    const last = pTiers[pTiers.length - 1];
                    const nextMin = last ? (last.max_qty ? last.max_qty + 1 : last.min_qty + 50) : 1;
                    setPTiers([...pTiers, { min_qty: nextMin, max_qty: null, price_per_unit: Math.max(1, (last?.price_per_unit ?? 50) - 5) }]);
                  }}
                >
                  + Add Tier
                </button>
              </div>
              <p style={{ fontSize: 12, color: '#64748b', margin: '0 0 10px' }}>
                Set lower prices for larger village pool quantities. Leave "To Qty" blank for open-ended bulk tiers (e.g. 200+ {pUnit}).
              </p>

              <div style={{ display: 'grid', gap: 8 }}>
                {pTiers.map((tier, idx) => (
                  <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 8, alignItems: 'center' }}>
                    <div>
                      <span style={{ fontSize: 11, color: '#64748b' }}>From ({pUnit})</span>
                      <input
                        type="number"
                        min="1"
                        className="hs-input"
                        value={tier.min_qty}
                        onChange={(e) => {
                          const next = [...pTiers];
                          next[idx] = { ...tier, min_qty: Number(e.target.value) };
                          setPTiers(next);
                        }}
                      />
                    </div>
                    <div>
                      <span style={{ fontSize: 11, color: '#64748b' }}>To ({pUnit}, optional)</span>
                      <input
                        type="number"
                        min="1"
                        className="hs-input"
                        placeholder="+"
                        value={tier.max_qty ?? ''}
                        onChange={(e) => {
                          const next = [...pTiers];
                          next[idx] = { ...tier, max_qty: e.target.value ? Number(e.target.value) : null };
                          setPTiers(next);
                        }}
                      />
                    </div>
                    <div>
                      <span style={{ fontSize: 11, color: '#64748b' }}>Price ₹/{pUnit}</span>
                      <input
                        type="number"
                        min="1"
                        step="0.01"
                        className="hs-input"
                        value={tier.price_per_unit}
                        onChange={(e) => {
                          const next = [...pTiers];
                          next[idx] = { ...tier, price_per_unit: Number(e.target.value) };
                          setPTiers(next);
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="hs-btn hs-btn-secondary hs-btn-sm"
                      disabled={pTiers.length <= 1}
                      style={{ marginTop: 14 }}
                      onClick={() => setPTiers(pTiers.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="hs-btn hs-btn-secondary" onClick={() => setShowProductModal(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="hs-btn hs-btn-primary"
                disabled={busy || !pName.trim() || pTiers.length === 0}
                onClick={() => void handleSaveProduct()}
              >
                {editingProduct ? 'Save Changes' : 'Add to Catalogue'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
