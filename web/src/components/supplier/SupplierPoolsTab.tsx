import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { fetchVillages, type VillageRecord } from '../../lib/onboardingApi';
import {
  cancelSupplierPool,
  confirmSupplierPool,
  createSupplierPool,
  extendSupplierPool,
  updatePoolDeliveryStage,
  verifyDeliveryPickupOtp,
  type SupplierCancellation,
  type SupplierPool,
  type SupplierProduct,
} from '../../lib/supplierApi';

interface SupplierPoolsTabProps {
  pools: SupplierPool[];
  cancellations: SupplierCancellation[];
  products: SupplierProduct[];
  isVerified: boolean;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

type PoolFilter = 'ALL' | 'ACTIVE' | 'AWAITING_SUPPLIER' | 'DELIVERY' | 'HISTORY';

const DEFAULT_VILLAGES = ['Chinnapura', 'Hosahalli', 'Kodigehalli', 'Kalluru', 'Bettadahalli', 'Naganahalli'];
const MAX_VISIBLE_VILLAGES = 200;

function poolBadgeStyle(state: string): { bg: string; color: string } {
  switch (state.toUpperCase()) {
    case 'OPEN':
      return { bg: '#dbeafe', color: '#1d4ed8' };
    case 'TARGET_REACHED':
      return { bg: '#dcfce7', color: '#15803d' };
    case 'EXTENDED':
      return { bg: '#fef3c7', color: '#b45309' };
    case 'AWAITING_SUPPLIER':
      return { bg: '#ffedd5', color: '#c2410c' };
    case 'CONFIRMED':
    case 'IN_DELIVERY':
      return { bg: '#e0f2fe', color: '#0369a1' };
    case 'COMPLETED':
    case 'SETTLED':
      return { bg: '#dcfce7', color: '#166534' };
    case 'CANCELLED':
    case 'FAILED':
      return { bg: '#fee2e2', color: '#b91c1c' };
    default:
      return { bg: '#f1f5f9', color: '#475569' };
  }
}

export function SupplierPoolsTab({
  pools,
  cancellations,
  products,
  isVerified,
  onRefresh,
  onNotice,
  onError,
}: SupplierPoolsTabProps) {
  const [filter, setFilter] = useState<PoolFilter>('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expandedPoolId, setExpandedPoolId] = useState<string | null>(null);

  // Create pool form state
  const activeProducts = products.filter((p) => p.is_active && !p.out_of_stock);
  const [selectedSpId, setSelectedSpId] = useState<string>(activeProducts[0] ? String(activeProducts[0].id) : '');
  const [selectedVillages, setSelectedVillages] = useState<string[]>(['Chinnapura']);
  const [dbVillages, setDbVillages] = useState<VillageRecord[]>([]);
  const [villagesLoading, setVillagesLoading] = useState(false);
  const [villageQuery, setVillageQuery] = useState('');
  const [moq, setMoq] = useState('50');
  const [maxQty, setMaxQty] = useState('500');
  const [durationPreset, setDurationPreset] = useState<'3' | '7' | 'custom'>('3');
  const [customDays, setCustomDays] = useState('5');
  const [addlDays, setAddlDays] = useState('2');
  const [deliveryHours, setDeliveryHours] = useState('24');
  const [instructions, setInstructions] = useState('');

  // Decision modal state
  const [confirmTarget, setConfirmTarget] = useState<SupplierPool | null>(null);
  const [extendTarget, setExtendTarget] = useState<SupplierPool | null>(null);
  const [extendDays, setExtendDays] = useState('2');
  const [extendReason, setExtendReason] = useState('');
  const [cancelTarget, setCancelTarget] = useState<SupplierPool | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});

  const selectedProduct = products.find((p) => String(p.id) === selectedSpId) || activeProducts[0];

