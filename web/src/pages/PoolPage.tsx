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
import { usePool } from '../hooks/usePool';
import { fetchHouseholds, resetDemoPool, submitPoolOrder } from '../lib/api';
import {
  fetchMyPoolOrder,
  joinPoolAuthenticated,
  leavePoolPresence,
  pingPoolPresence,
  type MyPoolOrderResponse,
} from '../lib/catalogApi';
import { getAuthUser, hasAuthToken } from '../lib/onboardingApi';
import { getUserRoleCategory } from '../components/DashboardSwitcher';
import { fetchWallet, type HouseholdWallet } from '../lib/walletApi';
import { useRealtime } from '../hooks/useRealtime';
import '../styles/pool.css';
import type { Household } from '../types/api';
import type {
  MaterialType,
  PoolActivityItem,
  PoolLanguage,
  PoolState,
  PriceTier,
} from '../types/pool';

export interface PoolPageProps {
  poolId?: number;
  onBack?: () => void;
  onNavigate?: (to: string) => void;
  lang?: PoolLanguage;
  onLangChange?: (lang: PoolLanguage) => void;
}

function inferMaterial(category?: string | null, name?: string | null): MaterialType {
  const text = `${category ?? ''} ${name ?? ''}`.toLowerCase();
  if (text.includes('milk') || text.includes('dairy')) return 'milk';
  if (text.includes('rice')) return 'rice';
  if (text.includes('grain') || text.includes('ragi') || text.includes('wheat') || text.includes('dal') || text.includes('pulse')) return 'wheat';
  if (text.includes('soap') || text.includes('shampoo') || text.includes('essential')) return 'shampoo';
  return 'cooking_oil';
}

function formatShortDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const DEMO_NEIGHBORS: Array<{ en: string; kn: string }> = [
  { en: 'Ramesh Gowda’s Home', kn: 'ರಮೇಶ್ ಗೌಡರ ಮನೆ' },
  { en: 'Savitha Devi’s Family', kn: 'ಸವಿತಾ ದೇವಿ ಅವರ ಕುಟುಂಬ' },
  { en: 'Manjunath’s Household', kn: 'ಮಂಜುನಾಥ್ ಅವರ ಕುಟುಂಬ' },
  { en: 'Kavitha’s Home', kn: 'ಕವಿತಾ ಅವರ ಮನೆ' },
  { en: 'Narayanaswamy’s Family', kn: 'ನಾರಾಯಣಸ್ವಾಮಿ ಅವರ ಕುಟುಂಬ' },
  { en: 'Anitha’s Household', kn: 'ಅನಿತಾ ಅವರ ಕುಟುಂಬ' },
];

