import { useLanguage } from '../features/i18n/LanguageProvider';
import { SiteFooter } from '../components/SiteFooter';
import { illustrativeReviews } from '../data/reviews';
import { Testimonials } from '../components/Testimonials';
import { ArrowDown, ArrowRight, Camera, ChartNoAxesCombined, Leaf, Package, Scale, ScanLine, ShieldCheck, ShoppingBasket } from 'lucide-react';
import { Link } from 'react-router-dom';
import { IconTile, Panel } from '../components/ui';
import { nutrition } from '../data/demo';

const quickActions = [
  { title: 'Packaged food', description: 'Read a label and review nutrition and allergens.', to: '/scanner', icon: Package, color: 'mint' },
  { title: 'Compare products', description: 'Compare the packaged foods you scan side by side.', to: '/comparison', icon: Scale, color: 'peach' },
  { title: 'Grocery basket', description: 'Plan a basket from scanned foods and compare options within your budget.', to: '/basket', icon: ShoppingBasket, color: 'lime' },
  { title: 'My nutrition', description: 'Explore an example day in the nutrition dashboard.', to: '/nutrition', icon: ChartNoAxesCombined, color: 'lavender' },
];

const steps = [
  { title: 'Capture the label', text: 'Take a photo or upload the front, nutrition table and ingredients of one product.', icon: Camera },
  { title: 'Review what it says', text: 'See readable amounts, plain-language ingredient notes and original label excerpts.', icon: Leaf },
  { title: 'Check what matters to you', text: 'Choose a household profile to see how the label fits your goals and which warnings deserve attention.', icon: ShieldCheck },
];

export function Home() {
  const {t:uiText,format}=useLanguage();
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
      <section className="home-section landing-split" aria-labelledby="why-title">
        <div><h2 id="why-title">{uiText("A clearer way to read the label")}</h2><p className="muted mt-2">Small print, unfamiliar additives and different serving sizes make it hard to decide what fits. FoodLens puts the amounts and warnings up front and keeps the source next to each reading.</p></div>
        <div className="landing-note"><Package size={23} aria-hidden="true" /><div><strong>{uiText("Bring the whole package into view")}</strong><p className="muted mt-1">Combine a few pictures of the same product to capture details spread across the label.</p></div></div>
      </section>
      <section className="home-section landing-solution" id="solution" aria-labelledby="solution-title">
        <div><h2 id="solution-title">{uiText("Make the package easier to understand")}</h2>
          <p className="muted mt-2">FoodLens brings nutrition amounts, ingredient explanations and label warnings into one review. Check the original reading behind a number or choose a household profile to see what matters to you.</p></div>
        <Link to="/scanner" className="button primary">{uiText("Scan a packaged food")}<ArrowRight size={17} aria-hidden="true" /></Link>
      </section>
      <section className="home-section" aria-labelledby="how-title">
        <div className="section-heading"><h2 id="how-title">{uiText("How FoodLens works")}</h2></div>
        <ol className="landing-grid">{steps.map(({title,text,icon}) => <li key={title}><Panel className="landing-card">
          <IconTile icon={icon} /><h3>{uiText(title)}</h3><p className="muted">{uiText(text)}</p>
        </Panel></li>)}</ol>
      </section>
      <section className="home-section" id="quick-actions" aria-labelledby="quick-title">
        <div className="section-heading"><h2 id="quick-title">{uiText("Explore FoodLens")}</h2><p className="muted">Scan a package, compare products, or try the tools with demonstration data.</p></div>
        <div className="quick-grid">
          {quickActions.map(({ title, description, to, icon, color }) => (
            <Link key={to} className="quick-card" to={to}>
              <div className="flex items-center justify-between"><IconTile icon={icon} color={color} /><ArrowRight className="card-arrow" size={18} aria-hidden="true" /></div>
              <h3>{uiText(title)}</h3><p>{uiText(description)}</p>
            </Link>
          ))}
        </div>
      </section>
      <section className="home-section" aria-labelledby="snapshot-title">
        <div className="section-heading"><h2 id="snapshot-title">{uiText("Today’s nutrition")}</h2><p className="muted">{uiText("Demonstration data · Estimated")}</p></div>
        <Panel className="snapshot">
          {nutrition.slice(0, 2).map(({ name, value, unit }) => (
            <div key={name}><p className="muted">{name} logged</p><p className="metric">{format.number(value)} <span>{unit}</span></p></div>
          ))}
          <Link className="text-link" to="/nutrition">{uiText("View dashboard")}<ArrowRight size={17} aria-hidden="true" /></Link>
        </Panel>
      </section>
      <section className="home-section landing-split" aria-labelledby="demo-title">
        <div><h2 id="demo-title">{uiText("From additive code to plain language")}</h2><p className="muted mt-2">Open an ingredient to see what it does, which references describe it, and where it appears on the label.</p><Link className="text-link mt-3" to="/scanner">{uiText("Try it with a package")}<ArrowRight size={16} aria-hidden="true" /></Link></div>
        <Panel className="landing-card">
          <p className="muted">Example label reading · INS 903</p><h3>Carnauba wax</h3>
          <p className="muted">A glazing agent that gives food a shiny coating. The code alone doesn’t tell you how much was used.</p>
          <details className="mt-2"><summary className="text-link">{uiText("See the evidence")}</summary><p className="muted mt-1">Illustrative label excerpt: Glazing agent (INS 903).</p><a className="text-link" href="https://doi.org/10.2903/j.efsa.2012.2880">{uiText("Read the EFSA assessment")}</a></details>
        </Panel>
      </section>
      <section className="home-section landing-split" aria-labelledby="household-title">
        <div><h2 id="household-title">{uiText("One label, different household needs")}</h2><p className="muted mt-2">See how a product fits your nutrition goals and spot declared allergens or possible traces for the active profile. Important warnings stay visible beside the score.</p><Link className="text-link mt-3" to="/profile">{uiText("Set up household profiles")}<ArrowRight size={16} aria-hidden="true" /></Link></div>
        <div className="landing-note"><ShieldCheck size={23} aria-hidden="true" /><div><strong>{uiText("Who it’s for")}</strong><p className="muted mt-1">Households shopping for different dietary needs and anyone comparing fibre, sugar, sodium or unfamiliar ingredients. Get key readings quickly and open the original evidence when you need it.</p></div></div>
      </section>
      <section className="home-section landing-split" aria-labelledby="about-title" id="about">
        <div><h2 id="about-title">{uiText("About FoodLens 360")}</h2><p className="muted mt-2">FoodLens 360 is a packaged-food intelligence project. It combines photo-based label reading with cited ingredient information and personal preferences stored on your device.</p></div>
        <div id="feedback"><h2>{uiText("Share feedback")}</h2><p className="muted mt-2">Tell us which parts of a label were hard to read or where an explanation could be clearer. Keep personal health information out of feedback.</p><Link className="text-link mt-3" to="/feedback">{uiText("How to share useful feedback")}<ArrowRight size={16} aria-hidden="true" /></Link></div>
      </section>
      <Testimonials reviews={illustrativeReviews} illustrative />
      <SiteFooter />
    </>
  );
}
