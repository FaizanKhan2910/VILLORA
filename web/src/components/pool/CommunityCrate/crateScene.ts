import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import type { MaterialType } from '../../../types/pool';
import { createCrateItemPool, type CrateItemAsset } from './crateItems';

export const CRATE_CAPACITY = 12;
const MAX_STACK_ITEMS = 32;

const L = 5.2;
const W = 3.6;
const H = 2.6;
const KS = [170, 120, 90];
const KD = [9, 7, 6];

interface ActiveItem extends CrateItemAsset {
  s: [number, number, number];
  v: [number, number, number];
  landed: boolean;
  age: number;
  seed: number;
}

interface LeavingItem {
  mesh: THREE.Object3D;
  t: number;
  y0: number;
  dir: number;
  materials: THREE.Material[];
}

export interface CrateSceneController {
  setMaterial: (material: MaterialType) => void;
  setTargetCount: (count: number) => void;
  triggerDrop: (targetCount: number) => void;
  resize: () => void;
  dispose: () => void;
}

function collectMeshMaterials(obj: THREE.Object3D): THREE.Material[] {
  const mats: THREE.Material[] = [];
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (Array.isArray(child.material)) {
        const cloned = child.material.map((m) => m.clone());
        child.material = cloned;
        mats.push(...cloned);
      } else if (child.material) {
        const cloned = child.material.clone();
        child.material = cloned;
        mats.push(cloned);
      }
    }
  });
  return mats;
}

