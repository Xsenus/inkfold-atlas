import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {packOrder,packOrderModule} from '../scripts/pack-orders.mjs';
import {decodeOrders} from '../.test-build/decode-orders.js';
import {levels} from '../.test-build/levels.js';

const source=join(dirname(fileURLToPath(import.meta.url)),'../src');
const authored=new Map(levels.map(level=>[level.id,level]));

test('all 1000 authored orders survive the compact round trip including notes and IDs',()=>{
  assert.equal(levels.length,1000);
  assert.deepEqual(decodeOrders(JSON.stringify(levels.map(packOrder))),levels);
});

test('optional historical plate migration maps survive packing exactly',()=>{
  const history={...levels[0],revision:2,replayMigrations:[{fromRevision:1,plateIds:{legacy:'stamp'}}]};
  assert.deepEqual(decodeOrders(JSON.stringify([packOrder(history)])),[history]);
});

test('the actual build rewrite covers every authored ID and decodes precisely',()=>{
  const seen=new Set();
  let modules=0;
  for(const name of readdirSync(source)){
    if(name!=='levels.ts'&&!/^orders-[a-z0-9-]+\.ts$/.test(name))continue;
    modules++;
    const id=join(source,name);
    const rewritten=packOrderModule(readFileSync(id,'utf8'),id);
    assert.ok(rewritten,name);
    const tree=ts.createSourceFile(id,rewritten.code,ts.ScriptTarget.Latest,true);
    assert.equal(tree.parseDiagnostics.length,0);
    assert.equal(tree.statements.filter(s=>ts.isImportDeclaration(s)&&s.moduleSpecifier.text==='./decode-orders.js').length,1);
    let decoded=0;
    function visit(node){
      if(ts.isCallExpression(node)&&node.expression.getText(tree)==='decodeOrders'){
        assert.equal(node.arguments.length,1);
        assert.ok(ts.isStringLiteral(node.arguments[0]));
        for(const order of decodeOrders(node.arguments[0].text)){
          assert.ok(authored.has(order.id));
          assert.ok(!seen.has(order.id),order.id);
          assert.deepEqual(order,authored.get(order.id));
          seen.add(order.id);decoded++;
        }
      }
      ts.forEachChild(node,visit);
    }
    visit(tree);
    assert.ok(decoded>0,name);
  }
  assert.equal(seen.size,1000);
  assert.ok(modules>30);
});

test('high bit of the largest legal mask does not reverse orientation',()=>{
  const order={id:'IA-0001',revision:1,title:'Тест',brief:'',note:'',target:['B....','.....','.....','.....','....B'],
    plates:[{id:'dots',title:'Метки',ink:'B',mask:['#....','.....','.....','.....','....#'],turns:[3,1,0]}]};
  const compact=packOrder(order);
  assert.equal(compact[7][0][3],1+(1<<24));
  assert.deepEqual(decodeOrders(JSON.stringify([compact])),[order]);
});

test('unsupported source expressions or additional fields fail rather than discard authored content',()=>{
  assert.equal(packOrderModule('unrelated();','/workspace/src/main.ts'),null);
  const id='/workspace/src/orders-fixture.ts';
  assert.throws(()=>packOrderModule('export const readOrders=[makeFixture()]',id),/unexpected campaign entry/);
  assert.throws(()=>packOrderModule('export const readOrders=[{...external}]',id),/not an authored literal/);
  assert.throws(()=>packOrderModule('export const readOrders=[{id:"x",id:"y"}]',id),/duplicate campaign property/);
  assert.throws(()=>packOrder({...levels[0],futureField:'red'}),/unexpected campaign data fields/);
  assert.throws(()=>packOrder({...levels[0],plates:[{...levels[0].plates[0],mask:['x!']}]}),/invalid campaign mask/);
});

test('overflowing authored numbers fail before JSON serialization',()=>{
  const id='/workspace/src/orders-fixture.ts';
  const fixture=JSON.stringify(levels[0]);
  const source=value=>'export const readOrders=['+fixture.replace('"revision":1','"revision":'+value)+']';
  assert.throws(()=>packOrderModule(source('1e309'),id),/campaign numeric literal must be finite/);
  // Signed numbers are not part of the restricted literal grammar; they must still fail closed.
  assert.throws(()=>packOrderModule(source('-1e309'),id),/not an authored literal|must be finite/);
  const rewritten=packOrderModule(source('1e1'),id);
  assert.match(rewritten.code,/\\"IA-0001\\",10,/);
});
