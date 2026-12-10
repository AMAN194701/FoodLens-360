import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CoachContext } from './evidence';

type Attachment = Pick<CoachContext,'product'|'proposal'|'corrections'>;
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
export function AskCoach({ attachment, children }: { attachment: Attachment; children: ReactNode }) {
  const { attach } = useCoachHandoff();
  const navigate = useNavigate();
  return <button type="button" className="button secondary" onClick={() => {
    attach(attachment);
    navigate('/coach');
  }}>{children}</button>;
}
