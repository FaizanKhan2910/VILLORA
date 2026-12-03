import { ArrowLeft, Eye, MapPin } from 'lucide-react';
import { POOL_TRANSLATIONS } from '../../../data/poolTranslations';
import type { PoolLanguage, PoolState } from '../../../types/pool';

export interface PoolHeaderProps {
  lang: PoolLanguage;
  onLangChange: (lang: PoolLanguage) => void;
  villageName?: string;
  poolState: PoolState;
  liveViewers?: number;
  onBack: () => void;
}

export function PoolHeader({
  lang,
  onLangChange,
  villageName,
  poolState,
  liveViewers,
  onBack,
}: PoolHeaderProps) {
  const t = POOL_TRANSLATIONS[lang];

  return (
    <header className="pool-header" role="banner">
      <div className="pool-header-inner">
        <div className="pool-header-left">
          <button
            type="button"
            className="pool-back-btn"
            onClick={onBack}
            aria-label={t.backToPools}
          >
            <ArrowLeft size={16} />
            <span className="pool-back-text">{t.backToPools}</span>
          </button>

          <span className="pool-header-divider" aria-hidden="true" />

          <div className="pool-brand-group">
            <span className="pool-brand-title">{t.brandName}</span>
            <span className="pool-village-chip">
              <MapPin size={12} />
              <span>{villageName ?? t.villageName}</span>
            </span>
          </div>
        </div>

        <div className="pool-header-right">
          {typeof liveViewers === 'number' && (
            <span className="pool-viewer-pill" aria-live="polite">
              <Eye size={13} aria-hidden="true" />
              <strong>{liveViewers}</strong>
              <span className="pool-viewer-label">{t.viewingNow}</span>
            </span>
          )}

          <span className={`pool-status-badge status-${poolState.toLowerCase()}`}>
            <span className="pool-status-dot" aria-hidden="true" />
            <span>{poolState === 'OPEN' ? t.poolStatusOpen : poolState}</span>
          </span>

          <div className="pool-lang-toggle" role="group" aria-label="Language">
            <button
              type="button"
              className={lang === 'en' ? 'active' : ''}
              onClick={() => onLangChange('en')}
            >
              EN
            </button>
            <button
              type="button"
              className={lang === 'kn' ? 'active' : ''}
              onClick={() => onLangChange('kn')}
            >
              ಕನ್ನಡ
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
