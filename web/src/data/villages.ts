import type { VillageInfo, VillageId } from '../types/scene';

export const VILLAGES: readonly VillageInfo[] = [
  {
    id: 'chinnapura',
    name: {
      en: 'Chinnapura',
      kn: 'ಚಿನ್ನಾಪುರ',
    },
    taluk: {
      en: 'Halli Santhe Hub · Kolar',
      kn: 'ಹಳ್ಳಿ ಸಂತೆ ಕೇಂದ್ರ · ಕೋಲಾರ',
    },
    landmarkTitle: {
      en: 'Halli Santhe Collective Store',
      kn: 'ಹಳ್ಳಿ ಸಂತೆ ಸಾಮೂಹಿಕ ಮಳಿಗೆ',
    },
    description: {
      en: 'The village buying hub where pooled orders arrive directly from wholesale suppliers and families collect at transparent village prices.',
      kn: 'ಇಡೀ ಗ್ರಾಮದ ಸಾಮೂಹಿಕ ಆರ್ಡರ್‌ಗಳು ನೇರವಾಗಿ ಪೂರೈಕೆದಾರರಿಂದ ಬಂದು ಪಾರದರ್ಶಕ ಬೆಲೆಗೆ ದೊರೆಯುವ ಕೇಂದ್ರ.',
    },
    distanceLabel: {
      en: 'Center Hub',
      kn: 'ಮುಖ್ಯ ಕೇಂದ್ರ',
    },
    position: { x: -4, y: 0, z: -6.5 },
    cameraPos: { x: -2.5, y: 16.5, z: 36 },
    cameraTarget: { x: -4.5, y: 7.2, z: -18 },
    accent: '#4ade80',
  },
  {
    id: 'kammasandra',
    name: {
      en: 'Kammasandra',
      kn: 'ಕಮ್ಮಸಂದ್ರ',
    },
    taluk: {
      en: 'Bangarapet Taluk',
      kn: 'ಬಂಗಾರಪೇಟೆ ತಾಲೂಕು',
    },
    landmarkTitle: {
      en: 'Kotilingeshwara Temple',
      kn: 'ಕೋಟಿಲಿಂಗೇಶ್ವರ ದೇವಾಲಯ',
    },
    description: {
      en: 'Home to the iconic monumental Shivalinga and thousands of smaller consecrated lingas arrayed across its serene granite courtyard.',
      kn: 'ಭವ್ಯವಾದ ಬೃಹತ್ ಶಿವಲಿಂಗ ಮತ್ತು ಸಾವಿರಾರು ಪುಟ್ಟ ಶಿವಲಿಂಗಗಳಿಗೆ ಪ್ರಸಿದ್ಧವಾದ ಪುಣ್ಯಕ್ಷೇತ್ರ.',
    },
    distanceLabel: {
      en: 'West Valley',
      kn: 'ಪಶ್ಚಿಮ ಕಣಿವೆ',
    },
    position: { x: -66, y: 0, z: -38 },
    cameraPos: { x: -44, y: 15.5, z: -7 },
    cameraTarget: { x: -64, y: 7.0, z: -38 },
    accent: '#fbbf24',
  },
  {
    id: 'kurudumale',
    name: {
      en: 'Kurudumale',
      kn: 'ಕುರುಡುಮಲೆ',
    },
    taluk: {
      en: 'Near Mulbagal',
      kn: 'ಮುಳಬಾಗಿಲು ಹತ್ತಿರ',
    },
    landmarkTitle: {
      en: 'Maha Ganapathi Temple (13.5-ft Idol)',
      kn: 'ಮಹಾ ಗಣಪತಿ ದೇವಾಲಯ (13.5 ಅಡಿ ವಿಗ್ರಹ)',
    },
    description: {
      en: 'Features an ancient Vijayanagara-era granite temple complex enshrining a revered 13.5-foot monolithic Ganesha idol carved from a single stone.',
      kn: 'ಏಕಶಿಲೆಯಲ್ಲಿ ಕೆತ್ತಿದ 13.5 ಅಡಿ ಎತ್ತರದ ಐತಿಹಾಸಿಕ ಮಹಾ ಗಣಪತಿ ವಿಗ್ರಹವಿರುವ ಪುರಾತನ ದೇವಾಲಯ ಸಂಕೀರ್ಣ.',
    },
    distanceLabel: {
      en: 'East Foothills',
      kn: 'ಪೂರ್ವ ತಪ್ಪಲು',
    },
    position: { x: 64, y: 0, z: -42 },
    cameraPos: { x: 52, y: 8.6, z: -20 },
    cameraTarget: { x: 65, y: 6.0, z: -42 },
    accent: '#fb923c',
  },
  {
    id: 'avani',
    name: {
      en: 'Avani',
      kn: 'ಆವನಿ',
    },
    taluk: {
      en: 'Mulbagal Taluk',
      kn: 'ಮುಳಬಾಗಿಲು ತಾಲೂಕು',
    },
    landmarkTitle: {
      en: 'Temple Cluster, Pushkarini & Avani Betta',
      kn: 'ದೇವಾಲಯ ಸಂಕೀರ್ಣ, ಪುಷ್ಕರಿಣಿ ಮತ್ತು ಆವನಿ ಬೆಟ್ಟ',
    },
    description: {
      en: 'Known for its Ramalingeshwara temple cluster, granite stepped pushkarini tank, and Avani Betta hill trek tied to Lava and Kusha lore.',
      kn: 'ರಾಮಲಿಂಗೇಶ್ವರ ದೇವಾಲಯ ಸಮೂಹ, ಮೆಟ್ಟಿಲುಗಳ ಪುಷ್ಕರಿಣಿ ಮತ್ತು ಲವ-ಕುಶರ ಇತಿಹಾಸವಿರುವ ಆವನಿ ಬೆಟ್ಟಕ್ಕೆ ಪ್ರಸಿದ್ಧ.',
    },
    distanceLabel: {
      en: 'Northwest Ridge',
      kn: 'ವಾಯುವ್ಯ ಬೆಟ್ಟ',
    },
    position: { x: -86, y: 0, z: -104 },
    cameraPos: { x: -58, y: 21, z: -69 },
    cameraTarget: { x: -86, y: 8.5, z: -104 },
    accent: '#38bdf8',
  },
  {
    id: 'paparajanahalli',
    name: {
      en: 'Paparajanahalli',
      kn: 'ಪಾಪರಾಜನಹಳ್ಳಿ',
    },
    taluk: {
      en: 'Atop Antaragange',
      kn: 'ಅಂತರಗಂಗೆ ಬೆಟ್ಟದ ಮೇಲೆ',
    },
    landmarkTitle: {
      en: 'Antaragange Caves & Boulder Hill',
      kn: 'ಅಂತರಗಂಗೆ ಗುಹೆಗಳು ಮತ್ತು ಬಂಡೆಗಳ ಬೆಟ್ಟ',
    },
    description: {
      en: 'A serene hill settlement perched atop Antaragange, surrounded by volcanic granite boulders, natural cave passages, and sacred hillside springs.',
      kn: 'ಅಂತರಗಂಗೆಯ ಬೃಹತ್ ಗ್ರಾನೈಟ್ ಬಂಡೆಗಳು, ನೈಸರ್ಗಿಕ ಗುಹೆಗಳು ಮತ್ತು ಪವಿತ್ರ ಜಲಧಾರೆಯ ಬಳಿಯ ಬೆಟ್ಟದ ಗ್ರಾಮ.',
    },
    distanceLabel: {
      en: 'North Summit',
      kn: 'ಉತ್ತರ ಶಿಖರ',
    },
    position: { x: -8, y: 0, z: -122 },
    cameraPos: { x: 8, y: 37.5, z: -92 },
    cameraTarget: { x: -8, y: 28.5, z: -122 },
    accent: '#a78bfa',
  },
  {
    id: 'hanumanahalli',
    name: {
      en: 'Hanumanahalli',
      kn: 'ಹನುಮನಹಳ್ಳಿ',
    },
    taluk: {
      en: 'Kolar Granite Hills',
      kn: 'ಕೋಲಾರ ಬಂಡೆ ಪ್ರದೇಶ',
    },
    landmarkTitle: {
      en: 'Subterranean Cave · Kolar Leaf-Nosed Bat',
      kn: 'ಭೂಗತ ಗುಹೆ · ಕೋಲಾರ ಎಲೆ-ಮೂಗಿನ ಬಾವಲಿ',
    },
    description: {
      en: 'Known for its rare subterranean granite cave — one of the last protected habitats of the critically endangered Kolar leaf-nosed bat.',
      kn: 'ಅತ್ಯಂತ ಅಪರೂಪದ ಕೋಲಾರ ಎಲೆ-ಮೂಗಿನ ಬಾವಲಿಯ ಆವಾಸಸ್ಥಾನವಾದ ಭೂಗತ ಗ್ರಾನೈಟ್ ಗುಹೆಗೆ ಪ್ರಸಿದ್ಧವಾದ ಗ್ರಾಮ.',
    },
    distanceLabel: {
      en: 'Northeast Outcrop',
      kn: 'ಈಶಾನ್ಯ ಬಂಡೆ',
    },
    position: { x: 82, y: 0, z: -102 },
    cameraPos: { x: 64, y: 12.8, z: -76 },
    cameraTarget: { x: 81, y: 7.4, z: -102 },
    accent: '#f472b6',
  },
] as const;

export const VILLAGE_BY_ID: Record<VillageId, VillageInfo> = VILLAGES.reduce(
  (acc, village) => {
    acc[village.id] = village;
    return acc;
  },
  {} as Record<VillageId, VillageInfo>
);
