import { guest, workspaceKey } from '../cloud/policy';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { addProfile, editProfile, parseProfileStore, removeProfile, selectProfile, storageKey } from './profiles';
import type { NutritionProfile, ProfileDraft, ProfileStore } from './profiles';

type ProfileContextValue = {
  store: ProfileStore;
  activeProfile: NutritionProfile | undefined;
  storageUnavailable: boolean;
  choose: (id: string) => void;
  add: (id: string, draft: ProfileDraft) => boolean;
  edit: (id: string, draft: ProfileDraft) => boolean;
  remove: (id: string) => void;
};

const ProfileContext = createContext<ProfileContextValue | undefined>(undefined);

function loadProfiles(key:string) {
  try {
    return { store: parseProfileStore(window.localStorage.getItem(key)), unavailable: false };
  } catch {
    return { store: parseProfileStore(null), unavailable: true };
  }
}

export function ProfileProvider({ children, owner=guest }: { children: ReactNode; owner?:string }) {
  const key=workspaceKey(storageKey,owner);
  const [data, setData] = useState(()=>loadProfiles(key));
  const current = useRef(data.store);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== key && event.key !== null) return;
      const store = parseProfileStore(event.newValue);
      current.current = store;
      setData({ store, unavailable: false });
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);

  function persist(store: ProfileStore) {
    if (store === current.current) return;
    current.current = store;
    try {
      window.localStorage.setItem(key, JSON.stringify(store));
      setData({ store, unavailable: false });
    } catch {
      setData({ store, unavailable: true });
    }
  }

  function applyProfileChange(store: ProfileStore) {
    if (store === current.current) return false;
    persist(store);
    return true;
  }

  return (
    <ProfileContext.Provider value={{
      store: data.store,
      activeProfile: data.store.profiles.find(({ id }) => id === data.store.activeId),
      storageUnavailable: data.unavailable,
      choose: (id) => persist(selectProfile(current.current, id)),
      add: (id, draft) => applyProfileChange(addProfile(current.current, id, draft)),
      edit: (id, draft) => applyProfileChange(editProfile(current.current, id, draft)),
      remove: (id) => persist(removeProfile(current.current, id)),
    }}>
      {children}
    </ProfileContext.Provider>
  );
}

export function useProfiles() {
  const context = useContext(ProfileContext);
  if (!context) throw new Error('Nutrition profile provider is missing');
  return context;
}
