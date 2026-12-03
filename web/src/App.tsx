import { useEffect, useState } from 'react';
import { useRoute } from './lib/router';
import { LandingPage } from './pages/LandingPage';
import { PoolPage } from './pages/PoolPage';
import type { Language } from './types/scene';

/**
 * Root application shell mounting the 3D Kolar Landing experience (`/`)
 * alongside the live collective Village Pool screen (`/pool/:id`).
 */
export function App() {
  const { route, goTo } = useRoute();
  const [lang, setLang] = useState<Language>('en');

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  if (route.name === 'pool') {
    return (
      <PoolPage
        poolId={route.poolId}
        lang={lang}
        onLangChange={setLang}
        onBackHome={() => goTo('/')}
      />
    );
  }

  return (
    <LandingPage
      lang={lang}
      onLangChange={setLang}
      onOpenPool={(poolId = 1) => goTo(`/pool/${poolId}`)}
    />
  );
}

export default App;
