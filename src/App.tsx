import { informationPages } from './data/site-information';
import { SiteInformation } from './pages/SiteInformation';
import { Link, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PageHeading } from './components/ui';
import { Home } from './pages/Home';
import { Scanner } from './pages/Scanner';
import { Profile } from './pages/Profile';
import { ProfileProvider } from './features/profiles/ProfileProvider';
import { Basket, Coach, Comparison, Nutrition } from './pages/DemoPages';

export function App() {
  return (
    <ProfileProvider>
      <Routes>
        {informationPages.map((page) => <Route key={page.path} path={page.path} element={<SiteInformation key={page.path} page={page} />} />)}
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="scanner" element={<Scanner />} />
          <Route path="comparison" element={<Comparison />} />
          <Route path="nutrition" element={<Nutrition />} />
          <Route path="basket" element={<Basket />} />
          <Route path="coach" element={<Coach />} />
          <Route path="profile" element={<Profile />} />
          <Route path="*" element={<><PageHeading title="Page unavailable">This page could not be found.</PageHeading><Link className="button primary" to="/">Back to Home</Link></>} />
        </Route>
      </Routes>
    </ProfileProvider>
  );
}
