import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, Printer } from 'lucide-react';
import {
  downloadShgReportCsv,
  fetchShgReports,
  type ShgReportData,
  type VillageRecord,
} from '../../lib/onboardingApi';

interface ShgReportsSectionProps {
  villages: VillageRecord[];
  onError: (msg: string) => void;
}

export function ShgReportsSection({ villages, onError }: ShgReportsSectionProps) {
  const [data, setData] = useState<ShgReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [villageId, setVillageId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchShgReports({ date_from: dateFrom, date_to: dateTo, village_id: villageId });
      setData(res);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load SHG reports');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, villageId, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const csv = await downloadShgReportCsv({ date_from: dateFrom, date_to: dateTo, village_id: villageId });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shg-report-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'CSV export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <section className="hs-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h1 className="hs-title" style={{ margin: 0 }}>
              <BarChart3 size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              SHG Reports & Analytics
            </h1>
            <p className="hs-subtitle" style={{ marginTop: 4, marginBottom: 10 }}>
              Real-time verification metrics, monthly trends, and member activity within your SHG scope.
            </p>
          </div>
          <div className="hs-row">
            <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" disabled={exporting} onClick={() => void handleExportCsv()}>
              <Download size={14} /> {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => window.print()}>
              <Printer size={14} /> Print / PDF
            </button>
          </div>
        </div>

        <div className="hs-row" style={{ flexWrap: 'wrap' }}>
          <input type="date" aria-label="From date" className="hs-input" style={{ flex: 1, minWidth: 140 }} value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          <input type="date" aria-label="To date" className="hs-input" style={{ flex: 1, minWidth: 140 }} value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          <select aria-label="Filter by village" className="hs-select" style={{ flex: 1, minWidth: 150 }} value={villageId} onChange={(e) => setVillageId(e.target.value)}>
            <option value="">All Authorized Villages</option>
            {villages.map((v) => (
              <option key={String(v.id)} value={String(v.id)}>{v.name}</option>
            ))}
          </select>
        </div>
      </section>

      {loading || !data ? (
        <section className="hs-card">
          <div className="hs-skeleton" />
          <div className="hs-skeleton" />
        </section>
      ) : (
        <>
          <section className="hs-card">
            <div className="hs-kpi-grid">
              <div className="hs-kpi-card" style={{ cursor: 'default' }}>
                <span className="hs-stat-label">Verified Households</span>
                <span className="hs-stat-val" style={{ color: '#266b46' }}>{data.summary.verified_count}</span>
              </div>
              <div className="hs-kpi-card" style={{ cursor: 'default' }}>
                <span className="hs-stat-label">Pending Applications</span>
                <span className="hs-stat-val" style={{ color: '#9c5116' }}>{data.summary.pending_count + data.summary.needs_correction_count}</span>
              </div>
              <div className="hs-kpi-card" style={{ cursor: 'default' }}>
                <span className="hs-stat-label">Rejected Applications</span>
                <span className="hs-stat-val">{data.summary.rejected_count}</span>
              </div>
              <div className="hs-kpi-card" style={{ cursor: 'default' }}>
                <span className="hs-stat-label">Revoked</span>
                <span className="hs-stat-val">{data.summary.revoked_count}</span>
              </div>
              <div className="hs-kpi-card" style={{ cursor: 'default' }}>
                <span className="hs-stat-label">Active SHG Members</span>
                <span className="hs-stat-val">{data.summary.active_shg_members}</span>
              </div>
            </div>
          </section>

          <section className="hs-card">
            <h2 className="hs-title" style={{ fontSize: '1.05rem', marginBottom: 10 }}>Monthly Verification Trends</h2>
            {data.monthly_trends.length === 0 ? (
              <p style={{ fontSize: '0.9rem', color: '#52473a' }}>No verification decisions recorded in the selected date range.</p>
            ) : (
              <div className="hs-table-wrap">
                <table className="hs-table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th>Verified</th>
                      <th>Rejected</th>
                      <th>Revoked</th>
                      <th>Corrections</th>
                      <th>Total Decisions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.monthly_trends.map((m) => (
                      <tr key={m.month}>
                        <td><strong>{m.month}</strong></td>
                        <td>{m.verified}</td>
                        <td>{m.rejected}</td>
                        <td>{m.revoked}</td>
                        <td>{m.correction}</td>
                        <td><strong>{m.total}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="hs-card">
            <h2 className="hs-title" style={{ fontSize: '1.05rem', marginBottom: 10 }}>SHG Member Verification Activity</h2>
            {data.member_activity.length === 0 ? (
              <p style={{ fontSize: '0.9rem', color: '#52473a' }}>No member verification activity in this range.</p>
            ) : (
              <div className="hs-table-wrap">
                <table className="hs-table">
                  <thead>
                    <tr>
                      <th>Verifier</th>
                      <th>Role</th>
                      <th>Verified</th>
                      <th>Rejected</th>
                      <th>Revoked</th>
                      <th>Total Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.member_activity.map((ma, idx) => (
                      <tr key={`${ma.verifier_name}-${idx}`}>
                        <td><strong>{ma.verifier_name}</strong></td>
                        <td>{ma.verifier_role}</td>
                        <td>{ma.verified}</td>
                        <td>{ma.rejected}</td>
                        <td>{ma.revoked}</td>
                        <td><strong>{ma.total_actions}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
