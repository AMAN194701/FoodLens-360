import {useEffect,useState} from 'react';
import {Download} from 'lucide-react';
import {useConnectivity} from './connectivity';
import {useLanguage} from '../i18n/LanguageProvider';

type InstallPrompt = Event & {prompt:()=>Promise<unknown>};
export function PwaControls() {
  const {t}=useLanguage();
  const online=useConnectivity();
  const [prompt,setPrompt]=useState<InstallPrompt>();
  const [waiting,setWaiting]=useState<ServiceWorker>();
  const [activating,setActivating]=useState(false);
  useEffect(()=>{
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    const beforeInstall=(event:Event)=>{event.preventDefault();setPrompt(event as InstallPrompt);};
    const installed=()=>setPrompt(undefined);
    window.addEventListener('beforeinstallprompt',beforeInstall);
    window.addEventListener('appinstalled',installed);
    let active=true;
    let cleanup=()=>{};
    void navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then((registration)=>{
      if (!active) return;
      const update=()=>{
        if (registration.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting);
      };
      const installing=()=>{
        const worker=registration.installing;
        if (worker) worker.addEventListener('statechange',update,{signal:listener.signal});
      };
      const listener=new AbortController();
      registration.addEventListener('updatefound',installing,{signal:listener.signal});
      const check=()=>void registration.update().catch(()=>{});
      const refresh=()=>{if(!document.hidden && navigator.onLine) check();};
      document.addEventListener('visibilitychange',refresh,{signal:listener.signal});
      window.addEventListener('online',check,{signal:listener.signal});
      cleanup=()=>listener.abort();
      installing();
      update();
    }).catch(()=>{ /* Browsers may disallow service workers. Local tools still work. */ });
    return ()=>{active=false;cleanup();window.removeEventListener('beforeinstallprompt',beforeInstall);window.removeEventListener('appinstalled',installed);};
  },[]);
  if (online && !prompt && !waiting) return null;
  return <div className="offline-controls muted text-sm" aria-label={t('Offline and installation')}>
    {!online && <p role="status">{t('You are offline. Saved records and local tools still work.')}</p>}
    {prompt && <button type="button" className="text-link inline-flex items-center gap-1" onClick={()=>{
      setPrompt(undefined);
      void prompt.prompt().catch(()=>{});
    }}><Download size={15} aria-hidden="true"/>{t('Install FoodLens')}</button>}
    {waiting && <div className="flex flex-wrap gap-2 items-center">
      <p role="status">{t('An update is ready.')} {t('Save your edits before restarting.')}</p>
      <button className="button secondary" type="button" disabled={activating} onClick={()=>{
        setActivating(true);
        const reload=()=>location.reload();
        navigator.serviceWorker.addEventListener('controllerchange',reload,{once:true});
        window.setTimeout(()=>{navigator.serviceWorker.removeEventListener('controllerchange',reload);setActivating(false);},8000);
        waiting.postMessage('FOODLENS_ACTIVATE');
      }}>{t('Restart to update')}</button>
    </div>}
  </div>;
}
