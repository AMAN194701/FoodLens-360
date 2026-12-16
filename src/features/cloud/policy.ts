export const guest='guest';
export const pendingWorkspace='pending';

export function workspaceKey(key:string,owner:string) {
  return owner===guest?key:`foodlens.account.${owner}.${key}`;
}

export function cloudEndpoint(endpoint:unknown) {
  if (typeof endpoint!=='string') return;
  try {
    const url=new URL(endpoint.trim());
    const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
    if ((url.protocol!=='https:' && !(local && url.protocol==='http:')) || url.username || url.password
      || url.pathname!=='/' || url.search || url.hash) return;
    return {url:url.origin,local};
  } catch { return; }
}

export function publicCloudKey(key:unknown,local=false) {
  if (typeof key!=='string') return;
  const candidate=key.trim();
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(candidate)) return candidate;
  if (!local || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(candidate)) return;
  const [header,payload]=candidate.split('.') as [string,string,string];
  const decode=(part:string)=>JSON.parse(atob(part.replaceAll('-','+').replaceAll('_','/')));
  try {
    // Inspect the legacy HS256 key format and role. Supabase verifies its signature.
    if (decode(header)?.alg==='HS256' && decode(payload)?.role==='anon') return candidate;
  } catch { return; }
}

export function cloudConfig(endpoint:unknown,key:unknown) {
  const origin=cloudEndpoint(endpoint);
  const publicKey=publicCloudKey(key,origin?.local);
  if (origin && publicKey) return {url:origin.url,key:publicKey};
}

export type AuthForm='signin'|'create'|'forgot'|'reset';
export function validAuthForm(mode:AuthForm,email:string,password:string,confirm:string) {
  if (mode!=='reset' && (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) return 'Enter a valid email address.';
  if (mode==='forgot') return;
  if (!password || password.length>256) return 'Enter a password.';
  if (mode==='create'||mode==='reset') {
    if (password.length<8) return 'Use at least eight characters.';
    if (password!==confirm) return 'The passwords do not match.';
  }
}
export function stripImages(value:unknown):unknown {
  if (Array.isArray(value)) return value.map(stripImages);
  if (value && typeof value==='object') return Object.fromEntries(Object.entries(value)
    .filter(([key,value])=>key!=='picture' && key!=='thumbnail' && !(typeof value==='string'&&/^data:image\//i.test(value)))
    .map(([key,value])=>[key,stripImages(value)]));
  return value;
}
export type Baseline={revision:number;digest:string};
export function chooseSync(consent:boolean,local:string,remote:string,baseline:Baseline|undefined,revision:number) {
  if (!consent) return 'consent';
  if (local===remote) return 'synced';
  if (!revision) return baseline?'conflict':'push';
  if (!baseline) return 'conflict';
  if (revision===baseline.revision && remote===baseline.digest) return 'push';
  if (local===baseline.digest) return 'pull';
  return 'conflict';
}
