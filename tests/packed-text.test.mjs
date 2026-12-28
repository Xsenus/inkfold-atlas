import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {deflateRawSync} from 'node:zlib';
import {build,normalizePath} from 'vite';
import ts from 'typescript';
import {compactCampaign,encode85} from '../scripts/pack-orders.mjs';
import {offlinePage} from '../scripts/offline-page.mjs';
import {readBriefs,decode85,decodePage,decodeRoutes} from '../.test-build/decode-orders.js';
import {routes} from '../.test-build/routes.js';

test('compact text uses an inline-safe alphabet and preserves partial and unsigned words',()=>{
  assert.equal(encode85(Uint8Array.of(0,0,0,1)),'00001');
  assert.equal(encode85(new Uint8Array(4).fill(255)),'|NsC0');
  let seed=73;
  function byte(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed>>>24;
  }
  const digits=new Set();
  for(const size of [...Array(260).keys(),65535,65536,65537,65538]){
    const bytes=Uint8Array.from({length:size},byte);
    const text=encode85(bytes);
    assert.equal(text.length,Math.ceil(size*5/4));
    assert.match(text,/^[!-~]*$/);
    assert.doesNotMatch(text,/["'<>\x60$&\x2f\\]/);
    for(const ch of text)digits.add(ch);
    assert.deepEqual(decode85(text),bytes);
  }
  assert.equal(digits.size,85);
  // Reject an illegal character in any digit, including the final partial group.
  for(const ch of ['/',String.fromCharCode(127),'Я','☁']){
    for(let i=0;i<9;i++){
      const bad='0'.repeat(i)+ch+'0'.repeat(8-i);
      assert.throws(()=>decode85(bad),/base85/);
    }
  }
  for(const bad of ['0','000001','0<','0/','0☁','~~~~~'])assert.throws(()=>decode85(bad),/base85/);
});

test('legacy base64 and compact utf8 pages decode to the same Unicode data',()=>{
  const rows=[['Угол','Птицы 🌒',Array.from({length:320},(_,i)=>String.fromCharCode(0x4e00+i)).join('')]];
  const bytes=deflateRawSync(JSON.stringify(rows));
  assert.deepEqual(decodePage(['',bytes.toString('base64')]),rows);
  assert.deepEqual(decodePage(['',encode85(bytes),85]),rows);
  const size=Buffer.byteLength(JSON.stringify(rows));
  assert.deepEqual(decodePage(['',encode85(bytes),85,size]),rows);
  for(const hint of [size-1,size+1])
    assert.throws(()=>decodePage(['',encode85(bytes),85,hint]),/page size/);
});

const entry=normalizePath(fileURLToPath(new URL('../src/routes.ts',import.meta.url)));
function pack(source){
  const {code}=compactCampaign().transform(source,entry);
  const file=ts.createSourceFile(entry,code,ts.ScriptTarget.Latest,true);
  assert.equal(file.parseDiagnostics.length,0);
  const declaration=file.statements.flatMap(s=>ts.isVariableStatement(s)?[...s.declarationList.declarations]:[])
    .find(d=>d.name.getText(file)==='routes');
  const call=declaration.initializer;
  assert.equal(call.expression.getText(file),'decodeRoutes');
  return call.arguments.map(arg=>JSON.parse(arg.getText(file)));
}

test('every route, stop, tip and mastery flag survives, with only pin titles needed on startup',()=>{
  const [titles,page]=pack(readFileSync(entry,'utf8'));
  assert.equal(page[2],85);
  assert.equal(page[3],JSON.stringify(routes.map(({intro,stops})=>[intro,stops])).length);
  assert.deepEqual(decodePage(page.slice(0,3)),decodePage(page));
  assert.deepEqual(titles,routes.map(route=>route.title));
  const delayed=decodeRoutes(titles,['','0',85]);
  assert.deepEqual(delayed.map(route=>route.title),titles);
  assert.throws(()=>delayed[0].stops,/base85/);
  const decoded=decodeRoutes(titles,page);
  assert.deepEqual(structuredClone(decoded),routes);
  const stops=decoded[0].stops;
  assert.equal(decoded[0].stops,stops);
  stops[0].tip='changed';
  decoded[0].intro='edited';
  assert.equal(decoded[0].intro,'edited');
  assert.deepEqual(decodeRoutes(titles,page),routes);
});

test('route packing rejects unknown fields, dynamic expressions and nonboolean flags',()=>{
  const source=(stop,extra='')=>"export const routes=[{title:'a',intro:'b',stops:["+stop+"]"+extra+"}];";
  const stop="{order:1,tip:'c',master:false}";
  assert.throws(()=>pack(source(stop,',future:1')),/unexpected/);
  assert.throws(()=>pack(source(stop.replace('false','0'))),/invalid route stop/);
  assert.throws(()=>pack(source('generateStop()')),/authored literal/);
  assert.throws(()=>pack(source(stop.replace('order:1','order:1,order:2'))),/duplicate/);
});

test('Vite can inline the route data into the offline HTML without extra chunks',async()=>{
  const result=await build({configFile:false,publicDir:false,logLevel:'silent',plugins:[compactCampaign()],
    build:{write:false,lib:{entry,formats:['es']}}});
  const output=[result].flat().flatMap(bundle=>bundle.output);
  assert.equal(output.length,1);
  const [chunk]=output;
  assert.equal(chunk.type,'chunk');
  assert.deepEqual(chunk.imports,[]);
  assert.deepEqual(chunk.dynamicImports,[]);
  assert.ok(chunk.exports.includes('routes'));
  assert.ok(!chunk.code.includes(routes.at(-1).stops.at(-1).tip));
  const html='<link rel="icon" href="./favicon.svg"><link rel="stylesheet" crossorigin href="./assets/a.css">'+
    '<script type="module" crossorigin src="./assets/a.js"></script>';
  const files=new Map([['favicon.svg','<svg/>'],['assets/a.css','body{}'],['assets/a.js',chunk.code]]);
  assert.ok(offlinePage(html,files).includes(chunk.code));
});

test('press descriptions match all campaign IDs without loading later prompts on the first page',async()=>{
  const path=normalizePath(fileURLToPath(new URL('../src/guidance.ts',import.meta.url)));
  const {code}=compactCampaign().transform(readFileSync(path,'utf8'),path);
  const file=ts.createSourceFile(path,code,ts.ScriptTarget.Latest,true);
  assert.equal(file.parseDiagnostics.length,0);
  const call=file.statements.flatMap(s=>ts.isVariableStatement(s)?[...s.declarationList.declarations]:[])
    .find(d=>d.name.getText(file)==='prompts').initializer;
  assert.equal(call.expression.getText(file),'readBriefs');
  const [first,page]=call.arguments.map(arg=>JSON.parse(arg.getText(file)));
  const early=readBriefs(first,['','?',85]);
  assert.equal(early['IA-0001'],first['IA-0001']);
  assert.equal(early['IA-0008'],first['IA-0008']);
  assert.throws(()=>early['IA-0009']);
  const prompts=readBriefs(first,page);
  const {workshopBrief}=await import('../.test-build/guidance.js');
  const {levels}=await import('../.test-build/levels.js');
  for(const l of levels)assert.equal(prompts[l.id]??l.brief,workshopBrief(l),l.id);
});

test('a word page accepts the last byte code, preserves UTF-16 pairs and rejects nested tokens',()=>{
  const page=(bytes,size,alphabet='["а]')=>[alphabet,encode85(deflateRawSync(Uint8Array.from(bytes))),85,bytes.length,size];
  const valid=[1,2,2,2,0,1,4,1,3];
  assert.deepEqual(decodePage(page(valid,6)),['аа']);
  const wide='["а]'+Array.from({length:251},(_,i)=>String.fromCharCode(0x4e00+i)).join('');
  assert.deepEqual(decodePage(page([1,2,2,2,0,1,255,1,3],6,wide)),['аа']);
  assert.deepEqual(decodePage(page([1,2,2,3,0,1,5,1,4],6,'["🌒]')),['🌒']);
  assert.deepEqual(decodePage(page([1,255,...Array(255).fill(2),0,1,4,1,3],259)),['а'.repeat(255)]);
  for(const invalid of [
    page([0,0,3],2),page([253],2),page([1,1,2,0,3],2),page([1,2,2],2),
    page([1,2,4,2,0,1,4,1,3],6),page([1,2,2,2,0,1,5,1,3],6),
    ...[0,-1,5,7,6.5,Number.MAX_SAFE_INTEGER].map(size=>page(valid,size))
  ])assert.throws(()=>decodePage(invalid),/word|page size/);
});

test('a compiled practice book opens on demand and retains every lesson and medal rule',async()=>{
  const path=entry.replace('routes.ts','lessons.ts');
  const {code}=compactCampaign().transform(readFileSync(path,'utf8'),path);
  const file=ts.createSourceFile(path,code,ts.ScriptTarget.Latest,true);
  assert.equal(file.parseDiagnostics.length,0);
  const init=file.statements.flatMap(s=>ts.isVariableStatement(s)?[...s.declarationList.declarations]:[])
    .find(d=>d.name.getText(file)==='readLessons').initializer;
  assert.ok(ts.isArrowFunction(init));
  assert.equal(init.body.expression.getText(file),'decodePage');
  const page=JSON.parse(init.body.arguments[0].getText(file));
  const {readLessons}=await import('../.test-build/lessons.js');
  assert.deepEqual(decodePage(page),readLessons());
  assert.throws(()=>compactCampaign().transform('export const readLessons=()=>[dynamic()]',path),/literal/);
});
