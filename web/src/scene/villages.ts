import * as THREE from 'three';
import { createRng, getTerrainHeight } from './math';
import { createBoulderGeometry } from './terrain';
import type { MaterialLibrary } from './textures';

export interface VillagesRig {
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

/**
 * Reusable realistic rural Karnataka house: stone plinth, lime-washed walls,
 * overhanging Mangalore tiled hip roof, wooden door & shuttered windows.
 */
export function buildKarnatakaHouse(
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  rotY: number,
  wallMat: THREE.Material,
  roofMat: THREE.Material,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[]
): THREE.Group {
  const y = getTerrainHeight(x, z);
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;

  // Deep granite foundation plinth (extends below ground so slopes never expose gaps)
  const plinthGeo = new THREE.BoxGeometry(w + 0.7, 2.8, d + 0.7);
  geos.push(plinthGeo);
  const plinth = new THREE.Mesh(plinthGeo, mats.granite);
  plinth.position.y = -0.95;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Main lime-washed plaster body
  const bodyGeo = new THREE.BoxGeometry(w, h, d);
  geos.push(bodyGeo);
  const body = new THREE.Mesh(bodyGeo, wallMat);
  body.position.y = 0.45 + h * 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Overhanging Mangalore clay-tile hipped roof
  const maxSpan = Math.max(w, d);
  const roofH = h * 0.54;
  const roofGeo = new THREE.ConeGeometry(maxSpan * 0.82, roofH, 4);
  roofGeo.rotateY(Math.PI / 4);
  geos.push(roofGeo);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.scale.set((w / maxSpan) * 1.14, 1, (d / maxSpan) * 1.14);
  roof.position.y = 0.45 + h + roofH * 0.46;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  // Teak door frame & recessed timber door
  const doorGeo = new THREE.BoxGeometry(0.95, 1.75, 0.14);
  geos.push(doorGeo);
  const door = new THREE.Mesh(doorGeo, mats.teakWood);
  door.position.set(-w * 0.2, 0.45 + 0.88, d * 0.5 + 0.03);
  group.add(door);

  // Shuttered timber window
  const winGeo = new THREE.BoxGeometry(0.85, 0.8, 0.12);
  geos.push(winGeo);
  const win = new THREE.Mesh(winGeo, mats.teakWood);
  win.position.set(w * 0.24, 0.45 + h * 0.56, d * 0.5 + 0.03);
  group.add(win);

  return group;
}

/**
 * Helper to create a stepped Dravidian temple Vimana / Shikara tower.
 */
function buildDravidianShikara(
  baseSize: number,
  tiers: number,
  tierHeight: number,
  stoneMat: THREE.Material,
  brassMat: THREE.Material,
  geos: THREE.BufferGeometry[]
): THREE.Group {
  const g = new THREE.Group();
  let curY = 0;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const sz = baseSize * (1 - t * 0.62);
    const boxGeo = new THREE.BoxGeometry(sz, tierHeight, sz);
    geos.push(boxGeo);
    const tier = new THREE.Mesh(boxGeo, stoneMat);
    tier.position.y = curY + tierHeight * 0.5;
    tier.castShadow = true;
    tier.receiveShadow = true;
    g.add(tier);

    // Ornamental stone cornice molding
    const corniceGeo = new THREE.BoxGeometry(sz + 0.26, 0.14, sz + 0.26);
    geos.push(corniceGeo);
    const cornice = new THREE.Mesh(corniceGeo, stoneMat);
    cornice.position.y = curY + tierHeight;
    g.add(cornice);
    curY += tierHeight + 0.06;
  }

  // Octagonal domed crown (Stupi) + Brass Kalasha finial
  const domeGeo = new THREE.SphereGeometry(baseSize * 0.26, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.65);
  geos.push(domeGeo);
  const dome = new THREE.Mesh(domeGeo, stoneMat);
  dome.position.y = curY + 0.1;
  dome.castShadow = true;
  g.add(dome);

  const kalashaGeo = new THREE.ConeGeometry(0.18, 0.72, 8);
  geos.push(kalashaGeo);
  const kalasha = new THREE.Mesh(kalashaGeo, brassMat);
  kalasha.position.y = curY + baseSize * 0.26 + 0.36;
  g.add(kalasha);

  return g;
}

/**
 * Creates a painted canvas texture for the towering Kotilingeshwara Shivalinga
 * featuring sacred horizontal Tripundra vibhuti bands and vermilion tilak.
 */
function createShivalingaTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f3eee2';
    ctx.fillRect(0, 0, 256, 512);

    // Subtle limestone shading
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, 'rgba(255,252,245,0.2)');
    grad.addColorStop(0.7, 'rgba(218,208,188,0.16)');
    grad.addColorStop(1, 'rgba(175,160,136,0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);

    // Sacred Tripundra (three golden-ochre/white bands on front face)
    const cx = 128;
    const cy = 175;
    ctx.fillStyle = '#d4a33b';
    ctx.fillRect(cx - 42, cy - 22, 84, 7);
    ctx.fillRect(cx - 46, cy - 6, 92, 7);
    ctx.fillRect(cx - 42, cy + 10, 84, 7);

    // Central kumkum vermilion tilak
    ctx.fillStyle = '#c62828';
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 11, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 1. KAMMASANDRA (Bangarapet taluk):
 * Kotilingeshwara Temple — Towering monumental Shivalinga, seated Nandi pavilion,
 * 1,200+ instanced smaller Shivalingas across the courtyard, temple gopuram & village houses.
 */
function buildKammasandra(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[],
  extraMats: THREE.Material[],
  extraTex: THREE.Texture[]
): void {
  const cx = -66;
  const cz = -38;
  const cy = getTerrainHeight(cx, cz);
  const root = new THREE.Group();
  root.position.set(cx, cy, cz);
  scene.add(root);

  // Expansive granite courtyard floor
  const courtGeo = new THREE.BoxGeometry(34, 0.5, 32);
  geos.push(courtGeo);
  const court = new THREE.Mesh(courtGeo, mats.templeStone);
  court.position.y = 0.15;
  court.receiveShadow = true;
  root.add(court);

  // Raised stepped pedestal for the monumental Kotilingeshwara Shivalinga
  const step1Geo = new THREE.BoxGeometry(10.5, 1.0, 10.5);
  const step2Geo = new THREE.BoxGeometry(8.2, 0.9, 8.2);
  geos.push(step1Geo, step2Geo);
  const step1 = new THREE.Mesh(step1Geo, mats.granite);
  step1.position.set(0, 0.9, -2.5);
  step1.castShadow = true;
  step1.receiveShadow = true;
  root.add(step1);

  const step2 = new THREE.Mesh(step2Geo, mats.templeStone);
  step2.position.set(0, 1.85, -2.5);
  step2.castShadow = true;
  step2.receiveShadow = true;
  root.add(step2);

  // Sculpted Yonipeetha base
  const yoniGeo = new THREE.CylinderGeometry(3.5, 4.1, 1.8, 24);
  geos.push(yoniGeo);
  const yoni = new THREE.Mesh(yoniGeo, mats.shivalingaWhite);
  yoni.position.set(0, 3.2, -2.5);
  yoni.castShadow = true;
  yoni.receiveShadow = true;
  root.add(yoni);

  const spoutGeo = new THREE.BoxGeometry(1.4, 1.0, 3.6);
  geos.push(spoutGeo);
  const spout = new THREE.Mesh(spoutGeo, mats.shivalingaWhite);
  spout.position.set(2.8, 3.2, -2.5);
  spout.rotation.y = Math.PI / 2;
  spout.castShadow = true;
  root.add(spout);

  // Monumental Towering Shivalinga (~15m tall iconic silhouette!)
  const lingaTex = createShivalingaTexture();
  extraTex.push(lingaTex);
  const lingaMat = new THREE.MeshStandardMaterial({
    map: lingaTex,
    roughness: 0.56,
    metalness: 0.05,
  });
  extraMats.push(lingaMat);

  const shaftGeo = new THREE.CylinderGeometry(2.15, 2.35, 11.2, 28);
  const capGeo = new THREE.SphereGeometry(2.15, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5);
  geos.push(shaftGeo, capGeo);

  const shaft = new THREE.Mesh(shaftGeo, lingaMat);
  shaft.position.set(0, 9.5, -2.5);
  shaft.rotation.y = Math.PI; // Face Tripundra & tilak cleanly toward Nandi & viewer (+Z)
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  root.add(shaft);

  const cap = new THREE.Mesh(capGeo, mats.shivalingaWhite);
  cap.position.set(0, 15.1, -2.5);
  cap.castShadow = true;
  root.add(cap);

  // Ceremonial Brass Trishula beside the great Shivalinga
  const trishulShaftGeo = new THREE.CylinderGeometry(0.08, 0.1, 10.5, 8);
  const trishulProngGeo = new THREE.ConeGeometry(0.11, 1.4, 6);
  const trishulBarGeo = new THREE.BoxGeometry(1.5, 0.14, 0.14);
  geos.push(trishulShaftGeo, trishulProngGeo, trishulBarGeo);
  const trishul = new THREE.Group();
  trishul.position.set(-4.6, 5.8, -1.2);
  trishul.add(new THREE.Mesh(trishulShaftGeo, mats.brass));
  const tBar = new THREE.Mesh(trishulBarGeo, mats.brass);
  tBar.position.y = 4.6;
  trishul.add(tBar);
  [-0.72, 0, 0.72].forEach((px, idx) => {
    const prong = new THREE.Mesh(trishulProngGeo, mats.brass);
    prong.position.set(px, idx === 1 ? 5.55 : 5.3, 0);
    trishul.add(prong);
  });
  root.add(trishul);

  // Monumental Seated Nandi on facing pedestal (south of Shivalinga)
  const nandiBaseGeo = new THREE.BoxGeometry(5.6, 1.4, 4.2);
  geos.push(nandiBaseGeo);
  const nandiBase = new THREE.Mesh(nandiBaseGeo, mats.templeStone);
  nandiBase.position.set(0, 1.1, 7.6);
  nandiBase.castShadow = true;
  nandiBase.receiveShadow = true;
  root.add(nandiBase);

  // Sculpted white Nandi statue
  const nandiGroup = new THREE.Group();
  nandiGroup.position.set(0, 2.2, 7.6);
  const nBodyGeo = new THREE.CapsuleGeometry(0.95, 1.7, 8, 14);
  nBodyGeo.rotateX(Math.PI / 2);
  const nHumpGeo = new THREE.SphereGeometry(0.62, 10, 8);
  const nHeadGeo = new THREE.BoxGeometry(0.82, 0.78, 1.1);
  const nHornGeo = new THREE.ConeGeometry(0.1, 0.65, 6);
  geos.push(nBodyGeo, nHumpGeo, nHeadGeo, nHornGeo);

  const nBody = new THREE.Mesh(nBodyGeo, mats.shivalingaWhite);
  nBody.position.y = 0.5;
  nBody.castShadow = true;
  nandiGroup.add(nBody);

  const nHump = new THREE.Mesh(nHumpGeo, mats.shivalingaWhite);
  nHump.position.set(0, 1.35, -0.55);
  nandiGroup.add(nHump);

  const nHead = new THREE.Mesh(nHeadGeo, mats.shivalingaWhite);
  nHead.position.set(0, 1.25, -1.65);
  nHead.castShadow = true;
  nandiGroup.add(nHead);

  [-0.3, 0.3].forEach((hx) => {
    const horn = new THREE.Mesh(nHornGeo, mats.brass);
    horn.position.set(hx, 1.78, -1.55);
    horn.rotation.z = hx > 0 ? -0.35 : 0.35;
    nandiGroup.add(horn);
  });
  root.add(nandiGroup);

  // Thousands (1,120) of smaller consecrated Shivalingas arranged in neat rows (InstancedMesh!)
  const miniPositions: Array<[number, number, number]> = [];
  for (let gx = -15; gx <= 15; gx += 1.05) {
    for (let gz = -14; gz <= 13; gz += 1.05) {
      // Clear central monumental Shivalinga, Nandi, and central walkway
      if (Math.abs(gx) < 6.5 && gz > -9 && gz < 11.2) continue;
      if (Math.abs(gx) < 2.2 && gz >= 10) continue;
      miniPositions.push([gx, 0.42, gz]);
    }
  }

  const miniBaseGeo = new THREE.CylinderGeometry(0.24, 0.3, 0.24, 7);
  const miniLingaGeo = new THREE.CapsuleGeometry(0.11, 0.26, 4, 7);
  geos.push(miniBaseGeo, miniLingaGeo);

  const instBase = new THREE.InstancedMesh(miniBaseGeo, mats.granite, miniPositions.length);
  const instLinga = new THREE.InstancedMesh(miniLingaGeo, mats.graniteDark, miniPositions.length);
  instBase.receiveShadow = true;
  instLinga.castShadow = true;

  const dummy = new THREE.Object3D();
  miniPositions.forEach(([mx, my, mz], i) => {
    dummy.position.set(mx, my + 0.12, mz);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    instBase.setMatrixAt(i, dummy.matrix);

    dummy.position.set(mx, my + 0.38, mz);
    dummy.updateMatrix();
    instLinga.setMatrixAt(i, dummy.matrix);
  });
  instBase.instanceMatrix.needsUpdate = true;
  instLinga.instanceMatrix.needsUpdate = true;
  root.add(instBase, instLinga);

  // Entrance Temple Gopuram Arch facing Chinnapura road
  const gopuram = new THREE.Group();
  gopuram.position.set(0, 0.4, 15.8);
  const pilGeo = new THREE.BoxGeometry(1.5, 4.6, 1.8);
  geos.push(pilGeo);
  [-2.4, 2.4].forEach((px) => {
    const p = new THREE.Mesh(pilGeo, mats.templeStone);
    p.position.set(px, 2.3, 0);
    p.castShadow = true;
    gopuram.add(p);
  });
  const lintelGeo = new THREE.BoxGeometry(7.2, 1.1, 2.1);
  geos.push(lintelGeo);
  const lintel = new THREE.Mesh(lintelGeo, mats.templeStone);
  lintel.position.set(0, 5.1, 0);
  lintel.castShadow = true;
  gopuram.add(lintel);

  const gShikara = buildDravidianShikara(4.8, 3, 0.95, mats.limePlasterOchre, mats.brass, geos);
  gShikara.position.set(0, 5.65, 0);
  gopuram.add(gShikara);
  root.add(gopuram);

  // Surrounding Kammasandra Village Cottages
  const houseSpecs: Array<[number, number, number, number, number, number]> = [
    [-86, -24, 5.4, 4.4, 3.0, 0.35],
    [-84, -34, 4.8, 4.2, 2.8, 0.1],
    [-85, -45, 5.6, 4.5, 3.1, -0.25],
    [-46, -28, 5.2, 4.2, 2.9, -0.45],
    [-44, -40, 4.9, 4.0, 2.8, -0.15],
    [-55, -56, 5.5, 4.4, 3.0, 0.2],
  ];
  const wallCycle = [mats.limePlasterWarm, mats.limePlasterOchre, mats.limePlasterTerracotta];
  houseSpecs.forEach(([hx, hz, w, d, h, ry], idx) => {
    scene.add(
      buildKarnatakaHouse(
        hx,
        hz,
        w,
        d,
        h,
        ry,
        wallCycle[idx % wallCycle.length],
        idx % 2 === 0 ? mats.mangaloreTile : mats.mangaloreTileDark,
        mats,
        geos
      )
    );
  });
}

/**
 * 2. KURUDUMALE (near Mulbagal):
 * Historic Vijayanagara/Chola granite temple complex enshrining the famous
 * 13.5-foot dark monolithic Ganesha idol bathed in warm temple oil-lamp light.
 */
function buildKurudumale(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[]
): THREE.PointLight {
  const cx = 64;
  const cz = -42;
  const cy = getTerrainHeight(cx, cz);
  const root = new THREE.Group();
  root.position.set(cx, cy, cz);
  root.rotation.y = -0.35; // Gently angled toward Chinnapura & camera
  scene.add(root);

  // Stone Temple Courtyard Plinth
  const plinthGeo = new THREE.BoxGeometry(19, 1.3, 17);
  geos.push(plinthGeo);
  const plinth = new THREE.Mesh(plinthGeo, mats.granite);
  plinth.position.y = 0.45;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  root.add(plinth);

  // Garbhagriha (Sanctum) back & side granite walls (open front so 13.5-ft Ganesha is clearly visible!)
  const backWallGeo = new THREE.BoxGeometry(9.6, 6.4, 0.9);
  const sideWallGeo = new THREE.BoxGeometry(0.9, 6.4, 8.6);
  geos.push(backWallGeo, sideWallGeo);

  const backWall = new THREE.Mesh(backWallGeo, mats.templeStone);
  backWall.position.set(0, 4.3, -4.4);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  root.add(backWall);

  [-4.4, 4.4].forEach((sx) => {
    const sw = new THREE.Mesh(sideWallGeo, mats.templeStone);
    sw.position.set(sx, 4.3, -0.5);
    sw.castShadow = true;
    sw.receiveShadow = true;
    root.add(sw);
  });

  // Carved Vijayanagara Pillared Mandapa front colonnade
  const pillarGeo = new THREE.CylinderGeometry(0.32, 0.38, 6.1, 8);
  const capBoxGeo = new THREE.BoxGeometry(0.95, 0.45, 0.95);
  geos.push(pillarGeo, capBoxGeo);

  const pillarCoords: Array<[number, number]> = [
    [-4.3, 4.2],
    [-2.75, 4.2],
    [2.75, 4.2],
    [4.3, 4.2],
    [-4.3, 7.0],
    [-2.75, 7.0],
    [2.75, 7.0],
    [4.3, 7.0],
  ];
  pillarCoords.forEach(([px, pz]) => {
    const pil = new THREE.Mesh(pillarGeo, mats.templeStone);
    pil.position.set(px, 4.15, pz);
    pil.castShadow = true;
    root.add(pil);
    const cap = new THREE.Mesh(capBoxGeo, mats.templeStone);
    cap.position.set(px, 7.25, pz);
    root.add(cap);
  });

  // Flat granite mandapa roof slab + towering stepped Shikara over sanctum
  const roofSlabGeo = new THREE.BoxGeometry(10.8, 0.75, 13.0);
  geos.push(roofSlabGeo);
  const roofSlab = new THREE.Mesh(roofSlabGeo, mats.templeStone);
  roofSlab.position.set(0, 7.65, 1.3);
  roofSlab.castShadow = true;
  roofSlab.receiveShadow = true;
  root.add(roofSlab);

  const shikara = buildDravidianShikara(7.2, 4, 1.35, mats.templeStone, mats.brass, geos);
  shikara.position.set(0, 8.0, -1.2);
  root.add(shikara);

  // MONUMENTAL 13.5-FOOT MONOLITHIC GANESHA IDOL (sculpted dark saligrama/granite)
  const ganesha = new THREE.Group();
  ganesha.position.set(0, 1.15, -1.4);

  // Carved Lotus Pedestal (Peetha)
  const peethaGeo = new THREE.CylinderGeometry(1.75, 2.05, 0.9, 14);
  geos.push(peethaGeo);
  const peetha = new THREE.Mesh(peethaGeo, mats.graniteDark);
  peetha.position.y = 0.45;
  ganesha.add(peetha);

  // Seated cross-legged base
  const lapGeo = new THREE.SphereGeometry(1.48, 16, 12);
  geos.push(lapGeo);
  const lap = new THREE.Mesh(lapGeo, mats.graniteDark);
  lap.scale.set(1.18, 0.56, 0.95);
  lap.position.y = 1.25;
  lap.castShadow = true;
  ganesha.add(lap);

  // Prominent rounded torso / belly
  const bellyGeo = new THREE.SphereGeometry(1.22, 16, 14);
  geos.push(bellyGeo);
  const belly = new THREE.Mesh(bellyGeo, mats.graniteDark);
  belly.scale.set(1.05, 1.15, 0.96);
  belly.position.set(0, 2.35, 0.12);
  belly.castShadow = true;
  ganesha.add(belly);

  // Sculpted shoulders & four ceremonial arms
  const armGeo = new THREE.CapsuleGeometry(0.28, 1.15, 6, 10);
  geos.push(armGeo);
  [
    [-1.25, 2.95, 0.1, 0.48],
    [1.25, 2.95, 0.1, -0.48],
    [-1.12, 2.25, 0.35, 0.25],
    [1.12, 2.25, 0.35, -0.25],
  ].forEach(([ax, ay, az, rz]) => {
    const arm = new THREE.Mesh(armGeo, mats.graniteDark);
    arm.position.set(ax, ay, az);
    arm.rotation.z = rz;
    ganesha.add(arm);
  });

  // Sculpted Elephant Head
  const headGeo = new THREE.SphereGeometry(0.86, 16, 14);
  geos.push(headGeo);
  const head = new THREE.Mesh(headGeo, mats.graniteDark);
  head.scale.set(1.0, 1.08, 1.05);
  head.position.set(0, 3.72, 0.18);
  head.castShadow = true;
  ganesha.add(head);

  // Wide fan-like sculpted Elephant Ears
  const earGeo = new THREE.CylinderGeometry(0.74, 0.58, 0.18, 12);
  earGeo.rotateX(Math.PI / 2);
  geos.push(earGeo);
  [-1.02, 1.02].forEach((ex) => {
    const ear = new THREE.Mesh(earGeo, mats.graniteDark);
    ear.position.set(ex, 3.72, -0.05);
    ear.rotation.y = ex > 0 ? -0.35 : 0.35;
    ganesha.add(ear);
  });

  // Graceful curved Trunk (TubeGeometry along curve)
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 3.55, 0.92),
    new THREE.Vector3(0.05, 3.05, 1.28),
    new THREE.Vector3(0.18, 2.52, 1.24),
    new THREE.Vector3(0.55, 2.45, 1.02),
  ]);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 14, 0.24, 10, false);
  geos.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, mats.graniteDark);
  trunk.castShadow = true;
  ganesha.add(trunk);

  // Ornate tiered Kirita Crown with golden marigold halo arch (Prabhavali)
  const crownGeo = new THREE.ConeGeometry(0.56, 1.25, 10);
  geos.push(crownGeo);
  const crown = new THREE.Mesh(crownGeo, mats.brass);
  crown.position.set(0, 4.95, 0.15);
  ganesha.add(crown);

  const haloGeo = new THREE.TorusGeometry(2.15, 0.14, 8, 24, Math.PI * 1.15);
  geos.push(haloGeo);
  const halo = new THREE.Mesh(haloGeo, mats.brass);
  halo.position.set(0, 3.05, -0.55);
  halo.rotation.z = -Math.PI * 0.075;
  ganesha.add(halo);

  root.add(ganesha);

  // Warm flickering temple oil-lamp illumination on the 13.5-ft Ganesha idol
  const lampLight = new THREE.PointLight(0xffaa44, 18, 16, 1.6);
  lampLight.position.set(0, 2.6, 1.9);
  root.add(lampLight);

  // Brass standing Deepastambha (oil lamp) in courtyard
  const lampStandGeo = new THREE.CylinderGeometry(0.09, 0.26, 2.2, 8);
  geos.push(lampStandGeo);
  const lampStand = new THREE.Mesh(lampStandGeo, mats.brass);
  lampStand.position.set(0, 2.1, 8.2);
  root.add(lampStand);

  // Kurudumale surrounding village houses
  const kurHouses: Array<[number, number, number, number, number, number]> = [
    [48, -36, 5.1, 4.2, 2.9, 0.4],
    [47, -48, 5.4, 4.3, 3.0, 0.15],
    [79, -36, 5.0, 4.1, 2.8, -0.35],
    [81, -48, 5.5, 4.5, 3.1, -0.2],
    [66, -58, 4.9, 4.1, 2.8, 0.05],
  ];
  const wallCycle = [mats.limePlasterOchre, mats.limePlasterWarm, mats.limePlasterTerracotta];
  kurHouses.forEach(([hx, hz, w, d, h, ry], idx) => {
    scene.add(
      buildKarnatakaHouse(
        hx,
        hz,
        w,
        d,
        h,
        ry,
        wallCycle[idx % wallCycle.length],
        idx % 2 === 0 ? mats.mangaloreTile : mats.mangaloreTileDark,
        mats,
        geos
      )
    );
  });

  return lampLight;
}

