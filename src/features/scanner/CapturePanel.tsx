import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { Camera, ImagePlus, ShieldCheck } from 'lucide-react';
import { IconTile, Panel } from '../../components/ui';
import { CameraPreview } from './CameraPreview';
import { PackagedAnalysis } from './PackagedAnalysis';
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

export function CapturePanel({ hint, packaged }: { hint: string; packaged: boolean }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const files = useMemo(() => photos.map(({ file }) => file), [photos]);
  const [feedback, setFeedback] = useState('');
  const [errors, setErrors] = useState<{ id: number; message: string }[]>([]);
  const [dragging, setDragging] = useState(false);
  const [retakeId, setRetakeId] = useState<number>();
  const nextId = useRef(0);
  const cameraCount = useRef(0);
  const replacementInput = useRef<HTMLInputElement>(null);
  const replacementId = useRef<number>(undefined);

  const reportCameraError = useCallback((message: string) => {
    setFeedback(message);
  }, []);
  const { camera, open, close } = useCamera(reportCameraError);

  function storePhotos(added: Photo[], replaceId?: number) {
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
    const results = await Promise.all(files.map(async (file) => {
      const id = nextId.current++;
      return { id, file, error: await validateImage(file) };
    }));
    const valid = results.filter(({ error }) => !error);
    storePhotos(valid, replaceId);
    setErrors(results.flatMap(({ id, file, error }) => error ? [{ id, message: `${file.name}: ${error}` }] : []));
    if (valid.length) {
      setFeedback(replaceId === undefined
        ? `${valid.length} ${valid.length === 1 ? 'photo' : 'photos'} added.`
        : 'Photo replaced.');
    }
  }

  function chooseFiles(event: ChangeEvent<HTMLInputElement>, replaceId?: number) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    void addFiles(files, replaceId);
  }

  function dropFiles(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void addFiles(Array.from(event.dataTransfer.files));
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

  return (
    <Panel className="capture-panel">
      <h2>Add photos</h2>
      <p className="muted mt-2">{hint}</p>
      <div
        className={`capture-stage${dragging ? ' is-dragging' : ''}`}
        data-testid="photo-drop-zone"
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={dropFiles}
      >
        {camera.status === 'open' ? (
          <CameraPreview stream={camera.stream} retaking={retakeId !== undefined} onCapture={saveCapture} onFailure={cameraFailure} />
        ) : (
          <div>
            <IconTile icon={camera.status === 'opening' ? Camera : ImagePlus} />
            <p className="mt-3 font-semibold">
              {camera.status === 'opening' ? 'Waiting for camera permission…' : 'Drop images here'}
            </p>
            <p className="muted mt-1">
              {camera.status === 'opening' ? 'Respond to the browser prompt or close the camera.' : 'JPEG, PNG, or WebP · up to 10 MB each'}
            </p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        {camera.status === 'closed' ? (
          <button className="button secondary" type="button" onClick={() => openCamera()}>
            <Camera size={18} aria-hidden="true" /> Open camera
          </button>
        ) : (
          <button className="button secondary" type="button" onClick={() => { close(); setFeedback('Camera closed.'); }}>Close camera</button>
        )}
        <label className="button primary file-button">
          <ImagePlus size={18} aria-hidden="true" /> Choose images
          <input type="file" className="sr-only" accept={imageAccept} multiple onChange={(event) => chooseFiles(event)} />
        </label>
        <input type="file" ref={replacementInput} hidden accept={imageAccept} onChange={(event) => {
          const target = replacementId.current;
          if (target !== undefined) chooseFiles(event, target);
        }} />
      </div>
      <p role="status" className="muted capture-status">{feedback}</p>
      {errors.length > 0 && (
        <ul role="alert" className="upload-errors">
          {errors.map(({ id, message }) => <li key={id}>{message}</li>)}
        </ul>
      )}
      {photos.length > 0 && (
        <section className="mt-5" aria-label="Selected photos">
          <h3 className="font-semibold">Selected photos ({photos.length})</h3>
          <ul className="photo-grid">
            {photos.map(({ id, file }, index) => (
              <li className="photo-card" key={id}>
                <PhotoPreview key={file.name + file.lastModified} file={file} />
                <p className="photo-name">{packaged && `Photo ${index + 1} · `}{file.name}</p>
                <div className="photo-actions">
                  <button type="button" className="button secondary" aria-label={`Replace ${file.name}`} onClick={() => {
                    replacementId.current = id;
                    replacementInput.current?.click();
                  }}>Replace</button>
                  <button type="button" className="button secondary" aria-label={`Retake ${file.name}`} disabled={camera.status !== 'closed'} onClick={() => openCamera(id)}>Retake</button>
                  <button type="button" className="button secondary" aria-label={`Remove ${file.name}`} onClick={() => {
                    if (retakeId === id && camera.status !== 'closed') close();
                    setPhotos((current) => current.filter((photo) => photo.id !== id));
                    setFeedback('Photo removed.');
                  }}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {packaged ? <PackagedAnalysis files={files} /> : (
        <p className="privacy-note"><ShieldCheck size={18} aria-hidden="true" /> Photos stay in this browser session. Image analysis is unavailable for this mode.</p>
      )}
    </Panel>
  );
}
