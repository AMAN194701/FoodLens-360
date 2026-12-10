import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n/LanguageProvider';
import { Scale } from 'lucide-react';
import { resizeProfilePicture } from '../profiles/profile-picture';
import { useComparison } from './ComparisonProvider';
import { maxProducts } from './store';
import type { ComparisonProduct, SuccessfulScan } from './store';

export function SaveForComparison({ scan, files, photoCount=files.length, replace, onSaved }: {
  scan: SuccessfulScan; files: File[]; photoCount?: number; replace?: string; onSaved?: () => void;
}) {
  const {t}=useLanguage();
  const [id] = useState(() => globalThis.crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint32Array(4))].join('-'));
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const { products, change } = useComparison();
  const added = products.some((product) => product.id === id);
  const full = products.length >= maxProducts && !replace;

  async function save() {
    const snapshot: ComparisonProduct = { id, result: scan, photoCount };
    const first = files[0];
    setPending(true);
    setError('');
    if (first) {
      try { snapshot.thumbnail = await resizeProfilePicture(first); } catch { /* The readings still work without a thumbnail. */ }
    }
    if (!active.current) return;
    if (change({ type: 'save', product: snapshot, replace })) onSaved?.();
    else setError('Could not save this product. Check browser storage and available comparison slots, then try again.');
    setPending(false);
  }

  return <div className="mt-3 flex flex-wrap items-center gap-3">
    {added ? <p role="status">Added to comparison</p> : <button type="button" className="button secondary"
      disabled={pending || full} onClick={() => void save()}>
      <Scale size={18} aria-hidden="true" /> {pending ? 'Saving product…' : replace ? 'Save replacement' : 'Add to comparison'}
    </button>}
    {!onSaved && <Link to="/comparison" className="text-link">View comparison</Link>}
    {full && !added && <p className="muted">Comparison is full. Remove a product to add another.</p>}
    {error && <p role="alert">{t(error)}</p>}
  </div>;
}
