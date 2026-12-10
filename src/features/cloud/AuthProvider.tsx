import {createContext,useContext,useEffect,useState} from 'react';
import type {ReactNode} from 'react';
import type {Session,SupabaseClient} from '@supabase/supabase-js';
import {cloudConfigured,getCloudClient} from './client';
import {guest,pendingWorkspace} from './policy';

type Auth = {client?:SupabaseClient;session?:Session;ready:boolean;recovery:boolean;failed:boolean;
  owner:string;endRecovery:()=>void};
const AuthContext=createContext<Auth|undefined>(undefined);

export function AuthProvider({children}:{children:ReactNode}) {
  const [client,setClient]=useState<SupabaseClient>();
  const [session,setSession]=useState<Session>();
  const [ready,setReady]=useState(!cloudConfigured);
  const [failed,setFailed]=useState(false);
  const [recovery,setRecovery]=useState(false);
  useEffect(()=>{
    if (!cloudConfigured) return;
    let ended=false;
    const deadline=window.setTimeout(()=>{if (!ended) {setFailed(true);setReady(true);}},8000);
    let unsubscribe: (()=>void)|undefined;
    void getCloudClient()?.then((sdk)=>{
      if (ended) return;
      setClient(sdk);
      const {data:{subscription}}=sdk.auth.onAuthStateChange((event,value)=>{
        if (ended) return;
        window.clearTimeout(deadline);
        setFailed(false);
        setSession(value ?? undefined);
        if (event==='PASSWORD_RECOVERY') setRecovery(true);
        if (event==='SIGNED_OUT') setRecovery(false);
        setReady(true);
      });
      unsubscribe=()=>subscription.unsubscribe();
    }).catch(()=>{
      if (!ended) {setFailed(true);setReady(true);}
    });
    return ()=>{ended=true;window.clearTimeout(deadline);unsubscribe?.();};
  },[]);
  useEffect(()=>{
    if (!session?.expires_at) return;
    const expiry=session.expires_at*1000;
    // SDK refresh events replace this timer. Without a refresh, hide the account workspace.
    const timer=window.setTimeout(()=>{setSession(undefined);setRecovery(false);},Math.max(0,expiry-Date.now()+1000));
    return ()=>window.clearTimeout(timer);
  },[session]);
  const member=session && !session.user.is_anonymous ? session : undefined;
  return <AuthContext.Provider value={{client,session:member,ready,failed,recovery,
    owner:!ready?pendingWorkspace:member?.user.id??guest,endRecovery:()=>setRecovery(false)}}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context=useContext(AuthContext);
  if (!context) throw new Error('AuthProvider is required.');
  return context;
}
