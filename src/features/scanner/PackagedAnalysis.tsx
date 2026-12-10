import { approveDraft,settleDraft } from '../offline/drafts';
import type { ScanDraft } from '../offline/drafts';
import { useConnectivity } from '../offline/connectivity';
import { useLanguage } from '../i18n/LanguageProvider';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { maxPhotos } from '../../../shared/packaged-food';
import type { Analysis } from '../../../shared/packaged-food';
import { AnalysisResult } from './AnalysisResult';
import { ClaimVerification } from '../claims/ClaimVerification';
import { ProfileSelector } from '../profiles/ProfileSelector';
import { useProfiles } from '../profiles/ProfileProvider';
import { AnalysisRequestError, submitPhotos } from './submitPhotos';

export type ScanAction = (scan: Extract<Analysis, { status: 'success' }>, files: File[], photoCount: number) => ReactNode;

export function PackagedAnalysis({ files, scanAction, showProfile = true, afterResult, draft, onDraftChanged }: { files: File[]; scanAction?: ScanAction; showProfile?: boolean; afterResult?: ScanAction; draft?: ScanDraft; onDraftChanged?:()=>void }) {
  const {t}=useLanguage();
  const online=useConnectivity();
  const dirty=!!draft && !draft.result && (files.length!==draft.files.length || files.some((file,index)=>file!==draft.files[index]));
  const { storageUnavailable } = useProfiles();
  const [result, setResult] = useState<Analysis>();
  const [error, setError] = useState('');
  const [reference, setReference] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const activeRequest = useRef<AbortController>(undefined);

  useEffect(() => {
    setResult(draft?.result);
    setError('');
    setReference(undefined);
    setLoading(false);
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = undefined;
    };
  }, [files,draft]);

  useEffect(() => {
    if (!retryUntil) return;
    const timer = window.setTimeout(() => setRetryUntil(0), Math.max(0, retryUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryUntil]);

  async function analyze() {
    if (!online || dirty || draft?.result || activeRequest.current || retryUntil || !files.length || files.length > maxPhotos) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setError('');
    setReference(undefined);
    setResult(undefined);

    let approved:ScanDraft | undefined;
    let success:Extract<Analysis,{status:'success'}> | undefined;
    let delay:number | undefined;
    try {
      if (draft) {
        approved=await approveDraft(draft.owner,draft);
        if (!approved) {setError('The draft is already running, completed, changed in another tab, or waiting to retry. Reopen it and try again.');return;}
        onDraftChanged?.();
      }
      const analysis = await submitPhotos(files,AbortSignal.any([controller.signal,AbortSignal.timeout(45_000)]));
      if (analysis.status==='success') success=analysis;
      if (!controller.signal.aborted) setResult(analysis);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof AnalysisRequestError) {
        setError(failure.message);
        setReference(failure.reference);
        if (failure.retryAfter) {delay=failure.retryAfter;setRetryUntil(Date.now() + failure.retryAfter * 1000);}
      } else {
        setError(draft ? 'The analysis service is temporarily unavailable. Your saved draft remains on this device.'
          : 'The analysis service is temporarily unavailable. Try again later.');
      }
    } finally {
      if (approved) {
        try {await settleDraft(approved,success,delay,controller.signal.aborted);}
        catch {if(!controller.signal.aborted) setError('The analysis finished, but the draft status could not be saved.');}
        onDraftChanged?.();
      }
      if (activeRequest.current === controller) {
        activeRequest.current = undefined;
        setLoading(false);
      }
    }
  }

  return (
    <div className="analysis-controls">
      <p className="privacy-note"><ShieldCheck size={18} aria-hidden="true" /> When you choose Analyze Product, your selected photos are sent to Google Gemini. Gemini may also prioritize short label highlights. Health profiles are excluded. Google may use free-tier submissions to improve its products. Use package-only photos without personal, confidential, or sensitive information.</p>
      <p className="muted mt-2">Use up to {maxPhotos} sharp photos of one product. Include the front and readable nutrition and ingredient labels, with overlapping package details if possible.</p>
      {showProfile && <div className="mt-4">
        <ProfileSelector manageLink />
        {storageUnavailable && <p className="muted mt-1" role="status">Browser storage is unavailable. Profile changes may be lost on reload.</p>}
      </div>}
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="button primary" disabled={!online || dirty || !!draft?.result || (result?.status==='success' && !!draft) || loading || !!retryUntil || !files.length || files.length > maxPhotos} onClick={() => void analyze()}>
          <Sparkles size={18} aria-hidden="true" /> {t(error ? 'Retry analysis' : 'Analyze Product')}
        </button>
        {loading && <button type="button" className="button secondary" onClick={() => {
          activeRequest.current?.abort();
          activeRequest.current = undefined;
          setLoading(false);
        }}>{t("Cancel")}</button>}
      </div>
      <p className="muted capture-status" role="status">{t(!online ? 'Internet is required for new analysis.' : dirty ? 'Save changes to the draft before analysis.' : loading ? 'Checking photos and reading the label…' : result ? 'Label check complete.' : '')}</p>
      {files.length > maxPhotos && <p className="upload-errors">{t("Remove")}{files.length - maxPhotos} or more photos before analyzing.</p>}
      {error && <div className="upload-errors" role="alert">
        <p>{t(error)}{retryUntil ? ' Retry is temporarily disabled.' : ''}</p>
        {reference && <p className="mt-1 text-sm">Worker log reference {reference}</p>}
      </div>}
      {result?.status === 'success' && scanAction?.(result, files, files.length || draft?.photoCount || 1)}
      {result && <AnalysisResult result={result} photoCount={files.length || draft?.photoCount || 1} />}
      {result?.status === 'success' && <ClaimVerification scan={result} files={files} />}
      {result?.status === 'success' && afterResult?.(result, files, files.length || draft?.photoCount || 1)}
    </div>
  );
}
