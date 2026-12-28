import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../.test-build/levels.js';
import {CLOCK_KEY,createClockBook,makeClocks,distances,stepClock,clockHint,impression,wheels} from '../.test-build/clockwork.js';

function memory(){
  const data=new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),data};
}

// Work in the coordinates of the final sheet, sampling the top visible ink
// backwards. No production replay, rotation, search or colour masks here.
function reference(p,pos){
  const n=p.level.target.length;
  const stack=p.layers.map(id=>p.level.plates.find(v=>v.id===id));
  let j=Number(p.section>0);
  const sheet=p.section?+pos[0]:0;
  const angles=stack.map(v=>sheet+v.turns[v.turns.length===1?0:+pos[j++]]);
  return Array.from({length:n*n},(_,i)=>{
    for(let k=stack.length-1;k>=0;k--){
      let x=i%n,y=Math.floor(i/n);
      for(let r=0;r<angles[k];r++)[x,y]=[y,n-1-x];
      if(stack[k].mask[y][x]==='#')return stack[k].ink;
    }
    return '.';
  }).join('');
}
function move(p,key,i){
  const digits=[...key].map(Number);
  digits[i]=(digits[i]+1)%p.sizes[i];
  if(p.section===2&&i+1<digits.length)digits[i+1]=digits[i+1]?digits[i+1]-1:p.sizes[i+1]-1;
  return digits.join('');
}
function shortest(p,s,wins){
  const queue=[s],steps=new Map([[s,0]]);
  for(const current of queue){
    const cost=steps.get(current);
    if(wins.has(current))return cost;
    for(let i=0;i<p.sizes.length;i++){
      const next=move(p,current,i);
      if(!steps.has(next)){queue.push(next);steps.set(next,cost+1)}
    }
  }
  throw Error('No solution for '+p.id);
}

test('every dial, printed cell and hint from every reachable clock position',()=>{
  const all=makeClocks(catalog);
  assert.equal(new Set(all.map(p=>p.order)).size,86);
  let states=0,minimum=0,edges=0,alternatives=0;
  for(const p of all){
    assert.equal(p.level,catalog.orders[p.order-1].level);
    assert.equal(wheels(p).length,p.sizes.length);
    const keys=[''];
    for(const n of p.sizes){
      const layer=keys.splice(0);
      for(const key of layer)for(let i=0;i<n;i++)keys.push(key+i);
    }
    const wins=new Set(keys.filter(s=>reference(p,s)===p.level.target.join('')));
    assert.ok(wins.size&&!wins.has(p.start)&&keys.includes(p.start),p.id);
    if(wins.size>1)alternatives++;
    assert.equal(shortest(p,p.start,wins),p.minimum,p.id);
    minimum+=p.minimum;
    for(const key of keys){
      states++;
      assert.equal(impression(p,[...key].map(Number)).join(''),reference(p,key),p.id);
      for(let i=0;i<p.sizes.length;i++){
        const forward=stepClock(p,key,i);
        assert.equal(forward,move(p,key,i));
        assert.equal(stepClock(p,forward,i,-1),key);
        edges++;
      }
      const best=shortest(p,key,wins);
      assert.equal(distances(p).get(key),best,p.id);
      let cursor=key;
      for(let i=0;i<best;i++){
        const hint=clockHint(p,cursor);
        assert.ok(hint);
        cursor=move(p,cursor,hint.at);
      }
      assert.ok(wins.has(cursor));
      assert.equal(clockHint(p,cursor),null);
    }
  }
  assert.deepEqual([states,minimum,edges,alternatives],[1916,341,6124,20]);
});

test('complete, rewind, reload, redo and restart every clock without touching orders',()=>{
  const local=memory(),tab=memory();
  let g=createClockBook(catalog,local,tab);
  for(let i=0;i<g.puzzles.length;i++){
    assert.ok(g.select(i));
    assert.ok(!g.solved);
    assert.ok(!g.play({at:-1})&&!g.play({at:g.puzzle.sizes.length}));
    const goal=g.puzzle.minimum;
    for(let j=0;j<goal;j++)assert.ok(g.play(g.hint()));
    assert.ok(g.solved&&!g.play({at:0}));
    assert.equal(g.best(i),goal);
    assert.ok(g.undo());
    g=createClockBook(catalog,local,tab);
    assert.equal(g.index,i);
    assert.equal(g.moves,goal-1);
    assert.ok(!g.solved&&g.redo()&&g.solved);
    assert.ok(g.reset());
    assert.equal(g.moves,0);
    assert.equal(g.best(i),goal);
  }
  assert.equal(createClockBook(catalog,local,memory()).count(),86);
  for(const key of [...local.data.keys(),...tab.data.keys()])assert.ok(key.startsWith(CLOCK_KEY));
});

test('foreign records stay untouched and a rejected write retains its proof in this tab',()=>{
  const local=memory(),tab=memory();
  const key=CLOCK_KEY+makeClocks(catalog)[0].id;
  local.setItem(key,'z');
  tab.setItem(key+'.draft','4/not-a-proof');
  const g=createClockBook(catalog,local,tab);
  assert.equal(g.best(0),null);
  assert.ok(g.play(g.hint())&&g.solved&&g.notice);
  assert.equal(local.getItem(key),'z');
  assert.equal(tab.getItem(key+'.draft'),'4/not-a-proof');
  const failed={getItem:()=>null,setItem(){throw Error('offline')}},other=memory();
  const offline=createClockBook(catalog,failed,other);
  assert.ok(offline.play(offline.hint())&&offline.solved);
  assert.ok(offline.reset());
  assert.equal(createClockBook(catalog,failed,other).best(0),1);
});
