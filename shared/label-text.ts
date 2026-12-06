export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

export function readText(value: unknown, max: number) {
  return typeof value === 'string' && value.length <= max ? value.trim() : undefined;
}

export function normalized(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function containsToken(evidence: string, value: string, boundary: string) {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^${boundary}])${escaped}(?![${boundary}])`, 'u').test(evidence);
}
