import { PwaControls } from '../features/offline/PwaControls';
import { useLanguage } from '../features/i18n/LanguageProvider';
import { languages,languageFrom } from '../features/i18n/locale';
import { useAuth } from '../features/cloud/AuthProvider';
import { cloudConfigured } from '../features/cloud/client';
import { workspaceKey } from '../features/cloud/policy';
import { authTitles } from '../pages/AuthPages';
import { informationPages } from '../data/site-information';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, Leaf, Menu, PanelLeftClose, PanelLeftOpen, ScanLine, UserRound, X } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { navigation } from '../data/navigation';
import { Select } from './Select';
import { resolveTheme, savedPreference, savePreference, themes } from './appearance';
import type { Theme } from './appearance';
import { ProfileAvatar } from '../features/profiles/ProfileAvatar';
import { useProfiles } from '../features/profiles/ProfileProvider';

export function Layout() {
  const {t,language,select}=useLanguage();
  const location = useLocation();
  const { store } = useProfiles();
  const {owner,session}=useAuth();
  const themeKey=workspaceKey('foodlens.theme',owner);
  const sidebarKey=workspaceKey('foodlens.sidebar',owner);
  const profile = store.profiles.find(({ id }) => id === store.activeId);
  const [collapsed, setCollapsed] = useState(() => savedPreference(sidebarKey) === 'collapsed');
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = savedPreference(themeKey);
    return themes.find((value) => value === saved) ?? 'system';
  });
  useLayoutEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { document.documentElement.dataset.theme = resolveTheme(theme, system.matches); };
    apply();
    system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [theme]);
  const current = navigation.find((item) => item.to === location.pathname)?.label
    ?? authTitles[location.pathname] ?? informationPages.find(({ path }) => path === location.pathname)?.title ?? 'Page unavailable';
  const [menuOpen, setMenuOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef(location.pathname);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(()=>{
    function sync(event:StorageEvent) {
      if (event.key===themeKey || event.key===null) setTheme(themes.find((value)=>value===event.newValue)??'system');
      if (event.key===sidebarKey || event.key===null) setCollapsed(event.newValue==='collapsed');
    }
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[themeKey,sidebarKey]);

  useEffect(() => {
    document.title = location.pathname === '/' ? 'FoodLens 360' : `${t(current)} | FoodLens 360`;
    if (previousPath.current !== location.pathname) {
      previousPath.current = location.pathname;
      mainRef.current?.focus({ preventScroll: true });
      mainRef.current?.scrollTo(0, 0);
    }
  }, [current, location.pathname,t]);

  return (
    <div className="app-shell" data-collapsed={collapsed} data-menu-open={menuOpen}>
      <a className="skip-link" href="#main">{t("Skip to content")}</a>
      <aside className="sidebar">
        <div className="sidebar-head">
          <Link className="brand" to="/" aria-label={t("FoodLens 360 home")} onClick={() => setMenuOpen(false)}>
            <span className="brand-mark"><Leaf size={22} aria-hidden="true" /></span>
            <span className="brand-label">FoodLens <span className="brand-number">360</span></span>
          </Link>

        </div>
        <nav id="site-navigation" aria-label={t("Main navigation")} className={`navigation ${menuOpen ? 'is-open' : ''}`} onKeyDown={(event) => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            menuButton.current?.focus();
          }
        }}>
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end aria-label={t(label)} onClick={() => setMenuOpen(false)}>
              <Icon size={19} aria-hidden="true" /><span className="nav-label">{t(label)}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <Link to="/scanner" className="button primary" aria-label={t("New scan")}><ScanLine size={18} aria-hidden="true" /><span className="nav-label">{t("New scan")}</span></Link>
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
              savePreference(sidebarKey, collapsed ? 'expanded' : 'collapsed');
            }}>{collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}</button>
          <div className="breadcrumbs"><span>{t("Workspace")}</span><ChevronRight size={14} aria-hidden="true" /><strong>{t(current)}</strong></div></div>
          <Link to="/" className="header-brand" aria-label={t("FoodLens 360 home")} onClick={() => setMenuOpen(false)}>
            <span className="brand-mark"><Leaf size={19} aria-hidden="true" /></span><strong>FoodLens <span className="brand-number">360</span></strong>
          </Link>
          <div className="topbar-actions">
            <Select aria-label={t("Colour theme")} value={theme} onChange={(event) => {setTheme(event.target.value as Theme);savePreference(themeKey,event.target.value);}}>
              {themes.map((value) => <option key={value} value={value}>{value[0]!.toUpperCase() + value.slice(1)}</option>)}
            </Select>
            {cloudConfigured && <Link to={session?'/account':'/signin'} className="icon-button header-account"
              aria-label={session?'Account Settings':'Sign In'} title={session?'Account Settings':'Sign In'}><UserRound size={17} aria-hidden="true"/></Link>}
            <Link to="/profile" className="header-profile" aria-label={t("Manage user profiles")}><ProfileAvatar name={profile?.name ?? 'FoodLens'} picture={profile?.picture} /></Link>
          </div>
        </header>
        <main id="main" ref={mainRef} tabIndex={-1} className="content"><div className="content-inner">
          <div className={`locale-tools${['/scanner', '/comparison', '/coach', '/profile'].includes(location.pathname) ? ' locale-tools--compact' : ''}`}>
            {!['/scanner', '/comparison', '/coach', '/profile'].includes(location.pathname) && <Select aria-label={t('Language')} value={language} onChange={(event)=>select(languageFrom(event.target.value))}>
              {Object.entries(languages).map(([key,name])=><option key={key} value={key} lang={key}>{name}</option>)}
            </Select>}
            <PwaControls />
          </div>
          {language!=='en' && <p className="muted text-sm mb-3">{t('Translations are a preview. Some explanations are shown in English. Original package text is unchanged.')}</p>}
          <Outlet />
        </div></main>
      </div>
    </div>
  );
}
