import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {levels} from '../.test-build/levels.js';
import {
  archiveDraft,confirmHeldDraft,fresh,listHeldDrafts,loadSession,openHeldDrafts,
  SLOTS,writeSession,
} from '../.test-build/save.js';

const orders=JSON.parse(readFileSync(new URL('../docs/campaign-manifest.json',import.meta.url),'utf8'));
const [first,second,third]=orders;
function memory(){
  const slots=new Map();
  return {
    getItem:key=>slots.get(key)??null,
    setItem:(key,value)=>slots.set(key,value),
    snapshot:()=>SLOTS.map(k=>slots.get(k)),
  };
}

test('the full album survives a switch, reload, restore and undo on the last order',()=>{
  const store=memory(),s=fresh(levels),last=orders.at(-1);
  s.album=Object.fromEntries(orders.map(({id,verifiedRecipe})=>[id,verifiedRecipe]));
  s.levelId=last.id;
  s.moves=structuredClone(last.verifiedRecipe.slice(0,-1));
  assert.ok(s.moves.length>0);
  assert.equal(writeSession(store,levels,s).primary,'confirmed');
  const old=s.held,original=structuredClone(s.moves);
  assert.equal(archiveDraft(levels,s,first.id),true);
  assert.notEqual(s.held,old);
  assert.equal(old.length,0);
  s.moves[0].turn=(s.moves[0].turn+1)%4;
  s.levelId=first.id;
  s.moves=s.album[first.id];
  assert.equal(writeSession(store,levels,s).primary,'confirmed');
  const loaded=loadSession(store,levels);
  assert.equal(loaded.warning,'');
  assert.deepEqual(loaded.s.album,s.album);
  const panel=openHeldDrafts(store,levels,loaded.s);
  assert.equal(panel.status,'ready');
  assert.deepEqual(panel.choices,[{index:0,id:last.id,moves:original}]);
  const applied=confirmHeldDraft(store,levels,loaded.s,panel,0);
  assert.equal(applied.status,'restored');
  assert.deepEqual(applied.s.moves,original);
  applied.s.moves=applied.s.moves.slice(0,-1);
  assert.equal(writeSession(store,levels,applied.s).primary,'confirmed');
  const again=loadSession(store,levels).s;
  assert.deepEqual(again.moves,original.slice(0,-1));
  assert.deepEqual(again.album,s.album);
  assert.deepEqual(again.held,[]);
});

test('switching orders deduplicates exact drafts while retaining unknown fields and alternate moves',()=>{
  const s=fresh(levels);
  s.levelId=second.id;s.moves=second.verifiedRecipe.slice(0,1);
  const future={kind:'current',id:second.id,value:{revision:second.revision,moves:s.moves,extension:true}};
  s.held=[future];
  assert.ok(archiveDraft(levels,s,third.id));
  const previous=s.held;
  s.moves=s.moves.map(({id,turn})=>({turn,id}));
  assert.ok(archiveDraft(levels,s,third.id));
  assert.equal(s.held,previous);
  s.moves=second.verifiedRecipe.slice(1);
  assert.ok(archiveDraft(levels,s,third.id));
  assert.equal(s.held.length,3);
  assert.equal(s.held[0],future);
  s.levelId=third.id;s.moves=[];
  assert.deepEqual(listHeldDrafts(levels,s).map(d=>d.moves),
    [second.verifiedRecipe.slice(0,1),second.verifiedRecipe.slice(1)]);
});

