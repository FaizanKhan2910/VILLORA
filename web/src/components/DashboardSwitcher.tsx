import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogIn, LogOut, ShieldCheck, ShoppingBag, Sprout, Store } from 'lucide-react';
import { TRANSLATIONS } from '../data/translations';
import { getAuthUser, hasAuthToken, logoutSession, type UserSummary } from '../lib/onboardingApi';
import { navigate } from '../lib/router';
import '../styles/dashboard.css';
import type { Language } from '../types/scene';
import { Chip } from '../ui';

type DashboardTargetRole = 'member' | 'supplier' | 'farmer' | 'leader' | 'admin';

interface DashboardOption {
  role: DashboardTargetRole;
  path: string;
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

export function getUserRoleCategory(user: UserSummary | null): DashboardTargetRole {
  const upper = (user?.role ?? 'VILLAGER').toUpperCase();
  if (upper === 'ADMIN') return 'admin';
  if (upper === 'CAPTAIN' || upper === 'SHG' || upper === 'GRAM_SEVAK') return 'leader';
  if (upper === 'SUPPLIER' || Boolean(user?.supplier_id)) {
    if (user?.is_farmer === true) return 'farmer';
    return 'supplier';
  }
  return 'member';
}

export function getDashboardPathForUser(user: UserSummary | null): string {
  const cat = getUserRoleCategory(user);
  if (cat === 'admin') return '/admin';
  if (cat === 'farmer') return '/farmer';
  if (cat === 'supplier') return '/supplier';
  if (cat === 'leader') return '/verifier';
  return '/dashboard';
}

export function DashboardSwitcher({ lang, onNavigate }: DashboardSwitcherProps) {
  const t = TRANSLATIONS[lang];
  const [open, setOpen] = useState(false);
  const [, setAuthTick] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncAuth = () => setAuthTick((n) => n + 1);
    window.addEventListener('villora:auth-changed', syncAuth);
    window.addEventListener('storage', syncAuth);
    return () => {
      window.removeEventListener('villora:auth-changed', syncAuth);
      window.removeEventListener('storage', syncAuth);
    };
  }, []);

  const signedIn = hasAuthToken();
  const currentUser = signedIn ? getAuthUser() : null;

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
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!signedIn || !currentUser) {
    return (
      <button
        type="button"
        className="nav-item"
        data-testid="navbar-login-btn"
        onClick={() => go('/login')}
      >
        <LogIn size={15} aria-hidden="true" />
        <span>Register / Login</span>
      </button>
    );
  }

  const roleCategory = getUserRoleCategory(currentUser);
  const roleOptionMap: Record<DashboardTargetRole, DashboardOption> = {
    member: {
      role: 'member',
      path: '/dashboard',
      title: t.dashUserTitle,
      desc: t.dashUserDesc,
      chip: t.dashUserChip,
      color: '#5ce1a0',
      icon: ShoppingBag,
    },
    supplier: {
      role: 'supplier',
      path: '/supplier',
      title: t.dashSupplierTitle,
      desc: 'Catalogue, pricing & orders',
      chip: t.dashSupplierChip,
      color: '#f59e0b',
      icon: Store,
    },
    farmer: {
      role: 'farmer',
      path: '/farmer',
      title: 'Farmer Dashboard',
      desc: 'Produce listings & direct orders',
      chip: 'FARMER',
      color: '#16a34a',
      icon: Sprout,
    },
    leader: {
      role: 'leader',
      path: '/verifier',
      title: t.dashLeaderTitle,
      desc: t.dashLeaderDesc,
      chip: t.dashLeaderChip,
      color: '#38bdf8',
      icon: ShieldCheck,
    },
    admin: {
      role: 'admin',
      path: '/admin',
      title: 'Admin Console',
      desc: 'Platform oversight & governance',
      chip: 'ADMIN',
      color: '#10b981',
      icon: ShieldCheck,
    },
  };

  const activeOpt = roleOptionMap[roleCategory];
  const Icon = activeOpt.icon;

  const handleLogout = async () => {
    setOpen(false);
    await logoutSession();
    go('/login');
  };

  return (
    <div className="hs-switcher-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`nav-item hs-switcher-trigger ${open ? 'active' : ''}`}
        aria-expanded={open}
        aria-haspopup="menu"
        data-testid="dashboard-switcher-btn"
        onClick={() => setOpen((prev) => !prev)}
      >
        <Icon size={15} aria-hidden="true" />
        <span>{activeOpt.title}</span>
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
            aria-label={activeOpt.title}
            data-testid="dashboard-switcher-menu"
          >
            <button
              key={activeOpt.role}
              type="button"
              role="menuitem"
              className="hs-switcher-item focused"
              data-testid={`switcher-opt-${activeOpt.role}`}
              onClick={() => {
                setOpen(false);
                go(activeOpt.path);
              }}
            >
              <div className="hs-switcher-item-left">
                <span className="hs-switcher-icon" aria-hidden="true">
                  <Icon size={17} />
                </span>
                <div>
                  <span className="hs-switcher-title">{activeOpt.title}</span>
                  <span className="hs-switcher-desc">{activeOpt.desc}</span>
                </div>
              </div>
              <Chip label={activeOpt.chip} color={activeOpt.color} />
            </button>

            <button
              type="button"
              role="menuitem"
              className="hs-switcher-item"
              data-testid="switcher-logout-btn"
              onClick={() => void handleLogout()}
            >
              <div className="hs-switcher-item-left">
                <span className="hs-switcher-icon" aria-hidden="true">
                  <LogOut size={17} />
                </span>
                <div>
                  <span className="hs-switcher-title">Logout</span>
                  <span className="hs-switcher-desc">Signed in as {currentUser.name}</span>
                </div>
              </div>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