/**
 * 3. AVANI:
 * Ramalingeshwara temple cluster (3 Dravidian granite vimanas), iconic concentric stepped
 * Pushkarini (Kalyani) water tank with reflective shimmering water, and Avani Betta
 * rocky hill trek path leading up to the hilltop Lava-Kusha shrine.
 */
function buildAvani(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[],
  extraMats: THREE.Material[]
): void {
  const cx = -86;
  const cz = -104;
  const cy = getTerrainHeight(cx, cz);
  const root = new THREE.Group();
  root.position.set(cx, cy, cz);
  scene.add(root);

  // 1. Stepped Pushkarini (Kalyani) Tank raised cleanly above terrain with descending granite steps & reflective water
  const tankGroup = new THREE.Group();
  tankGroup.position.set(6.8, 0.05, 5.2);

  // Solid dark teal underwater stone basin floor
  const basinFloorGeo = new THREE.BoxGeometry(12.2, 0.4, 12.2);
  geos.push(basinFloorGeo);
  const basinFloorMat = new THREE.MeshStandardMaterial({ color: 0x0c3438, roughness: 0.9 });
  extraMats.push(basinFloorMat);
  const basinFloor = new THREE.Mesh(basinFloorGeo, basinFloorMat);
  basinFloor.position.y = 0.2;
  tankGroup.add(basinFloor);

  // Outer retaining granite wall
  const outerRim = 13.6;
  const wallH = 1.95;
  const outW = new THREE.BoxGeometry(outerRim, wallH, 0.85);
  const outD = new THREE.BoxGeometry(0.85, wallH, outerRim - 1.7);
  geos.push(outW, outD);
  [
    [outW, 0, -outerRim * 0.5 + 0.42],
    [outW, 0, outerRim * 0.5 - 0.42],
    [outD, outerRim * 0.5 - 0.42, 0],
    [outD, -outerRim * 0.5 + 0.42, 0],
  ].forEach(([g, ox, oz]) => {
    const m = new THREE.Mesh(g as THREE.BufferGeometry, mats.granite);
    m.position.set(ox as number, wallH * 0.5, oz as number);
    m.castShadow = true;
    m.receiveShadow = true;
    tankGroup.add(m);
  });

  // 4 Concentric descending granite steps clearly visible above water surface
  for (let step = 0; step < 4; step++) {
    const span = outerRim - 1.5 - step * 1.45;
    const thickness = 0.74;
    const stepH = 1.65 - step * 0.34;
    const barW = new THREE.BoxGeometry(span, stepH, thickness);
    const barD = new THREE.BoxGeometry(thickness, stepH, span - thickness * 2);
    geos.push(barW, barD);

    const n = new THREE.Mesh(barW, mats.templeStone);
    n.position.set(0, stepH * 0.5, -span * 0.5 + thickness * 0.5);
    const s = new THREE.Mesh(barW, mats.templeStone);
    s.position.set(0, stepH * 0.5, span * 0.5 - thickness * 0.5);
    const e = new THREE.Mesh(barD, mats.templeStone);
    e.position.set(span * 0.5 - thickness * 0.5, stepH * 0.5, 0);
    const w = new THREE.Mesh(barD, mats.templeStone);
    w.position.set(-span * 0.5 + thickness * 0.5, stepH * 0.5, 0);

    [n, s, e, w].forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      tankGroup.add(m);
    });
  }

  // Shimmering Emerald-Teal Pushkarini Water Surface cleanly above terrain
  const waterGeo = new THREE.PlaneGeometry(outerRim - 5.2, outerRim - 5.2);
  waterGeo.rotateX(-Math.PI / 2);
  geos.push(waterGeo);
  const waterMesh = new THREE.Mesh(waterGeo, mats.waterMaterial);
  waterMesh.position.y = 0.72;
  waterMesh.receiveShadow = true;
  tankGroup.add(waterMesh);
  root.add(tankGroup);

  // 2. Ramalingeshwara Multi-Shrine Temple Cluster (3 shrines inside stone Prakara)
  const templeSpecs: Array<[number, number, number, number]> = [
    [-5.5, -3.5, 5.2, 4], // Main Ramalingeshwara
    [-11.8, -1.2, 3.8, 3], // Lakshmaneshwara
    [-1.2, -9.2, 3.6, 3], // Bharateshwara
  ];
  templeSpecs.forEach(([tx, tz, sz, tiers]) => {
    const baseGeo = new THREE.BoxGeometry(sz, 3.4, sz);
    geos.push(baseGeo);
    const base = new THREE.Mesh(baseGeo, mats.templeStone);
    base.position.set(tx, 1.7, tz);
    base.castShadow = true;
    base.receiveShadow = true;
    root.add(base);

    const vimana = buildDravidianShikara(sz * 0.92, tiers, 0.95, mats.templeStone, mats.brass, geos);
    vimana.position.set(tx, 3.4, tz);
    root.add(vimana);
  });

  // Low stone Prakara courtyard wall
  const prakaraGeo = new THREE.BoxGeometry(17.5, 1.6, 0.65);
  geos.push(prakaraGeo);
  const pwFront = new THREE.Mesh(prakaraGeo, mats.granite);
  pwFront.position.set(-6.5, 0.8, 4.8);
  pwFront.castShadow = true;
  root.add(pwFront);

  // 3. Avani Betta Hilltop Lava-Kusha Shrine & Granite Boulder Ridge (-108, -128)
  const peakX = -108;
  const peakZ = -128;
  const peakY = getTerrainHeight(peakX, peakZ);

  const hillShrine = new THREE.Group();
  hillShrine.position.set(peakX, peakY - 0.5, peakZ);
  const hsBaseGeo = new THREE.BoxGeometry(5.2, 3.2, 5.2);
  geos.push(hsBaseGeo);
  const hsBase = new THREE.Mesh(hsBaseGeo, mats.limePlasterWarm);
  hsBase.position.y = 1.6;
  hsBase.castShadow = true;
  hillShrine.add(hsBase);
  const hsTower = buildDravidianShikara(4.4, 3, 0.85, mats.limePlasterWarm, mats.brass, geos);
  hsTower.position.y = 3.2;
  hillShrine.add(hsTower);
  scene.add(hillShrine);

  // Visible carved stone trek steps winding up Avani Betta
  const stepGeo = new THREE.BoxGeometry(2.4, 0.35, 1.2);
  geos.push(stepGeo);
  for (let i = 0; i < 22; i++) {
    const t = i / 21;
    const sx = -92 - t * 15 + Math.sin(t * Math.PI * 2.5) * 4.5;
    const sz = -109 - t * 17;
    const sy = getTerrainHeight(sx, sz);
    const st = new THREE.Mesh(stepGeo, mats.granite);
    st.position.set(sx, sy + 0.12, sz);
    st.rotation.y = 0.65;
    st.receiveShadow = true;
    scene.add(st);
  }

  // Avani village cottages
  [
    [-70, -104, 5.0, 4.1, 2.8, -0.3],
    [-74, -114, 5.3, 4.3, 2.9, 0.1],
    [-98, -96, 4.8, 4.0, 2.8, 0.4],
  ].forEach(([hx, hz, w, d, h, ry], idx) => {
    scene.add(
      buildKarnatakaHouse(
        hx,
        hz,
        w,
        d,
        h,
        ry,
        idx % 2 === 0 ? mats.limePlasterWarm : mats.limePlasterOchre,
        mats.mangaloreTile,
        mats,
        geos
      )
    );
  });
}

