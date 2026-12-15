import { useLanguage } from '../features/i18n/LanguageProvider';
import { SiteFooter } from '../components/SiteFooter';
import { illustrativeReviews } from '../data/reviews';
import { Testimonials } from '../components/Testimonials';
import { ArrowDown, ArrowRight, Camera, Candy, HeartPulse, Leaf, Package, Scale, ScanLine, ShieldCheck, Wheat } from 'lucide-react';
import { Link } from 'react-router-dom';
import { IconTile, Panel } from '../components/ui';

const quickActions = [
  { title: 'Packaged food', description: 'Read a label and review nutrition and allergens.', to: '/scanner', icon: Package, color: 'mint' },
  { title: 'Compare products', description: 'Compare the packaged foods you scan side by side.', to: '/comparison', icon: Scale, color: 'peach' },
];

const steps = [
  { title: 'Capture the label', text: 'Take a photo of the ingredients and nutrition label. Add more photos if needed.', icon: Camera },
  { title: 'Review what it says', text: 'See readable amounts, plain-language ingredient notes and original label excerpts.', icon: Leaf },
  { title: 'Check what matters to you', text: 'Choose a household profile to see how the label fits your goals and which warnings deserve attention.', icon: ShieldCheck },
];

const myths = [
  { myth: '\u201cNo added sugar\u201d means no sugar.', reality: 'Naturally occurring sugars may still be present. Check total sugar.', icon: Candy },
  { myth: '\u201cMultigrain\u201d means whole grain.', reality: 'Multiple grains can still be refined. Check the ingredient list.', icon: Wheat },
  { myth: '\u201cLow fat\u201d means healthy.', reality: 'Low fat alone does not determine nutritional quality.', icon: HeartPulse },
];

function SpoonIcon() {
  return <svg width="54" height="54" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><ellipse cx="9" cy="8" rx="6" ry="4.6" fill="var(--green)" /><path d="M13.2 11.2 21 20" stroke="var(--green)" strokeWidth="2.4" strokeLinecap="round" /></svg>;
}

