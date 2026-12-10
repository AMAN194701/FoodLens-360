import { AuthProvider, useAuth } from './features/cloud/AuthProvider';
import { AuthCallback, AuthPage } from './pages/AuthPages';
import { ComparisonProvider } from './features/comparison/ComparisonProvider';
import { Comparison } from './pages/Comparison';
import { informationPages } from './data/site-information';
import { SiteInformation } from './pages/SiteInformation';
import { Link, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PageHeading } from './components/ui';
import { Home } from './pages/Home';
import { Scanner } from './pages/Scanner';
import { Profile } from './pages/Profile';
import { ProfileProvider } from './features/profiles/ProfileProvider';
import { BasketProvider } from './features/basket/BasketProvider';
import { lazy, Suspense } from 'react';
import { DiaryProvider } from './features/nutrition/DiaryProvider';
import { CoachHandoff } from './features/coach/handoff';
const Coach = lazy(async () => ({ default: (await import('./pages/Coach')).Coach }));

const Nutrition=lazy(async()=>({default:(await import('./pages/Nutrition')).Nutrition}));
const Basket = lazy(async () => ({ default: (await import('./pages/Basket')).Basket }));

const Account = lazy(async () => ({ default: (await import('./pages/Account')).Account }));
const History = lazy(async () => ({ default: (await import('./pages/ScanHistory')).ScanHistory }));

export function App() {
  return <AuthProvider><Workspace /></AuthProvider>;
}
function Workspace() {
  const {owner,ready}=useAuth();
  if (!ready) return <p className="account-shell" role="status">Opening the FoodLens workspace…</p>;
  return (
    <ProfileProvider key={owner} owner={owner}>
      <ComparisonProvider owner={owner}>
        <BasketProvider owner={owner}>
          <DiaryProvider owner={owner}>
          <CoachHandoff>
          <Routes>
            {informationPages.map((page) => <Route key={page.path} path={page.path} element={<SiteInformation key={page.path} page={page} />} />)}
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="scanner" element={<Scanner />} />
              <Route path="comparison" element={<Comparison />} />
              <Route path="nutrition" element={<Suspense fallback={<p role="status">Loading nutrition diary…</p>}><Nutrition /></Suspense>} />
              <Route path="basket" element={<Suspense fallback={<p role="status">Loading basket…</p>}><Basket /></Suspense>} />
              <Route path="coach" element={<Suspense fallback={<p role="status">Opening Nutrition Coach…</p>}><Coach /></Suspense>} />
              <Route path="profile" element={<Profile />} />
              <Route path="signin" element={<AuthPage key="signin" mode="signin" />} />
              <Route path="create-account" element={<AuthPage key="create" mode="create" />} />
              <Route path="forgot-password" element={<AuthPage key="forgot" mode="forgot" />} />
              <Route path="reset-password" element={<AuthPage key="reset" mode="reset" />} />
              <Route path="auth/callback" element={<AuthCallback />} />
              <Route path="account" element={<Suspense fallback={<p role="status">Opening account…</p>}><Account /></Suspense>} />
              <Route path="history" element={<Suspense fallback={<p role="status">Loading history…</p>}><History /></Suspense>} />
              <Route path="*" element={<><PageHeading title="Page unavailable">This page could not be found.</PageHeading><Link className="button primary" to="/">Back to Home</Link></>} />
            </Route>
          </Routes>
          </CoachHandoff>
          </DiaryProvider>
        </BasketProvider>
      </ComparisonProvider>
    </ProfileProvider>
  );
}
