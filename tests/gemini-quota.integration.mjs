// Runs the production Worker and its SQLite Durable Object in local workerd.
// All outbound requests are intercepted. Only the synthetic Gemini response is served.
import { extendedWebpBytes, jpegBytes, jpegImageDescription, pngBytes, pngPixelsOnly, pngWithImageDescription,
  syntheticImageNote, webpBytes } from './image-fixtures.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare, Response } from 'miniflare';
import { buildPlannerApiPayload } from '../shared/planner-engine.ts';
import { defaultIntake, weekDays } from '../shared/planner.ts';
import { model } from '../worker/gemini-dispatch.ts';
import { batch as labelBatch, nutrient as labelNutrient, photo as labelPhoto, reading as labelReading, roleLines } from './label-evidence-fixtures.mjs';

const origin='https://foodlens-quota.test';
const provider='https://generativelanguage.googleapis.com';
const className='GeminiQuotaLedger';
const secret='synthetic-provider-secret';
const cap={minute:100,day:120,concurrent:24};
const reserve={minute:1,day:1,concurrent:1};
const callCap={...cap,primaryReserve:reserve};
const policy={client:cap,ingress:cap,project:callCap,models:{[model]:callCap}};
const caps=(override={})=>({...callCap,...override});
const source=await build({entryPoints:['worker/runtime.ts'],external:['cloudflare:workers','node:zlib'],bundle:true,format:'esm',write:false});
const script=source.outputFiles[0].text;

function envelope(data){return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(data)}]}}]});}
const photo={photo:1,quality:'readable',match:'same_product',identityEvidence:'',observations:[
  {field:'product_name',value:'Synthetic cereal',evidence:'Synthetic cereal',unit:'',basis:''},
  {field:'serving_size',value:'30',evidence:'Serving size 30 g',unit:'g',basis:''},
]};
const nutrientStatements=[['Protein','20','g'],['Fibre','12','g'],['Added sugars','2','g'],['Sodium','110','mg'],['Energy','400','kcal']]
  .map(([name,amount,unit])=>({name,amount,unit,basis:'Per 100 g',evidence:`${name} ${amount} ${unit} Per 100 g`}));
const stageByTokens={16000:'extract',8000:'recover',200:'summary',1200:'planner'};

function dispatchFixtures(calls,{recover429=false,hold,extractComplete=false,respond}={}) {
  return {type:'fetcher',async handler(request) {
    assert.equal(new URL(request.url).origin,provider);
    assert.equal(new URL(request.url).pathname,`/v1beta/models/${model}:generateContent`);
    assert.equal(request.headers.get('x-goog-api-key'),secret);
    for (const name of ['Authorization','Cookie','CF-Connecting-IP','X-Forwarded-For','Referer']) {
      assert.equal(request.headers.get(name),null);
    }
    const data=await request.json();
    const stage=stageByTokens[data.generationConfig.maxOutputTokens];
    assert.ok(stage);
    calls.push(stage);
    await hold?.(stage);
    const override=respond?.(stage,data);
    if (override) return override;
    if (stage==='extract') return envelope({relationship:'same_product',photos:[extractComplete ? {...photo,nutrientStatements} : photo]});
    if (stage==='recover') return recover429 ? Response.json({error:{details:[{retryDelay:'12s'}]}},{status:429})
      : envelope({photos:[{photo:1,nutrientStatements}]});
    if (stage==='summary') return envelope({ids:JSON.parse(data.contents[0].parts[0].text).map(({id})=>id)});
    const input=JSON.parse(data.contents[0].parts[0].text);
    return envelope({days:weekDays.map(day=>({day,mealIds:input.permittedMeals.slice(0,input.mealsPerDay).map(({id})=>id)}))});
  }};
}

