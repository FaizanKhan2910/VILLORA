import '../styles/loader.css';

interface HalliSantheLoaderProps {
  subtitle?: string;
  fullScreen?: boolean;
}

export function HalliSantheLoader({
  subtitle = 'COLLECTIVE VILLAGE MARKETPLACE',
  fullScreen = true,
}: HalliSantheLoaderProps) {
  return (
    <div
      className={`hs-loader-stage ${fullScreen ? 'fullscreen' : 'inline'}`}
      role="status"
      aria-live="polite"
      aria-label={subtitle}
    >
      <div className="hs-loader-emblem-wrap" aria-hidden="true">
        <div className="hs-loader-aura" />
        <div className="hs-loader-orbit hs-loader-orbit-1" />
        <div className="hs-loader-orbit hs-loader-orbit-2" />

        <span className="hs-loader-sparkle s1" />
        <span className="hs-loader-sparkle s2" />
        <span className="hs-loader-sparkle s3" />
        <span className="hs-loader-sparkle s4" />

        <div className="hs-loader-medallion">
          <svg viewBox="0 0 80 80" width="64" height="64" fill="none">
            {/* Banyan canopy */}
            <path
              d="M22 39 C18 33 21 25 29 24 C32 18 44 17 49 23 C56 22 62 29 59 37 C61 41 58 46 53 46 H26 C21 46 19 42 22 39 Z"
              stroke="#E2B857"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            {/* Trunk & roots */}
            <path
              d="M44 46 C44 52 46 58 51 61 M40 46 V61 M31 46 C31 51 30 54 29 56 M50 46 C51 50 53 53 55 55"
              stroke="#E2B857"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            {/* Village Hut */}
            <path
              d="M21 50 L33 41 L45 50"
              stroke="#F3D992"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M24 50 V61 H42 V50"
              stroke="#F3D992"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <rect x="30" y="53" width="6" height="8" rx="3" fill="#E2B857" />
            <line x1="16" y1="61" x2="64" y2="61" stroke="#E2B857" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </div>
      </div>

      <h2 className="hs-loader-title">Halli Santhe</h2>
      <p className="hs-loader-subtitle">{subtitle}</p>

      <div className="hs-loader-bar-track" aria-hidden="true">
        <div className="hs-loader-bar-fill" />
      </div>
    </div>
  );
}
