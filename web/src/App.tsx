import { useEffect, useState } from 'react';
import {
  fetchRegistrationStatus,
  getAuthUser,
  hasAuthToken,
  setPostAuthRedirect,
} from './lib/onboardingApi';
import { navigate, useRoute } from './lib/router';
import type { AppLanguage } from './data/i18n';
import { CatalogPage } from './pages/CatalogPage';
import { LandingPage } from './pages/LandingPage';
import { PoolPage } from './pages/PoolPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { RegisterPage } from './pages/RegisterPage';
import { VerifierDashboardPage } from './pages/VerifierDashboardPage';
import { VillagerDashboardPage } from './pages/VillagerDashboardPage';
import type { Language } from './types/scene';

function isLegacyPoolUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return path === '/design/pool' || hash === '#/pool' || params.get('view') === 'pool';
}

/**
 * Root application shell mounting the 3D Kolar Landing experience (`/`)
 * alongside the Community Pool screen (`/pool` and `/pool/:id`).
 */
export function App() {
  const { pathname, route, goTo } = useRoute();
  const [lang, setLang] = useState<Language>('en');
  const [appLang, setAppLang] = useState<AppLanguage>('kn');
  const [legacyPool, setLegacyPool] = useState<boolean>(isLegacyPoolUrl);
  const authenticated = hasAuthToken();

  const isProtectedRoute =
    route.name === 'pool' ||
    legacyPool ||
    route.name === 'catalog' ||
    route.name === 'product' ||
    route.name === 'dashboard' ||
    route.name === 'verifier';

  const handleAppLangChange = (next: AppLanguage) => {
    setAppLang(next);
    if (next === 'kn' || next === 'en') {
      setLang(next);
    }
  };

  useEffect(() => {
    document.documentElement.lang =
      route.name === 'register' ||
      route.name === 'dashboard' ||
      route.name === 'verifier' ||
      route.name === 'catalog' ||
      route.name === 'product'
        ? appLang
        : lang;
  }, [appLang, lang, route.name]);

  useEffect(() => {
    const syncLegacy = () => setLegacyPool(isLegacyPoolUrl());
    window.addEventListener('popstate', syncLegacy);
    window.addEventListener('hashchange', syncLegacy);
    return () => {
      window.removeEventListener('popstate', syncLegacy);
      window.removeEventListener('hashchange', syncLegacy);
    };
  }, []);

  useEffect(() => {
    if (authenticated && !getAuthUser()) {
      fetchRegistrationStatus().catch(() => {
        // ignore if offline or expired
      });
    }
  }, [authenticated, pathname]);

  useEffect(() => {
    if (isProtectedRoute && !authenticated) {
      setPostAuthRedirect(legacyPool ? '/pool/1' : pathname);
      setLegacyPool(false);
      navigate('/login', true);
    }
  }, [authenticated, isProtectedRoute, legacyPool, pathname]);

  if (isProtectedRoute && !authenticated) {
    return (
      <RegisterPage
        initialMode="login"
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  }

  if (route.name === 'register') {
    return (
      <RegisterPage
        initialMode={route.mode}
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  }

  if (route.name === 'dashboard') {
    return (
      <VillagerDashboardPage
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  }

  if (route.name === 'catalog') {
    return (
      <CatalogPage
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  }

  if (route.name === 'product') {
    return (
      <ProductDetailPage
        productKey={route.productKey}
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  }

  if (route.name === 'verifier') {
    return <VerifierDashboardPage lang={appLang} onNavigate={goTo} />;
  }

  if (route.name === 'pool' || legacyPool) {
    return (
      <PoolPage
        poolId={route.name === 'pool' ? route.poolId : 1}
        lang={lang}
        onLangChange={setLang}
        onNavigate={goTo}
        onBack={() => {
          setLegacyPool(false);
          if (window.history.length > 1) {
            window.history.back();
          } else {
            goTo('/catalog');
          }
        }}
      />
    );
  }

  return (
    <LandingPage
      lang={lang}
      onLangChange={setLang}
      onOpenPool={(poolId = 1) => {
        const target = `/pool/${poolId}`;
        if (!hasAuthToken()) {
          setPostAuthRedirect(target);
          goTo('/login');
          return;
        }
        goTo(target);
      }}
    />
  );
}

export default App;
