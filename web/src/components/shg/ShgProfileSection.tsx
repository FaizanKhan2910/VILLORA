import { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Edit3, Lock, MapPin, Phone, Save, Users } from 'lucide-react';
import { fetchShgProfile, updateShgProfile, type ShgProfile } from '../../lib/onboardingApi';

interface ShgProfileSectionProps {
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
  onNavigateMembers: () => void;
}

export function ShgProfileSection({ onSuccess, onError, onNavigateMembers }: ShgProfileSectionProps) {
  const [profile, setProfile] = useState<ShgProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [gramPanchayat, setGramPanchayat] = useState('');
  const [coordinatorName, setCoordinatorName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [meetingSchedule, setMeetingSchedule] = useState('');
  const [description, setDescription] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const p = await fetchShgProfile();
      setProfile(p);
      setName(p.name || '');
      setGramPanchayat(p.gram_panchayat || '');
      setCoordinatorName(p.coordinator_name || '');
      setContactNumber(p.contact_number || '');
      setMeetingSchedule(p.meeting_schedule || '');
      setDescription(p.description || '');
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Failed to load SHG profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateShgProfile({
        name,
        gram_panchayat: gramPanchayat,
        coordinator_name: coordinatorName,
        contact_number: contactNumber,
        meeting_schedule: meetingSchedule,
        description,
      });
      setProfile(updated);
      setEditing(false);
      onSuccess('SHG profile updated and logged.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update SHG profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="hs-card" aria-label="Loading SHG profile">
        <div className="hs-skeleton" style={{ width: '45%', height: 24 }} />
        <div className="hs-skeleton" style={{ width: '80%' }} />
        <div className="hs-skeleton" style={{ width: '65%' }} />
      </section>
    );
  }

  if (!profile) {
    return (
      <section className="hs-card">
        <p>SHG profile could not be loaded.</p>
        <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => void load()}>
          Retry
        </button>
      </section>
    );
  }

  return (
    <div>
      <section className="hs-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Building2 size={18} color="#266b46" />
              <span style={{ fontSize: '0.85rem', color: '#52473a', fontWeight: 600 }}>
                Registration ID: {profile.shg_code}
              </span>
            </div>
            <h1 className="hs-title" style={{ margin: 0 }}>{profile.name}</h1>
            <div style={{ fontSize: '0.9rem', color: '#52473a', marginTop: 4 }}>
              <MapPin size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {profile.village_name} • {profile.gram_panchayat || '—'} • {profile.district || 'Kolar'} District
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="hs-badge hs-badge-verified">
              <CheckCircle2 size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {profile.verification_status}
            </span>
            {profile.can_edit_profile && !editing && (
              <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setEditing(true)}>
                <Edit3 size={14} /> Edit Profile
              </button>
            )}
          </div>
        </div>

        <div className="hs-price-row" style={{ marginTop: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
          <div>
            <span className="hs-stat-label">Coordinator</span>
            <span className="hs-stat-val" style={{ fontSize: '0.95rem' }}>{profile.coordinator_name || '—'}</span>
          </div>
          <div>
            <span className="hs-stat-label">Contact Number</span>
            <span className="hs-stat-val" style={{ fontSize: '0.95rem' }}>
              <Phone size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {profile.contact_number || '—'}
            </span>
          </div>
          <div>
            <span className="hs-stat-label">Associated Members</span>
            <span className="hs-stat-val" style={{ fontSize: '0.95rem' }}>
              <Users size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {profile.associated_members_count} active
            </span>
          </div>
          <div>
            <span className="hs-stat-label">Registration Date</span>
            <span className="hs-stat-val" style={{ fontSize: '0.95rem' }}>
              {profile.registration_date ? new Date(profile.registration_date).toLocaleDateString() : 'Seeded / Active'}
            </span>
          </div>
        </div>

        {!editing ? (
          <div style={{ marginTop: 14, fontSize: '0.92rem', color: '#382f25', lineHeight: 1.7 }}>
            <div><strong>Gram Panchayat:</strong> {profile.gram_panchayat || '—'}</div>
            <div><strong>Meeting Schedule:</strong> {profile.meeting_schedule || '—'}</div>
            <div><strong>About SHG:</strong> {profile.description || '—'}</div>
            <div style={{ marginTop: 8, fontSize: '0.82rem', color: '#655848' }}>
              <Lock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Registration ID ({profile.shg_code}), Village, District, and Verification Status are locked and require administrative approval to change.
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} style={{ marginTop: 16, borderTop: '1px solid #ece3d2', paddingTop: 14 }}>
            <h2 className="hs-title" style={{ fontSize: '1.05rem', marginBottom: 10 }}>Edit Permitted SHG Details</h2>
            <div className="hs-row" style={{ flexWrap: 'wrap' }}>
              <div className="hs-field" style={{ flex: 1, minWidth: 220 }}>
                <label className="hs-label">SHG Name</label>
                <input className="hs-input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
              </div>
              <div className="hs-field" style={{ flex: 1, minWidth: 220 }}>
                <label className="hs-label">Gram Panchayat</label>
                <input className="hs-input" value={gramPanchayat} onChange={(e) => setGramPanchayat(e.target.value)} />
              </div>
            </div>
            <div className="hs-row" style={{ flexWrap: 'wrap' }}>
              <div className="hs-field" style={{ flex: 1, minWidth: 220 }}>
                <label className="hs-label">Coordinator Name</label>
                <input className="hs-input" value={coordinatorName} onChange={(e) => setCoordinatorName(e.target.value)} required minLength={2} />
              </div>
              <div className="hs-field" style={{ flex: 1, minWidth: 220 }}>
                <label className="hs-label">Contact Number</label>
                <input className="hs-input" value={contactNumber} onChange={(e) => setContactNumber(e.target.value)} placeholder="+91..." />
              </div>
            </div>
            <div className="hs-field">
              <label className="hs-label">Meeting Schedule</label>
              <input className="hs-input" value={meetingSchedule} onChange={(e) => setMeetingSchedule(e.target.value)} />
            </div>
            <div className="hs-field">
              <label className="hs-label">Description</label>
              <textarea rows={2} className="hs-textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="hs-row">
              <button type="submit" className="hs-btn hs-btn-primary hs-btn-sm" disabled={saving}>
                <Save size={15} /> {saving ? 'Saving...' : 'Save Changes'}
              </button>
              <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="hs-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2 className="hs-title" style={{ fontSize: '1.05rem', margin: 0 }}>Associated SHG Members</h2>
          <button type="button" className="hs-btn hs-btn-secondary hs-btn-sm" onClick={onNavigateMembers}>
            Manage All Members
          </button>
        </div>
        {profile.members_summary.length === 0 ? (
          <p style={{ fontSize: '0.9rem', color: '#52473a' }}>No active SHG members recorded yet.</p>
        ) : (
          <div className="hs-table-wrap">
            <table className="hs-table">
              <thead>
                <tr>
                  <th>Member ID</th>
                  <th>Name</th>
                  <th>Role</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {profile.members_summary.map((m) => (
                  <tr key={String(m.id)}>
                    <td>{m.member_code || '—'}</td>
                    <td><strong>{m.name}</strong></td>
                    <td>{m.shg_role}</td>
                    <td><span className="hs-badge hs-badge-verified">{m.status}</span></td>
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
