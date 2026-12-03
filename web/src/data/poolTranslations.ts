import type { PoolLanguage } from '../types/pool';

export interface PoolTranslations {
  brandName: string;
  backToPools: string;
  villageName: string;
  poolStatusOpen: string;
  localShopLabel: string;
  communityPriceLabel: string;
  youSaveLabel: string;
  offLabel: string;
  currentDemandLabel: string;
  targetLabel: string;
  familiesJoinedLabel: string;
  nextMilestoneLabel: string;
  remainingLabel: string;
  nextPriceLabel: string;
  moreSavingsReady: string;
  maxTierReached: string;
  priceProgressionTitle: string;
  priceProgressionSub: string;
  tierDemandHeader: string;
  tierPriceHeader: string;
  tierStatusHeader: string;
  tierUnlocked: string;
  tierCurrent: string;
  tierNext: string;
  tierUpcoming: string;
  activityTitle: string;
  joinedActionText: string;
  increasedActionText: string;
  milestoneActionText: string;
  joinPoolCta: string;
  joinedPoolCta: string;
  joinConfirmTitle: string;
  joinConfirmBody: string;
  testPotLabel: string;
  add1: string;
  add5: string;
  add10: string;
  addUser: string;
  reset: string;
  liveFeedOn: string;
  liveFeedPaused: string;
  viewingNow: string;
}

