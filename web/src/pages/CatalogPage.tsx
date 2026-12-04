import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, MapPin, Search, ShoppingBag, Sprout } from 'lucide-react';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../data/i18n';
import { BrandLogo } from '../components/BrandLogo';
import { TopWalletPill } from '../components/wallet/TopWalletPill';
import { HalliSantheLoader } from '../components/HalliSantheLoader';
import {
  fetchCatalogCategories,
  fetchCatalogProducts,
  type CatalogCategory,
  type CatalogProduct,
} from '../lib/catalogApi';
import '../styles/villager.css';
import '../styles/catalog.css';

interface CatalogPageProps {
  lang: AppLanguage;
  onLangChange: (lang: AppLanguage) => void;
  onNavigate: (to: string) => void;
}

const PRODUCT_SVG_MAP: Record<string, string> = {
  'cooking-oil': '/products/cooking-oil.svg',
  'sona-masoori-rice': '/products/rice.svg',
  milk: '/products/milk.svg',
  ragi: '/products/wheat.svg',
  'bathing-soap': '/products/shampoo.svg',
};

function resolveProductThumb(productKey: string, category: string, images: string[]): string | null {
  if (images && images.length > 0 && images[0]) return images[0];
  if (PRODUCT_SVG_MAP[productKey]) return PRODUCT_SVG_MAP[productKey];
  if (category === 'Cooking oil') return '/products/cooking-oil.svg';
  if (category === 'Milk and dairy') return '/products/milk.svg';
  if (category === 'Rice and grains') return '/products/rice.svg';
  return null;
}

const CATEGORY_EMOJI: Record<string, string> = {
  'Milk and dairy': '🥛',
  'Rice and grains': '🌾',
  'Cooking oil': '🌻',
  Pulses: '🫘',
  Vegetables: '🍅',
  'Daily essentials': '🧂',
  'Other available village products': '🌱',
};

const CATALOG_COPY: Record<
  AppLanguage,
  {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    allCategories: string;
    startingAt: string;
    activePools: string;
    viewProduct: string;
    loading: string;
    empty: string;
    backDashboard: string;
  }
> = {
  en: {
    title: 'Village Product Catalog',
    subtitle: 'Select a product, pick your preferred brand, and join its separate community pool.',
    searchPlaceholder: 'Search milk, rice, oil, brand...',
    allCategories: 'All',
    startingAt: 'Local shop from',
    activePools: 'active pool(s)',
    viewProduct: 'Select Brand',
    loading: 'Loading village catalog...',
    empty: 'No matching products available for your village cluster.',
    backDashboard: 'Dashboard',
  },
  kn: {
    title: 'ಗ್ರಾಮದ ವಸ್ತುಗಳ ಪಟ್ಟಿ',
    subtitle: 'ವಸ್ತುವನ್ನು ಆಯ್ಕೆಮಾಡಿ, ನಿಮ್ಮ ನೆಚ್ಚಿನ ಬ್ರ್ಯಾಂಡ್ ಆರಿಸಿ ಮತ್ತು ಅದರ ಪ್ರತ್ಯೇಕ ಗುಂಪಿಗೆ ಸೇರಿ.',
    searchPlaceholder: 'ಹಾಲು, ಅಕ್ಕಿ, ಎಣ್ಣೆ, ಬ್ರ್ಯಾಂಡ್ ಹುಡುಕಿ...',
    allCategories: 'ಎಲ್ಲಾ',
    startingAt: 'ಅಂಗಡಿ ಬೆಲೆ',
    activePools: 'ಸಕ್ರಿಯ ಗುಂಪುಗಳು',
    viewProduct: 'ಬ್ರ್ಯಾಂಡ್ ಆಯ್ಕೆಮಾಡಿ',
    loading: 'ಪಟ್ಟಿ ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
    empty: 'ನಿಮ್ಮ ಗ್ರಾಮ ಗುಂಪಿಗೆ ಯಾವುದೇ ವಸ್ತುಗಳು ಕಂಡುಬಂದಿಲ್ಲ.',
    backDashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
  },
  te: {
    title: 'గ్రామ ఉత్పత్తుల జాబితా',
    subtitle: 'ఉత్పత్తిని ఎంచుకోండి, మీ బ్రాండ్‌ను ఎంచుకుని దాని ప్రత్యేక పూల్‌లో చేరండి.',
    searchPlaceholder: 'పాలు, బియ్యం, నూనె, బ్రాండ్ వెతకండి...',
    allCategories: 'అన్నీ',
    startingAt: 'దుకాణం ధర',
    activePools: 'యాక్టివ్ పూల్స్',
    viewProduct: 'బ్రాండ్ ఎంచుకోండి',
    loading: 'జాబితా లోడ్ అవుతోంది...',
    empty: 'మీ క్లస్టర్‌కు ఉత్పత్తులు కనుగొనబడలేదు.',
    backDashboard: 'డ్యాష్‌బోర్డ్',
  },
  hi: {
    title: 'गाँव उत्पाद सूची',
    subtitle: 'उत्पाद चुनें, अपना पसंदीदा ब्रांड चुनें और उसके अलग समूह से जुड़ें।',
    searchPlaceholder: 'दूध, चावल, तेल, ब्रांड खोजें...',
    allCategories: 'सभी',
    startingAt: 'दुकान मूल्य',
    activePools: 'सक्रिय पूल',
    viewProduct: 'ब्रांड चुनें',
    loading: 'सूची लोड हो रही है...',
    empty: 'आपके गाँव क्लस्टर के लिए कोई उत्पाद नहीं मिला।',
    backDashboard: 'डैशबोर्ड',
  },
};