test('invalid, complete or oversized drafts cannot change the workspace or archive',()=>{
  const s=fresh(levels);
  s.levelId=second.id;
  for(const moves of [[],second.verifiedRecipe,[{id:'missing',turn:0}],[{...second.verifiedRecipe[0],extra:true}]]){
    s.moves=moves;
    const snapshot=structuredClone(s);
    assert.equal(archiveDraft(levels,s,third.id),false);
    assert.deepEqual(s,snapshot);
  }
  const store=memory(),sizeProbe=memory();
  s.moves=second.verifiedRecipe.slice(0,1);
  const filler={kind:'raw',id:s.levelId,value:''};
  s.held=[filler];
  assert.equal(writeSession(sizeProbe,levels,{...s}).primary,'confirmed');
  filler.value='x'.repeat(450000-sizeProbe.getItem(SLOTS[0]).length);
  assert.equal(writeSession(store,levels,s).primary,'confirmed');
  const snapshot=structuredClone(s);
  assert.equal(archiveDraft(levels,s,third.id),false);
  assert.deepEqual(s,snapshot);
  assert.deepEqual(loadSession(store,levels).s,snapshot);
});

test('a second valid win cannot make the same tab stale when browsing drafts',()=>{
  const store=memory(),s=loadSession(store,levels).s,fourth=orders[3];
  s.levelId=fourth.id;
  s.album[fourth.id]=fourth.verifiedRecipe;
  const original=structuredClone(fourth.verifiedRecipe),alternate=[...original].reverse();
  for(const moves of [original,original.slice(0,1),[],alternate.slice(0,1)]){
    s.moves=moves;
    assert.equal(writeSession(store,levels,s).primary,'confirmed');
  }
  s.moves=alternate;
  const denied={getItem:store.getItem,setItem(){throw Error('quota');}};
  assert.equal(writeSession(denied,levels,s).primary,'unchanged');
  assert.deepEqual(s.held,[]);
  assert.equal(writeSession(store,levels,s).primary,'confirmed');
  assert.deepEqual(s.held,[{kind:'album',id:fourth.id,value:{revision:fourth.revision,moves:alternate}}]);
  assert.deepEqual(loadSession(store,levels).s,s);
  assert.equal(openHeldDrafts(store,levels,s,'historical').status,'empty');
  assert.equal(openHeldDrafts(store,levels,s).status,'empty');
  s.levelId=orders[4].id;s.moves=[];
  assert.equal(writeSession(store,levels,s).primary,'confirmed');
  const loaded=loadSession(store,levels);
  assert.equal(loaded.warning,'');
  assert.deepEqual(loaded.s,s);
  const other=loaded.s;
  other.patterns=!other.patterns;
  assert.equal(writeSession(store,levels,other).primary,'confirmed');
  assert.equal(openHeldDrafts(store,levels,s,'historical').status,'stale');
});

test('matching slot proofs replay once per operation, changed levels or recipes always revalidate',()=>{
  const store=memory(),catalog=structuredClone(levels.slice(0,2)),s=fresh(catalog);
  const level=catalog[1],plate=level.plates[0],mask=plate.mask;
  let reads=0;
  Object.defineProperty(plate,'mask',{get(){reads++;return mask;}});
  s.album[level.id]=structuredClone(second.verifiedRecipe);
  for(const muted of [true,false]){
    s.muted=muted;
    assert.equal(writeSession(store,catalog,s).primary,'confirmed');
  }
  assert.notEqual(...store.snapshot());
  reads=0;
  const restored=loadSession(store,catalog).s;
  assert.equal(reads,1);
  reads=0;
  restored.patterns=false;
  assert.equal(writeSession(store,catalog,restored).primary,'confirmed');
  assert.equal(reads,1);
  const snapshot=store.snapshot();
  restored.album[level.id].reverse();
  assert.equal(writeSession(store,catalog,restored).primary,'unchanged');
  assert.deepEqual(store.snapshot(),snapshot);
  restored.album[level.id].reverse();
  level.target[1]='OBO';
  assert.equal(writeSession(store,catalog,restored).primary,'unchanged');
  assert.deepEqual(store.snapshot(),snapshot);
  const changed=loadSession(store,catalog).s;
  assert.equal(changed.album[level.id],undefined);
  assert.deepEqual(changed.held[0].value.moves,second.verifiedRecipe);
});
