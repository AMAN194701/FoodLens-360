// Requires npm run build. No provider credentials or hosted endpoints are used.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {copyFile,mkdtemp,rm,symlink} from 'node:fs/promises';
import {request} from 'node:http';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const project=process.cwd();
const directory=await mkdtemp(join(tmpdir(),'foodlens-routing-'));
const port=5196;
function get(path,method='GET',navigate=false) {
  return new Promise((resolve,reject)=>{
    const call=request({host:'127.0.0.1',port,path,method,headers:navigate?{'Sec-Fetch-Mode':'navigate'}:{}},response=>{
      response.resume();
      response.on('end',()=>resolve({status:response.statusCode,type:response.headers['content-type']??''}));
    });
    call.on('error',reject);
    call.end();
  });
}
let server;
let startup='';
try {
  for (const name of ['dist','worker','shared','node_modules']) await symlink(resolve(project,name),join(directory,name),'dir');
  await copyFile('wrangler.deploy.jsonc',join(directory,'wrangler.deploy.jsonc'));
  // Keep the user's provider variables and local .dev.vars out of the Worker.
  const env={...process.env,WRANGLER_SEND_METRICS:'false'};
  for (const name of Object.keys(env)) if (name.startsWith('GEMINI_')) delete env[name];
  server=spawn(process.execPath,[join(project,'node_modules/wrangler/bin/wrangler.js'),'dev','--config','wrangler.deploy.jsonc',
    '--local','--ip','127.0.0.1','--port',String(port)],{cwd:directory,env,stdio:['ignore','pipe','pipe']});
  const exited=once(server,'exit');
  server.stdout.on('data',data=>{startup+=data;});
  server.stderr.on('data',data=>{startup+=data;});
  for (let attempt=0;attempt<100;attempt++) {
    if (server.exitCode!==null) throw new Error('Local routing Worker exited before becoming ready.');
    try { if ((await get('/','GET',true)).status===200) break; } catch {}
    if (attempt===99) throw new Error('Local routing Worker did not start.');
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  for (const path of ['/scanner','/comparison','/coach','/profile','/history','/account','/auth/callback','/reset-password']) {
    const result=await get(path,'GET',true);
    assert.equal(result.status,200,path);
    assert.match(result.type,/text\/html/,path);
  }
  for (const [path,method,status] of [
    ['/api/packaged-food/analyze','POST',503],['/api/packaged-food/catalogue','GET',400],['/api/coach','GET',404],['/api/coach','POST',404],['/api/planner','GET',405],['/api/missing','GET',404],
  ]) {
    const result=await get(path,method,method==='GET');
    assert.equal(result.status,status,path);
    assert.match(result.type,/application\/json/,path);
  }
  assert.equal((await get('/sw.js')).status,200);
  assert.equal((await get('/manifest.webmanifest')).status,200);
  console.log('Local Wrangler passed SPA deep links, Worker-first API routing, API errors, manifest and service worker serving.');
  server.kill();
  await exited;
} catch (failure) {
  console.error(startup);
  throw failure;
} finally {
  if (server && server.exitCode===null && server.signalCode===null) {
    server.kill();
    await once(server,'exit');
  }
  await rm(directory,{recursive:true,force:true});
}
