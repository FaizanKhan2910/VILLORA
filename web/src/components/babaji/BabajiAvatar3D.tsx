import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type BabajiAvatarState =
  | 'IDLE'
  | 'LISTENING'
  | 'PROCESSING'
  | 'SPEAKING'
  | 'ERROR';

interface BabajiAvatar3DProps {
  variant: 'launcher' | 'panel';
  avatarState: BabajiAvatarState;
  amplitudeRef?: React.MutableRefObject<number>;
  className?: string;
}

/**
 * 3D Babaji Scholar Avatar rendered with Three.js using the normal-mapped
 * `baba-human.png` + `baba-human-normal.png` textures and warm diya lighting.
 * Falls back gracefully to `baba-portrait.jpg` when WebGL is unavailable.
 */
export function BabajiAvatar3D({
  variant,
  avatarState,
  amplitudeRef,
  className = '',
}: BabajiAvatar3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const stateRef = useRef<BabajiAvatarState>(avatarState);
  stateRef.current = avatarState;

  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(container.clientWidth, variant === 'launcher' ? 64 : 340);
    const height = Math.max(container.clientHeight, variant === 'launcher' ? 64 : 210);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      variant === 'launcher' ? 38 : 42,
      width / height,
      0.1,
      50
    );
    camera.position.set(
      variant === 'launcher' ? 0 : 0.1,
      variant === 'launcher' ? 0.24 : 0.04,
      variant === 'launcher' ? 2.15 : 2.35
    );

    // Lighting rig tailored for Babaji's warm village study
    const ambient = new THREE.AmbientLight(0xfffbf2, 1.25);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff6eb, 1.75);
    keyLight.position.set(2.4, 3.8, 3.0);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffe9d2, 0.85);
    fillLight.position.set(-2.4, 2.0, 2.2);
    scene.add(fillLight);

    const diyaLight = new THREE.PointLight(0xd6b875, 1.3, 4.0);
    diyaLight.position.set(0.65, -0.35, 0.9);
    scene.add(diyaLight);

    const group = new THREE.Group();
    // In the right-side overlay, tilt Babaji slightly left toward the glowing cloud
    const baseYaw = variant === 'panel' ? -0.16 : 0;
    group.rotation.y = baseYaw;
    group.position.set(0, variant === 'launcher' ? -0.12 : -0.02, 0);
    scene.add(group);

    const loader = new THREE.TextureLoader();
    const diffuseTex = loader.load('/assets/babaji/baba-stylized.png');
    diffuseTex.colorSpace = THREE.SRGBColorSpace;
    diffuseTex.minFilter = THREE.LinearMipmapLinearFilter;
    diffuseTex.magFilter = THREE.LinearFilter;

    const geometry = new THREE.PlaneGeometry(1.24, 1.66, 24, 24);
    const material = new THREE.MeshStandardMaterial({
      map: diffuseTex,
      transparent: true,
      alphaTest: 0.08,
      roughness: 0.52,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);

    let controls: OrbitControls | null = null;
    if (variant === 'panel') {
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enablePan = false;
      controls.enableZoom = false;
      controls.enableRotate = true;
      controls.minPolarAngle = Math.PI / 2 - 0.3;
      controls.maxPolarAngle = Math.PI / 2 + 0.15;
      controls.minAzimuthAngle = -0.65;
      controls.maxAzimuthAngle = 0.55;
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.target.set(0, 0.05, 0);
      controlsRef.current = controls;
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 48);
        const h = Math.max(entry.contentRect.height, 48);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const curState = stateRef.current;
      const amp = amplitudeRef?.current ?? 0;

      // Gentle baseline breathing
      const breath = Math.sin(t * 1.8) * 0.014;
      group.position.y = (variant === 'launcher' ? -0.12 : -0.04) + breath;

      if (variant === 'launcher') {
        // Continuous gentle revolving motion in the floating launcher
        group.rotation.y = Math.sin(t * 1.1) * 0.36;
        group.rotation.x = Math.sin(t * 0.9) * 0.04;
        mesh.position.y = 0;
      } else if (curState === 'SPEAKING') {
        const jawOpening = Math.max(0, amp * 0.024);
        mesh.position.y = -jawOpening;
        group.rotation.x = Math.sin(t * 4.5) * (0.015 + amp * 0.02) + Math.cos(t * 2.8) * 0.01;
        group.rotation.y = baseYaw + Math.sin(t * 1.8) * 0.04;
      } else if (curState === 'LISTENING') {
        mesh.position.y = 0;
        group.rotation.x = 0.035 + Math.sin(t * 1.4) * 0.008;
        group.rotation.y = baseYaw - 0.04 + Math.sin(t * 0.6) * 0.015;
      } else if (curState === 'PROCESSING') {
        mesh.position.y = 0;
        group.rotation.x = 0.04;
        group.rotation.y = baseYaw + 0.06 + Math.sin(t * 1.1) * 0.02;
      } else {
        mesh.position.y = 0;
        group.rotation.x = Math.sin(t * 0.8) * 0.006;
        group.rotation.y = baseYaw + Math.sin(t * 0.6) * 0.025;
      }

      controls?.update();
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls?.dispose();
      controlsRef.current = null;
      geometry.dispose();
      material.dispose();
      diffuseTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [variant, amplitudeRef]);

  if (webglFailed) {
    return (
      <div className={`babaji-avatar-fallback ${className}`}>
        <img
          src="/assets/babaji/baba-stylized.png"
          alt="Babaji — Villora Shopping Companion"
          className="babaji-avatar-fallback-img"
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`babaji-avatar-canvas-host ${className}`}
      aria-label="Babaji 3D Assistant Avatar"
    />
  );
}
