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
import { ManualLabelForm } from '../features/scanner/ManualLabelForm';
import { AnalysisResult } from '../features/scanner/AnalysisResult';
import { useConnectivity } from '../features/offline/connectivity';
import { useRef, useState } from 'react';
import type { ManualAnalysis } from '../../shared/packaged-food';
import { useAuth } from '../features/cloud/AuthProvider';
import { historyKey, persistManualHistory } from '../features/cloud/history';
import { workspaceKey } from '../features/cloud/policy';

export function Scanner() {
  const {t:uiText, language, select} = useLanguage();
  const online = useConnectivity();
  const { owner } = useAuth();
  const [manualOpen, setManualOpen] = useState(false);
  const [manualResult, setManualResult] = useState<ManualAnalysis>();
  const [formVersion, setFormVersion] = useState(0);
  const [entry, setEntry] = useState<{ id: string; scannedAt: string; saved: boolean }>();
  const photoButton = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLDivElement>(null);
  function focus(target: { current: HTMLElement | null }) {
    requestAnimationFrame(() => target.current?.focus());
  }
  function save(analysis: ManualAnalysis) {
    const id = entry?.id ?? globalThis.crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint32Array(4))].join('-');
    const scannedAt = entry?.scannedAt ?? new Date().toISOString();
    let saved = false;
    try { saved = persistManualHistory(window.localStorage, workspaceKey(historyKey, owner), { id, photoCount: 0, result: analysis }, scannedAt); }
    catch { /* The result and form stay on screen if the browser denies storage access. */ }
    setEntry({ id, scannedAt, saved });
  }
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
      {!online && <div className="muted mt-2" role="status">
        <p>{uiText("You're offline. Save photos for later, or enter the label values yourself.")}</p>
        <p><strong>{uiText('Needs internet')}</strong> · {uiText('Photo analysis with Gemini, alternatives lookup, sign-in and sync')}</p>
      </div>}
      <div hidden={manualOpen}>
        <CapturePanel scannerPage offlineDrafts manualAction={<button className="button secondary" type="button" ref={photoButton}
          onClick={() => { setManualOpen(true); focus(manualResult ? result : form); }}>{uiText('Enter label values')}</button>}
          resultActions={(scan, files, photoCount) => <><HistoryAction scan={scan} photoCount={photoCount} /><SaveForComparison scan={scan} files={files} photoCount={photoCount} /><AskCoach attachment={{ product: { id: "current-scan", result: scan, photoCount } }} files={files}>Ask the Nutrition Coach</AskCoach></>} />
      </div>
      <div hidden={!manualOpen || !!manualResult} ref={form} tabIndex={-1}>
        <ManualLabelForm key={formVersion} onExit={() => { setManualOpen(false); focus(photoButton); }}
          onAnalyze={(analysis) => { setManualResult(analysis); save(analysis); focus(result); }} />
      </div>
      {manualOpen && manualResult && <div ref={result} tabIndex={-1}>
        <div className="mb-3 flex flex-wrap gap-2">
          <button className="button secondary" type="button" onClick={() => { setManualResult(undefined); focus(form); }}>{uiText('Edit label values')}</button>
          <button className="button secondary" type="button" onClick={() => {
            setManualResult(undefined);
            setEntry(undefined);
            setFormVersion((previous) => previous + 1);
            focus(form);
          }}>{uiText('New manual entry')}</button>
          <button className="button secondary" type="button" onClick={() => { setManualOpen(false); focus(photoButton); }}>{uiText('Back to photos')}</button>
        </div>
        {entry?.saved ? <p role="status" className="muted mt-2">{uiText('Manual entry saved on this device.')}</p>
          : entry && <div className="mb-3">
            <p role="alert" className="upload-errors">{uiText('Could not save this entry on this device. Your values are still here.')}</p>
            <button className="button secondary" type="button" onClick={() => save(manualResult)}>{uiText('Retry saving')}</button>
          </div>}
        <AnalysisResult result={manualResult} photoCount={0} includeClaims />
        <SaveForComparison scan={manualResult} files={[]} photoCount={0} />
      </div>}
    </div>
  );
}
