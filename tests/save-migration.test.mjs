import test from 'node:test';
import assert from 'node:assert/strict';
import {levels} from '../.test-build/levels.js';
import {validate} from '../.test-build/core.js';
import {solve} from '../.test-build/solver.js';
import {fresh,loadSession,saveSession,SLOTS} from '../.test-build/save.js';
const oldProofs=Object.fromEntries(levels.map(l=>[l.id,solve(l).solution]));
const current=levels[0].id;
const fixture=(ids=Object.keys(oldProofs),active=current)=>JSON.stringify({
  schema:1,data:{levelId:active,moves:oldProofs[active],muted:false,patterns:false,
    album:Object.fromEntries(ids.map(id=>[id,oldProofs[id]]))}
});
const rename=(migration=false)=>[{...levels[0],revision:2,plates:[{...levels[0].plates[0],id:'new-stamp'}],
  replayMigrations:migration?[{fromRevision:1,plateIds:{stamp:'new-stamp'}}]:undefined},...levels.slice(1)];
function memory(primary,backup){
  const map=new Map([[SLOTS[0],primary??null],[SLOTS[1],backup??null]]);
  return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
}
test('revision-aware explicit alias migrates v1 current and album, then v2 reload proves the new stamp',()=>{
  const st=memory(fixture()), newLevels=rename(true);validate(newLevels[0]);
  const rec=loadSession(st,newLevels);
  assert.equal(rec.warning,'');
  assert.deepEqual(rec.s.moves,[{id:'new-stamp',turn:0}]);
  assert.deepEqual(rec.s.album[current],rec.s.moves);
  assert.equal(Object.keys(rec.s.album).length,5);
  assert.ok(saveSession(st,newLevels,rec.s));
  const disk=JSON.parse(st.getItem(SLOTS[0]));
  assert.equal(disk.schema,2);assert.equal(disk.data.album[current].revision,2);
  assert.deepEqual(loadSession(st,newLevels).s,rec.s);
});
test('unrecognized old plate isolates one record, keeps remaining four wins and original moves after writes',()=>{
  const st=memory(fixture()), newLevels=rename();
  const rec=loadSession(st,newLevels);
  assert.equal(rec.writable,true);
  assert.match(rec.warning,/сохранены отдельно/);
  assert.equal(rec.s.levelId,current);assert.deepEqual(rec.s.moves,[]);
  assert.equal(Object.keys(rec.s.album).length,4);
  assert.equal(rec.s.album[current],undefined);
  assert.deepEqual(rec.s.held.map(x=>[x.kind,x.id,x.value.moves]),[
    ['album',current,oldProofs[current]],['current',current,oldProofs[current]]]);
  rec.s.muted=true;
  assert.ok(saveSession(st,newLevels,rec.s));assert.ok(saveSession(st,newLevels,rec.s));
  assert.deepEqual(loadSession(st,newLevels).s,rec.s);
  const later=loadSession(st,rename(true));
  assert.deepEqual(later.s.album[current],[{id:'new-stamp',turn:0}]);
  assert.equal(Object.keys(later.s.album).length,5);
});
test('declared alias alone is not proof: changed target refuses old completed recipe',()=>{
  const newLevels=rename(true);
  newLevels[0]={...newLevels[0],target:['.B','..']};
  const rec=loadSession(memory(fixture()),newLevels);
  assert.equal(rec.s.album[current],undefined);
  assert.equal(Object.keys(rec.s.album).length,4);
  assert.match(rec.warning,/неподтверждённые/);
});
test('partial v2 primary salvages valid independent proofs from backup, retaining damaged raw record',()=>{
  const st=memory(), s=fresh(levels);
  s.album={...oldProofs};assert.ok(saveSession(st,levels,s));assert.ok(saveSession(st,levels,s));
  const latest=JSON.parse(st.getItem(SLOTS[0]));latest.data.album[current].moves=[{id:'removed',turn:0}];
  latest.data.muted=false;st.setItem(SLOTS[0],JSON.stringify(latest));
  const recovered=loadSession(st,levels);
  assert.equal(recovered.writable,true);
  assert.equal(recovered.s.muted,false);
  assert.deepEqual(recovered.s.album,oldProofs);
  assert.deepEqual(recovered.s.held[0].value.moves,[{id:'removed',turn:0}]);
  assert.ok(saveSession(st,levels,recovered.s));assert.deepEqual(loadSession(st,levels).s,recovered.s);
});
test('newer slot is not overwritten via alternate valid slot or direct save',()=>{
  const next=JSON.stringify({schema:3,data:{}});
  const st=memory(next,fixture());
  const rec=loadSession(st,levels);
  assert.equal(rec.writable,false);
  assert.equal(Object.keys(rec.s.album).length,5);assert.match(rec.warning,/Перезапись отключена/);
  assert.equal(saveSession(st,levels,rec.s),false);
  assert.equal(st.getItem(SLOTS[0]),next);
});
test('invalid level migration mappings are rejected at catalog validation',()=>{
  const l=rename(true)[0];
  for(const invalid of [{fromRevision:2,plateIds:{stamp:'new-stamp'}},{fromRevision:1,plateIds:{stamp:'absent'}}])
    assert.throws(()=>validate({...l,replayMigrations:[invalid]}),/migration/);
});
test('corrupt archival entry and recognizable good proofs coexist without losing original data',()=>{
  const st=memory(), session=fresh(levels);session.album={...oldProofs};
  assert.ok(saveSession(st,levels,session));
  const disk=JSON.parse(st.getItem(SLOTS[0]));
  disk.data.held=[42];disk.data.album.unknown='recognizable raw field';
  st.setItem(SLOTS[0],JSON.stringify(disk));
  const rec=loadSession(st,levels);
  assert.equal(rec.writable,true);assert.deepEqual(rec.s.album,oldProofs);
  assert.deepEqual(rec.s.held.map(h=>h.value),[
    {field:'album entry',value:{id:'unknown',value:'recognizable raw field'}},
    {field:'held entry',value:42}
  ]);
  assert.ok(saveSession(st,levels,rec.s));assert.deepEqual(loadSession(st,levels).s,rec.s);
});