export function Home() {
  const {t:uiText}=useLanguage();
  return (
    <>
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-photo" aria-hidden="true" />
        <div className="hero-content">
          <h1 id="home-title">{uiText("Know your food.")}<br /><em>{uiText("Eat with clarity.")}</em></h1>
          <p>{uiText("Scan packaged food labels to compare nutrients, understand ingredients, and check allergy warnings.")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Link className="button primary" to="/scanner"><ScanLine size={19} aria-hidden="true" /> {uiText("Start scanning")}</Link>
            <a className="button secondary" href="#quick-actions">{uiText("Explore tools")}<ArrowDown size={16} aria-hidden="true" /></a>
          </div>
        </div>
      </section>
      <section className="home-section home-band-sage" aria-labelledby="how-title">
        <div className="section-heading"><h2 id="how-title">{uiText("How FoodLens works")}</h2></div>
        <ol className="landing-grid home-steps">{steps.map(({title,text,icon}, index) => <li key={title}><Panel className="landing-card">
          <span className="home-step-number" aria-hidden="true">{index + 1}</span>
          <IconTile icon={icon} /><h3>{uiText(title)}</h3><p className="muted">{uiText(text)}</p>
        </Panel></li>)}</ol>
      </section>
      <section className="home-section" id="quick-actions" aria-labelledby="quick-title">
        <div className="section-heading"><h2 id="quick-title">{uiText("Explore FoodLens")}</h2><p className="muted">Scan a package or compare products side by side.</p></div>
        <div className="quick-grid">
          {quickActions.map(({ title, description, to, icon, color }) => (
            <Link key={to} className="quick-card" to={to}>
              <div className="flex items-center justify-between"><IconTile icon={icon} color={color} /><ArrowRight className="card-arrow" size={18} aria-hidden="true" /></div>
              <h3>{uiText(title)}</h3><p>{uiText(description)}</p>
            </Link>
          ))}
        </div>
      </section>
      <section className="home-section" aria-labelledby="demo-title">
        <div className="section-heading"><h2 id="demo-title">{uiText("Labels speak chemistry. We speak human.")}</h2><p className="muted">Open an ingredient to see what it does, which references describe it, and where it appears on the label.</p></div>
        <p className="muted text-sm">{uiText("Illustrative examples")}</p>
        <dl className="home-terms">
          <div className="home-term-row"><dt>{uiText("Sodium 480 mg")}</dt><span className="home-term-arrow" aria-hidden="true"><ArrowRight size={18} /></span><dd>{uiText("Equivalent to approximately 1.2 g of salt.")}</dd></div>
          <div className="home-term-row"><dt>INS 621</dt><span className="home-term-arrow" aria-hidden="true"><ArrowRight size={18} /></span><dd>{uiText("MSG, a flavour enhancer that gives food a savoury taste.")}</dd></div>
          <div className="home-term-row"><dt>INS 903</dt><span className="home-term-arrow" aria-hidden="true"><ArrowRight size={18} /></span><dd>{uiText("Carnauba wax, a glazing agent that gives food a shiny coating.")}<details className="mt-1"><summary className="text-link">{uiText("See the evidence")}</summary><p className="muted mt-1">Illustrative label excerpt: Glazing agent (INS 903).</p><a className="text-link" href="https://doi.org/10.2903/j.efsa.2012.2880">{uiText("Read the EFSA assessment")}</a></details></dd></div>
          <div className="home-term-row"><dt>Maltodextrin</dt><span className="home-term-arrow" aria-hidden="true"><ArrowRight size={18} /></span><dd>{uiText("A starch-derived carbohydrate that can be digested quickly.")}</dd></div>
        </dl>
        <Link className="text-link mt-3" to="/scanner">{uiText("Try it with a package")}<ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
      <section className="home-section" aria-labelledby="teaspoons-title">
        <div className="section-heading"><h2 id="teaspoons-title">{uiText("Grams mean little. Teaspoons make it clearer.")}</h2></div>
        <Panel className="landing-card home-teaspoons">
          <div>
            <p className="home-teaspoon-big">{uiText("20 g ≈ 5 teaspoons")}</p>
            <p className="mt-2">{uiText("An illustrative snack pack contains 20 g of sugar — about five teaspoons.")}</p>
            <p className="muted mt-1">{uiText("1 teaspoon of sugar ≈ 4 g.")} · {uiText("Illustrative example")}</p>
          </div>
          <div className="home-spoons" role="img" aria-label={uiText('5 teaspoons of sugar')}>
            {[0, 1, 2, 3, 4].map((index) => <SpoonIcon key={index} />)}
          </div>
        </Panel>
      </section>
      <section className="home-section landing-split home-band-sage" aria-labelledby="household-title">
        <div><h2 id="household-title">{uiText("One label, different household needs")}</h2><p className="muted mt-2">See how a product fits your nutrition goals and spot declared allergens or possible traces for the active profile. Important warnings stay visible beside the score.</p><Link className="text-link mt-3" to="/profile">{uiText("Set up household profiles")}<ArrowRight size={16} aria-hidden="true" /></Link></div>
        <div className="landing-note"><ShieldCheck size={23} aria-hidden="true" /><div><strong>{uiText("Who it’s for")}</strong><p className="muted mt-1">Households shopping for different dietary needs and anyone comparing fibre, sugar, sodium or unfamiliar ingredients. Get key readings quickly and open the original evidence when you need it.</p></div></div>
      </section>
      <section className="home-section" aria-labelledby="myths-title">
        <div className="section-heading"><h2 id="myths-title">{uiText("Label myths, busted.")}</h2></div>
        <div className="myth-grid">
          {myths.map(({ myth, reality, icon: Icon }) => (
            <Panel className="landing-card myth-card" key={myth}>
              <span className="icon-tile myth-icon"><Icon size={20} aria-hidden="true" /></span>
              <h3><span className="myth-label">{uiText("Myth")}:</span> {uiText(myth)}</h3>
              <hr className="myth-divider" />
              <p><strong className="reality-label">{uiText("Reality")}:</strong> {uiText(reality)}</p>
            </Panel>
          ))}
        </div>
      </section>
      <section className="home-section landing-split" aria-labelledby="about-title" id="about">
        <div><h2 id="about-title">{uiText("About FoodLens 360")}</h2><p className="muted mt-2">FoodLens 360 is a packaged-food intelligence project. It combines photo-based label reading with cited ingredient information and personal preferences stored on your device.</p></div>
        <div id="feedback"><h2>{uiText("Share feedback")}</h2><p className="muted mt-2">Tell us which parts of a label were hard to read or where an explanation could be clearer. Keep personal health information out of feedback.</p><Link className="text-link mt-3" to="/feedback">{uiText("How to share useful feedback")}<ArrowRight size={16} aria-hidden="true" /></Link></div>
      </section>
      <Testimonials reviews={illustrativeReviews} illustrative />
      <section className="home-section home-cta" aria-labelledby="cta-title">
        <div className="home-cta-layout">
          <div className="home-cta-copy">
            <p className="home-cta-label">{uiText("Make your next food choice count")}</p>
            <h2 id="cta-title">{uiText("Holding a packet right now?")}</h2>
            <p className="home-cta-sub">{uiText("Know what's inside before you decide. Scan the label and see how it fits your goals.")}</p>
            <Link className="button primary" to="/scanner"><ScanLine size={19} aria-hidden="true" /> {uiText("Scan a packet")} <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
          <div className="home-cta-art" aria-hidden="true">
            <svg viewBox="0 0 320 220" focusable="false" role="presentation">
              <circle cx="52" cy="46" r="34" fill="none" stroke="rgb(255 255 255 / 28%)" strokeWidth="1.5" />
              <circle cx="286" cy="176" r="46" fill="none" stroke="rgb(255 255 255 / 22%)" strokeWidth="1.5" />
              <circle cx="258" cy="36" r="10" fill="rgb(255 255 255 / 35%)" />
              <rect x="28" y="58" width="112" height="138" rx="10" fill="#ffffff" />
              <rect x="28" y="58" width="112" height="26" rx="10" fill="#cfe7d4" />
              <rect x="42" y="96" width="84" height="7" rx="3.5" fill="#9db8a6" />
              <rect x="42" y="112" width="64" height="7" rx="3.5" fill="#c4d6ca" />
              <rect x="42" y="128" width="74" height="7" rx="3.5" fill="#c4d6ca" />
              <rect x="42" y="150" width="7" height="28" fill="#33503f" /><rect x="53" y="150" width="3" height="28" fill="#33503f" /><rect x="60" y="150" width="6" height="28" fill="#33503f" /><rect x="70" y="150" width="3" height="28" fill="#33503f" /><rect x="77" y="150" width="8" height="28" fill="#33503f" /><rect x="89" y="150" width="3" height="28" fill="#33503f" /><rect x="96" y="150" width="6" height="28" fill="#33503f" />
              <rect x="168" y="26" width="112" height="180" rx="18" fill="#0d3520" stroke="#ffffff" strokeWidth="2" />
              <rect x="180" y="42" width="88" height="140" rx="10" fill="#ffffff" />
              <path d="M192 66h16M192 66v16M256 66h-16M256 66v16M192 118v16h16M192 134h16M256 118v16h-16M256 134h-16" stroke="#17633e" strokeWidth="4" strokeLinecap="round" fill="none" />
              <path d="M204 100h40" stroke="#17633e" strokeWidth="4" strokeLinecap="round" />
              <rect x="196" y="146" width="56" height="7" rx="3.5" fill="#9db8a6" />
              <rect x="196" y="160" width="40" height="7" rx="3.5" fill="#c4d6ca" />
              <circle cx="224" cy="196" r="5" fill="#ffffff" opacity="0.85" />
            </svg>
          </div>
        </div>
      </section>
      <SiteFooter />
    </>
  );
}
