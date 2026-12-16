import { imageDimensions, imageMime } from '../../../shared/image-format';

export const imageAccept = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
export const imageLimit = 10 * 1024 * 1024;

const compressedHeaderBytes = 64 * 1024;
const maxSourceSide = 12_000;
const maxSourcePixels = 64_000_000;

export async function checkScanImage(file: File) {
  if (!file.size || file.size > imageLimit) return 'Choose a photo under 10 MB.';
  const header = new Uint8Array(await file.slice(0, compressedHeaderBytes).arrayBuffer());
  const mime = imageMime(header);
  if (!mime) return 'Choose a JPEG, PNG, or WebP image.';
  // JPEGs may store several metadata segments before the dimensions.
  const size = imageDimensions(header) ?? (mime === 'image/jpeg' && file.size > header.byteLength
    ? imageDimensions(new Uint8Array(await file.arrayBuffer())) : undefined);
  if (!size?.width || !size.height) return 'This image could not be opened. Choose another file.';
  if (size.width > maxSourceSide || size.height > maxSourceSide || size.width * size.height > maxSourcePixels) {
    return 'This photo has too many pixels. Resize it or choose another photo.';
  }
}

export async function validateImage(file: File, forScan = false): Promise<string | undefined> {
  if (file.size === 0) return 'This file is empty.';
  if (file.size > imageLimit) return 'This image exceeds 10 MB.';

  try {
    if (forScan) {
      const error = await checkScanImage(file);
      if (error) return error;
    } else if (!imageMime(new Uint8Array(await file.slice(0, 12).arrayBuffer()))) {
      return 'Choose a JPEG, PNG, or WebP image.';
    }

    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return 'This image could not be opened. Choose another file.';
  }
}

export function captureFrame(video: HTMLVideoElement): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext('2d');

  if (!context || !video.videoWidth || !video.videoHeight) {
    return Promise.reject(new Error('Camera frame unavailable'));
  }

  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob && blob.size <= imageLimit) resolve(blob);
      else reject(new Error('Could not encode the camera frame'));
    }, 'image/jpeg', 0.9);
  });
}
