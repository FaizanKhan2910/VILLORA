import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import type { MaterialType } from '../../../types/pool';

export interface CrateItemAsset {
  mesh: THREE.Object3D;
  body: CANNON.Body;
  kx: number;
  kz: number;
  /** Whether this item has morph targets for soft pouch deformation */
  hasMorphs: boolean;
  /** Whether this item should flutter with flat-plate air drag */
  isPouch: boolean;
}

export interface CrateItemPool {
  spawnItem: (
    material: MaterialType,
    physicsMat: CANNON.Material,
    variantIndex: number
  ) => CrateItemAsset;
  dispose: () => void;
}

/* ============================================================================
   SHARED SEEDED RANDOM & NOISE HELPERS
   ============================================================================ */
function seeded(a: number): () => number {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function nz(x: number, z: number, s: number): number {
  return (
    Math.sin(x * 3.1 + s) * Math.sin(z * 2.7 + s * 1.7) * 0.5 +
    Math.sin(x * 7.3 + z * 4.1 + s * 2.3) * 0.3 +
    Math.sin(x * 13 + s * 3) * Math.sin(z * 11 - s) * 0.2
  );
}

/* ============================================================================
   1. MILK POUCH (Nandini 500ml flexible liquid-filled sachet)
   ============================================================================ */
const PW = 0.7;
const PD = 0.68;
const H0 = 0.2;
const SEAL = 0.86;
const NV = 5;

interface Crease {
  x0: number;
  z0: number;
  dx: number;
  dz: number;
  len: number;
  sig: number;
  amp: number;
  cv: number;
}

interface PouchParams {
  seed: number;
  bow: number;
  taper: number;
  shear: number;
  tilt: number;
  curl: number;
  twist: number;
  a: number;
  fill: number;
  ph: number[];
  ruf: number;
  rk: number;
  dents: Array<[number, number, number, number]>;
  cf: Crease[];
  cb: Crease[];
}

function makeCreases(r: () => number, n: number): Crease[] {
  const out: Crease[] = [];
  for (let i = 0; i < n; i++) {
    const corner = i < n - 2;
    const cs = r() < 0.5 ? -1 : 1;
    const ct = r() < 0.5 ? -1 : 1;
    let x0: number, z0: number, a: number;
    if (corner) {
      x0 = cs * (0.74 + r() * 0.2);
      z0 = ct * (0.52 + r() * 0.22);
      a = Math.atan2(-ct * (0.25 + r() * 0.9), -cs * (0.5 + r() * 0.8));
    } else {
      x0 = cs * (0.9 + r() * 0.08);
      z0 = (r() - 0.5) * 1.0;
      a = Math.atan2((r() - 0.5) * 0.5, -cs);
    }
    out.push({
      x0,
      z0,
      dx: Math.cos(a),
      dz: Math.sin(a),
      len: 0.22 + r() * 0.4,
      sig: 0.03 + r() * 0.025,
      amp: (r() < 0.5 ? -1 : 1) * (0.014 + r() * 0.03),
      cv: (r() - 0.5) * 0.5,
    });
  }
  return out;
}

function creaseVal(list: Crease[], s: number, t: number): number {
  let v = 0;
  for (let k = 0; k < list.length; k++) {
    const c = list[k];
    const dx = s - c.x0;
    const dz = t - c.z0;
    const al = (dx * c.dx + dz * c.dz) / c.len;
    if (al < -0.08 || al > 1.08) continue;
    const pp = -dx * c.dz + dz * c.dx - c.cv * al * (1 - al) * c.len;
    const q = pp / c.sig;
    const q1 = (pp - 2 * c.sig) / c.sig;
    const q2 = (pp + 2 * c.sig) / c.sig;
    const tp = Math.pow(Math.sin(Math.min(1, Math.max(0, al)) * Math.PI), 0.6) * (1 - 0.3 * al);
    v += c.amp * tp * (Math.exp(-q * q) - 0.4 * Math.exp(-q1 * q1) - 0.4 * Math.exp(-q2 * q2));
  }
  return v;
}

function variantParams(seed: number): PouchParams {
  const r = seeded(seed * 977 + 13);
  const P: PouchParams = {
    seed,
    bow: 0.025 + r() * 0.04,
    taper: 0.04 + r() * 0.07,
    shear: (r() - 0.5) * 0.1,
    tilt: (r() - 0.5) * 0.05,
    curl: (r() - 0.5) * 0.11,
    twist: (r() - 0.5) * 0.12,
    a: 0.1 + r() * 0.16,
    fill: 0.88 + r() * 0.2,
    ph: [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28],
    ruf: 0.011 + r() * 0.012,
    rk: 21 + r() * 10,
    dents: [],
    cf: makeCreases(r, 8),
    cb: makeCreases(r, 8),
  };
  const nd = 2 + ((r() * 2) | 0);
  for (let i = 0; i < nd; i++) {
    P.dents.push([(r() - 0.5) * 1.3, (r() - 0.5) * 1.0, 0.07 + r() * 0.1, 0.028 + r() * 0.035]);
  }
  return P;
}

function buildPouchGeometry(P: PouchParams, width = PW, depth = PD, height = H0): THREE.BufferGeometry {
  const NS = 73;
  const S: number[] = [];
  const TR: number[] = [];
  for (let i = 0; i < NS; i++) S.push(Math.sin((-1 + (2 * i) / (NS - 1)) * (Math.PI / 2)));
  TR.push(-1, -0.965, -0.93, -0.895);
  for (let j = 0; j <= 60; j++) TR.push(SEAL * Math.sin((-1 + (2 * j) / 60) * (Math.PI / 2)));
  TR.push(0.895, 0.93, 0.965, 1);

  const NT = TR.length;
  const N = NS * NT;
  const pos = new Float32Array(N * 6);
  const uv = new Float32Array(N * 4);
  const meta = new Float32Array(N * 3);

  for (let j = 0; j < NT; j++) {
    for (let i = 0; i < NS; i++) {
      const s = S[i];
      const t = TR[j];
      const as = Math.abs(s);
      const at = Math.abs(t);
      const n = 5;
      const m = Math.max(as, at);
      const den = Math.pow(Math.pow(as, n) + Math.pow(at, n), 1 / n);
      const k = den > 1e-6 ? m / den : 1;
      const sx = s * k;
      const sz = t * k;
      const sealRow = at >= SEAL - 1e-6;

      let x = sx * width * (1 + P.bow * (1 - sz * sz) - P.taper * sz * sz) + P.shear * width * sz;
      x *= 1 + 0.025 * Math.sin(sz * 3.2 + P.ph[0]);
      let z = sz * depth + P.tilt * depth * sx + 0.016 * Math.sin(sx * 5 + P.ph[1]) * sstep(0.7, 1, Math.abs(sz));
      z *= 1 + 0.015 * Math.sin(sx * 2.6 + P.ph[2]);

      const qs = Math.pow(Math.max(0, 1 - Math.pow(as, 2.3)), 0.55);
      const qt = Math.pow(1 - sstep(0.38, SEAL, at), 0.85);
      const dome = 1 + 0.24 * Math.exp(-(s * s) / 0.35 - (t * t) / 0.5);
      let h = height * P.fill * qs * qt * dome * (1 + 0.1 * nz(sx, sz, P.seed));
      for (let kk = 0; kk < P.dents.length; kk++) {
        const dd = P.dents[kk];
        const d = ((s - dd[0]) * (s - dd[0]) + (t - dd[1]) * (t - dd[1])) / (dd[2] * dd[2]);
        h -= dd[3] * Math.exp(-d);
      }
      h = Math.max(0, h);

      const body = Math.min(1, h / 0.05 + 0.25) * (sealRow ? 0 : 1);
      const ruf =
        sstep(0.42, 0.8, at) *
        (1 - sstep(0.84, 0.9, at)) *
        P.ruf *
        Math.sin(s * P.rk + P.ph[3]) *
        (0.6 + 0.4 * Math.sin(s * 3.3 + P.ph[0]));
      const yc = P.curl * sz * sz + P.twist * sx * sz + ruf * 0.6 - 0.03 * sx * sx;

      let yf: number, yb: number;
      if (sealRow) {
        const ser = Math.sin(s * 90) * 0.0007;
        yf = yc + 0.007 + ser;
        yb = yc - 0.007 - ser;
      } else {
        yf = yc + h * (1 + P.a) + creaseVal(P.cf, s, t) * body + ruf * 0.5;
        yb = yc - h * (1 - P.a) - creaseVal(P.cb, s, t) * body - ruf * 0.5;
        if (yf - yb < 0.016) {
          const md = (yf + yb) / 2;
          yf = md + 0.008;
          yb = md - 0.008;
        }
      }

      const v = j * NS + i;
      pos[v * 3] = x;
      pos[v * 3 + 1] = yf;
      pos[v * 3 + 2] = z;
      pos[(N + v) * 3] = x;
      pos[(N + v) * 3 + 1] = yb;
      pos[(N + v) * 3 + 2] = z;
      meta[v * 3] = s;
      meta[v * 3 + 1] = t;
      meta[v * 3 + 2] = sealRow ? 1 : 0;

      if (sealRow) {
        const su = (s + 1) * 3;
        const sv = (at - SEAL) / (1 - SEAL);
        uv[v * 2] = su;
        uv[v * 2 + 1] = sv;
        uv[(N + v) * 2] = su;
        uv[(N + v) * 2 + 1] = sv;
      } else {
        uv[v * 2] = (s + 1) / 2;
        uv[v * 2 + 1] = (1 - t) / 2;
        uv[(N + v) * 2] = (1 - s) / 2;
        uv[(N + v) * 2 + 1] = (1 - t) / 2;
      }
    }
  }

  const gF: number[] = [];
  const gB: number[] = [];
  const gS: number[] = [];
  for (let j = 0; j < NT - 1; j++) {
    for (let i = 0; i < NS - 1; i++) {
      const a = j * NS + i;
      const b = a + 1;
      const c = a + NS;
      const dq = c + 1;
      const sealCell = TR[j + 1] <= -SEAL + 1e-6 || TR[j] >= SEAL - 1e-6;
      if (sealCell) {
        gS.push(a, c, b, b, c, dq, N + a, N + b, N + c, N + b, N + dq, N + c);
      } else {
        gF.push(a, c, b, b, c, dq);
        gB.push(N + a, N + b, N + c, N + b, N + dq, N + c);
      }
    }
  }

  const idx = gF.concat(gB, gS);
  const dup: Record<number, number> = {};
  const extraPos: number[] = [];
  const extraUv: number[] = [];
  const nBase = 2 * N;
  let nExtra = 0;

  function dupVert(vi: number): number {
    if (dup[vi] !== undefined) return dup[vi];
    const o = nBase + nExtra++;
    const f = vi >= N;
    const v = f ? vi - N : vi;
    const s = meta[v * 3];
    const t = meta[v * 3 + 1];
    extraPos.push(pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]);
    extraUv.push(f ? (1 - s) / 2 : (s + 1) / 2, (1 - t) / 2);
    dup[vi] = o;
    return o;
  }

  const nF = gF.length;
  const nB = gB.length;
  for (let q = 0; q < nF + nB; q++) {
    const vi = idx[q];
    const vv = vi >= N ? vi - N : vi;
    if (meta[vv * 3 + 2] === 1) idx[q] = dupVert(vi);
  }

  const tot = nBase + nExtra;
  const P3 = new Float32Array(tot * 3);
  const U2 = new Float32Array(tot * 2);
  P3.set(pos);
  U2.set(uv);
  for (let q = 0; q < extraPos.length; q++) P3[nBase * 3 + q] = extraPos[q];
  for (let q = 0; q < extraUv.length; q++) U2[nBase * 2 + q] = extraUv[q];

  const pairs: number[] = [];
  for (let j = 0; j < NT; j++) {
    for (let i = 0; i < NS; i++) {
      if (i === 0 || i === NS - 1 || j === 0 || j === NT - 1) pairs.push(j * NS + i);
    }
  }
  const dupPairs: Array<[number, number]> = [];
  for (const key in dup) {
    dupPairs.push([+key, dup[key]]);
  }

  function normalsFor(P3x: Float32Array): Float32Array {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P3x, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const nn = g.attributes.normal.array as Float32Array;
    for (let e = 0; e < pairs.length; e++) {
      const a2 = pairs[e];
      const b2 = N + a2;
      const X = nn[a2 * 3] + nn[b2 * 3];
      const Y = nn[a2 * 3 + 1] + nn[b2 * 3 + 1];
      const Z = nn[a2 * 3 + 2] + nn[b2 * 3 + 2];
      const l = Math.hypot(X, Y, Z) || 1;
      nn[a2 * 3] = nn[b2 * 3] = X / l;
      nn[a2 * 3 + 1] = nn[b2 * 3 + 1] = Y / l;
      nn[a2 * 3 + 2] = nn[b2 * 3 + 2] = Z / l;
    }
    for (let e = 0; e < dupPairs.length; e++) {
      const s1 = dupPairs[e][0];
      const s2 = dupPairs[e][1];
      nn[s2 * 3] = nn[s1 * 3];
      nn[s2 * 3 + 1] = nn[s1 * 3 + 1];
      nn[s2 * 3 + 2] = nn[s1 * 3 + 2];
    }
    return nn;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P3, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(U2, 2));
  geo.setIndex(idx);
  geo.addGroup(0, gF.length, 0);
  geo.addGroup(gF.length, gB.length, 1);
  geo.addGroup(gF.length + gB.length, gS.length, 2);
  geo.setAttribute('normal', new THREE.BufferAttribute(normalsFor(P3), 3));

  function morph(fn: (x: number, y: number, z: number) => [number, number, number]): Float32Array {
    const M = new Float32Array(P3.length);
    for (let v2 = 0; v2 < tot; v2++) {
      const r2 = fn(P3[v2 * 3], P3[v2 * 3 + 1], P3[v2 * 3 + 2]);
      M[v2 * 3] = r2[0];
      M[v2 * 3 + 1] = r2[1];
      M[v2 * 3 + 2] = r2[2];
    }
    return M;
  }

  const m0 = morph((x, y, z) => {
    const e = 1 - Math.min(1, (x * x) / (width * width) + (z * z) / (depth * depth));
    return [x * (1.07 + 0.05 * (1 - e)), y * 0.5, z * (1.045 + 0.03 * (1 - e))];
  });
  const m1 = morph((x, y, z) => {
    const bw = Math.max(0, 1 - (Math.abs(z) / depth) * 1.1);
    return [x * 0.93, y * 1.38 + 0.022 * Math.sin(x * 16 + z * 13 + P.seed) * bw, z * 0.94];
  });
  const m2 = morph((x, y, z) => [
    x + 0.1 * width * (z / depth),
    y + 0.06 * (x / width) * (z / depth) - 0.015 * Math.sin(x * 9 + P.seed),
    z + 0.015 * (x / width),
  ]);

  geo.morphAttributes.position = [
    new THREE.BufferAttribute(m0, 3),
    new THREE.BufferAttribute(m1, 3),
    new THREE.BufferAttribute(m2, 3),
  ];
  geo.morphAttributes.normal = [m0, m1, m2].map((M) => new THREE.BufferAttribute(normalsFor(M), 3));
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius *= 1.2;
  return geo;
}

