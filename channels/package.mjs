import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {zipSync} from 'fflate'

const game=JSON.parse(await readFile('channels/game.json','utf8'))
const socialOnly=process.argv.includes('--social-only')
const out=socialOnly?'social-dist':'channel-dist'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const copy={}
for(const path of await readdir(game.source,{recursive:true,withFileTypes:true})){
  if(path.isDirectory())continue
  const name=(path.parentPath+'/'+path.name).replaceAll('\\','/').slice(game.source.length+1)
  if(!path.isFile()||! /^(?:index\.html|favicon\.svg|assets\/[a-zA-Z0-9_-]+\.(?:css|js))$/.test(name))
    throw Error('Unexpected game file '+name)
  copy[name]=await readFile(game.source+'/'+name)
}
const html=copy['index.html'].toString()
const entry=html.match(/<script type="module" crossorigin src="\.\/(assets\/[\w-]+\.js)"><\/script>/)
if(!entry||!copy[entry[1]]||Object.keys(copy).filter(name=>name.endsWith('.js')).length!==1)
  throw Error('Expected one local Vite entry in this release')
const source=copy[entry[1]].toString()
for(const key of game.storage){
  if(!source.includes('"'+key+'"'))throw Error('Unrecognized storage schema')
}
// The game owns its audio lifecycle. Never rewrite minified Web Audio code.
if(!source.includes('"xsen-channel-pause"'))throw Error('Missing Inkfold audio pause listener')
const bridge=await readFile(fileURLToPath(import.meta.resolve('@vkontakte/vk-bridge/dist/browser.min.js')))
const license=await readFile(new URL('./LICENSE',import.meta.resolve('@vkontakte/vk-bridge/package.json')))
const start=await readFile('channels/start.js')
const receipt={game:game.slug,input:Object.fromEntries(Object.entries(copy).map(([name,b])=>[name,hash(b)])),artifacts:{}}
const archives=new Map()
for(const app of ['vk','ok']){
  // Keep deployments on different HTTPS origins. Distinct keys are another
  // guard for local previews served under one loopback origin.
  let code=source
  for(const key of game.storage)code=code.replaceAll('"'+key+'"','"'+app+'.'+key+'"')
  const entryName='assets/'+app+'-'+hash(code).slice(0,14)+'.js'
  const markup=html.replace('<html lang="ru">','<html lang="ru" data-pending data-channel="'+app+'">')
    .replace(entry[0],
     '<style>html[data-pending] body>:not(#channel-status){display:none!important}#channel-status{padding:2rem;font:16px/1.5 system-ui}</style>\n'+
     '<script defer src="./vk-bridge.js"></script>\n<script defer src="./start.js" data-entry="./'+entryName+'"></script>')
    .replace('<body>','<body><p id="channel-status" role="status">Открываем игру…</p>')
  if(!markup.includes('data-pending data-channel=')||!markup.includes('id="channel-status"'))throw Error('Unexpected HTML')
  const files={...copy,'index.html':Buffer.from(markup),[entryName]:Buffer.from(code),
    'vk-bridge.js':bridge,'vk-bridge-license.txt':license,'start.js':start}
  delete files[entry[1]]
  const zip=zipSync(files,{level:6,mtime:new Date(2026,0,1)})
  const name=game.slug+'-'+app+'.zip'
  archives.set(name,zip)
  receipt.artifacts[name]=hash(zip)
}
// Leave the last verified social archives intact if Android cannot build.
if(!socialOnly){
  const {buildAndroid}=await import('./android/build.mjs')
  // The offline WebView has no file download handler. Keep the original storage keys.
  const androidMarkup=html.replace('<html lang="ru">','<html lang="ru" data-channel="android">')
  if(androidMarkup===html)throw Error('Unexpected Android HTML')
  const apk=await buildAndroid({...copy,'index.html':Buffer.from(androidMarkup)},out,game.slug)
  receipt.artifacts[apk]=hash(await readFile(out+'/'+apk))
}
await mkdir(out,{recursive:true})
for(const [name,zip] of archives)await writeFile(out+'/'+name,zip)
await writeFile(out+'/build.json',JSON.stringify(receipt,null,2)+'\n')
console.log(receipt.artifacts)
