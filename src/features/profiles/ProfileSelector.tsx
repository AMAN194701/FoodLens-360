import { Select } from '../../components/Select';
import { Link } from 'react-router-dom';
import { useProfiles } from './ProfileProvider';

export function ProfileSelector({ manageLink = false }: { manageLink?: boolean }) {
  const { store, choose } = useProfiles();
  return (
    <div className="profile-select-row">
      <label className="field-label">
        Active nutrition profile
          <Select aria-label="Active nutrition profile" value={store.activeId} onChange={(event) => choose(event.target.value)}>
            <option value="">No profile</option>
            {store.profiles.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </Select>
      </label>
      {manageLink && <Link to="/profile" className="text-link">{store.profiles.length ? 'Manage profiles' : 'Create a profile'}</Link>}
    </div>
  );
}