/**
 * 4. PAPARAJANAHALLI (atop Antaragange):
 * Perched high atop the iconic volcanic granite boulders of Antaragange — massive stacked
 * boulder cave arches, sacred hillside spring pavilion, and rocky hilltop settlement.
 */
function buildPaparajanahalli(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[]
): void {
  const cx = -8;
  const cz = -122;
  const cy = getTerrainHeight(cx, cz);
  const root = new THREE.Group();
  root.position.set(cx, cy, cz);
  scene.add(root);

  // Iconic Antaragange Stacked Granite Boulder Cave Arch & Formations
  const boulderLayout: Array<[number, number, number, number, number, number, number]> = [
    [-7.5, 2.4, -3.5, 5.2, 3.8, 4.5, 3101],
    [-1.2, 2.6, -5.0, 4.8, 4.2, 4.2, 3102],
    [-4.4, 5.8, -4.4, 6.2, 2.6, 4.2, 3103], // Giant capstone boulder creating cave arch!
    [8.2, 2.2, -4.2, 4.5, 3.6, 4.0, 3104],
    [12.5, 3.1, -7.8, 5.4, 4.4, 4.8, 3105],
    [-13.5, 1.8, -6.5, 4.6, 3.4, 4.4, 3106],
    [2.5, 4.5, -10.5, 6.5, 5.0, 5.2, 3107],
  ];

  boulderLayout.forEach(([bx, by, bz, sx, sy, sz, seed]) => {
    const bGeo = createBoulderGeometry(1.0, seed);
    geos.push(bGeo);
    const bMesh = new THREE.Mesh(bGeo, mats.granite);
    bMesh.position.set(bx, by, bz);
    bMesh.scale.set(sx, sy, sz);
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    root.add(bMesh);
  });

  // Dark shadowed Antaragange cave mouth beneath the leaning capstone boulder
  const caveVoidGeo = new THREE.CircleGeometry(2.4, 14);
  geos.push(caveVoidGeo);
  const caveMat = new THREE.MeshBasicMaterial({ color: 0x0b0b0c });
  const caveMouth = new THREE.Mesh(caveVoidGeo, caveMat);
  caveMouth.position.set(-4.3, 1.8, -1.6);
  root.add(caveMouth);

  // Antaragange Sacred Spring Stone Mandapa Pavilion atop the rocky ridge
  const pavGeo = new THREE.BoxGeometry(5.6, 0.7, 5.6);
  geos.push(pavGeo);
  const pavBase = new THREE.Mesh(pavGeo, mats.templeStone);
  pavBase.position.set(3.2, 0.4, 2.2);
  pavBase.castShadow = true;
  root.add(pavBase);

  const pilGeo = new THREE.CylinderGeometry(0.22, 0.25, 3.3, 8);
  geos.push(pilGeo);
  [
    [1.1, 0.1],
    [5.3, 0.1],
    [1.1, 4.3],
    [5.3, 4.3],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(pilGeo, mats.templeStone);
    p.position.set(px, 2.3, pz);
    p.castShadow = true;
    root.add(p);
  });
  const pavTop = buildDravidianShikara(5.2, 2, 0.75, mats.templeStone, mats.brass, geos);
  pavTop.position.set(3.2, 3.9, 2.2);
  root.add(pavTop);

  // Paparajanahalli Hilltop Cottages nestled among the Antaragange rocks
  [
    [-16, -118, 4.6, 3.8, 2.7, 0.35],
    [-11, -114, 4.4, 3.7, 2.6, 0.1],
    [4, -116, 4.8, 3.9, 2.7, -0.25],
    [10, -120, 4.5, 3.6, 2.6, -0.4],
  ].forEach(([hx, hz, w, d, h, ry], idx) => {
    scene.add(
      buildKarnatakaHouse(
        hx,
        hz,
        w,
        d,
        h,
        ry,
        idx % 2 === 0 ? mats.granite : mats.limePlasterOchre,
        mats.mangaloreTileDark,
        mats,
        geos
      )
    );
  });
}

