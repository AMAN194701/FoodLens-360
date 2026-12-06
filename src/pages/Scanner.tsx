import { Leaf, Package, Utensils } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { IconTile, PageHeading } from '../components/ui';
import { CapturePanel } from '../features/scanner/CapturePanel';

const modes = [
  { id: 'packaged', label: 'Packaged food', icon: Package, hint: 'Frame the nutrition and ingredient labels so the text is readable.' },
  { id: 'cooked', label: 'Cooked food', icon: Utensils, hint: 'Photograph the whole plate. Nutrition estimates will need a confirmed dish and portion.' },
  { id: 'freshness', label: 'Freshness detection', icon: Leaf, hint: 'Photograph the produce in good light. A photo alone cannot establish food safety.' },
] as const;

export function Scanner({ freshnessOnly = false }: { freshnessOnly?: boolean }) {
  const [params, setParams] = useSearchParams();
  const mode = freshnessOnly ? modes[2] : modes.find(({ id }) => id === params.get('mode')) ?? modes[0];

  return (
    <>
      <PageHeading title={freshnessOnly ? 'Freshness Scanner' : 'Food Scanner'}>
        {freshnessOnly ? 'Explore the photo workflow for visible freshness cues.' : 'Choose what you’re scanning and preview photos on your device.'}
      </PageHeading>
      {!freshnessOnly && (
        <fieldset className="mode-grid">
          <legend className="sr-only">Scanning mode</legend>
          {modes.map(({ id, label, icon }) => (
            <label key={id} className="mode-option">
              <input className="sr-only" type="radio" name="scan-mode" value={id} checked={mode.id === id} onChange={() => setParams({ mode: id }, { replace: true })} />
              <IconTile icon={icon} /><span>{label}</span>
            </label>
          ))}
        </fieldset>
      )}
      <CapturePanel key={mode.id} hint={mode.hint} packaged={mode.id === 'packaged'} />
    </>
  );
}
