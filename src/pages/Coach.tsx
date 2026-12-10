import { useConnectivity } from '../features/offline/connectivity';
import { localizedQuestion } from '../features/i18n/coach';
import { coachDisplay } from '../features/i18n/coach-display';
import { useLanguage } from '../features/i18n/LanguageProvider';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Plus, Send, Sparkles, Square } from 'lucide-react';
import { IconTile, PageHeading, Panel } from '../components/ui';
import { Select } from '../components/Select';
import { questionLimit } from '../../shared/coach';
import type { CoachTool } from '../../shared/coach';
import { useAuth } from '../features/cloud/AuthProvider';
import { historyKey, parseHistory } from '../features/cloud/history';
import { workspaceKey } from '../features/cloud/policy';
import { useBasket } from '../features/basket/BasketProvider';
import { useComparison } from '../features/comparison/ComparisonProvider';
import { productIdentity } from '../features/comparison/compare';
import { useDiary } from '../features/nutrition/DiaryProvider';
import { localDay } from '../features/nutrition/store';
import { useProfiles } from '../features/profiles/ProfileProvider';
import { useCoachHandoff } from '../features/coach/handoff';
import { coachHistoryKey, historyState } from '../features/coach/history';
import type { ChatHistory, SavedTurn } from '../features/coach/history';
import type { EvidenceAnswer } from '../features/coach/evidence';
import { coachTurn } from '../features/coach/orchestration';
import { cachedCatalogue } from '../features/alternatives/catalogue-client';
import { inferredCategory } from '../features/alternatives/rank';

type Turn = SavedTurn & { data?: EvidenceAnswer; ai?: boolean; details?: boolean };
const actionLabels = { '/comparison':'Open Product Comparison', '/basket':'Open Grocery Basket', '/nutrition':'Open Nutrition Dashboard',
  '/profile':'Manage Nutrition Profiles', '/history':'Open Saved Products', '/scanner':'Open Food Scanner / Find Alternatives' };
const uid = (): string => crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint32Array(4))].join('-');
function productTitle(product: { result: Parameters<typeof productIdentity>[0] }) {
  const {name,brand,variant} = productIdentity(product.result);
  return [name,brand,variant && !name.toLowerCase().includes(variant.toLowerCase()) ? variant : ''].filter(Boolean).join(' · ');
}