export function mountCrateScene(
  container: HTMLElement,
  initialMaterial: MaterialType,
  initialCount: number,
  onWebGLError?: () => void
): CrateSceneController | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    onWebGLError?.();
    return null;
  }

  const reduce =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rand = Math.random;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1.25, 0.5, 60);
  const baseDir = new THREE.Vector3(0.5, 0.9, 0.75).normalize();
  const baseAzimuth = Math.atan2(baseDir.x, baseDir.z);
  const baseHoriz = Math.hypot(baseDir.x, baseDir.z);
  const baseY = baseDir.y;
  let azimuth = baseAzimuth;
  let azimuthVel = 0;
  let camDist = 14.5;
  const camDir = baseDir.clone();
  const look = new THREE.Vector3(0, 1, 0);

  function updateCameraTransform() {
    camDir.set(Math.sin(azimuth) * baseHoriz, baseY, Math.cos(azimuth) * baseHoriz).normalize();
    camera.position.copy(camDir).multiplyScalar(camDist).add(look);
    camera.lookAt(look);
  }

  // Soft studio environment for plastic reflections
  const pm = new THREE.PMREMGenerator(renderer);
  const es = new THREE.Scene();
  es.background = new THREE.Color(0x8d877d);
  const envGeos: THREE.BufferGeometry[] = [];
  const envMats: THREE.Material[] = [];
  [
    [0, 9, 0, 14, 14, 5],
    [9, 4, 3, 8, 8, 3],
    [-8, 5, 6, 8, 8, 2.2],
    [0, 3, -9, 12, 6, 1.6],
  ].forEach((a) => {
    const g = new THREE.PlaneGeometry(a[3], a[4]);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(a[5], a[5], a[5] * 0.96),
      side: THREE.DoubleSide,
    });
    envGeos.push(g);
    envMats.push(mat);
    const m = new THREE.Mesh(g, mat);
    m.position.set(a[0], a[1], a[2]);
    m.lookAt(0, 0, 0);
    es.add(m);
  });
  const envTex = pm.fromScene(es, 0.04).texture;
  scene.environment = envTex;
  envGeos.forEach((g) => g.dispose());
  envMats.forEach((m) => m.dispose());
  pm.dispose();

  scene.add(new THREE.HemisphereLight(0xfff6e8, 0xb8a98f, 0.35));
  const sun = new THREE.DirectionalLight(0xfff1de, 0.85);
  sun.position.set(5, 10, 6);
  sun.castShadow = true;
  const ss = window.innerWidth < 700 ? 1024 : 2048;
  sun.shadow.mapSize.set(ss, ss);
  const sc = sun.shadow.camera;
  sc.left = -7;
  sc.right = 7;
  sc.top = 7;
  sc.bottom = -7;
  sc.near = 1;
  sc.far = 30;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  scene.add(sun);

  // Ground: shadow catcher + soft contact shadow
  const gndGeo = new THREE.PlaneGeometry(40, 40);
  const gndMat = new THREE.ShadowMaterial({ opacity: 0.22 });
  const gnd = new THREE.Mesh(gndGeo, gndMat);
  gnd.rotation.x = -Math.PI / 2;
  gnd.receiveShadow = true;
  scene.add(gnd);

  const contactTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 10, 64, 64, 64);
    g.addColorStop(0, 'rgba(30,12,6,.65)');
    g.addColorStop(0.6, 'rgba(30,12,6,.22)');
    g.addColorStop(1, 'rgba(30,12,6,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const contactGeo = new THREE.PlaneGeometry(L + 2.2, W + 2.2);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
  });
  const contactMesh = new THREE.Mesh(contactGeo, contactMat);
  contactMesh.rotation.x = -Math.PI / 2;
  contactMesh.position.y = 0.01;
  scene.add(contactMesh);

  // Plastic surface grain
  const grain = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d')!;
    const d = x.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = 150 + rand() * 80;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
      d.data[i + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    return t;
  })();

  const redMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xc8161d).convertSRGBToLinear(),
    roughness: 0.45,
    roughnessMap: grain,
    bumpMap: grain,
    bumpScale: 0.2,
    envMapIntensity: 0.4,
  });

  // Crate geometry: rims, ribs, vents, handle cut-outs, corner posts
  const crate = new THREE.Group();
  scene.add(crate);
  const crateGeos: THREE.BufferGeometry[] = [];
  function part(w: number, h: number, d: number, x: number, y: number, z: number) {
    const g = new THREE.BoxGeometry(w, h, d);
    crateGeos.push(g);
    const m = new THREE.Mesh(g, redMat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    crate.add(m);
  }
  part(L - 0.1, 0.14, W - 0.1, 0, 0.1, 0);
  for (let s = -1; s <= 1; s += 2) {
    const zc = s * (W / 2 - 0.09);
    const xc = s * (L / 2 - 0.09);
    part(L, 0.38, 0.2, 0, 0.19, zc);
    part(L, 0.26, 0.26, 0, H - 0.13, s * (W / 2 - 0.12));
    part(L, 0.1, 0.2, 0, 1.35, zc);
    for (let n = 17, i = 0; i < n; i++) {
      part(0.1, H - 0.64, 0.16, -L / 2 + 0.25 + (i * (L - 0.5)) / (n - 1), (0.38 + H - 0.26) / 2, zc);
    }
    part(0.2, 0.38, W, xc, 0.19, 0);
    part(0.26, 0.26, W, s * (L / 2 - 0.12), H - 0.13, 0);
    part(0.2, 0.1, W, xc, 1.35, 0);
    for (let n = 11, i = 0; i < n; i++) {
      part(0.16, H - 0.64, 0.1, xc, (0.38 + H - 0.26) / 2, -W / 2 + 0.25 + (i * (W - 0.5)) / (n - 1));
    }
    part(0.26, 0.55, 0.2, xc, H + 0.2, -0.95);
    part(0.26, 0.55, 0.2, xc, H + 0.2, 0.95);
    part(0.26, 0.14, 2.1, xc, H + 0.5, 0);
    for (let t = -1; t <= 1; t += 2) {
      part(0.38, H, 0.38, s * (L / 2 - 0.19), H / 2, t * (W / 2 - 0.19));
    }
  }

  // Physics
  const world = new CANNON.World();
  world.gravity.set(0, -30, 0);
  world.allowSleep = true;
  world.solver = new CANNON.GSSolver();
  (world.solver as CANNON.GSSolver).iterations = 14;
  world.broadphase = new CANNON.NaiveBroadphase();

  const physMat = new CANNON.Material('p');
  world.addContactMaterial(
    new CANNON.ContactMaterial(physMat, physMat, {
      friction: 0.7,
      restitution: 0.015,
      contactEquationStiffness: 4e6,
      contactEquationRelaxation: 6,
    })
  );

  function wall(hx: number, hy: number, hz: number, x: number, y: number, z: number) {
    const b = new CANNON.Body({ mass: 0, material: physMat });
    b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
    b.position.set(x, y, z);
    world.addBody(b);
  }
  wall(L / 2, 0.1, W / 2, 0, 0.07, 0);
  wall(L / 2, H / 2, 0.1, 0, H / 2, W / 2 - 0.1);
  wall(L / 2, H / 2, 0.1, 0, H / 2, -W / 2 + 0.1);
  wall(0.1, H / 2, W / 2, L / 2 - 0.1, H / 2, 0);
  wall(0.1, H / 2, W / 2, -L / 2 + 0.1, H / 2, 0);

  const itemPool = createCrateItemPool();
  let currentMaterial: MaterialType = initialMaterial;
  const items: ActiveItem[] = [];
  const leaving: LeavingItem[] = [];
  let timers: number[] = [];
  let pending = 0;
  let dirty = true;
  let raf = 0;
  let last = 0;
  let bag: number[] = [];
  let disposed = false;

  function nextVariant(): number {
    if (!bag.length) {
      bag = [0, 1, 2, 3, 4];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = (rand() * (i + 1)) | 0;
        const t = bag[i];
        bag[i] = bag[j];
        bag[j] = t;
      }
    }
    return bag.pop()!;
  }

  // Lightweight flat-plate air drag & liquid settling
  const tmpN = new CANNON.Vec3();
  const tmpO = new CANNON.Vec3();
  const tmpF = new CANNON.Vec3();
  const tmpW = new CANNON.Vec3();

  world.addEventListener('preStep', () => {
    for (const p of items) {
      const b = p.body;
      if (b.sleepState === CANNON.Body.SLEEPING) continue;
      tmpN.set(0, 1, 0);
      b.quaternion.vmult(tmpN, tmpN);

      if (p.landed && p.hasMorphs) {
        const sg = tmpN.y >= 0 ? 1 : -1;
        const mv = Math.min(1, (b.velocity.length() + b.angularVelocity.length()) / 0.8);
        const k = 1.4 * mv * (1 - Math.abs(tmpN.y));
        if (k > 0.02) {
          b.torque.x += -tmpN.z * sg * k;
          b.torque.z += tmpN.x * sg * k;
        }
      }

      const bp = b.position;
      if (bp.y > H - 0.5) {
        const ex = Math.abs(bp.x) - 1.55;
        const ez = Math.abs(bp.z) - 0.75;
        if (ex > 0) b.force.x -= Math.sign(bp.x) * ex * 14;
        if (ez > 0) b.force.z -= Math.sign(bp.z) * ez * 18;
      }

      if (p.isPouch) {
        const vn = b.velocity.dot(tmpN);
        const sp = Math.abs(vn);
        if (sp < 0.05) continue;
        const fm = -0.95 * vn * sp;
        tmpF.set(tmpN.x * fm, tmpN.y * fm, tmpN.z * fm);
        const ph = p.age * 5 + p.seed;
        tmpO.set(Math.sin(ph) * 0.38 * p.kx, 0, Math.cos(ph * 0.8) * 0.38 * p.kz);
        b.quaternion.vmult(tmpO, tmpO);
        tmpW.set(b.position.x + tmpO.x, b.position.y + tmpO.y, b.position.z + tmpO.z);
        b.applyForce(tmpF, tmpW);
      }
    }
  });

  function syncItem(p: ActiveItem) {
    p.mesh.position.set(p.body.position.x, p.body.position.y, p.body.position.z);
    p.mesh.quaternion.set(
      p.body.quaternion.x,
      p.body.quaternion.y,
      p.body.quaternion.z,
      p.body.quaternion.w
    );
    if (p.hasMorphs && p.mesh instanceof THREE.Mesh && p.mesh.morphTargetInfluences) {
      const s = p.s;
      const mi = p.mesh.morphTargetInfluences;
      mi[0] = Math.max(0, Math.min(1, s[0]));
      mi[1] = Math.max(0, Math.min(0.9, s[1]));
      mi[2] = Math.max(-0.9, Math.min(0.9, s[2]));
    }
  }

  function spawnOne(allowOverflow = false) {
    const cap = allowOverflow ? MAX_STACK_ITEMS : CRATE_CAPACITY;
    if (disposed || items.length >= cap) return;
    const asset = itemPool.spawnItem(currentMaterial, physMat, nextVariant());
    scene.add(asset.mesh);

    const b = asset.body;
    let sx = 0;
    let sz = 0;
    let sy = 4.3 + rand() * 0.4;
    let tries = 0;
    const hi = items.filter((q) => q.body.position.y > 3.0);
    let bad = false;
    do {
      sx = (rand() - 0.5) * 2.4;
      sz = (rand() - 0.5) * 1.15;
      bad = false;
      for (const q of hi) {
        if (Math.abs(q.body.position.x - sx) < 1.2 && Math.abs(q.body.position.z - sz) < 1.1) {
          bad = true;
          break;
        }
      }
      tries++;
    } while (bad && tries < 14);
    if (bad) sy += 0.5 * hi.length;

    b.position.set(sx, sy, sz);
    b.quaternion.setFromEuler(
      (rand() < 0.3 ? Math.PI : 0) + rand() * 0.9 - 0.45,
      rand() * Math.PI * 2,
      rand() * 0.9 - 0.45
    );
    b.velocity.set((rand() - 0.5) * 0.8, -1 - rand() * 1.5, (rand() - 0.5) * 0.8);
    b.angularVelocity.set((rand() - 0.5) * 4, (rand() - 0.5) * 3.5, (rand() - 0.5) * 4);
    world.addBody(b);

    const p: ActiveItem = {
      ...asset,
      s: [0, 0, 0],
      v: [0, 0, 0],
      landed: false,
      age: 0,
      seed: rand() * 10,
    };
    items.push(p);

    const q = new CANNON.Quaternion();
    const ln = new CANNON.Vec3();
    b.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (!p.landed && v > 0.8) {
        p.landed = true;
        b.angularDamping = 0.88;
        b.linearDamping = 0.5;
      }
      if (v < 1.1 || !p.hasMorphs) return;
      b.quaternion.conjugate(q);
      q.vmult(e.contact.ni, ln);
      const ax = Math.abs(ln.x);
      const ay = Math.abs(ln.y);
      const az = Math.abs(ln.z);
      const am = Math.min(v, 14);
      p.v[0] += am * 0.62 * ay;
      p.v[1] += am * 0.5 * (ax + az);
      p.v[2] += (rand() - 0.5) * am * 0.55;
      run();
    });

    if (reduce) {
      b.position.y = 1;
      for (let i = 0; i < 200; i++) world.step(1 / 60);
    }
    syncItem(p);
    dirty = true;
    run();
  }

  function clearTimers() {
    timers.forEach(clearTimeout);
    timers = [];
    pending = 0;
  }

  function removeItems(countToRemove: number) {
    const removed = items.splice(Math.max(0, items.length - countToRemove)).reverse();
    removed.forEach((p, i) => {
      world.removeBody(p.body);
      if (reduce) {
        scene.remove(p.mesh);
        return;
      }
      const materials = collectMeshMaterials(p.mesh);
      leaving.push({
        mesh: p.mesh,
        t: -i * 0.06,
        y0: p.mesh.position.y,
        dir: rand() > 0.5 ? 1 : -1,
        materials,
      });
    });
    dirty = true;
    run();
  }

  function setTargetCount(rawCount: number) {
    if (disposed) return;
    const clamped = Math.max(0, Math.min(CRATE_CAPACITY, rawCount));
    const currentTotal = items.length + pending;

    if (clamped > currentTotal) {
      const toAdd = clamped - currentTotal;
      for (let k = 0; k < toAdd; k++) {
        pending++;
        const id = window.setTimeout(() => {
          pending = Math.max(0, pending - 1);
          timers = timers.filter((t) => t !== id);
          spawnOne();
        }, k * (reduce ? 0 : 180));
        timers.push(id);
      }
    } else if (clamped < currentTotal) {
      clearTimers();
      if (clamped < items.length) {
        removeItems(items.length - clamped);
      }
    }
  }

  function setMaterial(nextMaterial: MaterialType) {
    if (disposed || nextMaterial === currentMaterial) return;
    currentMaterial = nextMaterial;
    clearTimers();
    if (items.length > 0) {
      removeItems(items.length);
    }
  }

  function triggerDrop(targetCount: number) {
    if (disposed) return;
    const clampedTarget = Math.max(1, Math.min(CRATE_CAPACITY, targetCount));
    const currentTotal = items.length + pending;

    if (clampedTarget > currentTotal) {
      setTargetCount(clampedTarget);
      return;
    }

    // Always drop a new item into the crate without removing any existing items.
    if (currentTotal < MAX_STACK_ITEMS) {
      spawnOne(true);
    }
  }

  function tick(t: number) {
    if (disposed) return;
    const dt = Math.min((t - last) / 1000 || 0.016, 0.033);
    last = t;
    let busy = dirty || leaving.length > 0;

    world.step(1 / 60, dt, 3);
    for (const p of items) {
      let act = false;
      if (p.hasMorphs) {
        for (let j = 0; j < 3; j++) {
          if (Math.abs(p.s[j]) > 0.002 || Math.abs(p.v[j]) > 0.02) {
            p.v[j] += (-KS[j] * p.s[j] - KD[j] * p.v[j]) * dt;
            p.s[j] += p.v[j] * dt;
            p.s[j] = Math.max(-0.6, Math.min(1, p.s[j]));
            act = true;
          }
        }
      }
      if (act) {
        busy = true;
        syncItem(p);
      }
      if (p.body.sleepState !== CANNON.Body.SLEEPING) {
        busy = true;
        p.age += dt;
        syncItem(p);
      }
    }

    for (let i = leaving.length - 1; i >= 0; i--) {
      const p = leaving[i];
      p.t += dt;
      if (p.t < 0) continue;
      const u = Math.min(1, p.t / 0.6);
      const e = u * u;
      p.mesh.position.y = p.y0 + e * 5;
      p.mesh.rotation.z += p.dir * dt * 3;
      const op = 0.98 * (1 - Math.max(0, (u - 0.5) / 0.5));
      for (const q of p.materials) {
        q.transparent = true;
        q.opacity = op;
      }
      if (u >= 1) {
        scene.remove(p.mesh);
        for (const q of p.materials) q.dispose();
        leaving.splice(i, 1);
      }
    }

    if (Math.abs(azimuthVel) > 0.0004) {
      azimuth += azimuthVel;
      azimuthVel *= Math.pow(0.06, dt);
      updateCameraTransform();
      busy = true;
    }

    if (busy || dirty) {
      renderer.render(scene, camera);
      dirty = false;
    }
    raf = busy || dirty || Math.abs(azimuthVel) > 0.0004 ? window.requestAnimationFrame(tick) : 0;
  }

  function run() {
    if (!raf && !disposed) {
      last = performance.now();
      raf = window.requestAnimationFrame(tick);
    }
  }

  // Smooth horizontal pointer/touch drag rotation without blocking vertical scroll
  let dragging = false;
  let lastPointerX = 0;
  const domEl = renderer.domElement;
  domEl.style.touchAction = 'pan-y';
  domEl.style.cursor = 'grab';

  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastPointerX = e.clientX;
    azimuthVel = 0;
    domEl.style.cursor = 'grabbing';
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastPointerX;
    lastPointerX = e.clientX;
    const delta = -dx * 0.009;
    azimuth += delta;
    azimuthVel = delta * 0.65;
    updateCameraTransform();
    dirty = true;
    run();
  };
  const onPointerUp = () => {
    if (!dragging) return;
    dragging = false;
    domEl.style.cursor = 'grab';
    if (Math.abs(azimuthVel) > 0.0004) run();
  };

  domEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  function resize() {
    if (disposed) return;
    const w = container.clientWidth || 320;
    const h = container.clientHeight > 0 ? Math.max(240, Math.min(380, container.clientHeight)) : Math.max(260, Math.min(340, w * 0.78));
    renderer.setSize(w, h, false);
    if (!container.classList.contains('is-mobile-stage')) {
      container.style.height = `${h}px`;
    }
    camera.aspect = w / h;
    camDist = 14.5 * Math.max(1, 1.2 / camera.aspect);
    updateCameraTransform();
    camera.updateProjectionMatrix();
    dirty = true;
    run();
  }

  resize();
  setTargetCount(initialCount);

  return {
    setMaterial,
    setTargetCount,
    triggerDrop,
    resize,
    dispose: () => {
      disposed = true;
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      clearTimers();
      if (raf) window.cancelAnimationFrame(raf);
      for (const p of items) {
        world.removeBody(p.body);
        scene.remove(p.mesh);
      }
      for (const p of leaving) {
        scene.remove(p.mesh);
        for (const q of p.materials) q.dispose();
      }
      itemPool.dispose();
      crateGeos.forEach((g) => g.dispose());
      redMat.dispose();
      grain.dispose();
      gndGeo.dispose();
      gndMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      contactTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
