import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {zipSync} from 'fflate'
import {buildAndroid} from './android/build.mjs'

const game=JSON.parse(await readFile('channels/game.json','utf8'))
const out='channel-dist'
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
// Only the social copies get the pause hook. Match the game's own scoped
// context and fail the build if a new Vite entry changes that contract.
// Dropping it also prevents a suspended note playing on the next gesture.
const hide=/document\.addEventListener\("visibilitychange",\(\)=>\{document\.hidden&&([\w$]+)\?\.suspend\(\)\.catch\(\(\)=>\{\}\)\}\)/g
const hooks=[...source.matchAll(hide)]
if(hooks.length!==1||!source.includes(hooks[0][1]+'??=new AudioContext;'))
  throw Error('Unrecognized Inkfold audio lifecycle')
const social=source.replace(hide,(original,ctx)=>
  original+',window.addEventListener("xsen-channel-pause",()=>{'+ctx+'?.close().catch(()=>{});'+ctx+'=null})')
const bridge=await readFile(fileURLToPath(import.meta.resolve('@vkontakte/vk-bridge/dist/browser.min.js')))
const license=await readFile(new URL('./LICENSE',import.meta.resolve('@vkontakte/vk-bridge/package.json')))
const start=await readFile('channels/start.js')
const receipt={game:game.slug,input:Object.fromEntries(Object.entries(copy).map(([name,b])=>[name,hash(b)])),artifacts:{}}
await mkdir(out,{recursive:true})
for(const app of ['vk','ok']){
  // Keep deployments on different HTTPS origins. Distinct keys are another
  // guard for local previews served under one loopback origin.
  let code=social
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
  await writeFile(out+'/'+name,zip)
  receipt.artifacts[name]=hash(zip)
}
const apk=await buildAndroid(copy,out,game.slug)
receipt.artifacts[apk]=hash(await readFile(out+'/'+apk))
await writeFile(out+'/build.json',JSON.stringify(receipt,null,2)+'\n')
console.log(receipt.artifacts)
