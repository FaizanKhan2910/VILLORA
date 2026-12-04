import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupplierPoolsTab } from '../components/supplier/SupplierPoolsTab';

vi.mock('../lib/onboardingApi', async () => {
  const actual = await vi.importActual<typeof import('../lib/onboardingApi')>('../lib/onboardingApi');
  return {
    ...actual,
    fetchVillages: vi.fn(),
  };
});

vi.mock('../lib/supplierApi', async () => {
  const actual = await vi.importActual<typeof import('../lib/supplierApi')>('../lib/supplierApi');
  return {
    ...actual,
    createSupplierPool: vi.fn(),
  };
});

import { fetchVillages } from '../lib/onboardingApi';
import { createSupplierPool, type SupplierProduct } from '../lib/supplierApi';

const SAMPLE_PRODUCT: SupplierProduct = {
  id: 1,
  supplier_id: 2,
  product_id: 1,
  name: 'Cooking oil (sunflower)',
  category: 'Cooking oil',
  brand: 'Sunpure',
  unit: 'litre',
  available_stock: 500,
  reserved_stock: 0,
  min_order_qty: 10,
  max_supply_qty: 2000,
  delivery_available: true,
  delivery_fee: 100,
  serviceable_clusters: [1],
  serviceable_villages: ['Chinnapura'],
  pricing_tiers: [{ min_qty: 1, max_qty: 49, price_per_unit: 145 }],
  is_active: true,
  out_of_stock: false,
  images: [],
};

describe('SupplierPoolsTab village selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchVillages).mockResolvedValue([
      { id: 1, name: 'Chinnapura', village_code: 'CHN', district: 'Kolar', state: 'Karnataka', taluk: 'Kolar', pincode: '563101', cluster_id: 1 },
      { id: 4, name: 'Abbani', village_code: '621886', district: 'Kolar', state: 'Karnataka', taluk: 'Kolar', pincode: '563101', cluster_id: 1 },
      { id: 5, name: 'A.Vyapalapalli', village_code: '623161', district: 'Kolar', state: 'Karnataka', taluk: 'Mulbagal', pincode: '563131', cluster_id: 1 },
      { id: 6, name: 'Kurudumale', village_code: '623200', district: 'Kolar', state: 'Karnataka', taluk: 'Mulbagal', pincode: '563131', cluster_id: 1 },
    ]);
    vi.mocked(createSupplierPool).mockResolvedValue({ ok: true } as unknown as Awaited<ReturnType<typeof createSupplierPool>>);
  });

  it('loads all villages from /api/villages, filters by search, and submits multiple selected villages', async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    render(
      <SupplierPoolsTab
        pools={[]}
        cancellations={[]}
        products={[SAMPLE_PRODUCT]}
        isVerified={true}
        onRefresh={onRefresh}
        onNotice={vi.fn()}
        onError={vi.fn()}
      />
    );

    // Open Create Pool form
    fireEvent.click(screen.getByRole('button', { name: /create new pool/i }));

    // Wait for /api/villages results to populate
    await waitFor(() => {
      expect(screen.getByText('Abbani')).toBeInTheDocument();
      expect(screen.getByText('Kurudumale')).toBeInTheDocument();
    });

    // Search by taluk
    const searchInput = screen.getByPlaceholderText(/search villages by name, taluk, or pincode/i);
    fireEvent.change(searchInput, { target: { value: 'Mulbagal' } });

    expect(screen.getByText('A.Vyapalapalli')).toBeInTheDocument();
    expect(screen.getByText('Kurudumale')).toBeInTheDocument();
    expect(screen.queryByText('Abbani')).not.toBeInTheDocument();

    // Select Kurudumale in addition to default Chinnapura
    fireEvent.click(screen.getByLabelText(/Kurudumale/i));

    // Submit form
    fireEvent.click(screen.getByRole('button', { name: /publish pool/i }));

    await waitFor(() => {
      expect(createSupplierPool).toHaveBeenCalledWith(
        expect.objectContaining({
          villages: ['Chinnapura', 'Kurudumale'],
        })
      );
    });
  });
});
