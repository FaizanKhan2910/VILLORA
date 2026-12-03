import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../App';
import { VillagerDashboardPage } from '../pages/VillagerDashboardPage';
import * as onboardingApi from '../lib/onboardingApi';

describe('Language persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.pushState({}, '', '/register');
  });

  it('persists chosen app language across App remounts (reloads)', () => {
    const { unmount } = render(<App />);
    const select = screen.getByLabelText('Language') as HTMLSelectElement;
    expect(select.value).toBe('kn');

    fireEvent.change(select, { target: { value: 'en' } });
    expect(select.value).toBe('en');
    expect(window.localStorage.getItem('villora_app_lang')).toBe('en');
    expect(window.localStorage.getItem('villora_lang')).toBe('en');

    unmount();

    render(<App />);
    const reloadedSelect = screen.getByLabelText('Language') as HTMLSelectElement;
    expect(reloadedSelect.value).toBe('en');
  });

  it('persists non-scene languages like Telugu and Hindi across reloads', () => {
    const { unmount } = render(<App />);
    const select = screen.getByLabelText('Language') as HTMLSelectElement;

    fireEvent.change(select, { target: { value: 'te' } });
    expect(window.localStorage.getItem('villora_app_lang')).toBe('te');

    unmount();

    render(<App />);
    expect((screen.getByLabelText('Language') as HTMLSelectElement).value).toBe('te');
  });

  it('keeps stored language over backend preferred_language, and hydrates when unset', async () => {
    window.localStorage.setItem('villora_token', 'test-token');
    vi.spyOn(onboardingApi, 'fetchVillagerDashboard').mockResolvedValue({
      dashboard_state: 'FAMILY_VERIFIED',
      user: {
        id: 1,
        phone: '9999999999',
        name: 'Test User',
        role: 'VILLAGER',
        preferred_language: 'hi',
        is_authorized_verifier: false,
      },
      village: { id: 1, name: 'Kolar', village_code: 'KLR-01', district: 'Kolar', state: 'Karnataka', cluster_id: 1 },
      household: null,
      family: null,
      pools: [],
      orders: [],
      savings: { total_savings: 0, monthly_savings: 0, completed_orders: 0, by_product: [] },
      notifications: [],
      pending_member_requests: [],
    });

    const onLangChange = vi.fn();

    // Case 1: localStorage already has 'en' -> should NOT override with backend 'hi'
    window.localStorage.setItem('villora_app_lang', 'en');
    const { unmount } = render(
      <VillagerDashboardPage lang="en" onLangChange={onLangChange} onNavigate={vi.fn()} />
    );
    await waitFor(() => expect(onboardingApi.fetchVillagerDashboard).toHaveBeenCalledTimes(1));
    expect(onLangChange).not.toHaveBeenCalled();
    unmount();

    // Case 2: localStorage has no stored language -> hydrates from backend 'hi'
    window.localStorage.removeItem('villora_app_lang');
    render(
      <VillagerDashboardPage lang="kn" onLangChange={onLangChange} onNavigate={vi.fn()} />
    );
    await waitFor(() => expect(onLangChange).toHaveBeenCalledWith('hi'));
  });
});
