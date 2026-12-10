import {formats,translate} from './locale.ts';
import type {Language} from './locale.ts';

/** App-owned answer templates only. Original evidence is rendered separately. */
export function coachDisplay(language:Language,text:string) {
  if (language==='en') return text;
  const t=(key:string,params?:Record<string,string|number>)=>translate(language,key,params);
  let match=text.match(/^Here are the readable amounts for (.+)\.$/);
  if(match?.[1]) return t('Here are the readable amounts for {product}.',{product:match[1]});
  match=text.match(/^The amount of (.+) is unavailable\. (The available label readings conflict\.|The selected evidence has no readable amount for this nutrient\.)$/);
  if(match?.[1] && match[2]) return `${t('The amount of {nutrient} is unavailable.',{nutrient:t(match[1])})} ${t(match[2])}`;
  match=text.match(/^(Provisional )?Match Score: (\d+)\/100\.$/);
  if(match?.[2]) return t(match[1]?'Provisional Match Score: {score}/100.':'Match Score: {score}/100.',{score:formats(language).number(Number(match[2]))});
  match=text.match(/^Recorded nutrition · (\d+) of (\d+) days logged\.$/);
  if(match?.[1] && match[2]) return t('Recorded nutrition · {logged} of {days} days logged.',{logged:match[1],days:match[2]});
  match=text.match(/^([^:]+): (.+) · (\d+) of (\d+) entries\.$/);
  if(match?.[1] && match[2] && match[3] && match[4]) return t('{nutrient}: {amount} · {covered} of {total} entries.',
    {nutrient:t(match[1]),amount:match[2],covered:match[3],total:match[4]});
  match=text.match(/^(Protein|Fibre|Total sugars|Added sugars|Sodium|Fat|Carbohydrates|Energy|Calcium|Iron): (.+?) · (.+)$/);
  if(match?.[1] && match[2] && match[3]) return `${t(match[1])}: ${match[2]} · ${t(match[3])}`;
  return t(text);
}
