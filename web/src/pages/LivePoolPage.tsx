import { useEffect, useState } from 'react';
import '../styles/live-pool.css';
import {
  AlertTriangle,
  ArrowLeft,
  MapPin,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { OrderPanel } from '../components/pool/OrderPanel';
import { PoolPot } from '../components/pool/PoolPot';
import { TierStepChart } from '../components/pool/TierStepChart';
import { usePool } from '../hooks/usePool';
import { fetchHouseholds, resetDemoPool } from '../lib/api';
import type { Household } from '../types/api';
import type { Language } from '../types/scene';

interface PoolPageProps {
  poolId: number;
  lang: Language;
  onLangChange: (lang: Language) => void;
  onBackHome: () => void;
}

export function LivePoolPage({ poolId, lang, onLangChange, onBackHome }: PoolPageProps) {
  const { pool, loading, error, isLive, refresh } = usePool(poolId, 2000);
  const [householdsList, setHouseholdsList] = useState<Household[]>([]);
  const [resetting, setResetting] = useState(false);
  const [resetGeneration, setResetGeneration] = useState(0);

  const villageName = pool?.village;

  useEffect(() => {
    if (!villageName) return;
    const ctrl = new AbortController();
    fetchHouseholds(villageName, ctrl.signal)
      .then((rows) => {
        if (Array.isArray(rows)) {
          setHouseholdsList(rows);
        }
      })
      .catch(() => {
        // Non-critical enhancement; numeric household ID input always works standalone
      });
    return () => ctrl.abort();
  }, [villageName, resetGeneration]);

  const handleResetDemo = async () => {
    if (resetting) return;
    setResetting(true);
    try {
      await resetDemoPool();
      setResetGeneration((g) => g + 1);
      await refresh();
    } catch {
      // Ignore if DEV=0 on production deployments
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="pool-shell">
      <div className="scene-vignette pool-vignette" aria-hidden="true" />

      {/* Top Navigation Bar */}
      <header className="pool-topbar" role="banner">
        <div className="pool-topbar-left">
          <button
            type="button"
            className="pool-back-btn"
            onClick={onBackHome}
            aria-label="Back to Kolar 3D Village Map"
          >
            <ArrowLeft size={16} />
            <span>{lang === 'kn' ? '3D ನಕ್ಷೆ' : '3D Map'}</span>
          </button>

          <button type="button" className="brand-btn" onClick={onBackHome}>
            <span className="brand-emblem" aria-hidden="true">
              <BrandLogo size={34} />
            </span>
            <span className="brand-text">
              <span className="brand-title">Halli Santhe</span>
              <span className="brand-sub">
                {lang === 'kn' ? 'ಗ್ರಾಮ ಸಾಮೂಹಿಕ ಖರೀದಿ' : 'Village Collective Pool'}
              </span>
            </span>
          </button>
        </div>

        <div className="pool-topbar-right">
          <span
            className={`sync-pill ${isLive ? 'online' : 'degraded'}`}
            title={
              isLive
                ? 'Polling /api/pools every 2s'
                : 'Showing last known pool state while reconnecting'
            }
          >
            <span className="sync-dot" aria-hidden="true" />
            <span>
              {isLive
                ? lang === 'kn'
                  ? 'ನೇರ ಸಂಪರ್ಕ'
                  : 'Live · 2s'
                : lang === 'kn'
                  ? 'ಮರುಸಂಪರ್ಕ…'
                  : 'Reconnecting…'}
            </span>
          </span>

          <button
            type="button"
            className="pool-reset-btn"
            onClick={handleResetDemo}
            disabled={resetting}
            title="Reset demo orders (/api/dev/reset)"
          >
            <RotateCcw size={13} className={resetting ? 'spin-icon' : undefined} />
            <span>{lang === 'kn' ? 'ಮರುಹೊಂದಿಸಿ' : 'Reset Demo'}</span>
          </button>

          <div className="lang-toggle" role="group" aria-label="Language">
            <button
              type="button"
              className="lang-btn"
              aria-pressed={lang === 'en'}
              onClick={() => onLangChange('en')}
            >
              EN
            </button>
            <button
              type="button"
              className="lang-btn"
              aria-pressed={lang === 'kn'}
              onClick={() => onLangChange('kn')}
            >
              ಕನ್ನಡ
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="pool-main">
        {pool === null && loading ? (
          <div className="pool-empty-card" role="status">
            <RefreshCw size={24} className="spin-icon" />
            <h2>
              {lang === 'kn'
                ? 'ಗ್ರಾಮದ ಗುಂಪಿನ ಮಾಹಿತಿ ಲೋಡ್ ಆಗುತ್ತಿದೆ…'
                : 'Loading village collective pool…'}
            </h2>
          </div>
        ) : pool === null && error ? (
          <div className="pool-empty-card error" role="alert">
            <AlertTriangle size={26} />
            <h2>
              {lang === 'kn'
                ? 'ಸರ್ವರ್ ಸಂಪರ್ಕಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ'
                : 'Could not load village pool'}
            </h2>
            <p>{error.message}</p>
            <button type="button" className="btn-secondary retry-btn" onClick={() => void refresh()}>
              <RefreshCw size={15} />
              <span>{lang === 'kn' ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Retry connection'}</span>
            </button>
          </div>
        ) : pool ? (
          <>
            {/* Pool Header Strip */}
            <section className="pool-hero-header" aria-label="Pool summary">
              <div className="pool-hero-titles">
                <div className="pool-village-meta">
                  <span className="pool-village-pill">
                    <MapPin size={13} aria-hidden="true" />
                    <span>{pool.village}</span>
                  </span>
                  <span className="pool-id-tag">POOL #{pool.id}</span>
                </div>

                <div className="pool-product-heading">
                  <h1 className="pool-product-en">{pool.product}</h1>
                  {pool.product_kn && (
                    <span className="pool-product-kn" lang="kn">
                      {pool.product_kn}
                    </span>
                  )}
                </div>
              </div>

              <div className="pool-state-cluster">
                <span
                  className={`pool-state-badge state-${pool.state.toLowerCase()}`}
                  data-testid="pool-state-badge"
                >
                  <span className="state-pulse" aria-hidden="true" />
                  <span>{pool.state}</span>
                </span>
              </div>
            </section>

            {/* 3-Column / Responsive Collective Layout */}
            <div className="pool-workspace-grid">
              <div className="pool-left-column">
                <PoolPot
                  totalQty={pool.total_qty}
                  unit={pool.unit}
                  households={pool.households}
                  orderCount={pool.order_count}
                  currentUnitPrice={pool.current_unit_price}
                  shopPrice={pool.shop_price}
                  tiers={pool.tiers}
                  lang={lang}
                />

                <TierStepChart
                  tiers={pool.tiers}
                  totalQty={pool.total_qty}
                  unit={pool.unit}
                  shopPrice={pool.shop_price}
                  currentUnitPrice={pool.current_unit_price}
                  nextTierQty={pool.next_tier_qty}
                  nextTierPrice={pool.next_tier_price}
                  lang={lang}
                />
              </div>

              <div className="pool-right-column">
                <OrderPanel
                  key={`${pool.id}-${resetGeneration}`}
                  pool={pool}
                  lang={lang}
                  householdsList={householdsList}
                  onOrderSuccess={async () => {
                    await refresh();
                  }}
                />
              </div>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