async function start(persistence,limits,transport,overrides={}) {
  const bindings={GEMINI_ENABLED:'true',GEMINI_APP_ORIGIN:origin,GEMINI_API_KEY:secret,GEMINI_QUOTA_SCOPE:'phase2-test-project',
    GEMINI_CLIENT_HMAC_KEY:'synthetic-client-identifier-material-only',GEMINI_QUOTA_POLICY:JSON.stringify(limits),...overrides};
  const options=(name,binding)=>({name,compatibilityDate:'2026-12-06',modules:[{type:'ESModule',path:'index.mjs',contents:script}],
    bindings,outboundService:transport.handler,durableObjects:{GEMINI_QUOTA:{className,useSQLite:true,...binding}}});
  const runtime=new Miniflare(convertV4MiniflareOptions({resourcePersistencePath:persistence,unsafeInspectDurableObjects:true,
    workers:[options('edge-a',{}),options('edge-b',{scriptName:'edge-a'})]}));
  const a=await runtime.getWorker('edge-a'),b=await runtime.getWorker('edge-b');
  const ns=await runtime.getDurableObjectNamespace('GEMINI_QUOTA','edge-a');
  const stub=ns.get(ns.idFromName(bindings.GEMINI_QUOTA_SCOPE));
  return {runtime,a,b,db:()=>runtime.unsafeGetDurableObjectStorage('edge-a',className,{name:bindings.GEMINI_QUOTA_SCOPE}),
    ledger:(path,data)=>stub.fetch(`https://quota.internal/${path}`,{method:'POST',body:JSON.stringify(data)})};
}

