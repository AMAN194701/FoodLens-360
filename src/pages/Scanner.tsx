import { useLanguage } from '../features/i18n/LanguageProvider';
import { AskCoach } from '../features/coach/handoff';
import { HistoryAction } from '../features/cloud/HistoryActions';
import { Link } from 'react-router-dom';
import { Alternatives } from '../features/alternatives/Alternatives';
import { SaveForComparison } from '../features/comparison/SaveForComparison';
import { PageHeading } from '../components/ui';
import { CapturePanel } from '../features/scanner/CapturePanel';

export function Scanner() {
  const {t:uiText}=useLanguage();
  return (
    <>
      <PageHeading
        title={uiText("Food Scanner")}
        actions={<Link className="button secondary" to="/history">{uiText("Browse saved scans")}</Link>}
      >
        {uiText("Scan a packaged food label with your camera or upload photos. Include a readable barcode when available.")}
      </PageHeading>
      <CapturePanel offlineDrafts scanAction={(scan, files, photoCount) => <SaveForComparison scan={scan} files={files} photoCount={photoCount} />} afterResult={(scan, files, photoCount) => <><Alternatives scan={scan} /><div className="mt-3"><AskCoach attachment={{ product: { id: "current-scan", result: scan, photoCount } }} files={files}>Ask the Nutrition Coach</AskCoach></div><HistoryAction scan={scan} photoCount={photoCount} /></>} />
    </>
  );
}
