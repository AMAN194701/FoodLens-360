export const goalLabels = {
  balanced: 'General balanced nutrition',
  high_protein: 'High-protein preference',
  fitness: 'Fitness goals',
  lower_sugar: 'Lower-sugar preference',
  lower_sodium: 'Lower-sodium preference',
  weight_management: 'Weight management goals',
  higher_fibre: 'Higher-fibre preference',
  vegetarian: 'Vegetarian dietary preference',
  micronutrients: 'Vitamin and mineral preference',
} as const;

export const allergyLabels = {
  milk: 'Milk',
  egg: 'Eggs',
  wheat: 'Wheat',
  soy: 'Soy',
  peanuts: 'Peanuts',
  tree_nuts: 'Tree nuts',
  fish: 'Fish',
  crustaceans: 'Crustaceans',
  molluscs: 'Molluscs',
  sesame: 'Sesame',
  mustard: 'Mustard',
  celery: 'Celery',
  lupin: 'Lupin',
  sulfites: 'Sulfites',
} as const;

export type Goal = keyof typeof goalLabels;
export type Allergy = keyof typeof allergyLabels;

export type ProfileDraft = { name: string; goals: Goal[]; allergies: Allergy[]; custom: string; picture?: string };
export type NutritionProfile = ProfileDraft & { id: string };
export type ProfileStore = { version: 1; activeId: string; profiles: NutritionProfile[] };

export const storageKey = 'foodlens.nutrition-profiles.v1';
export const nameLimit = 50;
export const customLimit = 500;
export const pictureLimit = 90_000;

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function text(value: unknown, limit: number) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function selections<Key extends string>(value: unknown, labels: Record<Key, string>): Key[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((key): key is Key => typeof key === 'string' && Object.hasOwn(labels, key)))]
    : [];
}

function profileFrom(value: unknown): NutritionProfile | undefined {
  const data = record(value);
  const name = text(data?.name, nameLimit);
  if (!data || !name || typeof data.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(data.id)) return;
  const picture = typeof data.picture === 'string' && data.picture.length <= pictureLimit
    && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(data.picture) ? data.picture : undefined;
  return {
    ...(picture ? { picture } : {}),
    id: data.id, name,
    goals: selections(data.goals, goalLabels),
    allergies: selections(data.allergies, allergyLabels),
    custom: text(data.custom, customLimit),
  };
}

export function parseProfileStore(raw: string | null): ProfileStore {
  const empty: ProfileStore = { version: 1, activeId: '', profiles: [] };
  if (!raw) return empty;
  try {
    const data = record(JSON.parse(raw));
    if (data?.version !== 1 || !Array.isArray(data.profiles)) return empty;
    const seen = new Set<string>();
    const profiles = data.profiles.flatMap((entry) => {
      const profile = profileFrom(entry);
      if (!profile || seen.has(profile.id)) return [];
      seen.add(profile.id);
      return [profile];
    });
    return selectProfile({ ...empty, profiles }, typeof data.activeId === 'string' ? data.activeId : '');
  } catch {
    return empty;
  }
}

export function selectProfile(store: ProfileStore, id: string): ProfileStore {
  return !id || store.profiles.some((profile) => profile.id === id) ? { ...store, activeId: id } : store;
}

export function saveProfile(store: ProfileStore, id: string, draft: ProfileDraft): ProfileStore {
  const profile = profileFrom({ ...draft, id });
  if (!profile) return store;
  const editing = store.profiles.some((entry) => entry.id === id);
  return {
    ...store, activeId: id,
    profiles: editing ? store.profiles.map((entry) => entry.id === id ? profile : entry) : [...store.profiles, profile],
  };
}

export function removeProfile(store: ProfileStore, id: string): ProfileStore {
  return {
    ...store,
    activeId: store.activeId === id ? '' : store.activeId,
    profiles: store.profiles.filter((profile) => profile.id !== id),
  };
}

export function addProfile(store: ProfileStore, id: string, draft: ProfileDraft) {
  return store.profiles.some((entry) => entry.id === id) ? store : saveProfile(store, id, draft);
}

export function editProfile(store: ProfileStore, id: string, draft: ProfileDraft) {
  const profile = profileFrom({ ...draft, id });
  if (!profile || !store.profiles.some((entry) => entry.id === id)) return store;
  return { ...store, profiles: store.profiles.map((entry) => entry.id === id ? profile : entry) };
}

export function profileInitials(name: string) {
  const words = name.trim().split(/\s+/u).filter(Boolean);
  return [words[0], words.length > 1 ? words.at(-1) : undefined]
    .flatMap((word) => word ? [...word].slice(0, 1) : []).join('').toUpperCase() || 'FL';
}
