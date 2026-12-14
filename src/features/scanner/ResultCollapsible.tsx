import { useLanguage } from '../i18n/LanguageProvider';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Shared collapsed-box pattern for the scanner result reference sections
 * (Nutrition details, Ingredient Intelligence, Marketing Claim Verification).
 * Closed by default on every mount; state is never persisted between scans.
 */
export function ResultCollapsible({ title, summary, badge, children }: {
  title: string; summary: string; badge?: ReactNode; children: ReactNode;
}) {
  const {t:uiText}=useLanguage();
  const [open, setOpen] = useState(false);
  const regionId = useId();
  return (
    <section className="nutrition-details-card result-collapsible-card" aria-label={title}>
      <h3>
        <button type="button" className="nutrition-details-toggle" aria-expanded={open} aria-controls={regionId} onClick={() => setOpen((value) => !value)}>
          <span>{uiText(title)}</span>
          <span className="nutrition-details-hint muted">{summary}</span>
          {badge}
          <ChevronDown className="nutrition-details-chevron" size={18} aria-hidden="true" />
        </button>
      </h3>
      <div id={regionId} className="nutrition-details-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