function makeCrinkle(P: PouchParams, front: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d')!;
  const r = seeded(P.seed * 131 + (front ? 1 : 2));
  x.fillStyle = '#808080';
  x.fillRect(0, 0, 512, 512);
  x.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const cx = r() * 512;
    const cy = r() * 512;
    const rad = 50 + r() * 120;
    const gg = x.createRadialGradient(cx, cy, 2, cx, cy, rad);
    const sh = r() < 0.5 ? 255 : 0;
    gg.addColorStop(0, `rgba(${sh},${sh},${sh},.10)`);
    gg.addColorStop(1, `rgba(${sh},${sh},${sh},0)`);
    x.fillStyle = gg;
    x.fillRect(0, 0, 512, 512);
  }
  for (let i = 0; i < 1500; i++) {
    const a = r() * 6.283;
    const l = 5 + r() * 34;
    const px = r() * 512;
    const py = r() * 512;
    const w = r() > 0.5;
    x.strokeStyle = `rgba(${w ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.07})`;
    x.lineWidth = 0.8 + r() * 1.4;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
    x.stroke();
  }
  const list = front ? P.cf : P.cb;
  const cp = (s: number, t: number): [number, number] => {
    const u = front ? (s + 1) / 2 : (1 - s) / 2;
    return [(u * 0.97 + 0.015) * 512, (((1 + t) / 2) * 0.97 + 0.015) * 512];
  };
  for (let cr = 0; cr < list.length; cr++) {
    const c0 = list[cr];
    for (let side = -1; side <= 1; side += 2) {
      x.beginPath();
      for (let st = 0; st <= 18; st++) {
        const al = st / 18;
        const pp = side * c0.sig * 0.9 - c0.cv * al * (1 - al) * c0.len * -1;
        const ss = c0.x0 + c0.dx * al * c0.len - c0.dz * pp;
        const tt = c0.z0 + c0.dz * al * c0.len + c0.dx * pp;
        const q = cp(ss, tt);
        if (st === 0) x.moveTo(q[0], q[1]);
        else x.lineTo(q[0], q[1]);
      }
      x.strokeStyle = side < 0 ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.4)';
      x.lineWidth = 1.3;
      x.stroke();
    }
    for (let i = 0; i < 14; i++) {
      const al2 = r() * 0.9;
      const ss2 = c0.x0 + c0.dx * al2 * c0.len;
      const tt2 = c0.z0 + c0.dz * al2 * c0.len;
      const q2 = cp(ss2, tt2);
      const ang = Math.atan2(c0.dz, c0.dx) + (r() - 0.5) * 0.9;
      const ll = 6 + r() * 16;
      x.strokeStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},.25)`;
      x.lineWidth = 0.7;
      x.beginPath();
      x.moveTo(q2[0], q2[1]);
      x.lineTo(q2[0] + Math.cos(ang) * ll, q2[1] + Math.sin(ang) * ll);
      x.stroke();
    }
  }
  const c2 = document.createElement('canvas');
  c2.width = c2.height = 256;
  c2.getContext('2d')!.drawImage(c, 0, 0, 256, 256);
  x.globalAlpha = 1;
  x.drawImage(c2, 0, 0, 512, 512);
  const t2 = new THREE.CanvasTexture(c);
  t2.wrapS = t2.wrapT = THREE.RepeatWrapping;
  t2.anisotropy = 4;
  return t2;
}

function makeSealBump(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = '#808080';
  x.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 64; i += 6) {
    x.fillStyle = 'rgba(255,255,255,.3)';
    x.fillRect(0, i, 128, 2);
    x.fillStyle = 'rgba(0,0,0,.25)';
    x.fillRect(0, i + 3, 128, 2);
  }
  for (let i = 0; i < 128; i += 4) {
    x.fillStyle = 'rgba(0,0,0,.18)';
    x.fillRect(i, 0, 1, 64);
  }
  for (let i = 0; i < 300; i++) {
    x.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},.08)`;
    x.fillRect(Math.random() * 128, Math.random() * 64, 1 + Math.random() * 10, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeMilkFrontTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const x = c.getContext('2d')!;
  // Crisp white polyethylene background
  x.fillStyle = '#f8f8f6';
  x.fillRect(0, 0, 512, 512);

  // Nandini-inspired deep royal blue top & bottom bands
  x.fillStyle = '#13479e';
  x.fillRect(0, 0, 512, 86);
  x.fillRect(0, 426, 512, 86);

  // Gold/yellow accent stripe
  x.fillStyle = '#eab308';
  x.fillRect(0, 86, 512, 12);
  x.fillRect(0, 414, 512, 12);

  // Central blue oval crest
  x.fillStyle = '#13479e';
  x.beginPath();
  x.ellipse(256, 225, 162, 76, 0, 0, Math.PI * 2);
  x.fill();

  x.strokeStyle = '#ffffff';
  x.lineWidth = 4;
  x.beginPath();
  x.ellipse(256, 225, 152, 67, 0, 0, Math.PI * 2);
  x.stroke();

  // Brand text
  x.fillStyle = '#ffffff';
  x.font = 'bold 52px Georgia, serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('Nandini', 256, 222);

  x.fillStyle = '#13479e';
  x.font = 'bold 26px system-ui, sans-serif';
  x.fillText('PASTEURISED TONED MILK', 256, 336);

  x.fillStyle = '#dc2626';
  x.font = 'bold 30px system-ui, sans-serif';
  x.fillText('500 ml', 256, 382);

  // Top band text
  x.fillStyle = '#ffffff';
  x.font = 'bold 22px system-ui, sans-serif';
  x.fillText('KOLAR FARM FRESH', 256, 44);
  x.fillText('HALLI SANTHE POOL', 256, 470);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.repeat.set(0.97, 0.97);
  t.offset.set(0.015, 0.015);
  return t;
}

function makeMilkBackTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = '#f6f6f3';
  x.fillRect(0, 0, 512, 512);

  x.fillStyle = '#13479e';
  x.fillRect(0, 0, 512, 74);
  x.fillRect(0, 438, 512, 74);

  x.fillStyle = '#1e293b';
  x.font = 'bold 24px system-ui, sans-serif';
  x.textAlign = 'center';
  x.fillText('NUTRITION INFORMATION', 256, 130);

  x.strokeStyle = '#13479e';
  x.lineWidth = 3;
  x.strokeRect(72, 158, 368, 190);

  x.font = '20px system-ui, sans-serif';
  x.textAlign = 'left';
  const rows = [
    ['Energy', '58 kcal'],
    ['Fat (Min)', '3.0 g'],
    ['Protein', '3.0 g'],
    ['Carbohydrate', '4.7 g'],
    ['Calcium', '120 mg'],
  ];
  rows.forEach(([k, v], idx) => {
    const y = 192 + idx * 34;
    x.fillStyle = '#334155';
    x.fillText(k, 94, y);
    x.fillStyle = '#0f172a';
    x.fillText(v, 330, y);
  });

  // Barcode motif
  x.fillStyle = '#0f172a';
  for (let bx = 176; bx < 336; bx += 6) {
    const w = (bx * 7) % 3 === 0 ? 4 : 2;
    x.fillRect(bx, 370, w, 44);
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.repeat.set(0.97, 0.97);
  t.offset.set(0.015, 0.015);
  return t;
}

