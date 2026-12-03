import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LayoutGrid, ShieldCheck, ShoppingBag } from 'lucide-react';
import { TRANSLATIONS } from '../data/translations';
import { getAuthUser, hasAuthToken, logoutSession } from '../lib/onboardingApi';
import { navigate } from '../lib/router';
import '../styles/dashboard.css';
import type { Language } from '../types/scene';
import { Button, Chip, Modal } from '../ui';

type DashboardTargetRole = 'member' | 'leader';

interface DashboardOption {
  role: DashboardTargetRole;
  path: string;
  loginRole: string;
  title: string;
  desc: string;
  chip: string;
  color: string;
  icon: typeof ShoppingBag;
}

interface DashboardSwitcherProps {
  lang: Language;
  onNavigate?: (to: string) => void;
}

function normalizeUserRoleCategory(rawRole?: string): DashboardTargetRole {
  const upper = (rawRole ?? 'VILLAGER').toUpperCase();
  if (upper === 'CAPTAIN' || upper === 'ADMIN' || upper === 'GRAM_SEVAK') return 'leader';
  return 'member';
}

function roleLabel(role: DashboardTargetRole, lang: Language): string {
  const t = TRANSLATIONS[lang];
  if (role === 'leader') return t.dashLeaderChip;
  return t.dashUserChip;
}

export function DashboardSwitcher({ lang, onNavigate }: DashboardSwitcherProps) {
  const t = TRANSLATIONS[lang];
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(0);
  const [switchTarget, setSwitchTarget] = useState<DashboardOption | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const options: DashboardOption[] = [
    {
      role: 'member',
      path: '/app',
      loginRole: 'member',
      title: t.dashUserTitle,
      desc: t.dashUserDesc,
      chip: t.dashUserChip,
      color: '#5ce1a0',
      icon: ShoppingBag,
    },
    {
      role: 'leader',
      path: '/leader',
      loginRole: 'leader',
      title: t.dashLeaderTitle,
      desc: t.dashLeaderDesc,
      chip: t.dashLeaderChip,
      color: '#38bdf8',
      icon: ShieldCheck,
    },
  ];

  const go = (to: string) => {
    if (onNavigate) {
      onNavigate(to);
    } else {
      navigate(to);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((i) => (i + 1) % options.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((i) => (i - 1 + options.length) % options.length);
      } else if (e.key === 'Enter' && open) {
        const chosen = options[focusedIndex];
        if (chosen) {
          e.preventDefault();
          handleSelect(chosen);
        }
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, focusedIndex]);

  const handleSelect = (opt: DashboardOption) => {
    setOpen(false);
    const signedIn = hasAuthToken();
    if (!signedIn) {
      go(`/login?role=${opt.loginRole}`);
      return;
    }
    const currentUser = getAuthUser();
    const currentCategory = normalizeUserRoleCategory(currentUser?.role);
    if (currentCategory === opt.role) {
      go(opt.path);
      return;
    }
    setSwitchTarget(opt);
  };

  const handleConfirmSwitch = async () => {
    if (!switchTarget) return;
    const nextPath = `/login?role=${switchTarget.loginRole}`;
    setSwitchTarget(null);
    await logoutSession();
    go(nextPath);
  };

  const currentUser = getAuthUser();
  const currentRoleLabel = roleLabel(normalizeUserRoleCategory(currentUser?.role), lang);

  return (
    <div className="hs-switcher-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`nav-item hs-switcher-trigger ${open ? 'active' : ''}`}
        aria-expanded={open}
        aria-haspopup="menu"
        data-testid="dashboard-switcher-btn"
        onClick={() => {
          setFocusedIndex(0);
          setOpen((prev) => !prev);
        }}
      >
        <LayoutGrid size={15} aria-hidden="true" />
        <span>{t.navDashboards}</span>
        <ChevronDown
          size={14}
          style={{
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.2s ease',
          }}
        />
      </button>

      {open && (
        <>
          <div
            className="hs-switcher-backdrop-mobile"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            className="hs-switcher-menu"
            role="menu"
            aria-label={t.navDashboards}
            data-testid="dashboard-switcher-menu"
          >
            {options.map((opt, idx) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.role}
                  type="button"
                  role="menuitem"
                  className={`hs-switcher-item ${focusedIndex === idx ? 'focused' : ''}`}
                  data-testid={`switcher-opt-${opt.role}`}
                  onMouseEnter={() => setFocusedIndex(idx)}
                  onClick={() => handleSelect(opt)}
                >
                  <div className="hs-switcher-item-left">
                    <span className="hs-switcher-icon" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <div>
                      <span className="hs-switcher-title">{opt.title}</span>
                      <span className="hs-switcher-desc">{opt.desc}</span>
                    </div>
                  </div>
                  <Chip label={opt.chip} color={opt.color} />
                </button>
              );
            })}
          </div>
        </>
      )}

      <Modal
        open={Boolean(switchTarget)}
        title={t.switchAccountTitle}
        onClose={() => setSwitchTarget(null)}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setSwitchTarget(null)}>
              {t.switchAccountCancel}
            </Button>
            <Button
              variant="primary"
              size="sm"
              data-testid="confirm-switch-account-btn"
              onClick={() => void handleConfirmSwitch()}
            >
              {t.switchAccountConfirm}
            </Button>
          </>
        }
      >
        {switchTarget &&
          t.switchAccountBody
            .replace('{current}', currentRoleLabel)
            .replace('{target}', switchTarget.chip)}
      </Modal>
    </div>
  );
}
