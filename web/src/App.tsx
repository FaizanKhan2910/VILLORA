import { useEffect, useState } from 'react';
import {
  fetchRegistrationStatus,
  getAuthUser,
  hasAuthToken,
  setPostAuthRedirect,
} from './lib/onboardingApi';
import { getDashboardPathForUser, getUserRoleCategory } from './components/DashboardSwitcher';
import { navigate, useRoute } from './lib/router';
import type { AppLanguage } from './data/i18n';
import { CatalogPage } from './pages/CatalogPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { FarmerDashboardPage } from './pages/FarmerDashboardPage';
import { FarmerMarketplacePage } from './pages/FarmerMarketplacePage';
import { FarmerProduceDetailPage } from './pages/FarmerProduceDetailPage';
import { LandingPage } from './pages/LandingPage';
import { BabajiAssistant } from './components/babaji/BabajiAssistant';
import { PoolPage } from './pages/PoolPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { RegisterPage } from './pages/RegisterPage';
import { SupplierDashboardPage } from './pages/SupplierDashboardPage';
import { VerifierDashboardPage } from './pages/VerifierDashboardPage';
import { VillagerDashboardPage } from './pages/VillagerDashboardPage';
import type { Language } from './types/scene';

const APP_LANG_STORAGE_KEY = 'villora_app_lang';
const SCENE_LANG_STORAGE_KEY = 'villora_lang';
const VALID_APP_LANGS: AppLanguage[] = ['kn', 'te', 'hi', 'en'];

function readStoredAppLang(): AppLanguage {
  if (typeof window === 'undefined') return 'kn';
  try {
    const stored = window.localStorage.getItem(APP_LANG_STORAGE_KEY);
    if (stored && VALID_APP_LANGS.includes(stored as AppLanguage)) {
      return stored as AppLanguage;
    }
  } catch {
    // ignore storage errors
  }
  return 'kn';
}

function readStoredSceneLang(): Language {
  if (typeof window === 'undefined') return 'en';
  try {
    const stored = window.localStorage.getItem(SCENE_LANG_STORAGE_KEY);
    if (stored === 'en' || stored === 'kn') {
      return stored;
    }
    const appStored = window.localStorage.getItem(APP_LANG_STORAGE_KEY);
    if (appStored === 'en' || appStored === 'kn') {
      return appStored;
    }
  } catch {
    // ignore storage errors
  }
  return 'en';
}

function writeStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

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
  const [lang, setLang] = useState<Language>(readStoredSceneLang);
  const [appLang, setAppLang] = useState<AppLanguage>(readStoredAppLang);
  const [legacyPool, setLegacyPool] = useState<boolean>(isLegacyPoolUrl);
  const authenticated = hasAuthToken();

  const isProtectedRoute =
    route.name === 'pool' ||
    legacyPool ||
    route.name === 'catalog' ||
    route.name === 'product' ||
    route.name === 'farmerMarket' ||
    route.name === 'farmerProduce' ||
    route.name === 'dashboard' ||
    route.name === 'supplier' ||
    route.name === 'farmer' ||
    route.name === 'verifier' ||
    route.name === 'admin';

  const handleAppLangChange = (next: AppLanguage) => {
    setAppLang(next);
    writeStorage(APP_LANG_STORAGE_KEY, next);
    if (next === 'kn' || next === 'en') {
      setLang(next);
      writeStorage(SCENE_LANG_STORAGE_KEY, next);
    }
  };

  const handleSceneLangChange = (next: Language) => {
    setLang(next);
    writeStorage(SCENE_LANG_STORAGE_KEY, next);
    setAppLang(next);
    writeStorage(APP_LANG_STORAGE_KEY, next);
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
      return;
    }
    if (authenticated) {
      const user = getAuthUser();
      if (user) {
        const roleCat = getUserRoleCategory(user);
        const homeDash = getDashboardPathForUser(user);
        if (route.name === 'supplier' && roleCat !== 'supplier') {
          navigate(homeDash, true);
        } else if (route.name === 'farmer' && roleCat !== 'farmer') {
          navigate(homeDash, true);
        } else if (route.name === 'verifier' && roleCat !== 'leader' && roleCat !== 'admin') {
          navigate(homeDash, true);
        } else if (route.name === 'admin' && roleCat !== 'admin') {
          navigate(homeDash, true);
        } else if (route.name === 'dashboard' && roleCat !== 'member') {
          navigate(homeDash, true);
        }
      }
    }
  }, [authenticated, isProtectedRoute, legacyPool, pathname, route.name]);

  const authUser = getAuthUser();
  const currentProductContext =
    route.name === 'product'
      ? {
          name_en: route.productKey.replace(/[_-]+/g, ' '),
        }
      : null;

  let pageContent: React.ReactNode;

  if (isProtectedRoute && !authenticated) {
    pageContent = (
      <RegisterPage
        initialMode="login"
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  } else if (route.name === 'register') {
    pageContent = (
      <RegisterPage
        initialMode={route.mode}
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  } else if (route.name === 'dashboard') {
    const currentUser = getAuthUser();
    const roleCat = getUserRoleCategory(currentUser);
    if (roleCat === 'farmer') {
      pageContent = (
        <FarmerDashboardPage
          lang={appLang}
          onLangChange={handleAppLangChange}
          onNavigate={goTo}
        />
      );
    } else if (roleCat === 'supplier') {
      pageContent = (
        <SupplierDashboardPage
          lang={appLang}
          onLangChange={handleAppLangChange}
          onNavigate={goTo}
        />
      );
    } else if (roleCat === 'admin') {
      pageContent = <AdminDashboardPage onNavigate={goTo} />;
    } else if (roleCat === 'leader') {
      pageContent = <VerifierDashboardPage lang={appLang} onNavigate={goTo} />;
    } else {
      pageContent = (
        <VillagerDashboardPage
          lang={appLang}
          onLangChange={handleAppLangChange}
          onNavigate={goTo}
        />
      );
    }
  } else if (route.name === 'farmer') {
    const currentUser = getAuthUser();
    const roleCat = getUserRoleCategory(currentUser);
    if (currentUser && roleCat !== 'farmer') {
      if (roleCat === 'supplier') {
        pageContent = (
          <SupplierDashboardPage
            lang={appLang}
            onLangChange={handleAppLangChange}
            onNavigate={goTo}
          />
        );
      } else if (roleCat === 'leader') {
        pageContent = <VerifierDashboardPage lang={appLang} onNavigate={goTo} />;
      } else if (roleCat === 'admin') {
        pageContent = <AdminDashboardPage onNavigate={goTo} />;
      } else {
        pageContent = (
          <VillagerDashboardPage
            lang={appLang}
            onLangChange={handleAppLangChange}
            onNavigate={goTo}
          />
        );
      }
    } else {
      pageContent = (
        <FarmerDashboardPage
          lang={appLang}
          onLangChange={handleAppLangChange}
          onNavigate={goTo}
        />
      );
    }
  } else if (route.name === 'supplier') {
    const currentUser = getAuthUser();
    const roleCat = getUserRoleCategory(currentUser);
    if (currentUser && roleCat === 'farmer') {
      pageContent = (
        <FarmerDashboardPage
          lang={appLang}
          onLangChange={handleAppLangChange}
          onNavigate={goTo}
        />
      );
    } else if (currentUser && roleCat === 'leader') {
      pageContent = <VerifierDashboardPage lang={appLang} onNavigate={goTo} />;
    } else if (currentUser && roleCat === 'member') {
      pageContent = (
        <VillagerDashboardPage
          lang={appLang}
          onLangChange={handleAppLangChange}
          onNavigate={goTo}
        />
      );
    } else {
      pageContent = (
        <SupplierDashboardPage
          lang={appLang}
          onLangChange={handleAppLangChange}
          onNavigate={goTo}
        />
      );
    }
  } else if (route.name === 'admin') {
    const currentUser = getAuthUser();
    const roleCat = getUserRoleCategory(currentUser);
    if (currentUser && roleCat !== 'admin') {
      if (roleCat === 'farmer') {
        pageContent = (
          <FarmerDashboardPage
            lang={appLang}
            onLangChange={handleAppLangChange}
            onNavigate={goTo}
          />
        );
      } else if (roleCat === 'supplier') {
        pageContent = (
          <SupplierDashboardPage
            lang={appLang}
            onLangChange={handleAppLangChange}
            onNavigate={goTo}
          />
        );
      } else if (roleCat === 'leader') {
        pageContent = <VerifierDashboardPage lang={appLang} onNavigate={goTo} />;
      } else {
        pageContent = (
          <VillagerDashboardPage
            lang={appLang}
            onLangChange={handleAppLangChange}
            onNavigate={goTo}
          />
        );
      }
    } else {
      pageContent = <AdminDashboardPage onNavigate={goTo} />;
    }
  } else if (route.name === 'catalog') {
    pageContent = (
      <CatalogPage
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  } else if (route.name === 'farmerMarket') {
    pageContent = (
      <FarmerMarketplacePage
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  } else if (route.name === 'farmerProduce') {
    pageContent = (
      <FarmerProduceDetailPage
        produceId={route.produceId}
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  } else if (route.name === 'product') {
    pageContent = (
      <ProductDetailPage
        productKey={route.productKey}
        lang={appLang}
        onLangChange={handleAppLangChange}
        onNavigate={goTo}
      />
    );
  } else if (route.name === 'verifier') {
    pageContent = <VerifierDashboardPage lang={appLang} onNavigate={goTo} />;
  } else if (route.name === 'pool' || legacyPool) {
    pageContent = (
      <PoolPage
        poolId={route.name === 'pool' ? route.poolId : 1}
        lang={lang}
        onLangChange={handleSceneLangChange}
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
  } else {
    pageContent = (
      <LandingPage
        lang={lang}
        onLangChange={handleSceneLangChange}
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

  return (
    <>
      {pageContent}
      <BabajiAssistant
        appLang={appLang}
        routeName={route.name}
        villageName={authUser?.village_name ?? 'Chinnapura'}
        currentProduct={currentProductContext}
        isAuthenticated={authenticated}
        onNavigate={goTo}
      />
    </>
  );
}

export default App;
