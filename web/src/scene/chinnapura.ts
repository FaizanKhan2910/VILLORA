import * as THREE from 'three';
import { createRng, getTerrainHeight } from './math';
import type { MaterialLibrary } from './textures';
import { buildKarnatakaHouse } from './villages';

export interface ChinnapuraRig {
  setKolarBoardOpacity: (alpha: number) => void;
  isKolarBoardVisible: () => boolean;
  step: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

type CarryMode = null | 'head' | 'back' | 'crate' | 'give' | 'reach';

interface PersonAgent {
  group: THREE.Group;
  body: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  loadMesh: THREE.Mesh;
  phase: number;
  carry: CarryMode;
  slot?: number;
  state?: 'q' | 'r' | 'l' | 'a';
  timer: number;
  pathProgress: number;
  dir: number;
}

function createSignCanvasTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  borderHex: string,
  titleColor: string,
  subColor: string,
  width = 1024,
  height = 256
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const draw = () => {
    if (!ctx) return;
    // Deep textured sign background
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, bgHex);
    grad.addColorStop(1, '#081b38');
    ctx.fillStyle = bgHex === '#0d3b66' ? grad : bgHex;
    ctx.fillRect(0, 0, width, height);

    // Ornate double border
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = Math.max(6, Math.round(height * 0.045));
    ctx.strokeRect(14, 14, width - 28, height - 28);
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.55;
    ctx.strokeRect(26, 26, width - 52, height - 52);
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = titleColor;
    ctx.font = `700 ${Math.round(height * 0.34)}px "Baloo Tamma 2", "Noto Sans Kannada", sans-serif`;
    ctx.fillText(title, width / 2, height * 0.42);

