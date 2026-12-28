import test from 'node:test';
import assert from 'node:assert/strict';
import {makeCampaign} from '../.test-build/campaign.js';
import {won} from '../.test-build/core.js';
import {guide,minimumLayers} from '../.test-build/guidance.js';
import {catalog,levels} from '../.test-build/levels.js';
import {createMastery,MASTERY_KEY} from '../.test-build/mastery.js';
import {fresh,loadSession,SLOTS,writeSession} from '../.test-build/save.js';

function memory(){
  const data=new Map();
  return {data,reads:0,writes:0,
    getItem(k){this.reads++;return data.get(k)??null;},
    setItem(k,v){this.writes++;data.set(k,v);}};
}
const order=n=>levels[n-1];
const move=(id,turn=0)=>({id,turn});
const short=[move('whole',2)],long=[move('part-a'),move('part-b',1)];
const stamp=[move('tag'),move('mark')];
const open=storage=>createMastery(catalog,fresh(levels),storage);

test('only the 691 optional minima earn permanent marks, without touching either save slot',()=>{
  const storage=memory(),game=open(storage);
  assert.equal(storage.reads,1);
  assert.equal(storage.writes,0);
  const optional=[];
  for(const l of levels){
    const moves=[];
    while(!won(l,moves)){
      const step=guide(l,moves,true);
      assert.ok(step?.move,l.id);
      moves.push(step.move);
    }
    const challenge=minimumLayers(l)<l.plates.length;
    game.earn(l,moves);
    assert.equal(game.has(l),challenge,l.id);
    if(challenge)optional.push(l);
  }
  assert.equal(optional.length,691);
  assert.equal(game.count(),691);
  assert.equal(storage.writes,692); // one marker and one proof per optional challenge
  assert.ok([...storage.data.keys()].every(k=>k.startsWith(SLOTS[0]+'.mastery.v1')));
  const restored=open(storage),reads=storage.reads;
  for(const l of optional)assert.ok(restored.has(l),l.id);
  assert.equal(restored.count(),691);
  assert.equal(restored.notice,'');
  assert.equal(storage.reads,reads);
  assert.equal(storage.writes,692);
});

test('a shorter replay survives undo while the first win remains the album receipt',()=>{
  const storage=memory(),s=loadSession(storage,levels).s,l=order(248);
  assert.ok(won(l,long)&&won(l,short));
  s.levelId=l.id;s.moves=long;s.album[l.id]=long;
  assert.equal(writeSession(storage,levels,s).primary,'confirmed');
  const game=createMastery(catalog,s,storage);
  assert.equal(game.count(),0);
  s.moves=short;
  const before=SLOTS.map(k=>storage.data.get(k));
  game.earn(l,s.moves);
  assert.deepEqual(SLOTS.map(k=>storage.data.get(k)),before);
  assert.deepEqual(s.album[l.id],long);
  assert.equal(writeSession(storage,levels,s).primary,'confirmed');
  s.moves=[];
  assert.equal(writeSession(storage,levels,s).primary,'confirmed');
  const loaded=loadSession(storage,levels).s;
  assert.deepEqual(loaded.album[l.id],long);
  assert.deepEqual(loaded.moves,[]);
  assert.ok(createMastery(catalog,loaded,storage).has(l));
  assert.ok(open(storage).has(l));
});

test('existing album, active win and compatible alternative proofs count without writes',()=>{
  const storage=memory(),s=fresh(levels),l=order(115);
  s.album[order(11).id]=stamp;
  s.levelId=order(248).id;s.moves=short;
  const moves=['field','combined','cap','serial'].map(id=>move(id));
  s.held=[{kind:'album',id:l.id,value:{revision:l.revision+1,moves}}];
  const initial=structuredClone(s),game=createMastery(catalog,s,storage);
  assert.equal(game.count(),2);
  assert.deepEqual(s,initial);
  s.held.push({kind:'album',id:l.id,value:{revision:l.revision,moves}});
  game.refresh();
  assert.equal(game.count(),3);
  assert.equal(storage.writes,0);
});

