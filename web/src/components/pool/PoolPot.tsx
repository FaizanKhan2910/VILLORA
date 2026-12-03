import type { PoolTier } from '../../types/api';
import type { Language } from '../../types/scene';

interface PoolPotProps {
  totalQty: number;
  unit: string;
  households: number;
  orderCount?: number;
  currentUnitPrice: number | null;
  shopPrice: number;
  tiers: PoolTier[];
  lang: Language;
}

export function formatQty(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

export function computePotFillPercent(totalQty: number, tiers: PoolTier[]): {
  fillPercent: number;
  goalQty: number;
} {
  const maxFrom = tiers.reduce((acc, t) => Math.max(acc, t.from_qty), 0);
  const maxTo = tiers.reduce((acc, t) => Math.max(acc, t.to_qty ?? 0), 0);
  const goalQty = Math.max(maxFrom, maxTo, 100);
  const ratio = goalQty > 0 ? totalQty / goalQty : 0;
  const clamped = Math.min(1, Math.max(0, ratio));
  return {
    fillPercent: Math.round(clamped * 100),
    goalQty,
  };
}

export function PoolPot({
  totalQty,
  unit,
  households,
  currentUnitPrice,
  shopPrice,
  tiers,
  lang,
}: PoolPotProps) {
  const { fillPercent, goalQty } = computePotFillPercent(totalQty, tiers);
  const activePrice = currentUnitPrice ?? shopPrice;
  const savingsPerUnit = Math.max(0, Number((shopPrice - activePrice).toFixed(2)));

  // Interior liquid geometry: y=218 (0% empty bottom) up to y=68 (100% neck brim)
  const potBottomY = 218;
  const potTopY = 68;
  const usableHeight = potBottomY - potTopY;
  const liquidTopY = potBottomY - (fillPercent / 100) * usableHeight;

  const milestoneTicks = tiers
    .filter((t) => t.from_qty > 0 && t.from_qty <= goalQty)
    .map((t) => {
      const ratio = Math.min(1, Math.max(0, t.from_qty / goalQty));
      const y = potBottomY - ratio * usableHeight;
      const reached = totalQty >= t.from_qty;
      return { qty: t.from_qty, price: t.price, y, reached };
    });

  return (
    <section className="pool-card pool-pot-card" aria-label="Collective village pot">
      <div className="pool-section-head">
        <span className="pool-eyebrow">
          {lang === 'kn' ? 'ಸಾಮೂಹಿಕ ಸಂಗ್ರಹ ಪಾತ್ರೆ' : 'Collective Village Vessel'}
        </span>
        <span className="pool-pot-pct-pill" data-testid="pool-pot-pct">
          {fillPercent}% {lang === 'kn' ? 'ತುಂಬಿದೆ' : 'filled'}
        </span>
      </div>

      <div className="pool-pot-stage">
        <div
          className="pool-pot-aura"
          style={{ opacity: 0.32 + (fillPercent / 100) * 0.58 }}
          aria-hidden="true"
        />

        <svg
          viewBox="0 0 280 256"
          className="pool-pot-svg"
          role="img"
          aria-label={`Village collective pot ${fillPercent}% full with ${formatQty(totalQty)} ${unit}`}
          data-testid="pool-pot-fill"
          data-fill-percent={fillPercent}
        >
          <defs>
            <clipPath id="villora-pot-cavity">
              <path d="M 96 66 C 98 82, 54 102, 52 150 C 50 194, 84 220, 140 220 C 196 220, 230 194, 228 150 C 226 102, 182 82, 184 66 Z" />
            </clipPath>

            <linearGradient id="villora-liquid-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffd778" />
              <stop offset="45%" stopColor="#eda138" />
              <stop offset="100%" stopColor="#9c5116" />
            </linearGradient>

            <linearGradient id="villora-pot-body" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="rgba(76, 52, 31, 0.72)" />
              <stop offset="52%" stopColor="rgba(34, 24, 16, 0.86)" />
              <stop offset="100%" stopColor="rgba(58, 38, 22, 0.78)" />
            </linearGradient>

            <linearGradient id="villora-brass-rim" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#b97d28" />
              <stop offset="32%" stopColor="#fbe094" />
              <stop offset="65%" stopColor="#d89b38" />
              <stop offset="100%" stopColor="#9c641c" />
            </linearGradient>
          </defs>

          {/* Pedestal shadow */}
          <ellipse cx="140" cy="232" rx="74" ry="10" fill="rgba(0, 0, 0, 0.52)" />

          {/* Brass base ring */}
          <path
            d="M 96 218 L 184 218 L 192 229 C 192 233, 88 233, 88 229 Z"
            fill="url(#villora-brass-rim)"
            opacity="0.82"
          />

          {/* Vessel body backdrop */}
          <path
            d="M 94 64 C 96 82, 50 102, 48 150 C 46 197, 82 222, 140 222 C 198 222, 234 197, 232 150 C 230 102, 184 82, 186 64 Z"
            fill="url(#villora-pot-body)"
            stroke="rgba(244, 198, 108, 0.58)"
            strokeWidth="2.2"
          />

          {/* Clipped rising liquid fill */}
          <g clipPath="url(#villora-pot-cavity)">
            <g
              className="pool-pot-liquid-group"
              style={{
                transform: `translateY(${liquidTopY}px)`,
                transition: 'transform 0.75s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {/* Soft surface wave */}
              {fillPercent > 0 && (
                <path
                  d="M 24 0 Q 68 -6, 112 0 T 200 0 T 270 0 L 270 220 L 24 220 Z"
                  fill="url(#villora-liquid-grad)"
                />
              )}
              {fillPercent > 0 && (
                <ellipse
                  cx="140"
                  cy="1"
                  rx="84"
                  ry="5.5"
                  fill="rgba(255, 241, 194, 0.48)"
                />
              )}
            </g>

            {/* Subtle etched interior rings */}
            {milestoneTicks.map((tick) => (
              <line
                key={tick.qty}
                x1="54"
                x2="226"
                y1={tick.y}
                y2={tick.y}
                stroke={tick.reached ? 'rgba(255, 248, 220, 0.42)' : 'rgba(244, 198, 108, 0.2)'}
                strokeDasharray="4 4"
                strokeWidth="1"
              />
            ))}
          </g>

          {/* Specular Kodachrome glass/brass highlight along left curve */}
          <path
            d="M 100 76 C 92 94, 64 114, 63 152 C 62 180, 78 202, 104 212"
            fill="none"
            stroke="rgba(255, 242, 204, 0.26)"
            strokeWidth="4"
            strokeLinecap="round"
          />

          {/* Decorative traditional neck band */}
          <path
            d="M 92 64 Q 140 70, 188 64"
            fill="none"
            stroke="url(#villora-brass-rim)"
            strokeWidth="4.5"
            strokeLinecap="round"
          />

          {/* Flared brass handi lip */}
          <path
            d="M 80 48 C 80 42, 200 42, 200 48 L 190 64 C 190 68, 90 68, 90 64 Z"
            fill="url(#villora-brass-rim)"
            stroke="rgba(255, 240, 196, 0.65)"
            strokeWidth="1.2"
          />
          <ellipse
            cx="140"
            cy="48"
            rx="60"
            ry="6.5"
            fill="rgba(26, 18, 11, 0.86)"
            stroke="rgba(255, 232, 174, 0.62)"
            strokeWidth="1.2"
          />

          {/* Right-side brass tier gauge markers */}
          {milestoneTicks.map((tick) => (
            <g key={`label-${tick.qty}`} transform={`translate(234, ${tick.y})`}>
              <line
                x1="-6"
                x2="4"
                y1="0"
                y2="0"
                stroke={tick.reached ? '#5ce1a0' : 'rgba(244, 198, 108, 0.55)'}
                strokeWidth="1.5"
              />
              <text
                x="8"
                y="3.5"
                fill={tick.reached ? '#86efac' : 'rgba(245, 232, 206, 0.72)'}
                fontSize="9.5"
                fontFamily="var(--font-mono)"
                fontWeight="600"
              >
                {tick.qty}
              </text>
            </g>
          ))}

          {/* Center quantity readout badge overlaid on vessel */}
          <g transform="translate(140, 146)" textAnchor="middle">
            <rect
              x="-56"
              y="-24"
              width="112"
              height="46"
              rx="4"
              fill="rgba(16, 12, 8, 0.78)"
              stroke="rgba(248, 206, 118, 0.52)"
              strokeWidth="1"
            />
            <text
              x="0"
              y="-2"
              fill="#fff8e6"
              fontSize="18"
              fontFamily="var(--font-display)"
              fontWeight="800"
            >
              {formatQty(totalQty)} {unit}
            </text>
            <text
              x="0"
              y="14"
              fill="rgba(246, 208, 130, 0.9)"
              fontSize="9.5"
              fontFamily="var(--font-mono)"
              fontWeight="600"
            >
              {lang === 'kn' ? `ಗುರಿ ${goalQty} ${unit}` : `GOAL ${goalQty} ${unit.toUpperCase()}`}
            </text>
          </g>
        </svg>
      </div>

      <div className="pool-metrics-grid">
        <div className="pool-metric-tile">
          <span className="pool-metric-label">
            {lang === 'kn' ? 'ಒಟ್ಟು ಪ್ರಮಾಣ' : 'Pooled Volume'}
          </span>
          <strong className="pool-metric-value" data-testid="metric-total-qty">
            {formatQty(totalQty)} <small>{unit}</small>
          </strong>
          <span className="pool-metric-sub">
            {lang === 'kn'
              ? `${goalQty} ${unit} ಗರಿಷ್ಠ ಗುರಿ`
              : `of ${goalQty} ${unit} top tier`}
          </span>
        </div>

        <div className="pool-metric-tile">
          <span className="pool-metric-label">
            {lang === 'kn' ? 'ಸೇರಿದ ಕುಟುಂಬಗಳು' : 'Families Joined'}
          </span>
          <strong className="pool-metric-value" data-testid="metric-households">
            {households} <small>/ 150</small>
          </strong>
          <span className="pool-metric-sub">
            {lang === 'kn' ? 'ಗ್ರಾಮದ ಕುಟುಂಬಗಳು' : 'village households'}
          </span>
        </div>

        <div className="pool-metric-tile highlight">
          <span className="pool-metric-label">
            {lang === 'kn' ? 'ಪ್ರಸ್ತುತ ಗುಂಪಿನ ಬೆಲೆ' : 'Current Pool Price'}
          </span>
          <strong className="pool-metric-value accent" data-testid="metric-unit-price">
            ₹{activePrice} <small>/ {unit}</small>
          </strong>
          <span className="pool-metric-sub savings">
            {savingsPerUnit > 0
              ? lang === 'kn'
                ? `ಅಂಗಡಿ ₹${shopPrice} ಗಿಂತ ₹${savingsPerUnit} ಉಳಿತಾಯ`
                : `Save ₹${savingsPerUnit}/${unit} vs ₹${shopPrice} shop`
              : lang === 'kn'
                ? `ಅಂಗಡಿ ಬೆಲೆ ₹${shopPrice}/${unit}`
                : `Shop benchmark ₹${shopPrice}/${unit}`}
          </span>
        </div>
      </div>
    </section>
  );
}
