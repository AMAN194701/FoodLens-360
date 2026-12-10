import { useSyncExternalStore } from 'react';

export const connected = () => typeof navigator === 'undefined' || navigator.onLine !== false;
function subscribe(callback: () => void) {
  window.addEventListener('online',callback);
  window.addEventListener('offline',callback);
  return () => {
    window.removeEventListener('online',callback);
    window.removeEventListener('offline',callback);
  };
}
export function useConnectivity() {
  return useSyncExternalStore(subscribe,connected,()=>true);
}
