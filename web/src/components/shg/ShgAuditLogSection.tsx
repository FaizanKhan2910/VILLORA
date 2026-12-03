import { useCallback, useEffect, useState } from 'react';
import { History, Lock } from 'lucide-react';
import { fetchShgAuditLogs, type ShgAuditLogItem } from '../../lib/onboardingApi';

interface ShgAuditLogSectionProps {
  onError: (msg: string) => void;
}

function badgeClass(action: string): string {
  if (action === 'VERIFIED' || action === 'REVERIFIED' || action === 'MEMBER_ADDED' || action === 'MEMBER_REACTIVATED') {
    return 'hs-badge hs-badge-verified';
  }
  if (action === 'REJECTED' || action === 'REVOKED' || action === 'MEMBER_DEACTIVATED') {
    return 'hs-badge hs-badge-rejected';
  }
  return 'hs-badge hs-badge-pending';
}

export function ShgAuditLogSection({ onError }: ShgAuditLogSectionProps) {
  const [items, setItems] = useState<ShgAuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [actionType, setActionType] = useState('ALL');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchShgAuditLogs({
        action_type: actionType,
        search,
        date_from: dateFrom,
        date_to: dateTo,
        page,
        page_size: 20,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [actionType, search, dateFrom, dateTo, page, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <section className="hs-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h1 className="hs-title" style={{ margin: 0 }}>
              <History size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              SHG Activity & Audit Log
            </h1>
            <p className="hs-subtitle" style={{ marginTop: 4, marginBottom: 10 }}>
              Immutable record of all verification decisions, revocations, member changes, and SHG profile updates.
            </p>
          </div>
          <span style={{ fontSize: '0.8rem', color: '#655848' }}>
            <Lock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Append-only (read-only)
          </span>
        </div>

        <div className="hs-row" style={{ flexWrap: 'wrap' }}>
          <input
            className="hs-input"
            style={{ flex: 2, minWidth: 160 }}
            placeholder="Search household, member, actor, or reason..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            aria-label="Filter by action type"
            className="hs-select"
            style={{ flex: 1, minWidth: 150 }}
            value={actionType}
            onChange={(e) => {
              setActionType(e.target.value);
              setPage(1);
            }}
          >
            <option value="ALL">All Actions</option>
            <option value="VERIFIED">Household Verified</option>
            <option value="REVERIFIED">Household Re-verified</option>
            <option value="REJECTED">Household Rejected</option>
            <option value="NEEDS_CORRECTION">Correction Requested</option>
            <option value="REVOKED">Verification Revoked</option>
            <option value="MEMBER_ADDED">Member Added</option>
            <option value="MEMBER_UPDATED">Member Updated</option>
            <option value="MEMBER_DEACTIVATED">Member Deactivated</option>
            <option value="SHG_PROFILE_UPDATED">SHG Profile Updated</option>
          </select>
          <input type="date" aria-label="From date" className="hs-input" style={{ flex: 1, minWidth: 125 }} value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} />
          <input type="date" aria-label="To date" className="hs-input" style={{ flex: 1, minWidth: 125 }} value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} />
        </div>
      </section>

      {loading ? (
        <section className="hs-card">
          <div className="hs-skeleton" />
          <div className="hs-skeleton" />
        </section>
      ) : items.length === 0 ? (
        <section className="hs-card">No audit log entries found matching your filters.</section>
      ) : (
        items.map((log) => (
          <article key={log.id} className="hs-card" style={{ padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <strong>{log.target_label}</strong>
                {log.household_code && <span style={{ fontSize: '0.82rem', color: '#655848' }}> • {log.household_code}</span>}
              </div>
              <span className={badgeClass(log.action_type)}>{log.action_type}</span>
            </div>
            <div style={{ fontSize: '0.86rem', color: '#382f25', marginTop: 6 }}>
              {log.previous_state || '—'} → <strong>{log.new_state || '—'}</strong> • By <strong>{log.actor_name}</strong> ({log.actor_role})
            </div>
            <div style={{ fontSize: '0.82rem', color: '#52473a', marginTop: 4, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span>{log.reason ? `Reason: ${log.reason}` : ''}</span>
              <span>{new Date(log.timestamp).toLocaleString()}</span>
            </div>
          </article>
        ))
      )}

      {total > 20 && (
        <div className="hs-row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
          <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span>Page {page} ({total} total)</span>
          <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}
