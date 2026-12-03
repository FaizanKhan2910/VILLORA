import type { Language } from '../types/scene';

export interface Translations {
  brandSub: string;
  navOverview: string;
  navVillages: string;
  navPool: string;
  navDashboards: string;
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
  // Dashboard Switcher
  dashUserTitle: string;
  dashUserDesc: string;
  dashUserChip: string;
  dashSupplierTitle: string;
  dashSupplierDesc: string;
  dashSupplierChip: string;
  dashLeaderTitle: string;
  dashLeaderDesc: string;
  dashLeaderChip: string;
  switchAccountTitle: string;
  switchAccountBody: string;
  switchAccountConfirm: string;
  switchAccountCancel: string;
  // Supplier Dashboard
  supplierDesk: string;
  supplierNavOverview: string;
  supplierNavOpportunities: string;
  supplierNavBids: string;
  supplierNavDeliveries: string;
  supplierNavPayments: string;
  supplierOpenPools: string;
  supplierSealedBids: string;
  supplierWinsMonth: string;
  supplierPayable: string;
  supplierWinRate: string;
  supplierNextDelivery: string;
  prepareBid: string;
  sealMyBid: string;
  openMyBid: string;
}

export const TRANSLATIONS: Record<Language, Translations> = {
  en: {
    brandSub: 'Kolar District',
    navOverview: 'Overview',
    navVillages: 'Kolar Villages',
    navPool: 'Village Pool',
    navDashboards: 'Dashboards',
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
    dashUserTitle: 'User dashboard',
    dashUserDesc: 'Shop with your village',
    dashUserChip: 'Member',
    dashSupplierTitle: 'Supplier dashboard',
    dashSupplierDesc: 'Bid on village pools',
    dashSupplierChip: 'Supplier',
    dashLeaderTitle: 'SHG leader dashboard',
    dashLeaderDesc: 'Verify and accept members',
    dashLeaderChip: 'Leader',
    switchAccountTitle: 'Switch account?',
    switchAccountBody: 'You are signed in as a {current}. Switch to {target}?',
    switchAccountConfirm: 'Switch account',
    switchAccountCancel: 'Cancel',
    supplierDesk: 'Supplier Trading Desk',
    supplierNavOverview: 'Overview',
    supplierNavOpportunities: 'Opportunities',
    supplierNavBids: 'My bids',
    supplierNavDeliveries: 'Deliveries',
    supplierNavPayments: 'Payments',
    supplierOpenPools: 'Open pools to bid on',
    supplierSealedBids: 'Sealed bids',
    supplierWinsMonth: 'Wins this month',
    supplierPayable: 'Payable',
    supplierWinRate: 'Win rate',
    supplierNextDelivery: 'Next delivery',
    prepareBid: 'Prepare bid',
    sealMyBid: 'Seal my bid',
    openMyBid: 'Open my bid',
  },
  kn: {
    brandSub: 'ಕೋಲಾರ ಜಿಲ್ಲೆ',
    navOverview: 'ಮುಖಪುಟ',
    navVillages: 'ಕೋಲಾರ ಗ್ರಾಮಗಳು',
    navPool: 'ಗ್ರಾಮದ ಗುಂಪು',
    navDashboards: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗಳು',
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
    dashUserTitle: 'ಬಳಕೆದಾರರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    dashUserDesc: 'ನಿಮ್ಮ ಗ್ರಾಮದೊಂದಿಗೆ ಖರೀದಿಸಿ',
    dashUserChip: 'ಸದಸ್ಯರು',
    dashSupplierTitle: 'ಪೂರೈಕೆದಾರರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    dashSupplierDesc: 'ಗ್ರಾಮದ ಗುಂಪುಗಳಿಗೆ ಬಿಡ್ ಮಾಡಿ',
    dashSupplierChip: 'ಪೂರೈಕೆದಾರ',
    dashLeaderTitle: 'SHG ನಾಯಕರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    dashLeaderDesc: 'ಸದಸ್ಯರನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಸ್ವೀಕರಿಸಿ',
    dashLeaderChip: 'ನಾಯಕರು',
    switchAccountTitle: 'ಖಾತೆ ಬದಲಾಯಿಸುವುದೇ?',
    switchAccountBody: 'ನೀವು {current} ಆಗಿ ಲಾಗಿನ್ ಆಗಿದ್ದೀರಿ. {target} ಗೆ ಬದಲಾಯಿಸುವುದೇ?',
    switchAccountConfirm: 'ಖಾತೆ ಬದಲಿಸಿ',
    switchAccountCancel: 'ರದ್ದುಮಾಡಿ',
    supplierDesk: 'ಪೂರೈಕೆದಾರರ ವ್ಯಾಪಾರ ಪೀಠ',
    supplierNavOverview: 'ಅವಲೋಕನ',
    supplierNavOpportunities: 'ಅವಕಾಶಗಳು',
    supplierNavBids: 'ನನ್ನ ಬಿಡ್‌ಗಳು',
    supplierNavDeliveries: 'ವಿತರಣೆಗಳು',
    supplierNavPayments: 'ಪಾವತಿಗಳು',
    supplierOpenPools: 'ತೆರೆದಿರುವ ಗುಂಪುಗಳು',
    supplierSealedBids: 'ಮುಚ್ಚಿದ ಬಿಡ್‌ಗಳು',
    supplierWinsMonth: 'ಈ ತಿಂಗಳ ಗೆಲುವುಗಳು',
    supplierPayable: 'ಪಾವತಿಸಬೇಕಾದ ಮೊತ್ತ',
    supplierWinRate: 'ಗೆಲುವಿನ ದರ',
    supplierNextDelivery: 'ಮುಂದಿನ ವಿತರಣೆ',
    prepareBid: 'ಬಿಡ್ ಸಿದ್ಧಪಡಿಸಿ',
    sealMyBid: 'ನನ್ನ ಬಿಡ್ ಮುಚ್ಚಿ',
    openMyBid: 'ನನ್ನ ಬಿಡ್ ತೆರೆಯಿರಿ',
  },
};
