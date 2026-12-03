import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw, UserPlus } from 'lucide-react';
import {
  CRATE_CAPACITY,
  CommunityCrate,
  computeCrateItemCount,
} from '../components/pool/CommunityCrate';
import { CommunityPot } from '../components/pool/CommunityPot';
import { PoolActivity } from '../components/pool/PoolActivity';
import { PoolHeader } from '../components/pool/PoolHeader';
import { PoolPriceProgress } from '../components/pool/PoolPriceProgress';
import { PoolProductInfo } from '../components/pool/PoolProductInfo';
import {
  POOL_PRODUCTS,
  POOL_PRODUCT_LIST,
  buildPoolContract,
  computeTierStatus,
  getInitialActivities,
} from '../data/poolProducts';
import { POOL_TRANSLATIONS } from '../data/poolTranslations';
import '../styles/pool.css';
import type { MaterialType, PoolActivityItem, PoolLanguage } from '../types/pool';

export interface PoolPageProps {
  onBack?: () => void;
}

const DEMO_NEIGHBORS: Array<{ en: string; kn: string }> = [
  { en: 'Ramesh Gowda’s Home', kn: 'ರಮೇಶ್ ಗೌಡರ ಮನೆ' },
  { en: 'Savitha Devi’s Family', kn: 'ಸವಿತಾ ದೇವಿ ಅವರ ಕುಟುಂಬ' },
  { en: 'Manjunath’s Household', kn: 'ಮಂಜುನಾಥ್ ಅವರ ಕುಟುಂಬ' },
  { en: 'Kavitha’s Home', kn: 'ಕವಿತಾ ಅವರ ಮನೆ' },
  { en: 'Narayanaswamy’s Family', kn: 'ನಾರಾಯಣಸ್ವಾಮಿ ಅವರ ಕುಟುಂಬ' },
  { en: 'Anitha’s Household', kn: 'ಅನಿತಾ ಅವರ ಕುಟುಂಬ' },
];

