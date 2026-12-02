import type { Language } from '../types/scene';

export interface Translations {
  brandSub: string;
  navOverview: string;
  navVillages: string;
  navPool: string;
  navReplay: string;
  heroBadge: string;
  heroTitleStart: string;
  heroTitleAccent: string;
  heroSubtitle: string;
  ctaPrimary: string;
  ctaSecondary: string;
  familiesJoined: string;
  skipIntro: string;
  hint: string;
  hidePanel: string;
  showPanel: string;
  backToHub: string;
  exploringLabel: string;
  kolarCaption: string;
  chinnapuraCaption: string;
  storeCaption: string;
  poolPreviewNote: string;
  webglFallbackTitle: string;
  webglFallbackSub: string;
}

export const TRANSLATIONS: Record<Language, Translations> = {
  en: {
    brandSub: 'Kolar District',
    navOverview: 'Overview',
    navVillages: 'Kolar Villages',
    navPool: 'Village Pool',
    navReplay: 'Replay Intro',
    heroBadge: 'Kolar Collective · Live 3D',
    heroTitleStart: 'Our village.',
    heroTitleAccent: 'Our price.',
    heroSubtitle:
      'When neighboring Kolar villages pool orders together, suppliers compete for you — honest wholesale prices with zero trips to town.',
    ctaPrimary: 'Join your village pool',
    ctaSecondary: 'Explore Kolar villages',
    familiesJoined: 'families in Chinnapura have joined',
    skipIntro: 'Skip intro',
    hint: 'Move mouse to look around · Select any Kolar village from the top bar to fly there',
    hidePanel: 'Hide overlay to view full 3D scene',
    showPanel: 'Show landing panel',
    backToHub: 'Return to Chinnapura Hub',
    exploringLabel: 'Kolar Heritage Village',
    kolarCaption: 'ಕೋಲಾರ ಜಿಲ್ಲೆ · Welcome to Kolar District',
    chinnapuraCaption: 'ಚಿನ್ನಾಪುರ · Across the Granite Hills of Kolar',
    storeCaption: 'ಹಳ್ಳಿ ಸಂತೆ · Halli Santhe Collective Store',
    poolPreviewNote: 'Village pool enrollment opens directly inside your SHG dashboard.',
    webglFallbackTitle: 'Halli Santhe — Kolar District',
    webglFallbackSub: 'Interactive 3D view requires WebGL. You can still explore all Kolar village details.',
  },
  kn: {
    brandSub: 'ಕೋಲಾರ ಜಿಲ್ಲೆ',
    navOverview: 'ಮುಖಪುಟ',
    navVillages: 'ಕೋಲಾರ ಗ್ರಾಮಗಳು',
    navPool: 'ಗ್ರಾಮದ ಗುಂಪು',
    navReplay: 'ಮತ್ತೆ ನೋಡಿ',
    heroBadge: 'ಕೋಲಾರ ಸಾಮೂಹಿಕ ಮಾರುಕಟ್ಟೆ · 3D',
    heroTitleStart: 'ನಮ್ಮ ಹಳ್ಳಿ,',
    heroTitleAccent: 'ನಮ್ಮ ಬೆಲೆ.',
    heroSubtitle:
      'ಇಡೀ ಹಳ್ಳಿ ಒಟ್ಟಿಗೆ ಖರೀದಿಸಿದರೆ ಪೂರೈಕೆದಾರರು ಸ್ಪರ್ಧಿಸುತ್ತಾರೆ. ಕಡಿಮೆ ಬೆಲೆ, ಪಟ್ಟಣಕ್ಕೆ ಅಲೆದಾಟ ಇಲ್ಲ.',
    ctaPrimary: 'ನಿಮ್ಮ ಹಳ್ಳಿಯ ಗುಂಪಿಗೆ ಸೇರಿ',
    ctaSecondary: 'ಕೋಲಾರ ಗ್ರಾಮಗಳನ್ನು ನೋಡಿ',
    familiesJoined: 'ಕುಟುಂಬಗಳು ಚಿನ್ನಾಪುರದಲ್ಲಿ ಸೇರಿವೆ',
    skipIntro: 'ಮುಂದೆ ಸಾಗಿ',
    hint: 'ಮೌಸ್ ಚಲಿಸಿ ಸುತ್ತಲೂ ನೋಡಿ · ಮೇಲಿನ ಪಟ್ಟಿಯಿಂದ ಯಾವುದೇ ಕೋಲಾರ ಗ್ರಾಮವನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    hidePanel: 'ಸಂಪೂರ್ಣ 3D ದೃಶ್ಯ ನೋಡಲು ಪ್ಯಾನಲ್ ಮರೆಮಾಡಿ',
    showPanel: 'ಮುಖ್ಯ ಪ್ಯಾನಲ್ ತೋರಿಸಿ',
    backToHub: 'ಚಿನ್ನಾಪುರ ಕೇಂದ್ರಕ್ಕೆ ಹಿಂತಿರುಗಿ',
    exploringLabel: 'ಕೋಲಾರ ಪಾರಂಪರಿಕ ಗ್ರಾಮ',
    kolarCaption: 'ಕೋಲಾರ ಜಿಲ್ಲೆ · ಕೋಲಾರ ಜಿಲ್ಲೆಗೆ ಸುಸ್ವಾಗತ',
    chinnapuraCaption: 'ಚಿನ್ನಾಪುರ · ಕೋಲಾರದ ಬೆಟ್ಟಗುಡ್ಡಗಳ ಗ್ರಾಮಗಳು',
    storeCaption: 'ಹಳ್ಳಿ ಸಂತೆ · ಸಾಮೂಹಿಕ ಗ್ರಾಮೀಣ ಮಳಿಗೆ',
    poolPreviewNote: 'ಗ್ರಾಮದ ಗುಂಪು ನೋಂದಣಿ ನಿಮ್ಮ ಸ್ವಸಹಾಯ ಸಂಘದ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ ತೆರೆಯುತ್ತದೆ.',
    webglFallbackTitle: 'ಹಳ್ಳಿ ಸಂತೆ — ಕೋಲಾರ ಜಿಲ್ಲೆ',
    webglFallbackSub: '3D ದೃಶ್ಯಕ್ಕೆ WebGL ಅಗತ್ಯವಿದೆ.',
  },
};
