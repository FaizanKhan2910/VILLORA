import * as THREE from 'three';
import { VILLAGES, VILLAGE_BY_ID } from '../data/villages';
import type { SceneController, VillageId } from '../types/scene';
import { buildChinnapura } from './chinnapura';
import { buildEnvironment } from './environment';
import { clamp, easeInOutCubic, getTerrainHeight } from './math';
import { buildTerrain } from './terrain';
import { createMaterialLibrary } from './textures';
import { buildKolarVillages } from './villages';

export interface ProjectedPin {
  id: VillageId;
  x: number;
  y: number;
  visible: boolean;
}

export interface KolarSceneCallbacks {
  onIntroStateChange?: (active: boolean) => void;
  onIntroCaption?: (stage: 0 | 1 | 2 | null) => void;
  onPinPositions?: (pins: ProjectedPin[]) => void;
  onWebGLError?: () => void;
}

const INTRO_START_POS = new THREE.Vector3(-4, 15.5, 80);
const INTRO_START_TARGET = new THREE.Vector3(-6, 9.2, 18);
const INTRO_DURATION = 6.2;

export function mountKolarScene(
  canvas: HTMLCanvasElement,
  container: HTMLElement,
  callbacks: KolarSceneCallbacks = {}
): SceneController | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch {
    callbacks.onWebGLError?.();
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.5, 720);

  const mats = createMaterialLibrary();
  const env = buildEnvironment(scene, renderer);
  const terrain = buildTerrain(scene, mats);
  const villagesRig = buildKolarVillages(scene, mats);
  const chinnapura = buildChinnapura(
    scene,
    mats,
    terrain.chinnapuraPath,
    terrain.chinnapuraPathLength
  );

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  let introActive = !reducedMotion;
  let introTime = reducedMotion ? INTRO_DURATION + 1 : 0;
  let lastCaptionStage: 0 | 1 | 2 | null = null;
  let activeVillage: VillageId = 'chinnapura';

  const currentCamPos = new THREE.Vector3().copy(
    introActive ? INTRO_START_POS : new THREE.Vector3(-2, 15.5, 30)
  );
  const currentTarget = new THREE.Vector3().copy(
    introActive ? INTRO_START_TARGET : new THREE.Vector3(-8, 8.5, -20)
  );
  const desiredCamPos = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  const projVec = new THREE.Vector3();

  // Compute elevated world positions for projected landmark pins
  const pinWorldPoints = VILLAGES.map((v) => {
    const baseY = getTerrainHeight(v.position.x, v.position.z);
    const yLift =
      v.id === 'kammasandra'
        ? 18
        : v.id === 'kurudumale'
          ? 14
          : v.id === 'avani'
            ? 14
            : v.id === 'paparajanahalli'
              ? 10
              : v.id === 'hanumanahalli'
                ? 10
                : 8;
    return {
      id: v.id,
      world: new THREE.Vector3(v.position.x, baseY + yLift, v.position.z),
    };
  });

  if (reducedMotion) {
    chinnapura.setKolarBoardOpacity(0);
    callbacks.onIntroStateChange?.(false);
    callbacks.onIntroCaption?.(null);
  } else {
    chinnapura.setKolarBoardOpacity(1);
    callbacks.onIntroStateChange?.(true);
  }

  // Pointer parallax
  let pointerX = 0;
  let pointerY = 0;
  let smoothPtrX = 0;
  let smoothPtrY = 0;

  const onPointerMove = (e: PointerEvent) => {
    pointerX = clamp((e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2, -1, 1);
    pointerY = clamp((e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2, -1, 1);
  };
  window.addEventListener('pointermove', onPointerMove, { passive: true });

  const resize = () => {
    const w = container.clientWidth || window.innerWidth || 1280;
    const h = container.clientHeight || window.innerHeight || 720;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.9 ? 68 : 50;
    camera.updateProjectionMatrix();
  };
  resize();

  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (resizeObserver) {
    resizeObserver.observe(container);
  } else {
    window.addEventListener('resize', resize);
  }

  let disposed = false;
  let rafId = 0;
  let elapsed = 0;
  let lastNow = performance.now();
  let frameCounter = 0;
  let frameTimeAccum = 0;
  let qualityChecked = false;

  const updateIntroCaptions = (t: number) => {
    let nextStage: 0 | 1 | 2 | null = null;
    if (introActive) {
      if (t >= 0.25 && t < 2.2) nextStage = 0;
      else if (t >= 2.35 && t < 4.25) nextStage = 1;
      else if (t >= 4.4 && t < 5.95) nextStage = 2;
    }
    if (nextStage !== lastCaptionStage) {
      lastCaptionStage = nextStage;
      callbacks.onIntroCaption?.(nextStage);
    }
  };

  const emitPins = () => {
    if (!callbacks.onPinPositions) return;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const showPins = !introActive;

    const pins: ProjectedPin[] = pinWorldPoints.map(({ id, world }) => {
      if (!showPins || id === activeVillage) {
        return { id, x: -200, y: -200, visible: false };
      }
      projVec.copy(world).project(camera);
      const inFront = projVec.z < 1 && projVec.z > -1;
      const sx = (projVec.x * 0.5 + 0.5) * w;
      const sy = (-projVec.y * 0.5 + 0.5) * h;
      // Keep pins clear of floating header (top 104px) and right-side hero card (right 415px on wide screens)
      const rightMargin = w > 1024 ? 415 : 24;
      const onScreen =
        inFront && sx > 36 && sx < w - rightMargin && sy > 104 && sy < h - 72;
      return { id, x: sx, y: sy, visible: onScreen };
    });
    callbacks.onPinPositions(pins);
  };

  const renderFrame = (dt: number) => {
    elapsed += dt;
    smoothPtrX += (pointerX - smoothPtrX) * Math.min(1, dt * 3.5);
    smoothPtrY += (pointerY - smoothPtrY) * Math.min(1, dt * 3.5);

    env.update(elapsed, dt);
    terrain.update(elapsed);
    villagesRig.update(elapsed, dt);
    chinnapura.step(dt, elapsed);

    const mobile = camera.aspect < 0.9;
    const hub = VILLAGE_BY_ID[activeVillage];
    const gentleSway = Math.sin(elapsed * 0.14) * (mobile ? 5.5 : 2.1);

    if (introActive) {
      introTime += dt;
      updateIntroCaptions(introTime);

      // Kolar District Gateway smoothly disappears as the camera sweeps into the valley
      const boardFade = 1 - clamp((introTime - 1.75) / 1.85, 0, 1);
      chinnapura.setKolarBoardOpacity(boardFade * boardFade);

      const moveK = easeInOutCubic((introTime - 0.75) / (INTRO_DURATION - 0.75));
      desiredCamPos.set(
        hub.cameraPos.x + gentleSway + smoothPtrX * 2.2,
        hub.cameraPos.y + (mobile ? 2.5 : 0) - smoothPtrY * 0.9,
        hub.cameraPos.z + (mobile ? 7 : 0)
      );
      desiredTarget.set(
        hub.cameraTarget.x + gentleSway * 0.4,
        hub.cameraTarget.y,
        hub.cameraTarget.z
      );

      currentCamPos.copy(INTRO_START_POS).lerp(desiredCamPos, moveK);
      currentTarget.copy(INTRO_START_TARGET).lerp(desiredTarget, moveK);

      if (introTime >= INTRO_DURATION) {
        introActive = false;
        chinnapura.setKolarBoardOpacity(0);
        updateIntroCaptions(INTRO_DURATION + 1);
        callbacks.onIntroStateChange?.(false);
      }
    } else {
      // Guarantee Kolar District board stays completely hidden after intro
      chinnapura.setKolarBoardOpacity(0);

      const parallaxScale = activeVillage === 'chinnapura' ? 2.8 : 1.9;
      desiredCamPos.set(
        hub.cameraPos.x + gentleSway + smoothPtrX * parallaxScale,
        hub.cameraPos.y + (mobile && activeVillage === 'chinnapura' ? 2.8 : 0) - smoothPtrY * 1.1,
        hub.cameraPos.z + (mobile && activeVillage === 'chinnapura' ? 7 : 0)
      );
      desiredTarget.set(
        hub.cameraTarget.x + gentleSway * 0.35 + smoothPtrX * 0.8,
        hub.cameraTarget.y - smoothPtrY * 0.35,
        hub.cameraTarget.z
      );

      const damp = 1 - Math.exp(-3.2 * dt);
      currentCamPos.lerp(desiredCamPos, damp);
      currentTarget.lerp(desiredTarget, damp);
    }

    camera.position.copy(currentCamPos);
    camera.lookAt(currentTarget);
    renderer.render(scene, camera);
    emitPins();
  };

  const loop = (now: number) => {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);

    const rawDt = (now - lastNow) / 1000;
    lastNow = now;
    if (document.hidden) return;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    renderFrame(dt);

    // Adaptive quality downgrade if running sluggishly on low-end GPUs
    if (!qualityChecked && rawDt < 0.5) {
      frameCounter += 1;
      if (frameCounter > 25) {
        frameTimeAccum += rawDt;
        if (frameCounter > 115) {
          qualityChecked = true;
          const avgDt = frameTimeAccum / 90;
          if (avgDt > 1 / 26) {
            renderer.setPixelRatio(1);
            env.setLowQuality();
            resize();
          }
        }
      }
    }
  };

  if (reducedMotion) {
    renderFrame(0.016);
  } else {
    rafId = requestAnimationFrame(loop);
  }

  return {
    focusVillage: (id: VillageId) => {
      activeVillage = id;
      if (introActive) {
        introActive = false;
        introTime = INTRO_DURATION + 1;
        chinnapura.setKolarBoardOpacity(0);
        updateIntroCaptions(INTRO_DURATION + 1);
        callbacks.onIntroStateChange?.(false);
      }
      if (reducedMotion) {
        const targetVillage = VILLAGE_BY_ID[id];
        currentCamPos.set(
          targetVillage.cameraPos.x,
          targetVillage.cameraPos.y,
          targetVillage.cameraPos.z
        );
        currentTarget.set(
          targetVillage.cameraTarget.x,
          targetVillage.cameraTarget.y,
          targetVillage.cameraTarget.z
        );
        renderFrame(0.016);
      }
    },
    replayIntro: () => {
      activeVillage = 'chinnapura';
      introActive = true;
      introTime = 0;
      currentCamPos.copy(INTRO_START_POS);
      currentTarget.copy(INTRO_START_TARGET);
      chinnapura.setKolarBoardOpacity(1);
      callbacks.onIntroStateChange?.(true);
      updateIntroCaptions(0);
    },
    skipIntro: () => {
      if (!introActive) return;
      introActive = false;
      introTime = INTRO_DURATION + 1;
      chinnapura.setKolarBoardOpacity(0);
      updateIntroCaptions(INTRO_DURATION + 1);
      callbacks.onIntroStateChange?.(false);
      const hub = VILLAGE_BY_ID[activeVillage];
      currentCamPos.set(hub.cameraPos.x, hub.cameraPos.y, hub.cameraPos.z);
      currentTarget.set(hub.cameraTarget.x, hub.cameraTarget.y, hub.cameraTarget.z);
    },
    getState: () => ({
      introActive,
      kolarBoardVisible: chinnapura.isKolarBoardVisible(),
      activeVillage,
    }),
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener('resize', resize);
      }
      chinnapura.dispose();
      villagesRig.dispose();
      terrain.dispose();
      env.dispose();
      mats.dispose();
      renderer.dispose();
    },
  };
}
