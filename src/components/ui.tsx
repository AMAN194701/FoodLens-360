import { useLanguage } from '../features/i18n/LanguageProvider';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function PageHeading({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  const {t}=useLanguage();
  return (
    <header className="page-header">
      <div className="page-header-main">
        <h1 className="page-title">{t(title)}</h1>
        <p className="page-subtitle">{typeof children==='string'?t(children):children}</p>
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  );
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`panel ${className}`}>{children}</div>;
}

export function IconTile({ icon: Icon, color = 'mint' }: { icon: LucideIcon; color?: string }) {
  return <span className={`icon-tile ${color}`}><Icon size={21} aria-hidden="true" /></span>;
}

export function EmptyState({ icon, title, description, actions }: {
  icon: LucideIcon; title: string; description: string; actions?: ReactNode;
}) {
  return (
    <Panel className="empty-state">
      <IconTile icon={icon} />
      <h2>{title}</h2>
      <p className="muted">{description}</p>
      {actions && <div className="empty-state-actions">{actions}</div>}
    </Panel>
  );
}

export function StatusPill({ tone = 'neutral', role, children }: { tone?: 'neutral' | 'good' | 'warn' | 'danger'; role?: 'alert' | 'status'; children: ReactNode }) {
  return <span className="status-pill" data-tone={tone} role={role}>{children}</span>;
}

export function DemoBadge() {
  return <span className="demo-badge"><span aria-hidden="true" />Demo mode</span>;
}
