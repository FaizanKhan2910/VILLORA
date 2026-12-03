import { Check } from 'lucide-react';
import { POOL_TRANSLATIONS } from '../../../data/poolTranslations';
import type { PoolLanguage, PriceTier } from '../../../types/pool';

export interface PoolPriceProgressProps {
  lang: PoolLanguage;
  tiers: PriceTier[];
  totalQty: number;
  unitLabel: string;
  currentUnitPrice: number;
  nextTierQty: number | null;
  nextTierPrice: number | null;
}

export function PoolPriceProgress({
  lang,
  tiers,
  totalQty,
  unitLabel,
  nextTierQty,
}: PoolPriceProgressProps) {
  const t = POOL_TRANSLATIONS[lang];
  const sorted = [...tiers].sort((a, b) => a.minQty - b.minQty);

  return (
    <section className="pool-section-block" aria-labelledby="price-tiers-heading">
      <div className="pool-section-header">
        <h2 id="price-tiers-heading" className="pool-section-heading">
          {t.priceProgressionTitle}
        </h2>
        <p className="pool-section-subtext">{t.priceProgressionSub}</p>
      </div>

      <table className="pool-tier-table">
        <thead>
          <tr>
            <th scope="col">{t.tierDemandHeader}</th>
            <th scope="col">{t.tierPriceHeader}</th>
            <th scope="col" className="align-right">
              {t.tierStatusHeader}
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((tier, idx) => {
            const isUnlocked = totalQty >= tier.minQty;
            const nextTier = sorted[idx + 1];
            const isCurrent = isUnlocked && (!nextTier || totalQty < nextTier.minQty);
            const isNext = nextTierQty === tier.minQty;
            const qtyText =
              tier.minQty === 0 ? tier.label[lang] : `${tier.minQty} ${unitLabel}`;

            return (
              <tr
                key={tier.minQty}
                className={`${isCurrent ? 'is-current' : ''} ${
                  isUnlocked ? 'is-unlocked' : ''
                } ${isNext ? 'is-next' : ''}`}
              >
                <td className="tier-demand-cell">{qtyText}</td>
                <td className="tier-price-cell">
                  ₹{tier.price}/{unitLabel}
                </td>
                <td className="tier-status-cell align-right">
                  {isCurrent ? (
                    <span className="tier-pill current">{t.tierCurrent}</span>
                  ) : isUnlocked ? (
                    <span className="tier-pill unlocked">
                      <Check size={12} />
                      {t.tierUnlocked}
                    </span>
                  ) : isNext ? (
                    <span className="tier-pill next">{t.tierNext}</span>
                  ) : (
                    <span className="tier-pill upcoming">{t.tierUpcoming}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
