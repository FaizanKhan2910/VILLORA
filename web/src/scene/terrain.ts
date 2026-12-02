import * as THREE from 'three';
import { createRng, fbm2D, getTerrainHeight, smoothstep } from './math';
import type { MaterialLibrary } from './textures';

export interface TerrainRig {
  chinnapuraPath: THREE.CatmullRomCurve3;
  chinnapuraPathLength: number;
  palmGroups: THREE.Group[];
  update: (elapsed: number) => void;
  dispose: () => void;
}

function createTerrainDetailTexture(): THREE.CanvasTexture {
  const rng = createRng(412);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3600; i++) {
      const x = rng() * 256;
      const y = rng() * 256;
      const shade = Math.round(180 + (rng() - 0.5) * 65);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(42, 36);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates an organic weathered Deccan granite boulder geometry with smooth normals.
 */
export function createBoulderGeometry(radius: number, seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position;
  const sx = 0.85 + rng() * 0.55;
  const sy = 0.62 + rng() * 0.45;
  const sz = 0.85 + rng() * 0.55;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = fbm2D(vx * 0.45 + seed, vz * 0.45 + vy * 0.35, 3);
    const disp = 0.78 + n * 0.42;
    pos.setXYZ(i, vx * sx * disp, vy * sy * disp, vz * sz * disp);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic South Indian coconut palm with gently curved trunk and arching fronds.
 */
function buildCoconutPalm(
  x: number,
  z: number,
  height: number,
  leanAngle: number,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[]
): THREE.Group {
  const y = getTerrainHeight(x, z);
  const root = new THREE.Group();
  root.position.set(x, y - 0.15, z);

  // Curved trunk via TubeGeometry along quadratic Bezier
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(Math.cos(leanAngle) * 0.85, height * 0.55, Math.sin(leanAngle) * 0.85),
    new THREE.Vector3(Math.cos(leanAngle) * 1.45, height, Math.sin(leanAngle) * 1.45)
  );
  const trunkGeo = new THREE.TubeGeometry(curve, 10, 0.22, 7, false);
  // Taper trunk slightly towards crown
  const tPos = trunkGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const py = tPos.getY(i);
    const t = Math.max(0, Math.min(1, py / height));
    const center = curve.getPoint(t);
    const taper = 1 - t * 0.45;
    tPos.setXYZ(
      i,
      center.x + (tPos.getX(i) - center.x) * taper,
      py,
      center.z + (tPos.getZ(i) - center.z) * taper
    );
  }
  trunkGeo.computeVertexNormals();
  geos.push(trunkGeo);

  const trunk = new THREE.Mesh(trunkGeo, mats.bark);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  root.add(trunk);

  const crown = new THREE.Group();
  const top = curve.getPoint(1);
  crown.position.copy(top);

  // Cluster of green coconuts
  const nutGeo = new THREE.SphereGeometry(0.18, 7, 6);
  geos.push(nutGeo);
  for (let n = 0; n < 4; n++) {
    const a = (n / 4) * Math.PI * 2;
    const nut = new THREE.Mesh(nutGeo, mats.foliageDark);
    nut.position.set(Math.cos(a) * 0.24, -0.18, Math.sin(a) * 0.24);
    crown.add(nut);
  }

  // 10 realistic arching & gently drooping coconut fronds
  const frondShape = new THREE.Shape();
  frondShape.moveTo(0, 0);
  frondShape.quadraticCurveTo(0.46, 1.5, 0.06, 3.8);
  frondShape.quadraticCurveTo(-0.46, 1.5, 0, 0);
  const frondGeo = new THREE.ShapeGeometry(frondShape, 8);
  // Natural gravity droop curving outward and downward
  const fPos = frondGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const fy = fPos.getY(i);
    const ratio = fy / 3.8;
    const droopZ = -ratio * ratio * 1.95;
    fPos.setZ(i, droopZ);
  }
  frondGeo.computeVertexNormals();
  geos.push(frondGeo);

  for (let f = 0; f < 10; f++) {
    const frond = new THREE.Mesh(frondGeo, mats.foliagePalm);
    const a = (f / 10) * Math.PI * 2;
    frond.rotation.order = 'YXZ';
    frond.rotation.y = a;
    frond.rotation.x = 1.24 + (f % 2) * 0.24;
    frond.castShadow = true;
    crown.add(frond);
  }

  root.add(crown);
  root.userData.crown = crown;
  root.userData.phase = x * 0.13 + z * 0.07;
  return root;
}

