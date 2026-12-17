import {readFile, readdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';

const dist=resolve('dist');
const fixed=['index.html','manifest.webmanifest','packaged-groceries.webp','brand/app-192.png','brand/app-512.png','brand/app-maskable-512.png',
  ...['facebook','instagram','linkedin','twitter-x','youtube'].map((name)=>`brand/${name}.svg`)];
const generated=(await readdir(resolve(dist,'assets'))).filter((name)=>/^[\w.-]+\.(?:js|css|woff2|webp|svg)$/.test(name)).map((name)=>`assets/${name}`);
const assets=[...fixed,...generated].sort();
const template=await readFile('scripts/service-worker.js','utf8');
const hash=createHash('sha256').update(template);
hash.update(await readFile(resolve(dist,'_headers')));
for (const asset of assets) hash.update(asset).update(await readFile(resolve(dist,asset)));
const cache=`foodlens-shell-${hash.digest('hex').slice(0,20)}`;
await writeFile(resolve(dist,'sw.js'),template.replace("'__CACHE__'",JSON.stringify(cache))
  .replace("'__ASSETS__'",JSON.stringify(assets.map((asset)=>'/'+asset))));
