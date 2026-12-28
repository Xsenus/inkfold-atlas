import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectStack} from '../.test-build/guidance.js';
import {catalog} from '../.test-build/levels.js';
import {restorations} from '../.test-build/restoration.js';

// Forward search in the coordinates of the finished picture. The game
// solves backwards. Neither its rendering nor its hints serve as an oracle.
function verifyLamp(level, fixed, budget, stats) {
  const n=level.target.length, target=level.target.join('');
  const choices=level.plates.flatMap(({id,ink,mask,turns},index)=>turns.map(turn=>{
    const spots=[];
    for(let i=0;i<target.length;i++){
      let x=i%n,y=Math.floor(i/n);
      for(let r=0;r<turn;r++) [x,y]=[y,n-x-1];
      if(mask[y][x]==='#')spots.push(i);
    }
    return {id,ink,turn,spots,bit:2**index};
  }));
  function stamp(board,placement){
    const chars=board.split('');
    for(const i of placement.spots)chars[i]=placement.ink;
    return chars.join('');
  }
  let board='.'.repeat(n*n),used=0;
  for(const move of fixed){
    const choice=choices.find(c=>move.id===c.id&&move.turn===c.turn);
    board=stamp(board,choice);
    used|=choice.bit;
  }
  const seen=new Map(),moves=[...fixed];
  function visit(current,taken){
    if(current===target)return 0;
    const key=current+taken;
    if(seen.has(key))return seen.get(key);
    const examine=moves.length<fixed.length+budget?inspectStack(level,moves):null;
    let best=Infinity;
    if(examine&&moves.length<level.plates.length)stats.sheets++;
    for(const pose of choices){
      if(taken&pose.bit)continue;
      const after=stamp(current,pose);
      moves.push({id:pose.id,turn:pose.turn});
      const remaining=visit(after,taken|pose.bit);
      moves.pop();
      best=Math.min(best,1+remaining);
      if(!examine)continue;
      const result=examine(pose);
      const left=Number.isFinite(remaining)?remaining:null;
      const stain=[...target].findIndex((v,i)=>v==='.'&&after[i]!=='.');
      let matched=0;
      for(let i=0;i<target.length;i++)if(target[i]===after[i])matched++;
      if(result.left!==left||result.stain!==stain||result.matched!==matched)
        assert.fail(JSON.stringify({order:level.id,moves,pose,current,after,result,left,stain,matched}));
      if(left===null)stats.dead++;
      if(left!==null&&left>fixed.length+budget-moves.length-1)stats.limit++;
      if(left===0)stats.final++;
      stats.options++;
    }
    seen.set(key,best);
    return best;
  }
  assert.ok(visit(board,used)<=budget);
}

test('light table predicts every reachable placement in the campaign and restoration studio',()=>{
  const stats={sheets:0,options:0,dead:0,limit:0,final:0};
  const studio=restorations(catalog);
  assert.equal(catalog.orders.length,1000);
  assert.equal(studio.length,48);
  for(const {level} of catalog.orders)verifyLamp(level,[],level.plates.length,stats);
  for(const {level,fixed,budget} of studio)verifyLamp(level,fixed,budget,stats);
  assert.deepEqual(stats,{sheets:337425,options:789945,dead:704922,limit:614,final:11422});
  console.log('Light table',JSON.stringify(stats));
});

test('light table respects used plates and caches repeated looks without editing the stack',()=>{
  const level=catalog.orders[1].level;
  const stack=Object.freeze([Object.freeze({id:'tower',turn:0})]);
  const inspect=inspectStack(level,stack);
  assert.throws(()=>inspect(stack[0]));
  assert.throws(()=>inspect({id:'square',turn:9}));
  const move=Object.freeze({id:'square',turn:0});
  assert.equal(inspect(move),inspect(move));
  assert.equal(inspect(move).left,0);
  assert.throws(()=>inspectStack(level,[...stack,move])(move));
  assert.throws(()=>inspectStack(level,[...stack,...stack]));
});