export const POOL_TRANSLATIONS: Record<PoolLanguage, PoolTranslations> = {
  en: {
    brandName: 'Halli Santhe',
    backToPools: 'All Pools',
    villageName: 'Chinnapura',
    poolStatusOpen: 'Open',
    localShopLabel: 'Local shop',
    communityPriceLabel: 'Community price',
    youSaveLabel: 'You save',
    offLabel: 'off',
    currentDemandLabel: 'Total demand',
    targetLabel: 'Target',
    familiesJoinedLabel: 'Families joined',
    nextMilestoneLabel: 'Next milestone',
    remainingLabel: 'Remaining',
    nextPriceLabel: 'Next price',
    moreSavingsReady: 'Lower price unlocks automatically as more families join.',
    maxTierReached: 'Lowest village price unlocked for all families!',
    priceProgressionTitle: 'Price drops as the village buys together',
    priceProgressionSub: 'Everyone in the pool pays the final unlocked price.',
    tierDemandHeader: 'Total demand',
    tierPriceHeader: 'Community price',
    tierStatusHeader: 'Status',
    tierUnlocked: 'Unlocked',
    tierCurrent: 'Current price',
    tierNext: 'Next goal',
    tierUpcoming: 'Upcoming',
    activityTitle: 'Recent village activity',
    joinedActionText: 'joined with',
    increasedActionText: 'added',
    milestoneActionText: 'unlocked',
    joinPoolCta: 'Join Community Pool',
    joinedPoolCta: 'Joined Pool (+5 added)',
    joinConfirmTitle: 'Your family is in the pool',
    joinConfirmBody: '5 units added to Chinnapura’s order. You will pay the final lower price when the pool closes.',
    testPotLabel: 'Try adding demand:',
    add1: '+1',
    add5: '+5',
    add10: '+10',
    addUser: 'Add User',
    reset: 'Reset',
    liveFeedOn: 'Live',
    liveFeedPaused: 'Paused',
    viewingNow: 'viewing now',
  },
  kn: {
    brandName: 'ಹಳ್ಳಿ ಸಂತೆ',
    backToPools: 'ಎಲ್ಲಾ ಗುಂಪುಗಳು',
    villageName: 'ಚಿನ್ನಾಪುರ',
    poolStatusOpen: 'ತೆರೆದಿದೆ',
    localShopLabel: 'ಸ್ಥಳೀಯ ಅಂಗಡಿ',
    communityPriceLabel: 'ಸಾಮೂಹಿಕ ಬೆಲೆ',
    youSaveLabel: 'ನಿಮ್ಮ ಉಳಿತಾಯ',
    offLabel: 'ಉಳಿತಾಯ',
    currentDemandLabel: 'ಒಟ್ಟು ಬೇಡಿಕೆ',
    targetLabel: 'ಗುರಿ',
    familiesJoinedLabel: 'ಸೇರಿದ ಕುಟುಂಬಗಳು',
    nextMilestoneLabel: 'ಮುಂದಿನ ಹಂತ',
    remainingLabel: 'ಬಾಕಿ ಇರುವುದು',
    nextPriceLabel: 'ಮುಂದಿನ ಬೆಲೆ',
    moreSavingsReady: 'ಹೆಚ್ಚು ಕುಟುಂಬಗಳು ಸೇರಿದಂತೆ ಬೆಲೆ ತಾನಾಗಿಯೇ ಕಡಿಮೆಯಾಗುತ್ತದೆ.',
    maxTierReached: 'ಎಲ್ಲಾ ಕುಟುಂಬಗಳಿಗೆ ಅತ್ಯಂತ ಕಡಿಮೆ ಬೆಲೆ ಲಭ್ಯವಾಗಿದೆ!',
    priceProgressionTitle: 'ಹಳ್ಳಿ ಒಟ್ಟಾಗಿ ಖರೀದಿಸಿದಂತೆ ಬೆಲೆ ಇಳಿಯುತ್ತದೆ',
    priceProgressionSub: 'ಗುಂಪಿನಲ್ಲಿರುವ ಎಲ್ಲರೂ ಅಂತಿಮ ಕಡಿಮೆ ಬೆಲೆಯನ್ನೇ ಪಾವತಿಸುತ್ತಾರೆ.',
    tierDemandHeader: 'ಒಟ್ಟು ಬೇಡಿಕೆ',
    tierPriceHeader: 'ಸಾಮೂಹಿಕ ಬೆಲೆ',
    tierStatusHeader: 'ಸ್ಥಿತಿ',
    tierUnlocked: 'ಲಭ್ಯವಾಗಿದೆ',
    tierCurrent: 'ಪ್ರಸ್ತುತ ಬೆಲೆ',
    tierNext: 'ಮುಂದಿನ ಗುರಿ',
    tierUpcoming: 'ಮುಂಬರುವ',
    activityTitle: 'ಇತ್ತೀಚಿನ ಗ್ರಾಮದ ಚಟುವಟಿಕೆ',
    joinedActionText: 'ಸೇರಿದರು:',
    increasedActionText: 'ಸೇರಿಸಿದರು:',
    milestoneActionText: 'ಹೊಸ ಬೆಲೆ:',
    joinPoolCta: 'ಗ್ರಾಮದ ಗುಂಪಿಗೆ ಸೇರಿ',
    joinedPoolCta: 'ಗುಂಪಿಗೆ ಸೇರಿದ್ದೀರಿ (+5)',
    joinConfirmTitle: 'ನಿಮ್ಮ ಕುಟುಂಬ ಗುಂಪಿಗೆ ಸೇರಿದೆ',
    joinConfirmBody: 'ಚಿನ್ನಾಪುರದ ಆರ್ಡರ್‌ಗೆ 5 ಘಟಕಗಳನ್ನು ಸೇರಿಸಲಾಗಿದೆ. ಗುಂಪು ಮುಚ್ಚಿದಾಗ ಅಂತಿಮ ಕಡಿಮೆ ಬೆಲೆಯನ್ನೇ ಪಾವತಿಸುತ್ತೀರಿ.',
    testPotLabel: 'ಬೇಡಿಕೆ ಸೇರಿಸಿ ನೋಡಿ:',
    add1: '+1',
    add5: '+5',
    add10: '+10',
    addUser: 'ಬಳಕೆದಾರರನ್ನು ಸೇರಿಸಿ',
    reset: 'ಮರುಹೊಂದಿಸಿ',
    liveFeedOn: 'ಲೈವ್',
    liveFeedPaused: 'ವಿರಾಮ',
    viewingNow: 'ಈಗ ನೋಡುತ್ತಿದ್ದಾರೆ',
  },
};
