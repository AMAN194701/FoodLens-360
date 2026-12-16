// Synthetic 16 × 16 RGB gradient encoded using cjpeg, FFmpeg and cwebp. No product photos.
import { crc32 } from 'node:zlib';

export const jpegBytes = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAx" +
  "NDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy" +
  "MjIyMjIyMjL/wAARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAABgf/xAAYEAACAwAAAAAAAAAAAAAAAAAABAUi" +
  "Mf/EABUBAQEAAAAAAAAAAAAAAAAAAAIE/8QAGhEAAgIDAAAAAAAAAAAAAAAAAAUEBiExYf/aAAwDAQACEQMRAD8AniEFlBMjBZQS" +
  "oQWUEyEFlCSW16Kvu9ZP/9k=", 'base64');
export const progressiveJpegBytes = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAx" +
  "NDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy" +
  "MjIyMjIyMjL/wgARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAABQb/xAAVAQEBAAAAAAAAAAAAAAAAAAABA//a" +
  "AAwDAQACEAMQAAABnU004v8A/8QAFhAAAwAAAAAAAAAAAAAAAAAAAAID/9oACAEBAAEFAkgJASAkD//EABYRAAMAAAAAAAAAAAAA" +
  "AAAAAAAEBf/aAAgBAwEBPwGe6f/EABYRAAMAAAAAAAAAAAAAAAAAAAADBP/aAAgBAgEBPwFtR//EABQQAQAAAAAAAAAAAAAAAAAA" +
  "ACD/2gAIAQEABj8CH//EABUQAQEAAAAAAAAAAAAAAAAAAABh/9oACAEBAAE/IZJJJP/aAAwDAQACAAMAAAAQy//EABYRAAMAAAAA" +
  "AAAAAAAAAAAAAAAhMf/aAAgBAwEBPxCLP//EABURAQEAAAAAAAAAAAAAAAAAAABh/9oACAECAQE/ELv/xAAVEAEBAAAAAAAAAAAA" +
  "AAAAAAAAMf/aAAgBAQABPxCbFmzf/9k=", 'base64');
export const pngBytes = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAAAAAAAAQCEeRdzAAAAHElEQVR4nGNkYEgQYGAgHrGA" +
  "CFLAqIZRDUNHAwC8WwJ+n5v+0gAAAABJRU5ErkJggg==", 'base64');
export const webpBytes = Buffer.from(
  "UklGRlAAAABXRUJQVlA4IEQAAADwAQCdASoQABAAAgA0JbACdAEPC/vMGwAA/vzJXtkxNWRnO9y/cFnqN+TxMvc/46Shxoud+4Nf" +
  "/kXup//PIGuX6AAAAA==", 'base64');
export const losslessWebpBytes = Buffer.from(
  "UklGRi4AAABXRUJQVlA4TCIAAAAvD8ADALkyRPQ/dhHR/wCRtk0l3L/hwdOBGLCYAKoO1H8A", 'base64');
export const extendedWebpBytes = Buffer.from(
  "UklGRnwAAABXRUJQVlA4WAoAAAAEAAAADwAADwAAVlA4IEQAAADwAQCdASoQABAAAgA0JbACdAEPC/vMGwAA/vzJXtkxNWRnO9y/" +
  "cFnqN+TxMvc/46Shxoud+4Nf/kXup//PIGuX6AAAAFhNUCARAAAAc3ludGhldGljLWZpeHR1cmUA", 'base64');

// The generated PNG has a 21-byte pHYs chunk between IHDR and IDAT.
export const pngPixelsOnly = Buffer.concat([pngBytes.subarray(0, 33), pngBytes.subarray(54)]);
export const syntheticImageNote = 'synthetic-image-note@example.test';

export function jpegImageDescription() {
  const description = Buffer.from(`${syntheticImageNote}\0`);
  const exif = Buffer.alloc(4 + 6 + 26 + description.length);
  exif.writeUInt16BE(0xffe1);
  exif.writeUInt16BE(exif.length - 2, 2);
  exif.write('Exif\0\0II', 4);
  exif.writeUInt16LE(42, 12);
  exif.writeUInt32LE(8, 14);
  exif.writeUInt16LE(1, 18);
  exif.writeUInt16LE(0x010e, 20);
  exif.writeUInt16LE(2, 22);
  exif.writeUInt32LE(description.length, 24);
  exif.writeUInt32LE(26, 28);
  description.copy(exif, 36);
  return exif;
}

export function pngWithImageDescription() {
  const note = Buffer.from(`Description\0${syntheticImageNote}`);
  const chunk = Buffer.alloc(note.length + 12);
  chunk.writeUInt32BE(note.length);
  chunk.write('tEXt', 4);
  note.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return Buffer.concat([pngBytes.subarray(0, 33), chunk, pngBytes.subarray(33)]);
}
