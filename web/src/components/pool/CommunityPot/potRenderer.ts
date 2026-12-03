import type { MaterialSimulationConfig } from './materialConfig';

export interface SimParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  alpha: number;
  kind: 'drop' | 'bubble' | 'grain';
}

export interface PotSimState {
  displayFill: number;
  targetFill: number;
  pourAmount: number; // 0..1 intensity of active pour
  waveEnergy: number; // 0..1 surface agitation
  phase: number;
  particles: SimParticle[];
}

export const POT_WIDTH = 320;
export const POT_HEIGHT = 360;
const INNER_TOP_Y = 108;
const INNER_BOTTOM_Y = 312;
const MOUTH_Y = 66;
const CENTER_X = 160;

// Precomputed seeded grain bed offsets so settled rice/wheat looks tactile and stable
const SEEDED_GRAINS = Array.from({ length: 420 }, (_, i) => {
  const s1 = Math.sin(i * 12.9898) * 43758.5453;
  const s2 = Math.sin(i * 78.233) * 24634.6345;
  const s3 = Math.sin(i * 41.123) * 19283.4123;
  const rx = s1 - Math.floor(s1);
  const ry = s2 - Math.floor(s2);
  const ra = s3 - Math.floor(s3);
  return {
    nx: rx, // 0..1 across width
    ny: ry, // 0..1 depth in pile
    angle: (ra - 0.5) * Math.PI,
    shade: (i % 5) / 4,
  };
});

/**
 * Trace the inner cavity of the Matka so all rendered materials stay strictly inside.
 */
export function traceInnerCavityPath(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(118, 66);
  ctx.lineTo(202, 66);
  ctx.bezierCurveTo(200, 88, 198, 98, 212, 110);
  ctx.bezierCurveTo(254, 144, 270, 192, 266, 238);
  ctx.bezierCurveTo(262, 282, 232, 312, 192, 314);
  ctx.lineTo(128, 314);
  ctx.bezierCurveTo(88, 312, 58, 282, 54, 238);
  ctx.bezierCurveTo(50, 192, 66, 144, 108, 110);
  ctx.bezierCurveTo(122, 98, 120, 88, 118, 66);
  ctx.closePath();
}

export function createInitialSimState(initialFill: number): PotSimState {
  return {
    displayFill: initialFill,
    targetFill: initialFill,
    pourAmount: 0,
    waveEnergy: 0.12,
    phase: 0,
    particles: [],
  };
}

