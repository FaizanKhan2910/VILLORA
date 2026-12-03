import { useState } from 'react';
import {
  addAdminSupplierNote,
  fetchAdminPoolDetail,
  fetchAdminShgDetail,
  fetchAdminSupplierDetail,
  moderateAdminProduct,
  updateAdminShgStatus,
  type AdminOrderItem,
  type AdminOverviewResponse,
  type AdminPoolItem,
  type AdminProductItem,
  type AdminShgItem,
  type AdminSupplierItem,
} from '../../lib/adminApi';
import { api } from '../../lib/api';
import {
  decideVerification,
  fetchShgFamilies,
  revokeVerification,
  type PendingVerificationItem,
} from '../../lib/onboardingApi';

export type AdminSectionKey =
  | 'overview'
  | 'households'
  | 'shgs'
  | 'suppliers'
  | 'catalogue'
  | 'pools'
  | 'orders'
  | 'wallet'
  | 'deliveries'
  | 'complaints'
  | 'villages'
  | 'reports'
  | 'audit';

export function statusBadgeClass(raw?: string | null): string {
  const s = (raw || '').toUpperCase();
  if (['VERIFIED', 'COMPLETED', 'SETTLED', 'RELEASED_100', 'DELIVERED', 'ACTIVE', 'CHARGED', 'RESOLVED', 'ELIGIBLE_FOR_SETTLEMENT'].includes(s)) {
    return 'admin-badge admin-badge-ok';
  }
  if (['PENDING', 'NEEDS_CORRECTION', 'OPEN', 'TARGET_REACHED', 'EXTENDED', 'HELD', 'PARTIAL_70', 'WITHIN_COMPLAINT_WINDOW', 'IN_REVIEW', 'CONFIRMED', 'IN_DELIVERY'].includes(s)) {
    return 'admin-badge admin-badge-warn';
  }
  if (['REJECTED', 'SUSPENDED', 'FAILED', 'CANCELLED', 'LOCKED', 'EXPIRED', 'ON_HOLD_COMPLAINT', 'RESTRICTED', 'ESCALATED'].includes(s)) {
    return 'admin-badge admin-badge-bad';
  }
  return 'admin-badge admin-badge-info';
}