export function PoolPage({
  poolId = 1,
  onBack,
  onNavigate,
  lang: controlledLang,
  onLangChange,
}: PoolPageProps) {
  const [internalLang, setInternalLang] = useState<PoolLanguage>('en');
  const lang = controlledLang ?? internalLang;
  const setLang = onLangChange ?? setInternalLang;
  const [selectedId, setSelectedId] = useState<MaterialType>('cooking_oil');

  const { pool: livePool, loading: liveLoading, error: liveError, refresh: refreshLivePool } = usePool(poolId, 2500);
  const [householdsList, setHouseholdsList] = useState<Household[]>([]);
  const nextHouseholdIdRef = useRef<number>(1);
  const prevLiveQtyRef = useRef<number | null>(null);

  const [myOrderState, setMyOrderState] = useState<MyPoolOrderResponse | null>(null);
  const [orderQty, setOrderQty] = useState<number>(2);
  const [submittingOrder, setSubmittingOrder] = useState<boolean>(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [reviewingOrder, setReviewingOrder] = useState<boolean>(false);
  const [householdWallet, setHouseholdWallet] = useState<HouseholdWallet | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const [presenceViewers, setPresenceViewers] = useState<number | null>(null);
  const viewerIdRef = useRef<string>('');
  if (!viewerIdRef.current) {
    try {
      const stored = window.sessionStorage.getItem('villora_viewer_id');
      if (stored) {
        viewerIdRef.current = stored;
      } else {
        viewerIdRef.current = `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        window.sessionStorage.setItem('villora_viewer_id', viewerIdRef.current);
      }
    } catch {
      viewerIdRef.current = `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
  }

  const baseProduct = POOL_PRODUCTS[selectedId];
  const isLiveBackendActive = livePool !== null;

  useEffect(() => {
    if (!isLiveBackendActive || !hasAuthToken()) return;
    if (getUserRoleCategory(getAuthUser()) !== 'member') return;
    fetchWallet()
      .then((res) => setHouseholdWallet(res.wallet))
      .catch(() => {
        // ignore if wallet endpoint unavailable in unit mock
      });
  }, [isLiveBackendActive]);

  useRealtime({
    enabled: isLiveBackendActive && hasAuthToken() && Boolean(livePool),
    poolIds: livePool ? [livePool.id] : [],
    onPoolUpdate: () => {
      void refreshLivePool();
    },
    onWalletUpdate: (wData) => {
      setHouseholdWallet(wData as unknown as HouseholdWallet);
    },
  });

  const product = useMemo(() => {
    if (!isLiveBackendActive || !livePool) return baseProduct;
    const mappedTiers: PriceTier[] =
      livePool.tiers.length > 0
        ? livePool.tiers.map((tier, idx) => ({
            minQty: tier.from_qty,
            price: tier.price,
            label:
              idx === 0 && tier.from_qty === 0
                ? { en: 'Starting price', kn: 'ಆರಂಭಿಕ ಬೆಲೆ' }
                : { en: String(tier.from_qty), kn: String(tier.from_qty) },
          }))
        : baseProduct.tiers;

    const unitLabel = livePool.unit || 'unit';
    const inferredMaterial = inferMaterial(livePool.category, livePool.product);
    const materialImageMap: Record<MaterialType, string> = {
      cooking_oil: '/products/cooking-oil.svg',
      shampoo: '/products/shampoo.svg',
      rice: '/products/rice.svg',
      wheat: '/products/wheat.svg',
      milk: '/products/milk.svg',
    };
    const titleEn = livePool.brand ? `${livePool.product} (${livePool.brand})` : livePool.product;
    const titleKn = livePool.product_kn
      ? livePool.brand
        ? `${livePool.product_kn} (${livePool.brand})`
        : livePool.product_kn
      : titleEn;
    const categoryLabel = livePool.category || 'Community Pool';
    const descEn =
      livePool.description ||
      livePool.instructions ||
      `${titleEn} collective pool for ${livePool.village}.`;
    const descKn =
      livePool.description_kn ||
      livePool.instructions ||
      `${titleKn} ಸಾಮೂಹಿಕ ಖರೀದಿ (${livePool.village}).`;

    return {
      ...baseProduct,
      product_id: String(livePool.product_id ?? livePool.id),
      material: inferredMaterial,
      image: livePool.images?.[0] || materialImageMap[inferredMaterial],
      category: {
        en: categoryLabel,
        kn: categoryLabel,
      },
      shortName: {
        en: livePool.product || baseProduct.shortName.en,
        kn: livePool.product_kn || livePool.product || baseProduct.shortName.kn,
      },
      description: {
        en: descEn,
        kn: descKn,
      },
      unit: { en: unitLabel, kn: unitLabel },
      target_qty: livePool.target_qty || Math.max(...mappedTiers.map((t) => t.minQty), 50),
      name: {
        en: titleEn || baseProduct.name.en,
        kn: titleKn || baseProduct.name.kn,
      },
      shop_price: livePool.shop_price || baseProduct.shop_price,
      tiers: mappedTiers,
    };
  }, [baseProduct, isLiveBackendActive, livePool]);

  const [demoQty, setDemoQty] = useState<number>(baseProduct.initial_qty);
  const [demoHouseholds, setDemoHouseholds] = useState<number>(baseProduct.initial_households);
  const totalQty = isLiveBackendActive && livePool ? livePool.total_qty : demoQty;
  const households = isLiveBackendActive && livePool ? livePool.households : demoHouseholds;

  const [pourTrigger, setPourTrigger] = useState<number>(0);
  const [joinedPool, setJoinedPool] = useState<boolean>(false);
  const [liveFeedEnabled, setLiveFeedEnabled] = useState<boolean>(true);
  const [liveViewers, setLiveViewers] = useState<number>(14);
  const [activities, setActivities] = useState<PoolActivityItem[]>(() =>
    getInitialActivities(baseProduct)
  );
  const neighborIdxRef = useRef(0);

  // Fetch authenticated user's participation & verification status for this pool
  const refreshMyOrder = useCallback(async () => {
    if (!isLiveBackendActive || !hasAuthToken()) {
      setMyOrderState(null);
      return;
    }
    try {
      const res = await fetchMyPoolOrder(poolId);
      setMyOrderState(res);
      if (res.participation?.order) {
        setJoinedPool(true);
      }
    } catch {
      // Ignore if unauthenticated or transient
    }
  }, [isLiveBackendActive, poolId]);

  useEffect(() => {
    void refreshMyOrder();
  }, [refreshMyOrder]);

  // Fetch village households when live backend pool is connected (legacy unauthenticated fallback)
  useEffect(() => {
    if (!livePool?.village) return;
    const ctrl = new AbortController();
    fetchHouseholds(livePool.village, ctrl.signal)
      .then((rows) => {
        if (Array.isArray(rows)) setHouseholdsList(rows);
      })
      .catch(() => {
        // Standalone fallback works without households list
      });
  return () => ctrl.abort();
  }, [livePool?.village]);

  // Trigger 3D crate / pot drop animation whenever live backend total_qty increases
  useEffect(() => {
    if (!isLiveBackendActive || !livePool) {
      prevLiveQtyRef.current = null;
      return;
    }
    if (prevLiveQtyRef.current !== null && livePool.total_qty > prevLiveQtyRef.current) {
      setPourTrigger((c) => c + 1);
    }
    prevLiveQtyRef.current = livePool.total_qty;
  }, [isLiveBackendActive, livePool]);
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
    setDemoQty(nextProd.initial_qty);
    setDemoHouseholds(nextProd.initial_households);
    setJoinedPool(false);
    setActivities(getInitialActivities(nextProd));
    setPourTrigger((c) => c + 1);
  };

  const poolContract = useMemo(() => {
    const base = buildPoolContract(product, totalQty, households);
    if (!isLiveBackendActive || !livePool) return base;
    const mappedState: PoolState =
      livePool.state === 'OPEN' || livePool.state === 'TARGET_REACHED' || livePool.state === 'EXTENDED'
        ? 'OPEN'
        : livePool.state === 'BIDDING' || livePool.state === 'AWARDED'
          ? livePool.state
          : livePool.state === 'REVEAL'
            ? 'BIDDING'
            : 'CLOSED';
    return {
      ...base,
      id: livePool.id,
      state: mappedState,
      current_unit_price: livePool.current_unit_price ?? base.current_unit_price,
      next_tier_qty: livePool.next_tier_qty,
      next_tier_price: livePool.next_tier_price,
    };
  }, [product, totalQty, households, isLiveBackendActive, livePool]);

  const placeLiveOrder = useCallback(
    async (
      qty: number,
      options?: {
        isJoinAction?: boolean;
        customHousehold?: { en: string; kn: string };
        actionType?: 'joined' | 'increased';
      }
    ) => {
      if (!livePool) return;
      const maxAttempts = 8;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const hid = nextHouseholdIdRef.current;
        nextHouseholdIdRef.current = hid >= 130 ? 1 : hid + 1;
        try {
          const prevTier = computeTierStatus(product.tiers, livePool.total_qty);
          const updated = await submitPoolOrder(livePool.id, { household_id: hid, qty });
          const nextTier = computeTierStatus(product.tiers, updated.total_qty);
          const matchedHousehold = householdsList.find((h) => h.id === hid);
          const householdName =
            options?.customHousehold ??
            (matchedHousehold
              ? { en: matchedHousehold.name, kn: matchedHousehold.name }
              : options?.isJoinAction
                ? { en: `Household #${hid}`, kn: `ಕುಟುಂಬ #${hid}` }
                : { en: `Chinnapura #${hid}`, kn: `ಚಿನ್ನಾಪುರ #${hid}` });

          const newItems: PoolActivityItem[] = [
            {
              id: `act-${Date.now()}-${Math.random()}`,
              type: options?.actionType ?? (options?.isJoinAction ? 'joined' : 'increased'),
              householdName,
              qtyDelta: qty,
              unitLabel: product.unit,
              timeAgo: { en: 'Live · Just now', kn: 'ಲೈವ್ · ಈಗಷ್ಟೇ' },
            },
          ];

          if (nextTier.currentPrice < prevTier.currentPrice) {
            newItems.unshift({
              id: `mile-${Date.now()}-${Math.random()}`,
              type: 'milestone',
              householdName: { en: `${livePool.village} Pool`, kn: 'ಚಿನ್ನಾಪುರ ಗುಂಪು' },
              milestonePrice: nextTier.currentPrice,
              timeAgo: { en: 'Live · Just now', kn: 'ಲೈವ್ · ಈಗಷ್ಟೇ' },
            });
          }

          setActivities((prev) => [...newItems, ...prev].slice(0, 5));
          await refreshLivePool();
          return;
        } catch {
          // Try next household ID if this household already ordered (409)
        }
      }
    },
    [householdsList, livePool, product.tiers, product.unit, refreshLivePool]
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
      if (isLiveBackendActive) {
        void placeLiveOrder(delta, options);
        return;
      }

      setDemoQty((prevTotal) => {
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

      setDemoHouseholds((h) => h + 1);
      setPourTrigger((c) => c + 1);
    },
    [isLiveBackendActive, placeLiveOrder, product]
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

  // Real-time viewer presence heartbeat when connected to backend
  useEffect(() => {
    if (!isLiveBackendActive || !livePool) return;
    let active = true;
    const vid = viewerIdRef.current;

    const sendPing = () => {
      void pingPoolPresence(livePool.id, vid)
        .then((res) => {
          if (active && typeof res.active_viewers === 'number') {
            setPresenceViewers(res.active_viewers);
          }
        })
        .catch(() => undefined);
    };

    sendPing();
    const timer = window.setInterval(sendPing, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
      void leavePoolPresence(livePool.id, vid);
    };
  }, [isLiveBackendActive, livePool?.id]);

  // Live viewer subtle fluctuation (offline/demo mode only)
  useEffect(() => {
    if (!liveFeedEnabled || isLiveBackendActive) return;
    const viewerTimer = window.setInterval(() => {
      setLiveViewers((v) => {
        const delta = Math.random() > 0.45 ? 1 : -1;
        return Math.max(8, Math.min(26, v + delta));
      });
    }, 3600);
  return () => window.clearInterval(viewerTimer);
  }, [liveFeedEnabled]);

  // Live village feed ticker (offline/demo mode only; live backend polls every 2s)
  useEffect(() => {
    if (!liveFeedEnabled || isLiveBackendActive) return;
    const timer = window.setInterval(() => {
      setDemoQty((curr) => {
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
        setDemoHouseholds((h) => h + 1);
        setPourTrigger((c) => c + 1);
        return nextQty;
      });
    }, 4500);

  return () => window.clearInterval(timer);
  }, [liveFeedEnabled, isLiveBackendActive, product]);

  const handleReset = () => {
    if (isLiveBackendActive) {
      nextHouseholdIdRef.current = 1;
      void resetDemoPool()
        .then(() => refreshLivePool())
        .catch(() => undefined);
    }
    setDemoQty(product.initial_qty);
    setDemoHouseholds(product.initial_households);
    setJoinedPool(false);
    setActivities(getInitialActivities(product));
  };

  const effectiveActivities: PoolActivityItem[] = useMemo(() => {
    if (isLiveBackendActive && livePool) {
      if (!Array.isArray(livePool.recent_activities)) return [];
      return livePool.recent_activities.map((act) => ({
        id: act.id,
        type: 'joined' as const,
        householdName: { en: act.household_name, kn: act.household_name },
        qtyDelta: act.qty,
        unitLabel: { en: act.unit || product.unit.en, kn: act.unit || product.unit.kn },
        timeAgo: { en: 'Verified Order', kn: 'ದೃಢೀಕೃತ ಆರ್ಡರ್' },
      }));
    }
    return activities;
  }, [activities, isLiveBackendActive, livePool, product.unit.en, product.unit.kn]);

  const handleConfirmLiveOrder = useCallback(async () => {
    if (!livePool || submittingOrder) return;
    if (!hasAuthToken()) {
      if (onNavigate) onNavigate('/login');
      return;
    }
    setSubmittingOrder(true);
    setOrderError(null);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = `pool-${livePool.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
    try {
      await joinPoolAuthenticated(livePool.id, {
        qty: orderQty,
        limit_price: livePool.shop_price,
        idempotency_key: idempotencyKeyRef.current,
      });
      idempotencyKeyRef.current = null;
      setJoinedPool(true);
      setReviewingOrder(false);
      await Promise.all([refreshLivePool(), refreshMyOrder()]);
    } catch (e) {
      setOrderError(e instanceof Error ? e.message : 'Failed to join pool');
    } finally {
      setSubmittingOrder(false);
    }
  }, [livePool, onNavigate, orderQty, refreshLivePool, refreshMyOrder, submittingOrder]);

  const handleJoinPool = () => {
    if (isLiveBackendActive) {
      if (!hasAuthToken()) {
        if (onNavigate) onNavigate('/login');
        return;
      }
      if (!joinedPool) {
        setReviewingOrder(true);
      }
      return;
    }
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
  const savings = Math.max(0, Math.round((product.shop_price - poolContract.current_unit_price) * 100) / 100);
  const savingsPct =
    product.shop_price > 0 ? Math.round((savings / product.shop_price) * 100) : 0;
  const crateItemCount = computeCrateItemCount(totalQty, product.target_qty);

  const existingOrder = myOrderState?.participation?.order ?? null;
  const existingPayment = myOrderState?.participation?.payment ?? null;
  const canParticipate = !myOrderState || myOrderState.can_participate;
  const liveState = livePool?.state ?? poolContract.state;
  const estimatedUnitPrice = poolContract.current_unit_price ?? product.shop_price;
  const estimatedHoldAmount = Math.round(orderQty * product.shop_price * 100) / 100;
  const estimatedTierAmount = Math.round(orderQty * estimatedUnitPrice * 100) / 100;

  const renderLiveParticipationPanel = () => {
    if (!isLiveBackendActive || !livePool) return null;

    if (liveState === 'BIDDING' || liveState === 'REVEAL' || liveState === 'AWARDING') {
      return (
        <div className="pool-join-confirm" role="status" style={{ background: '#fff8e6', borderColor: '#e8c468' }}>
          <strong>Pool is in {liveState} stage</strong>
          <span>Supplier bidding is underway. New family orders are closed for this pool.</span>
        </div>
      );
    }

    if (liveState === 'AWAITING_SUPPLIER') {
      return (
        <div className="pool-join-confirm" role="status" style={{ background: '#fff8e6', borderColor: '#e8c468' }}>
          <strong>Collection Closed — Awaiting Supplier Confirmation</strong>
          <span>The supplier is reviewing the final collected demand to confirm fulfilment.</span>
        </div>
      );
    }

    if (liveState === 'CONFIRMED' || liveState === 'AWARDED' || liveState === 'IN_DELIVERY' || liveState === 'COMPLETED' || liveState === 'SETTLED') {
      return (
        <div className="pool-join-confirm" role="status">
          <strong>Pool {liveState.replace(/_/g, ' ')}</strong>
          <span>
            {livePool.award
              ? `Confirmed at ₹${livePool.award.effective}/${unit}`
              : 'Supplier has confirmed fulfilment and is preparing delivery.'}
          </span>
        </div>
      );
    }

    if (liveState === 'FAILED' || liveState === 'CANCELLED') {
      return (
        <div className="pool-join-confirm" role="status" style={{ background: '#fdecea', borderColor: '#e59990' }}>
          <strong>Pool {liveState === 'CANCELLED' ? 'Cancelled' : 'Failed'}</strong>
          <span>All reserved household wallet amounts have been released.</span>
        </div>
      );
    }

    if (!canParticipate) {
      return (
        <div className="pool-join-confirm" role="status" style={{ background: '#fff8e6', borderColor: '#e8c468' }}>
          <strong>Family verification required ({myOrderState?.dashboard_state})</strong>
          <span>Your family must be verified by your village captain before joining pools.</span>
          {onNavigate && (
            <button
              type="button"
              className="pool-sim-btn"
              style={{ marginTop: 8 }}
              onClick={() => onNavigate(myOrderState?.dashboard_state === 'PROFILE_INCOMPLETE' ? '/register' : '/dashboard')}
            >
              Go to {myOrderState?.dashboard_state === 'PROFILE_INCOMPLETE' ? 'Registration' : 'Dashboard'}
            </button>
          )}
        </div>
      );
    }

    if (existingOrder) {
      return (
        <div className="pool-join-confirm" role="status">
          <strong>{t.joinConfirmTitle} (Order #{existingOrder.id.slice(-6)})</strong>
          <span>
            Qty: {existingOrder.qty} {unit} • Hold: ₹{existingOrder.hold_amount} • Payment:{' '}
            {existingPayment?.status ?? existingOrder.status}
            {existingPayment && existingPayment.refunded_amount > 0
              ? ` • Refunded ₹${existingPayment.refunded_amount}`
              : ''}
          </span>
        </div>
      );
    }

    return (
      <div
        style={{
          padding: 14,
          borderRadius: 12,
          background: '#fffcf7',
          border: '1px solid #e2d7c6',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label htmlFor="pool-order-qty" style={{ fontWeight: 700, fontSize: '0.95rem' }}>
            Quantity ({unit})
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="pool-sim-btn"
              aria-label="Decrease quantity"
              onClick={() => setOrderQty((q) => Math.max(1, q - 1))}
            >
              -
            </button>
            <input
              id="pool-order-qty"
              type="number"
              min={1}
              max={500}
              value={orderQty}
              onChange={(e) => setOrderQty(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
              style={{ width: 64, textAlign: 'center', padding: '6px 8px', borderRadius: 8, border: '1px solid #d5cab9' }}
            />
            <button
              type="button"
              className="pool-sim-btn"
              aria-label="Increase quantity"
              onClick={() => setOrderQty((q) => Math.min(500, q + 1))}
            >
              +
            </button>
          </div>
        </div>

        <div style={{ fontSize: '0.88rem', color: '#453b2f', display: 'flex', justifyContent: 'space-between' }}>
          <span>Est. tier total (₹{estimatedUnitPrice}/{unit}):</span>
          <strong>₹{estimatedTierAmount}</strong>
        </div>
        <div style={{ fontSize: '0.84rem', color: '#6b5c4c', display: 'flex', justifyContent: 'space-between' }}>
          <span>Max wallet reservation (at ₹{product.shop_price} shop price):</span>
          <span>₹{estimatedHoldAmount}</span>
        </div>
        {householdWallet && (
          <div style={{ fontSize: '0.84rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 8px', borderRadius: 8, background: householdWallet.available_balance >= estimatedHoldAmount ? '#f0fdf4' : '#fef2f2' }}>
            <span>Available Wallet Balance:</span>
            <strong style={{ color: householdWallet.available_balance >= estimatedHoldAmount ? '#15803d' : '#b91c1c' }}>
              ₹{householdWallet.available_balance.toFixed(2)}
            </strong>
          </div>
        )}
        {householdWallet && householdWallet.available_balance < estimatedHoldAmount && (
          <div style={{ fontSize: '0.84rem', color: '#b91c1c', background: '#fef2f2', padding: 8, borderRadius: 8 }} role="alert">
            Insufficient wallet balance: short by{' '}
            <strong>₹{(estimatedHoldAmount - householdWallet.available_balance).toFixed(2)}</strong>.
            {onNavigate && (
              <button
                type="button"
                className="pool-sim-btn"
                style={{ marginLeft: 8 }}
                onClick={() => onNavigate('/dashboard')}
              >
                Open Wallet &amp; Add Money
              </button>
            )}
          </div>
        )}

        {orderError && (
          <div style={{ color: '#8a1f11', fontSize: '0.86rem', fontWeight: 600 }} role="alert">
            {orderError}
          </div>
        )}

        {!reviewingOrder ? (
          <button
            type="button"
            className="pool-join-btn"
            disabled={Boolean(householdWallet && householdWallet.available_balance < estimatedHoldAmount)}
            onClick={() => {
              if (!hasAuthToken()) {
                if (onNavigate) onNavigate('/login');
                return;
              }
              setReviewingOrder(true);
            }}
          >
            <span>{t.joinPoolCta}</span>
          </button>
        ) : (
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="pool-join-btn"
              style={{ flex: 1 }}
              disabled={submittingOrder}
              onClick={handleConfirmLiveOrder}
            >
              <Check size={18} />
              <span>{submittingOrder ? 'Confirming...' : `Confirm ${orderQty} ${unit} (Hold ₹${estimatedHoldAmount})`}</span>
            </button>
            <button
              type="button"
              className="pool-sim-btn"
              disabled={submittingOrder}
              onClick={() => setReviewingOrder(false)}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="pool-page-shell">
      <PoolHeader
        lang={lang}
        onLangChange={setLang}
        villageName={livePool?.village}
        poolState={poolContract.state}
        liveViewers={
          isLiveBackendActive
            ? (presenceViewers ?? livePool?.active_viewers ?? 1)
            : liveViewers
        }
        onBack={handleBack}
      />

      <main className="pool-container">
        {isLiveBackendActive && livePool && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 12,
              padding: '10px 14px',
              borderRadius: 12,
              background: '#fffcf7',
              border: '1px solid #e2d7c6',
              fontSize: '0.88rem',
              color: '#453b2f',
            }}
          >
            <div>
              <strong>{livePool.brand || 'Standard'}</strong> • {livePool.village}
              {livePool.cluster_id ? ` (Cluster #${livePool.cluster_id})` : ''}
            </div>
            <div>
              {livePool.opens_at && <span>Opened: {formatShortDate(livePool.opens_at)}</span>}
              {livePool.closes_at && <span> • Closes: {formatShortDate(livePool.closes_at)}</span>}
            </div>
          </div>
        )}

        {!isLiveBackendActive && liveLoading && (
          <div style={{ marginBottom: 12, padding: 12, borderRadius: 12, background: '#fffcf7' }}>
            Loading pool details...
          </div>
        )}

        {!isLiveBackendActive && liveError && liveError.status === 404 && (
          <div style={{ marginBottom: 12, padding: 12, borderRadius: 12, background: '#fdecea', color: '#8a1f11' }}>
            Pool #{poolId} was not found.
          </div>
        )}

        {/* Clean product switcher bar (offline standalone demo only) */}
        {!isLiveBackendActive && (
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
        )}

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

            {/* 5. Interactive Simulator Bar (Offline demo only) */}
            {!isLiveBackendActive && (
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
            )}

            {isLiveBackendActive ? (
              renderLiveParticipationPanel()
            ) : (
              joinedPool && (
                <div className="pool-join-confirm" role="status">
                  <strong>{t.joinConfirmTitle}</strong>
                  <span>{t.joinConfirmBody}</span>
                </div>
              )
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
              activities={effectiveActivities}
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

                {/* Understated demand & user simulation strip (offline demo only) */}
                {!isLiveBackendActive && (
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
                )}
              </div>
            </section>
          </div>

          {/* Primary CTA + Price Progression + Live Activity Feed */}
          <div className="pool-area-details">
            <div className="pool-cta-block">
              {isLiveBackendActive ? (
                renderLiveParticipationPanel()
              ) : (
                <>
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
                </>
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
              activities={effectiveActivities}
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
