import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, MapPin, Search, ShoppingBag, Sprout, XCircle } from 'lucide-react';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../data/i18n';
import {
  cancelBuyerFarmerOrder,
  fetchBuyerFarmerOrders,
  fetchFarmerMarketplaceProduce,
  type DirectFarmerOrder,
  type FarmerProduceItem,
} from '../lib/farmerApi';
import '../styles/villager.css';
import '../styles/catalog.css';

interface FarmerMarketplacePageProps {
  lang: AppLanguage;
  onLangChange: (lang: AppLanguage) => void;
  onNavigate: (to: string) => void;
}

const FARMER_CATEGORY_EMOJI: Record<string, string> = {
  Vegetables: '🍅',
  Fruits: '🥭',
  'Grains and Cereals': '🌾',
  'Pulses and Legumes': '🫘',
  Spices: '🌶️',
  Oilseeds: '🌻',
  'Dairy and Farm Produce': '🥛',
  'Other Agricultural Produce': '🌱',
};

export function FarmerMarketplacePage({ lang, onLangChange, onNavigate }: FarmerMarketplacePageProps) {
  const [view, setView] = useState<'browse' | 'orders'>('browse');
  const [items, setItems] = useState<FarmerProduceItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [myOrders, setMyOrders] = useState<DirectFarmerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [q, setQ] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [locationFilter, setLocationFilter] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('AVAILABLE');

  const loadMarketplace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchFarmerMarketplaceProduce({
        q: q.trim() || undefined,
        category: selectedCategory,
        location: locationFilter.trim() || undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
        availability: availabilityFilter,
      });
      setItems(res.items);
      setCategories(res.categories);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load Direct from Farmers marketplace');
    } finally {
      setLoading(false);
    }
  }, [q, selectedCategory, locationFilter, maxPrice, availabilityFilter]);

  const loadMyOrders = useCallback(async () => {
    try {
      const res = await fetchBuyerFarmerOrders();
      setMyOrders(res.orders);
    } catch {
      // ignore if user has no orders or isn't logged in
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMarketplace();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadMarketplace]);

  useEffect(() => {
    void loadMyOrders();
  }, [loadMyOrders]);

  const handleCancelOrder = async (orderId: string | number) => {
    setError(null);
    setNotice(null);
    try {
      await cancelBuyerFarmerOrder(orderId);
      setNotice('Direct farmer order cancelled and wallet reservation released.');
      await Promise.all([loadMyOrders(), loadMarketplace()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to cancel order');
    }
  };

  return (
    <div className="hs-shell" data-testid="farmer-marketplace-page">
      <header className="hs-topbar">
        <button type="button" className="hs-brand" onClick={() => onNavigate('/catalog')}>
          <ArrowLeft size={18} />
          <span>Village Catalog</span>
        </button>
        <div className="hs-topbar-actions">
          <button
            type="button"
            className={`hs-btn hs-btn-sm ${view === 'browse' ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
            onClick={() => setView('browse')}
          >
            <Sprout size={15} />
            <span>Browse Produce</span>
          </button>
          <button
            type="button"
            className={`hs-btn hs-btn-sm ${view === 'orders' ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
            onClick={() => {
              setView('orders');
              void loadMyOrders();
            }}
          >
            <ShoppingBag size={15} />
            <span>My Direct Orders ({myOrders.length})</span>
          </button>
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
        <section className="hs-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <h1 className="hs-title">Direct from Farmers</h1>
              <p className="hs-subtitle" style={{ marginBottom: 0 }}>
                Buy fresh agricultural produce directly from local farmers — no pool MOQ required.
              </p>
            </div>
            <span className="hs-badge hs-badge-verified">Direct Farm Market</span>
          </div>

          {view === 'browse' && (
            <>
              <div style={{ marginTop: 14, position: 'relative' }}>
                <Search
                  size={18}
                  style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#6b5c4c' }}
                />
                <input
                  type="search"
                  className="hs-input"
                  style={{ paddingLeft: 38 }}
                  placeholder="Search tomato, ragi, mango, farmer, village..."
                  aria-label="Search farm produce"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>

              <div
                style={{
                  marginTop: 10,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: 10,
                }}
              >
                <input
                  type="text"
                  className="hs-input"
                  placeholder="Filter by village / location"
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                />
                <input
                  type="number"
                  min="1"
                  className="hs-input"
                  placeholder="Max price (₹)"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                />
                <select
                  className="hs-input"
                  aria-label="Availability filter"
                  value={availabilityFilter}
                  onChange={(e) => setAvailabilityFilter(e.target.value)}
                >
                  <option value="AVAILABLE">Available Now</option>
                  <option value="ALL">All Active</option>
                </select>
              </div>
            </>
          )}
        </section>

        {error && (
          <div className="hs-alert hs-alert-error">
            <div>{error}</div>
            <button
              type="button"
              className="hs-btn hs-btn-secondary hs-btn-sm"
              style={{ marginTop: 8 }}
              onClick={() => void loadMarketplace()}
            >
              Retry
            </button>
          </div>
        )}

        {notice && (
          <div className="hs-alert hs-alert-success" style={{ marginBottom: 14 }}>
            {notice}
          </div>
        )}

        {view === 'browse' ? (
          <>
            <div className="hs-cat-pills" role="tablist" aria-label="Farm produce categories">
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'All'}
                className={`hs-cat-pill ${selectedCategory === 'All' ? 'active' : ''}`}
                onClick={() => setSelectedCategory('All')}
              >
                All
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={selectedCategory === cat}
                  className={`hs-cat-pill ${selectedCategory === cat ? 'active' : ''}`}
                  onClick={() => setSelectedCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="hs-card">Loading farm produce...</div>
            ) : items.length === 0 ? (
              <div className="hs-card">No farm produce matches your filters right now.</div>
            ) : (
              <section className="hs-catalog-grid" aria-label="Direct farm produce listings">
                {items.map((item) => {
                  const thumbEmoji = FARMER_CATEGORY_EMOJI[item.category] ?? '🌱';
                  return (
                    <article key={String(item.id)} className="hs-product-card">
                      <div>
                        <div className="hs-product-thumb">
                          {item.images && item.images.length > 0 ? (
                            <img src={item.images[0]} alt={item.name} />
                          ) : (
                            <span aria-hidden="true">{thumbEmoji}</span>
                          )}
                        </div>
                        <div style={{ marginTop: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span className="hs-badge hs-badge-verified" style={{ fontSize: '0.72rem' }}>
                              Direct from Farmer
                            </span>
                            <span
                              className={`hs-badge ${item.availability_status === 'AVAILABLE' ? 'hs-badge-verified' : 'hs-badge-pending'}`}
                              style={{ fontSize: '0.72rem' }}
                            >
                              {item.availability_status}
                            </span>
                          </div>
                          <h2 className="hs-title" style={{ fontSize: '1.1rem', marginTop: 8, marginBottom: 4 }}>
                            {item.name}
                          </h2>
                          <div style={{ fontSize: '0.8rem', color: '#6b5c4c', marginBottom: 4 }}>{item.category}</div>
                          <div style={{ fontSize: '0.92rem', color: '#2b241d' }}>
                            <strong>₹{item.selling_price}/{item.unit}</strong> · Stock: <strong>{item.available_stock} {item.unit}</strong>
                          </div>
                          <div style={{ fontSize: '0.84rem', color: '#52473a', marginTop: 4 }}>
                            Farmer: <strong>{item.farmer_name}</strong>
                            {item.farmer_is_verified ? ' (Verified)' : ''}
                          </div>
                          {item.farmer_village && (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.8rem', color: '#6b5c4c', marginTop: 2 }}>
                              <MapPin size={13} /> {item.farmer_village}
                            </div>
                          )}
                          {item.harvest_date && (
                            <div style={{ fontSize: '0.78rem', color: '#6b5c4c', marginTop: 2 }}>
                              Harvested: {item.harvest_date}
                            </div>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        className="hs-btn hs-btn-primary hs-btn-sm"
                        style={{ width: '100%' }}
                        onClick={() => onNavigate(`/farmers-market/${item.id}`)}
                      >
                        View &amp; Order Direct
                      </button>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        ) : (
          <section className="hs-card" aria-label="My Direct Farmer Orders">
            <h2 className="hs-title" style={{ fontSize: '1.15rem', marginBottom: 12 }}>My Direct Farmer Orders</h2>
            {myOrders.length === 0 ? (
              <div style={{ color: '#6b5c4c' }}>You have not placed any direct farmer orders yet.</div>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {myOrders.map((ord) => (
                  <div
                    key={String(ord.id)}
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid #e2d7c6',
                      background: '#fffcf7',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 10,
                    }}
                  >
                    <div>
                      <strong>{ord.order_number} — {ord.produce_name}</strong>
                      <div style={{ fontSize: '0.86rem', color: '#52473a', marginTop: 2 }}>
                        Farmer: {ord.farmer_name} ({ord.farmer_village}) · {ord.qty} {ord.unit} × ₹{ord.unit_price} = <strong>₹{ord.total_amount}</strong>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#6b5c4c', marginTop: 2 }}>
                        Status: <strong>{ord.status}</strong> · Payment: {ord.payment_status}
                      </div>
                    </div>
                    {ord.status === 'PENDING' && (
                      <button
                        type="button"
                        className="hs-btn hs-btn-secondary hs-btn-sm"
                        onClick={() => void handleCancelOrder(ord.id)}
                      >
                        <XCircle size={15} />
                        <span>Cancel Order</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
