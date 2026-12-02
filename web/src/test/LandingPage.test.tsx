import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LandingPage } from '../pages/LandingPage';

const mockFocusVillage = vi.fn();
const mockReplayIntro = vi.fn();
const mockSkipIntro = vi.fn();
const mockDispose = vi.fn();

vi.mock('../scene/KolarSceneManager', () => ({
  mountKolarScene: (
    _canvas: HTMLCanvasElement,
    _container: HTMLElement,
    callbacks: { onIntroStateChange?: (active: boolean) => void }
  ) => {
    callbacks.onIntroStateChange?.(false);
    return {
      focusVillage: mockFocusVillage,
      replayIntro: mockReplayIntro,
      skipIntro: mockSkipIntro,
      getState: () => ({
        introActive: false,
        kolarBoardVisible: false,
        activeVillage: 'chinnapura' as const,
      }),
      dispose: mockDispose,
    };
  },
}));

describe('LandingPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders only the single-screen landing page with top header and right-side hero card', () => {
    render(<LandingPage />);

    // Top atmospheric header
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByText('Halli Santhe')).toBeInTheDocument();

    // Right-side hero panel
    expect(screen.getByRole('complementary', { name: /overview panel/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Our village\./i);

    // Ensure old scrolling sections were removed
    expect(screen.queryByText(/How it works/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Fill the village pot/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Just say it/i)).not.toBeInTheDocument();
  });

  it('allows selecting all 5 Kolar heritage villages from the top header dropdown', () => {
    render(<LandingPage />);

    const villagesBtn = screen.getByRole('button', { name: /^Kolar Villages$/i });
    fireEvent.click(villagesBtn);

    const expectedNames = [
      'Kammasandra',
      'Kurudumale',
      'Avani',
      'Paparajanahalli',
      'Hanumanahalli',
    ];
    for (const name of expectedNames) {
      expect(screen.getByRole('option', { name: new RegExp(name, 'i') })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('option', { name: /Kammasandra/i }));
    expect(mockFocusVillage).toHaveBeenCalledWith('kammasandra');
    expect(screen.getByText(/Kotilingeshwara Temple/i)).toBeInTheDocument();
  });

  it('switches language between English and Kannada cleanly', () => {
    render(<LandingPage />);

    fireEvent.click(screen.getByRole('button', { name: 'ಕನ್ನಡ' }));
    expect(document.documentElement.lang).toBe('kn');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('ನಮ್ಮ ಹಳ್ಳಿ');
  });

  it('supports replaying the intro sequence and toggling the right-side overlay', () => {
    render(<LandingPage />);

    fireEvent.click(screen.getByRole('button', { name: /Replay Intro/i }));
    expect(mockReplayIntro).toHaveBeenCalledTimes(1);

    const eyeBtn = screen.getByRole('button', { name: /Hide overlay/i });
    fireEvent.click(eyeBtn);
    expect(screen.getByRole('button', { name: /Show landing panel/i })).toBeInTheDocument();
  });
});
