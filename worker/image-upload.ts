import { maxPhotoBytes, maxPhotos } from '../shared/packaged-food.ts';
import { BodyLimitError, boundedBody, checkBodyLength } from './bounded-body.ts';
import { maxBatchPixels, prepareProviderImage } from './image-validation.ts';

export const maxUploadBytes = maxPhotoBytes * maxPhotos + 64 * 1024;
const uploadTimeoutMs = 35_000;
const validationTimeoutMs = 2_000;

export class UploadError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const sizeError = () => new UploadError(413, 'This submission is too large. Choose fewer photos.');
const timeoutError = () => new UploadError(408, 'The upload took too long. Retry with fewer photos.');
const malformedError = () => new UploadError(400, 'The photos could not be read. Choose them again and retry.');

export async function readImages(request: Request, readDeadline = AbortSignal.timeout(uploadTimeoutMs)) {
  const contentType = request.headers.get('Content-Type') ?? '';
  if (!/^multipart\/form-data\s*;/i.test(contentType) || !request.body) {
    throw new UploadError(415, 'Submit images as multipart form data.');
  }
  const boundary = contentType.match(/;\s*boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))\s*(?:;|$)/i);
  const delimiter = boundary?.[1] ?? boundary?.[2];
  if (!delimiter || !/^[a-zA-Z0-9'()+_,./:=? -]{1,70}$/.test(delimiter) || delimiter.endsWith(' ')) throw malformedError();
  const signal = AbortSignal.any([request.signal, readDeadline]);
  let form: FormData;
  try {
    checkBodyLength(request.headers, maxUploadBytes);
    form = await new Response(boundedBody(request.body, maxUploadBytes, signal), {
      headers: { 'Content-Type': contentType },
    }).formData();
    signal.throwIfAborted();
  } catch (error) {
    if (error instanceof BodyLimitError) throw sizeError();
    if (readDeadline.aborted) throw timeoutError();
    throw malformedError();
  }

  const parts = form.getAll('images');
  if (!parts.length || parts.length > maxPhotos) {
    throw new UploadError(400, `Submit one to ${maxPhotos} photos of a single product.`);
  }
  for (const name of form.keys()) {
    if (name !== 'images') throw new UploadError(400, `Submit one to ${maxPhotos} photos of a single product.`);
  }
  const files = parts.filter((part) => typeof part !== 'string');
  if (files.length !== parts.length) throw new UploadError(400, 'A submitted photo is empty.');
  for (const file of files) {
    if (!file.size) throw new UploadError(400, 'A submitted photo is empty.');
    if (file.size > maxPhotoBytes) throw new UploadError(413, 'A submitted photo is too large.');
  }

  const validationDeadline = Date.now() + validationTimeoutMs;
  const checkDeadline = () => {
    request.signal.throwIfAborted();
    if (Date.now() >= validationDeadline) throw timeoutError();
  };
  let totalPixels = 0;
  const images: { mimeType: string; bytes: Uint8Array }[] = [];
  for (const file of files) {
    checkDeadline();
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = prepareProviderImage(bytes, file.type, checkDeadline);
    checkDeadline();
    if (result.status === 'unsupported') throw new UploadError(415, 'Use a JPEG, PNG, or WebP image.');
    if (result.status === 'invalid') throw new UploadError(400, 'A photo is incomplete or damaged. Retake it or choose another photo.');
    if (result.status === 'dimensions' || (totalPixels += result.pixels) > maxBatchPixels) {
      throw new UploadError(413, 'The photos have too many pixels. Resize them or choose fewer photos.');
    }
    images.push({ mimeType: result.mimeType, bytes: result.bytes });
  }
  return images;
}
