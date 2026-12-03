import { useEffect, useState } from 'react';
import { LandingPage } from './pages/LandingPage';
import { PoolPage } from './pages/PoolPage';

function isPoolRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return (
    path === '/pool' ||
    path === '/design/pool' ||
    hash === '#/pool' ||
    params.get('view') === 'pool'
  );
}

/**
 * Root application shell — preserves LandingPage at `/` and mounts
 * the Pool Detail Design Prototype at `/pool` (or `#/pool`, `?view=pool`).
 */
export function App() {
  const [showPool, setShowPool] = useState<boolean>(isPoolRoute);

  useEffect(() => {
    const syncRoute = () => setShowPool(isPoolRoute());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  if (showPool) {
    return (
      <PoolPage
        onBack={() => {
          window.history.pushState({}, '', '/');
          setShowPool(false);
        }}
      />
    );
  }

  return <LandingPage />;
}

export default App;
