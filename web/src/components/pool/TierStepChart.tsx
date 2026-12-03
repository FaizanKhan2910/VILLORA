import { CheckCircle2, Sparkles, TrendingDown } from 'lucide-react';
import type { PoolTier } from '../../types/api';
import type { Language } from '../../types/scene';
import { formatQty } from './PoolPot';

interface TierStepChartProps {
  tiers: PoolTier[];
  totalQty: number;
  unit: string;
  shopPrice: number;
  currentUnitPrice: number | null;
  nextTierQty: number | null;
  nextTierPrice: number | null;
  lang: Language;
}

type TierStatus = 'unlocked' | 'active' | 'upcoming';

function getTierStatus(tier: PoolTier, totalQty: number): TierStatus {
  const hi = tier.to_qty ?? Number.POSITIVE_INFINITY;
  if (totalQty >= tier.from_qty && totalQty <= hi) {
    return 'active';
  }
  if (totalQty > hi) {
    return 'unlocked';
  }
  return 'upcoming';
}

function formatTierRange(tier: PoolTier, unit: string): string {
  if (tier.to_qty === null) {
    return `${tier.from_qty}+ ${unit}`;
  }
  return `${tier.from_qty}–${tier.to_qty} ${unit}`;
}

export function TierStepChart({
  tiers,
  totalQty,
  unit,
  shopPrice,
  currentUnitPrice,
  nextTierQty,
  nextTierPrice,
  lang,
}: TierStepChartProps) {
  const qtyNeeded =
    nextTierQty !== null ? Math.max(0, Number((nextTierQty - totalQty).toFixed(2))) : null;
  const topTierReached = tiers.length > 0 && nextTierQty === null;

  return (
    <section className="pool-card pool-tiers-card" aria-label="Collective price tiers">
      <div className="pool-section-head">
        <div>
          <span className="pool-eyebrow">
            {lang === 'kn' ? 'ಸಗಟು ಬೆಲೆ ಹಂತಗಳು' : 'Volume Discount Ladder'}
          </span>
          <h2 className="pool-section-title">
            {lang === 'kn' ? 'ಹೆಚ್ಚು ಪ್ರಮಾಣ, ಕಡಿಮೆ ಬೆಲೆ' : 'More families, lower price'}
          </h2>
        </div>
        <span className="shop-benchmark-pill">
          {lang === 'kn' ? `ಅಂಗಡಿ ಬೆಲೆ: ₹${shopPrice}/${unit}` : `Shop: ₹${shopPrice}/${unit}`}
        </span>
      </div>

      {/* Clear tier nudge callout */}
      <div
        className={`tier-nudge-banner ${topTierReached ? 'top-reached' : ''}`}
        role="status"
        aria-live="polite"
        data-testid="tier-nudge"
      >
        {topTierReached ? (
          <>
            <Sparkles size={17} className="tier-nudge-icon" aria-hidden="true" />
            <span>
              {lang === 'kn' ? (
                <>
                  ಗರಿಷ್ಠ ಸಗಟು ಹಂತ ತಲುಪಿದೆ! ಪ್ರಸ್ತುತ ಬೆಲೆ{' '}
                  <strong>
                    ₹{currentUnitPrice ?? shopPrice}/{unit}
                  </strong>{' '}
                  — ಪೂರೈಕೆದಾರರ ಬಿಡ್ಡಿಂಗ್ ನಂತರ ಇನ್ನಷ್ಟು ಕಡಿಮೆಯಾಗಬಹುದು.
                </>
              ) : (
                <>
                  Top wholesale tier reached! Every family locks in{' '}
                  <strong>
                    ₹{currentUnitPrice ?? shopPrice}/{unit}
                  </strong>{' '}
                  (or lower once suppliers bid).
                </>
              )}
            </span>
          </>
        ) : qtyNeeded !== null && nextTierPrice !== null ? (
          <>
            <TrendingDown size={17} className="tier-nudge-icon" aria-hidden="true" />
            <span>
              {lang === 'kn' ? (
                <>
                  <strong>₹{nextTierPrice}/{unit}</strong> ಬೆಲೆ ಅನ್‌ಲಾಕ್ ಮಾಡಲು ಇನ್ನೂ{' '}
                  <strong>
                    {formatQty(qtyNeeded)} {unit}
                  </strong>{' '}
                  ಸೇರಿಸಿ!
                </>
              ) : (
                <>
                  Add{' '}
                  <strong>
                    {formatQty(qtyNeeded)} more {unit}
                  </strong>{' '}
                  together to unlock{' '}
                  <strong>
                    ₹{nextTierPrice}/{unit}
                  </strong>
                  !
                </>
              )}
            </span>
          </>
        ) : null}
      </div>

      {/* Visual step bars */}
      <div className="tier-steps-list" role="list">
        {tiers.map((tier, idx) => {
          const status = getTierStatus(tier, totalQty);
          const discount = Math.max(0, Number((shopPrice - tier.price).toFixed(2)));
          const stepNumber = idx + 1;

          return (
            <div
              key={`${tier.from_qty}-${tier.price}`}
              role="listitem"
              className={`tier-step-row ${status}`}
              data-testid={`tier-step-${idx}`}
              data-active={status === 'active' ? 'true' : 'false'}
            >
              <div className="tier-step-left">
                <span className="tier-step-index">T{stepNumber}</span>
                <div className="tier-step-meta">
                  <span className="tier-step-range">{formatTierRange(tier, unit)}</span>
                  <span className="tier-step-state">
                    {status === 'active' ? (
                      <>
                        <CheckCircle2 size={12} aria-hidden="true" />
                        <span>{lang === 'kn' ? 'ಪ್ರಸ್ತುತ ಹಂತ' : 'Current active tier'}</span>
                      </>
                    ) : status === 'unlocked' ? (
                      <>
                        <CheckCircle2 size={12} aria-hidden="true" />
                        <span>{lang === 'kn' ? 'ದಾಟಿದೆ' : 'Passed'}</span>
                      </>
                    ) : (
                      <span>
                        {lang === 'kn'
                          ? `ಇನ್ನೂ ${formatQty(Math.max(0, tier.from_qty - totalQty))} ${unit} ಬೇಕು`
                          : `${formatQty(Math.max(0, tier.from_qty - totalQty))} ${unit} away`}
                      </span>
                    )}
                  </span>
                </div>
              </div>

              <div className="tier-step-right">
                <strong className="tier-step-price">
                  ₹{tier.price}
                  <small>/{unit}</small>
                </strong>
                {discount > 0 && (
                  <span className="tier-step-save">
                    {lang === 'kn' ? `-₹${discount} ಉಳಿತಾಯ` : `Save ₹${discount}`}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
