import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { getDashboardPathForUser, getUserRoleCategory } from '../components/DashboardSwitcher';
import { FarmerMarketplacePage } from '../pages/FarmerMarketplacePage';
import { FarmerDashboardPage } from '../pages/FarmerDashboardPage';
import * as farmerApi from '../lib/farmerApi';

vi.mock('../lib/farmerApi', () => ({
  fetchFarmerMarketplaceProduce: vi.fn(),
  fetchBuyerFarmerOrders: vi.fn(),
  cancelBuyerFarmerOrder: vi.fn(),
  fetchFarmerDashboard: vi.fn(),
  fetchFarmerCategories: vi.fn(),
  fetchFarmerProduce: vi.fn(),
  fetchFarmerOrders: vi.fn(),
  fetchFarmerEarnings: vi.fn(),
}));

describe('Farmer categorisation & marketplace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('routes non-categorised suppliers to /supplier and categorised farmers to /farmer', () => {
    expect(getUserRoleCategory({ id: 1, name: 'Std', phone: '+919000000001', role: 'SUPPLIER', supplier_id: 2, preferred_language: 'en' })).toBe('supplier');
    expect(getDashboardPathForUser({ id: 1, name: 'Std', phone: '+919000000001', role: 'SUPPLIER', supplier_id: 2, preferred_language: 'en', is_farmer: false })).toBe('/supplier');

    expect(getUserRoleCategory({ id: 2, name: 'Ramaiah', phone: '+919000000002', role: 'SUPPLIER', supplier_id: 3, preferred_language: 'en', is_farmer: true })).toBe('farmer');
    expect(getDashboardPathForUser({ id: 2, name: 'Ramaiah', phone: '+919000000002', role: 'SUPPLIER', supplier_id: 3, preferred_language: 'en', is_farmer: true })).toBe('/farmer');
  });

  it('renders Direct from Farmers marketplace cards', async () => {
    vi.mocked(farmerApi.fetchFarmerMarketplaceProduce).mockResolvedValue({
      total: 1,
      categories: ['Vegetables', 'Fruits'],
      items: [
        {
          id: 10,
          supplier_id: 3,
          name: 'Nati Tomato',
          category: 'Vegetables',
          unit: 'kg',
          selling_price: 40,
          available_stock: 25,
          reserved_stock: 0,
          min_order_qty: 1,
          images: [],
          availability_status: 'AVAILABLE',
          delivery_available: true,
          delivery_fee: 0,
          is_active: true,
          out_of_stock: false,
          farmer_name: 'Ramaiah',
          farmer_village: 'Chinnapura',
          farmer_is_verified: true,
        },
      ],
    });
    vi.mocked(farmerApi.fetchBuyerFarmerOrders).mockResolvedValue({ orders: [] });

    render(<FarmerMarketplacePage lang="en" onLangChange={vi.fn()} onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Nati Tomato')).toBeInTheDocument();
    });
    expect(screen.getAllByText(/Direct from Farmer/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Ramaiah/)).toBeInTheDocument();
    expect(screen.getByText(/Chinnapura/)).toBeInTheDocument();
  });

  it('renders FarmerDashboardPage overview metrics', async () => {
    vi.mocked(farmerApi.fetchFarmerDashboard).mockResolvedValue({
      farmer: {
        id: 3,
        name: 'Ramaiah Farm',
        business_name: 'Ramaiah Farm',
        owner_name: 'Ramaiah',
        village_or_town: 'Chinnapura',
        products_supplied: [],
        available_delivery_locations: [],
        serviceable_clusters: [1],
        rating: 4.5,
        reliability_score: 100,
        completed_orders: 2,
        verification_status: 'VERIFIED',
        is_verified: true,
        is_active: true,
        is_categorised: true,
        supplier_category: 'FARMER',
      },
      metrics: {
        total_listings: 3,
        active_listings: 2,
        available_quantity: 50,
        total_orders: 4,
        pending_orders: 1,
        confirmed_orders: 1,
        completed_orders: 2,
        sold_quantity: 20,
        revenue: 800,
      },
    });
    vi.mocked(farmerApi.fetchFarmerCategories).mockResolvedValue({ categories: ['Vegetables'], units: ['kg', 'quintal'] });
    vi.mocked(farmerApi.fetchFarmerProduce).mockResolvedValue({ items: [], total: 0 });
    vi.mocked(farmerApi.fetchFarmerOrders).mockResolvedValue({ orders: [] });
    vi.mocked(farmerApi.fetchFarmerEarnings).mockResolvedValue({
      summary: { completed_revenue: 800, pending_order_value: 100, completed_orders_count: 2 },
      completed_orders: [],
    });

    render(<FarmerDashboardPage lang="en" onLangChange={vi.fn()} onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('₹800.00')).toBeInTheDocument();
    });
    expect(screen.getByText('Active Produce Listings')).toBeInTheDocument();
  });
});
