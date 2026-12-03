import { useCallback, useEffect, useRef, useState } from 'react';
import { FastForward } from 'lucide-react';
import { HeroPanel } from '../components/HeroPanel';
import { SceneViewport } from '../components/SceneViewport';
import { TopHeader } from '../components/TopHeader';
import { TRANSLATIONS } from '../data/translations';
import { usePool } from '../hooks/usePool';
import { hasAuthToken, setPostAuthRedirect } from '../lib/onboardingApi';
import { navigate } from '../lib/router';
import type { Language, SceneController, VillageId } from '../types/scene';

interface LandingPageProps {
  lang?: Language;
  onLangChange?: (lang: Language) => void;
  onOpenPool?: (poolId?: number) => void;
}

const FALLBACK_FAMILIES_COUNT = 87;

export function LandingPage({
  lang: controlledLang,
  onLangChange,
  onOpenPool,
}: LandingPageProps = {}) {
  const [internalLang, setInternalLang] = useState<Language>('en');
  const lang = controlledLang ?? internalLang;
  const setLang = onLangChange ?? setInternalLang;

  const [activeVillage, setActiveVillage] = useState<VillageId>('chinnapura');
  const [introActive, setIntroActive] = useState(true);
  const [captionStage, setCaptionStage] = useState<0 | 1 | 2 | null>(null);
  const [panelHidden, setPanelHidden] = useState(false);
  const [villagesMenuOpen, setVillagesMenuOpen] = useState(false);

  const { pool, isLive } = usePool(1, 2500);
  const controllerRef = useRef<SceneController | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Live family count synced from backend pool #1, with safe fallback when offline
  const familiesCount = pool !== null ? pool.households : FALLBACK_FAMILIES_COUNT;

  const handleControllerReady = useCallback((ctrl: SceneController | null) => {
    controllerRef.current = ctrl;
  }, []);

  const handleSelectVillage = useCallback((id: VillageId) => {
    setActiveVillage(id);
    setPanelHidden(false);
    controllerRef.current?.focusVillage(id);
  }, []);

  const handleReplayIntro = useCallback(() => {
    setActiveVillage('chinnapura');
    setPanelHidden(false);
    controllerRef.current?.replayIntro();
  }, []);

  const handleSkipIntro = useCallback(() => {
    controllerRef.current?.skipIntro();
  }, []);

  const handleJoinPool = useCallback(() => {
    setVillagesMenuOpen(false);
    if (onOpenPool) {
      onOpenPool(1);
      return;
    }
    if (!hasAuthToken()) {
      setPostAuthRedirect('/pool/1');
      navigate('/login');
      return;
    }
    navigate('/pool/1');
  }, [onOpenPool]);

  const handleExploreVillages = useCallback(() => {
    setVillagesMenuOpen(true);
  }, []);

  const t = TRANSLATIONS[lang];
  const captionText =
    captionStage === 0
      ? t.kolarCaption
      : captionStage === 1
        ? t.chinnapuraCaption
        : captionStage === 2
          ? t.storeCaption
          : '';

  return (
    <div
      className={`landing-shell ${introActive ? 'intro-active' : ''} ${panelHidden ? 'panel-hidden' : ''}`}
    >
      <SceneViewport
        lang={lang}
        onControllerReady={handleControllerReady}
        onIntroStateChange={setIntroActive}
        onIntroCaption={setCaptionStage}
        onSelectVillage={handleSelectVillage}
      />

      <TopHeader
        lang={lang}
        onLangChange={setLang}
        activeVillage={activeVillage}
        onSelectVillage={handleSelectVillage}
        onReplayIntro={handleReplayIntro}
        onPoolAction={handleJoinPool}
        panelHidden={panelHidden}
        onTogglePanel={() => setPanelHidden((prev) => !prev)}
        villagesMenuOpen={villagesMenuOpen}
        onSetVillagesMenuOpen={setVillagesMenuOpen}
      />

      <HeroPanel
        lang={lang}
        activeVillage={activeVillage}
        familiesCount={familiesCount}
        livePool={pool}
        isPoolLive={isLive}
        showPoolNotice={false}
        onJoinPool={handleJoinPool}
        onExploreVillages={handleExploreVillages}
        onSelectVillage={handleSelectVillage}
      />

      <div
        className={`intro-caption ${captionStage !== null ? 'visible' : ''}`}
        aria-live="polite"
      >
        {captionText}
      </div>

      {introActive && (
        <button type="button" className="skip-btn" onClick={handleSkipIntro}>
          <span>{t.skipIntro}</span>
          <FastForward size={14} />
        </button>
      )}

      <div className="scene-hint">{t.hint}</div>
    </div>
  );
}
