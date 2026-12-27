// Slow, optional audit after npm test. Check all small boards from one start per size,
// then sample 4×4 engravings 12–18. Replay hints after wrong turns too.
import {createEngravings} from '../.test-build/engravings.js';
import assert from 'node:assert/strict';

function memory(){
  const db=new Map();
  return {getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v)};
}

// Independent position permutations. Use one representative of each
// direction on 2×2, where left and right do the same thing.
function actionsFor(n){
  const actions=[];
  for(const axis of ['row','column'])for(let line=0;line<n;line++)for(const dir of [1,-1]){
    if(n===2&&dir<0)continue;
    const indexes=Array.from({length:n},(_,i)=>axis==='row'?line*n+i:i*n+line);
    const order=Array.from({length:n*n},(_,i)=>i);
    indexes.forEach((p,j)=>order[p]=indexes[(n+j-dir)%n]);
    actions.push({move:{axis,line,dir},order});
  }
  return actions;
}

const sampled=[11,12,13,14,15,16,17].map(index=>[index,10000,true]);
for(const [index,expected,sample] of [[2,24,false],[7,181440,false],...sampled]){
  const game=createEngravings(memory(),memory());
  assert.ok(game.select(index));
  const n=game.puzzle.size,actions=actionsFor(n);
  const win=String.fromCharCode(...Array.from({length:n*n},(_,i)=>i));
  const states=new Map([[String.fromCharCode(...game.board),'']]);
  let count=0,longest=0,hints=0;
  // Map iteration includes later insertions in breadth-first order. A solved
  // puzzle is terminal, so no route to a test position crosses a prior win.
  for(const [board,path] of states){
    game.reset();
    for(const key of path)assert.ok(game.play(actions[parseInt(key,16)].move));
    assert.equal(String.fromCharCode(...game.board),board);
    let steps=0;
    while(!game.solved){
      assert.ok(game.play(game.hint()));
      assert.ok(++steps<32,'Hint did not converge for '+game.puzzle.id+' on path '+path);
    }
    assert.equal(String.fromCharCode(...game.board),win);
    hints+=steps;
    longest=Math.max(steps,longest);
    count++;
    if(board===win)continue;
    for(const [j,{order}] of actions.entries()){
      if(sample&&states.size>=expected)break;
      const next=order.map(k=>board[k]).join('');
      if(!states.has(next))states.set(next,path+j.toString(16));
    }
  }
  assert.equal(count,expected);
  console.log({id:game.puzzle.id,size:n,sample,count,longest,hints});
}
