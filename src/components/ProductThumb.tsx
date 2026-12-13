import { Package } from 'lucide-react';
import type { ComparisonProduct } from '../features/comparison/store';

export function ProductThumb({ product }: { product: ComparisonProduct }) {
  const image = product.source?.image ?? product.thumbnail;
  return image
    ? <img className="comparison-photo" alt="" src={image} referrerPolicy="no-referrer" loading="lazy" />
    : <span className="comparison-photo" aria-hidden="true"><Package size={24} /></span>;
}
