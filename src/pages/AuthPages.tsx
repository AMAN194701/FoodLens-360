import { useLanguage } from '../features/i18n/LanguageProvider';
import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {Link,useLocation,useNavigate} from 'react-router-dom';
import {PageHeading,Panel} from '../components/ui';
import {cloudConfigured,googleEnabled} from '../features/cloud/client';
import {useAuth} from '../features/cloud/AuthProvider';
import {validAuthForm} from '../features/cloud/policy';
import type {AuthForm} from '../features/cloud/policy';

export const authTitles:Record<string,string>={
  '/signin':'Sign In','/create-account':'Create Account','/forgot-password':'Forgot Password',
  '/reset-password':'Reset Password','/auth/callback':'Signing in','/account':'Account Settings','/history':'Scan History',
};
const names:Record<AuthForm,string>={signin:'Sign In',create:'Create Account',forgot:'Forgot Password',reset:'Reset Password'};
export function AuthPage({mode}:{mode:AuthForm}) {
  const {t:uiText}=useLanguage();
  const {client,session,ready,recovery,failed,endRecovery}=useAuth();
  const navigate=useNavigate();
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [confirm,setConfirm]=useState('');
  const [show,setShow]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  const signed=!!session&&(mode==='signin'||mode==='create');
  async function run(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || pending) return;
    if (mode==='reset' && (!recovery || !session)) return;
    const invalid=validAuthForm(mode,email,password,confirm);
    if (invalid) {setError(invalid);return;}
    setPending(true);setError('');setMessage('');
    const address=email.trim();
    try {
      if (mode==='signin') {
        const result=await client.auth.signInWithPassword({email:address,password});
        if (result.error) throw result.error;
        navigate('/account',{replace:true});
      } else if (mode==='create') {
        const result=await client.auth.signUp({email:address,password,options:{emailRedirectTo:`${location.origin}/auth/callback`}});
        if (result.error?.status===429) throw result.error;
        if (result.data.session) navigate('/account',{replace:true});
        else setMessage('If registration is available for this address, follow the verification instructions sent to your email.');
      } else if (mode==='forgot') {
        const result=await client.auth.resetPasswordForEmail(address,{redirectTo:`${location.origin}/reset-password`});
        if (result.error?.status===429) throw result.error;
        setMessage('If this address has an eligible account, a password reset link will arrive by email.');
      } else {
        const result=await client.auth.updateUser({password});
        if (result.error) throw result.error;
        endRecovery();
        navigate('/account',{replace:true});
      }
      setPassword('');setConfirm('');
    } catch (failure) {
      const status=typeof failure==='object' && failure!==null && 'status' in failure ? failure.status : undefined;
      setError(status===429?'Too many attempts. Please try again later.':mode==='signin'
        ? 'Could not sign in. Check your details, verify your email if required, and try again.'
        : 'The request could not be completed. Try again or use a new email link.');
    } finally {setPending(false);}
  }
  async function google() {
    if (!client || !googleEnabled || pending) return;
    setPending(true);setError('');
    try {
      const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:`${location.origin}/auth/callback`}});
      if (error) throw error;
    } catch {setError('Google sign-in is unavailable for this project. Try signing in with email.');setPending(false);}
  }
  const available=cloudConfigured && !failed;
  return <div className="account-shell">
    <PageHeading title={names[mode]}>{uiText(mode==='reset'?'Choose a new password for your account.':'Use an account for optional private cloud sync, or keep working as a guest.')}</PageHeading>
    <Panel className="p-5">
      {!available ? <p role="status">{uiText("Cloud accounts are unavailable in this build. You can continue using the local workspace.")}</p>:
        !ready || !client ? <p role="status">{uiText("Checking your session…")}</p>:
        signed ? <p>You are signed in. <Link className="text-link" to="/account">{uiText("Open Account Settings")}</Link></p>:
        mode==='reset' && !recovery ? <p>This recovery link is unavailable or expired. Open the link on the same browser where you requested it, or <Link className="text-link" to="/forgot-password">request a new link</Link>.</p>:
        <form className="account-form" onSubmit={(event)=>void run(event)} noValidate>
          {mode!=='reset' && <label className="field-label">{uiText("Email address")}<input className="field" type="email" autoComplete="email" value={email}
            maxLength={254} required onChange={(event)=>setEmail(event.target.value)}/></label>}
          {mode!=='forgot' && <><label className="field-label">{mode==='reset'?'New password':'Password'}
            <input className="field" required type={show?'text':'password'} value={password} autoComplete={mode==='signin'?'current-password':'new-password'}
              maxLength={256} onChange={(event)=>setPassword(event.target.value)}/></label>
            {(mode==='create'||mode==='reset') && <label className="field-label">{uiText("Confirm password")}<input className="field" type={show?'text':'password'}
              required value={confirm} autoComplete="new-password" maxLength={256} onChange={(event)=>setConfirm(event.target.value)}/></label>}
            <button className="text-link account-show" type="button" aria-pressed={show} onClick={()=>setShow(!show)}>{show?'Hide password':'Show password'}</button></>}
          {error && <p role="alert">{uiText(error)}</p>}
          {message && <p role="status">{uiText(message)}</p>}
          <button className="button primary" type="submit" disabled={pending}>{pending?'Working…':mode==='forgot'?'Send reset link':mode==='reset'?'Save new password':names[mode]}</button>
          {googleEnabled && (mode==='signin'||mode==='create')&&<button className="button secondary" disabled={pending} type="button" onClick={()=>void google()}>Continue with Google</button>}
        </form>}
      <div className="flex flex-wrap gap-3 mt-3">
        {mode!=='signin' && <Link className="text-link" to="/signin">{uiText("Sign in")}</Link>}
        {mode==='signin' && <><Link className="text-link" to="/create-account">{uiText("Create account")}</Link><Link className="text-link" to="/forgot-password">Forgot password?</Link></>}
        {!session && <Link className="text-link" to="/">{uiText("Continue as Guest")}</Link>}
      </div>
    </Panel>
  </div>;
}

export function AuthCallback() {
  const {t:uiText}=useLanguage();
  const {session,ready}=useAuth();
  const navigate=useNavigate();
  const {pathname,search}=useLocation();
  useEffect(()=>{
    if (ready && session) navigate('/account',{replace:true});
    else if (ready && search) navigate(pathname,{replace:true});
  },[ready,session,navigate,pathname,search]);
  return <div className="account-shell"><PageHeading title={uiText("Sign-in link")}>Complete your account session.</PageHeading>
    <Panel className="p-5">{!ready?<p role="status">Checking your link…</p>:<p>The link is unavailable or expired. <Link to="/signin" className="text-link">Return to sign in</Link>.</p>}</Panel>
  </div>;
}
