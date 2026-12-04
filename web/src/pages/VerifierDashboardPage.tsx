import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardList,
  FileText,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  RotateCcw,
  ShieldAlert,
  Store,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { ShgAuditLogSection } from '../components/shg/ShgAuditLogSection';
import { BrandLogo } from '../components/BrandLogo';
import { ShgHouseholdsSection } from '../components/shg/ShgHouseholdsSection';
import { ShgMembersSection } from '../components/shg/ShgMembersSection';
import { ShgProfileSection } from '../components/shg/ShgProfileSection';
import { ShgReportsSection } from '../components/shg/ShgReportsSection';
import { COPY, type AppLanguage } from '../data/i18n';
import {
  decideVerification,
  fetchFamilyVerificationDetail,
  fetchShgFamilies,
  fetchShgOverview,
  fetchVerifierActivity,
  fetchVillages,
  getAuthUser,
  logoutSession,
  revokeVerification,
  type FamilyVerificationDetail,
  type PendingVerificationItem,
  type ShgActivity,
  type ShgOverview,
  type VillageRecord,
} from '../lib/onboardingApi';
import {
  fetchVerifierSuppliers,
  verifySupplierAccount,
  type SupplierProfile,
} from '../lib/supplierApi';
import '../styles/villager.css';

interface VerifierDashboardPageProps {
  lang: AppLanguage;
  onNavigate: (to: string) => void;
}

type ShgTab =
  | 'overview'
  | 'pending'
  | 'households'
  | 'verified'
  | 'rejected'
  | 'revoked'
  | 'profile'
  | 'members'
  | 'audit'
  | 'activity'
  | 'reports';

const REJECT_REASONS = [
  'Incorrect family information',
  'Duplicate family registration',
  'Unable to establish family membership',
  'Insufficient verification evidence',
  'Other',
];

const REVOKE_CATEGORIES = [
  'Incorrect information discovered later',
  'Duplicate family identified',
  'Verification was performed incorrectly',
  'Evidence was found to be unreliable',
  'Family membership information changed',
  'Other',
];

function statusBadgeClass(status: string): string {
  if (status === 'VERIFIED' || status === 'REVERIFIED') return 'hs-badge hs-badge-verified';
  if (status === 'REJECTED' || status === 'REVOKED') return 'hs-badge hs-badge-rejected';
  return 'hs-badge hs-badge-pending';
}

function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
}

