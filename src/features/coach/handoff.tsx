import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { resizeProfilePicture } from '../profiles/profile-picture';
import type { CoachContext } from './evidence';

type Attachment = Pick<CoachContext,'product'|'corrections'>;
const Context = createContext<{ attachment: Attachment; attach: (value: Attachment) => void } | null>(null);
export function CoachHandoff({children}: {children: ReactNode}) {
  const [attachment, attach] = useState<Attachment>({});
  return <Context.Provider value={{attachment,attach}}>{children}</Context.Provider>;
}
export function useCoachHandoff() {
  const context = useContext(Context);
  if (!context) throw new Error('Coach workspace is missing.');
  return context;
}
export function AskCoach({ attachment, files, children }: { attachment: Attachment; files?: File[]; children: ReactNode }) {
  const { attach } = useCoachHandoff();
  const navigate = useNavigate();
  return <button type="button" className="button secondary" onClick={() => {
    const first = files?.[0];
    if (first && attachment.product && !attachment.product.thumbnail) {
      void resizeProfilePicture(first).then((thumbnail) => {
        attach({ ...attachment, product: { ...attachment.product!, thumbnail } });
      }).catch(() => {});
    }
    attach(attachment);
    navigate('/coach');
  }}>{children}</button>;
}
