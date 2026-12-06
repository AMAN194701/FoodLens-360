import { Link, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PageHeading } from './components/ui';
import { Home } from './pages/Home';
import { Scanner } from './pages/Scanner';
import { Basket, Coach, Comparison, Nutrition, Profile } from './pages/DemoPages';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="scanner" element={<Scanner key="food" />} />
        <Route path="comparison" element={<Comparison />} />
        <Route path="freshness" element={<Scanner key="freshness" freshnessOnly />} />
        <Route path="nutrition" element={<Nutrition />} />
        <Route path="basket" element={<Basket />} />
        <Route path="coach" element={<Coach />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<><PageHeading title="Page unavailable">This page could not be found.</PageHeading><Link className="button primary" to="/">Back to Home</Link></>} />
      </Route>
    </Routes>
  );
}
