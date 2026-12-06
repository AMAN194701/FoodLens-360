import { imageMime } from '../../../shared/image-format';

export const imageAccept = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
export const imageLimit = 10 * 1024 * 1024;

export async function validateImage(file: File): Promise<string | undefined> {
  if (file.size === 0) return 'This file is empty.';
  if (file.size > imageLimit) return 'This image exceeds 10 MB.';

  try {
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (!imageMime(bytes)) return 'Choose a JPEG, PNG, or WebP image.';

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
