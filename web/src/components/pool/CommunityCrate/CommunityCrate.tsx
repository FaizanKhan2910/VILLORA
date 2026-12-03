import { useEffect, useRef, useState } from 'react';
import type { MaterialType } from '../../../types/pool';
import { CommunityPot } from '../CommunityPot';
import { CRATE_CAPACITY, mountCrateScene, type CrateSceneController } from './crateScene';

export interface CommunityCrateProps {
  material: MaterialType;
  /** Current collected quantity */
  currentQty: number;
  /** Target quantity for 100% crate capacity */
  targetQty: number;
  /** Incrementing trigger counter whenever new items are added */
  pourTrigger: number;
  /** Optional accessible label */
  ariaLabel?: string;
}

function computeCrateItemCount(currentQty: number, targetQty: number): number {
  if (currentQty <= 0) return 0;
  const ratio = targetQty > 0 ? currentQty / targetQty : 0;
  return Math.max(1, Math.min(CRATE_CAPACITY, Math.round(ratio * CRATE_CAPACITY)));
}

/**
 * 3D Physics-driven Community Crate for big screens (>= 880px).
 * Supports all 5 pool products: Milk pouches, Cooking Oil bottles,
 * Shampoo bottles, Rice sacks, and Wheat sacks.
 * Falls back gracefully to CommunityPot if WebGL is unavailable.
 */
export function CommunityCrate({
  material,
  currentQty,
  targetQty,
  pourTrigger,
  ariaLabel,
}: CommunityCrateProps) {
  const viewRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<CrateSceneController | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const itemCount = computeCrateItemCount(currentQty, targetQty);
  const fillPct = Math.max(0, Math.min(100, Math.round((currentQty / Math.max(1, targetQty)) * 100)));

  const initialMaterialRef = useRef(material);
  const initialCountRef = useRef(itemCount);
  initialMaterialRef.current = material;
  initialCountRef.current = itemCount;

  useEffect(() => {
    const view = viewRef.current;
    if (!view || webglFailed) return;

    const ctrl = mountCrateScene(
      view,
      initialMaterialRef.current,
      initialCountRef.current,
      () => setWebglFailed(true)
    );
    if (!ctrl) return;
    controllerRef.current = ctrl;

    let ro: ResizeObserver | null = null;
    const handleResize = () => ctrl.resize();
    if (typeof window.ResizeObserver !== 'undefined') {
      ro = new window.ResizeObserver(handleResize);
      ro.observe(view);
    } else {
      window.addEventListener('resize', handleResize);
    }

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, [webglFailed]);

  useEffect(() => {
    controllerRef.current?.setMaterial(material);
  }, [material]);

  useEffect(() => {
    controllerRef.current?.setTargetCount(itemCount);
  }, [itemCount, pourTrigger]);

  if (webglFailed) {
    return (
      <CommunityPot
        material={material}
        currentQty={currentQty}
        targetQty={targetQty}
        pourTrigger={pourTrigger}
        ariaLabel={ariaLabel}
      />
    );
  }

  return (
    <div className="community-crate-stage">
      <div
        ref={viewRef}
        className="community-crate-view"
        role="img"
        aria-label={ariaLabel ?? `Community crate ${fillPct}% full (${itemCount} of ${CRATE_CAPACITY} items)`}
      />
      <p className="community-crate-caption" aria-hidden="true">
        {itemCount} / {CRATE_CAPACITY} crate units
      </p>
    </div>
  );
}
