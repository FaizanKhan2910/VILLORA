import { ArrowLeft, Compass, MapPin, Sparkles, Users } from 'lucide-react';
import { TRANSLATIONS } from '../data/translations';
import { VILLAGES, VILLAGE_BY_ID } from '../data/villages';
import type { Language, VillageId } from '../types/scene';

interface HeroPanelProps {
  lang: Language;
  activeVillage: VillageId;
  familiesCount: number;
  showPoolNotice: boolean;
  onJoinPool: () => void;
  onExploreVillages: () => void;
  onSelectVillage: (id: VillageId) => void;
}

export function HeroPanel({
  lang,
  activeVillage,
  familiesCount,
  showPoolNotice,
  onJoinPool,
  onExploreVillages,
  onSelectVillage,
}: HeroPanelProps) {
  const t = TRANSLATIONS[lang];
  const village = VILLAGE_BY_ID[activeVillage];
  const isHub = activeVillage === 'chinnapura';

  return (
    <aside className="hero-dock" aria-label="Halli Santhe overview panel">
      <div className="hero-card">
        {isHub ? (
          <>
            <div className="hero-badge">
              <Sparkles size={13} />
              <span>{t.heroBadge}</span>
            </div>

            <h1 className="hero-title">
              {t.heroTitleStart} <span>{t.heroTitleAccent}</span>
            </h1>

            <p className="hero-subtitle">{t.heroSubtitle}</p>

            <div className="hero-actions">
              <button type="button" className="btn-primary" onClick={onJoinPool}>
                <Users size={17} />
                <span>{t.ctaPrimary}</span>
              </button>
              <button type="button" className="btn-secondary" onClick={onExploreVillages}>
                <Compass size={17} />
                <span>{t.ctaSecondary}</span>
              </button>
            </div>

            {showPoolNotice && (
              <div className="pool-toast" role="status">
                {t.poolPreviewNote}
              </div>
            )}

            <div className="live-counter" aria-live="polite">
              <span className="live-dot" aria-hidden="true" />
              <span>
                <strong>{familiesCount}</strong> / 150 {t.familiesJoined}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="hero-badge">
              <MapPin size={13} />
              <span>{village.taluk[lang]}</span>
            </div>

            <h1 className="hero-title">
              {village.name[lang]}
            </h1>

            <div className="village-landmark-tag">
              <span
                className="village-pin-dot"
                style={{ background: village.accent, boxShadow: `0 0 10px ${village.accent}` }}
              />
              <span>{village.landmarkTitle[lang]}</span>
            </div>

            <p className="hero-subtitle">{village.description[lang]}</p>

            <div className="hero-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onSelectVillage('chinnapura')}
              >
                <ArrowLeft size={16} />
                <span>{t.backToHub}</span>
              </button>
            </div>
          </>
        )}

        <div className="village-chips-section">
          <div className="village-chips-label">{t.navVillages}</div>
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
