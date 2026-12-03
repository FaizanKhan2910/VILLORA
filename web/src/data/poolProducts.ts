import type { MaterialType, PoolActivityItem, PoolContract, PoolProductConfig, PriceTier } from '../types/pool';

export const DEFAULT_TIERS: PriceTier[] = [
  { minQty: 0, price: 146, label: { en: 'Starting price', kn: 'ಆರಂಭಿಕ ಬೆಲೆ' } },
  { minQty: 100, price: 131, label: { en: '100', kn: '100' } },
  { minQty: 200, price: 125, label: { en: '200', kn: '200' } },
  { minQty: 300, price: 121, label: { en: '300', kn: '300' } },
];

export const POOL_PRODUCTS: Record<MaterialType, PoolProductConfig> = {
  cooking_oil: {
    id: 'cooking_oil',
    product_id: 'prod_sunflower_oil_1l',
    material: 'cooking_oil',
    name: {
      en: 'Cold-Pressed Sunflower Oil',
      kn: 'ಶುದ್ಧ ಸೂರ್ಯಕಾಂತಿ ಅಡುಗೆ ಎಣ್ಣೆ',
    },
    shortName: {
      en: 'Cooking Oil',
      kn: 'ಅಡುಗೆ ಎಣ್ಣೆ',
    },
    description: {
      en: 'Fresh, unrefined sunflower oil sourced directly from regional mills in 1 L packs.',
      kn: 'ಸ್ಥಳೀಯ ಗಾಣಗಳಿಂದ ನೇರವಾಗಿ ತಂದ ಶುದ್ಧ ಸೂರ್ಯಕಾಂತಿ ಎಣ್ಣೆ (1 ಲೀ ಪ್ಯಾಕ್).',
    },
    category: {
      en: 'Kitchen Essentials',
      kn: 'ಅಡುಗೆ ಮನೆ ಅಗತ್ಯಗಳು',
    },
    unit: {
      en: 'L',
      kn: 'ಲೀ',
    },
    image: '/products/cooking-oil.svg',
    shop_price: 162,
    target_qty: 300,
    initial_qty: 145,
    initial_households: 34,
    tiers: DEFAULT_TIERS,
  },
  shampoo: {
    id: 'shampoo',
    product_id: 'prod_herbal_shampoo_1l',
    material: 'shampoo',
    name: {
      en: 'Shikakai & Hibiscus Shampoo',
      kn: 'ಸೀಗೆಕಾಯಿ ಮತ್ತು ದಾಸವಾಳ ಶಾಂಪೂ',
    },
    shortName: {
      en: 'Shampoo',
      kn: 'ಶಾಂಪೂ',
    },
    description: {
      en: 'Gentle herbal hair cleanser made with traditional shikakai and hibiscus extract.',
      kn: 'ಸೀಗೆಕಾಯಿ ಮತ್ತು ದಾಸವಾಳದಿಂದ ತಯಾರಿಸಿದ ಸೌಮ್ಯ ಹರ್ಬಲ್ ಶಾಂಪೂ.',
    },
    category: {
      en: 'Personal Care',
      kn: 'ವೈಯಕ್ತಿಕ ಆರೈಕೆ',
    },
    unit: {
      en: 'L',
      kn: 'ಲೀ',
    },
    image: '/products/shampoo.svg',
    shop_price: 168,
    target_qty: 300,
    initial_qty: 112,
    initial_households: 29,
    tiers: DEFAULT_TIERS,
  },
  rice: {
    id: 'rice',
    product_id: 'prod_sona_masoori_rice',
    material: 'rice',
    name: {
      en: 'Sona Masoori Raw Rice',
      kn: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
    },
    shortName: {
      en: 'Rice',
      kn: 'ಅಕ್ಕಿ',
    },
    description: {
      en: 'Aged, clean-sorted Karnataka Sona Masoori rice for everyday family meals.',
      kn: 'ದೈನಂದಿನ ಅಡುಗೆಗೆ ಸ್ವಚ್ಛಗೊಳಿಸಿದ ಉತ್ತಮ ಗುಣಮಟ್ಟದ ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ.',
    },
    category: {
      en: 'Staple Grains',
      kn: 'ದಿನಸಿ ಧಾನ್ಯಗಳು',
    },
    unit: {
      en: 'kg',
      kn: 'ಕೆ.ಜಿ',
    },
    image: '/products/rice.svg',
    shop_price: 160,
    target_qty: 300,
    initial_qty: 185,
    initial_households: 42,
    tiers: DEFAULT_TIERS,
  },
  wheat: {
    id: 'wheat',
    product_id: 'prod_whole_wheat_grain',
    material: 'wheat',
    name: {
      en: 'Sharbati Whole Wheat',
      kn: 'ಶರ್ಬತಿ ಗೋಧಿ',
    },
    shortName: {
      en: 'Wheat',
      kn: 'ಗೋಧಿ',
    },
    description: {
      en: 'Golden whole wheat grains ideal for soft rotis and fresh chakki flour.',
      kn: 'ಮೃದುವಾದ ರೊಟ್ಟಿ ಮತ್ತು ಚಪಾತಿ ಹಿಟ್ಟಿಗೆ ಉತ್ತಮವಾದ ಶರ್ಬತಿ ಗೋಧಿ.',
    },
    category: {
      en: 'Staple Grains',
      kn: 'ದಿನಸಿ ಧಾನ್ಯಗಳು',
    },
    unit: {
      en: 'kg',
      kn: 'ಕೆ.ಜಿ',
    },
    image: '/products/wheat.svg',
    shop_price: 158,
    target_qty: 300,
    initial_qty: 92,
    initial_households: 21,
    tiers: DEFAULT_TIERS,
  },
  milk: {
    id: 'milk',
    product_id: 'prod_kolar_fresh_milk',
    material: 'milk',
    name: {
      en: 'Kolar Farm Fresh Milk',
      kn: 'ಕೋಲಾರ ತಾಜಾ ಹಾಲು',
    },
    shortName: {
      en: 'Milk',
      kn: 'ಹಾಲು',
    },
    description: {
      en: 'Morning-collected farm milk delivered chilled to your village collection point.',
      kn: 'ಬೆಳಿಗ್ಗೆ ಸಂಗ್ರಹಿಸಿದ ತಾಜಾ ಹಾಲು ನೇರವಾಗಿ ಗ್ರಾಮದ ಕೇಂದ್ರಕ್ಕೆ ತಲುಪುತ್ತದೆ.',
    },
    category: {
      en: 'Daily Dairy',
      kn: 'ದೈನಂದಿನ ಹೈನುಗಾರಿಕೆ',
    },
    unit: {
      en: 'L',
      kn: 'ಲೀ',
    },
    image: '/products/milk.svg',
    shop_price: 156,
    target_qty: 300,
    initial_qty: 210,
    initial_households: 53,
    tiers: DEFAULT_TIERS,
  },
};

