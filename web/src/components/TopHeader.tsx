import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Compass,
  Eye,
  EyeOff,
  Globe,
  MapPin,
  RotateCcw,
  Users,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { TRANSLATIONS } from '../data/translations';
import { VILLAGES } from '../data/villages';
import type { Language, VillageId } from '../types/scene';
import { DashboardSwitcher } from './DashboardSwitcher';
import { TopWalletPill } from './wallet/TopWalletPill';

interface TopHeaderProps {
  lang: Language;
  onLangChange: (lang: Language) => void;
  activeVillage: VillageId;
  onSelectVillage: (id: VillageId) => void;
  onReplayIntro: () => void;
  onPoolAction: () => void;
  panelHidden: boolean;
  onTogglePanel: () => void;
  villagesMenuOpen: boolean;
  onSetVillagesMenuOpen: (open: boolean) => void;
}

export function TopHeader({
  lang,
  onLangChange,
  activeVillage,
  onSelectVillage,
  onReplayIntro,
  onPoolAction,
  panelHidden,
  onTogglePanel,
  villagesMenuOpen,
  onSetVillagesMenuOpen,
}: TopHeaderProps) {
  const t = TRANSLATIONS[lang];
  const dropdownRef = useRef<HTMLDivElement>(null);
  const langMenuRef = useRef<HTMLDivElement>(null);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [langMenuOpen]);

  useEffect(() => {
    if (!villagesMenuOpen) {
      setFocusedIndex(-1);
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        onSetVillagesMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSetVillagesMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [villagesMenuOpen, onSetVillagesMenuOpen]);

  return (
    <header className="top-header" role="banner">
      <button
        type="button"
        className="brand-btn"
        onClick={() => {
          onSelectVillage('chinnapura');
          onSetVillagesMenuOpen(false);
        }}
        aria-label="Halli Santhe Home"
      >
        <span className="brand-emblem" aria-hidden="true">
          <BrandLogo size={34} />
        </span>
        <span className="brand-text">
          <span className="brand-title">Halli Santhe</span>
          <span className="brand-sub">{t.brandSub}</span>
        </span>
      </button>

      <nav className="header-nav" aria-label="Primary navigation">
        <button
          type="button"
          className={`nav-item nav-hide-sm ${activeVillage === 'chinnapura' ? 'active' : ''}`}
          onClick={() => {
            onSelectVillage('chinnapura');
            onSetVillagesMenuOpen(false);
          }}
        >
          <Compass size={15} />
          <span>{t.navOverview}</span>
        </button>

        <div className="villages-menu-wrap" ref={dropdownRef}>
          <button
            type="button"
            className={`nav-item ${villagesMenuOpen || activeVillage !== 'chinnapura' ? 'active' : ''}`}
            aria-expanded={villagesMenuOpen}
            aria-haspopup="listbox"
            onClick={() => onSetVillagesMenuOpen(!villagesMenuOpen)}
          >
            <MapPin size={15} />
            <span>{t.navVillages}</span>
            <ChevronDown
              size={14}
              style={{
                transform: villagesMenuOpen ? 'rotate(180deg)' : 'none',
                transition: 'transform 0.2s ease',
              }}
            />
          </button>

          {villagesMenuOpen && (
            <div className="villages-dropdown" role="listbox" aria-label={t.navVillages}>
              {VILLAGES.map((v, idx) => {
                const selected = v.id === activeVillage;
                return (
                  <button
                    key={v.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`village-option ${selected ? 'selected' : ''}`}
                    style={
                      focusedIndex === idx
                        ? { outline: '1px solid rgba(245, 185, 66, 0.6)' }
                        : undefined
                    }
                    onMouseEnter={() => setFocusedIndex(idx)}
                    onClick={() => {
                      onSelectVillage(v.id);
                      onSetVillagesMenuOpen(false);
                    }}
                  >
                    <span
                      className="village-dot"
                      style={{ background: v.accent, color: v.accent }}
                    />
                    <span className="village-opt-meta">
                      <span className="village-opt-row">
                        <span className="village-opt-name">{v.name[lang]}</span>
                        <span className="village-opt-dist">{v.distanceLabel[lang]}</span>
                      </span>
                      <span className="village-opt-landmark">
                        {v.taluk[lang]} · {v.landmarkTitle[lang]}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          className="nav-item"
          onClick={onPoolAction}
        >
          <Users size={15} />
          <span>{t.navPool}</span>
        </button>

        <DashboardSwitcher lang={lang} />

        <button
          type="button"
          className="nav-item nav-hide-sm"
          onClick={() => {
            onSetVillagesMenuOpen(false);
            onReplayIntro();
          }}
        >
          <RotateCcw size={14} />
          <span>{t.navReplay}</span>
        </button>
      </nav>

      <div className="header-actions">
        <TopWalletPill variant="dark" />

        <div className="lang-dropdown-wrap" ref={langMenuRef}>
          <button
            type="button"
            className="lang-dropdown-btn"
            aria-expanded={langMenuOpen}
            aria-haspopup="listbox"
            aria-label="Select Language"
            onClick={() => setLangMenuOpen((prev) => !prev)}
          >
            <Globe size={14} />
            <span>{lang === 'kn' ? 'ಕನ್ನಡ' : 'English'}</span>
            <ChevronDown
              size={13}
              style={{
                transform: langMenuOpen ? 'rotate(180deg)' : 'none',
                transition: 'transform 0.2s ease',
              }}
            />
          </button>

          {langMenuOpen && (
            <div className="lang-dropdown-menu" role="listbox" aria-label="Language options">
              {(
                [
                  { code: 'en', label: 'English' },
                  { code: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  role="option"
                  aria-selected={lang === opt.code}
                  className={`lang-dropdown-item ${lang === opt.code ? 'active' : ''}`}
                  onClick={() => {
                    onLangChange(opt.code);
                    setLangMenuOpen(false);
                  }}
                >
                  <span>{opt.label}</span>
                  {lang === opt.code && <span className="lang-check-dot" />}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          className={`icon-btn ${panelHidden ? 'active' : ''}`}
          aria-label={panelHidden ? t.showPanel : t.hidePanel}
          title={panelHidden ? t.showPanel : t.hidePanel}
          onClick={onTogglePanel}
        >
          {panelHidden ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </header>
  );
}
