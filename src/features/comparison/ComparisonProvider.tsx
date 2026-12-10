import { guest, workspaceKey } from '../cloud/policy';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { comparisonKey, parseComparison, updateComparison } from './store';
import type { ComparisonProduct } from './store';

type Change = Parameters<typeof updateComparison>[1];
const ComparisonContext = createContext<{
  products: ComparisonProduct[]; storageUnavailable: boolean; change: (change: Change) => boolean;
} | undefined>(undefined);

function load(key:string) {
  try { return { products: parseComparison(localStorage.getItem(key)), storageUnavailable: false }; }
  catch { return { products: [], storageUnavailable: true }; }
}

export function ComparisonProvider({ children, owner=guest }: { children: ReactNode; owner?:string }) {
  const key=workspaceKey(comparisonKey,owner);
  const [state, setState] = useState(()=>load(key));
  const current = useRef(state.products);
  useEffect(()=>{
    function sync(event: StorageEvent) {
      if (event.key!==key && event.key!==null) return;
      const products=parseComparison(event.newValue);
      current.current=products;
      setState({products,storageUnavailable:false});
    }
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[key]);
  function change(action: Change) {
    const products = updateComparison(current.current, action);
    if (products === current.current) return false;
    try {
      localStorage.setItem(key, JSON.stringify({ version: 1, products }));
      current.current = products;
      setState({ products, storageUnavailable: false });
      return true;
    } catch {
      setState((previous) => ({ ...previous, storageUnavailable: true }));
      return false;
    }
  }
  return <ComparisonContext.Provider value={{ ...state, change }}>{children}</ComparisonContext.Provider>;
}

export function useComparison() {
  const context = useContext(ComparisonContext);
  if (!context) throw new Error('ComparisonProvider is required.');
  return context;
}
