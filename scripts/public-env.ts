import { cloudEndpoint, publicCloudKey } from '../src/features/cloud/policy.ts';

const publicVariables = new Set([
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'VITE_SUPABASE_GOOGLE_ENABLED',
]);

export function validatePublicEnv(env: Readonly<Record<string, string | boolean | undefined>>) {
  if (Object.keys(env).some((name) => name.startsWith('VITE_') && !publicVariables.has(name))) {
    throw new Error('Frontend environment rejected. Remove unrecognized VITE_ variables and keep server credentials in server bindings.');
  }

  const url = env.VITE_SUPABASE_URL;
  const endpoint = cloudEndpoint(url);
  if (url !== undefined && url !== '' && !endpoint) {
    throw new Error('VITE_SUPABASE_URL must be an HTTPS origin or a loopback HTTP origin, without credentials, a path, a query or a fragment.');
  }

  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (key !== undefined && key !== '' && !publicCloudKey(key, endpoint?.local)) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key. A legacy anon JWT is accepted only with a loopback Supabase URL.');
  }

  const google = env.VITE_SUPABASE_GOOGLE_ENABLED;
  if (google !== undefined && google !== '' && google !== 'true' && google !== 'false') {
    throw new Error('VITE_SUPABASE_GOOGLE_ENABLED must be true, false, or empty.');
  }
}
