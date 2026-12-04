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
      <img
        src="/assets/halli-santhe-loader.jpg"
        alt="Halli Santhe — Loading"
        className="hs-loader-photo"
      />

      <div className="hs-loader-caption-bar" aria-hidden="true">
        {subtitle !== 'COLLECTIVE VILLAGE MARKETPLACE' && (
          <p className="hs-loader-subtitle">{subtitle}</p>
        )}
        <div className="hs-loader-bar-track">
          <div className="hs-loader-bar-fill" />
        </div>
      </div>
    </div>
  );
}
