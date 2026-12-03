import { useCallback, useEffect, useState } from 'react';

const NAV_EVENT = 'villora:navigate';

export type RouteMatch =
  | { name: 'landing' }
  | { name: 'catalog' }
  | { name: 'product'; productKey: string }
  | { name: 'pool'; poolId: number }
  | { name: 'register'; mode: 'register' | 'login' }
  | { name: 'dashboard' }
  | { name: 'supplier' }
  | { name: 'farmer' }
  | { name: 'farmerMarket' }
  | { name: 'farmerProduce'; produceId: string }
  | { name: 'verifier' }
  | { name: 'admin' };

export function parseRoute(pathname: string): RouteMatch {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/register') {
    return { name: 'register', mode: 'register' };
  }
  if (clean === '/login') {
    return { name: 'register', mode: 'login' };
  }
  if (clean === '/dashboard' || clean === '/app') {
    return { name: 'dashboard' };
  }
  if (clean === '/supplier') {
    return { name: 'supplier' };
  }
  if (clean === '/farmer') {
    return { name: 'farmer' };
  }
  if (clean === '/farmers-market') {
    return { name: 'farmerMarket' };
  }
  const farmerProdMatch = /^\/farmers-market\/([^/]+)$/i.exec(clean);
  if (farmerProdMatch) {
    return { name: 'farmerProduce', produceId: decodeURIComponent(farmerProdMatch[1]) };
  }
  if (clean === '/verifier' || clean === '/leader') {
    return { name: 'verifier' };
  }
  if (clean === '/admin') {
    return { name: 'admin' };
  }
  if (clean === '/catalog') {
    return { name: 'catalog' };
  }
  const prodMatch = /^\/catalog\/([^/]+)$/i.exec(clean);
  if (prodMatch) {
    return { name: 'product', productKey: decodeURIComponent(prodMatch[1]) };
  }
  const poolMatch = /^\/pool\/(\d+)(?:\/live)?$/i.exec(clean);
  if (poolMatch) {
    const id = Number.parseInt(poolMatch[1], 10);
    if (Number.isFinite(id) && id > 0) {
      return { name: 'pool', poolId: id };
    }
  }
  if (clean === '/pool') {
    return { name: 'pool', poolId: 1 };
  }
  return { name: 'landing' };
}

export function navigate(to: string, replace = false): void {
  const target = to.startsWith('/') ? to : `/${to}`;
  const currentFull = `${window.location.pathname}${window.location.search}`;
  if (currentFull === target) {
    return;
  }
  if (replace) {
    window.history.replaceState({}, '', target);
  } else {
    window.history.pushState({}, '', target);
  }
  window.dispatchEvent(new CustomEvent(NAV_EVENT));
}

export function useRoute(): {
  pathname: string;
  route: RouteMatch;
  goTo: (to: string) => void;
} {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/');

  useEffect(() => {
    const sync = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', sync);
    window.addEventListener(NAV_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAV_EVENT, sync);
    };
  }, []);

  const goTo = useCallback((to: string) => {
    navigate(to);
  }, []);

  return {
    pathname,
    route: parseRoute(pathname),
    goTo,
  };
}
