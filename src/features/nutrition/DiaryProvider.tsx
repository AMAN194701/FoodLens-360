import {createContext,useContext,useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {workspaceKey} from '../cloud/policy';
import type {ComparisonProduct} from '../comparison/store';
import {diaryKey,newEntry,parseDiary,upsertEntry,removeEntry,saveTarget} from './store';
import type {Diary,DiaryEntry,EntryDraft,Target} from './store';
import {ConsumptionForm} from './ConsumptionForm';

type Edit={product:ComparisonProduct;draft:EntryDraft;editing:boolean};
type Context={
  diary:Diary;unavailable:boolean;open:(product:ComparisonProduct,profile?:string,origin?:EntryDraft['origin'])=>void;
  edit:(entry:DiaryEntry,duplicate?:boolean)=>void;remove:(id:string)=>void;target:(profile:string,target:Target,remove?:boolean)=>void;
};
const DiaryContext=createContext<Context|undefined>(undefined);

export function DiaryProvider({owner,children}:{owner:string;children:ReactNode}) {
  const key=workspaceKey(diaryKey,owner);
  const [state,setState]=useState(()=>{
    try{return {diary:parseDiary(localStorage.getItem(key)),unavailable:false};}
    catch{return {diary:parseDiary(null),unavailable:true};}
  });
  const [editor,setEditor]=useState<Edit>();
  const ref=useRef(state.diary);
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    function sync(event:StorageEvent) {
      if (event.key!==key&&event.key!==null) return;
      const diary=parseDiary(event.newValue);
      ref.current=diary;setState({diary,unavailable:false});
    }
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[key]);
  function commit(diary:Diary) {
    if(diary===ref.current) return false;
    ref.current=diary;
    try {localStorage.setItem(key,JSON.stringify(diary));setState({diary,unavailable:false});}
    catch{setState({diary,unavailable:true});}
    return true;
  }
  return <DiaryContext.Provider value={{...state,
    open:(product,profile='unassigned',origin=product.source?'catalogue':'scan')=>{
      setNotice('');setEditor({product,draft:newEntry(profile,origin),editing:false});
    },
    edit:(entry,duplicate=false)=>{
      const product=ref.current.snapshots[entry.snapshot];
      if(product) {setNotice('');setEditor({product,draft:duplicate?{...entry,id:crypto.randomUUID()}:entry,editing:!duplicate});}
    },
    remove:(id)=>{commit(removeEntry(ref.current,id));setNotice('Consumption entry deleted.');},
    target:(profile,target,remove)=>{commit(saveTarget(ref.current,profile,target,remove));},
  }}>
    {children}
    {editor&&<ConsumptionForm key={editor.draft.id} {...editor} cancel={()=>setEditor(undefined)}
      save={(draft)=>{
        if(!commit(upsertEntry(ref.current,draft,editor.editing?undefined:editor.product))) return false;
        setNotice(editor.editing?'Consumption entry updated.':'Consumption recorded.');
        setEditor(undefined);
        return true;
      }}/>}
    <span className="sr-only" role="status">{notice}</span>
  </DiaryContext.Provider>;
}
export function useDiary() {
  const value=useContext(DiaryContext);
  if (!value) throw new Error('Diary provider is required.');
  return value;
}
