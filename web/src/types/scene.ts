export type Language = 'en' | 'kn';

export type VillageId =
  | 'chinnapura'
  | 'kammasandra'
  | 'kurudumale'
  | 'avani'
  | 'paparajanahalli'
  | 'hanumanahalli';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface VillageInfo {
  id: VillageId;
  name: Record<Language, string>;
  taluk: Record<Language, string>;
  landmarkTitle: Record<Language, string>;
  description: Record<Language, string>;
  distanceLabel: Record<Language, string>;
  /** World-space position of the village landmark center */
  position: Vec3Tuple;
  /** Camera position when inspecting this village */
  cameraPos: Vec3Tuple;
  /** Camera look-at target when inspecting this village */
  cameraTarget: Vec3Tuple;
  /** Accent hex color for badge/glow */
  accent: string;
}

export interface SceneController {
  focusVillage: (id: VillageId) => void;
  replayIntro: () => void;
  skipIntro: () => void;
  getState: () => {
    introActive: boolean;
    kolarBoardVisible: boolean;
    activeVillage: VillageId;
  };
  dispose: () => void;
}
