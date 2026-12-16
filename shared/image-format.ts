export function imageMime(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return 'image/png';
  if (fourCC(bytes, 0) === 'RIFF' && fourCC(bytes, 8) === 'WEBP') return 'image/webp';
}

export function fourCC(bytes: Uint8Array, offset: number) {
  if (offset + 4 <= bytes.length) {
    return String.fromCharCode(bytes[offset]!, bytes[offset + 1]!, bytes[offset + 2]!, bytes[offset + 3]!);
  }
}

export const imageView = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
export const jpegFrame = (marker: number) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
export const maxImageSegments = 4096;

// Header probe for use before native browser decoding. The Worker validates the full file structure.
export function imageDimensions(bytes: Uint8Array) {
  const view = imageView(bytes);
  switch (imageMime(bytes)) {
    case 'image/jpeg':
      for (let offset = 2, segments = 0; offset + 4 <= bytes.length && segments < maxImageSegments; segments++) {
        if (bytes[offset++] !== 255) return;
        const fillStart = offset;
        while (bytes[offset] === 255 && offset - fillStart < maxImageSegments) offset++;
        const marker = bytes[offset++];
        if (marker === undefined || marker === 255 || marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) return;
        const length = view.getUint16(offset);
        if (length < 2) return;
        if (jpegFrame(marker) && length >= 8 && offset + 7 <= bytes.length) {
          return { width: view.getUint16(offset + 5), height: view.getUint16(offset + 3) };
        }
        offset += length;
      }
      return;
    case 'image/png':
      if (bytes.length >= 24 && view.getUint32(8) === 13 && fourCC(bytes, 12) === 'IHDR') {
        return { width: view.getUint32(16), height: view.getUint32(20) };
      }
      return;
    case 'image/webp':
      return webpFrame(bytes, 12, bytes.length);
  }
}

export function webpFrame(bytes: Uint8Array, offset: number, end: number) {
  const start = offset + 8;
  const view = imageView(bytes);
  switch (fourCC(bytes, offset)) {
    case 'VP8X':
      if (start + 10 <= end) {
        return { width: 1 + (view.getUint32(start + 4, true) & 0xffffff), height: 1 + (view.getUint32(start + 6, true) >>> 8) };
      }
      return;
    case 'VP8L':
      if (start + 5 <= end && bytes[start] === 0x2f) {
        const packed = view.getUint32(start + 1, true);
        if (packed >>> 29 === 0) return { width: 1 + (packed & 0x3fff), height: 1 + ((packed >>> 14) & 0x3fff) };
      }
      return;
    case 'VP8 ':
      if (start + 10 <= end && !(bytes[start]! & 1) && bytes[start + 3] === 0x9d
        && bytes[start + 4] === 0x01 && bytes[start + 5] === 0x2a) {
        return { width: view.getUint16(start + 6, true) & 0x3fff, height: view.getUint16(start + 8, true) & 0x3fff };
      }
  }
}