test('malformed, impossible, nonminimal and revision-mismatched records are preserved but never trusted',()=>{
  const l=order(248),storage=memory();
  open(storage).earn(l,short);
  const k=[...storage.data.keys()].find(k=>k!==MASTERY_KEY);
  for(const raw of ['!','x'.repeat(1025),'null','{}','[]',JSON.stringify(long),JSON.stringify([move('whole',1)]),
    JSON.stringify([move('missing')]),JSON.stringify([{...short[0],unknown:true}])]){
    storage.data.set(k,raw);
    const game=open(storage);
    assert.equal(game.count(),0);
    assert.ok(game.notice);
    const attempts=storage.writes;
    game.earn(l,short);
    assert.equal(storage.writes,attempts);
    assert.equal(storage.data.get(k),raw);
  }
  storage.data.set(k,JSON.stringify(short));
  const revised=levels.map(x=>x===l?{...x,revision:l.revision+1}:x);
  const changed=makeCampaign(catalog.chapters.map(c=>c.definition),revised);
  assert.equal(createMastery(changed,fresh(revised),storage).count(),0);
  storage.data.set(MASTERY_KEY,'{"schema":2}');
  const before=new Map(storage.data),future=open(storage);
  future.earn(order(11),stamp);
  assert.ok(future.has(order(11)));
  assert.ok(future.notice);
  assert.deepEqual(storage.data,before);
});

test('independent tabs keep separate victories and never overwrite a changed proof',()=>{
  const storage=memory(),a=open(storage),b=open(storage);
  a.earn(order(248),short);
  b.earn(order(11),stamp);
  a.refresh();b.refresh();
  assert.equal(a.count(),2);
  assert.equal(b.count(),2);
  assert.equal(open(storage).count(),2);
  const writes=storage.writes;
  a.earn(order(11),stamp);
  assert.equal(storage.writes,writes);
  const race=memory(),c=open(race);
  let key;
  const read=race.getItem.bind(race);
  race.getItem=k=>{
    const old=read(k);
    if(k!==MASTERY_KEY&&!key){key=k;race.data.set(k,'future data');}
    return old;
  };
  c.earn(order(11),stamp);
  assert.equal(race.data.get(key),'future data');
  assert.ok(c.notice);
});

test('quota denial, silent refusal and lost acknowledgements keep play available',()=>{
  for(const mode of ['read','quota','silent','after']){
    const storage=memory(),write=storage.setItem.bind(storage);
    if(mode==='read')storage.getItem=()=>{throw Error('denied');};
    storage.setItem=(k,v)=>{
      if(mode==='silent')return;
      if(mode==='quota')throw Error('quota');
      write(k,v);
      if(mode==='after')throw Error('lost acknowledgement');
    };
    const game=open(storage);
    game.earn(order(248),short);
    assert.ok(game.has(order(248)));
    assert.equal(Boolean(game.notice),mode!=='after');
    assert.equal(open(storage).has(order(248)),mode==='after');
  }
});

test('a synthetic stamp catalog has no optional goals or per-order reads on startup',()=>{
  const storage=memory(),synthetic=levels.map(({id})=>({...order(1),id}));
  const campaign=makeCampaign(catalog.chapters.map(c=>c.definition),synthetic);
  const s=fresh(synthetic);
  for(const l of synthetic)s.album[l.id]=[move('stamp')];
  const game=createMastery(campaign,s,storage);
  for(const l of synthetic)game.earn(l,s.album[l.id]);
  assert.equal(game.count(),0);
  assert.equal(storage.reads,1);
  assert.equal(storage.writes,0);
});

test('a pre-upgrade short win survives switching away and reloading without a mastery write',()=>{
  const storage=memory(),l=order(248);
  const record=moves=>({revision:l.revision,moves});
  storage.data.set(SLOTS[0],JSON.stringify({schema:2,data:{levelId:l.id,current:record(short),
    album:{[l.id]:record(long)},held:[],muted:true,patterns:true}}));
  const {s}=loadSession(storage,levels);
  const game=createMastery(catalog,s,storage);
  assert.equal(game.count(),1);
  assert.equal(storage.writes,0);
  s.levelId=order(1).id;s.moves=[];
  assert.equal(writeSession(storage,levels,s).primary,'confirmed');
  assert.equal(storage.data.has(MASTERY_KEY),false);
  const restored=loadSession(storage,levels).s;
  assert.deepEqual(restored.album[l.id],long);
  assert.equal(restored.levelId,order(1).id);
  assert.ok(createMastery(catalog,restored,storage).has(l));
});
