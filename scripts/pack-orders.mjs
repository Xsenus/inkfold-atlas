import ts from 'typescript';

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

function literal(node){
  if(ts.isStringLiteralLike(node))return node.text;
  if(ts.isNumericLiteral(node)){
    const value=Number(node.text);
    if(!Number.isFinite(value))throw Error('campaign numeric literal must be finite: '+node.getText());
    return value;
  }
  if(ts.isArrayLiteralExpression(node))return node.elements.map(literal);
  if(ts.isObjectLiteralExpression(node)){
    const value=Object.create(null);
    for(const property of node.properties){
      if(!ts.isPropertyAssignment(property)||
         !(ts.isIdentifier(property.name)||ts.isStringLiteral(property.name)))throw Error('campaign property is not an authored literal');
      const key=property.name.text;
      if(Object.hasOwn(value,key))throw Error('duplicate campaign property: '+key);
      value[key]=literal(property.initializer);
    }
    return value;
  }
  throw Error('campaign expression is not an authored literal');
}

export function packOrderModule(code,id){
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
    replacement.push('...decodeOrders('+JSON.stringify(JSON.stringify(packed))+')');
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
  const rewritten=code.slice(0,array.getStart(file))+'['+replacement.join(',')+']'+code.slice(array.getEnd());
  // Build only: the editable source remains unchanged and dev serves the readable objects.
  return {code:"import {decodeOrders} from './decode-orders.js';\n"+rewritten,map:null};
}

export function compactCampaign(){
  return {name:'inkfold-compact-campaign',apply:'build',enforce:'pre',transform:packOrderModule};
}
