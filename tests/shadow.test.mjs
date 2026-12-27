import test from 'node:test';
import assert from 'node:assert/strict';
import {acts,createTheatre,scenes,minimum,plan,lights,suggestLamp,SHADOW_KEY} from '../.test-build/shadow.js';

const mem=()=>{
  const data=new Map();
  return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
};
const asString=n=>Array.from({length:25},(_,i)=>Math.floor(n/2**i)%2).join('');
const flip=(s,mask)=>[...s].map((v,i)=>Math.floor(mask/2**i)%2?String(1-Number(v)):v).join('');

test('25 original silhouettes, 125 openings and a gentle first encounter with each rule',()=>{
  const stages=scenes();
  assert.equal(stages.length,125);
  assert.equal(new Set(stages.map(p=>p.start)).size,125);
  assert.equal(new Set(stages.map(p=>p.id)).size,125);
  const seen=new Set();
  for(const [act,pictures] of acts){
    assert.ok(act&&pictures.length===5);
    for(const [name,art,line] of pictures){
      assert.ok(name&&line);
      let a=art.split('/');
      assert.ok(a.length===5&&a.every(s=>/^[.#]{5}$/.test(s)));
      const orbit=new Set();
      for(let i=0;i<4;i++){
        orbit.add(a.join(''));
        orbit.add(a.slice().reverse().join(''));
        a=a.map((_,x)=>a.map(row=>row[x]).reverse().join(''));
      }
      for(const s of orbit){
        assert.ok(!seen.has(s));
        seen.add(s);
      }
    }
  }
  assert.equal(new Set(stages.map(p=>p.target)).size,25);
  assert.equal(new Set(stages.flatMap(p=>[p.start,p.target])).size,150);
  let total=0;
  for(const [i,p] of stages.entries()){
    const count=minimum(p);
    assert.equal(lights(p.target),asString(p.target));
    assert.ok(count>=1&&count<=7);
    if(i%25===0)assert.equal(count,1);
    else assert.ok(count>=minimum(stages[i-1]));
    total+=count;
  }
  assert.equal(total,411);
});

// Each cut-out is an involution. Enumerate every subset without using the
// game's BFS. On each distinct result a hint must lower the true cost by one.
test('all reachable projections, detours and hints for every scene',()=>{
  let boards=0,arcs=0;
  for(const p of scenes()){
    const goal=asString(p.target);
    const cost=new Map();
    for(let subset=0;subset<2**p.masks.length;subset++){
      let board=goal,n=0;
      for(const [i,mask] of p.masks.entries())if(subset&(1<<i)){
        board=flip(board,mask);n++;
      }
      cost.set(board,Math.min(cost.get(board)??Infinity,n));
    }
    assert.equal(cost.size,plan(p).size);
    assert.equal(minimum(p),cost.get(asString(p.start)));
    for(const [board,n] of cost){
      boards++;
      const hint=suggestLamp(p,board);
      if(n===0)assert.equal(hint,null);
      else assert.equal(cost.get(flip(board,p.masks[hint.at])),n-1);
      for(const mask of p.masks){
        const next=flip(board,mask);
        assert.ok(cost.has(next)&&Math.abs(cost.get(next)-n)<=1);
        arcs++;
      }
    }
  }
  assert.equal(boards,14400);
  assert.equal(arcs,108000);
});

test('every suggested path stays recoverable after undo and reload',()=>{
  const local=mem(),tab=mem();
  let theatre=createTheatre(local,tab);
  for(const [i,p] of theatre.puzzles.entries()){
    assert.ok(theatre.select(i));
    const a=theatre.board.join('');
    assert.ok(!theatre.play({at:p.masks.length}));
    assert.ok(!theatre.play({at:-1}));
    assert.ok(!theatre.play({at:1.5}));
    for(let j=0;j<minimum(p);j++){
      const old=theatre.board.join('');
      const hint=theatre.hint();
      assert.ok(theatre.play(hint));
      assert.equal(theatre.board.join(''),flip(old,p.masks[hint.at]));
    }
    assert.equal(theatre.board.join(''),asString(p.target));
    assert.ok(theatre.solved&&!theatre.play({at:0})&&theatre.undo());
    theatre=createTheatre(local,tab);
    assert.equal(theatre.index,i);
    assert.ok(!theatre.solved&&theatre.redo()&&theatre.solved);
    assert.equal(theatre.best(i),minimum(p));
    assert.ok(theatre.reset());
    assert.equal(theatre.board.join(''),a);
  }
  assert.equal(createTheatre(local,mem()).count(),125);
  assert.ok([...local.data.keys(),...tab.data.keys()].every(k=>k.startsWith(SHADOW_KEY)));
});

test('blocked storage and malformed saved performances do not erase valid play',()=>{
  const local=mem(),tab=mem(),key=SHADOW_KEY+scenes()[0].id;
  local.setItem(key,'cc');
  tab.setItem(key+'.draft','1/x');
  const show=createTheatre(local,tab);
  assert.equal(show.best(0),null);
  assert.ok(show.notice&&show.play(show.hint())&&show.solved);
  assert.equal(local.getItem(key),'cc');
  assert.equal(tab.getItem(key+'.draft'),'1/x');
  const denied={getItem(){throw Error()},setItem(){throw Error()}};
  const live=createTheatre(denied,denied);
  assert.ok(live.play(live.hint())&&live.solved&&live.notice);
});
