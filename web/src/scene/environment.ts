import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { createRng } from './math';

export interface EnvironmentRig {
  sunLight: THREE.DirectionalLight;
  update: (elapsed: number, dt: number) => void;
  setLowQuality: () => void;
  dispose: () => void;
}

function createCloudPuffTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 250, 240, 0.72)');
    grad.addColorStop(0.45, 'rgba(248, 241, 229, 0.36)');
    grad.addColorStop(1, 'rgba(240, 232, 220, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer
): EnvironmentRig {
  const rng = createRng(777);
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Physical Sky (Golden-hour Karnataka morning)
  const sky = new Sky();
  sky.scale.setScalar(650);
  scene.add(sky);

  const skyUniforms = sky.material.uniforms;
  skyUniforms['turbidity'].value = 3.4;
  skyUniforms['rayleigh'].value = 1.75;
  skyUniforms['mieCoefficient'].value = 0.0052;
  skyUniforms['mieDirectionalG'].value = 0.84;

  // Nostalgic 1990s Kodachrome late-afternoon sun casting rich amber light across Kolar hills
  const sunVec = new THREE.Vector3();
  const phi = THREE.MathUtils.degToRad(90 - 20); // Warm golden 20° angle
  const theta = THREE.MathUtils.degToRad(136);
  sunVec.setFromSphericalCoords(1, phi, theta);
  skyUniforms['sunPosition'].value.copy(sunVec);

  // Bake Sky into PMREM environment map for realistic PBR reflections & ambient light
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(sky as unknown as THREE.Scene, 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.78;
  pmrem.dispose();
  disposables.push(envTarget);

  // Warm nostalgic golden-hour atmospheric perspective
  scene.fog = new THREE.FogExp2(0xd9d2c3, 0.0018);

  // 2. Physically-inspired Lighting Rig
  const hemiLight = new THREE.HemisphereLight(0xf3e4c9, 0x8a613a, 0.74);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffd79b, 2.7);
  sunLight.position.copy(sunVec).multiplyScalar(140);
  sunLight.castShadow = true;
  const shadowSize = window.innerWidth < 768 ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.left = -95;
  sunLight.shadow.camera.right = 95;
  sunLight.shadow.camera.top = 80;
  sunLight.shadow.camera.bottom = -80;
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 310;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);

  // Subtle cool sky rim fill from opposite side so shadowed stone faces stay rich
  const fillLight = new THREE.DirectionalLight(0x9bc0e8, 0.42);
  fillLight.position.set(-70, 40, -60);
  scene.add(fillLight);

  // 3. Soft Volumetric-Feel Drifting Cumulus Clouds (billboarded puff clusters)
  const cloudTex = createCloudPuffTexture();
  disposables.push(cloudTex);
  const cloudMat = new THREE.SpriteMaterial({
    map: cloudTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
    fog: false,
  });
  disposables.push(cloudMat);

  const clouds: Array<{ group: THREE.Group; speed: number }> = [];
  for (let i = 0; i < 11; i++) {
    const cg = new THREE.Group();
    const puffs = 5 + Math.floor(rng() * 5);
    for (let k = 0; k < puffs; k++) {
      const sprite = new THREE.Sprite(cloudMat);
      const sx = 24 + rng() * 26;
      const sy = 10 + rng() * 11;
      sprite.scale.set(sx, sy, 1);
      sprite.position.set(
        (k - puffs / 2) * 11 + (rng() - 0.5) * 9,
        (rng() - 0.35) * 6,
        (rng() - 0.5) * 12
      );
      cg.add(sprite);
    }
    cg.position.set(-220 + i * 44 + rng() * 18, 66 + rng() * 34, -145 - rng() * 60);
    scene.add(cg);
    clouds.push({ group: cg, speed: 0.9 + rng() * 0.9 });
  }

  // 4. Sunlit Atmospheric Dust / Pollen Motes drifting near Chinnapura
  const moteCount = 120;
  const motePos = new Float32Array(moteCount * 3);
  const moteBase = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const x = (rng() - 0.5) * 70;
    const y = 1.2 + rng() * 14;
    const z = -20 + rng() * 55;
    motePos[i * 3] = x;
    motePos[i * 3 + 1] = y;
    motePos[i * 3 + 2] = z;
    moteBase[i * 3] = x;
    moteBase[i * 3 + 1] = y;
    moteBase[i * 3 + 2] = z;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: 0xffe8ba,
    size: 0.24,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);
  disposables.push(moteGeo, moteMat);

  // 5. High-Soaring Brahminy Kites / Birds gliding over the Kolar hills
  const birdMat = new THREE.MeshStandardMaterial({
    color: 0x3b2c22,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const wingGeo = new THREE.PlaneGeometry(0.95, 0.32);
  disposables.push(birdMat, wingGeo);

  interface Bird {
    root: THREE.Group;
    left: THREE.Mesh;
    right: THREE.Mesh;
    cx: number;
    cz: number;
    radius: number;
    altitude: number;
    speed: number;
    phase: number;
  }

  const birds: Bird[] = [];
  for (let i = 0; i < 8; i++) {
    const root = new THREE.Group();
    const left = new THREE.Mesh(wingGeo, birdMat);
    left.position.x = -0.45;
    const right = new THREE.Mesh(wingGeo, birdMat);
    right.position.x = 0.45;
    root.add(left, right);
    scene.add(root);
    birds.push({
      root,
      left,
      right,
      cx: -40 + rng() * 90,
      cz: -45 - rng() * 65,
      radius: 16 + rng() * 24,
      altitude: 24 + rng() * 18,
      speed: 0.18 + rng() * 0.14,
      phase: rng() * Math.PI * 2,
    });
  }

  return {
    sunLight,
    update: (elapsed: number, dt: number) => {
      // Drift clouds gently across sky
      for (const c of clouds) {
        c.group.position.x += c.speed * dt;
        if (c.group.position.x > 250) c.group.position.x = -250;
      }

      // Gentle float for sunlit dust motes
      const attr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const bx = moteBase[i * 3];
        const by = moteBase[i * 3 + 1];
        const bz = moteBase[i * 3 + 2];
        attr.setXYZ(
          i,
          bx + Math.sin(elapsed * 0.35 + i) * 0.8,
          by + Math.sin(elapsed * 0.5 + i * 1.3) * 0.45,
          bz + Math.cos(elapsed * 0.28 + i * 0.7) * 0.6
        );
      }
      attr.needsUpdate = true;

      // Soaring birds
      for (const b of birds) {
        const angle = elapsed * b.speed + b.phase;
        const x = b.cx + Math.cos(angle) * b.radius;
        const z = b.cz + Math.sin(angle) * b.radius * 0.72;
        const y = b.altitude + Math.sin(angle * 2.0) * 1.6;
        b.root.position.set(x, y, z);
        b.root.rotation.y = -angle;
        const flap = Math.sin(elapsed * 5.2 + b.phase) * 0.45;
        b.left.rotation.z = flap;
        b.right.rotation.z = -flap;
      }
    },
    setLowQuality: () => {
      sunLight.castShadow = false;
      motes.visible = false;
    },
    dispose: () => {
      sky.geometry.dispose();
      sky.material.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
