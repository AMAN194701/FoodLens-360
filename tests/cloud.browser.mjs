import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const services=JSON.parse(execFileSync('npx',['--yes','supabase','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));
assert.ok(['127.0.0.1','localhost'].includes(new URL(services.API_URL).hostname));
const key=services.PUBLISHABLE_KEY??services.ANON_KEY;
const smtp=services.MAILPIT_URL??services.INBUCKET_URL;
const port=55173;
const base=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{
  stdio:['ignore','pipe','inherit'],env:{...process.env,VITE_SUPABASE_URL:services.API_URL,VITE_SUPABASE_PUBLISHABLE_KEY:key,VITE_SUPABASE_GOOGLE_ENABLED:''},
});
const suffix=randomUUID().slice(0,8);
const addressA=`browser-a-${suffix}@example.com`;
const addressB=`browser-b-${suffix}@example.com`;
const password='Local-browser-fixture-'+randomUUID();
const fresh='Changed-local-fixture-'+randomUUID();
const guestKey='foodlens.nutrition-profiles.v1';
const localProfile=(name)=>({version:1,activeId:'guest-profile',profiles:[{id:'guest-profile',name,goals:['lower_sugar'],allergies:['milk'],custom:''}]});
const ok=({error,data})=>{assert.equal(error,null,error?.message);return data;};
const inspect=createClient(services.API_URL,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
async function mailLink(address,subject) {
  for(let attempt=0;attempt<30;attempt++) {
    const messages=await fetch(smtp+'/api/v1/messages').then(res=>res.json());
    const found=messages.messages.find(m=>m.To?.some(to=>to.Address===address) && subject.test(m.Subject));
    if(found) {
      const item=await fetch(smtp+'/api/v1/message/'+found.ID).then(res=>res.json());
      const url=/https?:\/\/[^\s<"'>]+\/auth\/v1\/verify\?[^\s<"'>]+/.exec(item.Text||item.HTML)?.[0]?.replaceAll('&amp;','&');
      if(url) return url;
    }
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  assert.fail('Local Mailpit message unavailable');
}
let browser;
try {
  await Promise.race([new Promise(resolve=>server.stdout.on('data',chunk=>{if(chunk.toString().includes(base))resolve();})),
    once(server,'exit').then(()=>{throw new Error('Local Vite not started');})]);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(10_000);
  await page.goto(base+'/');
  await page.evaluate(({key,data})=>localStorage.setItem(key,JSON.stringify(data)),{key:guestKey,data:localProfile('Private guest profile')});
  await page.goto(base+'/create-account');
  const start=async(address)=>{
    await page.getByLabel('Email address').fill(address);
    await page.getByLabel('Password',{exact:true}).fill(password);
    await page.getByLabel('Confirm password').fill(password);
    await page.getByRole('button',{name:'Create Account',exact:true}).click();
    await page.getByText(/follow the verification instructions/).waitFor();
    await page.goto(await mailLink(address,/confirm|verify/i));
    await page.getByRole('heading',{name:'Account Settings'}).waitFor();
  };
  await start(addressA);
  assert.equal(await page.getByRole('button',{name:'Continue with Google'}).count(),0);
  const ownerA=ok(await inspect.auth.signInWithPassword({email:addressA,password})).user.id;
  const read=()=>inspect.rpc('read_foodlens_dataset',{expected_owner:ownerA,dataset:'profiles'});
  assert.equal(ok(await read()).revision,0);
  await page.getByRole('button',{name:'Keep on this device'}).click();
  assert.equal(ok(await read()).revision,0);
  const importGroup=page.getByRole('group',{name:'Choose information to import'});
  await importGroup.getByRole('checkbox',{name:/Household profiles/}).check();
  await page.getByRole('button',{name:'Import and sync selected data'}).click();
  await page.getByText('Selected guest data copied into this account workspace. Your guest workspace was preserved.').waitFor();
  assert.equal(ok(await read()).data.profiles[0].name,'Private guest profile');
  await page.getByRole('button',{name:'Import and sync selected data'}).click();
  const profiles=page.getByRole('region',{name:'Household profiles and allergies'});
  await profiles.getByRole('button',{name:'Sync or retry'}).waitFor();
  assert.equal(ok(await read()).revision,1);
  const cloudEdit=localProfile('Edited on another device');
  const deviceEdit=localProfile('Edited in this browser');
  ok(await inspect.rpc('save_foodlens_dataset',{expected_owner:ownerA,dataset:'profiles',expected_revision:1,payload:cloudEdit}));
  await page.evaluate(({owner,key,data})=>localStorage.setItem(`foodlens.account.${owner}.${key}`,JSON.stringify(data)),
    {owner:ownerA,key:guestKey,data:deviceEdit});
  await profiles.getByRole('button',{name:'Sync or retry'}).click();
  await profiles.getByText('Review conflicting changes',{exact:true}).waitFor();
  await profiles.getByRole('button',{name:'Use cloud copy'}).click();
  await page.getByRole('button',{name:'Confirm data change'}).click();
  await profiles.getByText('Synced',{exact:true}).waitFor();
  // An account that already enabled profile sync must explicitly enable the new diary group.
  const diary={version:1,snapshots:{fixture:{id:'fixture',photoCount:1,result:{status:'success',issues:[],readings:[],conflicts:[],nutrients:[],nutrientConflicts:[]}}},
    entries:[{id:'consumption',profile:'guest-profile',snapshot:'fixture',day:'2026-12-10',time:'09:00',zone:'Asia/Kolkata',
      meal:'breakfast',notes:'Synthetic browser diary',portion:{unit:'g',quantity:30},origin:'scan',
      createdAt:'2026-12-10T00:00:00.000Z',updatedAt:'2026-12-10T00:00:00.000Z'}],targets:{}};
  await page.evaluate(({owner,data})=>localStorage.setItem(`foodlens.account.${owner}.foodlens.nutrition-diary.v1`,JSON.stringify(data)),{owner:ownerA,data:diary});
  const cloudDiary=()=>inspect.rpc('read_foodlens_dataset',{expected_owner:ownerA,dataset:'nutrition'});
  const privateGroup=page.getByRole('region',{name:'Private nutrition logs and targets'});
  assert.equal(await privateGroup.getByRole('checkbox').isChecked(),false);
  await page.getByRole('button',{name:'Sync enabled data'}).click();
  await profiles.getByText('Synced',{exact:true}).waitFor();
  assert.equal(ok(await cloudDiary()).revision,0);
  await privateGroup.getByRole('checkbox').check();
  assert.equal(ok(await cloudDiary()).revision,0);
  await privateGroup.getByRole('button',{name:'Sync or retry'}).click();
  await privateGroup.getByText('Synced',{exact:true}).waitFor();
  assert.deepEqual(ok(await cloudDiary()).data,diary);
  await page.reload();
  await page.getByRole('heading',{name:'Account Settings'}).waitFor();
  await page.getByLabel('Colour theme').selectOption('dark');
  await page.setViewportSize({width:320,height:780});
  assert.ok(await page.getByRole('main').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.ok(await page.locator('.topbar').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.locator('header.topbar').getByRole('link',{name:'Sign In',exact:true}).waitFor();
  await page.goto(base+'/create-account');
  await start(addressB);
  await page.goto(base+'/profile');
  await page.getByRole('heading',{name:'Household profiles'}).waitFor();
  assert.equal(await page.getByText('Edited on another device',{exact:true}).count(),0);
  assert.equal(await page.getByText('Private guest profile',{exact:true}).count(),0);
  assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).profiles[0].name,guestKey),'Private guest profile');
  await page.goto(base+'/forgot-password');
  await page.getByLabel('Email address').fill(addressB);
  await page.getByRole('button',{name:'Send reset link'}).click();
  await page.getByText(/password reset link will arrive/).waitFor();
  await page.goto(await mailLink(addressB,/reset|recover/i));
  await page.getByLabel('New password',{exact:true}).fill(fresh);
  await page.getByRole('button',{name:'Show password'}).click();
  assert.equal(await page.getByLabel('New password',{exact:true}).getAttribute('type'),'text');
  await page.getByLabel('Confirm password').fill(fresh);
  await page.getByRole('button',{name:'Save new password'}).click();
  await page.getByRole('heading',{name:'Account Settings'}).waitFor();
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  await page.goto(base+'/signin');
  await page.getByLabel('Email address').fill(addressB);
  await page.getByLabel('Password',{exact:true}).fill(fresh);
  await page.getByRole('button',{name:'Sign In',exact:true}).click();
  await page.getByRole('heading',{name:'Account Settings'}).waitFor();
  console.log('Chrome passed real local email confirmation, no automatic upload, idempotent import, conflict review, independent diary consent, reload, separate workspaces, password reset, and dark mobile account UI.');
} finally {
  await browser?.close();
  server.kill();
}
