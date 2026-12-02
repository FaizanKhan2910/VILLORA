import { describe, expect, it } from 'vitest';
import { TRANSLATIONS } from '../data/translations';
import { VILLAGES, VILLAGE_BY_ID } from '../data/villages';
import { createRng, easeInOutCubic, getTerrainHeight } from '../scene/math';

describe('Kolar District Villages & Terrain Integrity', () => {
  it('includes Chinnapura plus all 5 requested Kolar heritage villages', () => {
    const ids = VILLAGES.map((v) => v.id);
    expect(ids).toEqual([
      'chinnapura',
      'kammasandra',
      'kurudumale',
      'avani',
      'paparajanahalli',
      'hanumanahalli',
    ]);
  });

  it('places all 5 heritage villages at realistic distances away from Chinnapura hub', () => {
    const hub = VILLAGE_BY_ID.chinnapura.position;
    const others = VILLAGES.filter((v) => v.id !== 'chinnapura');

    for (const v of others) {
      const dist = Math.hypot(v.position.x - hub.x, v.position.z - hub.z);
      expect(dist).toBeGreaterThan(55);
    }

    // Ensure villages do not overlap with each other
    for (let i = 0; i < others.length; i++) {
      for (let j = i + 1; j < others.length; j++) {
        const a = others[i].position;
        const b = others[j].position;
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(45);
      }
    }
  });

  it('provides complete English and Kannada copy for every village and UI label', () => {
    for (const v of VILLAGES) {
      expect(v.name.en.length).toBeGreaterThan(2);
      expect(v.name.kn.length).toBeGreaterThan(2);
      expect(v.landmarkTitle.en.length).toBeGreaterThan(4);
      expect(v.landmarkTitle.kn.length).toBeGreaterThan(4);
      expect(v.description.en.length).toBeGreaterThan(20);
      expect(v.description.kn.length).toBeGreaterThan(20);
    }
    expect(Object.keys(TRANSLATIONS.en)).toEqual(Object.keys(TRANSLATIONS.kn));
  });

  it('computes finite, realistic terrain elevations across Kolar plateau', () => {
    // Chinnapura store sits near flat valley floor
    const hubY = getTerrainHeight(-4, -6.5);
    expect(Number.isFinite(hubY)).toBe(true);
    expect(Math.abs(hubY)).toBeLessThan(1.0);

    // Paparajanahalli sits high atop Antaragange hill
    const antaragangeY = getTerrainHeight(-8, -122);
    expect(antaragangeY).toBeGreaterThan(18);

    // Avani Betta behind Avani rises significantly above Avani village
    const avaniBaseY = getTerrainHeight(-86, -104);
    const avaniPeakY = getTerrainHeight(-108, -128);
    expect(avaniPeakY).toBeGreaterThan(avaniBaseY + 15);
  });

  it('produces deterministic RNG values and bounded easing', () => {
    const r1 = createRng(42);
    const r2 = createRng(42);
    expect([r1(), r1(), r1()]).toEqual([r2(), r2(), r2()]);
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 4);
    expect(easeInOutCubic(2)).toBe(1);
  });
});
