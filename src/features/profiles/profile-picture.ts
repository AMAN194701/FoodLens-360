import { validateImage } from '../scanner/images';
import { pictureLimit } from './profiles';

export async function resizeProfilePicture(file: File) {
  const reason = await validateImage(file);
  if (reason) throw new Error(reason);
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (side < 32) throw new Error('Choose a picture at least 32 by 32 pixels.');
    const size = Math.min(side, 256);
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not resize the picture.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    let data = canvas.toDataURL('image/jpeg', 0.83);
    if (data.length > pictureLimit) data = canvas.toDataURL('image/jpeg', 0.68);
    if (data.length > pictureLimit || !data.startsWith('data:image/jpeg;base64,/9j/')) throw new Error('Try a different picture.');
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}
