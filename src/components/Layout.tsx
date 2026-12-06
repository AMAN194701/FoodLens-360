import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Leaf, Menu, ScanLine, X } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { navigation } from '../data/navigation';
import { DemoBadge } from './ui';

export function Layout() {
  const location = useLocation();
  const current = navigation.find((item) => item.to === location.pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef(location.pathname);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.title = location.pathname === '/' ? 'FoodLens 360' : `${current?.label ?? 'Page unavailable'} | FoodLens 360`;
    if (previousPath.current !== location.pathname) {
      previousPath.current = location.pathname;
      mainRef.current?.focus();
      window.scrollTo(0, 0);
    }
  }, [current, location.pathname]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <aside className="sidebar">
        <div className="sidebar-head">
          <Link className="brand" to="/" onClick={() => setMenuOpen(false)}>
            <span className="brand-mark"><Leaf size={22} aria-hidden="true" /></span>
            <span>FoodLens <span className="brand-number">360</span></span>
          </Link>
          <button ref={menuButton} className="menu-toggle icon-button" type="button" aria-expanded={menuOpen} aria-controls="site-navigation" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
        <nav id="site-navigation" aria-label="Main navigation" className={`navigation ${menuOpen ? 'is-open' : ''}`} onKeyDown={(event) => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            menuButton.current?.focus();
          }
        }}>
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end onClick={() => setMenuOpen(false)}>
              <Icon size={19} aria-hidden="true" /><span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <Link to="/scanner" className="button primary"><ScanLine size={18} aria-hidden="true" /> New scan</Link>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} aria-hidden="true" /><strong>{current?.label ?? 'Page unavailable'}</strong></div>
          <div className="flex items-center gap-3">
            <DemoBadge />
            <Link to="/profile" className="avatar" aria-label="User Profile">D</Link>
          </div>
        </header>
        <main id="main" ref={mainRef} tabIndex={-1} className="content"><Outlet /></main>
      </div>
    </div>
  );
}
