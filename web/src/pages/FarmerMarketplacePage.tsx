import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, MapPin, Search, ShoppingBag, Sprout, XCircle } from 'lucide-react';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../data/i18n';
import { BrandLogo } from '../components/BrandLogo';
import { HalliSantheLoader } from '../components/HalliSantheLoader';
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
    <div className="cat-shell" data-testid="farmer-marketplace-page">
      <header className="cat-topbar">
        <div className="cat-topbar-left">
          <button type="button" className="hs-brand" style={{ color: '#fbf4e4' }} onClick={() => onNavigate('/catalog')}>
            <ArrowLeft size={18} />
            <BrandLogo size={28} />
            <span>Village Catalog</span>
          </button>
        </div>

        {view === 'browse' ? (
          <div className="cat-search-bar">
            <Search size={17} className="cat-search-icon" />
            <input
              type="search"
              className="cat-search-input"
              placeholder="Search tomato, ragi, mango, farmer, village..."
              aria-label="Search farm produce"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        ) : (
          <div />
        )}

        <div className="cat-topbar-right">
          <button
            type="button"
            className={`fm-tab-btn ${view === 'browse' ? 'active' : ''}`}
            onClick={() => setView('browse')}
          >
            <Sprout size={15} />
            <span>Browse Produce</span>
          </button>
          <button
            type="button"
            className={`fm-tab-btn ${view === 'orders' ? 'active' : ''}`}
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
            className="cat-lang-select"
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

      <main className="cat-container">
        <section className="cat-hero">
          <div className="cat-hero-content">
            <span className="cat-hero-eyebrow">
              <Sprout size={14} /> Direct Farm Market
            </span>
            <h1 className="cat-hero-title">Direct from Farmers</h1>
            <p className="cat-hero-subtitle">
              Buy fresh agricultural produce directly from local farmers — no pool MOQ required.
            </p>
            <div className="cat-hero-stats">
              <span className="cat-hero-stat">
                {items.length} Produce Listing{items.length === 1 ? '' : 's'}
              </span>
              <span className="cat-hero-stat">No Pool MOQ</span>
              <span className="cat-hero-stat">
                {myOrders.length} Direct Order{myOrders.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        </section>

        {error && (
          <div className="hs-alert hs-alert-error" style={{ marginTop: 18 }}>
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
          <div className="hs-alert hs-alert-success" style={{ marginTop: 18 }}>
            {notice}
          </div>
        )}

        {view === 'browse' ? (
          <>
            <section className="fm-filter-bar" aria-label="Filter farm produce">
              <input
                type="text"
                className="fm-filter-input"
                placeholder="Filter by village / location"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
              />
              <input
                type="number"
                min="1"
                className="fm-filter-input"
                placeholder="Max price (₹)"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
              />
              <select
                className="fm-filter-input"
                aria-label="Availability filter"
                value={availabilityFilter}
                onChange={(e) => setAvailabilityFilter(e.target.value)}
              >
                <option value="AVAILABLE">Available Now</option>
                <option value="ALL">All Active</option>
              </select>
            </section>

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
              <HalliSantheLoader fullScreen={false} subtitle="LOADING FARM PRODUCE" />
            ) : items.length === 0 ? (
              <div className="fm-empty-card">No farm produce matches your filters right now.</div>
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
                          <span className="cat-pool-pill">{item.availability_status}</span>
                        </div>

                        <div style={{ marginTop: 14 }}>
                          <span className="cat-card-category">{item.category}</span>
                          <h2 className="cat-card-title">{item.name}</h2>
                          <div className="cat-card-price">
                            <strong>
                              ₹{item.selling_price}/{item.unit}
                            </strong>{' '}
                            · Stock: {item.available_stock} {item.unit}
                          </div>

                          <div className="fm-farmer-meta">
                            <div className="fm-farmer-badge">Direct from Farmer</div>
                            <div>
                              Farmer: <strong>{item.farmer_name}</strong>
                              {item.farmer_is_verified ? ' (Verified)' : ''}
                            </div>
                            {item.farmer_village && (
                              <div className="fm-meta-row">
                                <MapPin size={13} />
                                <span>{item.farmer_village}</span>
                              </div>
                            )}
                            {item.harvest_date && (
                              <div className="fm-meta-row">Harvested: {item.harvest_date}</div>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="cat-select-btn"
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
          <section className="fm-orders-panel" aria-label="My Direct Farmer Orders">
            <h2 className="fm-orders-title">My Direct Farmer Orders</h2>
            {myOrders.length === 0 ? (
              <div style={{ color: '#4f6157' }}>You have not placed any direct farmer orders yet.</div>
            ) : (
              <div className="fm-orders-list">
                {myOrders.map((ord) => (
                  <div key={String(ord.id)} className="fm-order-row">
                    <div>
                      <strong style={{ color: '#16291f' }}>
                        {ord.order_number} — {ord.produce_name}
                      </strong>
                      <div style={{ fontSize: '0.86rem', color: '#4f6157', marginTop: 4 }}>
                        Farmer: {ord.farmer_name} ({ord.farmer_village}) · {ord.qty} {ord.unit} × ₹{ord.unit_price} ={' '}
                        <strong style={{ color: '#16291f' }}>₹{ord.total_amount}</strong>
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#5b492e', marginTop: 3 }}>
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