    ctx.fillStyle = subColor;
    ctx.font = `600 ${Math.round(height * 0.2)}px "Noto Sans Kannada", "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(subtitle, width / 2, height * 0.76);
    tex.needsUpdate = true;
  };

  draw();
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    document.fonts.ready.then(draw).catch(() => {});
  }
  return tex;
}

/**
 * Builds the grand Kolar District Welcome Arch (shown ONLY during the opening intro,
 * then smoothly faded out and hidden so 0% of the viewport is blocked afterward).
 */
function buildKolarDistrictGateway(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[],
  extraMats: THREE.Material[],
  extraTex: THREE.Texture[]
): {
  group: THREE.Group;
  setOpacity: (alpha: number) => void;
} {
  const group = new THREE.Group();
  // Positioned along the opening camera approach corridor
  group.position.set(-6, 0, 44);
  group.rotation.y = 0.14;
  scene.add(group);

  const fadeMats: THREE.Material[] = [];
  const registerFade = <T extends THREE.Material>(m: T): T => {
    m.transparent = true;
    m.opacity = 1;
    fadeMats.push(m);
    extraMats.push(m);
    return m;
  };

  const pillarStoneMat = registerFade(mats.granite.clone());
  const steelMat = registerFade(
    new THREE.MeshStandardMaterial({
      color: 0x1e2c3a,
      roughness: 0.45,
      metalness: 0.6,
    })
  );
  const goldTrimMat = registerFade(
    new THREE.MeshStandardMaterial({
      color: 0xd9a438,
      roughness: 0.35,
      metalness: 0.75,
    })
  );

  // Twin monumental stone-clad highway gateway piers supporting the arch cleanly from below
  const pierGeo = new THREE.BoxGeometry(1.95, 8.2, 1.95);
  const pierCapGeo = new THREE.BoxGeometry(2.5, 0.65, 2.5);
  geos.push(pierGeo, pierCapGeo);

  [-12.2, 12.2].forEach((px) => {
    const pier = new THREE.Mesh(pierGeo, pillarStoneMat);
    pier.position.set(px, 4.1, -0.15);
    pier.castShadow = true;
    group.add(pier);

    const cap = new THREE.Mesh(pierCapGeo, goldTrimMat);
    cap.position.set(px, 8.35, -0.15);
    group.add(cap);
  });

  // Main Arch Sign Fascia mounted cleanly atop the piers (zero text overlap!)
  const signTex = createSignCanvasTexture(
    'KOLAR DISTRICT',
    'ಕೋಲಾರ ಜಿಲ್ಲೆ  ·  WELCOME',
    '#0d3b66',
    '#f4b942',
    '#ffffff',
    '#fde68a',
    1280,
    280
  );
  extraTex.push(signTex);

  const signFaceMat = registerFade(
    new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.42,
      metalness: 0.12,
    })
  );

  const frameGeo = new THREE.BoxGeometry(27.2, 5.8, 0.75);
  const faceGeo = new THREE.PlaneGeometry(26.2, 5.2);
  geos.push(frameGeo, faceGeo);

  const frame = new THREE.Mesh(frameGeo, steelMat);
  frame.position.set(0, 11.45, 0);
  frame.castShadow = true;
  group.add(frame);

  const frontFace = new THREE.Mesh(faceGeo, signFaceMat);
  frontFace.position.set(0, 11.45, 0.4);
  group.add(frontFace);

  const backFace = new THREE.Mesh(faceGeo, signFaceMat);
  backFace.position.set(0, 11.45, -0.4);
  backFace.rotation.y = Math.PI;
  group.add(backFace);

  // Subtle decorative gold crest on top
  const crestGeo = new THREE.BoxGeometry(11, 0.55, 0.85);
  geos.push(crestGeo);
  const crest = new THREE.Mesh(crestGeo, goldTrimMat);
  crest.position.set(0, 14.6, 0);
  group.add(crest);

  return {
    group,
    setOpacity: (alpha: number) => {
      const clamped = Math.max(0, Math.min(1, alpha));
      group.visible = clamped > 0.015;
      for (const m of fadeMats) {
        m.opacity = clamped;
        m.depthWrite = clamped > 0.85;
      }
    },
  };
}

/**
 * Builds the realistic Chinnapura Halli Santhe General Store with Mangalore tile roof,
 * teak pillars, stocked shelves, burlap sacks, warm tungsten light, and mango-leaf torana.
 */
function buildHalliSantheStore(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[],
  extraMats: THREE.Material[],
  extraTex: THREE.Texture[]
): {
  storeCrates: THREE.Mesh[];
  toranaLeaves: THREE.Mesh[];
} {
  const sx = -4;
  const sz = -6.5;
  const root = new THREE.Group();
  root.position.set(sx, 0, sz);
  scene.add(root);

  // Granite raised veranda plinth + front stone steps
  const plinthGeo = new THREE.BoxGeometry(12.2, 0.55, 7.6);
  const stepGeo = new THREE.BoxGeometry(5.6, 0.25, 0.9);
  geos.push(plinthGeo, stepGeo);
  const plinth = new THREE.Mesh(plinthGeo, mats.granite);
  plinth.position.set(0, 0.27, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  root.add(plinth);

  const step = new THREE.Mesh(stepGeo, mats.granite);
  step.position.set(-0.5, 0.12, 4.1);
  step.receiveShadow = true;
  root.add(step);

  // Lime-washed back & side walls
  const backWallGeo = new THREE.BoxGeometry(11.6, 4.1, 0.45);
  const sideWallGeo = new THREE.BoxGeometry(0.45, 4.1, 6.8);
  geos.push(backWallGeo, sideWallGeo);

  const backWall = new THREE.Mesh(backWallGeo, mats.limePlasterWarm);
  backWall.position.set(0, 2.55, -3.35);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  root.add(backWall);

  [-5.6, 5.6].forEach((wx) => {
    const sw = new THREE.Mesh(sideWallGeo, mats.limePlasterOchre);
    sw.position.set(wx, 2.55, -0.15);
    sw.castShadow = true;
    sw.receiveShadow = true;
    root.add(sw);
  });

  // Carved Teak Veranda Columns
  const colGeo = new THREE.CylinderGeometry(0.16, 0.21, 3.9, 10);
  geos.push(colGeo);
  [-5.35, -1.9, 1.9, 5.35].forEach((px) => {
    const col = new THREE.Mesh(colGeo, mats.teakWood);
    col.position.set(px, 2.48, 3.25);
    col.castShadow = true;
    root.add(col);
  });

  // Sloped Mangalore Clay Tile Roof with overhanging eaves & wooden rafters
  const roofGeo = new THREE.BoxGeometry(13.8, 0.34, 9.4);
  geos.push(roofGeo);
  const roof = new THREE.Mesh(roofGeo, mats.mangaloreTile);
  roof.position.set(0, 4.72, 0.3);
  roof.rotation.x = 0.14;
  roof.castShadow = true;
  roof.receiveShadow = true;
  root.add(roof);

  // Wooden sales counter
  const counterGeo = new THREE.BoxGeometry(8.6, 1.12, 0.9);
  geos.push(counterGeo);
  const counter = new THREE.Mesh(counterGeo, mats.teakWood);
  counter.position.set(-0.3, 1.1, 1.25);
  counter.castShadow = true;
  counter.receiveShadow = true;
  root.add(counter);

  // Interior shelves stocked with realistic oil tins, grain canisters, spice jars
  const shelfGeo = new THREE.BoxGeometry(10.6, 0.14, 0.65);
  const itemGeo = new THREE.BoxGeometry(0.55, 0.56, 0.42);
  const jarGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.52, 10);
  geos.push(shelfGeo, itemGeo, jarGeo);

  const packPalette = [0xc0392b, 0xd49b27, 0x2e7d32, 0x1e6091, 0xd96b27, 0xeae2d0];
  const packMats = packPalette.map((c) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.48, metalness: 0.18 });
    extraMats.push(m);
    return m;
  });

  const rng = createRng(882);
  for (let row = 0; row < 3; row++) {
    const shelf = new THREE.Mesh(shelfGeo, mats.teakWood);
    shelf.position.set(0, 1.65 + row * 0.92, -2.85);
    root.add(shelf);
    for (let i = 0; i < 10; i++) {
      const m = packMats[Math.floor(rng() * packMats.length)];
      const mesh = new THREE.Mesh(i % 3 === 0 ? jarGeo : itemGeo, m);
      mesh.position.set(-4.6 + i * 1.02, 2.0 + row * 0.92, -2.85);
      root.add(mesh);
    }
  }

  // Burlap Grain & Ragi Sacks stacked on the right floor
  const sackGeo = new THREE.SphereGeometry(0.62, 12, 10);
  geos.push(sackGeo);
  for (let i = 0; i < 5; i++) {
    const sack = new THREE.Mesh(sackGeo, mats.burlap);
    sack.scale.set(1.0, 0.72, 1.15);
    sack.position.set(3.4 + (i % 2) * 1.1, 0.88 + Math.floor(i / 4) * 0.65, -1.6 + Math.floor((i % 4) / 2) * 1.15);
    sack.castShadow = true;
    root.add(sack);
  }

  // Crates delivered into the store by the loader
  const crateGeo = new THREE.BoxGeometry(0.92, 0.76, 0.82);
  geos.push(crateGeo);
  const storeCrates: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const cr = new THREE.Mesh(crateGeo, mats.crateWood);
    cr.position.set(-4.4 + (i % 4) * 1.04, 0.95 + Math.floor(i / 4) * 0.78, -1.7);
    cr.castShadow = true;
    cr.visible = false;
    root.add(cr);
    storeCrates.push(cr);
  }

  // Warm interior tungsten bulb glow inside the shaded store
  const storeGlow = new THREE.PointLight(0xffbe6b, 9, 14, 1.8);
  storeGlow.position.set(0, 3.6, 0.2);
  root.add(storeGlow);

  // Realistic Painted Store Signboard
  const signTex = createSignCanvasTexture(
    'ಹಳ್ಳಿ ಸಂತೆ · HALLI SANTHE',
    'CHINNAPURA VILLAGE COLLECTIVE STORE',
    '#14452f',
    '#e8b23a',
    '#fff8e6',
    '#f6d365',
    1024,
    210
  );
  extraTex.push(signTex);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.55 });
  extraMats.push(signMat);

  const signBackGeo = new THREE.BoxGeometry(7.6, 1.56, 0.16);
  const signPlaneGeo = new THREE.PlaneGeometry(7.4, 1.44);
  geos.push(signBackGeo, signPlaneGeo);

  const signBack = new THREE.Mesh(signBackGeo, mats.teakWood);
  signBack.position.set(0, 3.62, 4.92);
  signBack.castShadow = true;
  root.add(signBack);

  const signFace = new THREE.Mesh(signPlaneGeo, signMat);
  signFace.position.set(0, 3.62, 5.01);
  root.add(signFace);

  // Festive Mango-Leaf Torana Garland across the store eaves
  const leafGeo = new THREE.ConeGeometry(0.14, 0.42, 5);
  leafGeo.rotateZ(Math.PI);
  geos.push(leafGeo);
  const marigoldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 });
  extraMats.push(marigoldMat);
  const toranaLeaves: THREE.Mesh[] = [];
  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    const lx = -5.2 + t * 10.4;
    const sag = Math.sin(t * Math.PI) * 0.35;
    const leaf = new THREE.Mesh(leafGeo, i % 4 === 0 ? marigoldMat : mats.foliageMid);
    leaf.position.set(lx, 3.85 - sag, 3.4);
    root.add(leaf);
    toranaLeaves.push(leaf);
  }

  // Compact Chinnapura Village Milestone Stone beside the store road
  const vSignTex = createSignCanvasTexture(
    'CHINNAPURA',
    'ಚಿನ್ನಾಪುರ ಗ್ರಾಮ · KOLAR',
    '#1b4d3e',
    '#f59e0b',
    '#fff8e7',
    '#fde68a',
    768,
    240
  );
  extraTex.push(vSignTex);
  const vSignMat = new THREE.MeshStandardMaterial({ map: vSignTex, roughness: 0.6 });
  extraMats.push(vSignMat);

  const vBoard = new THREE.Group();
  vBoard.position.set(7.2, 0, -4.6);
  vBoard.rotation.y = -0.26;
  const vbPostGeo = new THREE.CylinderGeometry(0.1, 0.12, 3.1, 8);
  const vbFrameGeo = new THREE.BoxGeometry(4.4, 1.45, 0.18);
  const vbFaceGeo = new THREE.PlaneGeometry(4.2, 1.32);
  geos.push(vbPostGeo, vbFrameGeo, vbFaceGeo);

  [-1.7, 1.7].forEach((px) => {
    const p = new THREE.Mesh(vbPostGeo, mats.granite);
    p.position.set(px, 1.55, 0);
    p.castShadow = true;
    vBoard.add(p);
  });
  const vbFrame = new THREE.Mesh(vbFrameGeo, mats.teakWood);
  vbFrame.position.set(0, 2.5, 0);
  vbFrame.castShadow = true;
  vBoard.add(vbFrame);
  const vbFace = new THREE.Mesh(vbFaceGeo, vSignMat);
  vbFace.position.set(0, 2.5, 0.1);
  vBoard.add(vbFace);
  scene.add(vBoard);

  return { storeCrates, toranaLeaves };
}

/**
 * Builds a realistic Indian rural goods mini-truck / delivery tempo with glass cab,
 * headlights, wooden cargo rails, spinning rubber wheels with rims, and crates/sacks.
 */
function buildDeliveryTempo(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[],
  extraMats: THREE.Material[]
): {
  truck: THREE.Group;
  wheels: THREE.Group[];
  crates: THREE.Mesh[];
} {
  const truck = new THREE.Group();
  scene.add(truck);

  const cabPaint = new THREE.MeshStandardMaterial({
    color: 0xa63429,
    roughness: 0.36,
    metalness: 0.25,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x2a3642,
    roughness: 0.55,
    metalness: 0.5,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x99b8cc,
    roughness: 0.08,
    metalness: 0.15,
    reflectivity: 0.9,
    clearcoat: 1.0,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1f1f21, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8bec4, roughness: 0.35, metalness: 0.78 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffd56b,
    emissiveIntensity: 1.4,
  });
  extraMats.push(cabPaint, chassisMat, glassMat, tireMat, rimMat, headlightMat);

  const addBox = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    geos.push(g);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    truck.add(m);
    return m;
  };

  // Steel chassis & cargo deck
  addBox(5.6, 0.34, 2.55, chassisMat, 0.1, 0.98, 0);
  // Wooden side rails on cargo bed
  addBox(4.4, 0.72, 0.14, mats.teakWood, 0.65, 1.5, 1.2);
  addBox(4.4, 0.72, 0.14, mats.teakWood, 0.65, 1.5, -1.2);
  addBox(0.14, 0.72, 2.5, mats.teakWood, 2.8, 1.5, 0);

  // Tempo Cab + Sculpted Hood + Windshield
  addBox(2.05, 1.85, 2.38, cabPaint, -2.75, 1.88, 0);
  addBox(0.92, 1.0, 2.26, cabPaint, -4.12, 1.42, 0);
  addBox(0.14, 0.85, 2.02, glassMat, -3.79, 2.22, 0);
  // Side windows
  addBox(1.0, 0.76, 2.42, glassMat, -2.75, 2.24, 0);
  // Bumper & Chrome Grille
  addBox(0.28, 0.32, 2.48, chassisMat, -4.64, 0.96, 0);
  addBox(0.08, 0.48, 1.35, rimMat, -4.59, 1.48, 0);

  // Headlights
  const hlGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.1, 10);
  hlGeo.rotateZ(Math.PI / 2);
  geos.push(hlGeo);
  [-0.86, 0.86].forEach((hz) => {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(-4.6, 1.44, hz);
    truck.add(hl);
  });

  // Wheels with rims
  const tireGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.36, 16);
  tireGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.39, 12);
  hubGeo.rotateX(Math.PI / 2);
  geos.push(tireGeo, hubGeo);

  const wheels: THREE.Group[] = [];
  [
    [-3.35, 1.24],
    [-3.35, -1.24],
    [1.65, 1.24],
    [1.65, -1.24],
  ].forEach(([wx, wz]) => {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const hub = new THREE.Mesh(hubGeo, rimMat);
    wg.add(tire, hub);
    wg.position.set(wx, 0.56, wz);
    truck.add(wg);
    wheels.push(wg);
  });

  // Cargo crates & burlap sacks
  const crateGeo = new THREE.BoxGeometry(1.04, 0.82, 0.95);
  geos.push(crateGeo);
  const crates: THREE.Mesh[] = [];
  for (let ix = 0; ix < 3; ix++) {
    for (let iz = 0; iz < 2; iz++) {
      for (let iy = 0; iy < 2; iy++) {
        const cr = new THREE.Mesh(crateGeo, mats.crateWood);
        cr.position.set(-0.65 + ix * 1.22, 1.56 + iy * 0.84, -0.54 + iz * 1.08);
        cr.castShadow = true;
        truck.add(cr);
        crates.push(cr);
      }
    }
  }

  const sackGeo = new THREE.SphereGeometry(0.58, 10, 8);
  geos.push(sackGeo);
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(sackGeo, mats.burlap);
    s.scale.set(1.15, 0.62, 0.95);
    s.position.set(-0.3 + i * 1.1, 3.16, i % 2 === 0 ? 0.35 : -0.35);
    s.castShadow = true;
    truck.add(s);
  }

  truck.position.set(58, 0, 7.4);
  return { truck, wheels, crates };
}

/**
 * Builds a naturally proportioned rural villager with smooth articulated limbs,
 * authentic Karnataka textiles (sarees, kurtas, dhotis), and carrying states.
 */
function createVillager(
  scene: THREE.Scene,
  rng: () => number,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[],
  extraMats: THREE.Material[],
  opts: {
    saree?: boolean;
    longKurta?: boolean;
    shirtHex?: number;
    sareeHex?: number;
    turbanHex?: number;
  } = {}
): PersonAgent {
  const skinPalette = [0x9e6b47, 0x8a5837, 0xb27b52, 0x7b4c2e, 0xa8714a];
  const shirtPalette = [0x9e2a2b, 0x264653, 0x2a6f4d, 0x6d3b6e, 0xc97324, 0x1d5b79, 0x8f2d56, 0xd4a038];
  const pantPalette = [0x3d3834, 0x2b3648, 0x574636, 0xdfd7c7];

  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const makeMat = (hex: number, rough = 0.85) => {
    const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough });
    extraMats.push(m);
    return m;
  };

  const skinMat = makeMat(pick(skinPalette), 0.76);
  const shirtMat = makeMat(opts.shirtHex ?? pick(shirtPalette), 0.88);
  const pantMat = makeMat(pick(pantPalette), 0.9);
  const hairMat = makeMat(opts.turbanHex ?? 0x1b1817, 0.88);

  const group = new THREE.Group();
  const legGeo = new THREE.CapsuleGeometry(0.085, 0.68, 5, 8);
  const torsoGeo = new THREE.CylinderGeometry(0.24, 0.21, opts.longKurta ? 0.95 : 0.72, 12);
  const armGeo = new THREE.CapsuleGeometry(0.062, 0.48, 4, 8);
  const handGeo = new THREE.SphereGeometry(0.068, 7, 6);
  const headGeo = new THREE.SphereGeometry(0.185, 12, 10);
  const hairGeo = new THREE.SphereGeometry(0.198, 12, 8, 0, Math.PI * 2, 0, opts.turbanHex ? 1.15 : 1.55);
  const loadGeo = new THREE.BoxGeometry(0.56, 0.38, 0.48);
  geos.push(legGeo, torsoGeo, armGeo, handGeo, headGeo, hairGeo, loadGeo);

  const makeLeg = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.88, 0);
    const mesh = new THREE.Mesh(legGeo, pantMat);
    mesh.position.y = -0.44;
    mesh.castShadow = true;
    pivot.add(mesh);
    group.add(pivot);
    return pivot;
  };
  const legL = makeLeg(-0.14);
  const legR = makeLeg(0.14);

  const body = new THREE.Group();
  group.add(body);

  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.y = opts.longKurta ? 1.08 : 1.26;
  torso.castShadow = true;
  body.add(torso);

  if (opts.saree) {
    const sareeMat = makeMat(opts.sareeHex ?? pick([0x8b2635, 0x1b6b63, 0xa85524, 0x6a2c70]), 0.84);
    const drapeGeo = new THREE.CylinderGeometry(0.24, 0.42, 0.92, 14);
    geos.push(drapeGeo);
    const drape = new THREE.Mesh(drapeGeo, sareeMat);
    drape.position.y = 0.56;
    drape.castShadow = true;
    group.add(drape);

    // Pallu sash over shoulder
    const palluGeo = new THREE.BoxGeometry(0.16, 0.72, 0.34);
    geos.push(palluGeo);
    const pallu = new THREE.Mesh(palluGeo, sareeMat);
    pallu.position.set(-0.14, 1.3, 0);
    pallu.rotation.z = -0.32;
    body.add(pallu);
  }

  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.82;
  head.castShadow = true;
  body.add(head);

  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.position.y = 1.85;
  body.add(hair);

  const makeArm = (x: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 1.56, 0);
    const sleeve = new THREE.Mesh(armGeo, shirtMat);
    sleeve.position.y = -0.26;
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.y = -0.56;
    pivot.add(sleeve, hand);
    body.add(pivot);
    return pivot;
  };
  const armL = makeArm(-0.31);
  const armR = makeArm(0.31);

  const loadMesh = new THREE.Mesh(loadGeo, rng() > 0.4 ? mats.burlap : mats.crateWood);
  loadMesh.castShadow = true;
  loadMesh.visible = false;
  group.add(loadMesh);

  group.scale.setScalar(1.26);
  scene.add(group);

  return {
    group,
    body,
    legL,
    legR,
    armL,
    armR,
    loadMesh,
    phase: rng() * Math.PI * 2,
    carry: null,
    timer: 0,
    pathProgress: 0,
    dir: 1,
  };
}

function poseVillager(p: PersonAgent, walking: number, t: number): void {
  const swing = Math.sin(t * 7.8 + p.phase) * 0.65 * walking;
  p.legL.rotation.x = swing;
  p.legR.rotation.x = -swing;
  p.armL.rotation.z = 0.08;
  p.armR.rotation.z = -0.08;
  p.body.rotation.x = 0;
  p.loadMesh.visible = false;

  if (p.carry === 'head') {
    p.armL.rotation.x = -2.65;
    p.armR.rotation.x = -2.65;
    p.armL.rotation.z = 0.28;
    p.armR.rotation.z = -0.28;
    p.loadMesh.position.set(0, 2.24, 0);
    p.loadMesh.visible = true;
  } else if (p.carry === 'back') {
    p.armL.rotation.x = -swing * 0.55;
    p.armR.rotation.x = swing * 0.55;
    p.loadMesh.position.set(0, 1.32, -0.34);
    p.loadMesh.visible = true;
    p.body.rotation.x = 0.16;
  } else if (p.carry === 'crate') {
    p.armL.rotation.x = -1.3;
    p.armR.rotation.x = -1.3;
    p.armL.rotation.z = 0;
    p.armR.rotation.z = 0;
    p.loadMesh.position.set(0, 1.2, 0.45);
    p.loadMesh.visible = true;
  } else if (p.carry === 'give') {
    p.armR.rotation.x = -1.3 + Math.sin(t * 5.2) * 0.12;
    p.armL.rotation.x = -0.25;
  } else if (p.carry === 'reach') {
    p.armR.rotation.x = -1.2;
    p.armL.rotation.x = -0.1;
  } else {
    p.armL.rotation.x = -swing * 0.72;
    p.armR.rotation.x = swing * 0.72;
  }

  p.body.position.y = Math.abs(Math.sin(t * 7.8 + p.phase)) * 0.045 * walking + Math.sin(t * 1.6 + p.phase) * 0.01;
}

function faceDir(p: PersonAgent, dx: number, dz: number, dt: number): void {
  if (dx * dx + dz * dz < 1e-6) return;
  const delta = Math.atan2(dx, dz) - p.group.rotation.y;
  const wrapped = Math.atan2(Math.sin(delta), Math.cos(delta));
  p.group.rotation.y += wrapped * Math.min(1, dt * 7);
}

function moveToward(p: PersonAgent, tx: number, tz: number, speed: number, dt: number): number {
  const dx = tx - p.group.position.x;
  const dz = tz - p.group.position.z;
  const dist = Math.hypot(dx, dz);
  if (dist > 0.05) {
    const step = Math.min(dist, speed * dt);
    p.group.position.x += (dx / dist) * step;
    p.group.position.z += (dz / dist) * step;
    faceDir(p, dx, dz, dt);
  }
  p.group.position.y = getTerrainHeight(p.group.position.x, p.group.position.z);
  return dist;
}

export function buildChinnapura(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  hillPath: THREE.CatmullRomCurve3,
  hillPathLength: number
): ChinnapuraRig {
  const rng = createRng(2026);
  const geos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const extraTex: THREE.Texture[] = [];

  // 1. Disappearing Kolar District Welcome Arch (intro-only)
  const kolarGateway = buildKolarDistrictGateway(scene, mats, geos, extraMats, extraTex);

  // 2. Halli Santhe Store + Milestone Sign
  const { storeCrates, toranaLeaves } = buildHalliSantheStore(scene, mats, geos, extraMats, extraTex);

  // 3. Chinnapura Hillside Village Cottages (avoiding footpath)
  const pathSamples = hillPath.getPoints(90);
  const placedHouses: Array<[number, number]> = [];
  const wallMats = [mats.limePlasterWarm, mats.limePlasterOchre, mats.limePlasterTerracotta];
  for (let attempt = 0; attempt < 110 && placedHouses.length < 15; attempt++) {
    const hx = -32 + rng() * 58;
    const hz = -15 - rng() * 35;
    let valid = true;
    for (const pt of pathSamples) {
      if (Math.hypot(pt.x - hx, pt.z - hz) < 6.4) {
        valid = false;
        break;
      }
    }
    for (const [ox, oz] of placedHouses) {
      if (Math.hypot(ox - hx, oz - hz) < 9.5) {
        valid = false;
        break;
      }
    }
    if (valid) {
      placedHouses.push([hx, hz]);
      scene.add(
        buildKarnatakaHouse(
          hx,
          hz,
          4.4 + rng() * 2.1,
          3.8 + rng() * 1.6,
          2.7 + rng() * 0.9,
          (rng() - 0.5) * 0.4,
          wallMats[placedHouses.length % wallMats.length],
          placedHouses.length % 2 === 0 ? mats.mangaloreTile : mats.mangaloreTileDark,
          mats,
          geos
        )
      );
    }
  }

  // 4. Delivery Goods Tempo
  const { truck, wheels, crates: truckCrates } = buildDeliveryTempo(scene, mats, geos, extraMats);
  const stopX = 4.5;

  // 5. Villager Queue curving toward Halli Santhe Store
  const queueCurve = new THREE.CatmullRomCurve3(
    [
      [-5.2, -2.5],
      [-8.8, -0.8],
      [-13.2, 1.0],
      [-18.0, 2.2],
      [-22.8, 0.8],
      [-27.5, -1.0],
      [-33.0, 0.8],
      [-39.0, 1.8],
    ].map(([qx, qz]) => new THREE.Vector3(qx, getTerrainHeight(qx, qz), qz))
  );
  const queueLen = queueCurve.getLength();
  const slotU = (slot: number) => Math.min(1, (slot * 4.2) / queueLen);

  const queue: PersonAgent[] = [];
  for (let i = 0; i < 8; i++) {
    const p = createVillager(scene, rng, mats, geos, extraMats, { saree: i % 2 === 1 });
    p.group.position.copy(queueCurve.getPointAt(slotU(i)));
    p.slot = i;
    p.state = 'q';
    queue.push(p);
  }

  // Shopkeeper behind counter & Loader unloading truck
  const shopkeeper = createVillager(scene, rng, mats, geos, extraMats, {
    longKurta: true,
    shirtHex: 0x255939,
    turbanHex: 0xf4efe4,
  });
  shopkeeper.group.position.set(-5.2, 0.55, -6.2);

  const loader = createVillager(scene, rng, mats, geos, extraMats, {
    longKurta: true,
    shirtHex: 0xeae1cc,
    turbanHex: 0xf4efe4,
  });
  loader.group.position.set(1.2, 0, -2.2);

  // Hillside walkers
  const hillWalkers: PersonAgent[] = [0, 1].map((idx) => {
    const p = createVillager(scene, rng, mats, geos, extraMats, { saree: idx === 0 });
    p.pathProgress = idx === 0 ? 0.34 : 0.68;
    p.dir = idx === 0 ? 1 : -1;
    p.carry = idx === 0 ? 'head' : 'back';
    return p;
  });

  // Two villagers conversing near the roadside palm
  const chatA = createVillager(scene, rng, mats, geos, extraMats, { saree: true, sareeHex: 0xb03052 });
  const chatB = createVillager(scene, rng, mats, geos, extraMats, { longKurta: true, shirtHex: 0x2a6f4d });
  chatA.group.position.set(14.5, getTerrainHeight(14.5, 11.4), 11.4);
  chatB.group.position.set(16.1, getTerrainHeight(16.1, 10.9), 10.9);
  chatA.group.rotation.y = 1.8;
  chatB.group.rotation.y = -1.35;

  let truckPhase: 'in' | 'unload' | 'out' | 'gap' = 'in';
  let loaderSub: 'toTruck' | 'toStore' = 'toTruck';
  let crateIdx = 0;
  let gapTimer = 0;

  const step = (dt: number, elapsed: number) => {
    // Sway mango-leaf torana softly
    toranaLeaves.forEach((leaf, idx) => {
      leaf.rotation.z = Math.PI + Math.sin(elapsed * 2.6 + idx * 0.5) * 0.14;
    });

    // Update queue villagers
    let someoneReceiving = false;
    for (const p of queue) {
      if (p.state === 'q') {
        const target = queueCurve.getPointAt(slotU(p.slot ?? 0));
        const dist = moveToward(p, target.x, target.z, 3.0, dt);
        const walking = dist > 0.16 ? 1 : 0;
        p.carry = null;
        if (!walking) {
          if ((p.slot ?? 0) > 0) {
            const ahead = queueCurve.getPointAt(slotU((p.slot ?? 1) - 1));
            faceDir(p, ahead.x - p.group.position.x, ahead.z - p.group.position.z, dt);
          } else {
            faceDir(p, 0, -1, dt);
          }
        }
        poseVillager(p, walking, elapsed);
        if (p.slot === 0 && !walking) {
          p.timer += dt;
          if (p.timer > 2.2) {
            p.state = 'r';
            p.timer = 0;
          }
        }
      } else if (p.state === 'r') {
        faceDir(p, 0, -1, dt);
        p.timer += dt;
        p.carry = p.timer < 1.35 ? 'reach' : 'head';
        if (p.timer < 1.35) someoneReceiving = true;
        poseVillager(p, 0, elapsed);
        if (p.timer > 2.5) {
          p.state = 'l';
          p.pathProgress = 0;
          for (const other of queue) {
            if (other.state === 'q' && other.slot !== undefined) {
              other.slot = Math.max(0, other.slot - 1);
            }
          }
        }
      } else if (p.state === 'l') {
        p.pathProgress += (2.8 * dt) / hillPathLength;
        const u = Math.min(1, p.pathProgress / 0.45);
        const pt = hillPath.getPointAt(u);
        const tg = hillPath.getTangentAt(u);
        p.group.position.copy(pt);
        faceDir(p, tg.x, tg.z, dt);
        p.carry = 'head';
        poseVillager(p, 1, elapsed);
        if (p.pathProgress >= 0.45) {
          p.group.visible = false;
          p.state = 'a';
          p.timer = 0.6 + rng();
        }
      } else {
        p.timer -= dt;
        if (p.timer <= 0) {
          p.slot = queue.filter((o) => o.state === 'q').length;
          p.group.visible = true;
          p.state = 'q';
          p.carry = null;
          p.group.position.copy(queueCurve.getPointAt(1));
          p.group.rotation.y = Math.PI / 2;
        }
      }
    }

    // Shopkeeper
    shopkeeper.carry = someoneReceiving ? 'give' : null;
    poseVillager(shopkeeper, 0, elapsed);

    // Hillside walkers
    for (const hw of hillWalkers) {
      if (hw.timer > 0) {
        hw.timer -= dt;
        poseVillager(hw, 0, elapsed);
        continue;
      }
      hw.pathProgress += (hw.dir * 1.9 * dt) / hillPathLength;
      if (hw.pathProgress > 1 || hw.pathProgress < 0) {
        hw.pathProgress = Math.max(0, Math.min(1, hw.pathProgress));
        hw.dir *= -1;
        hw.timer = 1.2;
      }
      const pt = hillPath.getPointAt(hw.pathProgress);
      const tg = hillPath.getTangentAt(hw.pathProgress);
      hw.group.position.copy(pt);
      faceDir(hw, tg.x * hw.dir, tg.z * hw.dir, dt);
      poseVillager(hw, 1, elapsed);
    }

    // Conversing villagers
    poseVillager(chatA, 0, elapsed);
    poseVillager(chatB, 0, elapsed);
    chatA.armR.rotation.x = -0.95 + Math.sin(elapsed * 3.1) * 0.28;

    // Delivery Tempo & Loader loop
    if (truckPhase === 'in') {
      const dx = truck.position.x - stopX;
      const spd = Math.max(1.2, Math.min(10.5, dx * 0.85));
      truck.position.x -= spd * dt;
      wheels.forEach((w) => {
        w.rotation.z += (spd * dt) / 0.56;
      });
      if (dx < 0.08) {
        truck.position.x = stopX;
        truckPhase = 'unload';
        loaderSub = 'toTruck';
      }
      poseVillager(loader, 0, elapsed);
    } else if (truckPhase === 'unload') {
      loader.carry = loaderSub === 'toStore' ? 'crate' : null;
      if (loaderSub === 'toTruck') {
        if (moveToward(loader, 6.2, 4.9, 2.5, dt) < 0.22) {
          if (truckCrates[crateIdx]) truckCrates[crateIdx].visible = false;
          loaderSub = 'toStore';
        }
        poseVillager(loader, 1, elapsed);
      } else {
        if (moveToward(loader, 0.2, -2.5, 2.3, dt) < 0.22) {
          if (storeCrates[crateIdx]) storeCrates[crateIdx].visible = true;
          crateIdx += 1;
          loaderSub = 'toTruck';
          if (crateIdx >= 8) {
            truckPhase = 'out';
          }
        }
        poseVillager(loader, 1, elapsed);
      }
    } else if (truckPhase === 'out') {
      loader.carry = null;
      moveToward(loader, 1.4, -2.6, 2.0, dt);
      poseVillager(loader, 0, elapsed);
      const spd = 2.8 + (truck.position.x - stopX) * 0.45;
      truck.position.x += spd * dt;
      wheels.forEach((w) => {
        w.rotation.z -= (spd * dt) / 0.56;
      });
      if (truck.position.x > 64) {
        truckPhase = 'gap';
        gapTimer = 3.5;
      }
    } else {
      gapTimer -= dt;
      poseVillager(loader, 0, elapsed);
      if (gapTimer <= 0) {
        truckCrates.forEach((c) => {
          c.visible = true;
        });
        storeCrates.forEach((c) => {
          c.visible = false;
        });
        crateIdx = 0;
        truck.position.x = 64;
        truckPhase = 'in';
      }
    }
  };

  // Pre-warm animation so Chinnapura is already lively on frame 1
  for (let i = 0; i < 36; i++) {
    step(0.25, i * 0.25);
  }

  return {
    setKolarBoardOpacity: kolarGateway.setOpacity,
    isKolarBoardVisible: () => kolarGateway.group.visible,
    step,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
      extraTex.forEach((t) => t.dispose());
    },
  };
}
