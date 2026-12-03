import type { MaterialType } from '../../../types/pool';

export interface MaterialSimulationConfig {
  id: MaterialType;
  kind: 'liquid' | 'gel' | 'grain';
  topColor: string;
  midColor: string;
  deepColor: string;
  meniscusColor: string;
  streamColor: string;
  particleColor: string;
  particleAccent: string;
  viscosity: number; // Higher = slower waves & thicker stream
  waveSpeed: number;
  bubbleDensity: number;
  grainAspect?: number; // length / width ratio for grains
}

export const MATERIAL_CONFIGS: Record<MaterialType, MaterialSimulationConfig> = {
  cooking_oil: {
    id: 'cooking_oil',
    kind: 'liquid',
    topColor: 'rgba(255, 224, 102, 0.92)',
    midColor: 'rgba(232, 163, 23, 0.94)',
    deepColor: 'rgba(166, 98, 8, 0.97)',
    meniscusColor: 'rgba(255, 248, 196, 0.88)',
    streamColor: 'rgba(247, 194, 52, 0.92)',
    particleColor: 'rgba(255, 236, 148, 0.85)',
    particleAccent: 'rgba(214, 138, 14, 0.65)',
    viscosity: 0.62,
    waveSpeed: 2.3,
    bubbleDensity: 12,
  },
  shampoo: {
    id: 'shampoo',
    kind: 'gel',
    topColor: 'rgba(92, 206, 174, 0.94)',
    midColor: 'rgba(34, 130, 105, 0.97)',
    deepColor: 'rgba(16, 72, 58, 0.99)',
    meniscusColor: 'rgba(186, 248, 230, 0.78)',
    streamColor: 'rgba(54, 164, 134, 0.96)',
    particleColor: 'rgba(210, 252, 240, 0.75)',
    particleAccent: 'rgba(18, 92, 72, 0.5)',
    viscosity: 0.9,
    waveSpeed: 1.25,
    bubbleDensity: 18,
  },
  rice: {
    id: 'rice',
    kind: 'grain',
    topColor: '#FAF6EC',
    midColor: '#EFE8D6',
    deepColor: '#CFC2A6',
    meniscusColor: '#FFFFFF',
    streamColor: '#FAF6EC',
    particleColor: '#FDFBF4',
    particleAccent: '#D7CCB4',
    viscosity: 0,
    waveSpeed: 0,
    bubbleDensity: 0,
    grainAspect: 2.5,
  },
  wheat: {
    id: 'wheat',
    kind: 'grain',
    topColor: '#DFA852',
    midColor: '#C4842E',
    deepColor: '#8B5616',
    meniscusColor: '#F3CB82',
    streamColor: '#D6983E',
    particleColor: '#E5B260',
    particleAccent: '#7D4B12',
    viscosity: 0,
    waveSpeed: 0,
    bubbleDensity: 0,
    grainAspect: 1.85,
  },
  milk: {
    id: 'milk',
    kind: 'liquid',
    topColor: 'rgba(255, 255, 255, 0.99)',
    midColor: 'rgba(246, 243, 235, 0.99)',
    deepColor: 'rgba(222, 215, 200, 0.99)',
    meniscusColor: 'rgba(255, 255, 255, 0.95)',
    streamColor: 'rgba(255, 254, 250, 0.96)',
    particleColor: 'rgba(255, 255, 255, 0.92)',
    particleAccent: 'rgba(232, 226, 214, 0.75)',
    viscosity: 0.28,
    waveSpeed: 3.4,
    bubbleDensity: 16,
  },
};
