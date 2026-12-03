import { Pause, Play } from 'lucide-react';
import { POOL_TRANSLATIONS } from '../../../data/poolTranslations';
import type { PoolActivityItem, PoolLanguage } from '../../../types/pool';

export interface PoolActivityProps {
  lang: PoolLanguage;
  activities: PoolActivityItem[];
  liveFeedEnabled: boolean;
  onToggleLiveFeed: () => void;
}

export function PoolActivity({
  lang,
  activities,
  liveFeedEnabled,
  onToggleLiveFeed,
}: PoolActivityProps) {
  const t = POOL_TRANSLATIONS[lang];

  return (
    <section
      className="pool-section-block pool-activity-section"
      aria-labelledby="activity-heading"
      aria-live="polite"
    >
      <div className="pool-activity-header">
        <h2 id="activity-heading" className="pool-section-heading">
          {t.activityTitle}
        </h2>

        <button
          type="button"
          className={`pool-live-toggle ${liveFeedEnabled ? 'is-live' : ''}`}
          onClick={onToggleLiveFeed}
          aria-pressed={liveFeedEnabled}
        >
          <span className="pool-live-dot" aria-hidden="true" />
          <span>{liveFeedEnabled ? t.liveFeedOn : t.liveFeedPaused}</span>
          {liveFeedEnabled ? <Pause size={12} /> : <Play size={12} />}
        </button>
      </div>

      <ul className="pool-activity-list">
        {activities.map((item) => {
          const unit = item.unitLabel?.[lang] ?? '';
          return (
            <li key={item.id} className={`pool-activity-row type-${item.type}`}>
              <span className="pool-activity-bullet" aria-hidden="true" />
              <div className="pool-activity-content">
                <span className="pool-activity-text">
                  <strong>{item.householdName[lang]}</strong>{' '}
                  {item.type === 'joined' && (
                    <>
                      {t.joinedActionText} +{item.qtyDelta} {unit}
                    </>
                  )}
                  {item.type === 'increased' && (
                    <>
                      {t.increasedActionText} +{item.qtyDelta} {unit}
                    </>
                  )}
                  {item.type === 'milestone' && (
                    <>
                      {t.milestoneActionText} ₹{item.milestonePrice}
                    </>
                  )}
                </span>
                <span className="pool-activity-time">{item.timeAgo[lang]}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
