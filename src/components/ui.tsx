import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function PageHeading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="mb-7">
      <h1 className="page-title">{title}</h1>
      <p className="muted mt-2 max-w-2xl">{children}</p>
    </header>
  );
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`panel ${className}`}>{children}</div>;
}

export function IconTile({ icon: Icon, color = 'mint' }: { icon: LucideIcon; color?: string }) {
  return <span className={`icon-tile ${color}`}><Icon size={21} aria-hidden="true" /></span>;
}

export function DemoBadge() {
  return <span className="demo-badge"><span aria-hidden="true" />Demo mode</span>;
}
