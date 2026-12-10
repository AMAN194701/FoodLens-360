import { guest, workspaceKey } from '../cloud/policy';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { basketKey, changeBasket, parseBasket } from './store';
import type { Basket } from './store';

type Action=Parameters<typeof changeBasket>[1];
const BasketContext=createContext<{basket:Basket; change:(action:Action)=>boolean; unavailable:boolean}|undefined>(undefined);

function load(key:string) {
  try { return {basket:parseBasket(localStorage.getItem(key)),unavailable:false}; }
  catch { return {basket:parseBasket(null),unavailable:true}; }
}
export function BasketProvider({children,owner=guest}:{children:ReactNode;owner?:string}) {
  const key=workspaceKey(basketKey,owner);
  const [state,setState]=useState(()=>load(key));
  const current=useRef(state.basket);
  useEffect(()=>{
    function sync(event:StorageEvent) {
      if (event.key!==null && event.key!==key) return;
      const basket=parseBasket(event.newValue);
      current.current=basket;
      setState({basket,unavailable:false});
    }
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[key]);
  function change(action:Action) {
    const basket=changeBasket(current.current,action);
    if (basket===current.current) return false;
    try {
      localStorage.setItem(key,JSON.stringify(basket));
      current.current=basket;
      setState({basket,unavailable:false});
      return true;
    } catch {
      setState((previous)=>({...previous,unavailable:true}));
      return false;
    }
  }
  return <BasketContext.Provider value={{...state,change}}>{children}</BasketContext.Provider>;
}
export function useBasket() {
  const context=useContext(BasketContext);
  if (!context) throw new Error('Basket provider is missing.');
  return context;
}
