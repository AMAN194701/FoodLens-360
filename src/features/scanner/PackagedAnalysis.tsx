import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { maxPhotos } from '../../../shared/packaged-food';
import type { Analysis } from '../../../shared/packaged-food';
import { AnalysisResult } from './AnalysisResult';
import { ProfileSelector } from '../profiles/ProfileSelector';
import { useProfiles } from '../profiles/ProfileProvider';
import { AnalysisRequestError, submitPhotos } from './submitPhotos';

export function PackagedAnalysis({ files }: { files: File[] }) {
  const { storageUnavailable } = useProfiles();
  const [result, setResult] = useState<Analysis>();
  const [error, setError] = useState('');
  const [reference, setReference] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const activeRequest = useRef<AbortController>(undefined);

  useEffect(() => {
    setResult(undefined);
    setError('');
    setReference(undefined);
    setLoading(false);
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = undefined;
    };
  }, [files]);

  useEffect(() => {
    if (!retryUntil) return;
    const timer = window.setTimeout(() => setRetryUntil(0), Math.max(0, retryUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryUntil]);

  async function analyze() {
    if (activeRequest.current || retryUntil || !files.length || files.length > maxPhotos) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setError('');
    setReference(undefined);
    setResult(undefined);

    try {
      const analysis = await submitPhotos(files, controller.signal);
      if (!controller.signal.aborted) setResult(analysis);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof AnalysisRequestError) {
        setError(failure.message);
        setReference(failure.reference);
        if (failure.retryAfter) setRetryUntil(Date.now() + failure.retryAfter * 1000);
      } else {
        setError('Could not reach the analysis service. Make sure the Worker is running and retry.');
      }
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = undefined;
        setLoading(false);
      }
    }
  }

  return (
    <div className="analysis-controls">
      <p className="privacy-note"><ShieldCheck size={18} aria-hidden="true" /> When you choose Analyze Product, your selected photos are sent to Google Gemini. Gemini may also prioritize short label highlights. Health profiles are excluded. Google may use free-tier submissions to improve its products. Keep personal details out of photos.</p>
      <p className="muted mt-2">Use up to {maxPhotos} sharp photos of one product. Include the front and readable nutrition and ingredient labels, with overlapping package details if possible.</p>
      <div className="mt-4">
        <ProfileSelector manageLink />
        {storageUnavailable && <p className="muted mt-1" role="status">Browser storage is unavailable. Profile changes may be lost on reload.</p>}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="button primary" disabled={loading || !!retryUntil || !files.length || files.length > maxPhotos} onClick={() => void analyze()}>
          <Sparkles size={18} aria-hidden="true" /> {error ? 'Retry analysis' : 'Analyze Product'}
        </button>
        {loading && <button type="button" className="button secondary" onClick={() => {
          activeRequest.current?.abort();
          activeRequest.current = undefined;
          setLoading(false);
        }}>Cancel</button>}
      </div>
      <p className="muted capture-status" role="status">{loading ? 'Checking photos and reading the label…' : result ? 'Label check complete.' : ''}</p>
      {files.length > maxPhotos && <p className="upload-errors">Remove {files.length - maxPhotos} or more photos before analyzing.</p>}
      {error && <div className="upload-errors" role="alert">
        <p>{error}{retryUntil ? ' Retry is temporarily disabled.' : ''}</p>
        {reference && <p className="mt-1 text-sm">Worker log reference {reference}</p>}
      </div>}
      {result && <AnalysisResult result={result} photoCount={files.length} />}
    </div>
  );
}
