import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';

export function DetailPanels({ menu, children, selection, label }: {
  menu: ReactNode; children: ReactNode; selection: string; label: string;
}) {
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [selection]);
  return <div className="detail-panels">
    <div className="detail-menu">{menu}</div>
    <div className="detail-content" ref={content} role="region" aria-label={label} tabIndex={0}>{children}</div>
  </div>;
}
