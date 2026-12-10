import hi from './hi.ts';
import gu from './gu.ts';

export const languages = { en:'English', hi:'हिन्दी', gu:'ગુજરાતી' } as const;
export type Language = keyof typeof languages;
export const languageKey = 'foodlens.language.v1';
const dictionaries: Record<Language,Record<string,string>> = { en:{}, hi, gu };
export function languageFrom(value: unknown): Language {
  return typeof value === 'string' && Object.hasOwn(languages,value) ? value as Language : 'en';
}
export function translate(language: Language,key: string,params?: Record<string,string|number>) {
  const dictionary = dictionaries[language];
  const message = Object.hasOwn(dictionary,key) ? dictionary[key]! : key;
  return params ? message.replace(/\{(\w+)\}/g,(wildcard,name:string)=>String(params[name] ?? wildcard)) : message;
}
export function formats(language: Language) {
  const locale = `${language}-IN`;
  const numbers = new Intl.NumberFormat(locale,{maximumSignificantDigits:8});
  const dates = new Intl.DateTimeFormat(locale,{dateStyle:'medium'});
  const times = new Intl.DateTimeFormat(locale,{timeStyle:'short'});
  const percents = new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:2});
  const plural = new Intl.PluralRules(locale);
  return {
    number: (value:number) => numbers.format(value),
    date: (value:Date) => dates.format(value),
    time: (value:Date) => times.format(value),
    percent: (value:number) => percents.format(value),
    currency: (value:number,currency:string) => new Intl.NumberFormat(locale,{style:'currency',currency}).format(value),
    plural: (value:number) => plural.select(value),
  };
}
