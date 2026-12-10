import {createContext, useContext, useEffect, useMemo, useState} from 'react';
import type {ReactNode} from 'react';
import {formats,languageFrom,languageKey,translate} from './locale';
import type {Language} from './locale';

const Context = createContext({language:'en' as Language, select:(_value: Language)=>{}, t:(key:string,params?:Record<string,string|number>)=>translate('en',key,params), format:formats('en')});
function initialLanguage() {
  try { return languageFrom(localStorage.getItem(languageKey)); } catch { return 'en'; }
}
export function LanguageProvider({children}: {children:ReactNode}) {
  const [language,change]=useState(initialLanguage);
  useEffect(()=>{
    document.documentElement.lang=language;
  },[language]);
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{if(event.key===languageKey || event.key===null)change(languageFrom(event.newValue));};
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[]);
  const context=useMemo(()=>({
    language, format:formats(language), t:(key:string,params?:Record<string,string|number>)=>translate(language,key,params),
    select:(value:Language)=>{
      change(value);
      try {localStorage.setItem(languageKey,value);} catch { /* Immediate selection still works. */ }
    },
  }),[language]);
  return <Context.Provider value={context}>{children}</Context.Provider>;
}
export const useLanguage=()=>useContext(Context);
