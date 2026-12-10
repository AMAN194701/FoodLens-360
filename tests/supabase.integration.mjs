// Requires the isolated local Supabase CLI stack and its Mailpit inbox.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

const config=JSON.parse(execFileSync('npx',['--yes','supabase','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));
const url=config.API_URL;
const key=config.PUBLISHABLE_KEY??config.ANON_KEY;
const mail=config.MAILPIT_URL??config.INBUCKET_URL;
assert.ok(url && key && mail && ['localhost','127.0.0.1'].includes(new URL(url).hostname),'A local-only Supabase and Mailpit stack is required');
const redirect='http://localhost:5173/auth/callback';
const recoveryUrl='http://localhost:5173/reset-password';
const password='Development-fixture-' + randomUUID();
const suffix=randomUUID().slice(0,8);
const emailA=`foodlens-a-${suffix}@example.com`;
const emailB=`foodlens-b-${suffix}@example.com`;
const newClient=()=>createClient(url,key,{auth:{flowType:'pkce',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const a=newClient();
const b=newClient();
const ok=({error,data})=>{assert.equal(error,null,error?.message);return data;};

async function emailLink(address,subject) {
  for(let attempt=0;attempt<25;attempt++){
    const inbox=await fetch(mail+'/api/v1/messages').then(res=>res.json());
    const found=inbox.messages.find(m=>m.To?.some(to=>to.Address===address) && subject.test(m.Subject));
    if(found) {
      const message=await fetch(mail+'/api/v1/message/'+found.ID).then(res=>res.json());
      const link=/https?:\/\/[^\s<"'>]+\/auth\/v1\/verify\?[^\s<"'>]+/.exec(message.Text||message.HTML)?.[0]?.replaceAll('&amp;','&');
      if(link) return link;
    }
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  assert.fail('Expected verification or recovery message did not reach local Mailpit');
}
async function redeem(client,link,expectedPath) {
  const response=await fetch(link,{redirect:'manual'});
  assert.ok(response.status>=300&&response.status<400);
  const location=new URL(response.headers.get('location'));
  assert.equal(location.pathname,expectedPath);
  const code=location.searchParams.get('code');
  assert.ok(code,'PKCE authorization code missing');
  return ok(await client.auth.exchangeCodeForSession(code));
}
async function register(client,email) {
  const data=ok(await client.auth.signUp({email,password,options:{emailRedirectTo:redirect}}));
  assert.equal(data.session,null);
  const result=await redeem(client,await emailLink(email,/confirm|verify/i),'/auth/callback');
  assert.equal(result.user.email,email);
  return result.user.id;
}
const ownerA=await register(a,emailA);
const ownerB=await register(b,emailB);
assert.notEqual(ownerA,ownerB);
const read=(client,owner,dataset)=>client.rpc('read_foodlens_dataset',{expected_owner:owner,dataset});
const save=(client,owner,dataset,expected_revision,payload)=>client.rpc('save_foodlens_dataset',{expected_owner:owner,dataset,expected_revision,payload});
const profile=(name)=>({version:1,activeId:'test-profile',profiles:[{id:'test-profile',name,goals:['lower_sugar'],allergies:['milk'],custom:''}]});
assert.equal(ok(await read(a,ownerA,'profiles')).revision,0);
assert.equal(ok(await save(a,ownerA,'profiles',0,profile('Fixture A'))).revision,1);
assert.equal(ok(await save(b,ownerB,'profiles',0,profile('Fixture B'))).revision,1);
assert.equal(ok(await read(a,ownerA,'profiles')).data.profiles[0].name,'Fixture A');
assert.equal(ok(await read(b,ownerB,'profiles')).data.profiles[0].name,'Fixture B');
assert.equal(ok(await save(a,ownerA,'profiles',1,profile('Fixture A'))).revision,1);
assert.equal(ok(await save(a,ownerA,'profiles',0,profile('Stale update'))).conflict,true);
assert.equal(ok(await save(a,ownerA,'profiles',1,profile('Updated A'))).revision,2);
assert.ok((await read(b,ownerA,'profiles')).error);
assert.ok((await save(b,ownerA,'profiles',2,profile('Cross-account revision'))).error);
const anon=newClient();
assert.ok((await read(anon,ownerA,'profiles')).error);
assert.ok((await anon.from('household_profiles').select()).error);
const own=ok(await b.from('household_profiles').select('owner,client_id'));
assert.deepEqual(own.map(({owner})=>owner),[ownerB]);
assert.deepEqual(ok(await b.from('household_profiles').select('owner').eq('owner',ownerA)),[]);
assert.ok((await b.from('household_profiles').insert({owner:ownerA,client_id:'other',position:1,data:{}})).error);
assert.ok((await b.from('household_profiles').update({owner:ownerB}).eq('owner',ownerA)).error);
assert.ok((await b.from('household_profiles').delete().eq('owner',ownerA)).error);
assert.ok((await b.from('grocery_basket_items').insert({owner:ownerA,basket_id:randomUUID(),client_id:'bad',position:1,quantity:1,data:{}})).error);
assert.ok((await save(a,ownerA,'profiles',2,{...profile('Bad image'),profiles:[{id:'test-profile',name:'Image',picture:'data:image/jpeg;base64,AA'}]})).error);
const fixtureProduct={id:'local-example',photoCount:1,result:{status:'success',issues:[],readings:[],conflicts:[],nutrients:[],nutrientConflicts:[]}};
const history={version:1,entries:[{id:fixtureProduct.id,name:'Synthetic label',product:fixtureProduct,scannedAt:'2026-12-10T00:00:00.000Z'}]};
assert.equal(ok(await save(a,ownerA,'history',0,history)).revision,1);
assert.deepEqual(ok(await read(a,ownerA,'history')).data.entries[0].product,fixtureProduct);
assert.equal(ok(await read(b,ownerB,'history')).revision,0);
const comparison={version:1,title:'Test comparison',basis:'hundred_g',products:[fixtureProduct],savedComparisons:[{title:'Saved copy',products:[fixtureProduct]}]};
assert.equal(ok(await save(a,ownerA,'comparisons',0,comparison)).revision,1);
assert.deepEqual(ok(await read(a,ownerA,'comparisons')).data,comparison);
const plan={version:1,items:[{id:'line-1',product:fixtureProduct,quantity:2}],currency:'INR',period:'week'};
const basket={...plan,savedPlans:[{title:'Week one',plan}]};
assert.equal(ok(await save(a,ownerA,'baskets',0,basket)).revision,1);
assert.deepEqual(ok(await read(a,ownerA,'baskets')).data,basket);
assert.equal(ok(await a.from('grocery_basket_items').select('owner')).length,2);
assert.equal(ok(await b.from('grocery_basket_items').select('owner')).length,0);
assert.equal(ok(await save(a,ownerA,'preferences',0,{version:1,theme:'dark'})).revision,1);
assert.equal(ok(await save(a,ownerA,'history',1,{version:1,entries:[]})).revision,2);
assert.equal(ok(await a.from('scan_history').select('owner')).length,0);
assert.equal(ok(await a.from('saved_product_analyses').select('owner')).length,0);
assert.equal(ok(await save(a,ownerA,'profiles',2,{version:1,activeId:'',profiles:[]})).revision,3);
assert.equal(ok(await b.from('household_profiles').select('owner')).length,1);
assert.ok((await a.rpc('request_foodlens_deletion',{expected_owner:ownerB,confirmation:'DELETE'})).error);
assert.ok((await a.rpc('request_foodlens_deletion',{expected_owner:ownerA,confirmation:'cancel'})).error);
const requested=ok(await a.rpc('request_foodlens_deletion',{expected_owner:ownerA,confirmation:'DELETE'}));
assert.equal(ok(await a.rpc('request_foodlens_deletion',{expected_owner:ownerA,confirmation:'DELETE'})),requested);
assert.deepEqual(ok(await b.from('account_settings').select('deletion_requested_at').eq('owner',ownerA)),[]);


const snapshotId='sample-snapshot';
const intake={id:'diary-entry',profile:'legacy-slot',snapshot:snapshotId,day:'2026-12-10',time:'09:00',zone:'Asia/Kolkata',
  meal:'breakfast',portion:{unit:'g',quantity:30},origin:'scan',notes:'Synthetic diary fixture',createdAt:'2026-12-10T00:00:00.000Z',updatedAt:'2026-12-10T00:00:00.000Z'};
const diary={version:1,snapshots:{[snapshotId]:fixtureProduct},entries:[intake],targets:{'legacy-slot':[{id:'protein',unit:'g',kind:'min',low:30}]}};
assert.equal(ok(await read(a,ownerA,'nutrition')).revision,0);
assert.equal(ok(await save(a,ownerA,'nutrition',0,diary)).revision,1);
assert.deepEqual(ok(await read(a,ownerA,'nutrition')).data,diary);
assert.equal(ok(await save(a,ownerA,'nutrition',1,diary)).revision,1);
assert.equal(ok(await save(a,ownerA,'nutrition',0,diary)).conflict,true);
assert.equal(ok(await read(b,ownerB,'nutrition')).revision,0);
assert.ok((await read(b,ownerA,'nutrition')).error);
assert.ok((await read(anon,ownerA,'nutrition')).error);
assert.deepEqual(ok(await b.from('nutrition_consumption').select('owner,profile_key')),[]);
assert.ok((await b.from('nutrition_consumption').update({owner:ownerB}).eq('owner',ownerA)).error);
assert.ok((await b.from('nutrition_consumption').delete().eq('owner',ownerA)).error);
assert.ok((await b.from('nutrition_targets').insert({owner:ownerA,profile_key:'legacy-slot',data:[]})).error);
assert.ok((await save(b,ownerB,'nutrition',0,{...diary,snapshots:{}})).error,'cross-owner snapshot lookup must fail');
assert.ok((await save(a,ownerA,'nutrition',1,{...diary,snapshots:{[snapshotId]:{...fixtureProduct,id:'changed'}}})).error);
assert.equal(ok(await save(a,ownerA,'nutrition',1,{...diary,entries:[{...intake,portion:{unit:'g',quantity:60}}]})).revision,2);
assert.equal(ok(await read(a,ownerA,'nutrition')).data.entries[0].portion.quantity,60);
assert.equal(ok(await save(a,ownerA,'nutrition',2,{version:1,entries:[],snapshots:{},targets:{}})).revision,3);
assert.equal(ok(await a.from('nutrition_snapshots').select('owner')).length,0);
assert.deepEqual(ok(await read(a,ownerA,'nutrition')).data,{version:1,entries:[],snapshots:{},targets:{}});
ok(await a.auth.signOut({scope:'local'}));
assert.equal(ok(await a.auth.getSession()).session,null);
const auth=ok(await a.auth.signInWithPassword({email:emailA,password}));
const restored=newClient();
assert.equal(ok(await restored.auth.setSession({access_token:auth.session.access_token,refresh_token:auth.session.refresh_token})).user.id,ownerA);
// No real user email is involved. Mailpit catches all requests on this stack.
ok(await b.auth.resetPasswordForEmail(emailB,{redirectTo:recoveryUrl}));
await redeem(b,await emailLink(emailB,/reset|recover/i),'/reset-password');
const fresh='New-development-fixture-'+randomUUID();
ok(await b.auth.updateUser({password:fresh}));
ok(await b.auth.signOut({scope:'local'}));
assert.ok((await b.auth.signInWithPassword({email:emailB,password})).error);
assert.equal(ok(await b.auth.signInWithPassword({email:emailB,password:fresh})).user.id,ownerB);
console.log('Local Supabase passed PKCE email confirmation, reset, logout/session restoration, dataset CRUD, idempotence, stale writes, anonymous and two-account isolation, deletion request authorization, and Phase 10 nutrition snapshot, profile and target isolation.');

// Exercise the operator's cloud deletion in this disposable local stack.
const adminKey=config.SERVICE_ROLE_KEY??config.SECRET_KEY;
assert.ok(adminKey,'The disposable local stack must expose its administrative test key');
const admin=createClient(url,adminKey,{auth:{persistSession:false,autoRefreshToken:false}});
assert.equal(ok(await save(a,ownerA,'nutrition',3,diary)).revision,4);
assert.equal(ok(await admin.from('account_settings').select('deletion_requested_at').eq('owner',ownerA))[0].deletion_requested_at,requested);
ok(await admin.auth.admin.deleteUser(ownerA));
for (const table of ['account_settings','household_profiles','saved_product_analyses','scan_history','saved_comparisons',
  'saved_grocery_baskets','grocery_basket_items','user_preferences','sync_metadata','nutrition_profile_slots',
  'nutrition_snapshots','nutrition_consumption','nutrition_targets']) {
  assert.deepEqual(ok(await admin.from(table).select('owner').eq('owner',ownerA)),[],table);
}
assert.ok((await a.auth.signInWithPassword({email:emailA,password})).error);
assert.equal(ok(await b.auth.getUser()).user.id,ownerB);
assert.equal(ok(await read(b,ownerB,'profiles')).data.profiles[0].name,'Fixture B');
ok(await admin.auth.admin.deleteUser(ownerB));
console.log('Local operator deletion removed Auth and owned cloud rows, and preserved the second account.');
