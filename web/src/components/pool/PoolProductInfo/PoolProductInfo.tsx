import { POOL_TRANSLATIONS } from '../../../data/poolTranslations';
import type { PoolLanguage, PoolProductConfig } from '../../../types/pool';

export interface PoolProductInfoProps {
  lang: PoolLanguage;
  product: PoolProductConfig;
  currentUnitPrice: number;
}

export function PoolProductInfo({
  lang,
  product,
  currentUnitPrice,
}: PoolProductInfoProps) {
  const t = POOL_TRANSLATIONS[lang];
  const savings = Math.max(0, Math.round((product.shop_price - currentUnitPrice) * 100) / 100);
  const savingsPct =
    product.shop_price > 0 ? Math.round((savings / product.shop_price) * 100) : 0;
  const unit = product.unit[lang];

  return (
    <section className="pool-product-section" aria-label={product.name[lang]}>
      <div className="pool-product-top">
        <div className="pool-product-media">
          <img
            src={product.image}
            alt={product.name[lang]}
            className="pool-product-img"
            width={72}
            height={72}
          />
        </div>

        <div className="pool-product-header-text">
          <div className="pool-product-kicker">
            <span>{product.category[lang]}</span>
            <span aria-hidden="true">·</span>
            <span className="pool-unit-text">1 {unit}</span>
          </div>
          <h1 className="pool-product-title">{product.name[lang]}</h1>
          <p className="pool-product-desc">{product.description[lang]}</p>
        </div>
      </div>

      {/* Clear, trustworthy price & savings comparison */}
      <div className="pool-price-summary">
        <div className="pool-price-main">
          <span className="pool-price-caption">{t.communityPriceLabel}</span>
          <div className="pool-price-figure">
            <strong>₹{currentUnitPrice}</strong>
            <span>/{unit}</span>
          </div>
        </div>

        <div className="pool-price-breakdown">
          <div className="pool-price-row-item">
            <span>{t.localShopLabel}:</span>
            <s className="pool-shop-strike">
              ₹{product.shop_price}/{unit}
            </s>
          </div>
          {savings > 0 && (
            <div className="pool-price-row-item savings">
              <span>{t.youSaveLabel}:</span>
              <strong>
                ₹{savings}/{unit} ({savingsPct}% {t.offLabel})
              </strong>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
