import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AdminDashboardPage } from '../pages/AdminDashboardPage';
import * as adminApi from '../lib/adminApi';

describe('AdminDashboardPage', () => {
  it('renders platform overview KPIs and navigates between admin sections', async () => {
    window.localStorage.setItem('villora_token', 'admin-token');
    window.localStorage.setItem(
      'villora_user',
      JSON.stringify({ id: 1, name: 'Platform Admin', phone: '+919000000001', role: 'ADMIN', preferred_language: 'en' })
    );

    vi.spyOn(adminApi, 'fetchAdminOverview').mockResolvedValue({
      kpis: {
        total_villagers: 120,
        verified_households: 45,
        pending_verifications: 6,
        total_shgs: 4,
        total_shg_members: 32,
        registered_suppliers: 8,
        active_suppliers: 7,
        pending_suppliers: 1,
        suspended_suppliers: 0,
        total_products: 24,
        moderated_products: 1,
        active_pools: 5,
        completed_pools: 12,
        active_orders: 18,
        completed_orders: 90,
        pending_deliveries: 7,
        pending_settlements: 3,
        open_complaints: 2,
        total_savings: 4520,
        monthly_savings: 1200,
      },
      pending_actions: {
        household_verifications: 6,
        supplier_approvals: 1,
        open_complaints: 2,
        pending_settlements: 3,
        moderated_products: 1,
      },
      recent_activity: {
        registrations: [{ id: 10, name: 'Asha', role: 'VILLAGER', village: 'Chinnapura' }],
        pools: [{ id: 1, village: 'Chinnapura', brand: 'Nandini', state: 'OPEN' }],
        orders: [{ id: 'ord-1', pool_id: 1, qty: 2, hold: 120, status: 'held' }],
        generated_at: new Date().toISOString(),
      },
      village_participation: [{ id: 1, name: 'Chinnapura', district: 'Kolar', households: 45, villagers: 120, pools: 5 }],
      savings_summary: { total_savings: 4520, monthly_savings: 1200, completed_orders: 90, by_product: [] },
    });

    vi.spyOn(adminApi, 'fetchAdminPools').mockResolvedValue({
      pools: [
        {
          id: 1,
          supplier_name: 'Kolar Dairy',
          product: 'Milk',
          brand: 'Nandini',
          village: 'Chinnapura',
          unit: 'litre',
          total_qty: 60,
          minimum_demand: 50,
          current_unit_price: 50,
          shop_price: 60,
          households: 12,
          state: 'TARGET_REACHED',
        },
      ],
      total: 1,
    });

    render(<AdminDashboardPage onNavigate={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('Total Villagers')).toBeInTheDocument());
    expect(screen.getByText('₹4,520')).toBeInTheDocument();
    expect(screen.getByText('Chinnapura')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Pool Monitoring' }));
    await waitFor(() => expect(screen.getByText('Kolar Dairy')).toBeInTheDocument());
    expect(screen.getByText('TARGET_REACHED')).toBeInTheDocument();
  });
});
