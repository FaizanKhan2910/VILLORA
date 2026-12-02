import { useCallback, useEffect, useRef, useState } from 'react';
import { FastForward } from 'lucide-react';
import { HeroPanel } from '../components/HeroPanel';
import { SceneViewport } from '../components/SceneViewport';
import { TopHeader } from '../components/TopHeader';
import { TRANSLATIONS } from '../data/translations';
import type { Language, SceneController, VillageId } from '../types/scene';

export function LandingPage() {
  const [lang, setLang] = useState<Language>('en');
  const [activeVillage, setActiveVillage] = useState<VillageId>('chinnapura');
  const [introActive, setIntroActive] = useState(true);
  const [captionStage, setCaptionStage] = useState<0 | 1 | 2 | null>(null);
  const [panelHidden, setPanelHidden] = useState(false);
  const [villagesMenuOpen, setVillagesMenuOpen] = useState(false);
  const [familiesCount, setFamiliesCount] = useState(87);
  const [showPoolNotice, setShowPoolNotice] = useState(false);

  const controllerRef = useRef<SceneController | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Subtle live family count ticker for Chinnapura collective pool
  useEffect(() => {
    const timer = window.setInterval(() => {
      setFamiliesCount((prev) => (prev >= 149 ? 87 : prev + 1));
    }, 2200);
    return () => window.clearInterval(timer);
  }, []);

  const handleControllerReady = useCallback((ctrl: SceneController | null) => {
    controllerRef.current = ctrl;
  }, []);

  const handleSelectVillage = useCallback((id: VillageId) => {
    setActiveVillage(id);
    setPanelHidden(false);
    setShowPoolNotice(false);
    controllerRef.current?.focusVillage(id);
  }, []);

  const handleReplayIntro = useCallback(() => {
    setActiveVillage('chinnapura');
    setPanelHidden(false);
    setShowPoolNotice(false);
    controllerRef.current?.replayIntro();
  }, []);

  const handleSkipIntro = useCallback(() => {
    controllerRef.current?.skipIntro();
  }, []);

  const handleJoinPool = useCallback(() => {
    setActiveVillage('chinnapura');
    setPanelHidden(false);
    setShowPoolNotice(true);
    controllerRef.current?.focusVillage('chinnapura');
  }, []);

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
        showPoolNotice={showPoolNotice}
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