/**
 * Builds a realistic multi-crowned South Indian neem/tamarind/banyan shade tree.
 */
function buildShadeTree(
  x: number,
  z: number,
  scale: number,
  seed: number,
  mats: MaterialLibrary,
  geos: THREE.BufferGeometry[]
): THREE.Group {
  const rng = createRng(seed);
  const y = getTerrainHeight(x, z);
  const group = new THREE.Group();
  group.position.set(x, y - 0.18, z);

  const trunkH = 2.6 * scale;
  const trunkGeo = new THREE.CylinderGeometry(0.22 * scale, 0.38 * scale, trunkH, 8);
  geos.push(trunkGeo);
  const trunk = new THREE.Mesh(trunkGeo, mats.bark);
  trunk.position.y = trunkH * 0.5;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  // Branch forks + multi-lobe organic foliage clusters (high-res smooth clusters)
  const clusterGeo = new THREE.IcosahedronGeometry(1.15 * scale, 3);
  const cPos = clusterGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const vx = cPos.getX(i);
    const vy = cPos.getY(i);
    const vz = cPos.getZ(i);
    const bump = 0.82 + fbm2D(vx + seed, vz + vy, 2) * 0.36;
    cPos.setXYZ(i, vx * bump * 1.15, vy * bump * 0.78, vz * bump * 1.15);
  }
  clusterGeo.computeVertexNormals();
  geos.push(clusterGeo);

  const offsets: Array<[number, number, number, number]> = [
    [0, trunkH + 0.8 * scale, 0, 1.15],
    [-0.95 * scale, trunkH + 0.4 * scale, 0.45 * scale, 0.86],
    [0.95 * scale, trunkH + 0.5 * scale, -0.35 * scale, 0.9],
    [0.15 * scale, trunkH + 0.3 * scale, 0.92 * scale, 0.8],
    [-0.25 * scale, trunkH + 0.45 * scale, -0.88 * scale, 0.84],
  ];

  offsets.forEach(([ox, oy, oz, s], idx) => {
    const mat = idx % 2 === 0 ? mats.foliageDark : mats.foliageMid;
    const blob = new THREE.Mesh(clusterGeo, mat);
    blob.position.set(ox + (rng() - 0.5) * 0.3, oy, oz + (rng() - 0.5) * 0.3);
    blob.scale.setScalar(s);
    blob.castShadow = true;
    blob.receiveShadow = true;
    group.add(blob);
  });

  return group;
}

/**
 * Builds a ground-conforming ribbon road/path along 2D waypoints.
 */
