import { ShieldAlert } from 'lucide-react';
import type { matchProfileAllergens } from './allergen-match';
import { allergyLabels } from './profiles';
import type { Allergy } from './profiles';

type Result = ReturnType<typeof matchProfileAllergens>;
type Match = Result['declared'][number];

const sectionNames = {
  ingredients: 'ingredient list',
  declared: 'allergen declaration',
  precautionary: 'cross-contact statement',
};

export function PersonalAllergenAlerts({ result, allergies, limited }: { result: Result; allergies: Allergy[]; limited: boolean }) {
  const flagged = result.declared.length || result.ingredients.length || result.precautionary.length || result.uncertain.length;
  return (
    <section className="personal-allergen-alerts" aria-label="Personalized allergen warnings">
      <div className="flex items-center gap-2">
        <ShieldAlert size={18} aria-hidden="true" />
        <h4 className="font-semibold">Your allergy check</h4>
      </div>
      <p className="muted mt-1">Selected allergies: {allergies.map((allergy) => allergyLabels[allergy]).join(', ')}.</p>
      <div aria-live="polite">
        <AllergenGroup title="Direct matches in declared allergens" matches={result.declared} direct />
        <AllergenGroup title="Direct matches in ingredients" matches={result.ingredients} direct />
        <AllergenGroup title="Possible cross-contact matches" matches={result.precautionary} />
        <AllergenGroup title="Unclear allergen wording" matches={result.uncertain} />
        {!flagged && <p className="mt-2">No matching words were found in the text we could read.</p>}
        {result.missing.length > 0 && (
          <p className="mt-2"><strong>Not available from the scan:</strong> {result.missing.map((channel) => sectionNames[channel]).join(', ')}.</p>
        )}
        {(limited || result.incomplete || result.uncertain.length > 0) && (
          <p className="mt-2"><strong>Allergy information is incomplete or unclear.</strong> Check the original package.</p>
        )}
      </div>
      <p className="muted mt-2">Check the original package for every allergy, even when no words match. Follow allergy warnings regardless of the Match Score.</p>
    </section>
  );
}

function AllergenGroup({ title, matches, direct = false }: { title: string; matches: Match[]; direct?: boolean }) {
  if (!matches.length) return null;
  return (
    <div className={`personal-allergen-group${direct ? ' personal-allergen-direct' : ''}`}>
      <h5 className="font-semibold">{title}</h5>
      <ul>
        {matches.map(({ allergy, sources }) => {
          const photos = [...new Set(sources.map(({ photo }) => photo))].sort((a, b) => a - b);
          const terms = [...new Set(sources.flatMap((source) => source.terms))];
          return (
            <li key={allergy}>
              <strong>{allergyLabels[allergy]}</strong> · {terms.join(', ')}
              <details className="analysis-reading muted">
                <summary>Label evidence · {photos.length === 1 ? 'Photo' : 'Photos'} {photos.join(', ')}</summary>
                {sources.map(({ photo, evidence }) => <p key={`${photo}:${evidence}`}>Photo {photo} · {evidence}</p>)}
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
