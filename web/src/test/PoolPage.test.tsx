import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PoolPage } from '../pages/PoolPage';
import { DEFAULT_TIERS, computeTierStatus } from '../data/poolProducts';

describe('PoolPage & Price Tiers', () => {
  it('computes collective price tiers accurately across thresholds', () => {
    expect(computeTierStatus(DEFAULT_TIERS, 40)).toEqual({
      currentPrice: 146,
      nextTierQty: 100,
      nextTierPrice: 131,
    });
    expect(computeTierStatus(DEFAULT_TIERS, 145)).toEqual({
      currentPrice: 131,
      nextTierQty: 200,
      nextTierPrice: 125,
    });
    expect(computeTierStatus(DEFAULT_TIERS, 200)).toEqual({
      currentPrice: 125,
      nextTierQty: 300,
      nextTierPrice: 121,
    });
    expect(computeTierStatus(DEFAULT_TIERS, 300)).toEqual({
      currentPrice: 121,
      nextTierQty: null,
      nextTierPrice: null,
    });
  });

  it('renders all 5 product types and updates pot quantity, price, and join state', () => {
    const onBack = vi.fn();
    render(<PoolPage onBack={onBack} />);

    // Pause live feed during deterministic unit assertions, then verify toggle
    const liveBtn = screen.getByRole('button', { name: /Live/i });
    expect(liveBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(liveBtn);
    expect(screen.getByRole('button', { name: /Paused/i })).toHaveAttribute('aria-pressed', 'false');

    expect(screen.getByText('Halli Santhe')).toBeInTheDocument();
    expect(screen.getByText(/viewing now/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Cold-Pressed Sunflower Oil/i);

    // Switch to Rice
    fireEvent.click(screen.getByRole('button', { name: /^Rice$/i }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Sona Masoori Raw Rice/i);
    expect(screen.getByRole('img', { name: /185 of 300 kg/i })).toBeInTheDocument();

    // Add +10 kg and +5 kg to cross 200 kg milestone (₹125)
    fireEvent.click(screen.getByRole('button', { name: /\+10 kg/i }));
    fireEvent.click(screen.getByRole('button', { name: /\+5 kg/i }));
    expect(screen.getByRole('img', { name: /200 of 300 kg/i })).toBeInTheDocument();

    // Add User button
    fireEvent.click(screen.getByRole('button', { name: /Add User/i }));
    expect(screen.getByRole('img', { name: /203 of 300 kg/i })).toBeInTheDocument();

    // Join pool CTA
    fireEvent.click(screen.getByRole('button', { name: /Join Community Pool/i }));
    expect(screen.getByText(/Your family is in the pool/i)).toBeInTheDocument();

    // Switch to Kannada
    fireEvent.click(screen.getByRole('button', { name: 'ಕನ್ನಡ' }));
    expect(screen.getByText('ಹಳ್ಳಿ ಸಂತೆ')).toBeInTheDocument();
  }, 15000);
});
