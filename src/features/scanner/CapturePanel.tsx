import { useLanguage } from '../i18n/LanguageProvider';
import { useAuth } from '../cloud/AuthProvider';
import { PendingScans } from '../offline/PendingScans';
import { draftsFor } from '../offline/drafts';
import type { ScanDraft } from '../offline/drafts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, ReactNode } from 'react';
import { Camera, ImagePlus, RefreshCw, Trash2 } from 'lucide-react';
import { ProfileAvatar } from '../profiles/ProfileAvatar';
import { IconTile, Panel } from '../../components/ui';
import { ProfileSelector } from '../profiles/ProfileSelector';
import { useProfiles } from '../profiles/ProfileProvider';
import { CameraPreview } from './CameraPreview';
import { PackagedAnalysis } from './PackagedAnalysis';
import type { ScanAction } from './PackagedAnalysis';
import { maxPhotos } from '../../../shared/packaged-food';
import { imageAccept, validateImage } from './images';
import { useCamera } from './useCamera';

type Photo = { id: number; file: File };

function PhotoPreview({ file }: { file: File }) {
  const [url, setUrl] = useState('');

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  return url ? <img src={url} alt={`Preview of ${file.name}`} /> : null;
}

export function CapturePanel({ scanAction, showProfile, afterResult, offlineDrafts = false, scannerPage = false, resultActions, manualAction }: { scanAction?: ScanAction; showProfile?: boolean; afterResult?: ScanAction; offlineDrafts?: boolean; scannerPage?: boolean; resultActions?: ScanAction; manualAction?: ReactNode }) {
  const {t:uiText}=useLanguage();
  const {owner}=useAuth();
  const { store: profileStore, storageUnavailable: profileStorageUnavailable } = useProfiles();
  const activeProfile = profileStore.profiles.find((profile) => profile.id === profileStore.activeId);
  const [profilePickerOpen, setProfilePickerOpen] = useState(false);
  const [resultReady, setResultReady] = useState(false);
  const [inputExpanded, setInputExpanded] = useState(true);
  const collapsed = scannerPage && resultReady && !inputExpanded;
  useEffect(() => {
    if (resultReady) setInputExpanded(false);
  }, [resultReady]);
  useEffect(() => {
    // Bring the result area into view without pushing the page heading under the header.
    if (collapsed) document.querySelector('.scanner-page-wrap .page-header')?.scrollIntoView({ block: 'start' });
  }, [collapsed]);
  const [draft,setDraft]=useState<ScanDraft>();
  const [draftRevision,setDraftRevision]=useState(0);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const files = useMemo(() => photos.map(({ file }) => file), [photos]);
  const [feedback, setFeedback] = useState('');
  const [errors, setErrors] = useState<{ id: number; message: string }[]>([]);
  const [dragging, setDragging] = useState(false);
  const [retakeId, setRetakeId] = useState<number>();
  const nextId = useRef(0);
  const cameraCount = useRef(0);
  const primaryInput = useRef<HTMLInputElement>(null);
  const replacementInput = useRef<HTMLInputElement>(null);
  const replacementId = useRef<number>(undefined);

  const reportCameraError = useCallback((message: string) => {
    setFeedback(message);
  }, []);
  const { camera, open, close } = useCamera(reportCameraError);

  function storePhotos(added: Photo[], replaceId?: number) {
    if (draft?.result) setDraft(undefined);
    setPhotos((current) => {
      if (replaceId === undefined) return [...current, ...added];
      const replacement = added[0];
      return replacement ? current.map((photo) => photo.id === replaceId ? { ...replacement, id: replaceId } : photo) : current;
    });
  }

  async function addFiles(files: File[], replaceId?: number) {
    if (!files.length) return;
    setFeedback('');
    setErrors([]);
    const results = [];
    for (const file of files) {
      const id = nextId.current++;
      results.push({ id, file, error: await validateImage(file, true) });
    }
    const valid = results.filter(({ error }) => !error);
    storePhotos(valid, replaceId);
    setErrors(results.flatMap(({ id, file, error }) => error ? [{ id, message: `${file.name}: ${error}` }] : []));
    if (valid.length) {
      setFeedback(replaceId === undefined
        ? `${valid.length} ${valid.length === 1 ? 'photo' : 'photos'} added.`
        : 'Photo replaced.');
    }
  }

  async function chooseFiles(event: ChangeEvent<HTMLInputElement>, replaceId?: number) {
    const input = event.currentTarget;
    const picked = Array.from(input.files ?? []);
    try {
      await addFiles(picked, replaceId);
    } finally {
      input.value = '';
    }
  }

  function dropFiles(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void addFiles(Array.from(event.dataTransfer.files));
  }

  function stageDragOver(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDragging(true);
  }

  function stageDragLeave(event: DragEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
  }

  function openCamera(photoId?: number) {
    setRetakeId(photoId);
    setFeedback('');
    void open();
  }

  const cameraFailure = useCallback((message: string) => {
    close();
    reportCameraError(message);
  }, [close, reportCameraError]);

  function saveCapture(blob: Blob) {
    close();
    const file = new File([blob], `Camera photo ${++cameraCount.current}.jpg`, { type: 'image/jpeg' });
    storePhotos([{ id: nextId.current++, file }], retakeId);
    setFeedback(retakeId === undefined ? 'Photo captured.' : 'Photo retaken.');
  }

  function openDraft(next?:ScanDraft) {
    close();
    setFeedback('');
    setErrors([]);
    setDraft(next);
    setPhotos(next?.files.map((file)=>({file,id:nextId.current++})) ?? []);
  }

  // Consume a draft handoff from Scan History (validated, cleared exactly once).
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem('foodlens.open-draft.v1');
      if (raw) sessionStorage.removeItem('foodlens.open-draft.v1');
    } catch { return; }
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as { owner?: unknown; id?: unknown };
      if (typeof data?.id !== 'string' || data.owner !== owner) return;
      void draftsFor(owner).then((list) => {
        const draft = list.find((item) => item.id === data.id);
        if (draft) openDraft(draft);
      }).catch(() => undefined);
    } catch { /* invalid handoff: ignore, stay on a fresh scan */ }
  }, []);

  function newScan() {
    close();
    setRetakeId(undefined);
    setPhotos([]);
    setErrors([]);
    setFeedback('');
    setDraft(undefined);
    setResultReady(false);
    setInputExpanded(true);
  }

  return (
    <div
      className={scannerPage ? `scanner-drop-area${dragging ? ' is-dragging' : ''}` : undefined}
      data-testid={scannerPage ? 'photo-drop-zone' : undefined}
      onDragOver={scannerPage ? stageDragOver : undefined}
      onDragLeave={scannerPage ? stageDragLeave : undefined}
      onDrop={scannerPage ? dropFiles : undefined}
    >
    <Panel className={`capture-panel${scannerPage ? ' capture-panel--scanner' : ''}`}>
      {!scannerPage && <>
        <h2>{uiText("Add photos")}</h2>
        <p className="muted mt-2">{uiText("Frame the nutrition and ingredient labels so the text is readable. Photograph the barcode digits if visible.")}</p>
      </>}
      {scannerPage && showProfile !== false && !collapsed && <>
        <div className="scanner-profile-strip">
          <ProfileAvatar name={activeProfile?.name ?? 'FoodLens'} picture={activeProfile?.picture} />
          <p className="scanner-profile-strip-text">{activeProfile ? uiText('Checking this food for {name}', { name: activeProfile.name }) : uiText('No active profile selected')}</p>
          <button type="button" className="button secondary scanner-profile-change" aria-expanded={profilePickerOpen} onClick={() => setProfilePickerOpen((value) => !value)}>{uiText("Change")}</button>
        </div>
        {profilePickerOpen && <div className="scanner-profile-picker">
          <ProfileSelector manageLink />
          {profileStorageUnavailable && <p className="muted mt-1" role="status">{uiText('Browser storage is unavailable. Profile changes may be lost on reload.')}</p>}
        </div>}
      </>}
      {!collapsed && (!scannerPage || photos.length === 0 || camera.status !== 'closed') ? (
      <div
        className={`capture-stage${scannerPage ? ' scanner-stage' : ''}${dragging ? ' is-dragging' : ''}${!scannerPage && camera.status === 'closed' ? ' is-clickable' : ''}`}
        data-testid={scannerPage ? undefined : 'photo-drop-zone'}
        role={!scannerPage && camera.status === 'closed' ? 'button' : undefined}
        tabIndex={!scannerPage && camera.status === 'closed' ? 0 : undefined}
        aria-label={!scannerPage && camera.status === 'closed' ? 'Drop images here or click to select photos' : undefined}
        onClick={() => {
          if (!scannerPage && camera.status === 'closed') primaryInput.current?.click();
        }}
        onKeyDown={(event) => {
          if (!scannerPage && camera.status === 'closed' && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            primaryInput.current?.click();
          }
        }}
        onDragOver={scannerPage ? undefined : stageDragOver}
        onDragLeave={scannerPage ? undefined : stageDragLeave}
        onDrop={scannerPage ? undefined : dropFiles}
      >
        {camera.status === 'open' ? (
          <CameraPreview stream={camera.stream} retaking={retakeId !== undefined} onCapture={saveCapture} onFailure={cameraFailure} />
        ) : scannerPage ? (
          <div className="scanner-stage-content">
            <span className="scanner-stage-icon" aria-hidden="true"><Camera size={34} /></span>
            <h2>{uiText('Photo the back of the pack')}</h2>
            <p className="muted mt-1">{uiText('Show the ingredients and nutrition table. One photo is enough to start.')}</p>
            {camera.status === 'opening'
              ? <p className="muted mt-2" role="status">Waiting for camera permission… Respond to the browser prompt or close the camera.</p>
              : <div className="scanner-stage-actions">
                  <button className="button secondary" type="button" onClick={() => openCamera()}>
                    <Camera size={18} aria-hidden="true" /> {uiText("Take photo")}</button>
                  <label className="button secondary file-button">
                    <ImagePlus size={18} aria-hidden="true" /> {uiText("Upload images")}<input ref={primaryInput} type="file" className="sr-only" accept={imageAccept} multiple onClick={(event) => { event.currentTarget.value = ''; }} onChange={(event) => void chooseFiles(event)} />
                  </label>
                  {manualAction}
                </div>}
          </div>
        ) : (
          <div>
            <IconTile icon={camera.status === 'opening' ? Camera : ImagePlus} />
            <p className="mt-3 font-semibold">
              {camera.status === 'opening' ? 'Waiting for camera permission…' : 'Drop images here or click to browse'}
            </p>
            <p className="muted mt-1">
              {camera.status === 'opening' ? 'Respond to the browser prompt or close the camera.' : `JPEG, PNG, or WebP · up to 10 MB each · Select up to ${maxPhotos} photos at once or add them one by one`}
            </p>
          </div>
        )}
      </div>
      ) : null}
      {scannerPage && !collapsed && photos.length > 0 && photos.length < maxPhotos && camera.status === 'closed' && (
        <div className="scanner-add-row">
          <p>{uiText('Add more photos (optional, up to 5)')}</p>
          <button type="button" className="button secondary" onClick={() => openCamera()}>
            <Camera size={16} aria-hidden="true" /> {uiText("Take photo")}</button>
          <button type="button" className="button secondary" onClick={() => primaryInput.current?.click()}>
            <ImagePlus size={16} aria-hidden="true" /> {uiText("Add another photo")}</button>
          {manualAction}
        </div>
      )}
      {scannerPage && !collapsed && photos.length >= maxPhotos && camera.status === 'closed' && manualAction && (
        <div className="scanner-add-row">{manualAction}</div>
      )}
      {scannerPage ? (
        camera.status !== 'closed' && <div className="flex flex-wrap gap-3">
          <button className="button secondary" type="button" onClick={() => { close(); setFeedback('Camera closed.'); }}>{uiText("Close camera")}</button>
        </div>
      ) : (
      <div className="flex flex-wrap gap-3">
        {camera.status === 'closed' ? (
          <button className="button secondary" type="button" onClick={() => openCamera()}>
            <Camera size={18} aria-hidden="true" /> {uiText("Open camera")}</button>
        ) : (
          <button className="button secondary" type="button" onClick={() => { close(); setFeedback('Camera closed.'); }}>{uiText("Close camera")}</button>
        )}
        <label className="button secondary file-button">
          <ImagePlus size={18} aria-hidden="true" /> {uiText("Choose images")}<input ref={primaryInput} type="file" className="sr-only" accept={imageAccept} multiple onClick={(event) => { event.currentTarget.value = ''; }} onChange={(event) => void chooseFiles(event)} />
        </label>
        {camera.status === 'closed' && manualAction}
      </div>
      )}
      {scannerPage && (camera.status !== 'closed' || photos.length > 0) && (
        <input ref={primaryInput} type="file" className="sr-only" accept={imageAccept} multiple onClick={(event) => { event.currentTarget.value = ''; }} onChange={(event) => void chooseFiles(event)} />
      )}
      <input type="file" ref={replacementInput} hidden accept={imageAccept} onClick={(event) => { event.currentTarget.value = ''; }} onChange={(event) => {
        const target = replacementId.current;
        if (target !== undefined) void chooseFiles(event, target);
      }} />
      {(!scannerPage || !/photos? (added|captured|removed|replaced|retaken)\.|Camera closed\./.test(feedback)) && <p role="status" className="muted capture-status">{feedback}</p>}
      {errors.length > 0 && (
        <ul role="alert" className="upload-errors">
          {errors.map(({ id, message }) => <li key={id}>{message}</li>)}
        </ul>
      )}
      {photos.length > 0 && !collapsed && (
        <section className={scannerPage ? 'mt-3' : 'mt-5'} aria-label={uiText("Selected photos")}>
          <div className="comparison-toolbar">
            <div>
              {scannerPage
                ? <h3 className="font-semibold">{uiText('Selected photos ({count} of {total})', { count: photos.length, total: maxPhotos })}</h3>
                : <><h3 className="font-semibold">Selected photos ({photos.length})</h3>
                  <p className="muted text-sm">Up to {maxPhotos} photos for one product</p></>}
            </div>
            {!scannerPage && photos.length < maxPhotos && (
              <button type="button" className="button secondary" onClick={() => primaryInput.current?.click()}>
                <ImagePlus size={16} aria-hidden="true" /> Add another photo
              </button>
            )}
          </div>
          <ul className="photo-grid">
            {photos.map(({ id, file }, index) => {
              const actions = scannerPage ? <>
                <button type="button" className="button secondary scanner-photo-action" aria-label={`Replace ${file.name}`} title={uiText("Replace")} onClick={() => {
                  replacementId.current = id;
                  replacementInput.current?.click();
                }}><RefreshCw size={18} aria-hidden="true" /></button>
                <button type="button" className="button secondary scanner-photo-action" aria-label={`Retake ${file.name}`} title={uiText("Retake")} disabled={camera.status !== 'closed'} onClick={() => openCamera(id)}><Camera size={18} aria-hidden="true" /></button>
                <button type="button" className="button secondary scanner-photo-action" aria-label={`Remove ${file.name}`} title={uiText("Remove")} onClick={() => {
                  if (retakeId === id && camera.status !== 'closed') close();
                  if (draft?.result) setDraft(undefined);
                  setPhotos((current) => current.filter((photo) => photo.id !== id));
                  setFeedback('Photo removed.');
                }}><Trash2 size={18} aria-hidden="true" /></button>
              </> : <>
                <button type="button" className="button secondary" aria-label={`Replace ${file.name}`} title={uiText("Replace")} onClick={() => {
                  replacementId.current = id;
                  replacementInput.current?.click();
                }}>{uiText("Replace")}</button>
                <button type="button" className="button secondary" aria-label={`Retake ${file.name}`} title={uiText("Retake")} disabled={camera.status !== 'closed'} onClick={() => openCamera(id)}>{uiText("Retake")}</button>
                <button type="button" className="button secondary" aria-label={`Remove ${file.name}`} title={uiText("Remove")} onClick={() => {
                  if (retakeId === id && camera.status !== 'closed') close();
                  if (draft?.result) setDraft(undefined);
                  setPhotos((current) => current.filter((photo) => photo.id !== id));
                  setFeedback('Photo removed.');
                }}>{uiText("Remove")}</button>
              </>;
              return (
              <li className={`photo-card${scannerPage ? ' scanner-photo-tile' : ''}`} key={id}>
                <PhotoPreview key={file.name + file.lastModified} file={file} />
                {scannerPage ? (
                  <>
                    <p className="photo-name scanner-photo-tile-name" title={file.name}>{`Photo ${index + 1}`}</p>
                    <div className="photo-actions scanner-photo-tile-actions">{actions}</div>
                  </>
                ) : <>
                  <p className="photo-name">{`Photo ${index + 1} · `}{file.name}</p>
                  <div className="photo-actions">{actions}</div>
                </>}
              </li>
              );
            })}
          </ul>
        </section>
      )}
      {scannerPage ? <>
        {collapsed && (
          <div className="scanner-collapsed-strip">
            <div className="scanner-collapsed-thumbs" aria-hidden="true">
              {photos.length > 0
                ? photos.map(({ id, file }) => <PhotoPreview key={`${id}:${file.name}:${file.lastModified}`} file={file} />)
                : <span className="muted text-sm">{draft?.photoCount ?? 0} {uiText('Photos')}</span>}
            </div>
            {showProfile !== false && (
              <div className="scanner-collapsed-profile">
                <ProfileAvatar name={activeProfile?.name ?? 'FoodLens'} picture={activeProfile?.picture} />
                <span className="scanner-profile-strip-text">{activeProfile ? uiText('Checking this food for {name}', { name: activeProfile.name }) : uiText('No active profile selected')}</span>
                <button type="button" className="button secondary scanner-profile-change" aria-expanded={profilePickerOpen} onClick={() => { setInputExpanded(true); setProfilePickerOpen(true); }}>{uiText("Change")}</button>
              </div>
            )}
            <div className="scanner-collapsed-actions">
              <button type="button" className="button secondary" onClick={() => setInputExpanded(true)}>{uiText('Check again')}</button>
              <button type="button" className="button primary" onClick={newScan}>{uiText('New scan')}</button>
            </div>
          </div>
        )}
        <PackagedAnalysis draft={draft} onDraftChanged={()=>setDraftRevision((value)=>value+1)} files={files} scanAction={scanAction} showProfile={showProfile} afterResult={afterResult} scannerPage={scannerPage} onResultReady={(ready) => setResultReady(ready)} inputCollapsed={collapsed} resultActions={resultActions} />
        {offlineDrafts && !resultReady && <PendingScans compactSave owner={owner} files={files} opened={draft} onOpen={openDraft} refresh={draftRevision} />}
      </> : <>
        {offlineDrafts && <PendingScans owner={owner} files={files} opened={draft} onOpen={openDraft} refresh={draftRevision} />}
        <PackagedAnalysis draft={draft} onDraftChanged={()=>setDraftRevision((value)=>value+1)} files={files} scanAction={scanAction} showProfile={showProfile} afterResult={afterResult} scannerPage={scannerPage} />
      </>}
    </Panel>
    </div>
  );
}