export function AdminOverviewSection({
  overview,
  onSelectSection,
}: {
  overview: AdminOverviewResponse;
  onSelectSection: (s: AdminSectionKey) => void;
}) {
  const { kpis, pending_actions, village_participation, recent_activity } = overview;
  const cards: Array<{ label: string; value: string | number; target: AdminSectionKey }> = [
    { label: 'Total Villagers', value: kpis.total_villagers, target: 'households' },
    { label: 'Verified Households', value: kpis.verified_households, target: 'households' },
    { label: 'Pending Verifications', value: kpis.pending_verifications, target: 'households' },
    { label: 'Active SHGs / Members', value: `${kpis.total_shgs} / ${kpis.total_shg_members}`, target: 'shgs' },
    { label: 'Registered Suppliers', value: kpis.registered_suppliers, target: 'suppliers' },
    { label: 'Active / Suspended Suppliers', value: `${kpis.active_suppliers} / ${kpis.suspended_suppliers}`, target: 'suppliers' },
    { label: 'Catalogue Products', value: kpis.total_products, target: 'catalogue' },
    { label: 'Active / Completed Pools', value: `${kpis.active_pools} / ${kpis.completed_pools}`, target: 'pools' },
    { label: 'Active / Completed Orders', value: `${kpis.active_orders} / ${kpis.completed_orders}`, target: 'orders' },
    { label: 'Pending Deliveries', value: kpis.pending_deliveries, target: 'deliveries' },
    { label: 'Pending Settlements', value: kpis.pending_settlements, target: 'deliveries' },
    { label: 'Open Complaints', value: kpis.open_complaints, target: 'complaints' },
    { label: 'Platform Community Savings', value: `₹${kpis.total_savings.toLocaleString('en-IN')}`, target: 'reports' },
  ];

  return (
    <>
      <div className="admin-kpi-grid">
        {cards.map((c) => (
          <button key={c.label} type="button" className="admin-kpi-card" onClick={() => onSelectSection(c.target)}>
            <div className="admin-kpi-label">{c.label}</div>
            <div className="admin-kpi-val">{c.value}</div>
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        <div className="admin-card">
          <h3 style={{ marginTop: 0 }}>Pending Administrative Actions</h3>
          <table className="admin-table">
            <tbody>
              <tr>
                <td>Household Verification Requests</td>
                <td><strong>{pending_actions.household_verifications}</strong></td>
                <td><button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => onSelectSection('households')}>Review</button></td>
              </tr>
              <tr>
                <td>Supplier Approval Requests</td>
                <td><strong>{pending_actions.supplier_approvals}</strong></td>
                <td><button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => onSelectSection('suppliers')}>Review</button></td>
              </tr>
              <tr>
                <td>Open Complaints &amp; Disputes</td>
                <td><strong>{pending_actions.open_complaints}</strong></td>
                <td><button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => onSelectSection('complaints')}>Investigate</button></td>
              </tr>
              <tr>
                <td>Pending Settlements</td>
                <td><strong>{pending_actions.pending_settlements}</strong></td>
                <td><button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => onSelectSection('deliveries')}>Monitor</button></td>
              </tr>
              <tr>
                <td>Restricted Catalogue Products</td>
                <td><strong>{pending_actions.moderated_products}</strong></td>
                <td><button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => onSelectSection('catalogue')}>Inspect</button></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="admin-card">
          <h3 style={{ marginTop: 0 }}>Village-wise Participation</h3>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Village</th>
                  <th>Households</th>
                  <th>Villagers</th>
                  <th>Pools</th>
                </tr>
              </thead>
              <tbody>
                {village_participation.map((v) => (
                  <tr key={String(v.id)}>
                    <td><strong>{v.name}</strong></td>
                    <td>{v.households}</td>
                    <td>{v.villagers}</td>
                    <td>{v.pools}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <div className="admin-card">
          <h4 style={{ marginTop: 0 }}>Recent Registrations</h4>
          {recent_activity.registrations.length === 0 ? <p>No recent registrations.</p> : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.86rem' }}>
              {recent_activity.registrations.map((r) => (
                <li key={String(r.id)}>{r.name} ({r.role}) {r.village ? `· ${r.village}` : ''}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="admin-card">
          <h4 style={{ marginTop: 0 }}>Recent Pools</h4>
          {recent_activity.pools.length === 0 ? <p>No recent pools.</p> : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.86rem' }}>
              {recent_activity.pools.map((p) => (
                <li key={String(p.id)}>Pool #{p.id} · {p.brand} ({p.village}) — {p.state}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="admin-card">
          <h4 style={{ marginTop: 0 }}>Recent Orders</h4>
          {recent_activity.orders.length === 0 ? <p>No recent orders.</p> : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.86rem' }}>
              {recent_activity.orders.map((o) => (
                <li key={o.id}>Pool #{o.pool_id} · Qty {o.qty} · Hold ₹{o.hold} ({o.status})</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

export function AdminHouseholdsSection({
  onFeedback,
}: {
  onFeedback: (msg: string, isErr?: boolean) => void;
}) {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<PendingVerificationItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<PendingVerificationItem | null>(null);
  const [notes, setNotes] = useState('');

  const loadFamilies = async (st = statusFilter, q = search) => {
    setBusy(true);
    try {
      const res = await fetchShgFamilies({
        status: st === 'ALL' ? undefined : st,
        search: q || undefined,
        page_size: 50,
      });
      setItems(res.items || []);
      setLoaded(true);
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : 'Failed to load households', true);
    } finally {
      setBusy(false);
    }
  };

  if (!loaded && !busy) {
    void loadFamilies();
  }

  const handleDecision = async (familyId: string | number, decision: 'approve' | 'reject' | 'request-correction') => {
    if ((decision === 'reject' || decision === 'request-correction') && !notes.trim()) {
      onFeedback('Please enter a reason/note before rejecting or requesting correction.', true);
      return;
    }
    setBusy(true);
    try {
      await decideVerification(familyId, decision, notes.trim());
      onFeedback(`Family verification updated (${decision}).`);
      setSelected(null);
      setNotes('');
      await loadFamilies();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : 'Verification action failed', true);
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (familyId: string | number) => {
    if (!notes.trim()) {
      onFeedback('Enter a revocation reason before revoking verification.', true);
      return;
    }
    setBusy(true);
    try {
      await revokeVerification(familyId, 'ADMIN_REVOKE', notes.trim());
      onFeedback('Family verification revoked.');
      setSelected(null);
      setNotes('');
      await loadFamilies();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : 'Revoke failed', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-card">
      <div className="admin-toolbar">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input className="hs-input" style={{ maxWidth: 220 }} placeholder="Search family or code..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="hs-input" style={{ maxWidth: 180 }} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); void loadFamilies(e.target.value, search); }}>
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="NEEDS_CORRECTION">Needs Correction</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
          </select>
          <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void loadFamilies()}>Search</button>
        </div>
        <span style={{ fontSize: '0.82rem', color: '#64748b' }}>Multi-family per house model preserved</span>
      </div>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Family Code</th>
              <th>Family Name</th>
              <th>House / Village</th>
              <th>Members</th>
              <th>SHG Ref</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={7}>No household/family records found.</td></tr>
            ) : items.map((f) => (
              <tr key={String(f.id)}>
                <td>{f.family_code}</td>
                <td><strong>{f.family_name}</strong></td>
                <td>{f.household?.household_code || '—'} · {f.village?.name || f.household?.village || '—'}</td>
                <td>{f.member_count}</td>
                <td>{f.shg_vouching_reference || '—'}</td>
                <td><span className={statusBadgeClass(f.verification_status)}>{f.verification_status}</span></td>
                <td><button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setSelected(f)}>Review</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="admin-card" style={{ marginTop: 16, background: '#faf8f4' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ margin: 0 }}>Review Family: {selected.family_name} ({selected.family_code})</h4>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setSelected(null)}>Close</button>
          </div>
          <p style={{ fontSize: '0.85rem', color: '#475569' }}>
            House: {selected.household?.household_code} ({selected.sibling_family_count} sibling families at address) · Evidence: {selected.verification_evidence || 'None'}
          </p>
          <textarea className="hs-input" rows={2} placeholder="Admin decision reason / notes..." value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" disabled={busy} onClick={() => void handleDecision(selected.id, 'approve')}>Approve</button>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={busy} onClick={() => void handleDecision(selected.id, 'request-correction')}>Request Correction</button>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" style={{ color: '#b91c1c' }} disabled={busy} onClick={() => void handleDecision(selected.id, 'reject')}>Reject</button>
            {selected.verification_status === 'VERIFIED' && (
              <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" style={{ color: '#b91c1c' }} disabled={busy} onClick={() => void handleRevoke(selected.id)}>Revoke Verification</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminShgsSection({
  shgs,
  onReload,
  onFeedback,
}: {
  shgs: AdminShgItem[];
  onReload: () => Promise<void>;
  onFeedback: (msg: string, isErr?: boolean) => void;
}) {
  const [detail, setDetail] = useState<{ shg: Record<string, unknown>; members: Array<Record<string, unknown>>; activity_logs: Array<Record<string, unknown>> } | null>(null);
  const [reason, setReason] = useState('');

  const openDetail = async (id: string | number) => {
    try {
      setDetail(await fetchAdminShgDetail(id));
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : 'Failed to load SHG detail', true);
    }
  };

  const toggleStatus = async (id: string | number, active: boolean) => {
    if (!reason.trim()) {
      onFeedback('Enter a reason to suspend or reactivate an SHG.', true);
      return;
    }
    try {
      await updateAdminShgStatus(id, active, reason.trim());
      onFeedback(`SHG ${active ? 'reactivated' : 'suspended'}.`);
      setReason('');
      setDetail(null);
      await onReload();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : 'Failed to update SHG status', true);
    }
  };

  return (
    <div className="admin-card">
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>SHG Name</th>
              <th>Village</th>
              <th>Leader</th>
              <th>Members</th>
              <th>Linked Households</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {shgs.length === 0 ? <tr><td colSpan={7}>No SHG groups found.</td></tr> : shgs.map((g) => (
              <tr key={String(g.id)}>
                <td><strong>{g.name}</strong></td>
                <td>{g.village_name || '—'}</td>
                <td>{g.leader_name || '—'} ({g.leader_phone || '—'})</td>
                <td>{g.member_count}</td>
                <td>{g.linked_households}</td>
                <td><span className={statusBadgeClass(g.is_active ? 'ACTIVE' : 'SUSPENDED')}>{g.is_active ? 'ACTIVE' : 'SUSPENDED'}</span></td>
                <td><button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void openDetail(g.id)}>Details</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {detail && (
        <div className="admin-card" style={{ marginTop: 16, background: '#faf8f4' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <h4 style={{ margin: 0 }}>SHG: {String(detail.shg.name || '')} ({detail.members.length} members)</h4>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setDetail(null)}>Close</button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input className="hs-input" placeholder="Admin reason for status change..." value={reason} onChange={(e) => setReason(e.target.value)} />
            <button
              type="button"
              className="hs-btn hs-btn-secondary hs-btn-sm"
              onClick={() => void toggleStatus(String(detail.shg.id), !detail.shg.is_active)}
            >
              {detail.shg.is_active ? 'Suspend SHG' : 'Reactivate SHG'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminSuppliersSection({
  suppliers,
  onReload,
  onFeedback,
}: {
  suppliers: AdminSupplierItem[];
  onReload: () => Promise<void>;
  onFeedback: (msg: string, isErr?: boolean) => void;
}) {
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof fetchAdminSupplierDetail>> | null>(null);
  const [note, setNote] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | 'FARMER' | 'STANDARD'>('ALL');

  const filteredSuppliers = suppliers.filter((s) => {
    if (catFilter === 'FARMER') return Boolean(s.is_farmer);
    if (catFilter === 'STANDARD') return !s.is_farmer;
    return true;
  });

  const verifySupplier = async (id: string | number, status: 'VERIFIED' | 'REJECTED' | 'SUSPENDED') => {
    try {
      await api(`/api/verifier/suppliers/${id}/verify`, { method: 'POST', body: { status, notes: note.trim() || undefined } });
      onFeedback(`Supplier marked ${status}.`);
      setNote('');
      setDetail(null);
      await onReload();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : 'Supplier update failed', true);
    }
  };

  return (
    <div className="admin-card">
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className={`hs-btn hs-btn-sm ${catFilter === 'ALL' ? 'hs-btn-primary' : 'hs-btn-secondary'}`} onClick={() => setCatFilter('ALL')}>All ({suppliers.length})</button>
        <button type="button" className={`hs-btn hs-btn-sm ${catFilter === 'FARMER' ? 'hs-btn-primary' : 'hs-btn-secondary'}`} onClick={() => setCatFilter('FARMER')}>Farmers ({suppliers.filter((s) => s.is_farmer).length})</button>
        <button type="button" className={`hs-btn hs-btn-sm ${catFilter === 'STANDARD' ? 'hs-btn-primary' : 'hs-btn-secondary'}`} onClick={() => setCatFilter('STANDARD')}>Standard Suppliers ({suppliers.filter((s) => !s.is_farmer).length})</button>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Supplier</th>
              <th>Category</th>
              <th>Location</th>
              <th>Products</th>
              <th>Orders / Pools</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredSuppliers.length === 0 ? <tr><td colSpan={7}>No suppliers registered.</td></tr> : filteredSuppliers.map((s) => (
              <tr key={String(s.id)}>
                <td>
                  <strong>{s.business_name || s.name}</strong>
                  <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{s.phone || '—'}</div>
                </td>
                <td>
                  {s.is_farmer ? (
                    <span className="hs-badge hs-badge-verified" style={{ background: '#dcfce7', color: '#15803d' }}>FARMER</span>
                  ) : (
                    <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Standard</span>
                  )}
                </td>
                <td>{s.village_or_town || '—'}</td>
                <td>{s.products_count}</td>
                <td>{s.is_farmer ? `${s.farmer_orders_count ?? 0} direct orders` : `${s.pools_count} pools · ${s.assignments_count} orders`}</td>
                <td><span className={statusBadgeClass(s.verification_status)}>{s.verification_status}</span></td>
                <td>
                  <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void fetchAdminSupplierDetail(s.id).then(setDetail).catch((e) => onFeedback(e.message, true))}>Profile</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {detail && (
        <div className="admin-card" style={{ marginTop: 16, background: '#faf8f4' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <h4 style={{ margin: 0 }}>
              {detail.is_farmer ? 'Farmer' : 'Supplier'}: {String(detail.supplier.business_name || detail.supplier.name)}
            </h4>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setDetail(null)}>Close</button>
          </div>
          <p style={{ fontSize: '0.85rem' }}>
            Location: {String(detail.supplier.village_or_town || '—')} ·
            Listings: {detail.products.length} ·
            {detail.is_farmer
              ? ` Direct Farmer Orders: ${(detail.farmer_orders || []).length}`
              : ` Pools: ${detail.pools.length} · Assignments: ${detail.assignments.length}`}
            {' '}· Complaints: {detail.complaints.length}
          </p>
          <input className="hs-input" placeholder="Administrative note or suspension reason..." value={note} onChange={(e) => setNote(e.target.value)} />
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" onClick={() => void verifySupplier(String(detail.supplier.id), 'VERIFIED')}>Approve / Reactivate</button>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" style={{ color: '#b91c1c' }} onClick={() => void verifySupplier(String(detail.supplier.id), 'SUSPENDED')}>Suspend</button>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" style={{ color: '#b91c1c' }} onClick={() => void verifySupplier(String(detail.supplier.id), 'REJECTED')}>Reject</button>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => {
              if (!note.trim()) return onFeedback('Enter a note first.', true);
              void addAdminSupplierNote(String(detail.supplier.id), note.trim()).then(() => { onFeedback('Admin note recorded.'); setNote(''); });
            }}>Save Note</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminCatalogueSection({
  products,
  onReload,
  onFeedback,
}: {
  products: AdminProductItem[];
  onReload: () => Promise<void>;
  onFeedback: (msg: string, isErr?: boolean) => void;
}) {
  const [reason, setReason] = useState('');
  const handleModerate = async (id: string | number, nextActive: boolean) => {
    const r = reason.trim() || (nextActive ? 'Policy review passed' : 'Restricted by admin moderation');
    try {
      await moderateAdminProduct(id, nextActive, r);
      onFeedback(`Product ${nextActive ? 'restored' : 'restricted'}.`);
      setReason('');
      await onReload();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : 'Moderation failed', true);
    }
  };

  return (
    <div className="admin-card">
      <div className="admin-toolbar">
        <span style={{ fontSize: '0.85rem', color: '#475569' }}>Moderation only — suppliers manage product creation and pricing.</span>
        <input className="hs-input" style={{ maxWidth: 280 }} placeholder="Moderation reason (for restrict/restore)..." value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Brand</th>
              <th>Supplier</th>
              <th>Category</th>
              <th>Unit &amp; Stock</th>
              <th>Status</th>
              <th>Moderation</th>
            </tr>
          </thead>
          <tbody>
            {products.length === 0 ? <tr><td colSpan={7}>No products listed.</td></tr> : products.map((p) => (
              <tr key={String(p.id)}>
                <td><strong>{p.name}</strong></td>
                <td>{p.brand}</td>
                <td>{p.supplier_name}</td>
                <td>{p.category}</td>
                <td>{p.available_stock} {p.unit}</td>
                <td><span className={statusBadgeClass(p.is_active ? 'ACTIVE' : 'RESTRICTED')}>{p.is_active ? 'ACTIVE' : 'RESTRICTED'}</span></td>
                <td>
                  <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void handleModerate(p.id, !p.is_active)}>
                    {p.is_active ? 'Restrict' : 'Restore'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminPoolsSection({ pools, onFeedback }: { pools: AdminPoolItem[]; onFeedback: (msg: string, isErr?: boolean) => void }) {
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof fetchAdminPoolDetail>> | null>(null);
  return (
    <div className="admin-card">
      <div className="admin-toolbar">
        <span style={{ fontSize: '0.85rem', color: '#475569' }}>Read-only pool monitoring — supplier-controlled lifecycle preserved.</span>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Pool</th>
              <th>Supplier</th>
              <th>Product (Brand)</th>
              <th>Village</th>
              <th>Demand / MOQ</th>
              <th>Price</th>
              <th>Status</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {pools.length === 0 ? <tr><td colSpan={8}>No pools found.</td></tr> : pools.map((p) => (
              <tr key={String(p.id)}>
                <td>#{p.id}</td>
                <td>{p.supplier_name}</td>
                <td><strong>{p.product}</strong> ({p.brand})</td>
                <td>{p.village}</td>
                <td>{p.total_qty} / {p.minimum_demand} {p.unit} ({p.households} hh)</td>
                <td>₹{p.current_unit_price ?? p.shop_price}/{p.unit}</td>
                <td><span className={statusBadgeClass(p.state)}>{p.state}</span></td>
                <td><button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void fetchAdminPoolDetail(p.id).then(setDetail).catch((e) => onFeedback(e.message, true))}>Inspect</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {detail && (
        <div className="admin-card" style={{ marginTop: 16, background: '#faf8f4' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <h4 style={{ margin: 0 }}>Pool #{String(detail.pool.id)} — {detail.orders.length} Orders · {detail.events.length} Ledger Events</h4>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setDetail(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminOrdersSection({ orders }: { orders: AdminOrderItem[] }) {
  return (
    <div className="admin-card">
      <div className="admin-toolbar">
        <span style={{ fontSize: '0.85rem', color: '#475569' }}>Read-only order monitoring — OTP secrets are never exposed.</span>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Order ID</th>
              <th>Household</th>
              <th>Supplier</th>
              <th>Product</th>
              <th>Qty</th>
              <th>Hold / Paid</th>
              <th>Order</th>
              <th>Payment</th>
              <th>Delivery / OTP</th>
            </tr>
          </thead>
          <tbody>
            {orders.length === 0 ? <tr><td colSpan={9}>No orders found.</td></tr> : orders.map((o) => (
              <tr key={o.id}>
                <td style={{ fontSize: '0.78rem' }}>{o.id}</td>
                <td>{o.household_name}</td>
                <td>{o.supplier_name}</td>
                <td>{o.product}</td>
                <td>{o.qty} {o.unit}</td>
                <td>₹{o.hold_amount} / ₹{o.charged_amount}</td>
                <td><span className={statusBadgeClass(o.status)}>{o.status}</span></td>
                <td><span className={statusBadgeClass(o.payment_status)}>{o.payment_status}</span></td>
                <td>{o.delivery_status || '—'} {o.otp_status ? `(${o.otp_status})` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
