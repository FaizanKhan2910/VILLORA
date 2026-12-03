import { ArrowLeft, ArrowRight, Compass, Users } from 'lucide-react';
import { TRANSLATIONS } from '../data/translations';
import { VILLAGES, VILLAGE_BY_ID } from '../data/villages';
import type { Pool } from '../types/api';
import type { Language, VillageId } from '../types/scene';

interface HeroPanelProps {
  lang: Language;
  activeVillage: VillageId;
  familiesCount: number;
  livePool?: Pool | null;
  isPoolLive?: boolean;
  showPoolNotice: boolean;
  onJoinPool: () => void;
  onExploreVillages: () => void;
  onSelectVillage: (id: VillageId) => void;
}

export function HeroPanel({
  lang,
  activeVillage,
  familiesCount,
  livePool = null,
  isPoolLive = false,
  showPoolNotice,
  onJoinPool,
  onExploreVillages,
  onSelectVillage,
}: HeroPanelProps) {
  const t = TRANSLATIONS[lang];
  const village = VILLAGE_BY_ID[activeVillage];
  const isHub = activeVillage === 'chinnapura';

  const displayUnitPrice = livePool?.current_unit_price ?? livePool?.shop_price ?? null;

  return (
    <aside className="hero-dock" aria-label="Halli Santhe overview panel">
      <div className="hero-card">
        {isHub ? (
          <>
            <div className="hero-eyebrow-row">
              <span className="hero-badge">{t.heroBadge}</span>
              <span className="hero-eyebrow-line" aria-hidden="true" />
            </div>

            <h1 className="hero-title">
              {t.heroTitleStart} <span>{t.heroTitleAccent}</span>
            </h1>

            <p className="hero-subtitle">{t.heroSubtitle}</p>

            <div className="hero-actions">
              <button type="button" className="btn-primary" onClick={onJoinPool}>
                <Users size={17} aria-hidden="true" />
                <span>{t.ctaPrimary}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
              <button type="button" className="btn-secondary" onClick={onExploreVillages}>
                <Compass size={17} aria-hidden="true" />
                <span>{t.ctaSecondary}</span>
              </button>
            </div>

            {showPoolNotice && (
              <div className="pool-toast" role="status">
                {t.poolPreviewNote}
              </div>
            )}

            <div className="live-counter" aria-live="polite">
              <span
                className="live-dot"
                aria-hidden="true"
                style={
                  isPoolLive
                    ? undefined
                    : { background: '#f0b84b', boxShadow: '0 0 8px rgba(240, 184, 75, 0.5)' }
                }
              />
              <span>
                <strong>{familiesCount}</strong> / 150 {t.familiesJoined}
                {livePool && (
                  <>
                    {' · '}
                    <strong>
                      {Number(livePool.total_qty.toFixed(2))} {livePool.unit}
                    </strong>
                    {displayUnitPrice !== null ? ` @ ₹${displayUnitPrice}` : ''}
                  </>
                )}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="hero-eyebrow-row">
              <span className="hero-badge">{village.taluk[lang]}</span>
              <span className="hero-eyebrow-line" aria-hidden="true" />
            </div>

            <h1 className="hero-title">{village.name[lang]}</h1>

            <div className="village-landmark-tag">
              <span
                className="village-pin-dot"
                style={{ background: village.accent, boxShadow: `0 0 10px ${village.accent}` }}
              />
              <span>{village.landmarkTitle[lang]}</span>
            </div>

            <p className="hero-subtitle">{village.description[lang]}</p>

            <div className="hero-actions">
              <button type="button" className="btn-primary" onClick={onJoinPool}>
                <Users size={16} aria-hidden="true" />
                <span>{t.ctaPrimary}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onSelectVillage('chinnapura')}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{t.backToHub}</span>
              </button>
            </div>
          </>
        )}

        <div className="village-chips-section">
          <div className="village-chips">
            {VILLAGES.filter((v) => v.id !== 'chinnapura').map((v) => (
              <button
                key={v.id}
                type="button"
                className={`village-chip ${v.id === activeVillage ? 'active' : ''}`}
                onClick={() => onSelectVillage(v.id)}
              >
                <span
                  className="village-pin-dot"
                  style={{ background: v.accent }}
                  aria-hidden="true"
                />
                <span>{v.name[lang]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
