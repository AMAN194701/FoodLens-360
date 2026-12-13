import { AskCoach } from '../coach/handoff';
import type { SuccessfulScan } from '../comparison/store';
import { useEffect, useState } from 'react';
import type { ManualAmount } from './match-score';
import { UserRound } from 'lucide-react';
import type { LabelResult } from '../../../shared/result-view';
import { useProfiles } from './ProfileProvider';
import { PersonalAllergenAlerts } from './PersonalAllergenAlerts';
import { profileLabelNotes } from './profile-label-notes';
import { MatchScore } from './MatchScore';

export function ProfileLabelCheck({ result, limited = false, scan }: { result: LabelResult; limited?: boolean; scan?: SuccessfulScan }) {
  const { activeProfile } = useProfiles();
  const [manual, setManual] = useState<ManualAmount[]>([]);
  useEffect(() => { setManual([]); }, [result.nutrients, result.nutrientConflicts]);
  if (!activeProfile) return null;
  const notes = profileLabelNotes(activeProfile, result.readings, result.nutrients);

  return (
    <section className="profile-label-check" aria-label="Personal label check">
      <div className="flex items-center gap-2">
        <UserRound size={18} aria-hidden="true" />
        <h3 className="font-semibold">Label check for {activeProfile.name}</h3>
      </div>
      {activeProfile.allergies.length > 0 && (
        <PersonalAllergenAlerts result={notes.allergens} allergies={activeProfile.allergies} limited={limited} />
      )}
      <MatchScore result={result} goals={activeProfile.goals} manual={manual} setManual={setManual} />
      {scan && manual.length > 0 && <div className="mt-2"><AskCoach attachment={{
        product: { id: 'current-scan', result: scan, photoCount: 1 }, corrections: manual,
      }}>Ask about the corrected score</AskCoach></div>}
      {notes.goals.length > 0 && (
        <ul className="mt-2 space-y-1">{notes.goals.map(({ title, text }) => (
          <li key={title}><strong>{title}:</strong> {text}</li>
        ))}</ul>
      )}
      {activeProfile.custom && (
        <p className="mt-2"><strong>Your note:</strong> <span className="whitespace-pre-wrap">{activeProfile.custom}</span></p>
      )}
      {!activeProfile.allergies.length && !notes.goals.length && !activeProfile.custom && (
        <p className="muted mt-1">Add goals or preferences in User Profile to see a personal label check.</p>
      )}
    </section>
  );
}
