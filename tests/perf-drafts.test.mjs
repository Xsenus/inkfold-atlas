import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {replay,unfinished,won} from '../.test-build/core.js';
import {levels} from '../.test-build/levels.js';
import {confirmHeldDraft,listHeldDrafts,loadSession,makeDraftOffer,openHeldDrafts,SLOTS} from '../.test-build/save.js';

const rows=JSON.parse(readFileSync(new URL('../docs/campaign-manifest.json',import.meta.url),'utf8'));
const record=(l,moves)=>({revision:l.revision,moves});
const draft=(l,moves)=>({kind:'current',id:l.id,value:record(l,moves)});
const [first,second,,fourth]=levels;
const one=rows[1].verifiedRecipe.slice(0,1),another=rows[3].verifiedRecipe.slice(0,1);

test('every campaign prefix agrees with independent replay and comparison, including reversed recipes',()=>{
  for(const [i,l] of levels.entries()){
    const path=rows[i].verifiedRecipe;
    for(const full of [path,path.slice().reverse()]){
      let solved=false;
      for(let n=0;n<=full.length;n++){
        const moves=full.slice(0,n);
        const exact=replay(l,moves).join('')===l.target.join('');
        assert.equal(won(l,moves),exact,l.id);
        solved||=exact;
        assert.equal(unfinished(l,moves),n>0&&!solved,l.id);
      }
    }
  }
});

test('a layer covering an earlier victory never reopens it as a draft',()=>{
  const overlay={...first.plates[0],id:'overlay',ink:'O'};
  const l={...first,plates:[first.plates[0],overlay]};
  const stamp=rows[0].verifiedRecipe[0],top={id:'overlay',turn:0};
  assert.equal(won(l,[stamp,top]),false);
  assert.equal(unfinished(l,[stamp,top]),false);
  for(const path of [[top,top],[{...top,turn:1}],[{id:'missing',turn:0}]]){
    assert.throws(()=>unfinished(l,path),/illegal move/);
  }
  assert.deepEqual(listHeldDrafts([l],{levelId:l.id,moves:[],held:[draft(l,[stamp,top]),draft(l,[top,top])]}),[]);
});

test('draft availability stops after two distinct transcripts, while the list stays complete and independent',()=>{
  const alias=draft(second,one.map(({id,turn})=>({turn,id})));
  const held=[draft(second,one),alias,draft(second,[]),draft(fourth,another)];
  let tailReads=0;
  const last=draft(fourth,rows[3].verifiedRecipe.slice(1));
  Object.defineProperty(held,4,{get(){tailReads++;return last;}});
  const s={levelId:second.id,moves:one,held};
  assert.equal(makeDraftOffer(levels,s)(s),true);
  assert.equal(tailReads,0);
  const choices=listHeldDrafts(levels,s);
  assert.deepEqual(choices.map(c=>c.index),[3,4]);
  choices[0].moves[0].turn=3;
  assert.equal(held[3].value.moves[0].turn,0);
});

test('historical opening inspects both receipts once, confirmation rechecks the catalog and ignores edited choices',()=>{
  const catalog=levels.slice(0,4);
  let reads=0;
  catalog[0]={...first,get revision(){reads++;return first.revision;}};
  catalog[1]=structuredClone(second);
  const album={[first.id]:record(first,rows[0].verifiedRecipe)};
  const slot=held=>JSON.stringify({schema:2,data:{levelId:fourth.id,current:record(fourth,[]),album,muted:true,patterns:true,held}});
  const bytes=[slot([]),slot([draft(second,one),draft(second,one.map(({turn,id})=>({turn,id})))])];
  const store={getItem:k=>bytes[SLOTS.indexOf(k)],setItem(k,v){bytes[SLOTS.indexOf(k)]=v;}};
  const {s}=loadSession(store,catalog);
  reads=0;
  const panel=openHeldDrafts(store,catalog,s,'historical');
  assert.equal(panel.status,'ready');
  assert.equal(reads,2);
  const before=bytes.slice();
  panel.choices.push({...panel.choices[0],index:1});
  assert.equal(confirmHeldDraft(store,catalog,s,panel,1).status,'missing');
  panel.choices[0].moves[0].turn=3;
  const p=catalog[1].plates.find(p=>p.id===one[0].id);
  p.turns=[];
  assert.equal(confirmHeldDraft(store,catalog,s,panel,0).status,'missing');
  assert.deepEqual(bytes,before);
  p.turns=[0];
  const result=confirmHeldDraft(store,catalog,s,panel,0);
  assert.equal(result.status,'restored');
  assert.deepEqual(result.s.moves,one);
  assert.equal(bytes[1],before[1]);
});