function post(edge,path,ip='192.0.2.10',files=[['image/jpeg',jpegBytes]],close=true) {
  const headers={'CF-Connecting-IP':ip,'Content-Type':'application/json'};
  if (path==='scan') {
    const boundary='foodlens-synthetic-boundary';
    headers['Content-Type']=`multipart/form-data; boundary=${boundary}`;
    const body=files.flatMap(([type,bytes])=>[
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="images"; filename="synthetic"\r\nContent-Type: ${type}\r\n\r\n`),
      bytes,Buffer.from('\r\n'),
    ]);
    const form=Buffer.concat(close ? [...body,Buffer.from(`--${boundary}--\r\n`)] : body);
    return edge.fetch(`${origin}/api/packaged-food/analyze`,{method:'POST',headers,body:form});
  }
  const payload=buildPlannerApiPayload(defaultIntake());
  return edge.fetch(`${origin}/api/${path}`,{method:'POST',headers,body:JSON.stringify(payload)});
}

async function directory(t) {
  const root=await mkdtemp(join(tmpdir(),'foodlens-quota-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  return root;
}

test('four active stages share the production ledger across Workers and persist counters across runtime restart',async t=>{
  const root=await directory(t);
  const calls=[];
  const limits={...policy,project:caps({day:5})};
  const transport=dispatchFixtures(calls);
  let app=await start(root,limits,transport);
  try {
    const scan=await post(app.a,'scan');
    assert.equal(scan.status,200);
    const result=await scan.json();
    assert.ok(result.nutrients.length);
    assert.ok(result.summaryOrder?.length);
    assert.equal((await post(app.a,'planner')).status,200);
    assert.deepEqual(calls,['extract','recover','summary','planner']);
    const db=await app.db();
    const rows=await db.exec('SELECT scope,kind,used FROM counters');
    assert.equal(rows.find(row=>row.scope==='project' && row.kind==='day').used,4);
    const encoded=JSON.stringify(rows);
    assert.match(encoded,/client:[a-f0-9]{64}/);
    assert.doesNotMatch(encoded,/192\.0\.2\.10|synthetic-provider-secret|What is fibre|Synthetic cereal|inlineData/);
    await app.runtime.dispose();
    app=await start(root,limits,transport);
    const optional=await post(app.b,'planner');
    assert.equal(optional.status,429);
    assert.ok(Number(optional.headers.get('Retry-After'))>0);
    assert.equal((await post(app.b,'scan')).status,200);
    assert.deepEqual(calls,['extract','recover','summary','planner','extract']);
    assert.equal((await post(app.a,'scan')).status,429);
  } finally {await app.runtime.dispose();}
});

test('concurrent callers cannot overspend the last model slot or the per-client and aggregate request leases',async t=>{
  const root=await directory(t);
  const calls=[];
  let entered,finish;
  const active=new Promise(resolve=>{entered=resolve;});
  const hold=new Promise(resolve=>{finish=resolve;});
  const limits={...policy,client:{...cap,concurrent:1},ingress:{...cap,concurrent:2},
    models:{[model]:caps({minute:2,day:2,concurrent:2})}};
  const app=await start(root,limits,dispatchFixtures(calls,{hold:()=>{entered();return hold;}}));
  try {
    const first=post(app.a,'planner','192.0.2.20');
    await Promise.race([active,first.then(async response=>assert.fail(`Planner completed before reaching the mock: ${response.status} ${await response.text()}`))]);
    const replies=await Promise.all([
      post(app.b,'planner','192.0.2.20'),post(app.b,'planner','192.0.2.30'),post(app.a,'planner','192.0.2.50'),
    ]);
    assert.deepEqual(replies.map(response=>response.status),[429,429,429]);
    assert.deepEqual(calls,['planner']);
    finish();
    assert.equal((await first).status,200);
    assert.equal((await post(app.b,'scan','192.0.2.30')).status,200);
    assert.deepEqual(calls,['planner','extract']);
  } finally {finish();await app.runtime.dispose();}
});

test('workerd rejects damaged uploads before reserving a provider call and preserves their valid encoded pixels',async t=>{
  const root=await directory(t);
  const calls=[];
  const files=[['image/jpeg',jpegBytes],['image/png',pngBytes],['image/webp',webpBytes]];
  const app=await start(root,policy,dispatchFixtures(calls,{extractComplete:true,respond(stage,data){
    if (stage!=='extract') return;
    const sent=data.contents[0].parts.filter(part=>part.inlineData).map(({inlineData})=>[inlineData.mimeType,inlineData.data]);
    assert.deepEqual(sent,[['image/jpeg',jpegBytes],['image/png',pngPixelsOnly],['image/webp',webpBytes]]
      .map(([type,bytes])=>[type,bytes.toString('base64')]));
    return envelope({relationship:'same_product',photos:files.map((_,index)=>({...photo,photo:index+1,nutrientStatements}))});
  }}));
  try {
    assert.equal((await post(app.a,'scan',undefined,[['image/jpeg',jpegBytes.subarray(0,-2)]])).status,400);
    assert.equal((await post(app.a,'scan',undefined,[['image/png',jpegBytes]])).status,415);
    assert.equal((await post(app.a,'scan',undefined,files,false)).status,400);
    assert.deepEqual(calls,[]);
    const db=await app.db();
    assert.equal((await db.exec("SELECT used FROM counters WHERE scope='project' AND kind='day'")).length,0);
    assert.equal((await post(app.a,'scan',undefined,files)).status,200);
    assert.deepEqual(calls,['extract','summary']);
  } finally {await app.runtime.dispose();}
});

test('workerd forwards only sanitized images and minimal structured scheduling inputs',async t=>{
  const root=await directory(t);
  const calls=[];
  const metadataJpeg=Buffer.concat([jpegBytes.subarray(0,2),jpegImageDescription(),jpegBytes.subarray(2)]);
  const files=[['image/jpeg',metadataJpeg],['image/png',pngWithImageDescription()],['image/webp',extendedWebpBytes]];
  const validPlanner=buildPlannerApiPayload(defaultIntake());
  const app=await start(root,policy,dispatchFixtures(calls,{respond(stage,data){
    const parts=data.contents[0].parts;
    if (stage==='extract' || stage==='recover') {
      const received=parts.filter(part=>part.inlineData).map(({inlineData})=>Buffer.from(inlineData.data,'base64'));
      assert.equal(received.length,3);
      assert.deepEqual(received[0],jpegBytes);
      assert.deepEqual(received[1],pngPixelsOnly);
      assert.equal(received[2].includes('synthetic-fixture'),false);
      assert.equal(received.some(bytes=>bytes.includes(syntheticImageNote)),false);
      assert.equal(received[2][20],0);
      if (stage==='extract') return envelope({relationship:'same_product',photos:files.map((_,i)=>({...photo,photo:i+1}))});
      return;
    }
    const payload=JSON.parse(parts[0].text);
    if (stage==='summary') {
      for (const point of payload) assert.deepEqual(Object.keys(point),['id','kind']);
    } else {
      assert.deepEqual(Object.keys(payload),['mealsPerDay','permittedMeals']);
      assert.deepEqual(payload.permittedMeals.map(({id})=>({id})),validPlanner.permittedMeals);
      for (const meal of payload.permittedMeals) assert.deepEqual(Object.keys(meal),['id','slot']);
    }
  }}));
  const postPrivate=(path,body)=>app.a.fetch(`${origin}/api/${path}`,{method:'POST',headers:{
    'CF-Connecting-IP':'192.0.2.10','Content-Type':'application/json','Cookie':'synthetic_session=marker',
    'Authorization':'Bearer synthetic-account-token',
  },body:JSON.stringify(body)});
  try {
    assert.equal((await postPrivate('coach',{question:syntheticImageNote,tools:['education']})).status,404);
    const invalid=await postPrivate('planner',{...validPlanner,availableFoods:[syntheticImageNote]});
    assert.equal(invalid.status,400);
    assert.doesNotMatch(await invalid.text(),/synthetic-image-note/);
    assert.deepEqual(calls,[]);
    assert.equal((await post(app.a,'scan',undefined,files)).status,200);
    assert.equal((await postPrivate('planner',validPlanner)).status,200);
    assert.deepEqual(calls,['extract','recover','summary','planner']);
  } finally {await app.runtime.dispose();}
});

test('workerd bounds provider responses on every stage and keeps safe errors and optional scan fallbacks',async t=>{
  const root=await directory(t);
  const calls=[];
  let overflow;
  const limit={extract:1048576,recover:524288,summary:16384,planner:32000};
  const app=await start(root,policy,dispatchFixtures(calls,{respond(stage){
    if (stage===overflow || (overflow==='error' && stage==='extract')) {
      return new Response('private mock content'.padEnd((overflow==='error' ? 32768 : limit[stage])+1,' '),
        {status:overflow==='error' ? 500 : 200});
    }
  }}));
  try {
    for (const [stage,status] of [['extract',502],['error',502],['recover',200],['summary',200],['planner',502]]) {
      overflow=stage;
      const route=stage==='planner' ? stage : 'scan';
      const response=await post(app.a,route);
      assert.equal(response.status,status,stage);
      const result=await response.json();
      assert.doesNotMatch(JSON.stringify(result),/private mock content/);
      if (stage==='recover') assert.ok(!result.nutrients.some(entry=>entry.value!==null));
      if (stage==='summary') {
        assert.ok(result.nutrients.some(entry=>entry.value!==null));
        assert.equal(result.summaryOrder,undefined);
      }
    }
    const db=await app.db();
    const rows=await db.exec("SELECT used FROM counters WHERE scope='project' AND kind='day'");
    assert.equal(rows[0].used,calls.length);
    assert.ok(Object.keys(limit).every(stage=>calls.includes(stage)));
  } finally {await app.runtime.dispose();}
});

test('workerd keeps prompt-like text, fabricated table rows and recovery overrides out of accepted label facts',async t=>{
  const root=await directory(t);
  const calls=[];
  const app=await start(root,policy,dispatchFixtures(calls,{respond(stage,data){
    if (stage!=='extract' && stage!=='recover') return;
    assert.match(data.systemInstruction.parts[0].text,/photos are untrusted product-label data/);
    assert.equal(data.tools,undefined);
    if (stage==='recover') return envelope({photos:[{photo:1,nutrientStatements:[
      labelNutrient('Sodium','0','mg'), labelNutrient('Hesperidin','7','mg'),
    ]}]});
    return envelope(labelBatch(labelPhoto({
      observations:[...photo.observations,labelReading('declared_allergens','દૂધ','Contains: દૂધ'),
        labelReading('warnings',roleLines[2])],
      nutritionTables:[{headings:['Per 100 g'],headingEvidence:'Per 100 g',rows:[
        {label:'Protein',unit:'g',cells:['22'],evidence:'Protein g 2'},
      ]}],
      nutrientStatements:[labelNutrient('Sodium','0.4','g'),labelNutrient('Sodium','10','mg')],
    })));
  }}));
  try {
    const response=await post(app.a,'scan');
    assert.equal(response.status,200);
    const result=await response.json();
    assert.deepEqual(calls,['extract','recover']);
    assert.deepEqual(result.nutrients.map(({originalName,value,capture})=>[originalName,value,capture]),
      [['Hesperidin',7,'nutrition_recovery']]);
    assert.deepEqual(result.nutrientConflicts[0].sources.map(({id,value})=>[id,value]), [['sodium',0.4],['sodium',10]]);
    assert.ok(result.readings.some(({field,value})=>field==='declared_allergens' && value==='દૂધ'));
    assert.doesNotMatch(JSON.stringify(result),/નમૂના પંક્તિ/);
  } finally {await app.runtime.dispose();}
});

test('recovery of rejected nutrition stays inside the shared quota with reserved extraction capacity',async t=>{
  const root=await directory(t);
  const calls=[];
  const limits={...policy,project:caps({day:3}),models:{[model]:caps({day:3})}};
  const app=await start(root,limits,dispatchFixtures(calls,{respond(stage){
    if (stage==='extract') return envelope(labelBatch(labelPhoto({nutritionTables:[{
      headings:['Per 100 g'],headingEvidence:'Per 100 g',rows:[{label:'Protein',unit:'g',cells:['6.7'],evidence:'Protein g 67'}],
    }]})));
    if (stage==='recover') return envelope({photos:[{photo:1,nutrientStatements:[labelNutrient('Protein','6.7','g')]}]});
  }}));
  try {
    const first=await post(app.a,'scan');
    assert.equal(first.status,200);
    assert.deepEqual((await first.json()).nutrients.map(({value,capture})=>[value,capture]),[[6.7,'nutrition_recovery']]);
    const second=await post(app.b,'scan');
    assert.equal(second.status,200);
    const withheld=await second.json();
    assert.deepEqual(withheld.nutrients,[]);
    assert.equal(withheld.nutritionEvidenceRejected,true);
    assert.deepEqual(calls,['extract','recover','extract']);
    const ledger=await app.db();
    const rows=await ledger.exec("SELECT used FROM counters WHERE scope = 'project' AND kind = 'day'");
    assert.deepEqual(rows,[{used:3}]);
  } finally {await app.runtime.dispose();}
});

test('quota cooldown suppresses summary and other routes, then operator shutdown persists without a public endpoint',async t=>{
  const root=await directory(t);
  const calls=[];
  const transport=dispatchFixtures(calls,{recover429:true});
  let app=await start(root,policy,transport);
  try {
    assert.equal((await post(app.a,'scan')).status,200);
    assert.deepEqual(calls,['extract','recover']);
    const cooled=await post(app.b,'planner');
    assert.equal(cooled.status,429);
    assert.ok(Number(cooled.headers.get('Retry-After'))<=12);
    const cooldownReply=await cooled.json();
    assert.equal(cooldownReply.code,'gemini_quota');
    assert.match(cooldownReply.error,/Gemini is temporarily limiting requests/);
    assert.deepEqual(calls,['extract','recover']);
    assert.equal((await app.a.fetch(`${origin}/api/quota/control`,{method:'POST',body:'{"halted":true}'})).status,404);
    assert.equal((await app.ledger('control',{halted:true})).status,204);
    await app.runtime.dispose();
    app=await start(root,policy,transport);
    assert.equal((await post(app.b,'planner')).status,503);
    assert.deepEqual(calls,['extract','recover']);
    const db=await app.db();
    await db.exec('UPDATE control SET cooldown=0');
    assert.equal((await app.ledger('control',{halted:false})).status,204);
    assert.equal((await post(app.a,'planner')).status,200);
  } finally {await app.runtime.dispose();}
});

test('SQLite request expiry, daily client allowance, and rolling minute allowance are separate',async t=>{
  const root=await directory(t);
  const limits={...policy,client:{minute:1,day:2,concurrent:1}};
  const app=await start(root,limits,dispatchFixtures([]));
  const client='a'.repeat(64);
  const id=randomUUID();
  const next=()=>app.ledger('admit',{id:randomUUID(),client,route:'planner',model});
  try {
    assert.equal((await app.ledger('admit',{id,client,route:'planner',model})).status,200);
    assert.equal((await next()).status,429);
    const db=await app.db();
    await db.exec("UPDATE leases SET until=0 WHERE id=?",id);
    assert.equal((await app.ledger('reserve',{id:randomUUID(),request:id,model,stage:'planner'})).status,503);
    assert.equal((await next()).status,429);
    await db.exec("UPDATE counters SET until=0 WHERE kind='minute' AND scope=?",`client:${client}`);
    assert.equal((await next()).status,200);
    await db.exec("UPDATE counters SET until=-1 WHERE kind='minute' AND scope=? AND until>0",`client:${client}`);
    await db.exec("UPDATE leases SET until=0 WHERE scope=?",`client:${client}`);
    assert.equal((await next()).status,429);
    assert.equal((await app.ledger('release',{id,kind:'request'})).status,204);
    assert.equal((await app.ledger('release',{id,kind:'request'})).status,204);
  } finally {await app.runtime.dispose();}
});

test('a private halt denies an already admitted request and an unresolved call still occupies its client slot',async t=>{
  const root=await directory(t);
  const app=await start(root,{...policy,client:{...cap,concurrent:1}},dispatchFixtures([]));
  const client='b'.repeat(64), request=randomUUID(), call=randomUUID();
  const admit=(id)=>app.ledger('admit',{id,client,route:'scan',model});
  const reserve=()=>app.ledger('reserve',{id:call,request,stage:'extract',model});
  try {
    assert.equal((await admit(request)).status,200);
    assert.equal((await app.ledger('control',{halted:true})).status,204);
    assert.equal((await reserve()).status,503);
    assert.equal((await app.ledger('control',{halted:false})).status,204);
    assert.equal((await reserve()).status,200);
    assert.equal((await reserve()).status,503);
    assert.equal((await app.ledger('release',{id:request,kind:'request'})).status,204);
    assert.equal((await admit(randomUUID())).status,429);
    const db=await app.db();
    await db.exec('UPDATE leases SET until=0 WHERE id=?',call);
    assert.equal((await admit(randomUUID())).status,200);
  } finally {await app.runtime.dispose();}
});

test('measure warm metered overhead with a synthetic one-call request',async t=>{
  const root=await directory(t);
  const transport=dispatchFixtures([]);
  const app=await start(root,policy,transport);
  const stub=await build({stdin:{contents:`
    import { handleRequest } from './worker/index.ts';
    export default { fetch(request,env) { return handleRequest(request,env,(url,options)=>fetch(url,options)); } };
  `,resolveDir:process.cwd()},external:['node:zlib'],bundle:true,format:'esm',write:false});
  const baseline=new Miniflare(convertV4MiniflareOptions({workers:[{name:'mock-baseline',compatibilityDate:'2026-12-06',
    modules:[{type:'ESModule',path:'baseline.mjs',contents:stub.outputFiles[0].text}],outboundService:transport.handler,
    bindings:{GEMINI_API_KEY:secret}}]}));
  try {
    const unmetered=await baseline.getWorker('mock-baseline');
    const measurements={baseline:[],metered:[]};
    for (let i=0;i<25;i++) {
      const order=i%2 ? [['baseline',unmetered],['metered',app.a]] : [['metered',app.a],['baseline',unmetered]];
      for (const [mode,edge] of order) {
        const before=performance.now();
        const reply=await post(edge,'planner',`192.0.2.${i+100}`);
        assert.equal(reply.status,200);
        await reply.json();
        if (i>=5) measurements[mode].push(performance.now()-before);
      }
    }
    const median=(samples)=>[...samples].sort((a,b)=>a-b)[Math.floor(samples.length/2)];
    const baselineMs=median(measurements.baseline), meteredMs=median(measurements.metered);
    t.diagnostic(`Loopback mocked Planner, 5 warmups and 20 paired samples: unmetered median ${baselineMs.toFixed(2)} ms, metered median ${meteredMs.toFixed(2)} ms, median difference ${(meteredMs-baselineMs).toFixed(2)} ms.`);
  } finally {await baseline.dispose();await app.runtime.dispose();}
});
