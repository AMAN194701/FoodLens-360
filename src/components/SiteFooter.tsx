import { ArrowUp, Leaf } from 'lucide-react';
import { Link } from 'react-router-dom';
import { androidPage, informationGroups } from '../data/site-information';

export function SiteFooter() {
  return <>
    <div className="footer-top">
      <button className="button secondary" type="button" onClick={(event) => {
        const main = event.currentTarget.closest('main');
        main?.focus({ preventScroll: true });
        main?.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      }}>Back to Top <ArrowUp size={16} aria-hidden="true" /></button>
    </div>
    <footer className="site-footer">
    <div className="footer-inner">
      <div className="footer-intro">
        <div><Link className="brand footer-brand" to="/" aria-label="FoodLens 360 home"><span className="brand-mark"><Leaf size={22} aria-hidden="true" /></span>FoodLens <span>360</span></Link>
          <p className="muted mt-2">Understand what’s on the package.</p></div>
      </div>
      <div className="footer-groups">
        {informationGroups.map(({ title, pages }) => <nav key={title} aria-label={title}>
          <h2>{title}</h2>
          <ul className={pages.some(({ icon }) => icon) ? "footer-social" : undefined}>{pages.map(({ title, path, icon }) => <li key={path}><Link to={path} target="_blank" rel="noopener noreferrer" aria-label={icon ? title : undefined} title={icon ? title : undefined}>
            {icon && <img src={`/brand/${icon}.svg`} width={16} height={16} alt="" />}
            <span className={icon ? "sr-only" : undefined}>{title}</span>
          </Link></li>)}</ul>
          {pages.some(({ icon }) => icon) && <Link className="store-preview" to={androidPage.path} target="_blank" rel="noopener noreferrer">
            <span><strong>Android app</strong><small>Google Play · Planned</small></span>
          </Link>}
        </nav>)}
      </div>
      <div className="footer-bottom">
        <p className="muted">© {new Date().getFullYear()} FoodLens 360</p>
      </div>
    </div>
    </footer>
  </>;
}
