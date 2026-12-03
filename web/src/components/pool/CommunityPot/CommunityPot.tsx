import { useEffect, useId, useRef } from 'react';
import type { MaterialType } from '../../../types/pool';
import { MATERIAL_CONFIGS } from './materialConfig';
import {
  POT_HEIGHT,
  POT_WIDTH,
  createInitialSimState,
  renderPotSimulation,
  stepPotSimulation,
  type PotSimState,
} from './potRenderer';

export interface CommunityPotProps {
  material: MaterialType;
  /** Current collected quantity */
  currentQty: number;
  /** Target quantity for 100% pot capacity */
  targetQty: number;
  /** Incrementing trigger counter whenever new items are added to animate pour */
  pourTrigger: number;
  /** Optional accessible label */
  ariaLabel?: string;
}

/**
 * Handcrafted Indian Terracotta Matka with product-aware physics/material simulation.
 * Renders an SVG clay vessel with natural texture, narrow neck, inner depth,
 * and a 60fps clipped HTML5 Canvas simulation for Oil, Shampoo, Rice, Wheat, and Milk.
 */
export function CommunityPot({
  material,
  currentQty,
  targetQty,
  pourTrigger,
  ariaLabel,
}: CommunityPotProps) {
  const uid = useId().replace(/:/g, '');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ratio = Math.max(0, Math.min(1, targetQty > 0 ? currentQty / targetQty : 0));

  const simRef = useRef<PotSimState>(createInitialSimState(ratio));
  const materialRef = useRef<MaterialType>(material);
  materialRef.current = material;

  // Update target fill whenever quantity changes
  useEffect(() => {
    simRef.current.targetFill = ratio;
  }, [ratio]);

  // Trigger pour + impact wave whenever items are added
  useEffect(() => {
    if (pourTrigger > 0) {
      simRef.current.pourAmount = 1;
      simRef.current.waveEnergy = 1;
    }
  }, [pourTrigger]);

  // Reset particles cleanly on material switch
  useEffect(() => {
    simRef.current.particles = [];
    simRef.current.waveEnergy = 0.45;
  }, [material]);

  // 60fps animation loop with clean teardown
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = POT_WIDTH * dpr;
    canvas.height = POT_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      const cfg = MATERIAL_CONFIGS[materialRef.current];
      stepPotSimulation(simRef.current, cfg, dt);
      renderPotSimulation(ctx, simRef.current, cfg);
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const clayBodyGradId = `clayBody-${uid}`;
  const clayRimGradId = `clayRim-${uid}`;
  const clayInnerGradId = `clayInner-${uid}`;
  const clayGrainId = `clayGrain-${uid}`;
  const shadowGradId = `potShadow-${uid}`;

  return (
    <div
      className="community-pot-stage"
      role="img"
      aria-label={ariaLabel ?? `Community clay pot filled ${Math.round(ratio * 100)}%`}
    >
      {/* Back SVG: Floor shadow, outer terracotta Matka body, clay texture & inner neck depth */}
      <svg
        className="community-pot-svg-back"
        viewBox={`0 0 ${POT_WIDTH} ${POT_HEIGHT}`}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={shadowGradId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#3B1609" stopOpacity="0.34" />
            <stop offset="65%" stopColor="#3B1609" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#3B1609" stopOpacity="0" />
          </radialGradient>

          <radialGradient id={clayBodyGradId} cx="36%" cy="38%" r="68%">
            <stop offset="0%" stopColor="#DF865D" />
            <stop offset="38%" stopColor="#C1562F" />
            <stop offset="76%" stopColor="#8E3518" />
            <stop offset="100%" stopColor="#5C1F0C" />
          </radialGradient>

          <linearGradient id={clayRimGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#8E3518" />
            <stop offset="30%" stopColor="#DF865D" />
            <stop offset="65%" stopColor="#B84A27" />
            <stop offset="100%" stopColor="#6D250F" />
          </linearGradient>

          <linearGradient id={clayInnerGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#3D1407" />
            <stop offset="100%" stopColor="#6B2812" />
          </linearGradient>

          <filter id={clayGrainId} x="0%" y="0%" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.75"
              numOctaves="3"
              seed="7"
              result="noise"
            />
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 0.25  0 0 0 0 0.08  0 0 0 0 0.02  0 0 0 0.14 0"
              in="noise"
              result="tinted"
            />
            <feComposite in="tinted" in2="SourceGraphic" operator="atop" />
          </filter>
        </defs>

        {/* Grounded matka shadow */}
        <ellipse cx="160" cy="332" rx="92" ry="17" fill={`url(#${shadowGradId})`} />

        {/* Outer Matka silhouette */}
        <path
          d="M 106 54
             C 102 64, 114 74, 114 90
             C 114 102, 106 106, 98 114
             C 56 148, 40 194, 44 242
             C 48 288, 82 322, 126 325
             L 194 325
             C 238 322, 272 288, 276 242
             C 280 194, 264 148, 222 114
             C 214 106, 206 102, 206 90
             C 206 74, 218 64, 214 54 Z"
          fill={`url(#${clayBodyGradId})`}
          filter={`url(#${clayGrainId})`}
        />

        {/* Potter's wheel subtle horizontal striations */}
        <g stroke="#5C1F0C" strokeOpacity="0.18" fill="none" strokeWidth="1.2">
          <path d="M 88 136 Q 160 144 232 136" />
          <path d="M 56 196 Q 160 207 264 196" />
          <path d="M 54 246 Q 160 257 266 246" />
          <path d="M 82 294 Q 160 303 238 294" />
        </g>

        {/* Natural clay speckles & handcrafted imperfections */}
        <g fill="#4F1909" opacity="0.22">
          <circle cx="92" cy="182" r="1.6" />
          <circle cx="228" cy="212" r="2.1" />
          <circle cx="118" cy="282" r="1.4" />
          <circle cx="206" cy="166" r="1.3" />
          <circle cx="74" cy="236" r="1.8" />
        </g>

        {/* Inner mouth cavity back wall */}
        <ellipse cx="160" cy="60" rx="48" ry="12" fill={`url(#${clayInnerGradId})`} />
      </svg>

      {/* Middle Canvas: Clipped product-aware material simulation */}
      <canvas ref={canvasRef} className="community-pot-canvas" aria-hidden="true" />

      {/* Front SVG: Overlapping front clay rim, folk-art shoulder band, & warm speculars */}
      <svg
        className="community-pot-svg-front"
        viewBox={`0 0 ${POT_WIDTH} ${POT_HEIGHT}`}
        aria-hidden="true"
      >
        {/* Decorative traditional white/ochre folk motif around upper shoulder */}
        <g fill="none" stroke="#F6E6C9" strokeOpacity="0.48" strokeWidth="1.8" strokeLinecap="round">
          <path d="M 96 122 Q 160 135 224 122" />
          <path
            d="M 102 128 L 112 136 L 122 129 L 132 138 L 142 131 L 152 139 L 160 132 L 168 139 L 178 131 L 188 138 L 198 129 L 208 136 L 218 128"
            strokeOpacity="0.42"
          />
        </g>

        {/* Front terracotta rim (overlaps pour stream so stream enters inside the pot) */}
        <path
          d="M 106 54
             A 54 14 0 0 0 214 54
             L 211 66
             A 51 12 0 0 1 109 66 Z"
          fill={`url(#${clayRimGradId})`}
        />
        <ellipse
          cx="160"
          cy="54"
          rx="54"
          ry="13"
          fill="none"
          stroke="#F2A77D"
          strokeOpacity="0.65"
          strokeWidth="2.2"
        />

        {/* Soft clay shoulder highlight */}
        <path
          d="M 76 154 C 60 184, 58 222, 66 258"
          fill="none"
          stroke="#FFD4B8"
          strokeOpacity="0.22"
          strokeWidth="7"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
