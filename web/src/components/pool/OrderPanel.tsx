import { type FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ApiError, submitPoolOrder } from '../../lib/api';
import type { Household, PlaceOrderResponse, Pool } from '../../types/api';
import type { Language } from '../../types/scene';

interface OrderPanelProps {
  pool: Pool;
  lang: Language;
  householdsList: Household[];
  onOrderSuccess: (response: PlaceOrderResponse) => Promise<void> | void;
}

interface OrderReceipt {
  orderId: string;
  householdId: number;
  qty: number;
  holdAmount: number;
  unit: string;
}

interface FriendlyError {
  status: number;
  title: string;
  message: string;
}

const MIN_QTY = 1;
const MAX_QTY = 10;
const PRESET_QTYS = [1, 2, 3, 5, 10] as const;

function formatInr(amount: number): string {
  if (!Number.isFinite(amount)) return '0';
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

function toFriendlyOrderError(
  err: unknown,
  householdId: number,
  poolState: string,
  lang: Language
): FriendlyError {
  if (err instanceof ApiError) {
    const detailLower = (err.detail ?? err.message).toLowerCase();

    if (err.status === 409) {
      if (detailLower.includes('not open') || poolState !== 'OPEN') {
        return {
          status: 409,
          title: lang === 'kn' ? 'ಗುಂಪು ಮುಚ್ಚಲಾಗಿದೆ' : 'Pool is closed for orders',
          message:
            lang === 'kn'
              ? `ಈ ಗ್ರಾಮದ ಗುಂಪು ಪ್ರಸ್ತುತ ${poolState} ಹಂತದಲ್ಲಿದೆ. ಹೊಸ ಆರ್ಡರ್‌ಗಳನ್ನು ಸ್ವೀಕರಿಸುತ್ತಿಲ್ಲ.`
              : `This village pool is currently ${poolState} and is no longer accepting new orders.`,
        };
      }
      if (detailLower.includes('not active')) {
        return {
          status: 409,
          title: lang === 'kn' ? 'ಕುಟುಂಬ ಖಾತೆ ಸಕ್ರಿಯವಾಗಿಲ್ಲ' : 'Household inactive',
          message:
            lang === 'kn'
              ? `ಕುಟುಂಬ #${householdId} ಪ್ರಸ್ತುತ ಸಕ್ರಿಯವಾಗಿಲ್ಲ.`
              : `Household #${householdId} is not marked active in the village register.`,
        };
      }
      return {
        status: 409,
        title: lang === 'kn' ? 'ಈ ಕುಟುಂಬ ಈಗಾಗಲೇ ಸೇರಿದೆ' : 'Family already joined this pool',
        message:
          lang === 'kn'
            ? `ಕುಟುಂಬ #${householdId} ಈ ಗುಂಪಿನಲ್ಲಿ ಈಗಾಗಲೇ ಆರ್ಡರ್ ಮಾಡಿದೆ. ಇನ್ನೊಂದು ಆರ್ಡರ್ ಪರೀಕ್ಷಿಸಲು ಮೇಲಿನ ಬೇರೆ ಕುಟುಂಬದ ಸಂಖ್ಯೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.`
            : `Family #${householdId} already has an order in this pool. Select a different family ID above to place another household's order.`,
      };
    }

    if (err.status === 404) {
      return {
        status: 404,
        title: lang === 'kn' ? 'ಕುಟುಂಬ ಕಂಡುಬಂದಿಲ್ಲ' : 'Household not found',
        message:
          lang === 'kn'
            ? `ಕುಟುಂಬ #${householdId} ನೋಂದಣಿಯಲ್ಲಿ ಇಲ್ಲ. ದಯವಿಟ್ಟು 1 ರಿಂದ 150 ರ ಒಳಗಿನ ಸಂಖ್ಯೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.`
            : `Family #${householdId} is not in the village register. Please choose an ID between 1 and 150.`,
      };
    }

    if (err.status === 422) {
      return {
        status: 422,
        title: lang === 'kn' ? 'ಆರ್ಡರ್ ವಿವರ ಪರಿಶೀಲಿಸಿ' : 'Invalid order details',
        message:
          lang === 'kn'
            ? 'ದಯವಿಟ್ಟು ಸರಿಯಾದ ಪ್ರಮಾಣ (1–10) ಮತ್ತು ಗರಿಷ್ಠ ಬೆಲೆಯನ್ನು ನಮೂದಿಸಿ.'
            : 'Please enter a valid quantity (1–10) and maximum price.',
      };
    }

    if (err.status === 0) {
      return {
        status: 0,
        title: lang === 'kn' ? 'ಸರ್ವರ್ ಸಂಪರ್ಕ ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ' : 'Cannot reach pool server',
        message:
          lang === 'kn'
            ? 'ಸರ್ವರ್ ಸಂಪರ್ಕ ಕಡಿತಗೊಂಡಿದೆ. ದಯವಿಟ್ಟು ಬ್ಯಾಕೆಂಡ್ ಚಾಲನೆಯಲ್ಲಿದೆಯೇ ಎಂದು ಪರಿಶೀಲಿಸಿ.'
            : 'Could not connect to the Halli Santhe server. Make sure the backend is running on port 8000 and try again.',
      };
    }

    return {
      status: err.status,
      title: lang === 'kn' ? 'ಆರ್ಡರ್ ವಿಫಲವಾಗಿದೆ' : 'Could not place order',
      message: err.message,
    };
  }

  return {
    status: -1,
    title: lang === 'kn' ? 'ಆರ್ಡರ್ ವಿಫಲವಾಗಿದೆ' : 'Something went wrong',
    message:
      lang === 'kn'
        ? 'ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಪ್ರಯತ್ನಿಸಿ.'
        : 'Unable to submit your order right now. Please try again.',
  };
}

export function OrderPanel({
  pool,
  lang,
  householdsList,
  onOrderSuccess,
}: OrderPanelProps) {
  const [householdId, setHouseholdId] = useState<number>(1);
  const [qty, setQty] = useState<number>(2);
  const [limitPriceInput, setLimitPriceInput] = useState<string>(() => String(pool.shop_price));
  const [limitTouched, setLimitTouched] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [receipt, setReceipt] = useState<OrderReceipt | null>(null);
  const [submitError, setSubmitError] = useState<FriendlyError | null>(null);

  useEffect(() => {
    if (!limitTouched) {
      setLimitPriceInput(String(pool.shop_price));
    }
  }, [pool.id, pool.shop_price, limitTouched]);

  const parsedLimit = Number.parseFloat(limitPriceInput);
  const effectiveLimit =
    Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : pool.shop_price;
  const estimatedHold = Number((qty * effectiveLimit).toFixed(2));
  const currentTierPrice = pool.current_unit_price ?? pool.shop_price;
  const estimatedAtCurrentTier = Number((qty * currentTierPrice).toFixed(2));
  const isPoolOpen = pool.state === 'OPEN';

  const selectedHousehold = householdsList.find((h) => h.id === householdId);

  const adjustQty = (delta: number) => {
    setQty((prev) => Math.min(MAX_QTY, Math.max(MIN_QTY, prev + delta)));
  };

  const handleStepNextFamily = () => {
    setHouseholdId((prev) => (prev >= 150 ? 1 : prev + 1));
    setSubmitError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || !isPoolOpen) return;

    if (!Number.isInteger(householdId) || householdId < 1) {
      setSubmitError({
        status: 422,
        title: lang === 'kn' ? 'ಮಾನ್ಯ ಕುಟುಂಬ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ' : 'Invalid household ID',
        message:
          lang === 'kn'
            ? 'ದಯವಿಟ್ಟು 1 ರಿಂದ 150 ರ ಒಳಗಿನ ಕುಟುಂಬದ ಸಂಖ್ಯೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
            : 'Choose a household ID between 1 and 150.',
      });
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await submitPoolOrder(pool.id, {
        household_id: householdId,
        qty,
        limit_price: effectiveLimit,
      });

      setReceipt({
        orderId: res.order_id ?? 'confirmed',
        householdId,
        qty,
        holdAmount: estimatedHold,
        unit: pool.unit,
      });

      await onOrderSuccess(res);
    } catch (err) {
      setSubmitError(toFriendlyOrderError(err, householdId, pool.state, lang));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="pool-card pool-order-card" aria-label="Join village pool">
      <div className="pool-section-head">
        <div>
          <span className="pool-eyebrow">
            {lang === 'kn' ? 'ನಿಮ್ಮ ಕುಟುಂಬದ ಆರ್ಡರ್' : 'Place Family Order'}
          </span>
          <h2 className="pool-section-title">
            {lang === 'kn' ? 'ಗ್ರಾಮದ ಗುಂಪಿಗೆ ಸೇರಿ' : 'Join this collective buy'}
          </h2>
        </div>
      </div>

      <form className="order-form" onSubmit={handleSubmit} noValidate>
        {/* Household ID selector + quick numeric input */}
        <div className="order-field">
          <div className="order-label-row">
            <label htmlFor="household-id-input" className="order-label">
              <Users size={14} aria-hidden="true" />
              <span>{lang === 'kn' ? 'ಕುಟುಂಬದ ಗುರುತು (1–150)' : 'Family / Household ID'}</span>
            </label>
            <button
              type="button"
              className="next-family-btn"
              onClick={handleStepNextFamily}
              title="Pick next family ID for quick multi-family testing"
            >
              <span>{lang === 'kn' ? 'ಮುಂದಿನ ಕುಟುಂಬ' : 'Next family'}</span>
              <ArrowRight size={12} />
            </button>
          </div>

          <div className="household-picker-row">
            <input
              id="household-id-input"
              type="number"
              min={1}
              max={150}
              step={1}
              className="order-input household-num-input"
              value={householdId}
              onChange={(e) => {
                const v = Number.parseInt(e.target.value, 10);
                setHouseholdId(Number.isFinite(v) ? v : 1);
                setSubmitError(null);
              }}
              aria-label="Household ID"
            />

            {householdsList.length > 0 ? (
              <select
                className="order-select"
                aria-label="Select village family"
                value={selectedHousehold ? householdId : ''}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(v)) {
                    setHouseholdId(v);
                    setSubmitError(null);
                  }
                }}
              >
                {!selectedHousehold && (
                  <option value="">Family #{householdId}</option>
                )}
                {householdsList.map((h) => (
                  <option key={h.id} value={h.id}>
                    #{h.id} · {h.name} {h.shg_code ? `(${h.shg_code})` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <div className="household-fallback-tag">
                {lang === 'kn' ? `ಕುಟುಂಬ #${householdId} · ಚಿನ್ನಾಪುರ` : `Family #${householdId} · ${pool.village}`}
              </div>
            )}
          </div>
        </div>

        {/* Quantity stepper (1 to 10) */}
        <div className="order-field">
          <span className="order-label">
            {lang === 'kn' ? `ಪ್ರಮಾಣ (${pool.unit})` : `Quantity (${pool.unit})`}
          </span>

          <div className="qty-stepper-row">
            <button
              type="button"
              className="stepper-btn"
              onClick={() => adjustQty(-1)}
              disabled={qty <= MIN_QTY || submitting}
              aria-label="Decrease quantity"
            >
              <Minus size={16} />
            </button>

            <div className="qty-readout" aria-live="polite" data-testid="order-qty-value">
              <strong>{qty}</strong>
              <span>{pool.unit}</span>
            </div>

            <button
              type="button"
              className="stepper-btn"
              onClick={() => adjustQty(1)}
              disabled={qty >= MAX_QTY || submitting}
              aria-label="Increase quantity"
            >
              <Plus size={16} />
            </button>
          </div>

          <div className="qty-presets" role="group" aria-label="Quick quantity">
            {PRESET_QTYS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`qty-preset-chip ${qty === preset ? 'active' : ''}`}
                onClick={() => setQty(preset)}
                disabled={submitting}
              >
                {preset} {pool.unit}
              </button>
            ))}
          </div>
        </div>

        {/* Limit price input defaulting to shop_price */}
        <div className="order-field">
          <div className="order-label-row">
            <label htmlFor="limit-price-input" className="order-label">
              {lang === 'kn'
                ? `ಗರಿಷ್ಠ ಮಿತಿ ಬೆಲೆ (₹ / ${pool.unit})`
                : `Max price ceiling (₹ / ${pool.unit})`}
            </label>
            <span className="order-hint-inline">
              {lang === 'kn' ? `ಅಂಗಡಿ ಬೆಲೆ ₹${pool.shop_price}` : `Default shop ₹${pool.shop_price}`}
            </span>
          </div>

          <div className="limit-input-wrap">
            <span className="currency-prefix" aria-hidden="true">
              ₹
            </span>
            <input
              id="limit-price-input"
              type="number"
              min={1}
              step="1"
              className="order-input limit-input"
              value={limitPriceInput}
              onChange={(e) => {
                setLimitTouched(true);
                setLimitPriceInput(e.target.value);
              }}
              disabled={submitting}
            />
            <span className="unit-suffix">/ {pool.unit}</span>
          </div>
        </div>

        {/* Pre-submit transparent hold summary */}
        <div className="hold-preview-box">
          <div className="hold-preview-line">
            <span>{lang === 'kn' ? 'ತಾತ್ಕಾಲಿಕ ಕಾಯ್ದಿರಿಸುವಿಕೆ (Hold)' : 'Refundable max hold'}</span>
            <strong>₹{formatInr(estimatedHold)}</strong>
          </div>
          <div className="hold-preview-line muted">
            <span>
              {lang === 'kn'
                ? `ಪ್ರಸ್ತುತ ಹಂತದ ಬೆಲೆಯಲ್ಲಿ (₹${currentTierPrice}/${pool.unit})`
                : `Est. at current ₹${currentTierPrice}/${pool.unit} tier`}
            </span>
            <span>₹{formatInr(estimatedAtCurrentTier)}</span>
          </div>
        </div>

        <button
          type="submit"
          className="btn-primary join-submit-btn"
          disabled={submitting || !isPoolOpen}
          data-testid="join-pool-btn"
        >
          {submitting ? (
            <>
              <Loader2 size={17} className="spin-icon" aria-hidden="true" />
              <span>{lang === 'kn' ? 'ಸೇರಿಸಲಾಗುತ್ತಿದೆ…' : 'Joining pool…'}</span>
            </>
          ) : !isPoolOpen ? (
            <span>
              {lang === 'kn' ? `ಗುಂಪು ${pool.state} ಸ್ಥಿತಿಯಲ್ಲಿದೆ` : `Pool ${pool.state}`}
            </span>
          ) : (
            <>
              <ShieldCheck size={17} aria-hidden="true" />
              <span>
                {lang === 'kn'
                  ? `ಗುಂಪಿಗೆ ಸೇರಿ · ₹${formatInr(estimatedHold)} ಕಾಯ್ದಿರಿಸಿ`
                  : `Join Pool · Hold ₹${formatInr(estimatedHold)}`}
              </span>
            </>
          )}
        </button>
      </form>

      {/* Friendly error callout (e.g., 409 duplicate order) */}
      {submitError && (
        <div className="order-feedback error" role="alert" data-testid="order-error">
          <div className="order-feedback-head">
            <AlertCircle size={16} aria-hidden="true" />
            <strong>{submitError.title}</strong>
          </div>
          <p>{submitError.message}</p>
        </div>
      )}

      {/* Success receipt + hold/refund reassurance */}
      {receipt && !submitError && (
        <div className="order-feedback success" role="status" data-testid="order-success">
          <div className="order-feedback-head">
            <CheckCircle2 size={16} aria-hidden="true" />
            <strong>
              {lang === 'kn'
                ? `ಕುಟುಂಬ #${receipt.householdId} ಆರ್ಡರ್ ದಾಖಲಾಗಿದೆ (${receipt.qty} ${receipt.unit})`
                : `Order locked in for Family #${receipt.householdId} (${receipt.qty} ${receipt.unit})`}
            </strong>
          </div>

          <div className="order-id-row">
            <span>Order ID:</span>
            <code data-testid="order-id-code">{receipt.orderId}</code>
          </div>

          <p className="reassurance-copy">
            We are holding ₹{formatInr(receipt.holdAmount)}. You will pay the final winning price
            only after suppliers bid, and any difference is refunded automatically.
          </p>
          {lang === 'kn' && (
            <p className="reassurance-copy kn">
              ನಾವು ₹{formatInr(receipt.holdAmount)} ಕಾಯ್ದಿರಿಸಿದ್ದೇವೆ. ಪೂರೈಕೆದಾರರ ಬಿಡ್ಡಿಂಗ್ ಮುಗಿದ ನಂತರ
              ಗೆದ್ದ ಅಂತಿಮ ಕಡಿಮೆ ಬೆಲೆಯನ್ನಷ್ಟೇ ನೀವು ಪಾವತಿಸುತ್ತೀರಿ; ಉಳಿದ ಹಣ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಹಿಂತಿರುಗುತ್ತದೆ.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