/* ============================================================================
   2. COOKING OIL (1L Cold-Pressed Sunflower Oil Bottle)
   ============================================================================ */
function makeBottleLabelTex(
  bg: string,
  accent: string,
  title: string,
  subtitle: string,
  badge: string
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = bg;
  x.fillRect(0, 0, 512, 256);

  x.fillStyle = accent;
  x.fillRect(0, 0, 512, 24);
  x.fillRect(0, 232, 512, 24);

  x.strokeStyle = accent;
  x.lineWidth = 4;
  x.strokeRect(24, 38, 464, 180);

  x.fillStyle = accent;
  x.font = 'bold 42px Georgia, serif';
  x.textAlign = 'center';
  x.fillText(title, 256, 108);

  x.fillStyle = '#2a2118';
  x.font = 'bold 24px system-ui, sans-serif';
  x.fillText(subtitle, 256, 154);

  x.fillStyle = accent;
  x.font = 'bold 22px monospace';
  x.fillText(badge, 256, 196);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function buildOilBottleGeometry(): {
  bodyGeo: THREE.LatheGeometry;
  labelGeo: THREE.CylinderGeometry;
  capGeo: THREE.CylinderGeometry;
} {
  // Bottle centered vertically around y = 0, total height ~1.48, radius ~0.34
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.72),
    new THREE.Vector2(0.31, -0.72),
    new THREE.Vector2(0.34, -0.66),
    new THREE.Vector2(0.34, -0.22),
    new THREE.Vector2(0.31, -0.04),
    new THREE.Vector2(0.34, 0.16),
    new THREE.Vector2(0.32, 0.34),
    new THREE.Vector2(0.16, 0.52),
    new THREE.Vector2(0.12, 0.62),
    new THREE.Vector2(0.12, 0.7),
    new THREE.Vector2(0.0, 0.7),
  ];
  const bodyGeo = new THREE.LatheGeometry(pts, 28);
  const labelGeo = new THREE.CylinderGeometry(0.344, 0.344, 0.48, 28, 1, true);
  const capGeo = new THREE.CylinderGeometry(0.135, 0.145, 0.16, 20);
  return { bodyGeo, labelGeo, capGeo };
}

