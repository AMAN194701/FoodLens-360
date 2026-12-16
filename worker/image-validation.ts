import { crc32 } from 'node:zlib';
import { fourCC, imageDimensions, imageMime, imageView, jpegFrame, maxImageSegments, webpFrame } from '../shared/image-format.ts';

const maxSide = 4096;
const maxPixels = 8_388_608;
export const maxBatchPixels = 32_000_000;
const maxScanEscapes = 65_536;

type ImageMime = NonNullable<ReturnType<typeof imageMime>>;
type CheckDeadline = () => void;
type OmitRange = (start: number, end: number) => void;

function validJpeg(bytes: Uint8Array, checkDeadline: CheckDeadline, omit?: OmitRange) {
  const view = imageView(bytes);
  let frame: Uint8Array | undefined;
  let quantization = 0, huffman = 0;
  let progressive = false, inScan = false;
  const scanned = new Set<number>();
  let entropyStart = 0, escapes = 0;
  for (let offset = 2, segments = 0; offset < bytes.length;) {
    if (inScan) {
      const marker = bytes.indexOf(255, offset);
      if (marker < 0) return false;
      offset = marker;
    }
    const markerStart = offset;
    if (bytes[offset++] !== 255) return false;
    while (bytes[offset] === 255 && offset - markerStart <= maxImageSegments) offset++;
    const marker = bytes[offset++];
    if (marker === undefined || marker === 255) return false;
    if (inScan && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) {
      if (++escapes > maxScanEscapes) return false;
      if ((escapes & 1023) === 0) checkDeadline();
      continue;
    }
    checkDeadline();
    if (inScan && markerStart === entropyStart) return false;
    inScan = false;
    if (marker === 0xd9) return scanned.size === (frame?.length ?? 0) / 3 && scanned.size > 0 && offset === bytes.length;
    if (++segments > maxImageSegments || marker < 0xc0 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)
      || offset + 2 > bytes.length) return false;

    const length = view.getUint16(offset);
    const start = offset + 2;
    const end = offset + length;
    if (length < 2 || end > bytes.length) return false;
    if (jpegFrame(marker)) {
      const count = bytes[start + 5];
      if (length < 8 || count === undefined || frame || ![0xc0, 0xc1, 0xc2].includes(marker) || bytes[start] !== 8
        || ![1, 3, 4].includes(count) || length !== 8 + count * 3) return false;
      progressive = marker === 0xc2;
      frame = bytes.subarray(start + 6, end);
      const components = new Set<number>();
      for (let i = 0; i < frame.length; i += 3) {
        const id = frame[i]!;
        const sampling = frame[i + 1]!;
        if (components.has(id) || (sampling >>> 4) < 1 || (sampling >>> 4) > 4
          || (sampling & 15) < 1 || (sampling & 15) > 4 || frame[i + 2]! > 3) return false;
        components.add(id);
      }
    } else if (marker === 0xdb) {
      if (start === end) return false;
      for (let i = start; i < end;) {
        const table = bytes[i++]!;
        if ((table >>> 4) > 1 || (table & 15) > 3) return false;
        i += table >>> 4 ? 128 : 64;
        if (i > end) return false;
        quantization |= 1 << (table & 15);
      }
    } else if (marker === 0xc4) {
      if (start === end) return false;
      for (let i = start; i < end;) {
        const table = bytes[i++]!;
        if ((table >>> 4) > 1 || (table & 15) > 3 || i + 16 > end) return false;
        let codes = 0, space = 1;
        for (let level = 0; level < 16; level++) {
          const count = bytes[i++]!;
          codes += count;
          space = 2 * space - count;
          if (space < 0) return false;
        }
        if (!codes || codes > 256 || (i += codes) > end) return false;
        huffman |= 1 << (4 * (table >>> 4) + (table & 15));
      }
    } else if (marker === 0xda) {
      const count = bytes[start];
      if (length < 6 || count === undefined || !frame || !quantization || !huffman || count < 1 || count > frame.length / 3 || length !== 6 + 2 * count) return false;
      const firstCoefficient = bytes[end - 3]!, lastCoefficient = bytes[end - 2]!;
      const highBit = bytes[end - 1]! >>> 4, lowBit = bytes[end - 1]! & 15;
      if (progressive) {
        if (firstCoefficient > lastCoefficient || lastCoefficient > 63 || (firstCoefficient === 0 ? lastCoefficient !== 0 : count !== 1)
          || lowBit > 13 || highBit > 13 || (highBit !== 0 && highBit !== lowBit + 1)) return false;
      } else if (firstCoefficient !== 0 || lastCoefficient !== 63 || highBit || lowBit) return false;
      const components = new Set<number>();
      for (let i = 0; i < count; i++) {
        const id = bytes[start + 1 + 2 * i]!;
        const component = frame.findIndex((value, index) => index % 3 === 0 && value === id);
        if (components.has(id) || component < 0 || !(quantization & (1 << frame[component + 2]!))) return false;
        const tables = bytes[start + 2 + 2 * i]!;
        const dc = tables >>> 4, ac = tables & 15;
        if (dc > 3 || ac > 3 || ((!progressive || (firstCoefficient === 0 && highBit === 0)) && !(huffman & (1 << dc)))
          || ((!progressive || firstCoefficient !== 0) && !(huffman & (1 << (4 + ac))))) return false;
        if (firstCoefficient === 0 && highBit === 0) scanned.add(id);
        components.add(id);
      }
      inScan = true;
      entropyStart = end;
    } else if (!(marker >= 0xe0 && marker <= 0xef) && marker !== 0xfe && !(marker === 0xdd && length === 4)) {
      return false;
    } else if (marker !== 0xdd) {
      // Bare JFIF and Adobe color-transform headers have no thumbnail or free-form fields.
      const jfif = marker === 0xe0 && length === 16 && fourCC(bytes, start) === 'JFIF'
        && bytes[start + 4] === 0 && view.getUint16(end - 2) === 0;
      const adobe = marker === 0xee && length === 14 && fourCC(bytes, start) === 'Adob' && bytes[start + 4] === 101
        && view.getUint16(start + 5) === 100 && view.getUint32(start + 7) === 0 && bytes[end - 1]! <= 2;
      if (!jfif && !adobe) omit?.(markerStart, end);
    }
    offset = end;
  }
  return false;
}

