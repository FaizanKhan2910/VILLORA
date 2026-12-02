export function createRng(seed: number): () => number {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let total = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    total += valueNoise2D(x * frequency, z * frequency) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.04;
  }
  return total / norm;
}

function gaussianHill(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  height: number
): number {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  const d2 = dx * dx + dz * dz;
  if (d2 > 9) return 0;
  return height * Math.exp(-d2);
}

function flattenPlateau(
  current: number,
  x: number,
  z: number,
  cx: number,
  cz: number,
  innerRadius: number,
  outerRadius: number,
  targetHeight: number
): number {
  const dist = Math.hypot(x - cx, z - cz);
  if (dist >= outerRadius) return current;
  const weight = 1 - smoothstep(innerRadius, outerRadius, dist);
  return lerp(current, targetHeight, weight);
}

/**
 * Continuous heightfield for the Kolar District landscape.
 * Models Chinnapura valley + terraced slope, Kammasandra plain, Kurudumale foothills,
 * Avani valley & Avani Betta granite hill, Antaragange summit (Paparajanahalli),
 * and Hanumanahalli rocky outcrop.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Subtle Deccan plateau undulation
  let h = (fbm2D(x * 0.014 + 3.1, z * 0.014 - 1.7, 4) - 0.45) * 7.5;

  // Chinnapura terraced rise directly behind the store (-56 < z < -11, -36 < x < 30)
  if (z < -10) {
    const slopeFactor = smoothstep(-10, -56, z) * (1 - smoothstep(26, 48, Math.abs(x + 2)));
    const gentleRise = slopeFactor * 14.5;
    // Slight terrace stepping for authentic Kolar hillside plots
    const terraceRipple = Math.sin(z * 0.85) * 0.22 * slopeFactor;
    h += gentleRise + terraceRipple;
  }

  // Major Kolar Deccan granite inselberg hills
  // 1. Antaragange rocky massif (Paparajanahalli perched near summit)
  h += gaussianHill(x, z, -8, -126, 36, 28, 24.5);
  h += gaussianHill(x, z, -24, -138, 24, 22, 14.0);
  h += gaussianHill(x, z, 14, -140, 26, 24, 13.5);

  // 2. Avani Betta granite hill behind Avani temple cluster & pushkarini
  h += gaussianHill(x, z, -108, -128, 30, 26, 34.0);
  h += gaussianHill(x, z, -126, -110, 24, 26, 18.0);

  // 3. Hanumanahalli rocky cavern ridge (right-back)
  h += gaussianHill(x, z, 94, -112, 24, 22, 20.5);
  h += gaussianHill(x, z, 114, -126, 26, 26, 26.0);

  // 4. Distant horizon hills framing the Kolar plateau (no artificial drop-off)
  h += gaussianHill(x, z, -148, -68, 38, 36, 22.0);
  h += gaussianHill(x, z, 148, -62, 38, 36, 20.0);
  h += gaussianHill(x, z, -56, -172, 46, 32, 34.0);
  h += gaussianHill(x, z, 46, -174, 48, 34, 32.0);
  h += gaussianHill(x, z, -155, -155, 45, 40, 38.0);
  h += gaussianHill(x, z, 155, -155, 45, 40, 36.0);

  // Fine rocky ridged detail on higher elevations (authentic Deccan granite crags)
  if (h > 6) {
    const ridge = 1 - Math.abs(fbm2D(x * 0.052 + 1.4, z * 0.052 - 0.9, 3) * 2 - 1);
    const rocky = (ridge * 4.4 - 1.4) * smoothstep(6, 20, h);
    h += rocky;
  }

  // Flatten village settlements cleanly so architecture sits firmly grounded
  // Chinnapura foreground market, road & Kolar District approach road
  if (z > -12 && z < 88 && Math.abs(x) < 120) {
    const roadBand = 1 - smoothstep(10, 24, Math.abs(z - 7.4));
    const hubFlat =
      (1 - smoothstep(26, 44, Math.hypot(x + 4, z - 2))) * smoothstep(-13, -9, z);
    const introCorridor =
      (1 - smoothstep(18, 38, Math.abs(x + 6))) *
      smoothstep(-2, 16, z) *
      (1 - smoothstep(66, 92, z));
    const flatWeight = clamp(Math.max(roadBand * 0.9, hubFlat, introCorridor), 0, 1);
    h = lerp(h, 0, flatWeight);
  }

  // Kammasandra (Kotilingeshwara Temple courtyard plateau)
  h = flattenPlateau(h, x, z, -66, -38, 19, 32, 1.8);

  // Kurudumale (Maha Ganapathi Temple terrace)
  h = flattenPlateau(h, x, z, 64, -42, 15, 28, 2.4);

  // Avani (Temple cluster & stepped Pushkarini tank flat basin)
  h = flattenPlateau(h, x, z, -86, -104, 15, 26, 4.2);

  // Paparajanahalli (Summit plateau cleanly ATOP Antaragange — never recessed in a bowl)
  h = flattenPlateau(h, x, z, -8, -122, 13, 25, 26.8);

  // Hanumanahalli (Village & cave forecourt)
  h = flattenPlateau(h, x, z, 77, -98, 11, 21, 4.4);

  return h;
}
