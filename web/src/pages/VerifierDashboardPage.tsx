import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { COPY, type AppLanguage } from '../data/i18n';
import {
  decideVerification,
  fetchPendingVerifications,
  type PendingVerificationItem,
} from '../lib/onboardingApi';
import '../styles/villager.css';

interface VerifierDashboardPageProps {
  lang: AppLanguage;
  onNavigate: (to: string) => void;
}

export function VerifierDashboardPage({ lang, onNavigate }: VerifierDashboardPageProps) {
  const t = COPY[lang];
  const [items, setItems] = useState<PendingVerificationItem[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchPendingVerifications();
      setItems(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load verification queue');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleDecision = async (
    familyId: string | number,
    action: 'approve' | 'reject' | 'request-correction'
  ) => {
    const key = String(familyId);
    const notes = notesMap[key] ?? '';
    setError(null);
    try {
      await decideVerification(familyId, action, notes);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verification action failed');
    }
  };

  return (
    <div className="hs-shell">
      <header className="hs-topbar">
        <button type="button" className="hs-brand" onClick={() => onNavigate('/dashboard')}>
          <ArrowLeft size={18} />
          <span>{t.verifierDashboard}</span>
        </button>
      </header>

      <main className="hs-container">
        <div className="hs-card">
          <h1 className="hs-title">Family Verification Queue</h1>
          <p className="hs-subtitle">
            Verify community / SHG references and confirm independent family registrations. Multiple distinct families may reside at the same physical household.
          </p>
        </div>

        {error && <div className="hs-alert hs-alert-error">{error}</div>}
        {loading && <div className="hs-card">Loading pending families...</div>}

        {!loading && items.length === 0 && !error && (
          <div className="hs-card">No pending family verifications.</div>
        )}

        {items.map((item) => {
          const key = String(item.id);
          return (
            <article key={key} className="hs-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong style={{ fontSize: '1.08rem' }}>{item.family_name}</strong>
                  <div style={{ fontSize: '0.85rem', color: '#52473a' }}>
                    {item.family_code} • {item.member_count} members
                  </div>
                </div>
                <span className="hs-badge hs-badge-pending">{item.verification_status}</span>
              </div>

              <div style={{ margin: '10px 0', fontSize: '0.9rem', color: '#382f25' }}>
                <div><strong>Applicant:</strong> {item.primary_contact.name} ({item.primary_contact.phone})</div>
                <div><strong>Household:</strong> {item.household?.household_code} — {item.household?.village} ({item.household?.address})</div>
                <div><strong>Families at this household:</strong> {item.sibling_family_count}</div>
                <div><strong>SHG / Community Ref:</strong> {item.shg_vouching_reference || 'None provided'}</div>
              </div>

              <div className="hs-field">
                <label className="hs-label" htmlFor={`notes-${key}`}>Verification Notes</label>
                <input
                  id={`notes-${key}`}
                  className="hs-input"
                  placeholder="SHG vouched / visited house / reason..."
                  value={notesMap[key] ?? ''}
                  onChange={(e) => setNotesMap({ ...notesMap, [key]: e.target.value })}
                />
              </div>

              <div className="hs-row" style={{ flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="hs-btn hs-btn-primary hs-btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => handleDecision(item.id, 'approve')}
                >
                  <CheckCircle2 size={16} /> Approve
                </button>
                <button
                  type="button"
                  className="hs-btn hs-btn-secondary hs-btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => handleDecision(item.id, 'request-correction')}
                >
                  <ShieldAlert size={16} /> Request Correction
                </button>
                <button
                  type="button"
                  className="hs-btn hs-btn-danger hs-btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => handleDecision(item.id, 'reject')}
                >
                  <XCircle size={16} /> Reject
                </button>
              </div>
            </article>
          );
        })}
      </main>
    </div>
  );
}