export function VerifierDashboardPage({ lang, onNavigate }: VerifierDashboardPageProps) {
  const t = COPY[lang];
  const currentUser = getAuthUser();
  const [tab, setTab] = useState<ShgTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [householdsInitialStatus, setHouseholdsInitialStatus] = useState('ALL');

  const [overview, setOverview] = useState<ShgOverview | null>(null);
  const [families, setFamilies] = useState<PendingVerificationItem[]>([]);
  const [familiesTotal, setFamiliesTotal] = useState(0);
  const [suppliers, setSuppliers] = useState<SupplierProfile[]>([]);
  const [activity, setActivity] = useState<ShgActivity | null>(null);
  const [villages, setVillages] = useState<VillageRecord[]>([]);

  // Filters for verification queue tabs
  const [entityType, setEntityType] = useState<'ALL' | 'FAMILY' | 'SUPPLIER'>('ALL');
  const [search, setSearch] = useState('');
  const [villageId, setVillageId] = useState('');
  const [sortOrder, setSortOrder] = useState<'oldest' | 'newest'>('oldest');
  const [page, setPage] = useState(1);

  // Selected family / supplier detail & modal state
  const [detail, setDetail] = useState<FamilyVerificationDetail | null>(null);
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierProfile | null>(null);
  const [supplierNotes, setSupplierNotes] = useState('');
  const [modalMode, setModalMode] = useState<'approve' | 'reject' | 'correction' | 'revoke' | null>(null);
  const [reasonCategory, setReasonCategory] = useState(REJECT_REASONS[0]);
  const [actionNotes, setActionNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    fetchVillages().then(setVillages).catch(() => {});
  }, []);

  const switchTab = (next: ShgTab, hhStatus = 'ALL') => {
    setDetail(null);
    setSelectedSupplier(null);
    setError(null);
    setSuccessMsg(null);
    if (next === 'households') {
      setHouseholdsInitialStatus(hhStatus);
    }
    setTab(next);
    setPage(1);
    setSidebarOpen(false);
  };

  const loadTab = useCallback(async () => {
    if (tab === 'households' || tab === 'profile' || tab === 'members' || tab === 'audit' || tab === 'reports') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (tab === 'overview') {
        setOverview(await fetchShgOverview());
      } else if (tab === 'activity') {
        setActivity(await fetchVerifierActivity());
      } else {
        const statusMap: Record<string, string> = {
          pending: 'PENDING_GROUP',
          verified: 'VERIFIED',
          rejected: 'REJECTED',
          revoked: 'REVOKED',
        };
        const supStatusMap: Record<string, string> = {
          pending: 'PENDING',
          verified: 'VERIFIED',
          rejected: 'REJECTED',
          revoked: 'SUSPENDED',
        };
        const [famRes, supRes] = await Promise.all([
          entityType === 'SUPPLIER'
            ? Promise.resolve({ items: [], total: 0 })
            : fetchShgFamilies({
                status: statusMap[tab],
                search,
                village_id: villageId,
                sort_order: sortOrder,
                page,
                page_size: 15,
              }),
          entityType === 'FAMILY'
            ? Promise.resolve({ suppliers: [] })
            : fetchVerifierSuppliers(supStatusMap[tab]).catch(() => ({ suppliers: [] })),
        ]);
        setFamilies(famRes.items);
        setFamiliesTotal(famRes.total);
        const q = search.trim().toLowerCase();
        const selectedVillage = villages.find((v) => String(v.id) === String(villageId));
        const vName = selectedVillage?.name?.toLowerCase();
        const filteredSups = (supRes.suppliers ?? []).filter((s) => {
          if (q) {
            const hay = `${s.business_name} ${s.owner_name ?? ''} ${s.mobile_number ?? ''} ${s.village_or_town ?? ''} ${s.business_category ?? ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          if (vName) {
            const locs = [s.village_or_town ?? '', ...(s.available_delivery_locations ?? [])].join(' ').toLowerCase();
            if (!locs.includes(vName)) return false;
          }
          return true;
        });
        setSuppliers(filteredSups);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load SHG verification data');
    } finally {
      setLoading(false);
    }
  }, [tab, entityType, search, villageId, villages, sortOrder, page]);

  useEffect(() => {
    void loadTab();
  }, [loadTab]);

  const openDetail = async (familyId: string | number) => {
    setError(null);
    setSuccessMsg(null);
    try {
      const d = await fetchFamilyVerificationDetail(familyId);
      setDetail(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load family details');
    }
  };

  const openModal = (mode: 'approve' | 'reject' | 'correction' | 'revoke') => {
    setModalMode(mode);
    setActionNotes('');
    setReasonCategory(mode === 'revoke' ? REVOKE_CATEGORIES[0] : REJECT_REASONS[0]);
    setError(null);
  };

  const submitModalAction = async () => {
    if (!detail || !modalMode) return;
    setSubmitting(true);
    setError(null);
    try {
      if (modalMode === 'approve') {
        await decideVerification(detail.id, 'approve', actionNotes);
        setSuccessMsg(`Family ${detail.family_code} verified.`);
      } else if (modalMode === 'reject') {
        if (!actionNotes.trim()) throw new Error('A mandatory rejection reason is required.');
        const combined = `[${reasonCategory}] ${actionNotes.trim()}`.trim();
        await decideVerification(detail.id, 'reject', combined);
        setSuccessMsg(`Family ${detail.family_code} rejected.`);
      } else if (modalMode === 'correction') {
        if (!actionNotes.trim()) throw new Error('Please describe what needs correction.');
        await decideVerification(detail.id, 'request-correction', actionNotes.trim());
        setSuccessMsg(`Correction requested for ${detail.family_code}.`);
      } else if (modalMode === 'revoke') {
        if (actionNotes.trim().length < 3) throw new Error('A mandatory reason is required to revoke verification.');
        await revokeVerification(detail.id, reasonCategory, actionNotes.trim());
        setSuccessMsg(`Verification revoked for ${detail.family_code}.`);
      }
      setModalMode(null);
      const refreshed = await fetchFamilyVerificationDetail(detail.id);
      setDetail(refreshed);
      await loadTab();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifySupplier = async (status: 'VERIFIED' | 'REJECTED' | 'SUSPENDED') => {
    if (!selectedSupplier) return;
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await verifySupplierAccount(selectedSupplier.id, status, supplierNotes.trim() || undefined);
      setSelectedSupplier(res.supplier);
      setSuccessMsg(`Supplier "${selectedSupplier.business_name}" marked as ${status}.`);
      setSupplierNotes('');
      await loadTab();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update supplier verification');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logoutSession();
    onNavigate('/login');
  };

  const navItems: Array<{ key: ShgTab; label: string; Icon: typeof LayoutDashboard }> = [
    { key: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { key: 'pending', label: 'Verification Queue', Icon: ClipboardList },
    { key: 'households', label: 'Households History', Icon: Home },
    { key: 'verified', label: 'Verified', Icon: CheckCircle2 },
    { key: 'rejected', label: 'Rejected', Icon: XCircle },
    { key: 'revoked', label: 'Revoked', Icon: RotateCcw },
    { key: 'profile', label: 'SHG Profile', Icon: Building2 },
    { key: 'members', label: 'SHG Members', Icon: Users },
    { key: 'audit', label: 'Audit & Activity Log', Icon: History },
    { key: 'activity', label: 'My Activity', Icon: Activity },
    { key: 'reports', label: 'Reports & Analytics', Icon: BarChart3 },
  ];

  const renderTimeline = (d: FamilyVerificationDetail) => {
    const auditLogs = d.audit_logs && d.audit_logs.length > 0 ? d.audit_logs : [];
    const fallbackHistory =
      auditLogs.length === 0 && d.verification_history && d.verification_history.length > 0
        ? d.verification_history.map((h, i) => ({
            id: `hist-${i}`,
            action: h.status,
            previous_status: '—',
            new_status: h.status,
            verifier_name: h.method || 'Verifier',
            verifier_role: 'SHG',
            reason: h.notes,
            timestamp: h.timestamp,
          }))
        : [];
    const entries = auditLogs.length > 0 ? auditLogs : fallbackHistory;

    return (
      <>
        {entries.map((log) => (
          <div key={log.id} style={{ padding: '10px 0', borderTop: '1px solid #ece3d2' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className={statusBadgeClass(log.action)}>{log.action}</span>
              <small style={{ color: '#655848' }}>{formatDate(log.timestamp)}</small>
            </div>
            <div style={{ fontSize: '0.9rem', marginTop: 4 }}>
              {log.previous_status} → <strong>{log.new_status}</strong> • By: <strong>{log.verifier_name || 'Verifier'}</strong> ({log.verifier_role})
            </div>
            {log.reason && <div style={{ fontSize: '0.88rem', color: '#52473a', marginTop: 2 }}>Note: {log.reason}</div>}
          </div>
        ))}
        <div style={{ padding: '10px 0', borderTop: '1px solid #ece3d2' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="hs-badge hs-badge-pending">REGISTERED</span>
            <small style={{ color: '#655848' }}>{formatDate(d.created_at)}</small>
          </div>
          <div style={{ fontSize: '0.9rem', marginTop: 4 }}>
            Initial household/family registration submitted by <strong>{d.primary_contact.name || 'Applicant'}</strong>
          </div>
        </div>
      </>
    );
  };

  return (
    <div className="hs-shell" style={{ paddingBottom: 0 }}>
      <header className="hs-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="hs-btn hs-btn-secondary hs-btn-sm hs-mobile-menu-btn"
            aria-label="Toggle SHG navigation"
            onClick={() => setSidebarOpen((o) => !o)}
          >
            <Menu size={16} />
          </button>
          <button type="button" className="hs-brand" style={{ color: '#fbf4e4' }} onClick={() => switchTab('overview')}>
            <BrandLogo size={28} />
            <span>{t.verifierDashboard} — SHG Portal</span>
          </button>
        </div>
        <div className="hs-topbar-actions">
          {currentUser && (
            <span style={{ fontSize: '0.82rem', color: '#e7decb' }}>
              {currentUser.name} ({currentUser.role})
            </span>
          )}
          <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void handleLogout()}>
            <LogOut size={14} /> Logout
          </button>
        </div>
      </header>

      <div className="hs-shg-layout">
        <aside className={`hs-shg-sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="SHG portal navigation">
          {navItems.map(({ key, label, Icon }) => {
            const active = tab === key && !detail && !selectedSupplier;
            return (
              <button
                key={key}
                type="button"
                className={`hs-shg-nav-btn ${active ? 'active' : ''}`}
                onClick={() => switchTab(key)}
              >
                <Icon size={16} />
                <span>{label}</span>
              </button>
            );
          })}
        </aside>

        <main className="hs-shg-main">
          {error && (
            <div className="hs-alert hs-alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <span>{error}</span>
              <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void loadTab()}>
                Retry
              </button>
            </div>
          )}
          {successMsg && <div className="hs-alert hs-alert-info">{successMsg}</div>}

          {/* Detailed Supplier Verification View */}
          {selectedSupplier ? (
            <div>
              <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" style={{ marginBottom: 12 }} onClick={() => setSelectedSupplier(null)}>
                <ArrowLeft size={15} /> Back to list
              </button>

              <section className="hs-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span className="hs-badge" style={{ background: '#fef3c7', color: '#92400e' }}>
                        <Store size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} /> Supplier
                      </span>
                      <span style={{ fontSize: '0.85rem', color: '#52473a' }}>ID #{selectedSupplier.id}</span>
                    </div>
                    <h1 className="hs-title" style={{ margin: 0 }}>{selectedSupplier.business_name}</h1>
                    <div style={{ fontSize: '0.9rem', color: '#52473a', marginTop: 4 }}>
                      Category: <strong>{selectedSupplier.business_category || 'General'}</strong>
                    </div>
                  </div>
                  <span className={statusBadgeClass(selectedSupplier.verification_status)}>
                    {selectedSupplier.verification_status}
                  </span>
                </div>

                <div className="hs-price-row" style={{ marginTop: 14 }}>
                  <div>
                    <span className="hs-stat-label">Owner Name</span>
                    <span className="hs-stat-val" style={{ fontSize: '0.95rem' }}>{selectedSupplier.owner_name || '—'}</span>
                  </div>
                  <div>
                    <span className="hs-stat-label">Mobile / Contact</span>
                    <span className="hs-stat-val" style={{ fontSize: '0.95rem' }}>{selectedSupplier.mobile_number || selectedSupplier.contact_info || '—'}</span>
                  </div>
                  <div>
                    <span className="hs-stat-label">Village / District</span>
                    <span className="hs-stat-val" style={{ fontSize: '0.95rem' }}>
                      {selectedSupplier.village_or_town || '—'}{selectedSupplier.district ? `, ${selectedSupplier.district}` : ''}
                    </span>
                  </div>
                </div>

                <div style={{ fontSize: '0.92rem', color: '#382f25', lineHeight: 1.7, marginTop: 10 }}>
                  <div><strong><MapPin size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />Address:</strong> {selectedSupplier.address || '—'}</div>
                  <div><strong>Products Supplied:</strong> {(selectedSupplier.products_supplied ?? []).length > 0 ? selectedSupplier.products_supplied.join(', ') : '—'}</div>
                  <div><strong>Available Delivery Locations:</strong> {(selectedSupplier.available_delivery_locations ?? []).length > 0 ? selectedSupplier.available_delivery_locations.join(', ') : '—'}</div>
                  <div><strong>Rating & Reliability:</strong> {selectedSupplier.rating?.toFixed(1) ?? '4.5'} ★ · {selectedSupplier.reliability_score ?? 100}% reliability · {selectedSupplier.completed_orders ?? 0} completed orders</div>
                </div>
              </section>

              <section className="hs-card">
                <h2 className="hs-title" style={{ fontSize: '1.08rem', marginBottom: 10 }}>Supplier Verification Decision</h2>
                <div className="hs-field">
                  <label className="hs-label">Verification Note / Reason</label>
                  <textarea
                    rows={2}
                    className="hs-textarea"
                    placeholder="Enter verification remarks..."
                    value={supplierNotes}
                    onChange={(e) => setSupplierNotes(e.target.value)}
                  />
                </div>
                <div className="hs-row" style={{ flexWrap: 'wrap' }}>
                  {selectedSupplier.verification_status !== 'VERIFIED' && (
                    <button
                      type="button"
                      className="hs-btn hs-btn-primary hs-btn-sm"
                      style={{ flex: 1 }}
                      disabled={submitting}
                      onClick={() => void handleVerifySupplier('VERIFIED')}
                    >
                      <CheckCircle2 size={16} /> Verify Supplier
                    </button>
                  )}
                  {selectedSupplier.verification_status !== 'REJECTED' && (
                    <button
                      type="button"
                      className="hs-btn hs-btn-danger hs-btn-sm"
                      style={{ flex: 1 }}
                      disabled={submitting}
                      onClick={() => void handleVerifySupplier('REJECTED')}
                    >
                      <XCircle size={16} /> Reject Supplier
                    </button>
                  )}
                  {selectedSupplier.verification_status === 'VERIFIED' && (
                    <button
                      type="button"
                      className="hs-btn hs-btn-danger hs-btn-sm"
                      style={{ flex: 1 }}
                      disabled={submitting}
                      onClick={() => void handleVerifySupplier('SUSPENDED')}
                    >
                      <RotateCcw size={16} /> Suspend Supplier
                    </button>
                  )}
                </div>
              </section>
            </div>
          ) : detail ? (
            <div>
              <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" style={{ marginBottom: 12 }} onClick={() => setDetail(null)}>
                <ArrowLeft size={15} /> Back to list
              </button>

              <section className="hs-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <h1 className="hs-title">{detail.family_name}</h1>
                    <div style={{ fontSize: '0.9rem', color: '#52473a' }}>
                      Code: <strong>{detail.family_code}</strong> • Registered: {formatDate(detail.created_at)}
                    </div>
                  </div>
                  <span className={statusBadgeClass(detail.verification_status)}>{detail.verification_status}</span>
                </div>

                <div className="hs-price-row" style={{ marginTop: 14 }}>
                  <div>
                    <span className="hs-stat-label">Primary Contact</span>
                    <span className="hs-stat-val" style={{ fontSize: '0.95rem' }}>{detail.primary_contact.name || '—'}</span>
                  </div>
                  <div>
                    <span className="hs-stat-label">Phone</span>
                    <span className="hs-stat-val" style={{ fontSize: '0.95rem' }}>{detail.primary_contact.phone || '—'}</span>
                  </div>
                  <div>
                    <span className="hs-stat-label">Members</span>
                    <span className="hs-stat-val" style={{ fontSize: '0.95rem' }}>{detail.member_count}</span>
                  </div>
                </div>

                <div style={{ fontSize: '0.92rem', color: '#382f25', lineHeight: 1.7, marginTop: 10 }}>
                  <div><strong>SHG / Community Reference:</strong> {detail.shg_vouching_reference || 'None provided'}</div>
                  <div>
                    <strong><FileText size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />Submitted Evidence / Documents:</strong>{' '}
                    {detail.verification_evidence || 'No supporting document note submitted'}
                  </div>
                  {detail.verification_notes && <div><strong>Latest Verifier Note:</strong> {detail.verification_notes}</div>}
                  <div><strong>Last Updated:</strong> {formatDate(detail.updated_at)}</div>
                </div>

                {detail.members && detail.members.length > 0 && (
                  <div style={{ marginTop: 12, borderTop: '1px solid #ece3d2', paddingTop: 10 }}>
                    <strong style={{ fontSize: '0.9rem' }}>Registered Family Members ({detail.members.length}):</strong>
                    <ul style={{ marginTop: 6, paddingLeft: 18, fontSize: '0.88rem', color: '#382f25' }}>
                      {detail.members.map((m) => (
                        <li key={m.id}>
                          {m.name} ({m.relationship}){m.phone ? ` — ${m.phone}` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              <section className="hs-card">
                <h2 className="hs-title" style={{ fontSize: '1.08rem' }}>
                  <Home size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  Physical Household Information
                </h2>
                <div style={{ fontSize: '0.92rem', color: '#382f25', lineHeight: 1.6 }}>
                  <div><strong>Household Code:</strong> {detail.household?.household_code || '—'}</div>
                  <div><strong>Village:</strong> {detail.village?.name || detail.household?.village || '—'} ({detail.village?.district || ''})</div>
                  <div><strong>Address:</strong> {detail.household?.address || '—'}</div>
                  <div><strong>Total Active Families at this House:</strong> {detail.sibling_family_count}</div>
                </div>

                {detail.sibling_families && detail.sibling_families.length > 0 && (
                  <div className="hs-alert hs-alert-warn" style={{ marginTop: 10 }}>
                    <strong>Multi-family household notice:</strong> Other independent families live at this same address. Verify only <strong>{detail.family_name}</strong> ({detail.family_code}):
                    <ul style={{ marginTop: 6, paddingLeft: 18 }}>
                      {detail.sibling_families.map((sf) => (
                        <li key={String(sf.id)}>
                          {sf.family_name} ({sf.family_code}) — <em>{sf.verification_status}</em>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              <section className="hs-card">
                <h2 className="hs-title" style={{ fontSize: '1.08rem', marginBottom: 10 }}>Verification Actions</h2>
                <div className="hs-row" style={{ flexWrap: 'wrap' }}>
                  {detail.verification_status !== 'VERIFIED' && (
                    <>
                      <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" style={{ flex: 1 }} onClick={() => openModal('approve')}>
                        <CheckCircle2 size={16} /> {detail.verification_status === 'REVOKED' || detail.verification_status === 'REJECTED' ? 'Re-verify Family' : 'Verify Family'}
                      </button>
                      <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" style={{ flex: 1 }} onClick={() => openModal('correction')}>
                        <ShieldAlert size={16} /> Request Correction
                      </button>
                      <button type="button" className="hs-btn hs-btn-danger hs-btn-sm" style={{ flex: 1 }} onClick={() => openModal('reject')}>
                        <XCircle size={16} /> Reject Family
                      </button>
                    </>
                  )}
                  {detail.verification_status === 'VERIFIED' && detail.can_revoke && (
                    <button type="button" className="hs-btn hs-btn-danger hs-btn-sm" onClick={() => openModal('revoke')}>
                      <RotateCcw size={16} /> Revoke Verification
                    </button>
                  )}
                  {detail.verification_status === 'VERIFIED' && !detail.can_revoke && (
                    <span style={{ fontSize: '0.88rem', color: '#52473a' }}>
                      This family is verified. Only senior SHG verifiers or administrators may revoke an existing verification.
                    </span>
                  )}
                </div>
              </section>

              {modalMode && (
                <section className="hs-card" style={{ border: '2px solid #266b46', background: '#faf6ee' }} role="dialog" aria-label="Confirm verification action">
                  <h3 className="hs-title" style={{ fontSize: '1.05rem' }}>
                    {modalMode === 'approve' && `Confirm Verification: ${detail.family_name}`}
                    {modalMode === 'reject' && `Reject Family: ${detail.family_name}`}
                    {modalMode === 'correction' && `Request Correction: ${detail.family_name}`}
                    {modalMode === 'revoke' && `Revoke Verification: ${detail.family_name}`}
                  </h3>
                  {modalMode === 'revoke' && (
                    <div className="hs-alert hs-alert-warn">
                      Revoking verification removes this family’s verified purchasing privileges immediately. Previous approvals and existing orders/payments are preserved in the audit log.
                    </div>
                  )}
                  {(modalMode === 'reject' || modalMode === 'revoke') && (
                    <div className="hs-field">
                      <label className="hs-label">Reason Category</label>
                      <select className="hs-select" value={reasonCategory} onChange={(e) => setReasonCategory(e.target.value)}>
                        {(modalMode === 'revoke' ? REVOKE_CATEGORIES : REJECT_REASONS).map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="hs-field">
                    <label className="hs-label">
                      {modalMode === 'approve' ? 'Verification Note (optional)' : 'Reason / Details (required)'}
                    </label>
                    <textarea
                      rows={3}
                      className="hs-textarea"
                      placeholder="Enter clear verification reason or SHG note..."
                      value={actionNotes}
                      onChange={(e) => setActionNotes(e.target.value)}
                    />
                  </div>
                  <div className="hs-row">
                    <button
                      type="button"
                      className={`hs-btn hs-btn-sm ${modalMode === 'reject' || modalMode === 'revoke' ? 'hs-btn-danger' : 'hs-btn-primary'}`}
                      style={{ flex: 1 }}
                      disabled={submitting}
                      onClick={submitModalAction}
                    >
                      {submitting ? 'Saving...' : 'Confirm Decision'}
                    </button>
                    <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setModalMode(null)}>
                      Cancel
                    </button>
                  </div>
                </section>
              )}

              <section className="hs-card">
                <h2 className="hs-title" style={{ fontSize: '1.08rem', marginBottom: 10 }}>
                  <History size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  Complete Verification History
                </h2>
                {renderTimeline(detail)}
              </section>
            </div>
          ) : (
            <>
              {tab === 'overview' && (
                <div>
                  {loading || !overview ? (
                    <section className="hs-card">
                      <div className="hs-skeleton" style={{ width: '40%', height: 24 }} />
                      <div className="hs-skeleton" />
                      <div className="hs-skeleton" />
                    </section>
                  ) : (
                    <>
                      <section className="hs-card">
                        <h1 className="hs-title">SHG Management Overview</h1>
                        <p className="hs-subtitle" style={{ marginBottom: 8 }}>
                          Live statistics from your authorized SHG scope. Click any card to open the corresponding view.
                        </p>
                        <div className="hs-kpi-grid">
                          <button type="button" className="hs-kpi-card" onClick={() => switchTab('profile')}>
                            <span className="hs-stat-label">Registered SHGs</span>
                            <span className="hs-stat-val">{overview.total_shgs ?? 1}</span>
                          </button>
                          <button type="button" className="hs-kpi-card" onClick={() => switchTab('households', 'ALL')}>
                            <span className="hs-stat-label">Total Households</span>
                            <span className="hs-stat-val">{overview.total_households ?? overview.total_assigned}</span>
                          </button>
                          <button type="button" className="hs-kpi-card" onClick={() => switchTab('verified')}>
                            <span className="hs-stat-label">Verified Households</span>
                            <span className="hs-stat-val" style={{ color: '#266b46' }}>{overview.verified_count}</span>
                          </button>
                          <button type="button" className="hs-kpi-card" onClick={() => switchTab('pending')}>
                            <span className="hs-stat-label">Pending Requests</span>
                            <span className="hs-stat-val" style={{ color: '#9c5116' }}>{overview.pending_count + overview.needs_review_count}</span>
                          </button>
                          <button type="button" className="hs-kpi-card" onClick={() => switchTab('rejected')}>
                            <span className="hs-stat-label">Rejected Requests</span>
                            <span className="hs-stat-val" style={{ color: '#b42318' }}>{overview.rejected_count}</span>
                          </button>
                          <button type="button" className="hs-kpi-card" onClick={() => switchTab('revoked')}>
                            <span className="hs-stat-label">Revoked</span>
                            <span className="hs-stat-val">{overview.revoked_count}</span>
                          </button>
                          <button type="button" className="hs-kpi-card" onClick={() => switchTab('members')}>
                            <span className="hs-stat-label">Active SHG Members</span>
                            <span className="hs-stat-val">{overview.total_active_members ?? 0}</span>
                          </button>
                          <button type="button" className="hs-kpi-card" onClick={() => switchTab('audit')}>
                            <span className="hs-stat-label">Completed Reviews</span>
                            <span className="hs-stat-val">{overview.total_completed}</span>
                          </button>
                        </div>
                      </section>

                      <div className="hs-row" style={{ alignItems: 'stretch', flexWrap: 'wrap' }}>
                        <section className="hs-card" style={{ flex: 1, minWidth: 280 }}>
                          <h2 className="hs-title" style={{ fontSize: '1.05rem', marginBottom: 8 }}>Recent Verification Activities</h2>
                          {(!overview.recent_activity || overview.recent_activity.length === 0) ? (
                            <p style={{ fontSize: '0.9rem', color: '#52473a' }}>No verification actions recorded yet.</p>
                          ) : (
                            overview.recent_activity.map((act) => (
                              <div
                                key={act.id}
                                style={{ padding: '8px 0', borderTop: '1px solid #ece3d2', display: 'flex', justifyContent: 'space-between', gap: 8, cursor: 'pointer' }}
                                onClick={() => void openDetail(act.family_id)}
                              >
                                <div>
                                  <strong>{act.family_name}</strong> ({act.family_code}) — <span className={statusBadgeClass(act.action)}>{act.action}</span>
                                  {act.reason && <div style={{ fontSize: '0.84rem', color: '#52473a' }}>{act.reason}</div>}
                                </div>
                                <small style={{ color: '#655848', whiteSpace: 'nowrap' }}>{formatDate(act.timestamp)}</small>
                              </div>
                            ))
                          )}
                        </section>

                        <section className="hs-card" style={{ flex: 1, minWidth: 280 }}>
                          <h2 className="hs-title" style={{ fontSize: '1.05rem', marginBottom: 8 }}>Recent Household Registrations</h2>
                          {!overview.recent_registrations || overview.recent_registrations.length === 0 ? (
                            <p style={{ fontSize: '0.9rem', color: '#52473a' }}>No recent household registrations in scope.</p>
                          ) : (
                            overview.recent_registrations.map((fam) => (
                              <div
                                key={String(fam.id)}
                                style={{ padding: '8px 0', borderTop: '1px solid #ece3d2', display: 'flex', justifyContent: 'space-between', gap: 8, cursor: 'pointer' }}
                                onClick={() => void openDetail(fam.id)}
                              >
                                <div>
                                  <strong>{fam.family_name}</strong> ({fam.household?.household_code || fam.family_code})
                                  <div style={{ fontSize: '0.84rem', color: '#52473a' }}>
                                    {fam.village?.name || fam.household?.village || '—'} • {fam.member_count} members
                                  </div>
                                </div>
                                <span className={statusBadgeClass(fam.verification_status)}>{fam.verification_status}</span>
                              </div>
                            ))
                          )}
                        </section>
                      </div>

                      {overview.village_pools && overview.village_pools.length > 0 && (
                        <section className="hs-card">
                          <h2 className="hs-title" style={{ fontSize: '1.05rem', marginBottom: 8 }}>Active Village Pools in Scope</h2>
                          <div className="hs-table-wrap">
                            <table className="hs-table">
                              <thead>
                                <tr>
                                  <th>Pool</th>
                                  <th>Village</th>
                                  <th>Brand</th>
                                  <th>Shop Price</th>
                                  <th>State</th>
                                </tr>
                              </thead>
                              <tbody>
                                {overview.village_pools.map((p) => (
                                  <tr key={String(p.id)}>
                                    <td><strong>{p.product}</strong></td>
                                    <td>{p.village}</td>
                                    <td>{p.brand || '—'}</td>
                                    <td>{p.shop_price ? `₹${p.shop_price}/${p.unit}` : '—'}</td>
                                    <td><span className="hs-badge hs-badge-verified">{p.state}</span></td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </section>
                      )}
                    </>
                  )}
                </div>
              )}

              {(tab === 'pending' || tab === 'verified' || tab === 'rejected' || tab === 'revoked') && (
                <div>
                  <section className="hs-card">
                    <div className="hs-row" style={{ flexWrap: 'wrap' }}>
                      <div style={{ flex: 2, minWidth: 180, display: 'flex', gap: 6 }}>
                        <input
                          className="hs-input"
                          placeholder="Search family, household ID, supplier, phone..."
                          value={search}
                          onChange={(e) => {
                            setSearch(e.target.value);
                            setPage(1);
                          }}
                        />
                      </div>
                      <select
                        aria-label="Filter by type"
                        className="hs-select"
                        style={{ flex: 1, minWidth: 130 }}
                        value={entityType}
                        onChange={(e) => {
                          setEntityType(e.target.value as 'ALL' | 'FAMILY' | 'SUPPLIER');
                          setPage(1);
                        }}
                      >
                        <option value="ALL">All Types (Family & Supplier)</option>
                        <option value="FAMILY">Family Only</option>
                        <option value="SUPPLIER">Supplier Only</option>
                      </select>
                      <select
                        aria-label="Filter by village"
                        className="hs-select"
                        style={{ flex: 1, minWidth: 140 }}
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
                      <select
                        aria-label="Sort order"
                        className="hs-select"
                        style={{ flex: 1, minWidth: 120 }}
                        value={sortOrder}
                        onChange={(e) => setSortOrder(e.target.value as 'oldest' | 'newest')}
                      >
                        <option value="oldest">Oldest first</option>
                        <option value="newest">Newest first</option>
                      </select>
                    </div>
                  </section>

                  {loading ? (
                    <section className="hs-card">
                      <div className="hs-skeleton" />
                      <div className="hs-skeleton" />
                    </section>
                  ) : families.length === 0 && suppliers.length === 0 ? (
                    <div className="hs-card">No families or suppliers found in this category.</div>
                  ) : (
                    <>
                      {suppliers.map((sup) => (
                        <article
                          key={`sup-${sup.id}`}
                          className="hs-card"
                          style={{ cursor: 'pointer', borderLeft: '4px solid #d97706' }}
                          onClick={() => {
                            setSupplierNotes('');
                            setSelectedSupplier(sup);
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                <span className="hs-badge" style={{ background: '#fef3c7', color: '#92400e' }}>
                                  <Store size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} /> Supplier
                                </span>
                                <strong style={{ fontSize: '1.05rem' }}>{sup.business_name}</strong>
                              </div>
                              <div style={{ fontSize: '0.85rem', color: '#52473a' }}>
                                Owner: {sup.owner_name || '—'} • {sup.business_category || 'Supplier'} • {sup.mobile_number || sup.contact_info || '—'}
                              </div>
                            </div>
                            <span className={statusBadgeClass(sup.verification_status)}>{sup.verification_status}</span>
                          </div>
                          <div style={{ fontSize: '0.88rem', color: '#453b2f', marginTop: 8 }}>
                            Location: <strong>{sup.village_or_town || '—'}{sup.district ? `, ${sup.district}` : ''}</strong>
                            {(sup.products_supplied ?? []).length > 0 && ` • Supplies: ${sup.products_supplied.join(', ')}`}
                          </div>
                        </article>
                      ))}

                      {families.map((item) => (
                        <article
                          key={`fam-${item.id}`}
                          className="hs-card"
                          style={{ cursor: 'pointer', borderLeft: '4px solid #266b46' }}
                          onClick={() => void openDetail(item.id)}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                <span className="hs-badge" style={{ background: '#dcfce7', color: '#166534' }}>
                                  <Users size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} /> Family
                                </span>
                                <strong style={{ fontSize: '1.05rem' }}>{item.family_name}</strong>
                              </div>
                              <div style={{ fontSize: '0.85rem', color: '#52473a' }}>
                                {item.family_code} • {item.member_count} members • Household {item.household?.household_code}
                              </div>
                            </div>
                            <span className={statusBadgeClass(item.verification_status)}>{item.verification_status}</span>
                          </div>
                          <div style={{ fontSize: '0.88rem', color: '#453b2f', marginTop: 8 }}>
                            Village: <strong>{item.village?.name || item.household?.village}</strong>
                            {' • '}Contact: {item.primary_contact.name} ({item.primary_contact.phone})
                            {item.hours_pending !== null && item.hours_pending !== undefined && tab === 'pending' && (
                              <> • Pending: <strong>{item.hours_pending}h</strong></>
                            )}
                            {item.sibling_family_count > 1 && (
                              <> • <strong>{item.sibling_family_count} families at this house</strong></>
                            )}
                          </div>
                        </article>
                      ))}
                    </>
                  )}

                  {familiesTotal > 15 && (
                    <div className="hs-row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
                      <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                      <span>Page {page} ({familiesTotal} total)</span>
                      <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" disabled={page * 15 >= familiesTotal} onClick={() => setPage((p) => p + 1)}>Next</button>
                    </div>
                  )}
                </div>
              )}

              {tab === 'households' && (
                <ShgHouseholdsSection
                  villages={villages}
                  initialStatus={householdsInitialStatus}
                  onSelectFamily={(fid) => void openDetail(fid)}
                  onError={(m) => setError(m)}
                />
              )}

              {tab === 'profile' && (
                <ShgProfileSection
                  onSuccess={(m) => setSuccessMsg(m)}
                  onError={(m) => setError(m)}
                  onNavigateMembers={() => switchTab('members')}
                />
              )}

              {tab === 'members' && (
                <ShgMembersSection
                  onSuccess={(m) => setSuccessMsg(m)}
                  onError={(m) => setError(m)}
                />
              )}

              {tab === 'audit' && (
                <ShgAuditLogSection onError={(m) => setError(m)} />
              )}

              {tab === 'reports' && (
                <ShgReportsSection villages={villages} onError={(m) => setError(m)} />
              )}

              {tab === 'activity' && (
                <div>
                  {loading || !activity ? (
                    <section className="hs-card">
                      <div className="hs-skeleton" />
                      <div className="hs-skeleton" />
                    </section>
                  ) : (
                    <>
                      <section className="hs-card">
                        <h1 className="hs-title">
                          <UserCheck size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                          My Verification Activity
                        </h1>
                        <div className="hs-price-row" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                          <div><span className="hs-stat-label">Total Reviewed</span><span className="hs-stat-val">{activity.total_reviewed}</span></div>
                          <div><span className="hs-stat-label">Verified / Re-verified</span><span className="hs-stat-val" style={{ color: '#266b46' }}>{activity.verified_count + activity.reverified_count}</span></div>
                          <div><span className="hs-stat-label">Pending in Scope</span><span className="hs-stat-val">{activity.pending_in_scope}</span></div>
                        </div>
                        <div className="hs-price-row">
                          <div><span className="hs-stat-label">Rejected</span><span className="hs-stat-val">{activity.rejected_count}</span></div>
                          <div><span className="hs-stat-label">Revoked</span><span className="hs-stat-val">{activity.revoked_count}</span></div>
                          <div><span className="hs-stat-label">Corrections</span><span className="hs-stat-val">{activity.correction_count}</span></div>
                        </div>
                      </section>

                      <section className="hs-card">
                        <h2 className="hs-title" style={{ fontSize: '1.05rem', marginBottom: 8 }}>Recent Personal Actions</h2>
                        {activity.recent_actions.length === 0 ? (
                          <p style={{ fontSize: '0.9rem', color: '#52473a' }}>No personal actions recorded yet.</p>
                        ) : (
                          activity.recent_actions.map((act) => (
                            <div
                              key={act.id}
                              style={{ padding: '8px 0', borderTop: '1px solid #ece3d2', display: 'flex', justifyContent: 'space-between', gap: 8, cursor: 'pointer' }}
                              onClick={() => void openDetail(act.family_id)}
                            >
                              <div>
                                <strong>{act.family_name}</strong> ({act.family_code}) — <span className={statusBadgeClass(act.action)}>{act.action}</span>
                                {act.reason && <div style={{ fontSize: '0.84rem', color: '#52473a' }}>{act.reason}</div>}
                              </div>
                              <small style={{ color: '#655848', whiteSpace: 'nowrap' }}>{formatDate(act.timestamp)}</small>
                            </div>
                          ))
                        )}
                      </section>

                      <section className="hs-card">
                        <h2 className="hs-title" style={{ fontSize: '1.05rem', marginBottom: 8 }}>Activity by Date</h2>
                        {activity.activity_by_date.length === 0 ? (
                          <p style={{ fontSize: '0.9rem', color: '#52473a' }}>No dated activity yet.</p>
                        ) : (
                          activity.activity_by_date.map((d) => (
                            <div key={d.date} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid #ece3d2' }}>
                              <span>{d.date}</span>
                              <strong>{d.count} action(s)</strong>
                            </div>
                          ))
                        )}
                      </section>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