export function stepPotSimulation(
  state: PotSimState,
  config: MaterialSimulationConfig,
  dt: number
) {
  const clampedDt = Math.min(dt, 0.05);
  state.phase += clampedDt * (config.waveSpeed || 2.0);

  // Smoothly approach target fill level
  const diff = state.targetFill - state.displayFill;
  if (Math.abs(diff) > 0.0005) {
    state.displayFill += diff * Math.min(1, clampedDt * 4.5);
  } else {
    state.displayFill = state.targetFill;
  }

  // Decay pour and wave energy
  if (state.pourAmount > 0) {
    state.pourAmount = Math.max(0, state.pourAmount - clampedDt * 0.9);
  }
  const damping = config.kind === 'gel' ? 0.65 : config.id === 'cooking_oil' ? 0.48 : 0.35;
  state.waveEnergy = Math.max(0.06, state.waveEnergy - clampedDt * damping);

  const surfaceY = INNER_BOTTOM_Y - state.displayFill * (INNER_BOTTOM_Y - INNER_TOP_Y);

  // Spawn pour particles when pouring
  if (state.pourAmount > 0.08) {
    if (config.kind === 'grain') {
      const spawnCount = Math.ceil(state.pourAmount * 4);
      for (let i = 0; i < spawnCount; i++) {
        state.particles.push({
          x: CENTER_X + (Math.random() - 0.5) * 14,
          y: MOUTH_Y - 12 + Math.random() * 8,
          vx: (Math.random() - 0.5) * 28,
          vy: 120 + Math.random() * 70,
          size: 3.1 + Math.random() * 1.4,
          angle: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 8,
          alpha: 0.95,
          kind: 'grain',
        });
      }
    } else if (Math.random() < state.pourAmount * 0.75) {
      // Liquid/gel splash droplets on impact
      const side = Math.random() > 0.5 ? 1 : -1;
      state.particles.push({
        x: CENTER_X + (Math.random() - 0.5) * 10,
        y: surfaceY - 2,
        vx: side * (22 + Math.random() * 44),
        vy: -(55 + Math.random() * 65) * (1 - config.viscosity * 0.55),
        size: config.kind === 'gel' ? 3.5 + Math.random() * 2 : 2.2 + Math.random() * 2.2,
        angle: 0,
        spin: 0,
        alpha: 0.9,
        kind: 'drop',
      });
    }
  }

  // Ambient rising bubbles for liquids & gel
  if (config.kind !== 'grain' && state.displayFill > 0.08) {
    const targetBubbles = Math.round(config.bubbleDensity * state.displayFill);
    const currentBubbles = state.particles.filter((p) => p.kind === 'bubble').length;
    if (currentBubbles < targetBubbles && Math.random() < 0.25) {
      const halfWidth = 75 * Math.sin(Math.PI * Math.min(0.85, state.displayFill + 0.15));
      state.particles.push({
        x: CENTER_X + (Math.random() - 0.5) * Math.max(30, halfWidth * 1.5),
        y: INNER_BOTTOM_Y - 10 - Math.random() * Math.max(10, (INNER_BOTTOM_Y - surfaceY) * 0.65),
        vx: (Math.random() - 0.5) * 6,
        vy: -(12 + Math.random() * 20) * (1.2 - config.viscosity * 0.75),
        size: 1.5 + Math.random() * (config.id === 'milk' ? 2.4 : 3.2),
        angle: 0,
        spin: 0,
        alpha: config.id === 'milk' ? 0.85 : 0.65,
        kind: 'bubble',
      });
    }
  }

  // Step particles
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.x += p.vx * clampedDt;
    p.y += p.vy * clampedDt;
    p.angle += p.spin * clampedDt;

    if (p.kind === 'grain') {
      p.vy += 420 * clampedDt;
      const moundY = surfaceY - Math.max(0, 14 - Math.abs(p.x - CENTER_X) * 0.16);
      if (p.y >= moundY) {
        if (p.vy > 90 && Math.random() < 0.45) {
          p.vy = -p.vy * 0.28;
          p.vx += (p.x >= CENTER_X ? 1 : -1) * (15 + Math.random() * 25);
          p.y = moundY - 1;
        } else {
          state.particles.splice(i, 1);
        }
      }
    } else if (p.kind === 'drop') {
      p.vy += 320 * clampedDt;
      if (p.y > surfaceY + 4) {
        state.particles.splice(i, 1);
      }
    } else if (p.kind === 'bubble') {
      p.x += Math.sin(state.phase * 2 + i) * 6 * clampedDt;
      if (p.y <= surfaceY + 2) {
        state.particles.splice(i, 1);
      }
    }
  }
}

export function renderPotSimulation(
  ctx: CanvasRenderingContext2D,
  state: PotSimState,
  config: MaterialSimulationConfig
) {
  ctx.clearRect(0, 0, POT_WIDTH, POT_HEIGHT);

  ctx.save();
  traceInnerCavityPath(ctx);
  ctx.clip();

  const surfaceY = INNER_BOTTOM_Y - state.displayFill * (INNER_BOTTOM_Y - INNER_TOP_Y);

  if (config.kind === 'grain') {
    renderGrainMaterial(ctx, state, config, surfaceY);
  } else {
    renderFluidMaterial(ctx, state, config, surfaceY);
  }

  // Inner pot cavity vignette for 3D depth
  const depthGrad = ctx.createRadialGradient(CENTER_X, 200, 42, CENTER_X, 210, 128);
  depthGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  depthGrad.addColorStop(0.75, 'rgba(42, 16, 6, 0.12)');
  depthGrad.addColorStop(1, 'rgba(32, 10, 3, 0.42)');
  ctx.fillStyle = depthGrad;
  ctx.fillRect(0, 0, POT_WIDTH, POT_HEIGHT);

  ctx.restore();
}

