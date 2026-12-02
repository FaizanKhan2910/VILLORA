import { useEffect, useRef, useState } from 'react';
import { TRANSLATIONS } from '../data/translations';
import { VILLAGES } from '../data/villages';
import { mountKolarScene, type ProjectedPin } from '../scene/KolarSceneManager';
import type { Language, SceneController, VillageId } from '../types/scene';

interface SceneViewportProps {
  lang: Language;
  onControllerReady: (ctrl: SceneController | null) => void;
  onIntroStateChange: (active: boolean) => void;
  onIntroCaption: (stage: 0 | 1 | 2 | null) => void;
  onSelectVillage: (id: VillageId) => void;
}

export function SceneViewport({
  lang,
  onControllerReady,
  onIntroStateChange,
  onIntroCaption,
  onSelectVillage,
}: SceneViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pinRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [webglFailed, setWebglFailed] = useState(false);

  const callbacksRef = useRef({
    onControllerReady,
    onIntroStateChange,
    onIntroCaption,
  });
  callbacksRef.current = {
    onControllerReady,
    onIntroStateChange,
    onIntroCaption,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const handlePins = (pins: ProjectedPin[]) => {
      for (const pin of pins) {
        const el = pinRefs.current[pin.id];
        if (!el) continue;
        if (pin.visible) {
          el.style.transform = `translate3d(${Math.round(pin.x)}px, ${Math.round(pin.y)}px, 0) translate(-50%, -50%)`;
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
        } else {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        }
      }
    };

    const controller = mountKolarScene(canvas, container, {
      onIntroStateChange: (active) => callbacksRef.current.onIntroStateChange(active),
      onIntroCaption: (stage) => callbacksRef.current.onIntroCaption(stage),
      onPinPositions: handlePins,
      onWebGLError: () => setWebglFailed(true),
    });

    callbacksRef.current.onControllerReady(controller);

    return () => {
      callbacksRef.current.onControllerReady(null);
      controller?.dispose();
    };
  }, []);

  const t = TRANSLATIONS[lang];

  return (
    <div className="scene-viewport" ref={containerRef}>
      {!webglFailed ? (
        <canvas
          ref={canvasRef}
          className="scene-canvas"
          role="img"
          aria-label="Live realistic 3D Kolar District landscape featuring Chinnapura Halli Santhe store, Kammasandra Kotilingeshwara Temple, Kurudumale 13.5-ft Ganesha, Avani Pushkarini and Betta, Paparajanahalli atop Antaragange, and Hanumanahalli bat cave"
        />
      ) : (
        <div className="webgl-fallback">
          <div className="webgl-fallback-box">
            <h2>{t.webglFallbackTitle}</h2>
            <p>{t.webglFallbackSub}</p>
          </div>
        </div>
      )}

      <div className="scene-vignette" aria-hidden="true" />

      <div className="pins-layer" aria-label="Kolar village 3D markers">
        {VILLAGES.map((v) => (
          <button
            key={v.id}
            ref={(el) => {
              pinRefs.current[v.id] = el;
            }}
            type="button"
            className="village-pin"
            style={{ opacity: 0, pointerEvents: 'none' }}
            onClick={() => onSelectVillage(v.id)}
            title={`${v.name[lang]} — ${v.landmarkTitle[lang]}`}
          >
            <span
              className="village-pin-dot"
              style={{ background: v.accent, boxShadow: `0 0 8px ${v.accent}` }}
            />
            <span>{v.name[lang]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