export const POOL_PRODUCT_LIST: PoolProductConfig[] = [
  POOL_PRODUCTS.cooking_oil,
  POOL_PRODUCTS.shampoo,
  POOL_PRODUCTS.rice,
  POOL_PRODUCTS.wheat,
  POOL_PRODUCTS.milk,
];

export function computeTierStatus(tiers: PriceTier[], totalQty: number) {
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);
  let currentPrice = sorted[0]?.price ?? 146;
  let nextTierQty: number | null = null;
  let nextTierPrice: number | null = null;

  for (let i = 0; i < sorted.length; i++) {
    if (totalQty >= sorted[i].minQty) {
      currentPrice = sorted[i].price;
    } else {
      nextTierQty = sorted[i].minQty;
      nextTierPrice = sorted[i].price;
      break;
    }
  }

  return { currentPrice, nextTierQty, nextTierPrice };
}

export function buildPoolContract(
  product: PoolProductConfig,
  totalQty: number,
  households: number,
  clusterId = 'kolar_chinnapura'
): PoolContract {
  const { currentPrice, nextTierQty, nextTierPrice } = computeTierStatus(product.tiers, totalQty);
  return {
    id: `pool_${product.id}`,
    product_id: product.product_id,
    cluster_id: clusterId,
    state: 'OPEN',
    opens_at: '2026-12-02T06:00:00+05:30',
    closes_at: '2026-12-03T18:00:00+05:30',
    total_qty: totalQty,
    households,
    shop_price: product.shop_price,
    current_unit_price: currentPrice,
    next_tier_qty: nextTierQty,
    next_tier_price: nextTierPrice,
  };
}

export function getInitialActivities(product: PoolProductConfig): PoolActivityItem[] {
  return [
    {
      id: 'act-1',
      type: 'joined',
      householdName: { en: 'Lakshmiamma’s Household', kn: 'ಲಕ್ಷ್ಮಮ್ಮ ಅವರ ಕುಟುಂಬ' },
      qtyDelta: 5,
      unitLabel: product.unit,
      timeAgo: { en: '4 mins ago', kn: '4 ನಿಮಿಷಗಳ ಹಿಂದೆ' },
    },
    {
      id: 'act-2',
      type: 'increased',
      householdName: { en: 'Venkatesh Gowda’s Home', kn: 'ವೆಂಕಟೇಶ್ ಗೌಡರ ಮನೆ' },
      qtyDelta: 10,
      unitLabel: product.unit,
      timeAgo: { en: '12 mins ago', kn: '12 ನಿಮಿಷಗಳ ಹಿಂದೆ' },
    },
    {
      id: 'act-3',
      type: 'milestone',
      householdName: { en: 'Chinnapura SHG Pool', kn: 'ಚಿನ್ನಾಪುರ ಸ್ವಸಹಾಯ ಸಂಘ' },
      milestonePrice: 131,
      timeAgo: { en: '28 mins ago', kn: '28 ನಿಮಿಷಗಳ ಹಿಂದೆ' },
    },
  ];
}
