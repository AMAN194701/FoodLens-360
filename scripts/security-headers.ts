import { catalogueImageOrigin } from '../shared/catalogue.ts';
import { securityHeaders } from '../shared/security-headers.ts';
import { cloudConfig } from '../src/features/cloud/policy.ts';

export function browserSecurityHeaders(env: Readonly<Record<string, string | boolean | undefined>>) {
  const cloud = cloudConfig(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY);
  if (cloud && !/^https?:\/\/(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?$/i.test(cloud.url)) {
    throw new Error('The Supabase origin cannot be used in the Content Security Policy.');
  }
  return {
    ...securityHeaders,
    'Content-Security-Policy': [
      "default-src 'none'",
      "script-src 'self'",
      "script-src-attr 'none'",
      "style-src 'self'",
      "style-src-attr 'none'",
      `img-src 'self' data: blob: ${catalogueImageOrigin}`,
      "font-src 'self'",
      "media-src 'self' blob:",
      `connect-src 'self'${cloud ? ` ${cloud.url}` : ''}`,
      "worker-src 'self'",
      "manifest-src 'self'",
      "object-src 'none'",
      "frame-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
    ].join('; '),
  };
}

export function assetHeadersFile(headers: Readonly<Record<string, string>>) {
  return ['/*', ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`), ''].join('\n');
}

// Vite preview and the local regression servers use the exact build artifact.
export function readAssetHeaders(source: string) {
  const [path, ...lines] = source.trimEnd().split(/\r?\n/);
  if (path !== '/*') throw new Error('Invalid build security headers');
  const headers = new Headers();
  for (const line of lines) {
    const match = /^  ([\w-]+): (.+)$/.exec(line);
    if (!match?.[1] || !match[2] || headers.has(match[1])) throw new Error('Invalid build security header');
    headers.set(match[1], match[2]);
  }
  if (!headers.has('Content-Security-Policy')) throw new Error('Missing build Content Security Policy');
  return Object.fromEntries(headers);
}
