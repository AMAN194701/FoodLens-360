import type { Reading } from './packaged-food.ts';

const identityFields = ['brand', 'product_name', 'variant', 'barcode', 'package_weight'] as const;
type IdentityField = (typeof identityFields)[number];
export type PhotoIdentity = {
  photo: number;
  links: { photo: number; evidence: string }[];
  readings: Reading[];
};

export function identityText(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function barcodeDigits(value: string) {
  return value.replace(/[\s-]/g, '');
}

export function isBarcode(value: string) {
  const digits = barcodeDigits(value);
  if (!/^(?:\d{8}|\d{12,14})$/.test(digits)) return false;
  // A printed GTIN check digit catches many transcription mistakes.
  return [...digits].reverse().reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10 === 0;
}

function packageSize({ value, unit }: Reading) {
  const written = identityText(`${value} ${unit}`);
  if (!/^\d+(?:\.\d+)?$/.test(value)) return written;
  const amount = Number(value);
  switch (identityText(unit)) {
    case 'g': return `${amount}g`;
    case 'kg': return `${amount * 1000}g`;
    case 'ml': return `${amount}ml`;
    case 'l': return `${amount * 1000}ml`;
    default: return written;
  }
}

function identity(readings: Reading[]) {
  const result: Partial<Record<IdentityField, string>> = {};
  for (const field of identityFields) {
    const values = readings.filter((reading) => reading.field === field).map((reading) => {
      if (field === 'package_weight') return packageSize(reading);
      if (field === 'barcode') return barcodeDigits(reading.value).padStart(14, '0');
      return identityText(reading.value);
    }).filter((value): value is string => !!value);
    const unique = new Set(values);
    if (unique.size === 1) result[field] = values[0];
  }
  return result;
}

function contained(short: string, long: string) {
  return ` ${long} `.includes(` ${short} `);
}

function incompatible(left?: string, right?: string) {
  return !!left && !!right && !contained(left, right) && !contained(right, left);
}

export function matchProducts(photos: PhotoIdentity[]) {
  const ids = photos.map(({ readings }) => identity(readings));
  const connections = new Map(photos.map(({ photo }) => [photo, new Set<number>()]));
  let identityConflict = false;

  for (const [index, left] of photos.entries()) {
    const a = ids[index];
    if (!a) continue;
    for (const [offset, right] of photos.slice(index + 1).entries()) {
      const b = ids[index + offset + 1];
      if (!b) continue;
      const sameBarcode = !!a.barcode && a.barcode === b.barcode;
      const differentBarcode = !!a.barcode && !!b.barcode && a.barcode !== b.barcode;
      const sameName = !!a.product_name && a.product_name === b.product_name;
      const nameAndBrand = sameName && !!a.brand && a.brand === b.brand;
      const sizesDiffer = !!a.package_weight && !!b.package_weight && a.package_weight !== b.package_weight;
      const unlikeName = incompatible(a.product_name, b.product_name);
      const unlikeBrand = incompatible(a.brand, b.brand);
      const unlikeVariant = incompatible(a.variant, b.variant);
      if (unlikeVariant || (!sameBarcode && (unlikeName || unlikeBrand))
          || (differentBarcode && !(nameAndBrand && sizesDiffer))) return 'different_products';
      if (sizesDiffer || unlikeName || unlikeBrand) {
        identityConflict = true;
        continue;
      }

      const bothVariants = !!a.variant && !!b.variant && a.variant === b.variant;
      const namedMatch = nameAndBrand && (bothVariants || (!a.variant && !b.variant));
      // A link named from either side describes a shared visible mark. Contradictory
      // identity evidence above has already blocked the pair before this can connect it.
      const visualMatch = left.links.some((link) => link.photo === right.photo)
        || right.links.some((link) => link.photo === left.photo);
      // A shared brand alone never establishes identity — different products commonly
      // share one. A same or contained product name (the shorter form carrying at least
      // two words, e.g. a cropped "Women Plus" on a back panel) with no conflicting
      // variant does. Missing fields are not contradictions; they leave the pair for
      // the user's one-tap confirmation instead of an automatic merge.
      const wordCount = (value: string) => value.split(' ').filter(Boolean).length;
      const shorterName = a.product_name && b.product_name
        ? (a.product_name.length <= b.product_name.length ? a.product_name : b.product_name) : undefined;
      const containedName = !!shorterName && !!a.product_name && !!b.product_name
        && a.product_name !== b.product_name && wordCount(shorterName) >= 2
        && (contained(a.product_name, b.product_name) || contained(b.product_name, a.product_name));
      const sharedName = sameName || containedName;
      const partialMatch = sharedName
        && (!a.variant || !b.variant || a.variant === b.variant);
      if (sameBarcode || namedMatch || visualMatch || partialMatch) {
        connections.get(left.photo)?.add(right.photo);
        connections.get(right.photo)?.add(left.photo);
      }
    }
  }

  const first = photos[0];
  if (!first || identityConflict) return 'uncertain';
  const found = new Set([first.photo]);
  for (const photo of found) {
    for (const neighbor of connections.get(photo) ?? []) found.add(neighbor);
  }
  return found.size === photos.length ? 'same_product' : 'uncertain';
}