  useEffect(() => {
    let active = true;
    setVillagesLoading(true);
    fetchVillages()
      .then((rows) => {
        if (active && Array.isArray(rows)) {
          setDbVillages(rows);
        }
      })
      .catch(() => {
        // Fallback to DEFAULT_VILLAGES when /api/villages is unavailable
      })
      .finally(() => {
        if (active) setVillagesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const availableVillages = useMemo(() => {
    const byKey = new Map<string, { name: string; taluk?: string | null; pincode?: string | null }>();
    const addName = (raw: string, taluk?: string | null, pincode?: string | null) => {
      const name = raw.trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!byKey.has(key)) {
        byKey.set(key, { name, taluk, pincode });
      }
    };
    for (const v of selectedProduct?.serviceable_villages ?? []) {
      addName(v);
    }
    if (dbVillages.length > 0) {
      for (const v of dbVillages) {
        addName(v.name, v.taluk, v.pincode);
      }
    } else {
      for (const v of DEFAULT_VILLAGES) {
        addName(v);
      }
    }
    return Array.from(byKey.values());
  }, [selectedProduct, dbVillages]);

  const filteredVillages = useMemo(() => {
    const needle = villageQuery.trim().toLowerCase();
    if (!needle) return availableVillages;
    return availableVillages.filter(
      (v) =>
        v.name.toLowerCase().includes(needle) ||
        (v.taluk && v.taluk.toLowerCase().includes(needle)) ||
        (v.pincode && v.pincode.toLowerCase().includes(needle))
    );
  }, [availableVillages, villageQuery]);

  const visibleVillages = filteredVillages.slice(0, MAX_VISIBLE_VILLAGES);

  const toggleVillage = (v: string) => {
    setSelectedVillages((prev) =>
      prev.includes(v) ? prev.filter((item) => item !== v) : [...prev, v]
    );
  };

  const handleVerifyOtp = async (deliveryId: string | number) => {
    const key = String(deliveryId);
    const otp = (otpInputs[key] || '').trim();
    if (!otp) {
      onError('Enter the 6-digit pickup OTP shown on the villager order.');
      return;
    }
    onError(null);
    onNotice(null);
    setBusy(true);
    try {
      const res = await verifyDeliveryPickupOtp(deliveryId, otp);
      const extra =
        res.pool_progress.all_delivered && res.released_70_amount > 0
          ? ` All households delivered — 70% (₹${res.released_70_amount}) released!`
          : '';
      onNotice(`Pickup OTP verified! (${res.pool_progress.delivered}/${res.pool_progress.total} delivered).${extra}`);
      setOtpInputs((prev) => ({ ...prev, [key]: '' }));
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePool = async (e: FormEvent) => {
    e.preventDefault();
    onError(null);
    onNotice(null);
    const sp = selectedProduct;
    if (!sp) {
      onError('Select an active catalogue product first.');
      return;
    }
    const minVal = Number(moq);
    const maxVal = Number(maxQty);
    const durDays = durationPreset === 'custom' ? Number(customDays) : Number(durationPreset);
    const addlVal = Number(addlDays || '0');
    const delivHrs = Number(deliveryHours || '24');

    if (!Number.isFinite(minVal) || minVal <= 0) {
      onError('Minimum required quantity (MOQ) must be greater than 0.');
      return;
    }
    if (!Number.isFinite(maxVal) || maxVal < minVal) {
      onError('Maximum acceptable quantity must be greater than or equal to MOQ.');
      return;
    }
    if (minVal > sp.available_stock) {
      onError(`MOQ (${minVal}) cannot exceed available product stock (${sp.available_stock}).`);
      return;
    }
    if (!Number.isFinite(durDays) || durDays < 1 || durDays > 60) {
      onError('Collection duration must be between 1 and 60 days.');
      return;
    }

    if (selectedVillages.length === 0) {
      onError('Select at least one target village/area.');
      return;
    }

    setBusy(true);
    try {
      const res = await createSupplierPool({
        supplier_product_id: sp.id,
        brand: sp.brand,
        village: selectedVillages[0],
        villages: selectedVillages,
        minimum_quantity: minVal,
        maximum_quantity: maxVal,
        quantity_unit: sp.unit,
        collection_duration_days: durDays,
        additional_collection_days: addlVal,
        expected_delivery_hours: delivHrs,
        instructions: instructions.trim() || undefined,
      });
      const createdList = res.pools && res.pools.length > 0 ? res.pools : [res.pool];
      if (createdList.length > 1) {
        onNotice(
          `Created ${createdList.length} independent area pools for ${res.pool.product}: ` +
            createdList.map((cp) => `${cp.village} (#${cp.id})`).join(', ') +
            '.'
        );
      } else {
        onNotice(`Pool #${res.pool.id} created for ${res.pool.product} (${res.pool.village}).`);
      }
      setShowCreate(false);
      setInstructions('');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create pool');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmFulfil = async () => {
    if (!confirmTarget) return;
    setBusy(true);
    onError(null);
    try {
      await confirmSupplierPool(confirmTarget.id);
      onNotice(`Pool #${confirmTarget.id} confirmed! Orders & price snapshots are now locked.`);
      setConfirmTarget(null);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to confirm pool');
    } finally {
      setBusy(false);
    }
  };

  const handleExtendPool = async (e: FormEvent) => {
    e.preventDefault();
    if (!extendTarget) return;
    if (extendReason.trim().length < 3) {
      onError('Please enter a reason for extending the collection.');
      return;
    }
    setBusy(true);
    onError(null);
    try {
      await extendSupplierPool(extendTarget.id, extendReason.trim(), Number(extendDays));
      onNotice(`Pool #${extendTarget.id} collection extended by ${extendDays} day(s).`);
      setExtendTarget(null);
      setExtendReason('');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to extend pool');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelPool = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 3) {
      onError('Cancellation reason is required.');
      return;
    }
    setBusy(true);
    onError(null);
    try {
      const res = await cancelSupplierPool(cancelTarget.id, cancelReason.trim());
      onNotice(`Pool #${cancelTarget.id} cancelled. ${res.released_orders} household wallet reservation(s) released.`);
      setCancelTarget(null);
      setCancelReason('');
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to cancel pool');
    } finally {
      setBusy(false);
    }
  };

  const handleDeliveryStage = async (poolId: string | number, stage: 'PREPARING' | 'DISPATCHED' | 'DELIVERED_TO_PICKUP_POINT') => {
    setBusy(true);
    onError(null);
    try {
      await updatePoolDeliveryStage(poolId, stage);
      onNotice(`Pool #${poolId} delivery stage updated to ${stage.replace(/_/g, ' ')}.`);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update delivery stage');
    } finally {
      setBusy(false);
    }
  };

  const filteredPools = pools.filter((p) => {
    const st = p.state.toUpperCase();
    if (filter === 'ACTIVE') return ['OPEN', 'TARGET_REACHED', 'EXTENDED'].includes(st);
    if (filter === 'AWAITING_SUPPLIER') return st === 'AWAITING_SUPPLIER';
    if (filter === 'DELIVERY') return ['CONFIRMED', 'IN_DELIVERY'].includes(st);
    if (filter === 'HISTORY') return ['COMPLETED', 'SETTLED', 'CANCELLED', 'FAILED'].includes(st);
    return true;
  });

  // Group area-based pools by parent_offering_id for the area-wise summary table
  const offeringGroups = Array.from(
    filteredPools.reduce((acc, p) => {
      if (!p.parent_offering_id) return acc;
      const key = String(p.parent_offering_id);
      const list = acc.get(key) ?? [];
      list.push(p);
      acc.set(key, list);
      return acc;
    }, new Map<string, SupplierPool[]>())
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(
            [
              ['ALL', 'All Pools'],
              ['ACTIVE', 'Active & Target Reached'],
              ['AWAITING_SUPPLIER', 'Awaiting Decision'],
              ['DELIVERY', 'Confirmed & Delivery'],
              ['HISTORY', 'Completed & Cancelled'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`hs-btn hs-btn-sm ${filter === key ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="hs-btn hs-btn-primary hs-btn-sm"
          disabled={!isVerified || activeProducts.length === 0}
          onClick={() => setShowCreate((v) => !v)}
        >
          <Plus size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
          {showCreate ? 'Close Form' : 'Create New Pool'}
        </button>
      </div>

      {showCreate && (
        <form className="hs-card" onSubmit={handleCreatePool} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <h3 style={{ margin: 0, fontSize: '1rem' }}>Create Supplier-Controlled Pool</h3>
            <p className="hs-subtitle" style={{ margin: '4px 0 0' }}>
              Select one of your verified catalogue products, set MOQ, capacity, and collection duration.
            </p>
          </div>
          <div>
            <label className="hs-label">Catalogue Product</label>
            <select
              className="hs-input"
              value={selectedProduct ? String(selectedProduct.id) : ''}
              onChange={(e) => setSelectedSpId(e.target.value)}
            >
              {activeProducts.map((sp) => (
                <option key={String(sp.id)} value={String(sp.id)}>
                  {sp.name} ({sp.brand}) — {sp.available_stock} {sp.unit} avail
                </option>
              ))}
            </select>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <label className="hs-label" style={{ margin: 0 }}>
                Target Villages / Areas (Select 1 or more — {availableVillages.length.toLocaleString()} available)
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="hs-btn hs-btn--secondary"
                  style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                  onClick={() => {
                    const names = visibleVillages.map((v) => v.name);
                    setSelectedVillages((prev) => Array.from(new Set([...prev, ...names])));
                  }}
                  disabled={visibleVillages.length === 0}
                >
                  Select shown ({visibleVillages.length})
                </button>
                <button
                  type="button"
                  className="hs-btn hs-btn--secondary"
                  style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                  onClick={() => setSelectedVillages([])}
                  disabled={selectedVillages.length === 0}
                >
                  Clear ({selectedVillages.length})
                </button>
              </div>
            </div>

            <div style={{ position: 'relative', marginTop: 8 }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
              />
              <input
                type="text"
                className="hs-input"
                placeholder={villagesLoading ? 'Loading villages...' : 'Search villages by name, taluk, or pincode...'}
                value={villageQuery}
                onChange={(e) => setVillageQuery(e.target.value)}
                style={{ paddingLeft: 32 }}
              />
            </div>

            {selectedVillages.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {selectedVillages.slice(0, 12).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => toggleVillage(v)}
                    title="Click to remove"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '3px 9px',
                      borderRadius: 999,
                      border: '1px solid #15803d',
                      background: '#dcfce7',
                      color: '#166534',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <span>{v}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
                {selectedVillages.length > 12 && (
                  <span style={{ fontSize: '0.78rem', color: '#475569', alignSelf: 'center' }}>
                    +{selectedVillages.length - 12} more selected
                  </span>
                )}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                marginTop: 8,
                maxHeight: 210,
                overflowY: 'auto',
                padding: 8,
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
              }}
            >
              {visibleVillages.length === 0 ? (
                <span className="hs-subtitle" style={{ fontSize: '0.84rem' }}>
                  No villages match &ldquo;{villageQuery}&rdquo;.
                </span>
              ) : (
                visibleVillages.map((v) => {
                  const checked = selectedVillages.includes(v.name);
                  const meta = [v.taluk, v.pincode].filter(Boolean).join(' • ');
                  return (
                    <label
                      key={v.name}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: `1px solid ${checked ? '#15803d' : '#cbd5e1'}`,
                        background: checked ? '#dcfce7' : '#fff',
                        color: checked ? '#166534' : '#334155',
                        fontSize: '0.84rem',
                        fontWeight: checked ? 600 : 400,
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleVillage(v.name)}
                      />
                      <span>{v.name}</span>
                      {meta && (
                        <span style={{ fontSize: '0.74rem', color: checked ? '#15803d' : '#64748b' }}>
                          ({meta})
                        </span>
                      )}
                    </label>
                  );
                })
              )}
            </div>
            <p className="hs-subtitle" style={{ margin: '6px 0 0', fontSize: '0.82rem' }}>
              {filteredVillages.length > visibleVillages.length
                ? `Showing ${visibleVillages.length} of ${filteredVillages.length.toLocaleString()} matching villages — type above to narrow results. `
                : ''}
              {selectedVillages.length === 0
                ? 'Select at least one village to create an area pool.'
                : selectedVillages.length === 1
                  ? `1 area selected (${selectedVillages[0]}) — 1 pool instance will be created.`
                  : `${selectedVillages.length} areas selected — ${selectedVillages.length} independent area pools will be created under one parent offering.`}
            </p>
          </div>
          <div>
            <label className="hs-label">Minimum Required Qty (MOQ) ({selectedProduct?.unit || 'unit'})</label>
            <input type="number" min={1} step="0.5" className="hs-input" value={moq} onChange={(e) => setMoq(e.target.value)} required />
          </div>
          <div>
            <label className="hs-label">Maximum Acceptable Qty ({selectedProduct?.unit || 'unit'})</label>
            <input type="number" min={1} step="0.5" className="hs-input" value={maxQty} onChange={(e) => setMaxQty(e.target.value)} required />
          </div>
          <div>
            <label className="hs-label">Collection Duration</label>
            <select className="hs-input" value={durationPreset} onChange={(e) => setDurationPreset(e.target.value as '3' | '7' | 'custom')}>
              <option value="3">3 Days</option>
              <option value="7">7 Days</option>
              <option value="custom">Custom Days</option>
            </select>
          </div>
          {durationPreset === 'custom' && (
            <div>
              <label className="hs-label">Custom Duration (Days)</label>
              <input type="number" min={1} max={60} className="hs-input" value={customDays} onChange={(e) => setCustomDays(e.target.value)} required />
            </div>
          )}
          <div>
            <label className="hs-label">Additional Collection Period (Days)</label>
            <input type="number" min={0} max={14} className="hs-input" value={addlDays} onChange={(e) => setAddlDays(e.target.value)} />
          </div>
          <div>
            <label className="hs-label">Expected Delivery After Confirmation (Hours)</label>
            <input type="number" min={1} max={720} className="hs-input" value={deliveryHours} onChange={(e) => setDeliveryHours(e.target.value)} required />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="hs-label">Optional Supplier Instructions</label>
            <input
              type="text"
              className="hs-input"
              placeholder="e.g., Fresh morning batch delivery at panchayat collection point"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </div>
          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setShowCreate(false)}>Cancel</button>
            <button type="submit" className="hs-btn hs-btn-primary hs-btn-sm" disabled={busy}>
              {busy ? 'Creating...' : 'Publish Pool'}
            </button>
          </div>
        </form>
      )}

      {offeringGroups.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {offeringGroups.map(([offeringId, areaPools]) => {
            const head = areaPools[0];
            const combinedQty = areaPools.reduce((sum, a) => sum + Number(a.total_qty || 0), 0);
            const moqMetCount = areaPools.filter((a) => a.moq_reached).length;
            return (
              <div key={`offering-${offeringId}`} className="hs-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <strong style={{ fontSize: '1rem' }}>
                      {head.product} ({head.brand}) — Parent Offering #{offeringId}
                    </strong>
                    <p className="hs-subtitle" style={{ margin: '2px 0 0', fontSize: '0.84rem' }}>
                      {areaPools.length} Area Instance(s) · {moqMetCount} MOQ Reached · Combined Demand: <strong>{combinedQty} {head.unit}</strong>
                    </p>
                  </div>
                  <span className="hs-badge" style={{ background: '#f1f5f9', color: '#334155' }}>
                    Area-Wise Breakdown
                  </span>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                        <th style={{ padding: '6px 8px' }}>Village / Area</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right' }}>Quantity</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right' }}>MOQ</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right' }}>Households</th>
                        <th style={{ padding: '6px 8px' }}>Status</th>
                        <th style={{ padding: '6px 8px', textAlign: 'right' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {areaPools.map((ap) => {
                        const apBadge = poolBadgeStyle(ap.state);
                        return (
                          <tr key={`area-row-${ap.id}`} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '6px 8px', fontWeight: 600 }}>
                              {ap.village} <span style={{ color: '#64748b', fontWeight: 400 }}>(#{ap.id})</span>
                            </td>
                            <td style={{ padding: '6px 8px', textAlign: 'right' }}>{ap.total_qty} {ap.unit}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'right' }}>{ap.minimum_quantity} {ap.unit}</td>
                            <td style={{ padding: '6px 8px', textAlign: 'right' }}>{ap.households}</td>
                            <td style={{ padding: '6px 8px' }}>
                              <span className="hs-badge" style={{ background: apBadge.bg, color: apBadge.color }}>
                                {ap.moq_reached && ap.state.toUpperCase() === 'TARGET_REACHED' ? 'MOQ REACHED' : ap.state.replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td style={{ padding: '6px 8px', textAlign: 'right' }}>
                              <button
                                type="button"
                                className="hs-btn hs-btn-secondary hs-btn-sm"
                                onClick={() => {
                                  setExpandedPoolId(String(ap.id));
                                  document.getElementById(`supplier-pool-${ap.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                }}
                              >
                                Manage
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filteredPools.length === 0 ? (
        <div className="hs-card" style={{ textAlign: 'center', color: '#64748b' }}>
          No pools in this view yet. Create a pool from your catalogue products to start collecting household demand.
        </div>
      ) : (
        filteredPools.map((p) => {
          const st = p.state.toUpperCase();
          const badge = poolBadgeStyle(st);
          const isExpanded = expandedPoolId === String(p.id);
          const canDecide = ['OPEN', 'TARGET_REACHED', 'EXTENDED', 'AWAITING_SUPPLIER'].includes(st);
          const canExtend = canDecide && p.extension_count < p.max_extension_count;
          const canDeliver = ['CONFIRMED', 'IN_DELIVERY'].includes(st);

          return (
            <div key={String(p.id)} id={`supplier-pool-${p.id}`} className="hs-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '1.05rem' }}>
                      Pool #{p.id}: {p.product} ({p.brand})
                    </strong>
                    <span className="hs-badge" style={{ background: badge.bg, color: badge.color }}>
                      {st.replace(/_/g, ' ')}
                    </span>
                    {p.delivery_stage && (
                      <span className="hs-badge" style={{ background: '#f1f5f9', color: '#334155' }}>
                        Stage: {p.delivery_stage.replace(/_/g, ' ')}
                      </span>
                    )}
                  </div>
                  <p className="hs-subtitle" style={{ margin: '4px 0 0' }}>
                    Location: <strong>{p.village}</strong> · Tier Price: <strong>₹{p.current_unit_price}/{p.unit}</strong> · Total Value: <strong>₹{p.total_order_value}</strong>
                    {p.closes_at ? ` · Cutoff: ${new Date(p.closes_at).toLocaleString()}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="hs-btn hs-btn-secondary hs-btn-sm"
                  onClick={() => setExpandedPoolId(isExpanded ? null : String(p.id))}
                >
                  {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  {' '}Orders ({p.order_count})
                </button>
              </div>

              {/* Progress bar */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: 4 }}>
                  <span>
                    Collected: <strong>{p.total_qty} {p.unit}</strong> / MOQ {p.minimum_quantity} {p.unit}
                    {p.maximum_quantity ? ` (Max ${p.maximum_quantity} ${p.unit})` : ''}
                  </span>
                  <span>{p.households} household(s) · {p.progress_pct}% of MOQ</span>
                </div>
                <div style={{ height: 8, borderRadius: 999, background: '#e2e8f0', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(100, p.progress_pct)}%`,
                      background: p.moq_reached ? '#16a34a' : '#2563eb',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>

              {p.cancellation_reason && (
                <div className="hs-alert hs-alert-error" style={{ margin: 0 }}>
                  Cancelled: {p.cancellation_reason}
                </div>
              )}

              {/* Supplier 3 Decisions */}
              {canDecide && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
                  <button
                    type="button"
                    className="hs-btn hs-btn-primary hs-btn-sm"
                    disabled={busy || p.order_count === 0}
                    onClick={() => setConfirmTarget(p)}
                  >
                    <CheckCircle2 size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                    Ready to Fulfil
                  </button>
                  <button
                    type="button"
                    className="hs-btn hs-btn-secondary hs-btn-sm"
                    disabled={busy || !canExtend}
                    onClick={() => setExtendTarget(p)}
                  >
                    <CalendarClock size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                    Extend Collection ({p.extension_count}/{p.max_extension_count})
                  </button>
                  <button
                    type="button"
                    className="hs-btn hs-btn-secondary hs-btn-sm"
                    style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                    disabled={busy}
                    onClick={() => setCancelTarget(p)}
                  >
                    <XCircle size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                    Unable to Fulfil
                  </button>
                </div>
              )}

              {/* Delivery Stage Controls */}
              {canDeliver && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', paddingTop: 4 }}>
                  <Truck size={15} />
                  <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Update Delivery Stage:</span>
                  {(['PREPARING', 'DISPATCHED', 'DELIVERED_TO_PICKUP_POINT'] as const).map((stage) => (
                    <button
                      key={stage}
                      type="button"
                      className={`hs-btn hs-btn-sm ${p.delivery_stage === stage ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
                      disabled={busy}
                      onClick={() => void handleDeliveryStage(p.id, stage)}
                    >
                      {stage.replace(/_/g, ' ')}
                    </button>
                  ))}
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    (Expand orders below or use Active Deliveries tab to enter household OTP)
                  </span>
                </div>
              )}

              {/* Expanded Household Orders Summary */}
              {isExpanded && (
                <div style={{ overflowX: 'auto', borderTop: '1px solid #e2e8f0', paddingTop: 10 }}>
                  {!p.orders || p.orders.length === 0 ? (
                    <p style={{ margin: 0, color: '#64748b', fontSize: '0.85rem' }}>No household orders placed yet.</p>
                  ) : (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                          <th style={{ padding: '6px 8px' }}>Household</th>
                          <th style={{ padding: '6px 8px' }}>Qty</th>
                          <th style={{ padding: '6px 8px' }}>Final Value</th>
                          <th style={{ padding: '6px 8px' }}>Order Status</th>
                          <th style={{ padding: '6px 8px' }}>Delivery</th>
                          <th style={{ padding: '6px 8px' }}>Confirm Delivery (OTP)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {p.orders.map((ord) => {
                          const did = ord.delivery_id != null ? String(ord.delivery_id) : '';
                          const isDelivered = ord.delivery_status === 'DELIVERED';
                          return (
                            <tr key={String(ord.order_id)} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '6px 8px' }}>{ord.household_name}</td>
                              <td style={{ padding: '6px 8px' }}>{ord.qty} {ord.unit}</td>
                              <td style={{ padding: '6px 8px' }}>₹{ord.final_amount}</td>
                              <td style={{ padding: '6px 8px' }}>{ord.status.toUpperCase()}</td>
                              <td style={{ padding: '6px 8px' }}>{ord.delivery_status || '—'}</td>
                              <td style={{ padding: '6px 8px' }}>
                                {isDelivered ? (
                                  <span style={{ color: '#15803d', fontWeight: 600 }}>Verified &amp; Delivered</span>
                                ) : did ? (
                                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                    <input
                                      className="hs-input"
                                      style={{ maxWidth: 115, padding: '4px 8px' }}
                                      placeholder="6-digit OTP"
                                      value={otpInputs[did] ?? ''}
                                      onChange={(e) => setOtpInputs((prev) => ({ ...prev, [did]: e.target.value }))}
                                    />
                                    <button
                                      type="button"
                                      className="hs-btn hs-btn-primary hs-btn-sm"
                                      disabled={busy}
                                      onClick={() => void handleVerifyOtp(ord.delivery_id!)}
                                    >
                                      Verify OTP
                                    </button>
                                  </div>
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}

      {/* Cancellation History */}
      {cancellations.length > 0 && (
        <div className="hs-card">
          <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertTriangle size={15} color="#b91c1c" />
            Supplier Cancellation History ({cancellations.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {cancellations.map((c) => (
              <div key={String(c.id)} style={{ fontSize: '0.85rem', padding: '6px 8px', background: '#fef2f2', borderRadius: 6 }}>
                Pool #{c.pool_id} · {c.decision_type} · Released {c.released_orders} order(s) · Reason: {c.reason}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confirm Ready to Fulfil Modal */}
      {confirmTarget && (
        <div className="hs-modal-backdrop" role="dialog" aria-modal="true">
          <div className="hs-modal">
            <h3 style={{ marginTop: 0 }}>Confirm Fulfilment — Pool #{confirmTarget.id}</h3>
            <p>
              You are committing to fulfil <strong>{confirmTarget.total_qty} {confirmTarget.unit}</strong> across{' '}
              <strong>{confirmTarget.households} household(s)</strong> in <strong>{confirmTarget.village}</strong> at{' '}
              <strong>₹{confirmTarget.current_unit_price}/{confirmTarget.unit}</strong> (Total: ₹{confirmTarget.total_order_value}).
            </p>
            <p style={{ fontSize: '0.85rem', color: '#475569' }}>
              This will lock the pool, freeze order quantities and price snapshots, and notify all participating households.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setConfirmTarget(null)}>Back</button>
              <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" disabled={busy} onClick={() => void handleConfirmFulfil()}>
                {busy ? 'Confirming...' : 'Yes, Ready to Fulfil'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Extend Collection Modal */}
      {extendTarget && (
        <div className="hs-modal-backdrop" role="dialog" aria-modal="true">
          <form className="hs-modal" onSubmit={handleExtendPool}>
            <h3 style={{ marginTop: 0 }}>Extend Collection — Pool #{extendTarget.id}</h3>
            <label className="hs-label">Additional Days (1–7)</label>
            <input type="number" min={1} max={7} className="hs-input" value={extendDays} onChange={(e) => setExtendDays(e.target.value)} required />
            <label className="hs-label" style={{ marginTop: 10 }}>Reason for Extension</label>
            <input type="text" className="hs-input" placeholder="e.g., Allowing more households to reach next tier" value={extendReason} onChange={(e) => setExtendReason(e.target.value)} required />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setExtendTarget(null)}>Cancel</button>
              <button type="submit" className="hs-btn hs-btn-primary hs-btn-sm" disabled={busy}>
                {busy ? 'Extending...' : 'Extend Deadline'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Unable to Fulfil (Cancel) Modal */}
      {cancelTarget && (
        <div className="hs-modal-backdrop" role="dialog" aria-modal="true">
          <form className="hs-modal" onSubmit={handleCancelPool}>
            <h3 style={{ marginTop: 0, color: '#b91c1c' }}>Unable to Fulfil — Pool #{cancelTarget.id}</h3>
            <p style={{ fontSize: '0.88rem' }}>
              Cancelling this pool will immediately cancel all unfulfilled orders and release all reserved wallet amounts back to households.
            </p>
            <label className="hs-label">Mandatory Cancellation Reason</label>
            <textarea
              className="hs-input"
              rows={3}
              placeholder="Explain why this pool cannot be fulfilled..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              required
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setCancelTarget(null)}>Back</button>
              <button type="submit" className="hs-btn hs-btn-primary hs-btn-sm" style={{ background: '#b91c1c' }} disabled={busy}>
                {busy ? 'Cancelling...' : 'Confirm Cancellation & Release Wallets'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
