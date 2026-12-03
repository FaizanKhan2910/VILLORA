import { useState } from 'react';
import {
  downloadAdminReportCsv,
  updateAdminComplaint,
  updateAdminVerifierAccess,
  type AdminAuditLogsResponse,
  type AdminComplaintItem,
  type AdminDeliveriesSettlements,
  type AdminOverviewResponse,
  type AdminVillagesVerifiers,
  type AdminWalletOversight,
} from '../../lib/adminApi';
import { statusBadgeClass } from './AdminOperationsSections';

export function AdminWalletSection({ data }: { data: AdminWalletOversight }) {
  const { summary, transactions } = data;
  return (
    <>
      <div className="admin-kpi-grid">
        <div className="admin-kpi-card"><div className="admin-kpi-label">Wallets</div><div className="admin-kpi-val">{summary.wallet_count}</div></div>
        <div className="admin-kpi-card"><div className="admin-kpi-label">Total Balances</div><div className="admin-kpi-val">₹{summary.total_balance.toLocaleString('en-IN')}</div></div>
        <div className="admin-kpi-card"><div className="admin-kpi-label">Reserved Holds</div><div className="admin-kpi-val">₹{summary.total_reserved.toLocaleString('en-IN')}</div></div>
        <div className="admin-kpi-card"><div className="admin-kpi-label">Completed Captures</div><div className="admin-kpi-val">₹{summary.completed_captures.toLocaleString('en-IN')}</div></div>
        <div className="admin-kpi-card"><div className="admin-kpi-label">Refunds &amp; Releases</div><div className="admin-kpi-val">₹{summary.total_refunds_releases.toLocaleString('en-IN')}</div></div>
        <div className="admin-kpi-card"><div className="admin-kpi-label">Failed Transactions</div><div className="admin-kpi-val">{summary.failed_transactions}</div></div>
      </div>

      <div className="admin-card">
        <div className="admin-toolbar">
          <h3 style={{ margin: 0 }}>Wallet Transaction Ledger (Read-Only)</h3>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Tx ID</th>
                <th>Household</th>
                <th>Type</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Description</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 ? <tr><td colSpan={7}>No wallet transactions recorded.</td></tr> : transactions.map((tx) => (
                <tr key={tx.id}>
                  <td style={{ fontSize: '0.78rem' }}>{tx.id}</td>
                  <td>#{tx.household_id}</td>
                  <td><strong>{tx.type}</strong></td>
                  <td>₹{tx.amount}</td>
                  <td><span className={statusBadgeClass(tx.status)}>{tx.status}</span></td>
                  <td>{tx.description || '—'}</td>
                  <td style={{ fontSize: '0.78rem' }}>{tx.created_at ? new Date(tx.created_at).toLocaleString() : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export function AdminDeliveriesSettlementsSection({ data }: { data: AdminDeliveriesSettlements }) {
  return (
    <>
      <div className="admin-card">
        <h3 style={{ marginTop: 0 }}>Settlement Monitoring (48-Hour Complaint Window Enforced)</h3>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Assignment</th>
                <th>Pool</th>
                <th>Supplier</th>
                <th>Product</th>
                <th>Total / Released / Pending</th>
                <th>Settlement Status</th>
                <th>Complaint Window</th>
              </tr>
            </thead>
            <tbody>
              {data.settlements.length === 0 ? <tr><td colSpan={7}>No settlement records yet.</td></tr> : data.settlements.map((s) => (
                <tr key={String(s.id)}>
                  <td>#{s.id}</td>
                  <td>#{s.pool_id}</td>
                  <td>{s.supplier_name}</td>
                  <td>{s.product_name}</td>
                  <td>₹{s.total_amount} / ₹{s.released_amount} / ₹{s.pending_amount}</td>
                  <td><span className={statusBadgeClass(s.settlement_status)}>{s.settlement_status}</span></td>
                  <td><span className={statusBadgeClass(s.complaint_window_status)}>{s.complaint_window_status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="admin-card">
        <h3 style={{ marginTop: 0 }}>Delivery &amp; OTP Verification Status (OTP Secrets Hidden)</h3>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Delivery</th>
                <th>Order</th>
                <th>Supplier</th>
                <th>Household</th>
                <th>Delivery Status</th>
                <th>OTP Status</th>
                <th>Attempts</th>
                <th>Complaint</th>
              </tr>
            </thead>
            <tbody>
              {data.deliveries.length === 0 ? <tr><td colSpan={8}>No delivery records yet.</td></tr> : data.deliveries.map((d) => (
                <tr key={d.id}>
                  <td style={{ fontSize: '0.78rem' }}>{d.id}</td>
                  <td style={{ fontSize: '0.78rem' }}>{d.order_id}</td>
                  <td>{d.supplier_name}</td>
                  <td>{d.household_name}</td>
                  <td><span className={statusBadgeClass(d.delivery_status)}>{d.delivery_status}</span></td>
                  <td><span className={statusBadgeClass(d.otp_status)}>{d.otp_status}</span></td>
                  <td>{d.otp_attempts}</td>
                  <td><span className={statusBadgeClass(d.complaint_status)}>{d.complaint_status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export function AdminComplaintsSection({
  complaints,
  onReload,
  onFeedback,
}: {
  complaints: AdminComplaintItem[];
  onReload: () => Promise<void>;
  onFeedback: (msg: string, isErr?: boolean) => void;
}) {
  const [note, setNote] = useState('');
  const handleUpdate = async (id: string, status: string) => {
    const text = note.trim() || `Status updated to ${status}`;
    try {
      await updateAdminComplaint(id, status, text);
      onFeedback(`Complaint ${id} updated to ${status}.`);
      setNote('');
      await onReload();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : 'Complaint update failed', true);
    }
  };

  return (
    <div className="admin-card">
      <div className="admin-toolbar">
        <h3 style={{ margin: 0 }}>Complaints &amp; Disputes</h3>
        <input className="hs-input" style={{ maxWidth: 300 }} placeholder="Admin resolution/investigation note..." value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Pool / Order</th>
              <th>Category</th>
              <th>Description</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {complaints.length === 0 ? <tr><td colSpan={6}>No complaints or disputes recorded.</td></tr> : complaints.map((c) => (
              <tr key={c.id}>
                <td>{c.id}</td>
                <td>Pool #{c.pool_id || '—'} / {c.order_id || '—'}</td>
                <td>{c.category}</td>
                <td>{c.description || '—'}</td>
                <td><span className={statusBadgeClass(c.status)}>{c.status}</span></td>
                <td>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void handleUpdate(c.id, 'IN_REVIEW')}>Review</button>
                    <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" onClick={() => void handleUpdate(c.id, 'RESOLVED')}>Resolve</button>
                    <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" style={{ color: '#b91c1c' }} onClick={() => void handleUpdate(c.id, 'ESCALATED')}>Escalate</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminVillagesVerifiersSection({
  data,
  onReload,
  onFeedback,
}: {
  data: AdminVillagesVerifiers;
  onReload: () => Promise<void>;
  onFeedback: (msg: string, isErr?: boolean) => void;
}) {
  const toggleVerifier = async (id: string | number, current: boolean) => {
    try {
      await updateAdminVerifierAccess(id, { is_authorized_verifier: !current, reason: !current ? 'Admin authorized' : 'Admin suspended verifier access' });
      onFeedback(`Verifier access ${!current ? 'enabled' : 'suspended'}.`);
      await onReload();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : 'Failed to update verifier', true);
    }
  };

  return (
    <>
      <div className="admin-card">
        <h3 style={{ marginTop: 0 }}>Villages Overview</h3>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Village</th>
                <th>District</th>
                <th>Households</th>
                <th>Villagers</th>
                <th>SHGs</th>
                <th>Active Pools</th>
                <th>Orders</th>
              </tr>
            </thead>
            <tbody>
              {data.villages.map((v) => (
                <tr key={String(v.id)}>
                  <td><strong>{v.name}</strong></td>
                  <td>{v.district || '—'}</td>
                  <td>{v.households}</td>
                  <td>{v.villagers}</td>
                  <td>{v.shgs}</td>
                  <td>{v.active_pools}</td>
                  <td>{v.orders}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="admin-card">
        <h3 style={{ marginTop: 0 }}>Field Verifiers (SHG / Gram Sevak / Village Captains)</h3>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Role</th>
                <th>Primary Village</th>
                <th>Verifications</th>
                <th>Access</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data.verifiers.length === 0 ? <tr><td colSpan={7}>No field verifiers found.</td></tr> : data.verifiers.map((v) => (
                <tr key={String(v.id)}>
                  <td><strong>{v.name}</strong></td>
                  <td>{v.phone}</td>
                  <td>{v.role}</td>
                  <td>{v.village_name || 'All'}</td>
                  <td>{v.verification_actions}</td>
                  <td><span className={statusBadgeClass(v.is_authorized_verifier ? 'ACTIVE' : 'SUSPENDED')}>{v.is_authorized_verifier ? 'AUTHORIZED' : 'SUSPENDED'}</span></td>
                  <td>
                    <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void toggleVerifier(v.id, v.is_authorized_verifier)}>
                      {v.is_authorized_verifier ? 'Suspend' : 'Authorize'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export function AdminReportsSection({ overview, onFeedback }: { overview: AdminOverviewResponse; onFeedback: (msg: string, isErr?: boolean) => void }) {
  const exportCsv = async (type: 'villages' | 'orders' | 'settlements') => {
    try {
      await downloadAdminReportCsv(type);
      onFeedback(`Exported ${type} CSV report.`);
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : 'Export failed', true);
    }
  };

  return (
    <div className="admin-card">
      <div className="admin-toolbar">
        <div>
          <h3 style={{ margin: 0 }}>Platform Reports &amp; Authoritative Savings</h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Total Savings: <strong>₹{overview.savings_summary.total_savings.toLocaleString('en-IN')}</strong> · Monthly: <strong>₹{overview.savings_summary.monthly_savings.toLocaleString('en-IN')}</strong> · Completed Paid Orders: <strong>{overview.savings_summary.completed_orders}</strong>
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void exportCsv('villages')}>Export Villages CSV</button>
          <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void exportCsv('orders')}>Export Orders CSV</button>
          <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void exportCsv('settlements')}>Export Settlements CSV</button>
        </div>
      </div>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Product (Brand)</th>
              <th>Completed Paid Orders</th>
              <th>Shop Total</th>
              <th>Community Paid</th>
              <th>Total Saved</th>
            </tr>
          </thead>
          <tbody>
            {overview.savings_summary.by_product.length === 0 ? (
              <tr><td colSpan={5}>No completed paid orders yet.</td></tr>
            ) : overview.savings_summary.by_product.map((row) => (
              <tr key={`${row.product}-${row.brand}`}>
                <td><strong>{row.product}</strong> ({row.brand})</td>
                <td>{row.orders}</td>
                <td>₹{row.shop_total}</td>
                <td>₹{row.paid_total}</td>
                <td style={{ color: '#166534', fontWeight: 700 }}>₹{row.saved}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminAuditLogsSection({ data }: { data: AdminAuditLogsResponse }) {
  return (
    <div className="admin-card">
      <div className="admin-toolbar">
        <h3 style={{ margin: 0 }}>Immutable Platform Audit Logs</h3>
        <span className={statusBadgeClass(data.ledger_integrity.ok ? 'VERIFIED' : 'FAILED')}>
          Hash-Chain Ledger: {data.ledger_integrity.ok ? `VERIFIED (${data.ledger_integrity.count} entries)` : 'TAMPER DETECTED'}
        </span>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Source</th>
              <th>Action</th>
              <th>Actor</th>
              <th>Details</th>
              <th>Timestamp</th>
            </tr>
          </thead>
          <tbody>
            {data.logs.length === 0 ? <tr><td colSpan={5}>No audit logs found.</td></tr> : data.logs.map((l) => (
              <tr key={l.id}>
                <td><span className="admin-badge admin-badge-info">{l.source}</span></td>
                <td><strong>{l.action}</strong></td>
                <td>{l.actor || 'system'}</td>
                <td style={{ fontSize: '0.78rem', maxWidth: 420, wordBreak: 'break-word' }}>{JSON.stringify(l.details)}</td>
                <td style={{ fontSize: '0.78rem' }}>{l.timestamp ? new Date(l.timestamp).toLocaleString() : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
