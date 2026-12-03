import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VerifierDashboardPage } from '../pages/VerifierDashboardPage';

const mockOverview = {
  total_assigned: 3,
  pending_count: 1,
  needs_review_count: 0,
  verified_count: 2,
  rejected_count: 0,
  revoked_count: 0,
  total_completed: 2,
  total_shgs: 1,
  total_households: 3,
  total_active_members: 2,
  can_revoke: true,
  recent_activity: [],
  recent_registrations: [
    {
      id: '1001',
      household_id: 100,
      family_code: 'HS-FAM-001001',
      family_name: 'Asha Family',
      member_count: 4,
      verification_status: 'PENDING',
      household: { id: 100, household_code: 'HS-HH-100', village: 'Chinnapura', verification_status: 'PENDING' },
      village: { id: 1, name: 'Chinnapura', village_code: 'CHN', district: 'Kolar', state: 'Karnataka', cluster_id: 1 },
      sibling_family_count: 1,
      primary_contact: { id: 20, name: 'Asha Devi', phone: '+919845000020' },
    },
  ],
  village_pools: [],
  activity_by_date: [],
};

describe('VerifierDashboardPage (SHG Portal)', () => {
  beforeEach(() => {
    window.localStorage.setItem(
      'villora_user',
      JSON.stringify({ id: 11, name: 'SHG Senior', phone: '+919900000011', role: 'SHG', preferred_language: 'en' })
    );
    window.localStorage.setItem('villora_token', 'test-token');

    const jsonRes = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/villages')) {
          return jsonRes([{ id: 1, name: 'Chinnapura', village_code: 'CHN', district: 'Kolar', state: 'Karnataka', cluster_id: 1 }]);
        }
        if (url.includes('/api/verification/overview')) {
          return jsonRes(mockOverview);
        }
        if (url.includes('/api/shg/profile') && init?.method === 'PATCH') {
          return jsonRes({
            id: 1,
            shg_code: 'SHG-CHN-01',
            name: 'Chinnapura Mahila SHG',
            village_id: 1,
            village_name: 'Chinnapura',
            gram_panchayat: 'Updated GP',
            district: 'Kolar',
            coordinator_name: 'SHG Senior',
            contact_number: '+919900000011',
            verification_status: 'VERIFIED',
            associated_members_count: 2,
            total_members_count: 2,
            can_edit_profile: true,
            can_manage_members: true,
            members_summary: [],
          });
        }
        if (url.includes('/api/shg/profile')) {
          return jsonRes({
            id: 1,
            shg_code: 'SHG-CHN-01',
            name: 'Chinnapura Mahila SHG',
            village_id: 1,
            village_name: 'Chinnapura',
            gram_panchayat: 'Chinnapura GP',
            district: 'Kolar',
            coordinator_name: 'SHG Senior',
            contact_number: '+919900000011',
            verification_status: 'VERIFIED',
            associated_members_count: 2,
            total_members_count: 2,
            can_edit_profile: true,
            can_manage_members: true,
            members_summary: [{ id: 1, member_code: 'SHG-MEM-001', name: 'SHG Senior', shg_role: 'COORDINATOR', status: 'ACTIVE' }],
          });
        }
        if (url.includes('/api/shg/members')) {
          return jsonRes({
            shg_id: 1,
            shg_code: 'SHG-CHN-01',
            can_manage_members: true,
            items: [{ id: 1, shg_id: 1, member_code: 'SHG-MEM-001', name: 'SHG Senior', phone: '+919900000011', shg_role: 'COORDINATOR', status: 'ACTIVE' }],
            total: 1,
          });
        }
        if (url.includes('/api/verification/families/1001')) {
          return jsonRes({
            ...mockOverview.recent_registrations[0],
            verification_evidence: 'Signed register page 12',
            members: [{ id: 'm1', name: 'Asha Devi', relationship: 'HEAD', phone: '+919845000020' }],
            audit_logs: [],
            can_revoke: true,
          });
        }
        if (url.includes('/api/verification/families')) {
          return jsonRes({ items: mockOverview.recent_registrations, total: 1, page: 1, page_size: 15 });
        }
        if (url.includes('/api/shg/reports')) {
          return jsonRes({
            summary: { total_families: 3, verified_count: 2, pending_count: 1, needs_correction_count: 0, rejected_count: 0, revoked_count: 0, active_shg_members: 2, total_decisions_in_range: 2 },
            monthly_trends: [{ month: '2026-12', verified: 2, rejected: 0, revoked: 0, correction: 0, total: 2 }],
            verification_by_date: [],
            member_activity: [],
          });
        }
        return jsonRes({});
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it('renders overview KPIs, navigates on card click, and loads SHG profile & reports', async () => {
    const onNavigate = vi.fn();
    render(<VerifierDashboardPage lang="en" onNavigate={onNavigate} />);

    expect(await screen.findByText('SHG Management Overview')).toBeInTheDocument();
    expect(screen.getByText('Registered SHGs')).toBeInTheDocument();

    // Click Registered SHGs card -> navigates to SHG Profile
    fireEvent.click(screen.getByText('Registered SHGs'));
    expect(await screen.findByText('Chinnapura Mahila SHG')).toBeInTheDocument();
    expect(screen.getByText(/Registration ID: SHG-CHN-01/)).toBeInTheDocument();

    // Navigate to SHG Members
    fireEvent.click(screen.getByRole('button', { name: 'SHG Members' }));
    expect(await screen.findByText('SHG Member Management')).toBeInTheDocument();
    expect(await screen.findByText('SHG-MEM-001')).toBeInTheDocument();

    // Navigate to Households History and open family detail
    fireEvent.click(screen.getByRole('button', { name: 'Households History' }));
    expect(await screen.findByText('Complete Household & Family History')).toBeInTheDocument();
    const row = await screen.findByText('HS-HH-100');
    fireEvent.click(row);
    expect(await screen.findByText(/Signed register page 12/)).toBeInTheDocument();
    expect(screen.getByText(/Asha Devi \(HEAD\)/)).toBeInTheDocument();

    // Navigate to Reports & Analytics
    fireEvent.click(screen.getByRole('button', { name: 'Reports & Analytics' }));
    await waitFor(() => {
      expect(screen.getByText('SHG Reports & Analytics')).toBeInTheDocument();
      expect(screen.getByText('2026-12')).toBeInTheDocument();
    });
  });
});