export function Coach() {
  const {t:uiText,language}=useLanguage();
  const {owner} = useAuth();
  const online=useConnectivity();
  const {attachment, attach} = useCoachHandoff();
  const {products} = useComparison();
  const {basket} = useBasket();
  const {diary} = useDiary();
  const {store,activeProfile} = useProfiles();
  const storageKey = coachHistoryKey(owner);
  const [history,setHistory] = useState(() => {
    try { return historyState(localStorage.getItem(storageKey)); } catch { return historyState(null); }
  });
  const [saved] = useState(() => {
    try {return parseHistory(localStorage.getItem(workspaceKey(historyKey,owner)));} catch {return [];}
  });
  const [id,setId] = useState(uid);
  const [turns,setTurns] = useState<Turn[]>([]);
  const [query,setQuery] = useState('');
  const [selected,setSelected] = useState(attachment.product ? 'current' : '');
  const [profileChoice,setProfileChoice] = useState(attachment.corrections ? 'active' : '');
  const [withComparison,setWithComparison] = useState(false);
  const [withBasket,setWithBasket] = useState(!!attachment.proposal);
  const [withDiary,setWithDiary] = useState(false);
  const [withProposal,setWithProposal] = useState(!!attachment.proposal);
  const [day,setDay] = useState(localDay);
  const [consent,setConsent] = useState(false);
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const [cooldown,setCooldown] = useState(0);
  const [confirmation,setConfirmation] = useState<'clear'|'disable'|undefined>();
  const running = useRef<AbortController | undefined>(undefined);
  const prior = useRef<{ question: string; tool: CoachTool } | undefined>(undefined);
  const composer = useRef<HTMLTextAreaElement>(null);
  const latest = useRef<HTMLDivElement>(null);
  const profile = profileChoice === 'active' ? activeProfile : store.profiles.find(({id})=>id===profileChoice);
  const product = selected === 'current' ? attachment.product : saved.find(({id})=>id===selected)?.product;
  const proposal = withProposal && attachment.proposal?.original === basket ? attachment.proposal : undefined;
  const suggestions = [
    ...(product ? ['Explain the selected product','Is its marketing claim supported?','Are there better alternatives?'] : []),
    ...(product && profile ? ['Explain my Match Score'] : []),
    ...(withComparison ? ['Compare my selected products'] : []),
    ...(withBasket ? ['Review my grocery budget'] : []),
    ...(proposal ? ['Why was this basket substitution recommended?'] : []),
    ...(withDiary && profile ? ['How much protein have I recorded this week?','Which products contributed most to my recorded added sugar today?'] : []),
    'What does INS 102 mean?', 'What is dietary fibre?',
  ];

  useEffect(() => () => running.current?.abort(), []);
  useEffect(() => { if (turns.length) latest.current?.scrollIntoView({block:'nearest'}); }, [turns.length]);
  useEffect(() => {
    prior.current = undefined;
    if (!running.current) return;
    running.current.abort();
    running.current = undefined;
    setBusy(false);
    setNotice('Context changed. Ask again to use the updated records.');
  }, [product,profile,products,basket,diary,day,withBasket,withComparison,withDiary,withProposal]);

  function persist(value: ChatHistory) {
    setHistory(value);
    try {
      if (value.enabled) localStorage.setItem(storageKey,JSON.stringify(value));
      else localStorage.removeItem(storageKey);
    } catch {setNotice('Browser storage is unavailable. Changes apply to this open page only.');}
  }

  function stop() {
    running.current?.abort();
    running.current = undefined;
    setBusy(false);
  }

  function openConversation(openId = uid(), messages: Turn[] = []) {
    stop();
    setId(openId);
    setTurns(messages);
    setQuery('');
    prior.current = undefined;
    setNotice('');
    composer.current?.focus();
  }

  async function ask(question: string) {
    const clean = question.trim();
    if (!clean || clean.length > questionLimit || running.current) return;
    const job = new AbortController();
    running.current = job;
    setBusy(true);
    setNotice('');
    setQuery('');
    const category = product ? inferredCategory(product.result) : '';
    const candidates = product ? [...saved.map(({product})=>product),...cachedCatalogue(category)] : [];
    try {
      const turn = await coachTurn(clean,{product,profile,candidates,corrections:selected === 'current' ? attachment.corrections : undefined,comparison:withComparison?products:undefined,
        knownProducts:[...saved.map(({product})=>product),...products],knownProfiles:store.profiles,
        basket:withBasket?basket:undefined,diary:withDiary?diary:undefined,day,proposal},
      {signal:job.signal,consent:consent&&online,localQuestion:localizedQuestion(clean),previous:prior.current,paused:cooldown>Date.now()});
      if (job.signal.aborted) return;
      if (turn.retryAfter) setCooldown(Date.now() + turn.retryAfter * 1000);
      if (turn.notice) setNotice(turn.notice);
      if (turn.tool) prior.current = {question:localizedQuestion(clean),tool:turn.tool};
      if (!turn.tool && /[\u0900-\u097f\u0a80-\u0aff]/.test(clean) && !turn.ai && localizedQuestion(clean)===clean) setNotice('Local language support covers selected questions. Try a nutrient, label value, or INS code.');
      const evidence: EvidenceAnswer = turn.result;
      const answer = [evidence.answer,...(evidence.facts ?? []),evidence.limitation].filter(Boolean).join('\n').slice(0,3200);
      const next = [...turns,{question:clean,answer,data:turn.result,ai:turn.ai,details:turn.details}].slice(-12);
      setTurns(next);
      if (history.enabled) {
        const previous = history.conversations.find((item)=>item.id===id);
        persist({ ...history, conversations: [{id,title:previous?.title ?? clean.slice(0,70),
          turns:next.map(({question,answer})=>({question,answer}))}, ...history.conversations.filter((item)=>item.id!==id)].slice(0,8) });
      }
    } catch {
      if (!job.signal.aborted) setNotice('The coach could not finish this question. Try again or change the attached records.');
    } finally {
      if (running.current === job) {running.current = undefined;setBusy(false);}
    }
  }

  function submit(event: FormEvent) { event.preventDefault(); void ask(query); }

  return <>
    <PageHeading title={uiText("FoodLens AI Coach")}>{uiText("Ask about packaged foods, compare label evidence, and understand your recorded nutrition.")}</PageHeading>
    <div className="grid gap-4 xl:grid-cols-[minmax(15rem,21rem)_minmax(0,1fr)]">
      <aside className="space-y-4 min-w-0" aria-label="Coach controls">
        <Panel className="p-4">
          <h2>{uiText("Attach context")}</h2>
          <p className="muted mt-1">Only selected records can inform the answer. Attached records stay in this browser.</p>
          <div className="grid gap-3 mt-3">
            <label className="grid gap-1">{uiText("Product")}<Select value={selected} onChange={(event)=>setSelected(event.target.value)}>
                <option value="">No product attached</option>
                {attachment.product && <option value="current">Current scan · {productTitle(attachment.product)}</option>}
                {saved.map((item)=><option key={item.id} value={item.id}>{productTitle(item.product)}</option>)}
              </Select>
            </label>
            {attachment.product && <button className="text-link text-left" type="button" onClick={()=>{setSelected('');attach({proposal:attachment.proposal});}}>Detach current scan</button>}
            <label className="grid gap-1">{uiText("Nutrition profile")}<Select value={profileChoice} onChange={(event)=>setProfileChoice(event.target.value)}>
                <option value="">No profile attached</option>
                {activeProfile && <option value="active">Follow active profile · {activeProfile.name}</option>}
                {store.profiles.map((item)=><option key={item.id} value={item.id}>{item.name}</option>)}
              </Select>
            </label>
            {products.length >= 2 && <label><input type="checkbox" checked={withComparison} onChange={(event)=>setWithComparison(event.target.checked)}/> Current comparison ({products.length})</label>}
            {!!basket.items.length && <label><input type="checkbox" checked={withBasket} onChange={(event)=>setWithBasket(event.target.checked)}/> Current grocery basket</label>}
            {attachment.proposal?.original === basket && <label><input type="checkbox" checked={withProposal} onChange={(event)=>setWithProposal(event.target.checked)}/> Optimization proposal</label>}
            {profile && <label><input type="checkbox" checked={withDiary} onChange={(event)=>setWithDiary(event.target.checked)}/> Diary and daily targets for this profile</label>}
            {profile && withDiary && <label className="grid gap-1">Diary date <input type="date" value={day} onChange={(event)=>setDay(event.target.value || localDay())}/></label>}
          </div>
        </Panel>
        <Panel className="p-4">
          <h2>{uiText("Privacy and history")}</h2>
          <label className="flex items-start gap-2 mt-2"><input className="mt-1" type="checkbox" checked={consent} onChange={(event)=>{
            if (!event.target.checked) stop();
            setConsent(event.target.checked);
          }}/> {uiText("Send my typed questions to Gemini for interpretation")}</label>
          <p className="muted mt-1 text-sm">Sends your question and available topic names. Keep personal, confidential, and sensitive information out of sent questions. Google may use free-tier submissions to improve its products. Profiles, allergies, diary records and attachments are processed locally.</p>
          <label className="flex items-start gap-2 mt-3"><input className="mt-1" type="checkbox" checked={history.enabled} disabled={busy} onChange={(event)=>{
            if (event.target.checked) persist({version:1,enabled:true,conversations:[]});
            else if (history.conversations.length) setConfirmation('disable');
            else persist({version:1,enabled:false,conversations:[]});
          }}/> {uiText("Save chat history on this device")}</label>
          {confirmation && <div className="mt-3" role="group" aria-label="Confirm chat history deletion">
            <p>Remove all saved coach conversations for this workspace?</p>
            <button className="button secondary mt-2" type="button" onClick={()=>{
              openConversation();
              persist({version:1,enabled:confirmation==='clear',conversations:[]});
              setConfirmation(undefined);
            }}>Remove saved chats</button>
            <button className="text-link ml-2" type="button" onClick={()=>setConfirmation(undefined)}>{uiText("Cancel")}</button>
          </div>}
          {history.enabled && !!history.conversations.length && <div className="mt-3 space-y-2">
            {history.conversations.map((chat) => <div key={chat.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-center">
              <button className="text-link text-left truncate" title={chat.title} type="button" aria-current={chat.id===id?'true':undefined} onClick={()=>openConversation(chat.id,chat.turns)}>{chat.title}</button>
              <button className="text-link" type="button" disabled={busy} aria-label={`Delete ${chat.title}`} onClick={()=>{
                if (chat.id===id) openConversation();
                persist({...history,conversations:history.conversations.filter((item)=>item.id!==chat.id)});
              }}>{uiText("Delete")}</button>
              {chat.id===id && <label className="col-span-2 grid gap-1 text-sm">Rename conversation
                <input value={chat.title} disabled={busy} maxLength={80} onChange={(event)=>persist({...history,
                  conversations:history.conversations.map((item)=>item.id===id?{...item,title:event.target.value}:item)})}/>
              </label>}
            </div>)}
            <button className="text-link" type="button" disabled={busy} onClick={()=>setConfirmation('clear')}>Clear saved conversations</button>
          </div>}
        </Panel>
      </aside>
      <Panel className="min-w-0 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3"><IconTile icon={Sparkles}/><div><h2>{uiText("Nutrition conversation")}</h2><p className="muted text-sm">{consent?'Gemini question interpretation enabled':'Local answers'}</p></div></div>
          <button className="button secondary" type="button" onClick={()=>openConversation()}><Plus size={17} aria-hidden="true"/> {uiText("New conversation")}</button>
        </div>
        {!turns.length && <div className="mt-5"><p>{uiText("Try a question")}</p><div className="mt-2 flex flex-wrap gap-2">
          {suggestions.map((question)=><button type="button" className="button secondary text-left" key={question} disabled={busy} onClick={()=>void ask(question)}>{question}</button>)}
        </div></div>}
        <ol className="mt-5 space-y-5 list-none" aria-label="Conversation">
          {turns.map((turn,index) => <li key={index} className="border-t pt-4 break-words">
            <p className="font-semibold">You</p><p className="mb-3 whitespace-pre-wrap">{turn.question}</p>
            <h3>{uiText("FoodLens Coach")}</h3>
            {turn.ai && <p className="muted text-sm">Question interpreted with Gemini · Answer grounded in FoodLens evidence</p>}
            <p className="whitespace-pre-wrap mt-1">{turn.data ? coachDisplay(language,turn.data.answer) : turn.answer}</p>
            {!!turn.data?.products?.length && <ul className="mt-2 flex flex-wrap gap-2" aria-label="Referenced products">{turn.data.products.map((name,index)=>
              <li className="button secondary py-1" key={index}>{name}</li>)}</ul>}
            {!!turn.data?.facts?.length && <ul className="list-disc pl-5 mt-2 space-y-1">{turn.data.facts.map((fact,index)=><li key={index}>{coachDisplay(language,fact)}</li>)}</ul>}
            {turn.data?.limitation && <p className="muted mt-2 text-sm">{uiText(turn.data.limitation)}</p>}
            {!!(turn.data?.evidence?.length || turn.data?.sources?.length) && <details className="mt-3" open={turn.details || undefined}>
              <summary className="cursor-pointer font-medium"><BookOpen className="inline mr-2" size={16} aria-hidden="true"/>{uiText("Sources and original evidence")}</summary>
              <ul className="mt-2 space-y-2">{turn.data.sources?.map(({title,url})=><li key={url}><a className="text-link" href={url} target="_blank" rel="noopener noreferrer">{title}</a></li>)}
                {turn.data.evidence?.map(({photo,evidence},index)=><li key={index} className="muted text-sm">{photo && !turn.data?.sources?.some(({url})=>url.includes('openfoodfacts.org/product/')) ? `Photo ${photo} · ` : ''}{evidence}</li>)}
              </ul>
            </details>}
            {turn.data?.route && <Link to={turn.data.route} className="text-link inline-block mt-3">{actionLabels[turn.data.route]}</Link>}
          </li>)}
        </ol>
        <div ref={latest} role="status" aria-live="polite" className="mt-4 muted">{busy?'Preparing an evidence-based answer…':uiText(notice)}</div>
        <form className="mt-4" onSubmit={submit}>
          <label className="grid gap-2">{uiText("Your question")}<textarea className="w-full min-w-0" ref={composer} value={query} onChange={(event)=>setQuery(event.target.value)} maxLength={questionLimit} rows={3}
              placeholder="Ask about a label, an ingredient, or an attached FoodLens record"/>
          </label>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <button className="button primary" disabled={busy || !query.trim()} type="submit"><Send size={17} aria-hidden="true"/> {uiText("Send")}</button>
            {busy && <button className="button secondary" type="button" onClick={()=>{stop();setNotice('Answer stopped.');}}><Square size={16} aria-hidden="true"/> {uiText("Stop")}</button>}
          </div>
        </form>
      </Panel>
    </div>
  </>;
}