export function CatalogPage({ lang, onLangChange, onNavigate }: CatalogPageProps) {
  const t = CATALOG_COPY[lang] ?? CATALOG_COPY.en;
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [villageName, setVillageName] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadCatalog = useCallback(async (cat: string, q: string) => {
    setLoading(true);
    setError(null);
    try {
      const [cats, prodRes] = await Promise.all([
        fetchCatalogCategories(),
        fetchCatalogProducts({ category: cat, q }),
      ]);
      setCategories(cats);
      setProducts(prodRes.products);
      setVillageName(prodRes.village_name);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load catalog');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCatalog(selectedCategory, searchQuery);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadCatalog, selectedCategory, searchQuery]);

  return (
    <div className="cat-shell">
      <header className="cat-topbar">
        <div className="cat-topbar-left">
          <button type="button" className="hs-brand" style={{ color: '#fbf4e4' }} onClick={() => onNavigate('/dashboard')}>
            <ArrowLeft size={18} />
            <BrandLogo size={28} />
            <span>{t.backDashboard}</span>
          </button>
          {villageName && (
            <span className="cat-village-pill">
              <MapPin size={12} />
              <span>{villageName}</span>
            </span>
          )}
        </div>

        <div className="cat-search-bar">
          <Search size={17} className="cat-search-icon" />
          <input
            type="search"
            className="cat-search-input"
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="cat-topbar-right">
          <TopWalletPill onNavigate={onNavigate} variant="light" />
          <button
            type="button"
            className="cat-farmers-nav-btn"
            onClick={() => onNavigate('/farmers-market')}
          >
            <Sprout size={14} />
            <span>Direct from Farmers</span>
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

      <main className="cat-container">
        {/* Cinematic Golden-Hour Hero Banner */}
        <section className="cat-hero">
          <div>
            <div className="cat-hero-eyebrow">
              <MapPin size={12} />
              <span>{villageName ? `${villageName} Village Collective` : 'Kolar Village Collective'}</span>
            </div>
            <h1 className="cat-hero-title">{t.title}</h1>
            <p className="cat-hero-subtitle">{t.subtitle}</p>
            <div className="cat-hero-stats">
              <span className="cat-hero-stat">{products.length} Products</span>
              <span className="cat-hero-stat">Separate Brand Pools</span>
              <span className="cat-hero-stat gold">Collective Wholesale Savings</span>
            </div>
          </div>

          <div className="cat-farmers-card">
            <span className="cat-farmers-badge">
              <Sprout size={13} />
              <span>Direct from Farmers</span>
            </span>
            <h2 className="cat-farmers-title">Fresh Local Harvest</h2>
            <p className="cat-farmers-desc">
              Buy fresh harvest directly from local farmers — no pool minimum required.
            </p>
            <button
              type="button"
              className="cat-farmers-cta"
              onClick={() => onNavigate('/farmers-market')}
            >
              <span>Browse Farm Produce</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </section>

        {/* Category Filter Pills */}
        <div className="hs-cat-pills" role="tablist" aria-label="Product categories">
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === 'All'}
            className={`hs-cat-pill ${selectedCategory === 'All' ? 'active' : ''}`}
            onClick={() => setSelectedCategory('All')}
          >
            {t.allCategories}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.name}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat.name}
              className={`hs-cat-pill ${selectedCategory === cat.name ? 'active' : ''}`}
              onClick={() => setSelectedCategory(cat.name)}
            >
              {cat.name} ({cat.count})
            </button>
          ))}
        </div>

        {error && (
          <div className="hs-alert hs-alert-error">
            <div>{error}</div>
            <button
              type="button"
              className="hs-btn hs-btn-secondary hs-btn-sm"
              style={{ marginTop: 8 }}
              onClick={() => void loadCatalog(selectedCategory, searchQuery)}
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <HalliSantheLoader fullScreen={false} subtitle={t.loading} />
        ) : products.length === 0 ? (
          <div className="hs-card">{t.empty}</div>
        ) : (
          <section className="hs-catalog-grid" aria-label="Catalog products">
            {products.map((prod) => {
              const displayName = lang === 'kn' && prod.name_kn ? prod.name_kn : prod.name_en;
              const thumbSrc = resolveProductThumb(prod.product_key, prod.category, prod.images);
              const thumbEmoji = CATEGORY_EMOJI[prod.category] ?? '🧺';
              return (
                <article key={prod.product_key} className="hs-product-card">
                  <div>
                    <div className="hs-product-thumb">
                      {thumbSrc ? (
                        <img src={thumbSrc} alt={displayName} />
                      ) : (
                        <span aria-hidden="true">{thumbEmoji}</span>
                      )}
                      {prod.active_pools_count > 0 && (
                        <span className="cat-pool-pill">
                          {prod.active_pools_count} {t.activePools}
                        </span>
                      )}
                    </div>
                    <div style={{ marginTop: 12 }}>
                      <span className="cat-card-category">{prod.category}</span>
                      <h2 className="cat-card-title">{displayName}</h2>
                      <div className="cat-card-price">
                        {t.startingAt}: <strong>₹{prod.starting_price}/{prod.unit}</strong>
                      </div>
                    </div>

                    <div className="hs-brand-chips">
                      {prod.brands.map((b) => (
                        <span key={String(b.product_id)} className="hs-brand-chip">
                          {b.brand} · ₹{b.shop_price}
                        </span>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="cat-select-btn"
                    onClick={() => onNavigate(`/catalog/${encodeURIComponent(prod.product_key)}`)}
                  >
                    <ShoppingBag size={16} />
                    <span>{t.viewProduct}</span>
                  </button>
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