/* ============================================================================
   3. SHAMPOO (1L Herbal Shikakai & Hibiscus Bottle)
   ============================================================================ */
function buildShampooBottleGeometry(): {
  bodyGeo: THREE.LatheGeometry;
  labelGeo: THREE.CylinderGeometry;
  capGeo: THREE.CylinderGeometry;
} {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.7),
    new THREE.Vector2(0.29, -0.7),
    new THREE.Vector2(0.33, -0.62),
    new THREE.Vector2(0.33, 0.25),
    new THREE.Vector2(0.27, 0.44),
    new THREE.Vector2(0.13, 0.56),
    new THREE.Vector2(0.13, 0.66),
    new THREE.Vector2(0.0, 0.66),
  ];
  const bodyGeo = new THREE.LatheGeometry(pts, 28);
  const labelGeo = new THREE.CylinderGeometry(0.334, 0.334, 0.56, 28, 1, true);
  const capGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.18, 20);
  return { bodyGeo, labelGeo, capGeo };
}

/* ============================================================================
   4 & 5. RICE & WHEAT SACKS (Woven burlap / kraft grain pillow sacks)
   ============================================================================ */
function makeGrainSackTex(
  baseColor: string,
  stripeColor: string,
  textColor: string,
  title: string,
  subtitle: string
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = baseColor;
  x.fillRect(0, 0, 512, 512);

  // Woven burlap/poly crosshatch lines
  x.strokeStyle = 'rgba(80, 55, 25, 0.08)';
  x.lineWidth = 2;
  for (let i = 0; i < 512; i += 8) {
    x.beginPath();
    x.moveTo(i, 0);
    x.lineTo(i, 512);
    x.stroke();
    x.beginPath();
    x.moveTo(0, i);
    x.lineTo(512, i);
    x.stroke();
  }

  // Top & bottom stitched bands
  x.fillStyle = stripeColor;
  x.fillRect(0, 36, 512, 28);
  x.fillRect(0, 448, 512, 28);

  // Decorative emblem frame
  x.strokeStyle = stripeColor;
  x.lineWidth = 6;
  x.strokeRect(58, 118, 396, 276);

  x.fillStyle = textColor;
  x.font = 'bold 44px Georgia, serif';
  x.textAlign = 'center';
  x.fillText(title, 256, 218);

  x.fillStyle = stripeColor;
  x.font = 'bold 26px system-ui, sans-serif';
  x.fillText(subtitle, 256, 278);

  x.fillStyle = '#4a3d28';
  x.font = 'bold 24px monospace';
  x.fillText('1 KG · HALLI SANTHE', 256, 340);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.repeat.set(0.97, 0.97);
  t.offset.set(0.015, 0.015);
  return t;
}

function makeWovenBumpTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#808080';
  x.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 6) {
    for (let x0 = 0; x0 < 256; x0 += 6) {
      const checker = ((x0 / 6 + y / 6) | 0) % 2 === 0;
      x.fillStyle = checker ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.22)';
      x.fillRect(x0, y, 5, 5);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  return t;
}

/* ============================================================================
   CREATE ITEM POOL (caches geometries/materials & spawns physics-ready items)
   ============================================================================ */
export function createCrateItemPool(): CrateItemPool {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- Milk Pouch Variants ---
  const milkFrontTex = track(makeMilkFrontTex());
  const milkBackTex = track(makeMilkBackTex());
  const sealBump = track(makeSealBump());
  const sealMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0.58, 0.58, 0.57),
      roughness: 0.8,
      roughnessMap: sealBump,
      bumpMap: sealBump,
      bumpScale: 0.07,
      clearcoat: 0.15,
      clearcoatRoughness: 0.4,
      envMapIntensity: 0.4,
    })
  );

  const milkVariants: Array<{ geo: THREE.BufferGeometry; mats: THREE.Material[] }> = [];
  for (let v = 0; v < NV; v++) {
    const P = variantParams(v + 3);
    const geo = track(buildPouchGeometry(P, PW, PD, H0));
    const crinkleF = track(makeCrinkle(P, true));
    const crinkleB = track(makeCrinkle(P, false));
    const matF = track(
      new THREE.MeshPhysicalMaterial({
        map: milkFrontTex,
        color: new THREE.Color(0.6, 0.6, 0.59),
        roughness: 1,
        roughnessMap: crinkleF,
        bumpMap: crinkleF,
        bumpScale: 0.1,
        clearcoat: 0.22,
        clearcoatRoughness: 0.32,
        envMapIntensity: 0.4,
      })
    );
    const matB = track(
      new THREE.MeshPhysicalMaterial({
        map: milkBackTex,
        color: new THREE.Color(0.6, 0.6, 0.59),
        roughness: 1,
        roughnessMap: crinkleB,
        bumpMap: crinkleB,
        bumpScale: 0.1,
        clearcoat: 0.22,
        clearcoatRoughness: 0.32,
        envMapIntensity: 0.4,
      })
    );
    milkVariants.push({ geo, mats: [matF, matB, sealMat] });
  }

  // --- Cooking Oil Bottle ---
  const oilGeos = buildOilBottleGeometry();
  track(oilGeos.bodyGeo);
  track(oilGeos.labelGeo);
  track(oilGeos.capGeo);
  const oilLabelTex = track(
    makeBottleLabelTex('#fffbeb', '#b45309', 'SUNFLOWER', 'COLD-PRESSED OIL', '1 LITRE')
  );
  const oilBodyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xe6a117).convertSRGBToLinear(),
      roughness: 0.18,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 0.8,
    })
  );
  const oilLabelMat = track(
    new THREE.MeshStandardMaterial({
      map: oilLabelTex,
      roughness: 0.45,
    })
  );
  const oilCapMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x1f5c3a).convertSRGBToLinear(),
      roughness: 0.4,
    })
  );

  // --- Shampoo Bottle ---
  const shampooGeos = buildShampooBottleGeometry();
  track(shampooGeos.bodyGeo);
  track(shampooGeos.labelGeo);
  track(shampooGeos.capGeo);
  const shampooLabelTex = track(
    makeBottleLabelTex('#f4efe4', '#1c5442', 'SHIKAKAI', 'HIBISCUS SHAMPOO', '1 LITRE')
  );
  const shampooBodyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0x1f7a5c).convertSRGBToLinear(),
      roughness: 0.26,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.65,
    })
  );
  const shampooLabelMat = track(
    new THREE.MeshStandardMaterial({
      map: shampooLabelTex,
      roughness: 0.5,
    })
  );
  const shampooCapMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xe8dec8).convertSRGBToLinear(),
      roughness: 0.38,
    })
  );

  // --- Rice & Wheat Woven Sacks ---
  const wovenBump = track(makeWovenBumpTex());
  const riceTex = track(
    makeGrainSackTex('#f5eedc', '#991b1b', '#1e293b', 'SONA MASOORI', 'AGED RAW RICE')
  );
  const wheatTex = track(
    makeGrainSackTex('#dfc494', '#166534', '#3b2410', 'SHARBATI', 'WHOLE WHEAT')
  );

  const riceVariants: Array<{ geo: THREE.BufferGeometry; mats: THREE.Material[] }> = [];
  const wheatVariants: Array<{ geo: THREE.BufferGeometry; mats: THREE.Material[] }> = [];

  for (let v = 0; v < 3; v++) {
    const P = variantParams(v + 21);
    P.fill = 1.08;
    const sackGeo = track(buildPouchGeometry(P, 0.76, 0.74, 0.27));
    const riceMat = track(
      new THREE.MeshStandardMaterial({
        map: riceTex,
        roughness: 0.88,
        bumpMap: wovenBump,
        bumpScale: 0.08,
        envMapIntensity: 0.25,
      })
    );
    const riceSeal = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xe6dcc5).convertSRGBToLinear(),
        roughness: 0.9,
        bumpMap: wovenBump,
        bumpScale: 0.05,
      })
    );
    riceVariants.push({ geo: sackGeo, mats: [riceMat, riceMat, riceSeal] });

    const wheatMat = track(
      new THREE.MeshStandardMaterial({
        map: wheatTex,
        roughness: 0.9,
        bumpMap: wovenBump,
        bumpScale: 0.09,
        envMapIntensity: 0.25,
      })
    );
    const wheatSeal = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0xcab080).convertSRGBToLinear(),
        roughness: 0.92,
        bumpMap: wovenBump,
        bumpScale: 0.05,
      })
    );
    wheatVariants.push({ geo: sackGeo, mats: [wheatMat, wheatMat, wheatSeal] });
  }

  function spawnItem(
    material: MaterialType,
    physicsMat: CANNON.Material,
    variantIndex: number
  ): CrateItemAsset {
    const rand = Math.random;

    if (material === 'cooking_oil' || material === 'shampoo') {
      const isOil = material === 'cooking_oil';
      const geos = isOil ? oilGeos : shampooGeos;
      const bodyMat = isOil ? oilBodyMat : shampooBodyMat;
      const labelMat = isOil ? oilLabelMat : shampooLabelMat;
      const capMat = isOil ? oilCapMat : shampooCapMat;

      const group = new THREE.Group();
      const bodyMesh = new THREE.Mesh(geos.bodyGeo, bodyMat);
      bodyMesh.castShadow = bodyMesh.receiveShadow = true;
      group.add(bodyMesh);

      const labelMesh = new THREE.Mesh(geos.labelGeo, labelMat);
      labelMesh.position.y = isOil ? -0.14 : -0.08;
      labelMesh.rotation.y = Math.PI * 0.25;
      labelMesh.castShadow = labelMesh.receiveShadow = true;
      group.add(labelMesh);

      const capMesh = new THREE.Mesh(geos.capGeo, capMat);
      capMesh.position.y = isOil ? 0.74 : 0.71;
      capMesh.castShadow = capMesh.receiveShadow = true;
      group.add(capMesh);

      const scale = 0.94 + rand() * 0.1;
      group.scale.setScalar(scale);

      const body = new CANNON.Body({
        mass: 0.45,
        material: physicsMat,
        linearDamping: 0.25,
        angularDamping: 0.5,
        allowSleep: true,
        sleepSpeedLimit: 0.3,
        sleepTimeLimit: 0.5,
      });
      body.addShape(new CANNON.Cylinder(0.34 * scale, 0.34 * scale, 1.44 * scale, 12));

      return { mesh: group, body, kx: scale, kz: scale, hasMorphs: false, isPouch: false };
    }

    if (material === 'rice' || material === 'wheat') {
      const list = material === 'rice' ? riceVariants : wheatVariants;
      const V = list[variantIndex % list.length];
      const kx = 0.95 + rand() * 0.12;
      const kz = 0.95 + rand() * 0.12;
      const ky = 0.95 + rand() * 0.15;

      const mesh = new THREE.Mesh(V.geo, V.mats);
      mesh.scale.set(kx, ky, kz);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      const body = new CANNON.Body({
        mass: 0.45,
        material: physicsMat,
        linearDamping: 0.32,
        angularDamping: 0.65,
        allowSleep: true,
        sleepSpeedLimit: 0.3,
        sleepTimeLimit: 0.5,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.62 * kx, 0.2 * ky, 0.56 * kz)));
      (
        [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ] as const
      ).forEach((c) => {
        body.addShape(new CANNON.Sphere(0.2 * ky), new CANNON.Vec3(c[0] * 0.54 * kx, 0, c[1] * 0.5 * kz));
      });

      return { mesh, body, kx, kz, hasMorphs: true, isPouch: false };
    }

    // Default: 'milk' pouch
    const V = milkVariants[variantIndex % milkVariants.length];
    const kx = 0.94 + rand() * 0.14;
    const kz = 0.94 + rand() * 0.12;
    const ky = 0.9 + rand() * 0.2;
    const mesh = new THREE.Mesh(V.geo, V.mats);
    mesh.scale.set(kx, ky, kz);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const body = new CANNON.Body({
      mass: 0.25,
      material: physicsMat,
      linearDamping: 0.25,
      angularDamping: 0.55,
      allowSleep: true,
      sleepSpeedLimit: 0.3,
      sleepTimeLimit: 0.5,
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.56 * kx, 0.15 * ky, 0.5 * kz)));
    (
      [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const
    ).forEach((c) => {
      body.addShape(new CANNON.Sphere(0.17 * ky), new CANNON.Vec3(c[0] * 0.5 * kx, 0, c[1] * 0.46 * kz));
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.5 * kx, 0.02 * ky, 0.09 * kz)), new CANNON.Vec3(0, 0, 0.69 * kz));
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.5 * kx, 0.02 * ky, 0.09 * kz)), new CANNON.Vec3(0, 0, -0.69 * kz));

    return { mesh, body, kx, kz, hasMorphs: true, isPouch: true };
  }

  return {
    spawnItem,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
