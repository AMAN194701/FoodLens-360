export const guest='guest';
export const pendingWorkspace='pending';

export function workspaceKey(key:string,owner:string) {
  return owner===guest?key:`foodlens.account.${owner}.${key}`;
}

export function cloudConfig(endpoint:unknown,key:unknown) {
  if (typeof endpoint!=='string' || typeof key!=='string') return;
  try {
    const url=new URL(endpoint.trim());
    const local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
    if ((url.protocol!=='https:' && !(local && url.protocol==='http:')) || url.username || url.password
      || url.pathname!=='/' || url.search || url.hash) return;
    const candidate=key.trim();
    const anon=local && candidate.split('.').length===3 && (() => {
      try {return JSON.parse(atob(candidate.split('.')[1]!.replaceAll('-','+').replaceAll('_','/'))).role==='anon';}
      catch {return false;}
    })();
    if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(candidate) && !anon) return;
    return {url:url.origin,key:candidate};
  } catch { return; }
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
