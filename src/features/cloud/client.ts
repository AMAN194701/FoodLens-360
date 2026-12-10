import {cloudConfig} from './policy';
import type {SupabaseClient} from '@supabase/supabase-js';

const config=cloudConfig(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
export const cloudConfigured=!!config;
export const googleEnabled=cloudConfigured && import.meta.env.VITE_SUPABASE_GOOGLE_ENABLED==='true';
let pending:Promise<SupabaseClient>|undefined;
export function getCloudClient() {
  if (!config) return;
  pending??=import('@supabase/supabase-js').then(({createClient})=>createClient(config.url,config.key,{
    auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'foodlens.supabase.session.v1'},
  })).catch((error:unknown)=>{pending=undefined;throw error;});
  return pending;
}
