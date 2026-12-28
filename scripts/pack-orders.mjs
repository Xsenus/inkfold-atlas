import ts from 'typescript';
import {deflateRawSync} from 'node:zlib';
import {readFileSync} from 'node:fs';

const orderModule=/(?:^|\/)src\/(?:levels|orders-[a-z0-9-]+)\.ts$/;
const orderKeys=['id','revision','title','brief','note','target','plates'];
const plateKeys=['id','title','ink','mask','turns'];

function requireShape(value,keys,optional=[]){
  if(!value||typeof value!=='object'||Array.isArray(value)||
     keys.some(key=>!Object.hasOwn(value,key))||
     Object.keys(value).some(key=>!keys.includes(key)&&!optional.includes(key)))throw Error('unexpected campaign data fields');
}

export function packOrder(order){
  requireShape(order,orderKeys,['replayMigrations']);
  const n=order.target?.length;
  if(!(Number.isInteger(n)&&n>=2&&n<=5&&Array.isArray(order.target)&&
       order.target.every(row=>typeof row==='string'&&row.length===n)))throw Error('invalid campaign target for compact encoding');
  const plates=order.plates.map(plate=>{
    requireShape(plate,plateKeys);
    if(!Array.isArray(plate.mask)||plate.mask.length!==n||
       !plate.mask.every(row=>typeof row==='string'&&row.length===n&&/^[.#]+$/.test(row)))throw Error('invalid campaign mask for compact encoding');
    let mask=0;
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(plate.mask[y][x]==='#')mask|=1<<(y*n+x);
    return [plate.id,plate.title,plate.ink,mask,plate.turns];
  });
  const packed=[order.id,order.revision,order.title,order.brief,order.note,n,order.target.join(''),plates];
  if(Object.hasOwn(order,'replayMigrations'))packed.push(order.replayMigrations);
  return packed;
}

function literal(node,allowFlags=false){
  if(allowFlags&&(node.kind===ts.SyntaxKind.TrueKeyword||node.kind===ts.SyntaxKind.FalseKeyword))
    return node.kind===ts.SyntaxKind.TrueKeyword;
  if(ts.isStringLiteralLike(node))return node.text;
  if(ts.isNumericLiteral(node)){
    const value=Number(node.text);
    if(!Number.isFinite(value))throw Error('campaign numeric literal must be finite: '+node.getText());
    return value;
  }
  if(ts.isArrayLiteralExpression(node))return node.elements.map(item=>literal(item,allowFlags));
  if(ts.isObjectLiteralExpression(node)){
    const value=Object.create(null);
    for(const property of node.properties){
      if(!ts.isPropertyAssignment(property)||
         !(ts.isIdentifier(property.name)||ts.isStringLiteral(property.name)))throw Error('campaign property is not an authored literal');
      const key=property.name.text;
      if(Object.hasOwn(value,key))throw Error('duplicate campaign property: '+key);
      value[key]=literal(property.initializer,allowFlags);
    }
    return value;
  }
  throw Error('campaign expression is not an authored literal');
}

// Validate the source values before any bit packing can narrow them.
function checkBlock(rows){
  const first=Number(String(rows[0][0]).slice(3));
  rows.forEach(([id,,,target,plates],index)=>{
    if(!/^IA-\d{4}$/.test(id)||id!=='IA-'+String(first+index).padStart(4,'0')||
       !plates.length||plates.length>6||/[^.BOK]/.test(target))
      throw Error('invalid campaign geometry');
    for(const [key,ink,,turns] of plates){
      if(typeof key!=='string'||!/^[a-z][a-z0-9-]*$/.test(key)||!['B','O','K'].includes(ink)||
         !Array.isArray(turns)||!turns.every(t=>[0,1,2,3].includes(t))||
         !turns.length||new Set(turns).size!==turns.length)throw Error('invalid campaign ink or turns');
    }
  });
  return first;
}

// A whole chunk shares a plate dictionary. Sixteen frequent names have a
// short code. Poses [0] and [0,2] take one and two bits respectively.
function packBlocks(blocks){
  blocks.sort((a,b)=>Number(a[0][0].slice(3))-Number(b[0][0].slice(3)));
  const counts=new Map(),poses=['0','02'];
  for(const [,,,,plates] of blocks.flat())for(const [key,,,turns] of plates){
    counts.set(key,(counts.get(key)??0)+1);
    const label=turns.join('');
    if(!poses.includes(label))poses.push(label);
  }
  if(counts.size>65536||poses.length>64)throw Error('campaign dictionary overflow');
  const ids=[...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a));
  const keys=new Map(ids.map((id,i)=>[id,i]));
  const idBits=Math.ceil(Math.log2(ids.length)),poseBits=Math.ceil(Math.log2(poses.length));
  const history={},offsets={},data=[];
  let cursor=0;
  function put(value,width){
    for(let j=0;j<width;j++,cursor++)data[cursor>>>3]|=((value>>>j)&1)<<(cursor&7);
  }
  for(const block of blocks){
    offsets[Number(block[0][0].slice(3))]=cursor;
    for(const [id,revision,n,target,plates,...migration] of block){
      if(revision!==1||migration.length)history[Number(id.slice(3))]=[revision,...migration];
      put(n-2,2);
      put(plates.length,3);
      for(const ink of target)put('.BOK'.indexOf(ink),2);
      // Most plates mark only the coloured cells of the target. For sheets
      // with rotated plates or decoys, opt out separately for each mask.
      const cells=[];
      let occupied=0;
      for(let i=0;i<target.length;i++)if(target[i]!=='.'){
        cells.push(1<<i);
        occupied|=1<<i;
      }
      const mixed=plates.some(([,,mask])=>mask&~occupied);
      put(+mixed,1);
      for(const [key,ink,mask,turns] of plates){
        const k=keys.get(key);
        put(k>=16?1:0,1);
        put(k,k<16?4:idBits);
        put('BOK'.indexOf(ink),2);
        const pose=poses.indexOf(turns.join(''));
        put(pose?1:0,1);
        if(pose)put(pose===1?0:1,1);
        if(pose>1)put(pose,poseBits);
        const full=!!(mask&~occupied);
        if(mixed)put(+full,1);
        if(full)put(mask,n*n);
        else for(const cell of cells)put(mask&cell?1:0,1);
      }
    }
  }
  // The decoder reads up to 25 bits from any bit position with one Uint32.
  data.push(0,0,0);
  return {ids:ids.join(' '),idBits,poses:poses.map(p=>Array.from(p,Number)),poseBits,history,offsets,
    data:Buffer.from(data).toString('base64')};
}

export function packOrderModule(code,id,collect){
  if(!orderModule.test(id.replaceAll('\\','/')))return null;
  const file=ts.createSourceFile(id,code,ts.ScriptTarget.Latest,true);
  if(file.parseDiagnostics.length)throw Error('cannot parse campaign source: '+id);
  const declarations=file.statements.flatMap(statement=>ts.isVariableStatement(statement)?[...statement.declarationList.declarations]:[]);
  const arrays=declarations.filter(d=>ts.isIdentifier(d.name)&&
    (d.name.text==='levels'||d.name.text.endsWith('Orders'))&&d.initializer&&ts.isArrayLiteralExpression(d.initializer));
  if(arrays.length!==1)throw Error('expected one campaign array in '+id);
  const array=arrays[0].initializer;
  const items=[...array.elements];
  let packed=[], replacement=[];
  function flush(){
    if(!packed.length)return;
    if(collect){
      const block=collect(packed);
      replacement.push('...decodeBlock('+checkBlock(block)+','+block.length+')');
    }else replacement.push('...decodeOrders('+JSON.stringify(JSON.stringify(packed))+')');
    packed=[];
  }
  for(const node of items){
    if(ts.isObjectLiteralExpression(node))packed.push(packOrder(literal(node)));
    else if(ts.isSpreadElement(node)&&ts.isIdentifier(node.expression)&&arrays[0].name.text==='levels'){
      flush();replacement.push(node.getText(file));
    }else throw Error('unexpected campaign entry in '+id);
  }
  flush();
  if(!replacement.length)throw Error('empty campaign array in '+id);
  let rewritten=code.slice(0,array.getStart(file))+'['+replacement.join(',')+']'+code.slice(array.getEnd());
  // Only regular, literal ranges can be inferred. Preserve irregular literal
  // chapter data unchanged instead of silently replacing authored boundaries.
  if(collect&&arrays[0].name.text==='levels'){
    const init=declarations.find(d=>ts.isIdentifier(d.name)&&d.name.text==='chapterDefinitions')?.initializer;
    if(init&&ts.isAsExpression(init)&&init.getEnd()<array.getStart(file)&&ts.isArrayLiteralExpression(init.expression)){
      const chapters=literal(init.expression),size=chapters[0]?.last;
      if(Number.isSafeInteger(size)&&size>0&&chapters.every((c,i)=>
          typeof c?.id==='string'&&typeof c.title==='string'&&Object.keys(c).length===4&&
          c.first===i*size+1&&c.last===(i+1)*size)){
        const names=chapters.map(({id,title})=>[id,title]);
        const packed=JSON.stringify(names)+'.map(([id,title],i)=>({id,title,first:i*'+size+'+1,last:(i+1)*'+size+'}))';
        rewritten=code.slice(0,init.getStart(file))+packed+rewritten.slice(init.getEnd());
      }
    }
  }
  // Build only: the editable source remains unchanged and dev serves the readable objects.
  const decoder=collect?"decodeBlock":"decodeOrders";
  return {code:"import {"+decoder+"} from './decode-orders.js';\n"+rewritten,map:null};
}

// Four bytes per five printable characters. Exclude quotes, dollar, backtick,
// both slashes, angle brackets and ampersand so a page can be embedded in
// the same JS literal standalone or inside the offline HTML. A final partial
// word is padded with zero bytes, then emitted as n+1 digits for n bytes.
export function encode85(bytes){
  const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!#%()*+,-.:;=?@[]^_{|}~';
  let result='';
  for(let i=0;i<bytes.length;i+=4){
    let word=0,group='';
    for(let j=0;j<4;j++)word=word*256+(bytes[i+j]??0);
    for(let j=0;j<5;j++){
      group=alphabet[word%85]+group;
      word=Math.floor(word/85);
    }
    result+=group.slice(0,bytes.length-i+1);
  }
  return result;
}

const license=readFileSync(new URL('../LICENSE',import.meta.resolve('fflate')),'utf8');
// Index UTF-16 code units, including both halves of a surrogate pair. For a
// larger alphabet, use ordinary UTF-8 instead of narrowing or rejecting text.
function textPage(rows,withWords=false){
  const json=JSON.stringify(rows);
  const chars=[...new Set(json.split(''))];
  let source=json,alphabet='';
  if(chars.length<=256){
    alphabet=chars.join('');
    const index=new Map(chars.map((c,i)=>[c,i]));
    source=new Uint8Array(json.length);
    for(let i=0;i<source.length;i++)source[i]=index.get(json[i]);
  }
  const bytes=deflateRawSync(source,{level:9});
  if(withWords&&alphabet&&alphabet.length<256){
    const words=wordStream(json,source,alphabet);
    const compact=deflateRawSync(words,{level:9});
    if(words[0]&&compact.length+8<bytes.length)return [alphabet,encode85(compact),85,words.length,json.length];
  }
  return [alphabet,encode85(bytes),85,Buffer.byteLength(source)];
}

// Use spare byte codes for recurring words before DEFLATE. A leading
// space is part of the word. The dictionary contains literal indices only,
// never references to other words, and belongs to this one lazy page.
function wordStream(json,source,alphabet){
  const pattern=/ ?[А-Яа-яЁё]+/g,counts=new Map();
  for(const [word] of json.matchAll(pattern)){
    if(word.length>1&&word.length<256)counts.set(word,(counts.get(word)??0)+1);
  }
  const benefit=w=>counts.get(w)*(w.length-1);
  const words=[...counts.keys()].filter(w=>counts.get(w)>2)
    .sort((a,b)=>benefit(b)-benefit(a)).slice(0,256-alphabet.length);
  const codes=new Map(),bytes=[words.length];
  for(const word of words){
    codes.set(word,alphabet.length+codes.size);
    bytes.push(word.length);
    for(const c of word)bytes.push(alphabet.indexOf(c));
  }
  let offset=0;
  for(const {0:word,index} of json.matchAll(pattern)){
    const code=codes.get(word);
    if(code===undefined)continue;
    while(offset<index)bytes.push(source[offset++]);
    bytes.push(code);
    offset=index+word.length;
  }
  while(offset<source.length)bytes.push(source[offset++]);
  return Uint8Array.from(bytes);
}

// Keep the editable job(...) and plate(...) calls in development. In the
// distribution, store only their literal arguments. Decode inside restorations()
// so a fresh campaign never has to inflate the 48 workshop sheets.
function packRestorations(code,id){
  const file=ts.createSourceFile(id,code,ts.ScriptTarget.Latest,true);
  if(file.parseDiagnostics.length)throw Error('cannot parse restoration source');
  const factory=file.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='restorations');
  const declarations=factory?.body?.statements.flatMap(s=>
    ts.isVariableStatement(s)?[...s.declarationList.declarations]:[])??[];
  const array=declarations.find(d=>ts.isIdentifier(d.name)&&d.name.text==='orders')?.initializer;
  if(!array||!ts.isArrayLiteralExpression(array)||!array.elements.length)
    throw Error('expected authored restoration jobs');
  function args(node,name){
    if(!ts.isCallExpression(node)||!ts.isIdentifier(node.expression)||node.expression.text!==name)
      throw Error('expected literal '+name+' call in restoration table');
    return [...node.arguments];
  }
  const values=nodes=>nodes.map(item=>literal(item));
  const rows=array.elements.map(node=>{
    const parts=args(node,'job');
    if(parts.length<7)throw Error('incomplete restoration job');
    return [values(parts.slice(0,6)),parts.slice(6).map(p=>values(args(p,'plate')))];
  });
  const expression='decodeWorkshop('+JSON.stringify(textPage(rows))+')'+
    '.map(([header,plates])=>job(...header,...plates.map(values=>plate(...values))))';
  const rewritten=code.slice(0,array.getStart(file))+expression+code.slice(array.getEnd());
  return {code:"import {decodePage as decodeWorkshop} from './decode-orders.js';\n"+rewritten,map:null};
}

// The map eagerly reads only titles. Descriptions and stops travel together
// in one small page, independent of the number of routes in this edition.
function routePayload(rows){
  const titles=[],data=[];
  for(const row of rows){
    requireShape(row,['title','intro','stops']);
    const {title,intro,stops}=row;
    if(typeof title!=='string'||typeof intro!=='string'||!Array.isArray(stops)||!stops.length)
      throw Error('invalid route');
    for(const stop of stops){
      requireShape(stop,['order','tip','master']);
      if(!Number.isSafeInteger(stop.order)||stop.order<1||typeof stop.tip!=='string'||typeof stop.master!=='boolean')
        throw Error('invalid route stop');
    }
    titles.push(title);
    data.push([intro,stops]);
  }
  return [titles,data];
}

function packWalks(code,id,name){
  const file=ts.createSourceFile(id,code,ts.ScriptTarget.Latest,true);
  if(file.parseDiagnostics.length)throw Error('cannot parse '+name);
  const declarations=file.statements.flatMap(s=>ts.isVariableStatement(s)?[...s.declarationList.declarations]:[]);
  const init=declarations.find(d=>ts.isIdentifier(d.name)&&d.name.text===name)?.initializer;
  const practice=name==='readLessons';
  // Keep the practice factory lazy. The press does not need its tips on startup.
  const array=practice?(init&&ts.isArrowFunction(init)?init.body:null):init;
  if(!array||!ts.isArrayLiteralExpression(array)||!array.elements.length)
    throw Error('expected authored '+name);
  const values=literal(array,true);
  const decoder=practice?'decodePage':'decodeRoutes';
  const [titles,rows]=practice?[null,values]:routePayload(values);
  const args=practice?[textPage(rows)]:[titles,textPage(rows)];
  const expression=decoder+'('+args.map(x=>JSON.stringify(x)).join(',')+')';
  const rewritten=code.slice(0,array.getStart(file))+expression+code.slice(array.getEnd());
  return {code:"import {"+decoder+"} from './decode-orders.js';\n"+rewritten,map:null};
}

// The press has a small, separately authored set of instructions. Keep
// the first series readable without inflating the longer list at startup.
function packBriefs(code,id){
  const file=ts.createSourceFile(id,code,ts.ScriptTarget.Latest,true);
  const list=file.statements.flatMap(s=>ts.isVariableStatement(s)?[...s.declarationList.declarations]:[]);
  const init=list.find(d=>ts.isIdentifier(d.name)&&d.name.text==='prompts')?.initializer;
  if(file.parseDiagnostics.length||!init||!ts.isObjectLiteralExpression(init))throw Error('expected press instructions');
  const early={},later={};
  for(const [key,value] of Object.entries(literal(init))){
    if(!/^IA-\d{4}$/.test(key)||typeof value!=='string')throw Error('invalid press instruction');
    (Number(key.slice(3))<=8?early:later)[key]=value;
  }
  const table='readBriefs('+JSON.stringify(early)+','+JSON.stringify(textPage(later))+')';
  const output=code.slice(0,init.getStart(file))+table+code.slice(init.getEnd());
  return {code:"import {readBriefs} from './decode-orders.js';\n"+output,map:null};
}

export function compactCampaign(){
  return {
    name:'inkfold-compact-campaign',apply:'build',enforce:'pre',
    transform(code,id){
      const path=id.replaceAll('\\','/');
      if(path.endsWith('/src/restoration.ts'))return packRestorations(code,id);
      if(path.endsWith('/src/routes.ts'))return packWalks(code,id,'routes');
      if(path.endsWith('/src/lessons.ts'))return packWalks(code,id,'readLessons');
      if(path.endsWith('/src/guidance.ts'))return packBriefs(code,id);
      // Keep rows in Rollup's module metadata until chunk assembly. The
      // result depends on the included modules, never transform completion order.
      const text=[],blocks=[];
      const result=packOrderModule(code,id,rows=>{
        const block=rows.map(([id,rev,title,brief,note,n,target,plates,...migration])=>{
          text.push([id,title,brief,note,plates.map(p=>p[1])]);
          return [id,rev,n,target,plates.map(([id,,...parts])=>[id,...parts]),...migration];
        });
        blocks.push(block);
        return block;
      });
      if(result)return {...result,meta:{inkfold:{text,blocks}}};
    },
    renderChunk(code,chunk){
      const modules=Object.keys(chunk.modules).map(id=>this.getModuleInfo(id).meta.inkfold).filter(Boolean);
      const text=modules.flatMap(m=>m.text);
      if(!text.length)return;
      text.sort((a,b)=>a[0]===b[0]?0:a[0]<b[0]?-1:1);
      text.forEach(([id],i)=>{
        if(id!=='IA-'+String(i+1).padStart(4,'0'))throw Error('Invalid text index '+id);
      });
      // All geometry passes through the campaign validator before the first
      // press. Text beyond the opening series stays on demand in this chunk.
      const copy=text.map(([,title,brief,note,plates])=>[title,brief,note,...plates]);
      const data={first:copy.slice(0,8),size:256,pages:[]};
      for(let i=data.first.length;i<copy.length;i+=data.size){
        data.pages.push(textPage(copy.slice(i,i+data.size),true));
      }
      const shapes=packBlocks(modules.flatMap(m=>m.blocks));
      return {code:'const __INKFOLD_GEOMETRY__='+JSON.stringify(shapes)+',__INKFOLD_TEXT__='+JSON.stringify(data)+';\n'+code,map:null};
    },
    // Include the upstream MIT notice after minification, also in offline clients.
    generateBundle(_options,bundle){
      for(const file of Object.values(bundle)){
        if(file.type==='chunk')file.code+='\n/*! fflate 0.8.2\n'+license+'\n*/\n';
      }
    }
  };
}