interface BatAgent {
  root: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  angleOffset: number;
  speed: number;
  radiusX: number;
  radiusZ: number;
  heightOffset: number;
}

/**
 * 5. HANUMANAHALLI:
 * Rugged granite hillside outcrop featuring the famous subterranean underground cave
 * that serves as a habitat for the critically endangered Kolar leaf-nosed bat
 * (with animated fluttering bats emerging around the cave mouth!) + rustic village.
 */
function buildHanumanahalli(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[],
  extraMats: THREE.Material[]
): BatAgent[] {
  const caveX = 85;
  const caveZ = -104;
  const caveY = getTerrainHeight(caveX, caveZ);

  const caveGroup = new THREE.Group();
  caveGroup.position.set(caveX, caveY - 0.8, caveZ);
  caveGroup.rotation.y = -0.42; // Open cavern mouth faces camera directly
  scene.add(caveGroup);

  // Grounded granite cliff mound base extending firmly below the hillside so it never floats
  const cliffBaseGeo = new THREE.CylinderGeometry(8.5, 11.2, 5.4, 12);
  geos.push(cliffBaseGeo);
  const cliffBase = new THREE.Mesh(cliffBaseGeo, mats.graniteDark);
  cliffBase.position.set(0, -1.7, -3.5);
  cliffBase.scale.set(1.2, 1, 0.85);
  cliffBase.receiveShadow = true;
  caveGroup.add(cliffBase);

  // Interlocking weathered granite rock dome framing a wide dark subterranean cave entrance
  const archSpecs: Array<[number, number, number, number, number, number, number]> = [
    [-5.6, 1.8, -0.4, 4.0, 3.8, 4.2, 4101],
    [5.6, 1.8, -0.4, 4.0, 3.8, 4.2, 4102],
    [0.0, 5.6, -1.0, 7.2, 2.5, 4.8, 4103],
    [-3.0, 4.0, -4.6, 5.8, 4.8, 5.2, 4104],
    [3.2, 4.1, -4.8, 5.8, 4.8, 5.2, 4105],
  ];
  archSpecs.forEach(([bx, by, bz, sx, sy, sz, seed]) => {
    const bg = createBoulderGeometry(1.0, seed);
    geos.push(bg);
    const bm = new THREE.Mesh(bg, mats.graniteDark);
    bm.position.set(bx, by, bz);
    bm.scale.set(sx, sy, sz);
    bm.castShadow = true;
    bm.receiveShadow = true;
    caveGroup.add(bm);
  });

  // Recessed subterranean cave tunnel interior + dark cavern arch opening clearly visible
  const tunnelGeo = new THREE.CylinderGeometry(3.1, 3.4, 6.2, 16, 1, true);
  tunnelGeo.rotateX(Math.PI / 2);
  geos.push(tunnelGeo);
  const caveInteriorMat = new THREE.MeshBasicMaterial({
    color: 0x050508,
    side: THREE.DoubleSide,
  });
  extraMats.push(caveInteriorMat);
  const tunnel = new THREE.Mesh(tunnelGeo, caveInteriorMat);
  tunnel.position.set(0, 2.2, -1.8);
  caveGroup.add(tunnel);

  const mouthCapGeo = new THREE.CircleGeometry(3.2, 18);
  geos.push(mouthCapGeo);
  const mouthCap = new THREE.Mesh(mouthCapGeo, caveInteriorMat);
  mouthCap.position.set(0, 2.2, -0.8);
  caveGroup.add(mouthCap);

  // Live Animated Flock of Kolar Leaf-Nosed Bats (Hipposideros hypophyllus)
  const rng = createRng(5505);
  const batMat = new THREE.MeshStandardMaterial({
    color: 0x1a1311,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  extraMats.push(batMat);

  const batBodyGeo = new THREE.SphereGeometry(0.14, 6, 5);
  const batWingShape = new THREE.Shape();
  batWingShape.moveTo(0, 0);
  batWingShape.quadraticCurveTo(0.36, 0.2, 0.72, 0.05);
  batWingShape.quadraticCurveTo(0.46, -0.18, 0.22, -0.08);
  batWingShape.lineTo(0, -0.12);
  const batWingGeo = new THREE.ShapeGeometry(batWingShape, 4);
  geos.push(batBodyGeo, batWingGeo);

  const bats: BatAgent[] = [];
  for (let i = 0; i < 18; i++) {
    const bRoot = new THREE.Group();
    const body = new THREE.Mesh(batBodyGeo, batMat);
    const leftWing = new THREE.Mesh(batWingGeo, batMat);
    leftWing.scale.x = -1;
    const rightWing = new THREE.Mesh(batWingGeo, batMat);
    bRoot.add(body, leftWing, rightWing);
    caveGroup.add(bRoot);

    bats.push({
      root: bRoot,
      leftWing,
      rightWing,
      angleOffset: rng() * Math.PI * 2,
      speed: 1.45 + rng() * 1.1,
      radiusX: 2.6 + rng() * 4.2,
      radiusZ: 2.8 + rng() * 4.4,
      heightOffset: 2.4 + rng() * 3.8,
    });
  }

  // Hanumanahalli Village Cottages tucked neatly to the left so the subterranean cave mouth stays 100% open
  [
    [66, -94, 4.9, 4.0, 2.8, 0.25],
    [72, -88, 5.2, 4.2, 2.9, -0.15],
    [62, -101, 4.6, 3.9, 2.7, 0.45],
    [63, -89, 4.8, 4.0, 2.8, 0.15],
  ].forEach(([hx, hz, w, d, h, ry], idx) => {
    scene.add(
      buildKarnatakaHouse(
        hx,
        hz,
        w,
        d,
        h,
        ry,
        idx % 2 === 0 ? mats.limePlasterWarm : mats.limePlasterTerracotta,
        idx % 2 === 0 ? mats.mangaloreTile : mats.mangaloreTileDark,
        mats,
        geos
      )
    );
  });

  return bats;
}

export function buildKolarVillages(scene: THREE.Scene, mats: MaterialLibrary): VillagesRig {
  const geos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const extraTex: THREE.Texture[] = [];

  buildKammasandra(scene, mats, geos, extraMats, extraTex);
  const kurudumaleLamp = buildKurudumale(scene, mats, geos);
  buildAvani(scene, mats, geos, extraMats);
  buildPaparajanahalli(scene, mats, geos);
  const bats = buildHanumanahalli(scene, mats, geos, extraMats);

  return {
    update: (elapsed: number, dt: number) => {
      // Animate shimmering water in Avani Pushkarini tank
      mats.waterNormalMap.offset.x = (mats.waterNormalMap.offset.x + dt * 0.045) % 1;
      mats.waterNormalMap.offset.y = (mats.waterNormalMap.offset.y + dt * 0.03) % 1;

      // Subtle living flicker of the oil lamp illuminating Kurudumale's 13.5-ft Ganesha
      kurudumaleLamp.intensity = 17 + Math.sin(elapsed * 8.5) * 1.4 + Math.sin(elapsed * 14.2) * 0.8;

      // Animate Kolar leaf-nosed bats circling Hanumanahalli's subterranean cave mouth
      for (const b of bats) {
        const a = elapsed * b.speed + b.angleOffset;
        const x = Math.cos(a) * b.radiusX;
        const z = 1.6 + Math.sin(a) * b.radiusZ;
        const y = b.heightOffset + Math.sin(a * 2.1) * 0.65;
        b.root.position.set(x, y, z);
        b.root.rotation.y = -a;
        const flap = Math.sin(elapsed * 16 + b.angleOffset) * 0.72;
        b.leftWing.rotation.z = flap;
        b.rightWing.rotation.z = -flap;
      }
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
      extraTex.forEach((t) => t.dispose());
    },
  };
}
