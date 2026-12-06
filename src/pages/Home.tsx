import { ArrowDown, ArrowRight, ChartNoAxesCombined, Leaf, Package, ScanLine, Utensils } from 'lucide-react';
import { Link } from 'react-router-dom';
import { IconTile, Panel } from '../components/ui';
import { nutrition } from '../data/demo';

const quickActions = [
  { title: 'Packaged food', description: 'Read a label and review nutrition and allergens.', to: '/scanner?mode=packaged', icon: Package, color: 'mint' },
  { title: 'Cooked food', description: 'Explore portion-based estimates for Indian dishes.', to: '/scanner?mode=cooked', icon: Utensils, color: 'peach' },
  { title: 'Freshness check', description: 'Explore visible cues on fruits and vegetables.', to: '/freshness', icon: Leaf, color: 'lime' },
  { title: 'My nutrition', description: 'See daily totals and track your meals.', to: '/nutrition', icon: ChartNoAxesCombined, color: 'lavender' },
];

export function Home() {
  return (
    <>
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-photo" aria-hidden="true" />
        <div className="hero-content">
          <h1 id="home-title">Know your food.<br /><em>Eat with clarity.</em></h1>
          <p>Scan what’s on your plate, understand what’s in your food, and make more informed everyday choices.</p>
          <div className="flex flex-wrap items-center gap-3">
            <Link className="button primary" to="/scanner"><ScanLine size={19} aria-hidden="true" /> Start scanning</Link>
            <a className="button secondary" href="#quick-actions">Explore tools <ArrowDown size={16} aria-hidden="true" /></a>
          </div>
        </div>
      </section>
      <section className="home-section" id="quick-actions" aria-labelledby="quick-title">
        <div className="section-heading"><h2 id="quick-title">Quick actions</h2><p className="muted">Choose a tool to get started.</p></div>
        <div className="quick-grid">
          {quickActions.map(({ title, description, to, icon, color }) => (
            <Link key={to} className="quick-card" to={to}>
              <div className="flex items-center justify-between"><IconTile icon={icon} color={color} /><ArrowRight className="card-arrow" size={18} aria-hidden="true" /></div>
              <h3>{title}</h3><p>{description}</p>
            </Link>
          ))}
        </div>
      </section>
      <section className="home-section" aria-labelledby="snapshot-title">
        <div className="section-heading"><h2 id="snapshot-title">Today’s nutrition</h2><p className="muted">Demonstration data · Estimated</p></div>
        <Panel className="snapshot">
          {nutrition.slice(0, 2).map(({ name, value, unit }) => (
            <div key={name}><p className="muted">{name} logged</p><p className="metric">{value.toLocaleString('en-IN')} <span>{unit}</span></p></div>
          ))}
          <Link className="text-link" to="/nutrition">View dashboard <ArrowRight size={17} aria-hidden="true" /></Link>
        </Panel>
      </section>
    </>
  );
}
