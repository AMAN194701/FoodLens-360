import type { ComponentProps } from 'react';
import { ChevronDown } from 'lucide-react';

export function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return <span className="select-control">
    <select className={`field ${className}`} {...props} />
    <ChevronDown size={17} aria-hidden="true" />
  </span>;
}
