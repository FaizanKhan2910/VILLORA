import * as THREE from 'three';
import { createRng } from './math';

export interface MaterialLibrary {
  granite: THREE.MeshStandardMaterial;
  graniteDark: THREE.MeshStandardMaterial;
  templeStone: THREE.MeshStandardMaterial;
  limePlasterWarm: THREE.MeshStandardMaterial;
  limePlasterOchre: THREE.MeshStandardMaterial;
  limePlasterTerracotta: THREE.MeshStandardMaterial;
  mangaloreTile: THREE.MeshStandardMaterial;
  mangaloreTileDark: THREE.MeshStandardMaterial;
  teakWood: THREE.MeshStandardMaterial;
  weatheredWood: THREE.MeshStandardMaterial;
  burlap: THREE.MeshStandardMaterial;
  crateWood: THREE.MeshStandardMaterial;
  dirtRoad: THREE.MeshStandardMaterial;
  shivalingaWhite: THREE.MeshStandardMaterial;
  waterMaterial: THREE.MeshPhysicalMaterial;
  waterNormalMap: THREE.CanvasTexture;
  bark: THREE.MeshStandardMaterial;
  foliageDark: THREE.MeshStandardMaterial;
  foliageMid: THREE.MeshStandardMaterial;
  foliagePalm: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D context for procedural texture generation');
  }
  return [canvas, ctx];
}

function toTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  registry.push(tex);
  return tex;
}

function createGranitePair(
  baseHex: string,
  speckLight: string,
  speckDark: string,
  seed: number,
  repeat: number,
  registry: THREE.Texture[]
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const rng = createRng(seed);
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  // Subtle mineral bands & weathering
  for (let i = 0; i < 65; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const r = 8 + rng() * 28;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,244,225,0.06)' : 'rgba(28,24,20,0.08)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    bctx.fillStyle = rng() > 0.5 ? 'rgba(210,210,210,0.12)' : 'rgba(55,55,55,0.12)';
    bctx.beginPath();
    bctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
    bctx.fill();
  }

  // Granite crystalline speckles
  for (let i = 0; i < 1800; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const s = 1 + rng() * 2.4;
    const dark = rng() > 0.45;
    ctx.fillStyle = dark ? speckDark : speckLight;
    ctx.fillRect(x, y, s, s);
    bctx.fillStyle = dark ? '#555555' : '#b4b4b4';
    bctx.fillRect(x, y, s, s);
  }

  // Natural fissures
  ctx.strokeStyle = 'rgba(26,22,18,0.18)';
  bctx.strokeStyle = 'rgba(25,25,25,0.35)';
  ctx.lineWidth = 1.2;
  bctx.lineWidth = 1.6;
  for (let i = 0; i < 10; i++) {
    let x = rng() * 256;
    let y = rng() * 256;
    ctx.beginPath();
    bctx.beginPath();
    ctx.moveTo(x, y);
    bctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 44;
      y += (rng() - 0.5) * 44;
      ctx.lineTo(x, y);
      bctx.lineTo(x, y);
    }
    ctx.stroke();
    bctx.stroke();
  }

  return {
    map: toTexture(c, repeat, repeat, true, registry),
    bumpMap: toTexture(bc, repeat, repeat, false, registry),
  };
}

