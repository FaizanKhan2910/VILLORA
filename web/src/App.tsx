import { LandingPage } from './pages/LandingPage';

/**
 * Root application shell — intentionally minimal so additional routes/pages
 * (e.g., Village Pool, SHG Dashboard, Voice Order) can be mounted cleanly
 * alongside LandingPage without disturbing the 3D landing experience.
 */
export function App() {
  return <LandingPage />;
}

export default App;
