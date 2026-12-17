// Requires npm run build. No provider credentials or hosted endpoints are used.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {copyFile,mkdtemp,readFile,rm,symlink} from 'node:fs/promises';
import {request} from 'node:http';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {readAssetHeaders} from '../scripts/security-headers.ts';
import {apiContentSecurityPolicy,securityHeaders} from '../shared/security-headers.ts';

const project=process.cwd();
const directory=await mkdtemp(join(tmpdir(),'foodlens-routing-'));
const port=5196;
const assetHeaders=readAssetHeaders(await readFile('dist/_headers','utf8'));
const index=await readFile('dist/index.html','utf8');
const mainScript=index.match(/<script[^>]*src="([^"]+)"/)?.[1];
assert.ok(mainScript,'Expected the production script URL');
function get(path,method='GET',navigate=false) {
  return new Promise((resolve,reject)=>{
    const call=request({host:'127.0.0.1',port,path,method,headers:navigate?{'Sec-Fetch-Mode':'navigate'}:{}},response=>{
      response.resume();
      response.on('end',()=>resolve({status:response.statusCode,type:response.headers['content-type']??'',headers:response.headers}));
    });
    call.on('error',reject);
    call.end();
  });
}
function assertHeaders(response,expected,path) {
  for (const [name,value] of Object.entries(expected)) assert.equal(response.headers[name.toLowerCase()],value,`${path}: ${name}`);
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
  for (const path of ['/','/scanner','/comparison','/coach','/profile','/history','/account','/signin','/auth/callback?code=synthetic','/reset-password']) {
    const result=await get(path,'GET',true);
    assert.equal(result.status,200,path);
    assert.match(result.type,/text\/html/,path);
    assertHeaders(result,assetHeaders,path);
  }
  for (const [path,method,status] of [
    ['/api','GET',404],['/api/packaged-food/analyze','POST',503],['/api/packaged-food/catalogue','GET',400],['/api/coach','GET',404],['/api/coach','POST',404],['/api/planner','GET',405],['/api/missing','GET',404],
  ]) {
    const result=await get(path,method,method==='GET');
    assert.equal(result.status,status,path);
    assert.match(result.type,/application\/json/,path);
    assertHeaders(result,{...securityHeaders,'Content-Security-Policy':apiContentSecurityPolicy,'Cache-Control':'no-store'},path);
    assert.equal(result.headers['access-control-allow-origin'],undefined,path);
  }
  for (const path of ['/index.html','/sw.js','/manifest.webmanifest',mainScript]) {
    const result=await get(path);
    assert.equal(result.status,200,path);
    assertHeaders(result,assetHeaders,path);
  }
  console.log('Local Wrangler passed enforced headers on SPA deep links, API errors, and public and offline assets.');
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
