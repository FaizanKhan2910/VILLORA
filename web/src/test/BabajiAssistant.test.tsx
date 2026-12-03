import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BabajiAssistant } from '../components/babaji/BabajiAssistant';

const mockFetch = vi.fn();

describe('BabajiAssistant', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('renders the floating launcher and opens the right-side Babaji overlay', () => {
    render(
      <BabajiAssistant
        appLang="en"
        routeName="catalog"
        villageName="Chinnapura"
        isAuthenticated={false}
        onNavigate={vi.fn()}
      />
    );

    const launcher = screen.getByRole('button', { name: /ask babaji/i });
    expect(launcher).toBeInTheDocument();

    fireEvent.click(launcher);

    const dialog = screen.getByRole('dialog', { name: /babaji voice shopping assistant/i });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText(/tap the mic and speak/i)).toBeInTheDocument();
  });

  it('navigates to matched product, checks wallet balance, and adds to cart', async () => {
    const onNavigate = vi.fn();

    mockFetch.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/wallet')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              wallet: {
                id: 'w1',
                household_id: 1,
                total_balance: 1000,
                reserved_balance: 0,
                available_balance: 1000,
                total_balance_paise: 100000,
                reserved_balance_paise: 0,
                available_balance_paise: 100000,
                currency: 'INR',
                status: 'ACTIVE',
                manual_topup_enabled: true,
              },
              transactions: [],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      }

      return Promise.resolve(
        new Response(
          JSON.stringify({
            source: 'text',
            intent: 'add',
            transcript_or_caption: 'Babaji, mujhe 5 kilo chawal chahiye',
            detected_language: 'hi',
            search_latency_ms: 12.4,
            reply_text: 'आपका ऑर्डर: 5 kg Sona Masoori Rice, कीमत 52 रुपये।',
            remove_product_ids: [],
            unmatched_queries: [],
            matches: [
              {
                requested_qty: 5,
                quantity_specified: true,
                quantity_options: [1, 2, 5, 10],
                match_score: 0.98,
                product: {
                  id: '2',
                  name_en: 'Sona Masoori rice',
                  name_kn: 'ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ',
                  name_hi: 'सोना मसूरी चावल',
                  unit: 'kg',
                  shop_price: 60,
                  brand: 'Kaveri',
                  category: 'Staples',
                  product_group: 'sona-masoori-rice',
                  photo_url: '',
                  pool: {
                    pool_id: '7',
                    village: 'Chinnapura',
                    product_id: '2',
                    state: 'OPEN',
                    shop_price: 60,
                    current_unit_price: 52,
                    total_qty: 45,
                    households_count: 8,
                    total_village_households: 150,
                    tiers: [],
                  },
                },
                other_brands: [],
                related_products: [],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    });

    render(
      <BabajiAssistant
        appLang="en"
        routeName="catalog"
        villageName="Chinnapura"
        isAuthenticated={true}
        onNavigate={onNavigate}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /ask babaji/i }));

    await waitFor(() => {
      expect(screen.getByText('₹1000')).toBeInTheDocument();
    });

    const input = screen.getByLabelText(/message babaji/i);
    fireEvent.change(input, { target: { value: 'Babaji, mujhe 5 kilo chawal chahiye' } });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(screen.getByText(/सोना मसूरी चावल/i)).toBeInTheDocument();
      expect(onNavigate).toHaveBeenCalledWith('/pool/7');
    });

    const addBtn = screen.getByRole('button', { name: /add 5 kg to cart/i });
    fireEvent.click(addBtn);

    expect(screen.getByText(/your cart \(1 pending\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /confirm & join pool/i })).toBeInTheDocument();
  });
});
