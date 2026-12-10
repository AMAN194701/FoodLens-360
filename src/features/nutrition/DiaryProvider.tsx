import {createContext,useContext,useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import {workspaceKey} from '../cloud/policy';
import type {ComparisonProduct} from '../comparison/store';
import {diaryKey,newEntry,parseDiary,upsertEntry,removeEntry,saveTarget} from './store';
import type {Diary,DiaryEntry,EntryDraft,Target} from './store';
import {useLanguage} from '../i18n/LanguageProvider';
import {ConsumptionForm} from './ConsumptionForm';

type SaveOutcome = 'saved' | 'invalid' | 'unavailable';
type Edit={product:ComparisonProduct;draft:EntryDraft;editing:boolean};
type Context={
  diary:Diary;unavailable:boolean;open:(product:ComparisonProduct,profile?:string,origin?:EntryDraft['origin'])=>void;
  edit:(entry:DiaryEntry,duplicate?:boolean)=>void;remove:(id:string)=>boolean;target:(profile:string,target:Target,remove?:boolean)=>SaveOutcome;
};
const DiaryContext=createContext<Context|undefined>(undefined);

export function DiaryProvider({owner,children}:{owner:string;children:ReactNode}) {
  const {t}=useLanguage();
  const key=workspaceKey(diaryKey,owner);
  const [state,setState]=useState(()=>{
    try{return {diary:parseDiary(localStorage.getItem(key)),unavailable:false};}
    catch{return {diary:parseDiary(null),unavailable:true};}
  });
  const [editor,setEditor]=useState<Edit>();
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    function sync(event:StorageEvent) {
      if (event.key!==key&&event.key!==null) return;
      const diary=parseDiary(event.newValue);
      setState({diary,unavailable:false});
    }
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[key]);
  function commit(update: (current: Diary) => Diary): SaveOutcome {
    setNotice('');
    try {
      // Start from the latest durable state, including changes from another tab or a cloud copy.
      const current=parseDiary(localStorage.getItem(key));
      const diary=update(current);
      if (diary===current) return 'invalid';
      localStorage.setItem(key,JSON.stringify(diary));
      setState({diary,unavailable:false});
      return 'saved';
    } catch {
      setState((previous)=>({...previous,unavailable:true}));
      return 'unavailable';
    }
  }
  return <DiaryContext.Provider value={{...state,
    open:(product,profile='unassigned',origin=product.source?'catalogue':'scan')=>{
      setNotice('');setEditor({product,draft:newEntry(profile,origin),editing:false});
    },
    edit:(entry,duplicate=false)=>{
      const product=state.diary.snapshots[entry.snapshot];
      if(product) {setNotice('');setEditor({product,draft:duplicate?{...entry,id:crypto.randomUUID()}:entry,editing:!duplicate});}
    },
    remove:(id)=>{
      const saved=commit((current)=>removeEntry(current,id))==='saved';
      if (saved) setNotice('Consumption entry deleted on this device.');
      return saved;
    },
    target:(profile,target,remove)=>commit((current)=>saveTarget(current,profile,target,remove)),
  }}>
    {children}
    {editor&&<ConsumptionForm key={editor.draft.id} {...editor} cancel={()=>setEditor(undefined)}
      save={(draft)=>{
        const outcome=commit((current)=>upsertEntry(current,draft,editor.editing?undefined:editor.product));
        if (outcome!=='saved') return outcome;
        setNotice(editor.editing?'Consumption entry updated on this device.':'Consumption recorded on this device.');
        setEditor(undefined);
        return 'saved';
      }}/>}
    <span className="sr-only" role="status">{t(notice)}</span>
  </DiaryContext.Provider>;
}
export function useDiary() {
  const value=useContext(DiaryContext);
  if (!value) throw new Error('Diary provider is required.');
  return value;
}