function renderFluidMaterial(
  ctx: CanvasRenderingContext2D,
  state: PotSimState,
  config: MaterialSimulationConfig,
  surfaceY: number
) {
  // Pour stream entering through the opening
  if (state.pourAmount > 0.03) {
    const streamWidth =
      (config.kind === 'gel' ? 11 : 8) * Math.min(1, state.pourAmount * 1.4);
    const wobble = Math.sin(state.phase * 5) * (config.kind === 'gel' ? 2.8 : 1.2);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(CENTER_X - streamWidth * 0.5, MOUTH_Y - 18);
    ctx.quadraticCurveTo(
      CENTER_X + wobble,
      (MOUTH_Y + surfaceY) * 0.5,
      CENTER_X - streamWidth * 0.38,
      surfaceY + 6
    );
    ctx.lineTo(CENTER_X + streamWidth * 0.38, surfaceY + 6);
    ctx.quadraticCurveTo(
      CENTER_X + wobble + streamWidth * 0.3,
      (MOUTH_Y + surfaceY) * 0.5,
      CENTER_X + streamWidth * 0.5,
      MOUTH_Y - 18
    );
    ctx.closePath();
    ctx.fillStyle = config.streamColor;
    ctx.fill();

    // Specular highlight along stream
    ctx.beginPath();
    ctx.moveTo(CENTER_X - streamWidth * 0.18, MOUTH_Y - 16);
    ctx.quadraticCurveTo(
      CENTER_X + wobble - 1,
      (MOUTH_Y + surfaceY) * 0.5,
      CENTER_X - streamWidth * 0.1,
      surfaceY + 2
    );
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  if (state.displayFill <= 0.005) return;

  // Fluid body with animated wave surface
  const amp = (2.2 + state.waveEnergy * 9.5) * (1 - config.viscosity * 0.35);
  const freq = config.kind === 'gel' ? 0.038 : 0.055;

  const bodyGrad = ctx.createLinearGradient(0, surfaceY - 8, 0, INNER_BOTTOM_Y);
  bodyGrad.addColorStop(0, config.topColor);
  bodyGrad.addColorStop(0.45, config.midColor);
  bodyGrad.addColorStop(1, config.deepColor);

  ctx.beginPath();
  ctx.moveTo(40, INNER_BOTTOM_Y + 10);
  ctx.lineTo(40, surfaceY);
  for (let x = 40; x <= 280; x += 6) {
    const wave =
      Math.sin(x * freq + state.phase * 2.2) * amp +
      Math.cos(x * freq * 1.7 - state.phase * 1.4) * (amp * 0.45);
    ctx.lineTo(x, surfaceY + wave);
  }
  ctx.lineTo(280, INNER_BOTTOM_Y + 10);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Glossy meniscus / foam rim
  ctx.beginPath();
  for (let x = 40; x <= 280; x += 6) {
    const wave =
      Math.sin(x * freq + state.phase * 2.2) * amp +
      Math.cos(x * freq * 1.7 - state.phase * 1.4) * (amp * 0.45);
    if (x === 40) ctx.moveTo(x, surfaceY + wave);
    else ctx.lineTo(x, surfaceY + wave);
  }
  ctx.strokeStyle = config.meniscusColor;
  ctx.lineWidth = config.id === 'milk' ? 4.2 : 2.6;
  ctx.stroke();

  // Milk foam micro-beads along surface
  if (config.id === 'milk') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (let x = 66; x <= 254; x += 14) {
      const wave = Math.sin(x * freq + state.phase * 2.2) * amp;
      ctx.beginPath();
      ctx.arc(x, surfaceY + wave + 1, 2.2 + (x % 3) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Cooking oil & shampoo glossy specular band
  if (config.id === 'cooking_oil' || config.id === 'shampoo') {
    const glossGrad = ctx.createLinearGradient(85, surfaceY, 130, INNER_BOTTOM_Y);
    glossGrad.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
    glossGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
    glossGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glossGrad;
    ctx.beginPath();
    ctx.ellipse(104, (surfaceY + INNER_BOTTOM_Y) * 0.52, 16, Math.max(12, (INNER_BOTTOM_Y - surfaceY) * 0.35), -0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bubbles & splash droplets
  for (const p of state.particles) {
    ctx.save();
    ctx.globalAlpha = p.alpha;
    if (p.kind === 'bubble') {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = config.particleColor;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    } else if (p.kind === 'drop') {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = config.streamColor;
      ctx.fill();
    }
    ctx.restore();
  }
}

function renderGrainMaterial(
  ctx: CanvasRenderingContext2D,
  state: PotSimState,
  config: MaterialSimulationConfig,
  surfaceY: number
) {
  // Falling grain stream from opening
  if (state.pourAmount > 0.04) {
    ctx.save();
    ctx.fillStyle = config.streamColor;
    ctx.globalAlpha = Math.min(0.95, state.pourAmount * 1.4);
    for (let y = MOUTH_Y - 12; y < surfaceY - 10; y += 9) {
      const jitter = Math.sin(y * 0.4 + state.phase * 12) * 3.5;
      ctx.beginPath();
      ctx.ellipse(CENTER_X + jitter, y, 2.2, 4.2, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  if (state.displayFill <= 0.005) return;

  // Mounded grain pile
  const moundPeak = Math.min(22, 8 + state.displayFill * 16);
  const pileGrad = ctx.createLinearGradient(0, surfaceY - moundPeak, 0, INNER_BOTTOM_Y);
  pileGrad.addColorStop(0, config.topColor);
  pileGrad.addColorStop(0.45, config.midColor);
  pileGrad.addColorStop(1, config.deepColor);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(40, INNER_BOTTOM_Y + 10);
  ctx.lineTo(40, surfaceY + 8);
  ctx.quadraticCurveTo(CENTER_X, surfaceY - moundPeak * 1.7, 280, surfaceY + 8);
  ctx.lineTo(280, INNER_BOTTOM_Y + 10);
  ctx.closePath();
  ctx.fillStyle = pileGrad;
  ctx.fill();

  // Clip individual grain texture to the mound
  ctx.clip();
  const aspect = config.grainAspect ?? 2.0;
  const grainW = config.id === 'rice' ? 4.4 : 4.0;
  const grainH = grainW / aspect;
  const pileHeight = INNER_BOTTOM_Y - (surfaceY - moundPeak);

  for (let i = 0; i < SEEDED_GRAINS.length; i++) {
    const g = SEEDED_GRAINS[i];
    const gx = 56 + g.nx * 208;
    const gy = surfaceY - moundPeak + g.ny * (pileHeight + 12);
    if (gy < surfaceY - moundPeak || gy > INNER_BOTTOM_Y + 4) continue;

    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(g.angle);
    ctx.beginPath();
    ctx.ellipse(0, 0, grainW, grainH, 0, 0, Math.PI * 2);
    ctx.fillStyle =
      g.shade > 0.65
        ? config.meniscusColor
        : g.shade > 0.25
          ? config.particleColor
          : config.particleAccent;
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Active falling & bouncing grains
  for (const p of state.particles) {
    if (p.kind !== 'grain') continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.beginPath();
    ctx.ellipse(0, 0, p.size, p.size / aspect, 0, 0, Math.PI * 2);
    ctx.fillStyle = config.particleColor;
    ctx.fill();
    ctx.strokeStyle = config.particleAccent;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.restore();
  }
}
