import { useLanguage } from '../features/i18n/LanguageProvider';
import { languages, languageFrom } from '../features/i18n/locale';
import { AskCoach } from '../features/coach/handoff';
import { HistoryAction } from '../features/cloud/HistoryActions';
import { Link } from 'react-router-dom';
import { SaveForComparison } from '../features/comparison/SaveForComparison';
import { PageHeading } from '../components/ui';
import { Select } from '../components/Select';
import { ScanLine } from 'lucide-react';
import { CapturePanel } from '../features/scanner/CapturePanel';

export function Scanner() {
  const {t:uiText, language, select} = useLanguage();
  return (
    <div className="scanner-page-wrap">
      <PageHeading
        icon={ScanLine}
        label="Food Scanner"
        title={uiText("Is this food good for you?")}
        actions={<>
          <Select aria-label={uiText("Language")} value={language} onChange={(event) => select(languageFrom(event.target.value))}>
            {Object.entries(languages).map(([key,name]) => <option key={key} value={key} lang={key}>{name}</option>)}
          </Select>
          <Link className="button secondary" to="/history">{uiText("History")}</Link>
        </>}
      >
        {uiText("Take a photo of any packet and get a clear answer.")}
      </PageHeading>
      <CapturePanel scannerPage offlineDrafts resultActions={(scan, files, photoCount) => <><HistoryAction scan={scan} photoCount={photoCount} /><SaveForComparison scan={scan} files={files} photoCount={photoCount} /><AskCoach attachment={{ product: { id: "current-scan", result: scan, photoCount } }} files={files}>Ask the Nutrition Coach</AskCoach></>} />
    </div>
  );
}