function buildGroundPath(
  points2D: Array<[number, number]>,
  width: number,
  segments: number,
  yOffset: number,
  material: THREE.Material,
  geos: THREE.BufferGeometry[]
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(
    points2D.map(([px, pz]) => new THREE.Vector3(px, getTerrainHeight(px, pz) + yOffset, pz))
  );
  const sampled = curve.getPoints(segments);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  let accumDist = 0;
  for (let i = 0; i < sampled.length; i++) {
    const curr = sampled[i];
    if (i > 0) accumDist += curr.distanceTo(sampled[i - 1]);
    const prev = sampled[Math.max(0, i - 1)];
    const next = sampled[Math.min(sampled.length - 1, i + 1)];
    const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();

    const lx = curr.x - right.x * (width * 0.5);
    const lz = curr.z - right.z * (width * 0.5);
    const rx = curr.x + right.x * (width * 0.5);
    const rz = curr.z + right.z * (width * 0.5);

    positions.push(lx, getTerrainHeight(lx, lz) + yOffset, lz);
    positions.push(rx, getTerrainHeight(rx, rz) + yOffset, rz);
    uvs.push(accumDist / 12, 0);
    uvs.push(accumDist / 12, 1);

    if (i < sampled.length - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geos.push(geo);

  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

export function buildTerrain(scene: THREE.Scene, mats: MaterialLibrary): TerrainRig {
  const rng = createRng(991);
  const geos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const extraTex: THREE.Texture[] = [];

  // 1. Continuous Kolar Plateau Heightfield with Vertex-Colored Realistic Biomes
  const width = 440;
  const depth = 360;
  const segX = 176;
  const segZ = 144;
  const terrainGeo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(0, 0, -56); // spans z from +124 to -236

  const pos = terrainGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  // Authentic Kolar Deccan color palette (muted natural earthy tones, never neon!)
  const colLaterite = new THREE.Color(0x9a6a42); // Kolar red-ochre earth
  const colDryGrass = new THREE.Color(0x737d44); // warm olive savannah grass
  const colLushCrop = new THREE.Color(0x4d6f35); // ragi & mulberry terraces
  const colGranite = new THREE.Color(0x7f7970); // weathered Deccan granite hills
  const colDarkScrub = new THREE.Color(0x555e36);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const n1 = fbm2D(x * 0.03 + 7.2, z * 0.03 - 4.1, 3);
    const n2 = fbm2D(x * 0.08 - 2.3, z * 0.08 + 5.7, 2);

    // Base grass / laterite earth blend
    tmpColor.copy(colDryGrass).lerp(colLaterite, smoothstep(0.38, 0.72, n1) * 0.55);

    // Irrigated green terraces around Chinnapura hillside & valley pockets
    const terraceZone =
      (1 - smoothstep(14, 52, Math.abs(x + 2))) * smoothstep(-4, -18, z) * (1 - smoothstep(-48, -68, z));
    tmpColor.lerp(colLushCrop, terraceZone * (0.55 + n2 * 0.3));

    // Exposed weathered granite on higher Kolar hills (Avani Betta, Antaragange, Hanumanahalli)
    const rockiness = smoothstep(10.5, 21, y);
    tmpColor.lerp(colGranite, rockiness * 0.85);
    tmpColor.lerp(colDarkScrub, smoothstep(6, 14, y) * (1 - rockiness) * 0.38);

    // Dusty warm laterite around village courtyards & main road shoulders
    const roadDust = 1 - smoothstep(4.5, 11.5, Math.abs(z - 7.4));
    const storeDust = 1 - smoothstep(7, 17, Math.hypot(x + 4, z + 2));
    tmpColor.lerp(colLaterite, Math.max(roadDust * 0.65, storeDust * 0.6));

    // Slight natural micro-variation
    const micro = 0.92 + n2 * 0.16;
    colors[i * 3] = tmpColor.r * micro;
    colors[i * 3 + 1] = tmpColor.g * micro;
    colors[i * 3 + 2] = tmpColor.b * micro;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  geos.push(terrainGeo);

  const detailTex = createTerrainDetailTexture();
  extraTex.push(detailTex);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    bumpMap: detailTex,
    bumpScale: 0.18,
    roughness: 0.95,
    metalness: 0.02,
  });
  extraMats.push(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 2. Main Kolar Village Road & Inter-Village Laterite Tracks
  const mainRoad = buildGroundPath(
    [
      [-170, 7.4],
      [-70, 7.4],
      [0, 7.4],
      [75, 7.4],
      [170, 7.4],
    ],
    8.2,
    64,
    0.05,
    mats.dirtRoad,
    geos
  );
  scene.add(mainRoad);

  // Branch road toward Kammasandra (West)
  scene.add(
    buildGroundPath(
      [
        [-28, 7.4],
        [-42, -5],
        [-54, -20],
        [-64, -30],
      ],
      4.2,
      32,
      0.06,
      mats.dirtRoad,
      geos
    )
  );

  // Branch road toward Kurudumale (East)
  scene.add(
    buildGroundPath(
      [
        [24, 7.4],
        [40, -6],
        [52, -24],
        [62, -34],
      ],
      4.2,
      32,
      0.06,
      mats.dirtRoad,
      geos
    )
  );

  // Distant track toward Avani & Pushkarini
  scene.add(
    buildGroundPath(
      [
        [-66, -46],
        [-74, -68],
        [-82, -92],
      ],
      3.4,
      28,
      0.06,
      mats.dirtRoad,
      geos
    )
  );

  // Winding footpath up Chinnapura terraced hill behind Halli Santhe Store
  const chinnapuraWaypoints: Array<[number, number]> = [
    [-5.2, -3.2],
    [-9.5, -4.6],
    [-13.2, -7.8],
    [-14.5, -12.4],
    [-18.2, -17.2],
    [-10.2, -22.2],
    [1.8, -26.2],
    [-6.5, -31.8],
    [-15.5, -36.5],
    [-7.2, -42.5],
    [4.5, -47.2],
  ];
  const chinnapuraPath = new THREE.CatmullRomCurve3(
    chinnapuraWaypoints.map(([px, pz]) => new THREE.Vector3(px, getTerrainHeight(px, pz), pz))
  );
  const chinnapuraPathLength = chinnapuraPath.getLength();

  const footpathMat = new THREE.MeshStandardMaterial({
    color: 0xb79066,
    bumpMap: mats.dirtRoad.bumpMap,
    bumpScale: 0.1,
    roughness: 0.96,
  });
  extraMats.push(footpathMat);
  scene.add(buildGroundPath(chinnapuraWaypoints, 2.1, 70, 0.06, footpathMat, geos));

  // 3. Dry-Stone Terracing Walls behind Chinnapura
  const wallGeo = new THREE.BoxGeometry(8.5, 1.05, 0.7);
  geos.push(wallGeo);
  for (let row = 0; row < 5; row++) {
    const wz = -14.5 - row * 6.8;
    for (let seg = -3; seg <= 3; seg++) {
      const wx = seg * 9.2 + (row % 2) * 3.1 - 3;
      // Leave gap where winding footpath crosses
      let nearPath = false;
      for (let t = 0; t <= 1; t += 0.04) {
        const pt = chinnapuraPath.getPointAt(t);
        if (Math.hypot(pt.x - wx, pt.z - wz) < 4.8) {
          nearPath = true;
          break;
        }
      }
      if (nearPath) continue;
      const wall = new THREE.Mesh(wallGeo, mats.granite);
      wall.position.set(wx, getTerrainHeight(wx, wz) + 0.25, wz);
      wall.rotation.y = (rng() - 0.5) * 0.08;
      wall.castShadow = true;
      wall.receiveShadow = true;
      scene.add(wall);
    }
  }

  // 4. Scattered Deccan Granite Boulders across ridges & hillsides (Instanced for 60fps)
  const boulderGeo = createBoulderGeometry(1.0, 515);
  geos.push(boulderGeo);
  const boulderTransforms: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
  }> = [];

  for (let i = 0; i < 120; i++) {
    const bx = -155 + rng() * 310;
    const bz = -18 - rng() * 145;
    const by = getTerrainHeight(bx, bz);
    // Concentrate boulders on Kolar granite ridges and hill flanks
    if (by < 7.5 && rng() > 0.14) continue;
    // Avoid blocking main village plazas and camera sightlines
    if (Math.hypot(bx + 4, bz + 6) < 28) continue;
    if (Math.hypot(bx + 66, bz + 38) < 24) continue;
    if (Math.hypot(bx - 64, bz + 42) < 22) continue;
    if (Math.hypot(bx + 86, bz + 104) < 22) continue;
    if (Math.hypot(bx + 8, bz + 114) < 26) continue; // Keep Antaragange approach clear
    if (Math.hypot(bx - 82, bz + 98) < 22) continue; // Keep Hanumanahalli clear

    const scale = 1.4 + rng() * (by > 15 ? 3.8 : 2.1);
    boulderTransforms.push({
      x: bx,
      y: by - scale * 0.22, // Firmly embedded into terrain (never floating!)
      z: bz,
      sx: scale * (1.15 + rng() * 0.65),
      sy: scale * (0.48 + rng() * 0.34),
      sz: scale * (1.05 + rng() * 0.6),
      ry: rng() * Math.PI * 2,
    });
  }

  const boulderInst = new THREE.InstancedMesh(boulderGeo, mats.granite, boulderTransforms.length);
  boulderInst.castShadow = true;
  boulderInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  boulderTransforms.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.rotation.set((rng() - 0.5) * 0.3, b.ry, (rng() - 0.5) * 0.3);
    dummy.updateMatrix();
    boulderInst.setMatrixAt(idx, dummy.matrix);
  });
  boulderInst.instanceMatrix.needsUpdate = true;
  scene.add(boulderInst);

  // 5. Lush Realistic South Indian Trees (Coconut Palms + Tamarind/Neem Groves)
  const palmGroups: THREE.Group[] = [];
  const palmCoords: Array<[number, number, number]> = [
    [-19, 13.5, 8.6],
    [-23, -8.5, 9.2],
    [13.5, -10.5, 8.8],
    [18.5, 13.2, 8.2],
    [-34, 15, 9.4],
    [31, 14, 8.5],
    // Around Kammasandra
    [-86, -28, 9.5],
    [-82, -48, 8.8],
    [-46, -44, 8.4],
    // Around Kurudumale
    [48, -32, 8.9],
    [80, -34, 9.3],
    [76, -54, 8.6],
    // Around Avani Pushkarini
    [-70, -96, 9.0],
    [-98, -94, 8.5],
    // Around Hanumanahalli
    [65, -92, 8.4],
  ];

  palmCoords.forEach(([px, pz, h], idx) => {
    const palm = buildCoconutPalm(px, pz, h, (idx * 1.7) % (Math.PI * 2), mats, geos);
    scene.add(palm);
    palmGroups.push(palm);
  });

  const shadeCoords: Array<[number, number, number]> = [
    [-28, -2, 1.35],
    [-15, 15.5, 1.15],
    [14, 15.8, 1.28],
    [22, -4, 1.2],
    [-27, -24, 1.25],
    [16, -26, 1.3],
    [-4, -52, 1.18],
    [-48, -22, 1.25],
    [-84, -36, 1.35],
    [45, -48, 1.3],
    [82, -46, 1.22],
    [-68, -110, 1.3],
    [-102, -106, 1.2],
    [64, -104, 1.15],
    [74, -84, 1.1],
    [-22, -118, 0.95],
    [10, -118, 0.95],
  ];

  shadeCoords.forEach(([tx, tz, sc], idx) => {
    scene.add(buildShadeTree(tx, tz, sc, 2100 + idx * 17, mats, geos));
  });

  return {
    chinnapuraPath,
    chinnapuraPathLength,
    palmGroups,
    update: (elapsed: number) => {
      // Gentle tropical breeze swaying coconut crowns
      for (const p of palmGroups) {
        const crown = p.userData.crown as THREE.Group | undefined;
        const phase = (p.userData.phase as number) || 0;
        if (crown) {
          crown.rotation.z = Math.sin(elapsed * 1.45 + phase) * 0.045;
          crown.rotation.x = Math.cos(elapsed * 1.1 + phase) * 0.03;
        }
      }
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
      extraTex.forEach((t) => t.dispose());
    },
  };
}