const pngDepths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
const pngColorChunkSizes = new Map([['cHRM', 32], ['gAMA', 4], ['sRGB', 1]]);
function validPng(bytes: Uint8Array, checkDeadline: CheckDeadline, omit?: OmitRange) {
  const view = imageView(bytes);
  if (bytes.length < 33) return false;
  const depth = bytes[24]!, color = bytes[25]!;
  if (!pngDepths[color]?.includes(depth) || bytes[26] !== 0 || bytes[27] !== 0 || bytes[28]! > 1) return false;
  let palette = 0, compressedBytes = 0, idatSeen = false, idatEnded = false, zlibHeader = 0;
  let transparency = false;
  for (let offset = 8, chunks = 0; offset + 12 <= bytes.length && chunks < maxImageSegments; chunks++) {
    checkDeadline();
    const length = view.getUint32(offset);
    const type = fourCC(bytes, offset + 4)!;
    const start = offset + 8;
    const end = start + length;
    if (end + 4 > bytes.length || !/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type)) return false;
    if (idatSeen && type !== 'IDAT') idatEnded = true;
    if (type === 'IHDR') {
      if (offset !== 8 || length !== 13) return false;
    } else if (type === 'PLTE') {
      if (palette || idatSeen || color === 0 || color === 4 || !length || length % 3 !== 0
        || length > 3 * (color === 3 ? 2 ** depth : 256)) return false;
      palette = length / 3;
    } else if (type === 'IDAT') {
      if (idatEnded || (color === 3 && !palette)) return false;
      idatSeen = true;
      for (let i = 0; i < length && compressedBytes + i < 2; i++) zlibHeader = (zlibHeader << 8) | bytes[start + i]!;
      compressedBytes += length;
    } else if (type === 'IEND') {
      if (length || end + 4 !== bytes.length || compressedBytes < 8 || (zlibHeader >> 8 & 15) !== 8
        || zlibHeader >>> 12 > 7 || (zlibHeader & 32) || zlibHeader % 31 !== 0) return false;
    } else if (type.charCodeAt(0) < 97 || ['acTL', 'fcTL', 'fdAT'].includes(type)) {
      return false;
    } else if (type === 'tRNS') {
      if (transparency || idatSeen || !(color === 0 && length === 2 || color === 2 && length === 6
        || color === 3 && length > 0 && length <= palette)) return false;
      transparency = true;
    } else if (pngColorChunkSizes.get(type) !== length) {
      omit?.(offset, end + 4);
    }
    if (crc32(bytes.subarray(offset + 4, end)) !== view.getUint32(end)) return false;
    if (type === 'IEND') return true;
    offset = end + 4;
  }
  return false;
}

