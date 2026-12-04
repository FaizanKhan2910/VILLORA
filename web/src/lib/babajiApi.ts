import { api, ApiError } from './api';
import { joinPoolAuthenticated, matchBrandPool, type JoinPoolResponse } from './catalogApi';

export type BabajiLanguage = 'en' | 'kn' | 'hi';

export interface BabajiPriceTier {
  min_qty: number;
  unit_price: number;
}

export interface BabajiPoolSummary {
  pool_id: string;
  village: string;
  product_id: string;
  state: string;
  shop_price: number;
  current_unit_price: number;
  total_qty: number;
  households_count: number;
  total_village_households: number;
  next_tier_qty?: number | null;
  next_tier_price?: number | null;
  qty_to_next_tier?: number | null;
  tiers: BabajiPriceTier[];
}

export interface BabajiProductCard {
  id: string;
  name_en: string;
  name_kn: string;
  name_hi: string;
  unit: string;
  shop_price: number;
  brand: string;
  category: string;
  product_group: string;
  photo_url: string;
  pool?: BabajiPoolSummary | null;
}

export interface BabajiEnrichedMatch {
  requested_qty: number;
  quantity_specified: boolean;
  quantity_options: number[];
  requested_brand?: string | null;
  match_score: number;
  product: BabajiProductCard;
  other_brands: BabajiProductCard[];
  related_products: BabajiProductCard[];
}

export type BabajiIntent =
  | 'add'
  | 'remove_item'
  | 'clear_cart'
  | 'confirm_order'
  | 'cart_query'
  | 'product_info'
  | 'navigate'
  | 'chat';

export interface BabajiDemandResponse {
  source: 'voice' | 'image' | 'text' | 'search';
  intent: BabajiIntent;
  transcript_or_caption: string;
  detected_language: BabajiLanguage;
  search_latency_ms: number;
  reply_text: string;
  navigate_to?: string | null;
  remove_product_ids: string[];
  matches: BabajiEnrichedMatch[];
  unmatched_queries: string[];
}

export interface BabajiCartItem {
  product_id: string;
  name_en: string;
  name_kn?: string;
  name_hi?: string;
  brand: string;
  unit: string;
  qty: number;
  unit_price: number;
  shop_price: number;
  pool_id?: string | null;
  confirmed?: boolean;
  order_id?: string;
}

export interface BabajiShoppingContext {
  route_name?: string;
  village?: string;
  current_product?: {
    product_id?: string | number;
    name_en: string;
    name_kn?: string | null;
    brand?: string;
    category?: string;
    unit?: string;
    shop_price?: number;
  } | null;
  current_category?: string | null;
  last_discussed_product?: {
    product_id?: string | number;
    name_en: string;
    brand?: string;
  } | null;
  cart_items: Array<{
    product_id: string;
    name_en: string;
    brand: string;
    qty: number;
    unit: string;
    unit_price: number;
  }>;
}

const REQUEST_TIMEOUT_MS = 25000;

async function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fn(controller.signal);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Request timed out. Please try again.', 408);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function sendBabajiVoice(
  audioBlob: Blob,
  village: string,
  languageHint: BabajiLanguage,
  context: BabajiShoppingContext
): Promise<BabajiDemandResponse> {
  const form = new FormData();
  const ext = audioBlob.type.includes('mp4') ? 'mp4' : audioBlob.type.includes('ogg') ? 'ogg' : 'webm';
  form.append('audio', audioBlob, `babaji-voice.${ext}`);
  form.append('village', village || 'Chinnapura');
  form.append('language_hint', languageHint);
  form.append('context_json', JSON.stringify(context));

  return withTimeout((signal) =>
    api<BabajiDemandResponse>('/api/demand/voice', {
      method: 'POST',
      body: form,
      signal,
    })
  );
}

export async function sendBabajiText(
  text: string,
  village: string,
  languageHint: BabajiLanguage,
  context: BabajiShoppingContext
): Promise<BabajiDemandResponse> {
  const form = new FormData();
  form.append('text', text);
  form.append('village', village || 'Chinnapura');
  form.append('language_hint', languageHint);
  form.append('context_json', JSON.stringify(context));

  return withTimeout((signal) =>
    api<BabajiDemandResponse>('/api/demand/parse-text', {
      method: 'POST',
      body: form,
      signal,
    })
  );
}

export async function searchBabajiProducts(
  query: string,
  village: string
): Promise<BabajiDemandResponse> {
  const qs = new URLSearchParams({
    q: query,
    village: village || 'Chinnapura',
  });
  return withTimeout((signal) =>
    api<BabajiDemandResponse>(`/api/demand/search?${qs.toString()}`, { signal })
  );
}

export function getBabajiTtsUrl(text: string, lang: BabajiLanguage): string {
  const envBase = (import.meta.env.VITE_API_BASE as string | undefined)?.trim().replace(/\/+$/, '');
  const base = envBase || (import.meta.env.PROD ? 'https://villora.onrender.com' : '');
  const qs = new URLSearchParams({
    text: text.slice(0, 480),
    lang,
  });
  return `${base}/api/demand/tts?${qs.toString()}`;
}

/**
 * Confirm a single cart item through Villora's existing authenticated pool-matching
 * and pool-joining APIs (`POST /api/pools/match` -> `POST /api/pools/:id/join`).
 */
export async function confirmBabajiCartItem(item: BabajiCartItem): Promise<JoinPoolResponse> {
  const matched = await matchBrandPool({
    product_id: item.product_id,
    brand: item.brand,
  });

  if (!matched.can_participate) {
    throw new ApiError(
      `Your family verification status (${matched.participation_state}) does not allow joining a pool yet.`,
      403
    );
  }

  const idempotencyKey = `babaji-${item.product_id}-${item.qty}-${Date.now()}`;
  return joinPoolAuthenticated(matched.pool_id, {
    qty: item.qty,
    limit_price: item.shop_price,
    idempotency_key: idempotencyKey,
  });
}
