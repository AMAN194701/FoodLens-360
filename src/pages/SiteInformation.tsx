import { useLanguage } from '../features/i18n/LanguageProvider';
import { useLayoutEffect } from 'react';
import { Leaf } from 'lucide-react';
import { Link } from 'react-router-dom';
import { resolveTheme, savedPreference, themes } from '../components/appearance';
import type { InformationPage } from '../data/site-information';

export function SiteInformation({ page }: { page: InformationPage }) {
  const {t:uiText,language}=useLanguage();
  useLayoutEffect(() => {
    document.title = `${uiText(page.title)} | FoodLens 360`;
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
  }, [page.title,uiText]);

  return <div className="information-standalone">
    <header><Link className="information-brand" to="/" aria-label={uiText("Back to FoodLens 360")}>
      <span className="brand-mark"><Leaf size={18} aria-hidden="true" /></span>FoodLens 360
    </Link></header>
    <main className="panel information-article">
      <h1 className="page-title">{uiText(page.title)}</h1>
      <p className="information-intro" lang={uiText(page.intro)===page.intro?'en':language}>{uiText(page.intro)}</p>
      {page.review && <p className="information-note">{uiText("Development draft. Requires appropriate review before public commercial deployment.")}</p>}
      {page.sections.length >= 3 && !page.faq && <nav className="information-toc" aria-label={uiText("On this page")}>
        <strong>{uiText("On this page")}</strong><ul>{page.sections.map(({ title }, index) => <li key={title}><a href={`#section-${index + 1}`}>{uiText(title)}</a></li>)}</ul>
      </nav>}
      {page.sections.map(({ title, text, links }, index) => {
        const body = <><p lang={uiText(text)===text?'en':language}>{uiText(text)}</p>{links && <ul className="information-links">{links.map(([label, href]) =>
          <li key={href}>{href.startsWith('/') ? <Link to={href}>{uiText(label)}</Link> : <a href={href}>{uiText(label)}</a>}</li>)}</ul>}</>;
        return page.faq ? <details className="information-faq" key={title}><summary>{uiText(title)}</summary>{body}</details>
          : <section id={`section-${index + 1}`} key={title}><h2>{uiText(title)}</h2>{body}</section>;
      })}
    </main>
  </div>;
}
