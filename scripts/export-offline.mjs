import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {join,relative,sep} from 'node:path';
import {offlinePage} from './offline-page.mjs';

const build='dist',out='offline-dist';
const files=new Map();
for(const path of await readdir(build,{recursive:true,withFileTypes:true})){
  if(path.isDirectory())continue;
  const name=relative(build,join(path.parentPath,path.name)).split(sep).join('/');
  if(!path.isFile()||! /^(?:index\.html|favicon\.svg|assets\/[\w-]+\.(?:js|css))$/.test(name))
    throw Error('Unexpected file '+name);
  files.set(name,await readFile(join(build,name),'utf8'));
}
const index=files.get('index.html');
files.delete('index.html');
const single=offlinePage(index,files);
await mkdir(out,{recursive:true});
await writeFile(join(out,'inkfold-atlas.html'),single);
console.log('offline-dist/inkfold-atlas.html',Buffer.byteLength(single),'bytes');
