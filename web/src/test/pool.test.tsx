import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computePotFillPercent } from '../components/pool/PoolPot';
import { ApiError, api } from '../lib/api';
import { LivePoolPage as PoolPage } from '../pages/LivePoolPage';
import type { Pool, PoolTier } from '../types/api';

const SAMPLE_TIERS: PoolTier[] = [
  { from_qty: 0, to_qty: 49, price: 146 },
  { from_qty: 50, to_qty: 149, price: 131 },
  { from_qty: 150, to_qty: 299, price: 125 },
  { from_qty: 300, to_qty: null, price: 121 },
];

function makePool(overrides: Partial<Pool> = {}): Pool {
  return {
    id: 1,
    village: 'Chinnapura',
    product_id: 1,
    product: 'Cooking oil (sunflower)',
    product_kn: 'ಅಡುಗೆ ಎಣ್ಣೆ (ಸೂರ್ಯಕಾಂತಿ)',
    unit: 'litre',
    state: 'OPEN',
    shop_price: 150,
    total_qty: 0,
    households: 0,
    order_count: 0,
    current_unit_price: 146,
    next_tier_qty: 50,
    next_tier_price: 131,
    tiers: SAMPLE_TIERS,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('api() client & pot fill math', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('attaches Authorization bearer token when present and preserves 409 status on conflict', async () => {
    window.localStorage.setItem('villora_token', 'demo-jwt-123');

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 200))
      .mockResolvedValueOnce(
        jsonResponse({ detail: 'household already has an order in this pool' }, 409)
      );

    await api('/api/health');
    const firstCallHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(firstCallHeaders.get('Authorization')).toBe('Bearer demo-jwt-123');

    await expect(
      api('/api/pools/1/orders', { method: 'POST', body: { household_id: 7, qty: 2 } })
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      detail: 'household already has an order in this pool',
    } satisfies Partial<ApiError>);
  });

  it('clamps SVG pot fill percentage between 0% and 100%', () => {
    expect(computePotFillPercent(0, SAMPLE_TIERS).fillPercent).toBe(0);
    expect(computePotFillPercent(150, SAMPLE_TIERS).fillPercent).toBe(50);
    expect(computePotFillPercent(256, SAMPLE_TIERS).fillPercent).toBe(85);
    expect(computePotFillPercent(420, SAMPLE_TIERS).fillPercent).toBe(100);
  });
});

describe('PoolPage end-to-end interactions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('places distinct household orders, updates pot & tier nudge, handles 409 duplicates, and resets cleanly', async () => {
    let currentPool = makePool();
    const orderedHouseholds = new Set<number>();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('/api/households')) {
        return jsonResponse([
          { id: 7, village: 'Chinnapura', name: 'Lakshmamma Gowda', shg_code: 'SHG-CHN-01' },
          { id: 8, village: 'Chinnapura', name: 'Ramesh Hegde', shg_code: 'SHG-CHN-01' },
        ]);
      }

      if (url.endsWith('/api/dev/reset') && method === 'POST') {
        orderedHouseholds.clear();
        currentPool = makePool();
        return jsonResponse({ ok: true });
      }

      if (url.endsWith('/api/pools/1/orders') && method === 'POST') {
        const payload = JSON.parse(String(init?.body ?? '{}')) as {
          household_id: number;
          qty: number;
        };
        if (orderedHouseholds.has(payload.household_id)) {
          return jsonResponse(
            { detail: 'household already has an order in this pool' },
            409
          );
        }
        orderedHouseholds.add(payload.household_id);
        const newQty = currentPool.total_qty + payload.qty;
        const unlockedSecondTier = newQty >= 50;
        currentPool = makePool({
          total_qty: newQty,
          households: orderedHouseholds.size,
          order_count: orderedHouseholds.size,
          current_unit_price: unlockedSecondTier ? 131 : 146,
          next_tier_qty: unlockedSecondTier ? 150 : 50,
          next_tier_price: unlockedSecondTier ? 125 : 131,
        });
        return jsonResponse({
          ...currentPool,
          order_id: `ord-${payload.household_id}`,
        });
      }

      if (url.endsWith('/api/pools/1')) {
        return jsonResponse(currentPool);
      }

      return jsonResponse({ detail: 'not found' }, 404);
    });

    render(
      <PoolPage
        poolId={1}
        lang="en"
        onLangChange={() => undefined}
        onBackHome={() => undefined}
      />
    );

    // Initial render
    expect(await screen.findByText('Cooking oil (sunflower)')).toBeInTheDocument();
    expect(screen.getByText('ಅಡುಗೆ ಎಣ್ಣೆ (ಸೂರ್ಯಕಾಂತಿ)')).toBeInTheDocument();
    expect(screen.getByTestId('pool-state-badge')).toHaveTextContent('OPEN');
    expect(screen.getByTestId('pool-pot-fill')).toHaveAttribute('data-fill-percent', '0');
    expect(screen.getByTestId('tier-nudge')).toHaveTextContent('Add 50 more litre');

    // Select household #7, set qty = 10, and Join
    const householdInput = screen.getByLabelText('Household ID');
    fireEvent.change(householdInput, { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: '10 litre' }));
    fireEvent.click(screen.getByTestId('join-pool-btn'));

    // Order receipt + hold reassurance + updated basket total
    expect(await screen.findByTestId('order-id-code')).toHaveTextContent('ord-7');
    expect(screen.getByTestId('order-success')).toHaveTextContent(
      'We are holding ₹1500. You will pay the final winning price only after suppliers bid, and any difference is refunded automatically.'
    );
    await waitFor(() => {
      expect(screen.getByTestId('metric-total-qty')).toHaveTextContent('10 litre');
      expect(screen.getByTestId('metric-households')).toHaveTextContent('1 / 150');
      expect(screen.getByTestId('tier-nudge')).toHaveTextContent('Add 40 more litre');
    });

    // Submitting household #7 again triggers friendly 409 error without duplicating
    fireEvent.click(screen.getByTestId('join-pool-btn'));
    expect(await screen.findByTestId('order-error')).toHaveTextContent(
      'Family #7 already has an order in this pool'
    );
    expect(screen.getByTestId('metric-households')).toHaveTextContent('1 / 150');

    // Switch to household #8 and place order
    fireEvent.change(householdInput, { target: { value: '8' } });
    fireEvent.click(screen.getByTestId('join-pool-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('metric-total-qty')).toHaveTextContent('20 litre');
      expect(screen.getByTestId('metric-households')).toHaveTextContent('2 / 150');
      expect(screen.getByTestId('pool-pot-fill')).toHaveAttribute('data-fill-percent', '7');
    });

    // Reset Demo clears counts cleanly
    fireEvent.click(screen.getByRole('button', { name: /Reset Demo/i }));
    await waitFor(() => {
      expect(screen.getByTestId('metric-total-qty')).toHaveTextContent('0 litre');
      expect(screen.getByTestId('metric-households')).toHaveTextContent('0 / 150');
      expect(screen.getByTestId('pool-pot-fill')).toHaveAttribute('data-fill-percent', '0');
    });
  });
});
