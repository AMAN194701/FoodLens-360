import { profileInitials } from './profiles';

export function ProfileAvatar({ name, picture }: { name: string; picture?: string }) {
  return (
    <span className="profile-avatar" aria-hidden="true">
      {picture ? <img src={picture} alt="" /> : profileInitials(name)}
    </span>
  );
}