export function PoolPage({ onBack }: PoolPageProps) {
  const [lang, setLang] = useState<PoolLanguage>('en');
  const [selectedId, setSelectedId] = useState<MaterialType>('cooking_oil');

  const product = POOL_PRODUCTS[selectedId];
  const [totalQty, setTotalQty] = useState<number>(product.initial_qty);
  const [households, setHouseholds] = useState<number>(product.initial_households);
  const [pourTrigger, setPourTrigger] = useState<number>(0);
  const [joinedPool, setJoinedPool] = useState<boolean>(false);
  const [liveFeedEnabled, setLiveFeedEnabled] = useState<boolean>(true);
  const [liveViewers, setLiveViewers] = useState<number>(14);
  const [activities, setActivities] = useState<PoolActivityItem[]>(() =>
    getInitialActivities(product)
  );
  const neighborIdxRef = useRef(0);
  const [isBigScreen, setIsBigScreen] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(min-width: 880px)').matches;
  });
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mqDesktop = window.matchMedia('(min-width: 880px)');
    const mqMobile = window.matchMedia('(max-width: 767px)');
    const onDesktopChange = (e: MediaQueryListEvent) => setIsBigScreen(e.matches);
    const onMobileChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsBigScreen(mqDesktop.matches);
    setIsMobile(mqMobile.matches);
    mqDesktop.addEventListener('change', onDesktopChange);
    mqMobile.addEventListener('change', onMobileChange);
    return () => {
      mqDesktop.removeEventListener('change', onDesktopChange);
      mqMobile.removeEventListener('change', onMobileChange);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const handleSelectProduct = (id: MaterialType) => {
    const nextProd = POOL_PRODUCTS[id];
    setSelectedId(id);
    setTotalQty(nextProd.initial_qty);
    setHouseholds(nextProd.initial_households);
    setJoinedPool(false);
    setActivities(getInitialActivities(nextProd));
    setPourTrigger((c) => c + 1);
  };

  const poolContract = useMemo(
    () => buildPoolContract(product, totalQty, households),
    [product, totalQty, households]
  );

  const addQuantity = useCallback(
    (
      delta: number,
      options?: {
        isJoinAction?: boolean;
        customHousehold?: { en: string; kn: string };
        actionType?: 'joined' | 'increased';
      }
    ) => {
      setTotalQty((prevTotal) => {
        const prevTier = computeTierStatus(product.tiers, prevTotal);
        const nextQty = Math.min(product.target_qty + 50, prevTotal + delta);
        const nextTier = computeTierStatus(product.tiers, nextQty);

        const isJoin = options?.isJoinAction ?? false;
        const householdName =
          options?.customHousehold ??
          (isJoin
            ? { en: 'Your Household', kn: 'ನಿಮ್ಮ ಕುಟುಂಬ' }
            : { en: 'Kolar Neighbor', kn: 'ಕೋಲಾರ ನೆರೆಹೊರೆ' });

        const newItems: PoolActivityItem[] = [
          {
            id: `act-${Date.now()}-${Math.random()}`,
            type: options?.actionType ?? (isJoin ? 'joined' : 'increased'),
            householdName,
            qtyDelta: delta,
            unitLabel: product.unit,
            timeAgo: { en: 'Just now', kn: 'ಈಗಷ್ಟೇ' },
          },
        ];

        if (nextTier.currentPrice < prevTier.currentPrice) {
          newItems.unshift({
            id: `mile-${Date.now()}-${Math.random()}`,
            type: 'milestone',
            householdName: { en: 'Chinnapura Pool', kn: 'ಚಿನ್ನಾಪುರ ಗುಂಪು' },
            milestonePrice: nextTier.currentPrice,
            timeAgo: { en: 'Just now', kn: 'ಈಗಷ್ಟೇ' },
          });
        }

        setActivities((prev) => [...newItems, ...prev].slice(0, 5));
        return nextQty;
      });

      setHouseholds((h) => h + 1);
      setPourTrigger((c) => c + 1);
    },
    [product]
  );

  const handleAddUser = useCallback(() => {
    const neighbor = DEMO_NEIGHBORS[neighborIdxRef.current % DEMO_NEIGHBORS.length];
    neighborIdxRef.current += 1;
    setLiveViewers((v) => Math.min(28, v + 1));
    addQuantity(3, {
      customHousehold: neighbor,
      actionType: 'joined',
    });
  }, [addQuantity]);

  // Live viewer subtle fluctuation
  useEffect(() => {
    if (!liveFeedEnabled) return;
    const viewerTimer = window.setInterval(() => {
      setLiveViewers((v) => {
        const delta = Math.random() > 0.45 ? 1 : -1;
        return Math.max(8, Math.min(26, v + delta));
      });
    }, 3600);
    return () => window.clearInterval(viewerTimer);
  }, [liveFeedEnabled]);

  // Live village feed ticker
  useEffect(() => {
    if (!liveFeedEnabled) return;
    const timer = window.setInterval(() => {
      setTotalQty((curr) => {
        if (curr >= product.target_qty + 20) return curr;
        const neighbor = DEMO_NEIGHBORS[neighborIdxRef.current % DEMO_NEIGHBORS.length];
        neighborIdxRef.current += 1;
        const delta = (neighborIdxRef.current % 3) + 2; // 2..4 units
        const prevTier = computeTierStatus(product.tiers, curr);
        const nextQty = Math.min(product.target_qty + 50, curr + delta);
        const nextTier = computeTierStatus(product.tiers, nextQty);

        const newItems: PoolActivityItem[] = [
          {
            id: `live-${Date.now()}-${Math.random()}`,
            type: 'joined',
            householdName: neighbor,
            qtyDelta: delta,
            unitLabel: product.unit,
            timeAgo: { en: 'Live · Just now', kn: 'ಲೈವ್ · ಈಗಷ್ಟೇ' },
          },
        ];

        if (nextTier.currentPrice < prevTier.currentPrice) {
          newItems.unshift({
            id: `mile-${Date.now()}-${Math.random()}`,
            type: 'milestone',
            householdName: { en: 'Chinnapura Pool', kn: 'ಚಿನ್ನಾಪುರ ಗುಂಪು' },
            milestonePrice: nextTier.currentPrice,
            timeAgo: { en: 'Live · Just now', kn: 'ಲೈವ್ · ಈಗಷ್ಟೇ' },
          });
        }

        setActivities((prev) => [...newItems, ...prev].slice(0, 5));
        setHouseholds((h) => h + 1);
        setPourTrigger((c) => c + 1);
        return nextQty;
      });
    }, 4500);

    return () => window.clearInterval(timer);
  }, [liveFeedEnabled, product]);

  const handleReset = () => {
    setTotalQty(product.initial_qty);
    setHouseholds(product.initial_households);
    setJoinedPool(false);
    setActivities(getInitialActivities(product));
  };

  const handleJoinPool = () => {
    if (!joinedPool) {
      setJoinedPool(true);
      addQuantity(5, { isJoinAction: true });
    }
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      window.location.href = '/';
    }
  };

  const t = POOL_TRANSLATIONS[lang];
  const unit = product.unit[lang];
  const fillPct = Math.min(100, Math.round((totalQty / product.target_qty) * 100));
  const remainingToNext =
    poolContract.next_tier_qty !== null
      ? Math.max(0, poolContract.next_tier_qty - totalQty)
      : 0;
  const savings = Math.max(0, product.shop_price - poolContract.current_unit_price);
  const savingsPct =
    product.shop_price > 0 ? Math.round((savings / product.shop_price) * 100) : 0;
  const crateItemCount = computeCrateItemCount(totalQty, product.target_qty);

  return (
    <div className="pool-page-shell">
      <PoolHeader
        lang={lang}
        onLangChange={setLang}
        poolState={poolContract.state}
        liveViewers={liveViewers}
        onBack={handleBack}
      />

      <main className="pool-container">
        {/* Clean product switcher bar */}
        <nav className="pool-product-switcher" aria-label="Available village pools">
          {POOL_PRODUCT_LIST.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`pool-switch-tab ${selectedId === item.id ? 'active' : ''}`}
              onClick={() => handleSelectProduct(item.id)}
            >
              {item.shortName[lang]}
            </button>
          ))}
        </nav>

        {isMobile ? (
          <div className="m-pool-stack">
            {/* 3. Centered 3D Crate Hero Stage (Main Showcase — Above the Fold) */}
            <section className="m-pool-crate-hero" aria-label="Community Crate Showcase">
              <div className="m-pool-stage-pill top-left">
                <strong>{households}</strong> {t.familiesJoinedLabel.toLowerCase()}
              </div>

              <CommunityCrate
                material={product.material}
                currentQty={totalQty}
                targetQty={product.target_qty}
                pourTrigger={pourTrigger}
                hideCaption
                mobileStage
                ariaLabel={`${product.name[lang]} crate ${fillPct}% full (${totalQty} of ${product.target_qty} ${unit})`}
              />

              <div className="m-pool-stage-pill bottom-right">
                {crateItemCount} / {CRATE_CAPACITY} crate units
              </div>
            </section>

            {/* 4. Hero Product & Live Progress Card */}
            <section className="m-pool-hero-card" aria-label={product.name[lang]}>
              <div className="m-pool-hero-head">
                <h1 className="m-pool-hero-title">{product.name[lang]}</h1>
                <span className="m-pool-hero-unit">1 {unit}</span>
              </div>

              <div className="m-pool-price-row">
                <strong className="m-pool-price-current">
                  ₹{poolContract.current_unit_price}
                  <span>/{unit}</span>
                </strong>
                <s className="m-pool-price-strike">
                  ₹{product.shop_price}/{unit}
                </s>
                {savings > 0 && (
                  <span className="m-pool-savings-pill">
                    Save ₹{savings}/{unit} · {savingsPct}% {t.offLabel}
                  </span>
                )}
              </div>

              <div className="m-pool-progress-wrap">
                <div
                  className="pool-progress-bar"
                  role="progressbar"
                  aria-valuenow={fillPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div className="pool-progress-fill" style={{ width: `${fillPct}%` }} />
                </div>

                <div className="m-pool-progress-meta">
                  <span className="m-pool-progress-qty">
                    <strong>
                      {totalQty} {unit}
                    </strong>{' '}
                    / {product.target_qty} {unit} {t.targetLabel.toLowerCase()}
                  </span>
                  <span className="m-pool-progress-next">
                    {poolContract.next_tier_qty !== null && poolContract.next_tier_price !== null
                      ? lang === 'kn'
                        ? `₹${poolContract.next_tier_price}/${unit} ಗಾಗಿ ${remainingToNext} ${unit} ಬಾಕಿ`
                        : `${remainingToNext} ${unit} left to unlock ₹${poolContract.next_tier_price}/${unit}`
                      : t.maxTierReached}
                  </span>
                </div>
              </div>
            </section>

            {/* 5. Interactive Simulator Bar (Touch-Friendly) */}
            <section className="m-pool-sim-bar" aria-label={t.testPotLabel}>
              <button
                type="button"
                className="pool-sim-btn add-user m-sim-pill"
                onClick={handleAddUser}
              >
                <UserPlus size={14} />
                <span>{t.addUser}</span>
              </button>
              <button
                type="button"
                className="pool-sim-btn m-sim-pill"
                onClick={() => addQuantity(1)}
              >
                {t.add1} {unit}
              </button>
              <button
                type="button"
                className="pool-sim-btn m-sim-pill"
                onClick={() => addQuantity(5)}
              >
                {t.add5} {unit}
              </button>
              <button
                type="button"
                className="pool-sim-btn m-sim-pill"
                onClick={() => addQuantity(10)}
              >
                {t.add10} {unit}
              </button>
              <button
                type="button"
                className="pool-sim-btn reset m-sim-pill"
                onClick={handleReset}
                aria-label={t.reset}
              >
                <RotateCcw size={14} />
                <span>{t.reset}</span>
              </button>
            </section>

            {joinedPool && (
              <div className="pool-join-confirm" role="status">
                <strong>{t.joinConfirmTitle}</strong>
                <span>{t.joinConfirmBody}</span>
              </div>
            )}

            {/* 6. Stacked Secondary Cards */}
            <PoolPriceProgress
              lang={lang}
              tiers={product.tiers}
              totalQty={totalQty}
              unitLabel={unit}
              currentUnitPrice={poolContract.current_unit_price}
              nextTierQty={poolContract.next_tier_qty}
              nextTierPrice={poolContract.next_tier_price}
            />

            <PoolActivity
              lang={lang}
              activities={activities}
              liveFeedEnabled={liveFeedEnabled}
              onToggleLiveFeed={() => setLiveFeedEnabled((v) => !v)}
            />
          </div>
        ) : (
          <div className="pool-layout-grid">
          {/* Product & Price Summary */}
          <div className="pool-area-product">
            <PoolProductInfo
              lang={lang}
              product={product}
              currentUnitPrice={poolContract.current_unit_price}
            />
          </div>

          {/* Community Pot & Demand Progress */}
          <div className="pool-area-pot">
            <section className="pool-pot-panel" aria-label="Community Pot & Progress">
              <div className="pool-pot-visual-wrap">
                {isBigScreen ? (
                  <CommunityCrate
                    material={product.material}
                    currentQty={totalQty}
                    targetQty={product.target_qty}
                    pourTrigger={pourTrigger}
                    ariaLabel={`${product.name[lang]} crate ${fillPct}% full (${totalQty} of ${product.target_qty} ${unit})`}
                  />
                ) : (
                  <CommunityPot
                    material={product.material}
                    currentQty={totalQty}
                    targetQty={product.target_qty}
                    pourTrigger={pourTrigger}
                    ariaLabel={`${product.name[lang]} pot ${fillPct}% full (${totalQty} of ${product.target_qty} ${unit})`}
                  />
                )}
              </div>

              {/* Plain-language demand & milestone progress */}
              <div className="pool-progress-block">
                <div className="pool-demand-headline">
                  <div>
                    <span className="pool-demand-label">{t.currentDemandLabel}</span>
                    <strong className="pool-demand-number">
                      {totalQty} {unit}
                    </strong>
                    <span className="pool-demand-target">
                      / {product.target_qty} {unit} {t.targetLabel.toLowerCase()}
                    </span>
                  </div>
                  <div className="pool-families-badge">
                    <strong>{households}</strong> {t.familiesJoinedLabel.toLowerCase()}
                  </div>
                </div>

                <div
                  className="pool-progress-bar"
                  role="progressbar"
                  aria-valuenow={fillPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div className="pool-progress-fill" style={{ width: `${fillPct}%` }} />
                </div>

                {poolContract.next_tier_qty !== null &&
                poolContract.next_tier_price !== null ? (
                  <dl className="pool-milestone-facts">
                    <div>
                      <dt>{t.nextMilestoneLabel}</dt>
                      <dd>
                        {poolContract.next_tier_qty} {unit}
                      </dd>
                    </div>
                    <div>
                      <dt>{t.remainingLabel}</dt>
                      <dd className="highlight">
                        {remainingToNext} {unit}
                      </dd>
                    </div>
                    <div>
                      <dt>{t.nextPriceLabel}</dt>
                      <dd className="price">
                        ₹{poolContract.next_tier_price}/{unit}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="pool-max-tier-note">{t.maxTierReached}</p>
                )}

                {/* Understated demand & user simulation strip */}
                <div className="pool-sim-strip">
                  <span className="pool-sim-label">{t.testPotLabel}</span>
                  <div className="pool-sim-actions">
                    <button
                      type="button"
                      className="pool-sim-btn add-user"
                      onClick={handleAddUser}
                    >
                      <UserPlus size={13} />
                      <span>{t.addUser}</span>
                    </button>
                    <button
                      type="button"
                      className="pool-sim-btn"
                      onClick={() => addQuantity(1)}
                    >
                      {t.add1} {unit}
                    </button>
                    <button
                      type="button"
                      className="pool-sim-btn"
                      onClick={() => addQuantity(5)}
                    >
                      {t.add5} {unit}
                    </button>
                    <button
                      type="button"
                      className="pool-sim-btn"
                      onClick={() => addQuantity(10)}
                    >
                      {t.add10} {unit}
                    </button>
                    <button
                      type="button"
                      className="pool-sim-btn reset"
                      onClick={handleReset}
                      aria-label={t.reset}
                    >
                      <RotateCcw size={13} />
                      <span>{t.reset}</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Primary CTA + Price Progression + Live Activity Feed */}
          <div className="pool-area-details">
            <div className="pool-cta-block">
              <button
                type="button"
                className={`pool-join-btn ${joinedPool ? 'joined' : ''}`}
                onClick={handleJoinPool}
              >
                {joinedPool && <Check size={18} />}
                <span>{joinedPool ? t.joinedPoolCta : t.joinPoolCta}</span>
              </button>

              {joinedPool && (
                <div className="pool-join-confirm" role="status">
                  <strong>{t.joinConfirmTitle}</strong>
                  <span>{t.joinConfirmBody}</span>
                </div>
              )}
            </div>

            <PoolPriceProgress
              lang={lang}
              tiers={product.tiers}
              totalQty={totalQty}
              unitLabel={unit}
              currentUnitPrice={poolContract.current_unit_price}
              nextTierQty={poolContract.next_tier_qty}
              nextTierPrice={poolContract.next_tier_price}
            />

            <PoolActivity
              lang={lang}
              activities={activities}
              liveFeedEnabled={liveFeedEnabled}
              onToggleLiveFeed={() => setLiveFeedEnabled((v) => !v)}
            />
          </div>
        </div>
        )}
      </main>

      {/* 7. Fixed Sticky Bottom Action Bar (Mobile Only < 768px) */}
      {isMobile && (
        <div className="m-pool-sticky-bar" role="region" aria-label={t.joinPoolCta}>
          <div className="m-pool-sticky-price">
            <strong>
              ₹{poolContract.current_unit_price}
              <span>/{unit}</span>
            </strong>
            <span className="m-pool-sticky-label">{t.communityPriceLabel}</span>
          </div>
          <button
            type="button"
            className={`m-pool-sticky-btn ${joinedPool ? 'joined' : ''}`}
            onClick={handleJoinPool}
          >
            {joinedPool && <Check size={18} />}
            <span>{joinedPool ? t.joinedPoolCta : t.joinPoolCta}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export default PoolPage;
