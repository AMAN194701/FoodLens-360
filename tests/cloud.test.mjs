import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspaceKey, chooseSync, validAuthForm, cloudConfig, stripImages} from '../src/features/cloud/policy.ts';

test('legacy guest storage remains separate from account workspaces',()=>{
  assert.equal(workspaceKey('profiles','guest'),'profiles');
  assert.notEqual(workspaceKey('profiles','account-a'),workspaceKey('profiles','account-b'));
  assert.notEqual(workspaceKey('profiles','account-a'),workspaceKey('profiles','guest'));
});
test('rejects server keys and insecure non-local configuration',()=>{
  assert.equal(cloudConfig('https://example.supabase.co','sb_secret_example'),undefined);
  assert.equal(cloudConfig('http://example.supabase.co','sb_publishable_example'),undefined);
  assert.ok(cloudConfig('http://127.0.0.1:54321','sb_publishable_example'));
});
test('auth forms distinguish reset, existing passwords and confirmation',()=>{
  assert.ok(validAuthForm('create','invalid','Goodpassword1','Goodpassword1'));
  assert.ok(validAuthForm('create','person@example.com','Goodpassword1','Different1'));
  assert.ok(validAuthForm('reset','','123','123'));
  assert.equal(validAuthForm('signin','person@example.com','old',''),undefined);
});
test('sync decisions never replace a different unknown cloud copy automatically',()=>{
  assert.equal(chooseSync(false,'a','b',undefined,2),'consent');
  assert.equal(chooseSync(true,'a','a',undefined,2),'synced');
  assert.equal(chooseSync(true,'a','b',undefined,2),'conflict');
  assert.equal(chooseSync(true,'a','b',{revision:1,digest:'b'},2),'conflict');
  assert.equal(chooseSync(true,'a','b',{revision:2,digest:'b'},2),'push');
  assert.equal(chooseSync(true,'b','c',{revision:2,digest:'b'},3),'pull');
  assert.equal(chooseSync(true,'a','',undefined,0),'push');
});
test('wire payload removes images at every depth',()=>{
  assert.deepEqual(stripImages({thumbnail:'data:image/jpeg;base64,test', nested:[{picture:'data:private',remarks:'Keep',image:'https://public.example'}]}),
    {nested:[{remarks:'Keep',image:'https://public.example'}]});
});

test('selected guest migration is repeatable and refuses conflicting allergy records',async()=>{
  const {mergeGuest,emptyDataset}=await import('../src/features/cloud/datasets.ts');
  const profile={version:1,activeId:'existing',profiles:[{id:'existing',name:'Guest',allergies:['milk'],goals:[],custom:''}]};
  const imported=mergeGuest('profiles',emptyDataset('profiles'),profile);
  assert.deepEqual(mergeGuest('profiles',imported,profile),imported);
  assert.equal(mergeGuest('profiles',{...profile,profiles:[{...profile.profiles[0],allergies:['soy']}]},profile),undefined);
});

test('optional local account storage restores products, prefs, and household without crossing keys',async()=>{
  const {readDataset,writeDataset,emptyDataset}=await import('../src/features/cloud/datasets.ts');
  const map=new Map();
  const storage={getItem:(key)=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:(key)=>map.delete(key)};
  const data={version:1,activeId:'profile',profiles:[{id:'profile',name:'Account A',goals:[],allergies:['milk'],custom:''}]};
  writeDataset('profiles','a',data,storage);
  writeDataset('preferences','b',{version:1,theme:'dark'},storage);
  assert.deepEqual(readDataset('profiles','a',storage),data);
  assert.deepEqual(readDataset('profiles','b',storage),emptyDataset('profiles'));
  assert.deepEqual(readDataset('preferences','b',storage),{version:1,theme:'dark'});
  for(const kind of ['history','comparisons','baskets']){
    writeDataset(kind,'a',emptyDataset(kind),storage);
    assert.deepEqual(readDataset(kind,'a',storage),emptyDataset(kind));
  }
});

test('Gemini limiter caps repeated guests and allows later submissions',async()=>{
  const {analysisLimiter}=await import('../worker/analysis-limit.ts');
  const limit=analysisLimiter(2,3,60000);
  assert.equal(limit('guest-a',1),0);
  assert.equal(limit('guest-a',2),0);
  assert.equal(limit('guest-a',3),60);
  assert.equal(limit('guest-b',3),0);
  assert.equal(limit('guest-c',4),60);
  assert.equal(limit('guest-a',60004),0);
});

test('repository includes expected owner and revision and refuses malformed cloud records',async()=>{
  const {cloudRepository}=await import('../src/features/cloud/repository.ts');
  const responses=[
    {data:{revision:0,data:null},error:null},
    {data:{revision:2,conflict:true},error:null},
    {data:{revision:2,data:{version:1,profiles:[{id:'invalid'}]}},error:null},
    {data:null,error:new Error('offline')},
  ];
  const calls=[];
  const mock={rpc:(operation,request)=>({abortSignal:async(signal)=>{assert.ok(signal);calls.push({operation,request});return responses.shift();}})};
  const signal=new AbortController().signal;
  const repository=cloudRepository(mock,'owner');
  assert.equal((await repository.read('profiles',signal)).revision,0);
  assert.equal((await repository.save('profiles',1,{version:1,profiles:[]},signal)).conflict,true);
  assert.equal(calls[1].request.expected_owner,'owner');
  assert.equal(calls[1].request.expected_revision,1);
  await assert.rejects(repository.read('profiles',signal),/failed validation/);
  await assert.rejects(repository.read('profiles',signal),/offline/);
});

test('AUD-10 refuses a 51st analysis without evicting the oldest saved scan',async()=>{
  const {saveHistory,parseHistory}=await import('../src/features/cloud/history.ts');
  const {sample}=await import('./coach-fixtures.mjs');
  const product=sample('history');
  let entries=[];
  for(let index=1;index<=50;index++) entries=saveHistory(entries,{...product,id:`scan-${index}`});
  assert.equal(parseHistory(JSON.stringify({version:1,entries})).at(-1).id,'scan-1');
  assert.equal(saveHistory(entries,{...product,id:'scan-50'}),entries);
  assert.equal(saveHistory(entries,{...product,id:'scan-51'}),entries);
  const updated=saveHistory(entries.filter(({id})=>id!=='scan-1'),{...product,id:'scan-51'});
  assert.equal(updated.length,50);
  assert.equal(updated[0].id,'scan-51');
});
