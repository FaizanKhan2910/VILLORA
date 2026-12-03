import { QrCode } from 'lucide-react';
import { GlassPanel } from './index';

export interface MemberIdCardProps {
  name: string;
  village: string;
  shgName: string;
  memberId: string;
  householdSize: number;
  acceptedDate: string;
}

export function MemberIdCard({
  name,
  village,
  shgName,
  memberId,
  householdSize,
  acceptedDate,
}: MemberIdCardProps) {
  return (
    <GlassPanel
      accent
      style={{
        background: 'linear-gradient(155deg, rgba(22, 68, 43, 0.9), rgba(16, 40, 27, 0.94))',
        border: '1.5px solid var(--gold)',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', letterSpacing: '0.1em', color: 'var(--gold)' }}>
          HALLI SANTHE · SHG MEMBER CARD
        </span>
        <QrCode size={22} color="#e6c27a" aria-label="Member QR placeholder" />
      </div>
      <div>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.3rem', fontWeight: 700 }}>
          {name}
        </div>
        <div style={{ fontSize: '0.84rem', color: 'var(--text-dim)' }}>
          {village} · {shgName}
        </div>
      </div>
      <div
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '1.08rem',
          fontWeight: 700,
          letterSpacing: '0.06em',
          color: 'var(--gold)',
        }}
      >
        {memberId}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-dim)' }}>
        <span>Household size: {householdSize}</span>
        <span>Accepted: {acceptedDate}</span>
      </div>
    </GlassPanel>
  );
}
