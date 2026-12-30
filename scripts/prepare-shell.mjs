// Stamp immutable build inputs into the production worker. No URLs beyond this origin.
import {readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const digest = data => createHash('sha256').update(data).digest('base64')
const files = ['index.html','manifest.webmanifest','favicon.svg','icon-192.png','icon-512.png',
  'apple-touch-icon.png','images/card-lago.webp','images/card-meer.webp','images/card-tauchen.webp','data/dive-sites-global.json']
for (const folder of ['assets','data/mv']) {
  if (!existsSync('dist/'+folder)) continue
  for(const file of readdirSync('dist/'+folder,{recursive:true}).sort()){
    // v54: regionale Riffkacheln werden erst bei Bedarf geladen und danach im Laufzeit-Cache gehalten.
    if (folder === 'data/mv' && file.startsWith('reef-tiles/')) continue
    if (/\.(?:js|css|json|wasm|woff2?)$/.test(file)) files.push(folder+'/'+file)
  }
}
if(!['js','css'].every(ext=>files.some(path=>path.endsWith('.'+ext))))throw Error('Missing JS or CSS')
const entries=files.map(path=>['/'+path,'sha256-'+digest(readFileSync('dist/'+path))])
const worker=readFileSync('public/sw.js','utf8')
const id=digest(worker+JSON.stringify(entries)).slice(0,22)
writeFileSync('dist/sw.js',worker.replace('/*build-inputs*/[]',JSON.stringify(entries)).replace('__REVISION__',id))
console.log('Offline shell',id,entries.length,'verified assets')
