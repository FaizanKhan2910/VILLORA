import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Layers } from 'lucide-react';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../data/i18n';
import { BrandLogo } from '../components/BrandLogo';
import { TopWalletPill } from '../components/wallet/TopWalletPill';
import { HalliSantheLoader } from '../components/HalliSantheLoader';
import {
  fetchCatalogProductDetail,
  matchBrandPool,
  type CatalogBrandOption,
  type CatalogProductDetailResponse,
} from '../lib/catalogApi';
import { hasAuthToken } from '../lib/onboardingApi';
import '../styles/villager.css';
import '../styles/catalog.css';

interface ProductDetailPageProps {
  productKey: string;
  lang: AppLanguage;
  onLangChange: (lang: AppLanguage) => void;
  onNavigate: (to: string) => void;
}

export function ProductDetailPage({
  productKey,
  lang,
  onLangChange,
  onNavigate,
}: ProductDetailPageProps) {
  const [detail, setDetail] = useState<CatalogProductDetailResponse | null>(null);
  const [selectedBrand, setSelectedBrand] = useState<CatalogBrandOption | null>(null);
  const [loading, setLoading] = useState(true);
  const [matching, setMatching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchCatalogProductDetail(productKey);
      setDetail(res);
      setSelectedBrand(res.brands[0] ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load product details');
    } finally {
      setLoading(false);
    }
  }, [productKey]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleOpenBrandPool = async () => {
    if (!selectedBrand) return;
    if (!hasAuthToken()) {
      onNavigate('/login');
      return;
    }
    setMatching(true);
    setError(null);
    try {
      const res = await matchBrandPool({
        product_id: selectedBrand.product_id,
        brand: selectedBrand.brand,
      });
      onNavigate(`/pool/${res.pool_id}/live`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not find or open pool for this brand');
    } finally {
      setMatching(false);
    }
  };

  return (
    <div className="hs-shell">
      <header className="hs-topbar">
        <button type="button" className="hs-brand" onClick={() => onNavigate('/catalog')}>
          <ArrowLeft size={18} />
          <BrandLogo size={26} />
          <span>Catalog</span>
        </button>
        <div className="hs-topbar-actions">
          <TopWalletPill onNavigate={onNavigate} variant="light" />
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
        {error && <div className="hs-alert hs-alert-error">{error}</div>}

        {loading ? (
          <HalliSantheLoader fullScreen={false} subtitle="LOADING PRODUCT & BRANDS" />
        ) : !detail ? (
          <div className="hs-card">Product not found.</div>
        ) : (
          <section className="hs-card">
            <span className="hs-badge hs-badge-pending">{detail.category}</span>
            <h1 className="hs-title" style={{ marginTop: 8 }}>
              {lang === 'kn' && detail.name_kn ? detail.name_kn : detail.name_en}
            </h1>
            <p className="hs-subtitle">
              Choose a brand below. Each brand has its own independent community pool for your village cluster.
            </p>

            {detail.brands.length === 0 ? (
              <div className="hs-alert hs-alert-warn">
                No active brands are currently available for this product in your cluster.
              </div>
            ) : (
              <>
                <div className="hs-brand-grid" role="radiogroup" aria-label="Select brand">
                  {detail.brands.map((brandOpt) => {
                    const isSelected = selectedBrand?.product_id === brandOpt.product_id;
                    return (
                      <button
                        key={String(brandOpt.product_id)}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        className={`hs-brand-option ${isSelected ? 'selected' : ''}`}
                        onClick={() => setSelectedBrand(brandOpt)}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                          <strong style={{ fontSize: '1.1rem' }}>{brandOpt.brand}</strong>
                          {isSelected && <CheckCircle2 size={18} color="#266b46" />}
                        </div>
                        <div style={{ fontSize: '0.92rem', color: '#453b2f' }}>
                          Local shop: <strong>₹{brandOpt.shop_price}/{brandOpt.unit}</strong>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: brandOpt.active_pool_id ? '#266b46' : '#6b5c4c', fontWeight: 600 }}>
                          {brandOpt.active_pool_id
                            ? `Active Pool (${brandOpt.active_pool_state})`
                            : 'Starts a new village pool'}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div style={{ marginTop: 18 }}>
                  <button
                    type="button"
                    className="hs-btn hs-btn-primary"
                    style={{ width: '100%' }}
                    disabled={!selectedBrand || matching}
                    onClick={handleOpenBrandPool}
                  >
                    <Layers size={18} />
                    <span>
                      {matching
                        ? 'Opening brand pool...'
                        : selectedBrand
                          ? `Open ${selectedBrand.brand} Pool`
                          : 'Select a brand'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