function createMangaloreTilePair(
  baseR: number,
  baseG: number,
  baseB: number,
  seed: number,
  registry: THREE.Texture[]
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const rng = createRng(seed);
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  const cols = 10;
  const rows = 8;
  const tw = 256 / cols;
  const th = 256 / rows;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * tw;
      const y = r * th;
      const v = (rng() - 0.5) * 24;
      const cr = Math.min(255, Math.max(0, Math.round(baseR + v)));
      const cg = Math.min(255, Math.max(0, Math.round(baseG + v * 0.7)));
      const cb = Math.min(255, Math.max(0, Math.round(baseB + v * 0.5)));

      const grad = ctx.createLinearGradient(x, y, x + tw, y);
      grad.addColorStop(0, `rgb(${Math.max(0, cr - 28)},${Math.max(0, cg - 22)},${Math.max(0, cb - 18)})`);
      grad.addColorStop(0.35, `rgb(${cr},${cg},${cb})`);
      grad.addColorStop(0.65, `rgb(${Math.min(255, cr + 14)},${Math.min(255, cg + 10)},${Math.min(255, cb + 8)})`);
      grad.addColorStop(1, `rgb(${Math.max(0, cr - 32)},${Math.max(0, cg - 24)},${Math.max(0, cb - 20)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, tw + 0.5, th + 0.5);

      // Shadow line along overlapping horizontal tile lip
      ctx.fillStyle = 'rgba(20,10,6,0.34)';
      ctx.fillRect(x, y + th - 2.5, tw, 2.5);

      // Matching bump gradient for realistic fluted clay tiles
      const bgrad = bctx.createLinearGradient(x, y, x + tw, y);
      bgrad.addColorStop(0, '#444');
      bgrad.addColorStop(0.45, '#d8d8d8');
      bgrad.addColorStop(0.75, '#f0f0f0');
      bgrad.addColorStop(1, '#3a3a3a');
      bctx.fillStyle = bgrad;
      bctx.fillRect(x, y, tw + 0.5, th + 0.5);
      bctx.fillStyle = '#252525';
      bctx.fillRect(x, y + th - 2.5, tw, 2.5);
    }
  }

  return {
    map: toTexture(c, 3, 3, true, registry),
    bumpMap: toTexture(bc, 3, 3, false, registry),
  };
}

function createPlasterPair(
  baseHex: string,
  tintDark: string,
  seed: number,
  registry: THREE.Texture[]
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const rng = createRng(seed);
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, 256, 256);

  // Subtle hand-troweled lime wash mottling
  for (let i = 0; i < 160; i++) {
    const x = rng() * 256;
    const y = rng() * 256;
    const r = 10 + rng() * 34;
    ctx.fillStyle = rng() > 0.45 ? tintDark : 'rgba(255,252,244,0.06)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    bctx.fillStyle = rng() > 0.5 ? 'rgba(175,175,175,0.1)' : 'rgba(95,95,95,0.1)';
    bctx.beginPath();
    bctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    bctx.fill();
  }

  // Earthy splash near bottom edge
  const soil = ctx.createLinearGradient(0, 195, 0, 256);
  soil.addColorStop(0, 'rgba(110,72,42,0)');
  soil.addColorStop(1, 'rgba(110,72,42,0.22)');
  ctx.fillStyle = soil;
  ctx.fillRect(0, 195, 256, 61);

  return {
    map: toTexture(c, 1.5, 1, true, registry),
    bumpMap: toTexture(bc, 1.5, 1, false, registry),
  };
}

function createWoodPair(
  baseHex: string,
  grainHex: string,
  seed: number,
  registry: THREE.Texture[]
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const rng = createRng(seed);
  const [c, ctx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    ctx.strokeStyle = grainHex;
    ctx.globalAlpha = 0.08 + rng() * 0.16;
    ctx.lineWidth = 1 + rng() * 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + (rng() - 0.5) * 6, 170, y + (rng() - 0.5) * 6, 256, y);
    ctx.stroke();

    bctx.strokeStyle = rng() > 0.5 ? '#a8a8a8' : '#585858';
    bctx.globalAlpha = 0.2;
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(256, y);
    bctx.stroke();
  }
  ctx.globalAlpha = 1;
  bctx.globalAlpha = 1;

  // Plank seams
  ctx.fillStyle = 'rgba(20,12,6,0.28)';
  bctx.fillStyle = '#242424';
  for (let p = 64; p < 256; p += 64) {
    ctx.fillRect(0, p, 256, 2);
    bctx.fillRect(0, p, 256, 3);
  }

  return {
    map: toTexture(c, 1, 1, true, registry),
    bumpMap: toTexture(bc, 1, 1, false, registry),
  };
}

function createBurlapPair(seed: number, registry: THREE.Texture[]): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const rng = createRng(seed);
  const [c, ctx] = makeCanvas(128, 128);
  const [bc, bctx] = makeCanvas(128, 128);

  ctx.fillStyle = '#c4a878';
  ctx.fillRect(0, 0, 128, 128);
  bctx.fillStyle = '#787878';
  bctx.fillRect(0, 0, 128, 128);

  for (let i = 0; i < 128; i += 4) {
    const shade = Math.round(160 + (rng() - 0.5) * 28);
    ctx.fillStyle = `rgba(${shade},${Math.round(shade * 0.82)},${Math.round(shade * 0.56)},0.55)`;
    ctx.fillRect(0, i, 128, 2);
    ctx.fillRect(i, 0, 2, 128);

    bctx.fillStyle = '#c8c8c8';
    bctx.fillRect(0, i, 128, 2);
    bctx.fillStyle = '#505050';
    bctx.fillRect(i, 0, 1, 128);
  }

  return {
    map: toTexture(c, 2, 2, true, registry),
    bumpMap: toTexture(bc, 2, 2, false, registry),
  };
}

function createDirtRoadPair(seed: number, registry: THREE.Texture[]): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const rng = createRng(seed);
  const [c, ctx] = makeCanvas(512, 256);
  const [bc, bctx] = makeCanvas(512, 256);

  // Kolar laterite ochre-red rural road
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#7c6244');
  g.addColorStop(0.16, '#ad7f53');
  g.addColorStop(0.32, '#9c6e46');
  g.addColorStop(0.5, '#ba8c5e');
  g.addColorStop(0.68, '#9b6d44');
  g.addColorStop(0.84, '#ac7e52');
  g.addColorStop(1, '#7a6042');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 256);

  // Subtle tire tracks
  ctx.fillStyle = 'rgba(72,46,26,0.16)';
  ctx.fillRect(0, 62, 512, 26);
  ctx.fillRect(0, 164, 512, 26);

  for (let i = 0; i < 3200; i++) {
    const x = rng() * 512;
    const y = rng() * 256;
    const s = 1 + rng() * 2.6;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(225,190,145,0.22)' : 'rgba(65,42,24,0.24)';
    ctx.fillRect(x, y, s, s);
    bctx.fillStyle = rng() > 0.5 ? '#aaaaaa' : '#585858';
    bctx.fillRect(x, y, s, s);
  }

  return {
    map: toTexture(c, 24, 1, true, registry),
    bumpMap: toTexture(bc, 24, 1, false, registry),
  };
}

function createWaterRippleTexture(registry: THREE.Texture[]): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#8080ff';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 2) {
      const nx =
        Math.sin((x / 256) * Math.PI * 8 + Math.cos((y / 256) * Math.PI * 6)) * 28 + 128;
      const ny =
        Math.cos((y / 256) * Math.PI * 10 + Math.sin((x / 256) * Math.PI * 4)) * 28 + 128;
      ctx.fillStyle = `rgb(${Math.round(nx)},${Math.round(ny)},235)`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return toTexture(c, 4, 4, false, registry);
}

export function createMaterialLibrary(): MaterialLibrary {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const track = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const granitePair = createGranitePair('#8d867b', '#bab3a6', '#565048', 101, 4, textures);
  const graniteDarkPair = createGranitePair('#4a4642', '#706a62', '#262320', 202, 4, textures);
  const templeStonePair = createGranitePair('#9d907b', '#c6baa4', '#635948', 303, 3, textures);
  const plasterWarmPair = createPlasterPair('#e5d7be', 'rgba(130,104,76,0.09)', 404, textures);
  const plasterOchrePair = createPlasterPair('#d9b683', 'rgba(128,82,42,0.1)', 505, textures);
  const plasterTerraPair = createPlasterPair('#c7825f', 'rgba(92,46,28,0.11)', 606, textures);
  const tilePair = createMangaloreTilePair(166, 74, 44, 707, textures);
  const tileDarkPair = createMangaloreTilePair(124, 56, 38, 808, textures);
  const teakPair = createWoodPair('#5c3921', '#2c170b', 909, textures);
  const weatheredWoodPair = createWoodPair('#7b6248', '#3f3021', 1010, textures);
  const cratePair = createWoodPair('#b48652', '#744f27', 1111, textures);
  const burlapPair = createBurlapPair(1212, textures);
  const roadPair = createDirtRoadPair(1313, textures);
  const waterNormalMap = createWaterRippleTexture(textures);

  const granite = track(
    new THREE.MeshStandardMaterial({
      map: granitePair.map,
      bumpMap: granitePair.bumpMap,
      bumpScale: 0.25,
      roughness: 0.9,
      metalness: 0.04,
    })
  );

  const graniteDark = track(
    new THREE.MeshStandardMaterial({
      map: graniteDarkPair.map,
      bumpMap: graniteDarkPair.bumpMap,
      bumpScale: 0.22,
      roughness: 0.72,
      metalness: 0.08,
    })
  );

  const templeStone = track(
    new THREE.MeshStandardMaterial({
      map: templeStonePair.map,
      bumpMap: templeStonePair.bumpMap,
      bumpScale: 0.2,
      roughness: 0.86,
      metalness: 0.05,
    })
  );

  const limePlasterWarm = track(
    new THREE.MeshStandardMaterial({
      map: plasterWarmPair.map,
      bumpMap: plasterWarmPair.bumpMap,
      bumpScale: 0.08,
      roughness: 0.92,
    })
  );

  const limePlasterOchre = track(
    new THREE.MeshStandardMaterial({
      map: plasterOchrePair.map,
      bumpMap: plasterOchrePair.bumpMap,
      bumpScale: 0.08,
      roughness: 0.9,
    })
  );

  const limePlasterTerracotta = track(
    new THREE.MeshStandardMaterial({
      map: plasterTerraPair.map,
      bumpMap: plasterTerraPair.bumpMap,
      bumpScale: 0.09,
      roughness: 0.88,
    })
  );

  const mangaloreTile = track(
    new THREE.MeshStandardMaterial({
      map: tilePair.map,
      bumpMap: tilePair.bumpMap,
      bumpScale: 0.22,
      roughness: 0.82,
      metalness: 0.03,
    })
  );

  const mangaloreTileDark = track(
    new THREE.MeshStandardMaterial({
      map: tileDarkPair.map,
      bumpMap: tileDarkPair.bumpMap,
      bumpScale: 0.22,
      roughness: 0.85,
      metalness: 0.03,
    })
  );

  const teakWood = track(
    new THREE.MeshStandardMaterial({
      map: teakPair.map,
      bumpMap: teakPair.bumpMap,
      bumpScale: 0.12,
      roughness: 0.76,
    })
  );

  const weatheredWood = track(
    new THREE.MeshStandardMaterial({
      map: weatheredWoodPair.map,
      bumpMap: weatheredWoodPair.bumpMap,
      bumpScale: 0.12,
      roughness: 0.88,
    })
  );

  const crateWood = track(
    new THREE.MeshStandardMaterial({
      map: cratePair.map,
      bumpMap: cratePair.bumpMap,
      bumpScale: 0.1,
      roughness: 0.84,
    })
  );

  const burlap = track(
    new THREE.MeshStandardMaterial({
      map: burlapPair.map,
      bumpMap: burlapPair.bumpMap,
      bumpScale: 0.14,
      roughness: 0.96,
    })
  );

  const dirtRoad = track(
    new THREE.MeshStandardMaterial({
      map: roadPair.map,
      bumpMap: roadPair.bumpMap,
      bumpScale: 0.12,
      roughness: 0.95,
    })
  );

  const shivalingaWhite = track(
    new THREE.MeshStandardMaterial({
      color: 0xf2ede1,
      bumpMap: granitePair.bumpMap,
      bumpScale: 0.08,
      roughness: 0.62,
      metalness: 0.05,
    })
  );

  const waterMaterial = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x165e5d,
      roughness: 0.12,
      metalness: 0.08,
      reflectivity: 0.88,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      normalMap: waterNormalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      transparent: true,
      opacity: 0.9,
    })
  );

  const bark = track(
    new THREE.MeshStandardMaterial({
      map: weatheredWoodPair.map,
      bumpMap: weatheredWoodPair.bumpMap,
      bumpScale: 0.22,
      color: 0x6f5946,
      roughness: 0.94,
    })
  );

  const foliageDark = track(
    new THREE.MeshStandardMaterial({
      color: 0x2d5027,
      roughness: 0.86,
      metalness: 0.02,
    })
  );

  const foliageMid = track(
    new THREE.MeshStandardMaterial({
      color: 0x416c30,
      roughness: 0.84,
      metalness: 0.02,
    })
  );

  const foliagePalm = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b6c2c,
      roughness: 0.78,
      side: THREE.DoubleSide,
    })
  );

  const brass = track(
    new THREE.MeshStandardMaterial({
      color: 0xd4a438,
      roughness: 0.3,
      metalness: 0.82,
    })
  );

  return {
    granite,
    graniteDark,
    templeStone,
    limePlasterWarm,
    limePlasterOchre,
    limePlasterTerracotta,
    mangaloreTile,
    mangaloreTileDark,
    teakWood,
    weatheredWood,
    burlap,
    crateWood,
    dirtRoad,
    shivalingaWhite,
    waterMaterial,
    waterNormalMap,
    bark,
    foliageDark,
    foliageMid,
    foliagePalm,
    brass,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
