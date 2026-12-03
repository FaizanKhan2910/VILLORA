import { useCallback, useEffect, useState } from 'react';
import { Activity, Edit3, Plus, UserCheck, UserMinus, Users } from 'lucide-react';
import {
  addShgMember,
  fetchShgMemberActivity,
  fetchShgMembers,
  setShgMemberStatus,
  updateShgMember,
  type ShgMember,
} from '../../lib/onboardingApi';

interface ShgMembersSectionProps {
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
}

const SHG_ROLES = ['COORDINATOR', 'SECRETARY', 'TREASURER', 'VERIFIER', 'MEMBER'] as const;

export function ShgMembersSection({ onSuccess, onError }: ShgMembersSectionProps) {
  const [members, setMembers] = useState<ShgMember[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [shgCode, setShgCode] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [showAdd, setShowAdd] = useState(false);
  const [editingMember, setEditingMember] = useState<ShgMember | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<ShgMember | null>(null);
  const [deactivateReason, setDeactivateReason] = useState('');

  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formRole, setFormRole] = useState<string>('MEMBER');
  const [formNotes, setFormNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [activityView, setActivityView] = useState<{ member: ShgMember; activity: Array<Record<string, unknown>> } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchShgMembers({ status: statusFilter, search });
      setMembers(res.items);
      setCanManage(res.can_manage_members);
      setShgCode(res.shg_code || '');
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load SHG members');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAdd = () => {
    setFormName('');
    setFormPhone('');
    setFormRole('MEMBER');
    setFormNotes('');
    setEditingMember(null);
    setShowAdd(true);
  };

  const openEdit = (m: ShgMember) => {
    setFormName(m.name);
    setFormPhone(m.phone);
    setFormRole(m.shg_role || 'MEMBER');
    setFormNotes(m.notes || '');
    setEditingMember(m);
    setShowAdd(false);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingMember) {
        await updateShgMember(editingMember.id, {
          name: formName,
          phone: formPhone,
          shg_role: formRole,
          notes: formNotes,
        });
        onSuccess(`Updated member ${formName}.`);
        setEditingMember(null);
      } else {
        await addShgMember({
          name: formName,
          phone: formPhone,
          shg_role: formRole,
          notes: formNotes,
        });
        onSuccess(`Added ${formName} to ${shgCode || 'SHG'}.`);
        setShowAdd(false);
      }
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save member');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (member: ShgMember, active: boolean, reason?: string) => {
    setSubmitting(true);
    try {
      await setShgMemberStatus(member.id, active, reason);
      onSuccess(`${member.name} is now ${active ? 'ACTIVE' : 'INACTIVE'}.`);
      setDeactivateTarget(null);
      setDeactivateReason('');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update member status');
    } finally {
      setSubmitting(false);
    }
  };

  const openMemberActivity = async (member: ShgMember) => {
    try {
      const res = await fetchShgMemberActivity(member.id);
      setActivityView(res);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load member activity');
    }
  };

  return (
    <div>
      <section className="hs-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h1 className="hs-title" style={{ margin: 0 }}>
              <Users size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              SHG Member Management
            </h1>
            <p className="hs-subtitle" style={{ marginBottom: 0, marginTop: 4 }}>
              Manage members of {shgCode || 'your SHG'}. Only authorized coordinators may add, edit, or deactivate members.
            </p>
          </div>
          {canManage && (
            <button type="button" className="hs-btn hs-btn-primary hs-btn-sm" style={{ width: 'auto' }} onClick={openAdd}>
              <Plus size={15} /> Add Member
            </button>
          )}
        </div>

        <div className="hs-row" style={{ flexWrap: 'wrap', marginTop: 14 }}>
          <input
            className="hs-input"
            style={{ flex: 2, minWidth: 180 }}
            placeholder="Search by member name, ID, or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Filter member status"
            className="hs-select"
            style={{ flex: 1, minWidth: 140 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>
      </section>

      {(showAdd || editingMember) && (
        <section className="hs-card" style={{ border: '2px solid #266b46', background: '#faf6ee' }}>
          <h2 className="hs-title" style={{ fontSize: '1.05rem' }}>
            {editingMember ? `Edit Member: ${editingMember.name}` : 'Add New SHG Member'}
          </h2>
          <form onSubmit={handleSaveMember}>
            <div className="hs-row" style={{ flexWrap: 'wrap' }}>
              <div className="hs-field" style={{ flex: 1, minWidth: 200 }}>
                <label className="hs-label">Full Name</label>
                <input className="hs-input" value={formName} onChange={(e) => setFormName(e.target.value)} required minLength={2} />
              </div>
              <div className="hs-field" style={{ flex: 1, minWidth: 200 }}>
                <label className="hs-label">Mobile Number</label>
                <input className="hs-input" value={formPhone} onChange={(e) => setFormPhone(e.target.value)} required placeholder="10-digit Indian mobile" />
              </div>
              <div className="hs-field" style={{ flex: 1, minWidth: 160 }}>
                <label className="hs-label">SHG Role</label>
                <select className="hs-select" value={formRole} onChange={(e) => setFormRole(e.target.value)}>
                  {SHG_ROLES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="hs-field">
              <label className="hs-label">Notes (optional)</label>
              <input className="hs-input" value={formNotes} onChange={(e) => setFormNotes(e.target.value)} />
            </div>
            <div className="hs-row">
              <button type="submit" className="hs-btn hs-btn-primary hs-btn-sm" disabled={submitting}>
                {submitting ? 'Saving...' : editingMember ? 'Update Member' : 'Add Member'}
              </button>
              <button
                type="button"
                className="hs-btn hs-btn-secondary hs-btn-sm"
                onClick={() => {
                  setShowAdd(false);
                  setEditingMember(null);
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {deactivateTarget && (
        <section className="hs-card" style={{ border: '2px solid #b42318', background: '#fef3f2' }} role="dialog" aria-label="Confirm member deactivation">
          <h2 className="hs-title" style={{ fontSize: '1.05rem', color: '#912018' }}>
            Deactivate Member: {deactivateTarget.name}
          </h2>
          <p style={{ fontSize: '0.88rem', color: '#52473a' }}>
            Deactivating preserves historical audit records while revoking active SHG membership privileges.
          </p>
          <div className="hs-field">
            <label className="hs-label">Deactivation Reason (required)</label>
            <input
              className="hs-input"
              placeholder="Enter reason for deactivation..."
              value={deactivateReason}
              onChange={(e) => setDeactivateReason(e.target.value)}
            />
          </div>
          <div className="hs-row">
            <button
              type="button"
              className="hs-btn hs-btn-danger hs-btn-sm"
              disabled={submitting || deactivateReason.trim().length < 3}
              onClick={() => void handleStatusChange(deactivateTarget, false, deactivateReason.trim())}
            >
              {submitting ? 'Updating...' : 'Confirm Deactivate'}
            </button>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setDeactivateTarget(null)}>
              Cancel
            </button>
          </div>
        </section>
      )}

      {activityView && (
        <section className="hs-card" style={{ borderLeft: '4px solid #266b46' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h2 className="hs-title" style={{ fontSize: '1.05rem', margin: 0 }}>
              Activity for {activityView.member.name} ({activityView.member.member_code})
            </h2>
            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setActivityView(null)}>
              Close
            </button>
          </div>
          {activityView.activity.length === 0 ? (
            <p style={{ fontSize: '0.88rem', color: '#52473a' }}>No recorded activity for this member yet.</p>
          ) : (
            activityView.activity.map((act, idx) => (
              <div key={String(act.id || idx)} style={{ padding: '8px 0', borderTop: '1px solid #ece3d2', fontSize: '0.88rem' }}>
                <strong>{String(act.action_type || act.action || 'ACTION')}</strong> — {String(act.target_label || '')}
                {Boolean(act.reason) && <div style={{ color: '#52473a' }}>Reason: {String(act.reason)}</div>}
                <small style={{ color: '#655848' }}>{act.timestamp ? new Date(String(act.timestamp)).toLocaleString() : ''}</small>
              </div>
            ))
          )}
        </section>
      )}

      <section className="hs-card">
        {loading ? (
          <>
            <div className="hs-skeleton" />
            <div className="hs-skeleton" />
          </>
        ) : members.length === 0 ? (
          <p style={{ fontSize: '0.9rem', color: '#52473a' }}>No SHG members found matching your filters.</p>
        ) : (
          <div className="hs-table-wrap">
            <table className="hs-table">
              <thead>
                <tr>
                  <th>Member ID</th>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>SHG Role</th>
                  <th>Joined</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={String(m.id)}>
                    <td>{m.member_code}</td>
                    <td><strong>{m.name}</strong></td>
                    <td>{m.phone}</td>
                    <td>{m.shg_role}</td>
                    <td>{m.joined_at || m.created_at ? new Date(String(m.joined_at || m.created_at)).toLocaleDateString() : '—'}</td>
                    <td>
                      <span className={`hs-badge ${m.status === 'ACTIVE' ? 'hs-badge-verified' : 'hs-badge-rejected'}`}>
                        {m.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void openMemberActivity(m)}>
                          <Activity size={13} /> Activity
                        </button>
                        {canManage && (
                          <>
                            <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => openEdit(m)}>
                              <Edit3 size={13} /> Edit
                            </button>
                            {m.status === 'ACTIVE' ? (
                              <button
                                type="button"
                                className="hs-btn hs-btn-danger hs-btn-sm"
                                onClick={() => {
                                  setDeactivateReason('');
                                  setDeactivateTarget(m);
                                }}
                              >
                                <UserMinus size={13} /> Deactivate
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="hs-btn hs-btn-primary hs-btn-sm"
                                onClick={() => void handleStatusChange(m, true, 'Reactivated by SHG coordinator')}
                              >
                                <UserCheck size={13} /> Reactivate
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
