import { informationPages } from '../data/site-information';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, Leaf, Menu, PanelLeftClose, PanelLeftOpen, ScanLine, X } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { navigation } from '../data/navigation';
import { Select } from './Select';
import { resolveTheme, savedPreference, savePreference, themes } from './appearance';
import type { Theme } from './appearance';
import { ProfileAvatar } from '../features/profiles/ProfileAvatar';
import { useProfiles } from '../features/profiles/ProfileProvider';

export function Layout() {
  const location = useLocation();
  const { store } = useProfiles();
  const profile = store.profiles.find(({ id }) => id === store.activeId);
  const [collapsed, setCollapsed] = useState(() => savedPreference('foodlens.sidebar') === 'collapsed');
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = savedPreference('foodlens.theme');
    return themes.find((value) => value === saved) ?? 'system';
  });
  useLayoutEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { document.documentElement.dataset.theme = resolveTheme(theme, system.matches); };
    apply();
    system.addEventListener('change', apply);
    savePreference('foodlens.theme', theme);
    return () => system.removeEventListener('change', apply);
  }, [theme]);
  const current = navigation.find((item) => item.to === location.pathname)?.label
    ?? informationPages.find(({ path }) => path === location.pathname)?.title ?? 'Page unavailable';
  const [menuOpen, setMenuOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef(location.pathname);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.title = location.pathname === '/' ? 'FoodLens 360' : `${current} | FoodLens 360`;
    if (previousPath.current !== location.pathname) {
      previousPath.current = location.pathname;
      mainRef.current?.focus({ preventScroll: true });
      mainRef.current?.scrollTo(0, 0);
    }
  }, [current, location.pathname]);

  return (
    <div className="app-shell" data-collapsed={collapsed} data-menu-open={menuOpen}>
      <a className="skip-link" href="#main">Skip to content</a>
      <aside className="sidebar">
        <div className="sidebar-head">
          <Link className="brand" to="/" aria-label="FoodLens 360 home" onClick={() => setMenuOpen(false)}>
            <span className="brand-mark"><Leaf size={22} aria-hidden="true" /></span>
            <span className="brand-label">FoodLens <span className="brand-number">360</span></span>
          </Link>

        </div>
        <nav id="site-navigation" aria-label="Main navigation" className={`navigation ${menuOpen ? 'is-open' : ''}`} onKeyDown={(event) => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            menuButton.current?.focus();
          }
        }}>
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end aria-label={label} onClick={() => setMenuOpen(false)}>
              <Icon size={19} aria-hidden="true" /><span className="nav-label">{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <Link to="/scanner" className="button primary" aria-label="New scan"><ScanLine size={18} aria-hidden="true" /><span className="nav-label">New scan</span></Link>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-start">          <button ref={menuButton} className="menu-toggle icon-button" type="button" aria-expanded={menuOpen} aria-controls="site-navigation" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
          <button className="icon-button sidebar-toggle" type="button" aria-controls="site-navigation" aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => {
              setCollapsed(!collapsed);
              savePreference('foodlens.sidebar', collapsed ? 'expanded' : 'collapsed');
            }}>{collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}</button>
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} aria-hidden="true" /><strong>{current}</strong></div></div>
          <Link to="/" className="header-brand" aria-label="FoodLens 360 home" onClick={() => setMenuOpen(false)}>
            <span className="brand-mark"><Leaf size={19} aria-hidden="true" /></span><strong>FoodLens <span className="brand-number">360</span></strong>
          </Link>
          <div className="topbar-actions">
            <Select aria-label="Colour theme" value={theme} onChange={(event) => setTheme(event.target.value as Theme)}>
              {themes.map((value) => <option key={value} value={value}>{value[0]!.toUpperCase() + value.slice(1)}</option>)}
            </Select>
            <Link to="/profile" className="header-profile" aria-label="Manage user profiles"><ProfileAvatar name={profile?.name ?? 'FoodLens'} picture={profile?.picture} /></Link>
          </div>
        </header>
        <main id="main" ref={mainRef} tabIndex={-1} className="content"><div className="content-inner"><Outlet /></div></main>
      </div>
    </div>
  );
}
