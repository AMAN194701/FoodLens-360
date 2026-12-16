import { approveDraft,confirmDraftResult,settleDraft } from '../offline/drafts';
import type { ScanDraft } from '../offline/drafts';
import { useConnectivity } from '../offline/connectivity';
import { useLanguage } from '../i18n/LanguageProvider';
import { useEffect, useId, useRef, useState } from 'react';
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

export function PackagedAnalysis({ files, scanAction, showProfile = true, afterResult, draft, onDraftChanged, scannerPage = false, onResultReady, inputCollapsed = false, resultActions }: { files: File[]; scanAction?: ScanAction; showProfile?: boolean; afterResult?: ScanAction; draft?: ScanDraft; onDraftChanged?:()=>void; scannerPage?: boolean; onResultReady?: (ready: boolean) => void; inputCollapsed?: boolean; resultActions?: ScanAction }) {
  const {t}=useLanguage();
  const online=useConnectivity();
  const dirty=!!draft && !draft.result && (files.length!==draft.files.length || files.some((file,index)=>file!==draft.files[index]));
  const { storageUnavailable } = useProfiles();
  const [result, setResult] = useState<Analysis>();
  const [nameFix, setNameFix] = useState('');
  const [weightFix, setWeightFix] = useState('');
  const [weightUnit, setWeightUnit] = useState<'g' | 'kg' | 'mL' | 'L'>('g');
  const [error, setError] = useState('');
  const [reference, setReference] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const activeRequest = useRef<AbortController>(undefined);
  const checkHelperId = useId();
  const [productImageUrl, setProductImageUrl] = useState('');
  useEffect(() => {
    if (!scannerPage || !files[0]) { setProductImageUrl(''); return; }
    const url = URL.createObjectURL(files[0]);
    setProductImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [files, scannerPage]);

  useEffect(() => {
    setResult(draft?.result);
    setNameFix('');
    setWeightFix('');
    setError('');
    setReference(undefined);
    setLoading(false);
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = undefined;
    };
  }, [files,draft]);

  const effectiveResult: Analysis | undefined = (() => {
    if (!result || result.status !== 'success') return result;
    const extras = [
      ...(nameFix.trim() && !result.readings.some((r) => r.field === 'product_name')
        ? [{ field: 'product_name' as const, value: nameFix.trim(), unit: '', basis: '', evidence: `User-entered: ${nameFix.trim()}`, photo: 1 }] : []),
      ...(weightFix.trim() && /^\d+(?:\.\d+)?$/.test(weightFix.trim()) && Number(weightFix.trim()) > 0 && !result.readings.some((r) => r.field === 'package_weight')
        ? [{ field: 'package_weight' as const, value: weightFix.trim(), unit: weightUnit, basis: '', evidence: `User-entered: ${weightFix.trim()} ${weightUnit}`, photo: 1 }] : []),
    ];
    return extras.length ? { ...result, readings: [...result.readings, ...extras] } : result;
  })();

  useEffect(() => {
    onResultReady?.(effectiveResult?.status === 'success');
  }, [effectiveResult?.status, onResultReady]);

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

  const checkBlocked = !online || dirty || !!draft?.result || (result?.status==='success' && !!draft) || loading || !!retryUntil || !files.length || files.length > maxPhotos;
  const fullPrivacy = 'When you start photo analysis, FoodLens removes original filenames and identifying image metadata. Google Gemini receives the package photos to read the label and may receive them again to recover nutrition values. Summary ordering sends only point IDs and whether each is positive or a caution. Keep personal or sensitive details out of the photo itself.';
  const unpaidPrivacy = 'With unpaid service, Google may use submissions to improve its products and people may review them.';
  return (
    <div className="analysis-controls">
      {!scannerPage && <>
        <p className="privacy-note"><ShieldCheck size={18} aria-hidden="true" /> {t(fullPrivacy)} {t(unpaidPrivacy)}</p>
        <p className="muted mt-2">Use up to {maxPhotos} sharp photos of one product. Include the front and readable nutrition and ingredient labels, with overlapping package details if possible.</p>
      </>}
      {!(scannerPage && inputCollapsed) && <>
      {showProfile && !scannerPage && <div className="mt-4">
        <ProfileSelector manageLink />
        {storageUnavailable && <p className="muted mt-1" role="status">Browser storage is unavailable. Profile changes may be lost on reload.</p>}
      </div>}
      <div className={scannerPage ? 'scanner-check-row' : 'mt-4 flex flex-wrap gap-3'}>
        {scannerPage ? (
          <button type="button" className="button primary scanner-check-button" aria-disabled={checkBlocked || undefined} aria-describedby={!files.length ? checkHelperId : undefined} onClick={() => { if (!checkBlocked) void analyze(); }}>
            <Sparkles size={18} aria-hidden="true" /> {t(error ? 'Retry analysis' : 'Check this food')}
          </button>
        ) : (
          <button type="button" className="button primary" disabled={checkBlocked} onClick={() => void analyze()}>
            <Sparkles size={18} aria-hidden="true" /> {t(error ? 'Retry analysis' : 'Analyze Product')}
          </button>
        )}
        {loading && <button type="button" className="button secondary" onClick={() => {
          activeRequest.current?.abort();
          activeRequest.current = undefined;
          setLoading(false);
        }}>{t("Cancel")}</button>}
      </div>
      {scannerPage && !files.length && <p id={checkHelperId} className="muted capture-status">{t("Add a photo first. The button turns green when you're ready.")}</p>}
      <p className="muted capture-status" role="status">{t(!online ? 'Internet is required for new analysis.' : dirty ? 'Save changes to the draft before analysis.' : loading ? 'Checking photos and reading the label…' : result ? 'Label check complete.' : '')}</p>
      {files.length > maxPhotos && <p className="upload-errors">{t("Remove")} {files.length - maxPhotos} or more photos before analyzing.</p>}
      {error && <div className="upload-errors" role="alert">
        <p>{t(error)}{retryUntil ? ' Retry is temporarily disabled.' : ''}</p>
        {reference && <p className="mt-1 text-sm">Worker log reference {reference}</p>}
      </div>}
      {scannerPage && <>
        <p className="privacy-note scanner-privacy-note"><ShieldCheck size={18} aria-hidden="true" /> {t('Photo analysis sends package photos to Google Gemini. Use package-only photos.')} {t(unpaidPrivacy)}</p>
        <details className="scanner-privacy-details">
          <summary>{t('Details')}</summary>
          <p className="muted mt-1">{t(fullPrivacy)}</p>
        </details>
      </>}
      </>}
      {effectiveResult?.status === 'success' && (!effectiveResult.readings.some((r) => r.field === 'product_name') || !effectiveResult.readings.some((r) => r.field === 'package_weight')) && (
        <details className="comparison-original mt-3">
          <summary>Missing product name or pack weight? Add details (unverified)</summary>
          <p className="muted mt-1">If you scanned only the back of the pack, you can enter missing details for comparison and history use without guessing the brand.</p>
          <div className="form-fields mt-2">
            {!result?.status || (result.status === 'success' && !result.readings.some((r) => r.field === 'product_name')) ? (
              <label className="field-label">Product name (user-entered)<input className="field" maxLength={120} value={nameFix} placeholder="e.g. Wheat Biscuit" onChange={(event) => setNameFix(event.target.value)} /></label>
            ) : null}
            {!result?.status || (result.status === 'success' && !result.readings.some((r) => r.field === 'package_weight')) ? (
              <>
                <label className="field-label">Net quantity (user-entered)<input className="field" inputMode="decimal" value={weightFix} placeholder="e.g. 200" onChange={(event) => setWeightFix(event.target.value)} /></label>
                <label className="field-label">Unit<select className="field" value={weightUnit} onChange={(event) => setWeightUnit(event.target.value as 'g' | 'kg' | 'mL' | 'L')}>
                  <option value="g">g</option><option value="kg">kg</option><option value="mL">mL</option><option value="L">L</option>
                </select></label>
              </>
            ) : null}
          </div>
        </details>
      )}
      {effectiveResult?.status === 'success' && scanAction?.(effectiveResult, files, files.length || draft?.photoCount || 1)}
      {effectiveResult && <AnalysisResult result={effectiveResult} photoCount={files.length || draft?.photoCount || 1} imageUrl={scannerPage ? (productImageUrl || undefined) : undefined} includeClaims={scannerPage} files={files}
        onConfirm={async (merged) => {
          // For drafts, the merged record is only adopted after IndexedDB commits,
          // so reopening the draft can never resurrect the separate-photo result.
          if (draft) {
            const saved = await confirmDraftResult(draft.owner, draft.id, draft.updatedAt, merged);
            if (!saved) throw new Error('This draft changed before the confirmed result could be saved. Reopen the draft and try again.');
            onDraftChanged?.();
          }
          setResult(merged);
        }} />}
      {!scannerPage && effectiveResult?.status === 'success' && <ClaimVerification scan={effectiveResult} files={files} />}
      {effectiveResult?.status === 'success' && afterResult?.(effectiveResult, files, files.length || draft?.photoCount || 1)}
      {scannerPage && effectiveResult?.status === 'success' && resultActions && (
        <div className="scanner-action-bar" role="group" aria-label={t('Save, compare and ask')}>
          {resultActions(effectiveResult, files, files.length || draft?.photoCount || 1)}
        </div>
      )}
    </div>
  );
}
