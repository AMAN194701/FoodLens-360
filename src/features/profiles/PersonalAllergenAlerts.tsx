import { useLanguage } from '../i18n/LanguageProvider';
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

export function PersonalAllergenAlerts({ result, allergies, limited, catalogue = false, manual = false }: { result: Result; allergies: Allergy[]; limited: boolean; catalogue?: boolean; manual?: boolean }) {
  const {t:uiText}=useLanguage();
  const flagged = result.declared.length || result.ingredients.length || result.precautionary.length || result.uncertain.length || result.absenceClaims.length;
  const incomplete = limited || result.incomplete || result.missing.length > 0 || result.uncertain.length > 0;
  return (
    <section className="personal-allergen-alerts" aria-label={uiText("Personalized allergen warnings")}>
      <div className="flex items-center gap-2">
        <ShieldAlert size={18} aria-hidden="true" />
        <h4 className="font-semibold">{uiText("Your allergy check")}</h4>
      </div>
      <p className="muted mt-1">Selected allergies: {allergies.map((allergy) => uiText(allergyLabels[allergy])).join(', ')}.</p>
      <div aria-live="polite">
        <AllergenGroup catalogue={catalogue} title={uiText("Direct matches in declared allergens")} matches={result.declared} direct />
        <AllergenGroup catalogue={catalogue} title={uiText("Direct matches in ingredients")} matches={result.ingredients} direct />
        <AllergenGroup catalogue={catalogue} title={uiText("Possible cross-contact matches")} matches={result.precautionary} />
        <AllergenGroup catalogue={catalogue} title={uiText("Unclear allergen wording")} matches={result.uncertain} />
        <AllergenGroup catalogue={catalogue} title={uiText("Printed absence claims need verification")} matches={result.absenceClaims} />
        {!!result.unresolved.length && <details className="analysis-reading muted">
          <summary>{uiText("Unassessed label wording")}</summary>
          {result.unresolved.map(({photo,evidence}) => <p key={`${photo}:${evidence}`}>{!catalogue && `${photo === undefined ? uiText('Entered by you') : `Photo ${photo}`} · `}{evidence}</p>)}
        </details>}
        {!manual && !flagged && !incomplete && <p className="mt-2">{uiText("No matching words were found in the text we could read.")}</p>}
        {!manual && result.missing.length > 0 && (
          <p className="mt-2"><strong>{catalogue ? 'Not available from the catalogue:' : 'Not available from the scan:'}</strong> {result.missing.map((channel) => sectionNames[channel]).join(', ')}.</p>
        )}
        {!manual && incomplete && (
          <p className="mt-2"><strong>{uiText("Allergy information is incomplete or unclear.")}</strong> {uiText("Check the original package.")}</p>
        )}
      </div>
      <p className="muted mt-2">{uiText("Check the original package for every allergy, even when no words match. Follow allergy warnings regardless of the Match Score.")}</p>
    </section>
  );
}

function AllergenGroup({ title, matches, direct = false, catalogue }: { title: string; matches: Match[]; direct?: boolean; catalogue: boolean }) {
  const {t}=useLanguage();
  if (!matches.length) return null;
  return (
    <div className={`personal-allergen-group${direct ? ' personal-allergen-direct' : ''}`}>
      <h5 className="font-semibold">{t(title)}</h5>
      <ul>
        {matches.map(({ allergy, sources }) => {
          const photos = [...new Set(sources.map(({ photo }) => photo))].filter((photo) => photo !== undefined).sort((a, b) => a - b);
          const terms = [...new Set(sources.flatMap((source) => source.terms))];
          return (
            <li key={allergy}>
              <strong>{t(allergyLabels[allergy])}</strong> · {terms.join(', ')}
              <details className="analysis-reading muted">
                <summary>{catalogue ? 'Catalogue evidence' : photos.length ? `Label evidence · ${photos.length === 1 ? 'Photo' : 'Photos'} ${photos.join(', ')}` : t('Entered by you')}</summary>
                {sources.map(({ photo, evidence }) => <p key={`${photo}:${evidence}`}>{!catalogue && `${photo === undefined ? t('Entered by you') : `Photo ${photo}`} · `}{evidence}</p>)}
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
