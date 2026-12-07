import { useLayoutEffect } from 'react';
import { Leaf } from 'lucide-react';
import { Link } from 'react-router-dom';
import { resolveTheme, savedPreference, themes } from '../components/appearance';
import type { InformationPage } from '../data/site-information';

export function SiteInformation({ page }: { page: InformationPage }) {
  useLayoutEffect(() => {
    document.title = `${page.title} | FoodLens 360`;
    window.scrollTo(0, 0);
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const saved = savedPreference('foodlens.theme');
      document.documentElement.dataset.theme = resolveTheme(themes.find((theme) => theme === saved) ?? 'system', system.matches);
    };
    apply();
    system.addEventListener('change', apply);
    window.addEventListener('storage', apply);
    return () => {
      system.removeEventListener('change', apply);
      window.removeEventListener('storage', apply);
    };
  }, [page.title]);

  return <div className="information-standalone">
    <header><Link className="information-brand" to="/" aria-label="Back to FoodLens 360">
      <span className="brand-mark"><Leaf size={18} aria-hidden="true" /></span>FoodLens 360
    </Link></header>
    <main className="panel information-article">
      <h1 className="page-title">{page.title}</h1>
      <p className="information-intro">{page.intro}</p>
      {page.review && <p className="information-note">Development draft. Requires appropriate review before public commercial deployment.</p>}
      {page.sections.length >= 3 && !page.faq && <nav className="information-toc" aria-label="On this page">
        <strong>On this page</strong><ul>{page.sections.map(({ title }, index) => <li key={title}><a href={`#section-${index + 1}`}>{title}</a></li>)}</ul>
      </nav>}
      {page.sections.map(({ title, text, links }, index) => {
        const body = <><p>{text}</p>{links && <ul className="information-links">{links.map(([label, href]) =>
          <li key={href}>{href.startsWith('/') ? <Link to={href}>{label}</Link> : <a href={href}>{label}</a>}</li>)}</ul>}</>;
        return page.faq ? <details className="information-faq" key={title}><summary>{title}</summary>{body}</details>
          : <section id={`section-${index + 1}`} key={title}><h2>{title}</h2>{body}</section>;
      })}
    </main>
  </div>;
}
