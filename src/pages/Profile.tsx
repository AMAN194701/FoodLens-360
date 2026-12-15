import { useLanguage } from '../features/i18n/LanguageProvider';
import { languages, languageFrom } from '../features/i18n/locale';
import { Select } from '../components/Select';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { CircleUserRound, Lock, Plus, UserRound, Users } from 'lucide-react';
import { EmptyState, IconTile, PageHeading, Panel, StatusPill } from '../components/ui';
import { ProfileAvatar } from '../features/profiles/ProfileAvatar';
import { resizeProfilePicture } from '../features/profiles/profile-picture';
import { imageAccept } from '../features/scanner/images';
import { useProfiles } from '../features/profiles/ProfileProvider';
import { ProfileSelector } from '../features/profiles/ProfileSelector';
import { allergyLabels, customLimit, goalLabels, nameLimit } from '../features/profiles/profiles';
import type { Allergy, Goal, NutritionProfile, ProfileDraft } from '../features/profiles/profiles';

export function Profile() {
  const {t:uiText, language, select}=useLanguage();
  const { store, storageUnavailable, choose, remove } = useProfiles();
  const [editor, setEditor] = useState<{ mode: 'create' } | { mode: 'edit'; id: string }>();
  const [message, setMessage] = useState('');
  const selected = editor?.mode === 'edit' ? store.profiles.find(({ id }) => id === editor.id) : undefined;

  return (
    <>
      <PageHeading
        icon={UserRound}
        label="Household Profiles"
        title={uiText("Who are you checking food for?")}
        actions={<>
          <Select aria-label={uiText("Language")} value={language} onChange={(event) => select(languageFrom(event.target.value))}>
            {Object.entries(languages).map(([key,name]) => <option key={key} value={key} lang={key}>{name}</option>)}
          </Select>
          {(store.profiles.length > 0 || editor) && (
            <button type="button" className="button primary" onClick={() => { setEditor({ mode: 'create' }); setMessage(''); }}>
              <Plus size={17} aria-hidden="true" /> {uiText("Add person")}
            </button>
          )}
        </>}
      >
        {uiText("Add each person once. Their goals and allergies change the answers you get.")}
      </PageHeading>
      <div className="household-toolbar">
        {store.profiles.length > 0 && <ProfileSelector />}
        <p className="muted household-privacy text-sm"><Lock size={15} aria-hidden="true" /> Pictures and profile preferences stay on this device unless you sync them in Account Settings.</p>
      </div>
      {storageUnavailable && <p className="muted mt-2" role="alert">{uiText("Browser storage is unavailable. The last saved profiles are still shown when available.")}</p>}
      {!store.profiles.length && !editor && (
        <EmptyState
          icon={Users}
          title="No household profiles yet"
          description="Add a profile to personalize Match Scores and highlight allergen conflicts on every scan."
          actions={<button type="button" className="button primary" onClick={() => { setEditor({ mode: 'create' }); setMessage(''); }}><Plus size={17} aria-hidden="true" /> {uiText("Add person")}</button>}
        />
      )}
      <p className="muted" role="status">{message}</p>
      {editor && (editor.mode === 'create' || selected) && (
        <ProfileEditor key={selected?.id ?? 'create'} profile={selected} onCancel={() => setEditor(undefined)}
          onSaved={() => { setEditor(undefined); setMessage(selected ? 'Changes saved on this device.' : 'Profile added.'); }} />
      )}
      {store.profiles.length > 0 && (
        <div className="profile-card-list" aria-label={uiText("Saved profiles")}>
          {store.profiles.map((profile) => (
            <Panel key={profile.id} className={`household-card ${store.activeId === profile.id ? "household-active" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <ProfileAvatar name={profile.name} picture={profile.picture} />
                  <div className="min-w-0 break-words">
                    <h3 className="font-semibold">{profile.name}</h3>
                    <p className="muted text-sm">{profile.allergies.length} {profile.allergies.length === 1 ? 'allergy' : 'allergies'} tracked</p>
                  </div>
                </div>
                <StatusPill tone={store.activeId === profile.id ? 'good' : 'neutral'}>{store.activeId === profile.id ? 'Active' : 'Saved'}</StatusPill>
              </div>
              {profile.goals.length > 0 && <ul className="household-goals" aria-label="Saved goals">
                {profile.goals.map((goal) => <li key={goal}>{uiText(goalLabels[goal])}</li>)}
              </ul>}
              <div className="mt-3 flex flex-wrap gap-2">
                {store.activeId !== profile.id && <button type="button" className="button primary" aria-label={`Switch to ${profile.name}`}
                  onClick={() => choose(profile.id)}>Switch</button>}
                <button type="button" className="button secondary" aria-label={`Edit Profile: ${profile.name}`} onClick={() => {
                  setEditor({ mode: 'edit', id: profile.id }); setMessage('');
                }}>Edit Profile</button>
                <button type="button" className="button secondary" aria-label={`Delete Profile: ${profile.name}`} onClick={() => {
                  if (!window.confirm(`Delete ${profile.name} from this browser?`)) return;
                  if (!remove(profile.id)) return;
                  if (editor?.mode === 'edit' && editor.id === profile.id) setEditor(undefined);
                  setMessage('Profile deleted.');
                }}>Delete Profile</button>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}

function createProfileId() {
  return window.crypto.randomUUID?.()
    ?? Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function ProfileEditor({ profile, onSaved, onCancel }: {
  profile?: NutritionProfile; onSaved: () => void; onCancel: () => void;
}) {
  const {t:uiText}=useLanguage();
  const { add, edit } = useProfiles();
  const [draft, setDraft] = useState<ProfileDraft>(() => profile
    ? { name: profile.name, goals: profile.goals, allergies: profile.allergies, custom: profile.custom, picture: profile.picture }
    : { name: '', goals: ['balanced'], allergies: [], custom: '' });
  const [error, setError] = useState('');
  const [preparing, setPreparing] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.name.trim()) { setError('Enter a profile name.'); return; }
    if (preparing) return;
    if (profile ? edit(profile.id, draft) : add(createProfileId(), draft)) {
      setError('');
      onSaved();
    } else {
      setError('This profile could not be saved. Check browser storage and available profile slots, then try again.');
    }
  }

  return (
    <Panel className="p-6">
      <IconTile icon={CircleUserRound} />
      <h2 className="mt-4">{profile ? 'Edit Existing Profile' : 'Create New Profile'}</h2>
      <form className="profile-form" onSubmit={submit}>
        <div className="profile-picture-editor">
          <ProfileAvatar name={draft.name} picture={draft.picture} />
          <label className="button secondary file-button">
            {draft.picture ? 'Replace picture' : 'Upload picture'}
            <input type="file" accept={imageAccept} className="sr-only" disabled={preparing} onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (!file) return;
              setPreparing(true); setError('');
              try {
                const picture = await resizeProfilePicture(file);
                setDraft((current) => ({ ...current, picture }));
              } catch (failure) {
                setError(failure instanceof Error ? failure.message : 'This picture could not be opened.');
              } finally {
                setPreparing(false);
              }
            }} />
          </label>
          {draft.picture && <button type="button" className="button secondary" disabled={preparing}
            onClick={() => setDraft((current) => ({ ...current, picture: undefined }))}>Remove picture</button>}
          {preparing && <p className="muted" role="status">Resizing picture…</p>}
        </div>
        <label className="field-label">{uiText("Profile name")}<input className="field" value={draft.name} maxLength={nameLimit} required onChange={(event) => {
            setDraft({ ...draft, name: event.target.value }); setError('');
          }} />
        </label>
        <fieldset>
          <legend>Nutrition goals and preferences</legend>
          <p className="muted">Choose any combination that fits you.</p>
          <div className="profile-options">
            {(Object.keys(goalLabels) as Goal[]).map((goal) => (
              <label key={goal}><input type="checkbox" checked={draft.goals.includes(goal)} onChange={(event) => {
                setDraft({ ...draft, goals: event.target.checked ? [...draft.goals, goal] : draft.goals.filter((item) => item !== goal) });
              }} />{uiText(goalLabels[goal])}</label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Food allergies</legend>
          <p className="muted">Select all that apply. This list is not exhaustive.</p>
          <div className="profile-options allergy-options">
            {(Object.keys(allergyLabels) as Allergy[]).map((allergy) => (
              <label key={allergy}><input type="checkbox" checked={draft.allergies.includes(allergy)} onChange={(event) => {
                setDraft({ ...draft, allergies: event.target.checked ? [...draft.allergies, allergy] : draft.allergies.filter((item) => item !== allergy) });
              }} />{uiText(allergyLabels[allergy])}</label>
            ))}
          </div>
        </fieldset>
        <label className="field-label profile-custom">{uiText("Custom dietary preferences")}<textarea className="field" value={draft.custom} maxLength={customLimit} rows={3}
            placeholder="For example, prefer whole grains"
            onChange={(event) => setDraft({ ...draft, custom: event.target.value })} />
        </label>
        {error && <p role="alert">{uiText(error)}</p>}
        <div className="flex flex-wrap gap-3">
          <button type="submit" className="button primary" disabled={preparing}>{profile ? 'Save Changes' : 'Save Profile'}</button>
          <button type="button" className="button secondary" onClick={onCancel}>{uiText("Cancel")}</button>
        </div>
      </form>
    </Panel>
  );
}
