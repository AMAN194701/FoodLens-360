import { analysisPath, asRecord, isAnalysis, maxPhotoBytes } from '../../../shared/packaged-food';
import type { Analysis } from '../../../shared/packaged-food';
import { checkScanImage } from './images';

export class AnalysisRequestError extends Error {
  readonly retryAfter?: number;
  readonly reference?: string;

  constructor(message: string, retryAfter?: number, reference?: string) {
    super(message);
    this.retryAfter = retryAfter;
    this.reference = reference;
  }
}

async function preparePhoto(file: File, signal: AbortSignal) {
  const url = URL.createObjectURL(file);
  try {
    const sizingError = await checkScanImage(file);
    if (sizingError) throw new AnalysisRequestError(`${file.name}: ${sizingError}`);
    signal.throwIfAborted();
    const image = new Image();
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    if (Math.min(image.naturalWidth, image.naturalHeight) < 192) {
      throw new AnalysisRequestError(`${file.name} is too small to read reliably. Choose a larger, sharp photo.`);
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Photo could not be decoded');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const toJpeg = (quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      let jpeg = await toJpeg(0.92);
      if (jpeg && jpeg.size > maxPhotoBytes) jpeg = await toJpeg(0.78);
      if (!jpeg || !jpeg.size || jpeg.size > maxPhotoBytes) throw new Error('Photo could not be compressed');
      return jpeg;
    } finally {
      canvas.width = canvas.height = 0;
    }
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof AnalysisRequestError) throw error;
    throw new AnalysisRequestError(`${file.name} could not be prepared. Retake it or choose another photo.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function submitPhotos(files: File[], signal: AbortSignal): Promise<Analysis> {
  const form = new FormData();
  for (const [index, file] of files.entries()) {
    signal.throwIfAborted();
    form.append('images', await preparePhoto(file, signal), `photo-${index + 1}.jpg`);
  }

  const response = await fetch(analysisPath, { method: 'POST', body: form, signal, credentials: 'omit' });
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const payload = asRecord(data);
    const message = typeof payload?.error === 'string' && payload.error.length <= 300
      ? payload.error
      : 'Could not reach the local analysis service. Make sure the Worker is running and retry.';
    const seconds = Number(response.headers.get('Retry-After'));
    const retryAfter = response.status === 429 && Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 86400) : undefined;
    const reference = typeof payload?.reference === 'string' && /^[a-f0-9-]{36}$/.test(payload.reference) ? payload.reference : undefined;
    throw new AnalysisRequestError(message, retryAfter, reference);
  }
  if (!isAnalysis(data, files.length)) throw new AnalysisRequestError('The analysis response could not be read. Please retry.');
  return data;
}
