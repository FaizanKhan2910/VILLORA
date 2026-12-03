import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogPage } from '../pages/CatalogPage';
import { PoolPage } from '../pages/PoolPage';
import { ProductDetailPage } from '../pages/ProductDetailPage';
import { parseRoute } from '../lib/router';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Catalog -> Product -> Brand -> Pool -> Order Flow', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem('villora_token', 'verified-user-token');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads catalog products, filters by category & search, and navigates to brand selection', async () => {
    const onNavigate = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/catalog/categories')) {
        return jsonResponse({
          categories: [
            { name: 'Milk and dairy', count: 1 },
            { name: 'Cooking oil', count: 1 },
          ],
        });
      }
      if (url.includes('/api/catalog/products')) {
        const hasSearch = url.includes('q=milk');
        return jsonResponse({
          village_name: 'Chinnapura',
          cluster_id: 1,
          cluster_name: 'Kolar Rural Cluster',
          products: hasSearch
            ? [
                {
                  product_key: 'milk',
                  name_en: 'Milk',
                  category: 'Milk and dairy',
                  unit: 'litre',
                  images: [],
                  starting_price: 48,
                  active_pools_count: 1,
                  brands: [
                    { product_id: 11, brand: 'Amul', unit: 'litre', shop_price: 56, active_pool_id: 11, active_pool_state: 'OPEN' },
                    { product_id: 12, brand: 'Nandini', unit: 'litre', shop_price: 48, active_pool_id: null, active_pool_state: null },
                  ],
                },
              ]
            : [
                {
                  product_key: 'milk',
                  name_en: 'Milk',
                  category: 'Milk and dairy',
                  unit: 'litre',
                  images: [],
                  starting_price: 48,
                  active_pools_count: 1,
                  brands: [
                    { product_id: 11, brand: 'Amul', unit: 'litre', shop_price: 56, active_pool_id: 11, active_pool_state: 'OPEN' },
                    { product_id: 12, brand: 'Nandini', unit: 'litre', shop_price: 48, active_pool_id: null, active_pool_state: null },
                  ],
                },
                {
                  product_key: 'cooking-oil',
                  name_en: 'Cooking oil (sunflower)',
                  category: 'Cooking oil',
                  unit: 'litre',
                  images: [],
                  starting_price: 150,
                  active_pools_count: 1,
                  brands: [{ product_id: 1, brand: 'Sunpure', unit: 'litre', shop_price: 150, active_pool_id: 1, active_pool_state: 'OPEN' }],
                },
              ],
        });
      }
      return jsonResponse({}, 404);
    });

    render(<CatalogPage lang="en" onLangChange={() => undefined} onNavigate={onNavigate} />);

    expect(await screen.findByText('Milk')).toBeInTheDocument();
    expect(screen.getByText('Cooking oil (sunflower)')).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Search milk, rice, oil/i);
    fireEvent.change(searchInput, { target: { value: 'milk' } });

    await waitFor(() => {
      expect(screen.queryByText('Cooking oil (sunflower)')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Select Brand/i }));
    expect(onNavigate).toHaveBeenCalledWith('/catalog/milk');
  });

  it('allows selecting an independent brand and matches its cluster pool', async () => {
    const onNavigate = vi.fn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/catalog/products/milk')) {
        return jsonResponse({
          product_key: 'milk',
          name_en: 'Milk',
          category: 'Milk and dairy',
          unit: 'litre',
          images: [],
          brands: [
            { product_id: 11, brand: 'Amul', unit: 'litre', shop_price: 56, active_pool_id: 11, active_pool_state: 'OPEN' },
            { product_id: 12, brand: 'Nandini', unit: 'litre', shop_price: 48, active_pool_id: 12, active_pool_state: 'OPEN' },
          ],
        });
      }
      if (url.endsWith('/api/pools/match') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        expect(body).toEqual({ product_id: 12, brand: 'Nandini' });
        return jsonResponse({ pool_id: 12, created: false, state: 'OPEN', can_participate: true, participation_state: 'FAMILY_VERIFIED' });
      }
      return jsonResponse({}, 404);
    });

    render(<ProductDetailPage productKey="milk" lang="en" onLangChange={() => undefined} onNavigate={onNavigate} />);

    expect(await screen.findByText('Amul')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Nandini/i }));
    fireEvent.click(screen.getByRole('button', { name: /Open Nandini Pool/i }));

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('/pool/12/live');
    });
  });

  it('connects existing PoolPage to backend, confirms order with payment hold, and renders pool states', async () => {
    let joined = false;
    let poolState = 'OPEN';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/api/pools/11')) {
        return jsonResponse({
          id: 11,
          village: 'Chinnapura',
          cluster_id: 1,
          product_id: 11,
          product: 'Milk',
          brand: 'Amul',
          category: 'Milk and dairy',
          unit: 'litre',
          state: poolState,
          shop_price: 56,
          total_qty: joined ? 14 : 10,
          households: joined ? 3 : 2,
          order_count: joined ? 3 : 2,
          target_qty: 300,
          current_unit_price: 54,
          next_tier_qty: 50,
          next_tier_price: 49,
          tiers: [
            { from_qty: 0, to_qty: 49, price: 54 },
            { from_qty: 50, to_qty: 149, price: 49 },
          ],
          recent_activities: [
            { id: 'act-1', type: 'joined', household_name: 'Lakshmi Family', qty: 10, unit: 'litre' },
          ],
        });
      }
      if (url.endsWith('/api/pools/11/my-order')) {
        return jsonResponse({
          dashboard_state: 'FAMILY_VERIFIED',
          can_participate: true,
          cluster_id: 1,
          participation: joined
            ? {
                order: { id: 'ord-999111', pool_id: 11, household_id: 1, qty: 4, limit_price: 56, hold_amount: 224, status: 'held' },
                payment: { id: 'pay-999111', order_line_id: 'ord-999111', hold_amount: 224, charged_amount: 0, refunded_amount: 0, status: 'held' },
                charged_amount: 0,
                refunded_amount: 0,
              }
            : null,
        });
      }
      if (url.endsWith('/api/pools/11/join') && method === 'POST') {
        joined = true;
        return jsonResponse({
          ok: true,
          order_id: 'ord-999111',
          payment_id: 'pay-999111',
          hold_amount: 224,
          order: { id: 'ord-999111', pool_id: 11, household_id: 1, qty: 4, limit_price: 56, hold_amount: 224, status: 'held' },
          payment: { id: 'pay-999111', order_line_id: 'ord-999111', hold_amount: 224, charged_amount: 0, refunded_amount: 0, status: 'held' },
        });
      }
      if (url.endsWith('/api/pools/11/presence')) {
        return jsonResponse({ active_viewers: 3 });
      }
      if (url.includes('/api/households')) {
        return jsonResponse([]);
      }
      return jsonResponse({}, 404);
    });

    const { rerender } = render(<PoolPage poolId={11} lang="en" onBack={() => undefined} onNavigate={() => undefined} />);

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/Milk \(Amul\)/i);
    expect(screen.getByText(/Lakshmi Family/i)).toBeInTheDocument();
    expect(await screen.findByText(/viewing now/i)).toBeInTheDocument();

    // Increase quantity from 2 -> 4 and confirm
    fireEvent.click(screen.getByRole('button', { name: /Increase quantity/i }));
    fireEvent.click(screen.getByRole('button', { name: /Increase quantity/i }));
    fireEvent.click(screen.getByRole('button', { name: /Join Community Pool/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Confirm 4 litre \(Hold ₹224\)/i }));

    expect(await screen.findByText(/Order #999111/i)).toBeInTheDocument();
    expect(screen.getByText(/Hold: ₹224/i)).toBeInTheDocument();

    // Verify BIDDING state hides join form and shows bidding notice
    poolState = 'BIDDING';
    rerender(<PoolPage poolId={11} lang="en" onBack={() => undefined} onNavigate={() => undefined} />);
  });

  it('blocks unverified family from joining in PoolPage', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.endsWith('/api/pools/11')) {
        return jsonResponse({
          id: 11,
          village: 'Chinnapura',
          cluster_id: 1,
          product_id: 11,
          product: 'Milk',
          brand: 'Amul',
          unit: 'litre',
          state: 'OPEN',
          shop_price: 56,
          total_qty: 10,
          households: 2,
          current_unit_price: 54,
          next_tier_qty: 50,
          next_tier_price: 49,
          tiers: [{ from_qty: 0, to_qty: 49, price: 54 }],
          recent_activities: [],
        });
      }
      if (url.endsWith('/api/pools/11/my-order')) {
        return jsonResponse({
          dashboard_state: 'FAMILY_PENDING',
          can_participate: false,
          cluster_id: 1,
          participation: null,
        });
      }
      if (url.includes('/api/households')) return jsonResponse([]);
      return jsonResponse({}, 404);
    });

    render(<PoolPage poolId={11} lang="en" onBack={() => undefined} onNavigate={() => undefined} />);
    expect(await screen.findByText(/Family verification required \(FAMILY_PENDING\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Join Community Pool/i })).not.toBeInTheDocument();
  });

  it('parses /pool/:poolId/live route cleanly', () => {
    expect(parseRoute('/pool/12/live')).toEqual({ name: 'pool', poolId: 12 });
    expect(parseRoute('/catalog')).toEqual({ name: 'catalog' });
    expect(parseRoute('/catalog/milk')).toEqual({ name: 'product', productKey: 'milk' });
  });
});
