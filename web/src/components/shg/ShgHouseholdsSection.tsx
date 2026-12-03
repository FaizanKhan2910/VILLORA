import { useCallback, useEffect, useState } from 'react';
import { Home } from 'lucide-react';
import { fetchShgFamilies, type PendingVerificationItem, type VillageRecord } from '../../lib/onboardingApi';

interface ShgHouseholdsSectionProps {
  villages: VillageRecord[];
  initialStatus?: string;
  onSelectFamily: (familyId: string | number) => void;
  onError: (msg: string) => void;
}

function statusBadgeClass(status: string): string {
  if (status === 'VERIFIED' || status === 'REVERIFIED') return 'hs-badge hs-badge-verified';
  if (status === 'REJECTED' || status === 'REVOKED') return 'hs-badge hs-badge-rejected';
  return 'hs-badge hs-badge-pending';
}

function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString();
}

export function ShgHouseholdsSection({
  villages,
  initialStatus = 'ALL',
  onSelectFamily,
  onError,
}: ShgHouseholdsSectionProps) {
  const [items, setItems] = useState<PendingVerificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(initialStatus);
  const [villageId, setVillageId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setStatus(initialStatus);
    setPage(1);
  }, [initialStatus]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchShgFamilies({
        status,
        search,
        village_id: villageId,
        date_from: dateFrom,
        date_to: dateTo,
        sort_order: 'newest',
        page,
        page_size: 15,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load households');
    } finally {
      setLoading(false);
    }
  }, [status, search, villageId, dateFrom, dateTo, page, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <section className="hs-card">
        <h1 className="hs-title" style={{ margin: 0 }}>
          <Home size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Complete Household & Family History
        </h1>
        <p className="hs-subtitle" style={{ marginTop: 4, marginBottom: 12 }}>
          Search by household ID, family code, or representative name. Click any row to inspect full verification history.
        </p>

        <div className="hs-row" style={{ flexWrap: 'wrap' }}>
          <input
            className="hs-input"
            style={{ flex: 2, minWidth: 180 }}
            placeholder="Household ID, family code, or representative..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            aria-label="Filter by verification status"
            className="hs-select"
            style={{ flex: 1, minWidth: 140 }}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_GROUP">Pending / Needs Review</option>
            <option value="VERIFIED">Verified</option>
            <option value="NEEDS_CORRECTION">Correction Requested</option>
            <option value="REJECTED">Rejected</option>
            <option value="REVOKED">Revoked</option>
          </select>
          <select
            aria-label="Filter by village"
            className="hs-select"
            style={{ flex: 1, minWidth: 130 }}
            value={villageId}
            onChange={(e) => {
              setVillageId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Villages</option>
            {villages.map((v) => (
              <option key={String(v.id)} value={String(v.id)}>{v.name}</option>
            ))}
          </select>
          <input
            type="date"
            aria-label="From date"
            className="hs-input"
            style={{ flex: 1, minWidth: 125 }}
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
          />
          <input
            type="date"
            aria-label="To date"
            className="hs-input"
            style={{ flex: 1, minWidth: 125 }}
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </section>

      <section className="hs-card">
        {loading ? (
          <>
            <div className="hs-skeleton" />
            <div className="hs-skeleton" />
            <div className="hs-skeleton" />
          </>
        ) : items.length === 0 ? (
          <p style={{ fontSize: '0.9rem', color: '#52473a' }}>No households match your search or filter criteria.</p>
        ) : (
          <div className="hs-table-wrap">
            <table className="hs-table">
              <thead>
                <tr>
                  <th>Household ID</th>
                  <th>Family / Rep</th>
                  <th>Village</th>
                  <th>Members</th>
                  <th>Verification Date</th>
                  <th>Status</th>
                  <th>Account</th>
                  <th>Last Activity</th>
                </tr>
              </thead>
              <tbody>
                {items.map((f) => (
                  <tr key={String(f.id)} className="hs-clickable" onClick={() => onSelectFamily(f.id)}>
                    <td>
                      <strong>{f.household?.household_code || '—'}</strong>
                      <div style={{ fontSize: '0.78rem', color: '#655848' }}>{f.family_code}</div>
                    </td>
                    <td>
                      <strong>{f.primary_contact.name || f.family_name}</strong>
                      <div style={{ fontSize: '0.78rem', color: '#655848' }}>{f.family_name}</div>
                    </td>
                    <td>{f.village?.name || f.household?.village || '—'}</td>
                    <td>{f.member_count}</td>
                    <td>{formatDate(f.verified_at)}</td>
                    <td><span className={statusBadgeClass(f.verification_status)}>{f.verification_status}</span></td>
                    <td>{f.is_active === false ? 'Inactive' : 'Active'}</td>
                    <td>{formatDate(f.updated_at || f.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > 15 && (
          <div className="hs-row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </button>
            <span style={{ fontSize: '0.88rem' }}>Page {page} ({total} total)</span>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={page * 15 >= total} onClick={() => setPage((p) => p + 1)}>
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
