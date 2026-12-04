import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, MapPin, ShieldCheck, Sprout } from 'lucide-react';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../data/i18n';
import { BrandLogo } from '../components/BrandLogo';
import {
  fetchFarmerProduceDetail,
  placeDirectFarmerOrder,
  type DirectFarmerOrder,
  type FarmerProduceItem,
} from '../lib/farmerApi';
import { hasAuthToken } from '../lib/onboardingApi';
import '../styles/villager.css';
import '../styles/catalog.css';

interface FarmerProduceDetailPageProps {
  produceId: string;
  lang: AppLanguage;
  onLangChange: (lang: AppLanguage) => void;
  onNavigate: (to: string) => void;
}

export function FarmerProduceDetailPage({
  produceId,
  lang,
  onLangChange,
  onNavigate,
}: FarmerProduceDetailPageProps) {
  const [item, setItem] = useState<FarmerProduceItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<DirectFarmerOrder | null>(null);

  const [qty, setQty] = useState('1');
  const [fulfilmentMode, setFulfilmentMode] = useState<'PICKUP' | 'DELIVERY'>('PICKUP');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchFarmerProduceDetail(produceId);
      setItem(res.item);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load produce details');
    } finally {
      setLoading(false);
    }
  }, [produceId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    if (!hasAuthToken()) {
      onNavigate('/login');
      return;
    }
    const numQty = Number(qty);
    if (!Number.isFinite(numQty) || numQty <= 0) {
      setError('Enter a valid quantity');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const idemKey = `fo-${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await placeDirectFarmerOrder({
        produce_id: item.id,
        qty: numQty,
        fulfilment_mode: fulfilmentMode,
        delivery_address: fulfilmentMode === 'DELIVERY' ? deliveryAddress.trim() || undefined : undefined,
        notes: notes.trim() || undefined,
        idempotency_key: idemKey,
      });
      setPlacedOrder(res.order);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not place direct order');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hs-shell" data-testid="farmer-produce-detail-page">
      <header className="hs-topbar">
        <button type="button" className="hs-brand" onClick={() => onNavigate('/farmers-market')}>
          <ArrowLeft size={18} />
          <BrandLogo size={26} />
          <span>Direct from Farmers</span>
        </button>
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
        </div>
      </header>

      <main className="hs-container">
        {loading ? (
          <div className="hs-card">Loading produce details...</div>
        ) : !item ? (
          <div className="hs-alert hs-alert-error">{error || 'Produce not found'}</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
            <section className="hs-card" style={{ display: 'grid', gap: 12 }}>
              <div className="hs-product-thumb" style={{ height: 220 }}>
                {item.images && item.images.length > 0 ? (
                  <img src={item.images[0]} alt={item.name} />
                ) : (
                  <Sprout size={48} color="#266b46" />
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span className="hs-badge hs-badge-verified">Sold Directly by Farmer</span>
                {item.farmer_is_verified && (
                  <span className="hs-badge hs-badge-verified" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <ShieldCheck size={13} /> Verified Farmer
                  </span>
                )}
              </div>

              <div>
                <h1 className="hs-title" style={{ marginBottom: 4 }}>{item.name}</h1>
                <div style={{ fontSize: '0.88rem', color: '#6b5c4c' }}>{item.category}</div>
              </div>

              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#266b46' }}>
                ₹{item.selling_price} / {item.unit}
              </div>

              <div style={{ fontSize: '0.92rem', color: '#3e3429', display: 'grid', gap: 4 }}>
                <div><strong>Farmer:</strong> {item.farmer_name}</div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={14} /> <strong>Location:</strong> {item.farmer_village || 'Local Village'}
                  {item.farmer_district ? `, ${item.farmer_district}` : ''}
                </div>
                <div><strong>Available Quantity:</strong> {item.available_stock} {item.unit}</div>
                <div><strong>Status:</strong> {item.availability_status}</div>
                {item.harvest_date && <div><strong>Harvest Date:</strong> {item.harvest_date}</div>}
                {item.expected_availability_date && (
                  <div><strong>Expected Availability:</strong> {item.expected_availability_date}</div>
                )}
              </div>

              {item.description && (
                <p style={{ margin: 0, color: '#52473a', lineHeight: 1.5 }}>{item.description}</p>
              )}
            </section>

            <section className="hs-card">
              <h2 className="hs-title" style={{ fontSize: '1.2rem' }}>Place Direct Order</h2>
              <p className="hs-subtitle" style={{ marginBottom: 14 }}>
                Your order goes directly to {item.farmer_name}. Payment is reserved from your household wallet and captured only when completed.
              </p>

              {error && (
                <div className="hs-alert hs-alert-error" style={{ marginBottom: 12 }}>
                  {error}
                </div>
              )}

              {placedOrder && (
                <div className="hs-alert hs-alert-success" style={{ marginBottom: 14, display: 'grid', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                    <CheckCircle2 size={16} /> Order Placed: {placedOrder.order_number}
                  </div>
                  <div style={{ fontSize: '0.88rem' }}>
                    {placedOrder.qty} {placedOrder.unit} · Total ₹{placedOrder.total_amount} · Status: {placedOrder.status}
                  </div>
                </div>
              )}

              <form onSubmit={handleOrderSubmit} style={{ display: 'grid', gap: 12 }}>
                <label style={{ display: 'grid', gap: 4 }}>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Quantity ({item.unit}) *</span>
                  <input
                    type="number"
                    className="hs-input"
                    step="0.01"
                    min="0.01"
                    max={item.available_stock}
                    required
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                  />
                </label>

                <label style={{ display: 'grid', gap: 4 }}>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Fulfilment Mode</span>
                  <select
                    className="hs-input"
                    value={fulfilmentMode}
                    onChange={(e) => setFulfilmentMode(e.target.value as 'PICKUP' | 'DELIVERY')}
                  >
                    <option value="PICKUP">Farm / Village Pickup</option>
                    {item.delivery_available && <option value="DELIVERY">Farmer Delivery</option>}
                  </select>
                </label>

                {fulfilmentMode === 'DELIVERY' && (
                  <label style={{ display: 'grid', gap: 4 }}>
                    <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Delivery Address</span>
                    <input
                      className="hs-input"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="House / Street / Landmark"
                    />
                  </label>
                )}

                <label style={{ display: 'grid', gap: 4 }}>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Notes for Farmer (optional)</span>
                  <input
                    className="hs-input"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Preferred pickup time..."
                  />
                </label>

                <div style={{ padding: 12, borderRadius: 10, background: '#f5ede0', fontSize: '1rem', fontWeight: 700, color: '#2b241d' }}>
                  Estimated Total: ₹{((Number(qty) || 0) * item.selling_price).toFixed(2)}
                </div>

                <button
                  type="submit"
                  className="hs-btn hs-btn-primary"
                  disabled={busy || item.availability_status !== 'AVAILABLE' || item.available_stock <= 0}
                >
                  {busy ? 'Placing Order...' : 'Place Direct Order'}
                </button>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