function validWebp(bytes: Uint8Array, checkDeadline: CheckDeadline, omit?: OmitRange) {
  const view = imageView(bytes);
  if (view.getUint32(4, true) + 8 !== bytes.length) return false;
  let extended: ReturnType<typeof webpFrame>;
  let frame = false, alpha = false, flags = 0;
  const metadata = new Set<string>();
  for (let offset = 12, chunks = 0; offset < bytes.length; chunks++) {
    checkDeadline();
    if (offset + 8 > bytes.length || chunks >= maxImageSegments) return false;
    const type = fourCC(bytes, offset)!;
    const length = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = start + length;
    const next = end + (length % 2);
    if (next > bytes.length || (next > end && bytes[end] !== 0)) return false;
    if (type === 'VP8X') {
      if (offset !== 12 || length !== 10 || (bytes[start]! & 0xc3) || (view.getUint32(start) & 0xffffff)) return false;
      extended = webpFrame(bytes, offset, end);
      flags = bytes[start]!;
    } else if (type === 'VP8 ' || type === 'VP8L') {
      if (frame || (offset !== 12 && !extended)) return false;
      const dimensions = webpFrame(bytes, offset, end);
      if (!dimensions?.width || !dimensions.height
        || (extended && (dimensions.width !== extended.width || dimensions.height !== extended.height))) return false;
      if (type === 'VP8 ') {
        const partition = ((bytes[start + 2]! << 16) | (bytes[start + 1]! << 8) | bytes[start]!) >>> 5;
        if (!partition || partition > length - 10) return false;
      } else if (length <= 5 || alpha) return false;
      if (type === 'VP8 ' && Boolean(flags & 0x10) !== alpha) return false;
      frame = true;
    } else if (type === 'ALPH') {
      if (!extended || !(flags & 0x10) || frame || alpha || length < 2 || (bytes[start]! & 0xc0)) return false;
      alpha = true;
    } else if (type === 'ANIM' || type === 'ANMF') {
      return false;
    } else if (type === 'ICCP' || type === 'EXIF' || type === 'XMP ') {
      const flag = { ICCP: 0x20, EXIF: 0x08, 'XMP ': 0x04 }[type];
      if (!extended || !(flags & flag) || metadata.has(type) || (type === 'ICCP' && (frame || alpha))) return false;
      metadata.add(type);
      omit?.(offset, next);
    } else {
      omit?.(offset, next);
    }
    offset = next;
  }
  return frame && Boolean(flags & 0x20) === metadata.has('ICCP')
    && Boolean(flags & 0x08) === metadata.has('EXIF') && Boolean(flags & 0x04) === metadata.has('XMP ');
}

export function inspectUploadImage(bytes: Uint8Array, declaredType: string, checkDeadline: CheckDeadline, omit?: OmitRange) {
  const mimeType = imageMime(bytes);
  if (!mimeType || declaredType !== mimeType) return { status: 'unsupported' } as const;
  const size = imageDimensions(bytes);
  if (!size?.width || !size.height) return { status: 'invalid' } as const;
  const pixels = size.width * size.height;
  if (size.width > maxSide || size.height > maxSide || pixels > maxPixels) return { status: 'dimensions' } as const;
  const validators: Record<ImageMime, (bytes: Uint8Array, checkDeadline: CheckDeadline, omit?: OmitRange) => boolean> = {
    'image/jpeg': validJpeg, 'image/png': validPng, 'image/webp': validWebp,
  };
  if (!validators[mimeType](bytes, checkDeadline, omit)) return { status: 'invalid' } as const;
  return { status: 'ok', mimeType, pixels } as const;
}

export function prepareProviderImage(bytes: Uint8Array, declaredType: string, checkDeadline: CheckDeadline) {
  const ranges: [number, number][] = [];
  let removed = 0;
  const result = inspectUploadImage(bytes, declaredType, checkDeadline, (start, end) => {
    ranges.push([start, end]);
    removed += end - start;
  });
  if (result.status !== 'ok') return result;
  if (!removed) return { ...result, bytes };

  const clean = new Uint8Array(bytes.length - removed);
  let cursor = 0, output = 0;
  for (const [start, end] of ranges) {
    clean.set(bytes.subarray(cursor, start), output);
    output += start - cursor;
    cursor = end;
  }
  clean.set(bytes.subarray(cursor), output);
  if (result.mimeType === 'image/webp') {
    imageView(clean).setUint32(4, clean.length - 8, true);
    if (fourCC(clean, 12) === 'VP8X') clean[20] = clean[20]! & ~0x2c;
  }
  return { ...result, bytes: clean };
}
