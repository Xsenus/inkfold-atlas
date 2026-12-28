import assert from 'node:assert/strict';
import test from 'node:test';
import {glassChapters, rosettes, solveGlass, spin} from '../.test-build/rosettes.js';

const cw = ring => ({ring,dir:1});
const ccw = ring => ({ring,dir:-1});
const same = (a,b) => a.length === b.length && a.every((v,i) => v === b[i]);
const shortestPaths = [
  1,2,2,3,3,6, 12,12,30,10,90,60,
  180,140,630,672,1680,7560, 126,6300,16800,69300,46200,83160
];

test('four chapters introduce larger windows, independent rings, shared and opposing turns', () => {
  assert.equal(glassChapters.length,4);
  assert.equal(rosettes.length,24);
  for (const field of ['title','brief']) {
    const lines = rosettes.map(p => p[field]);
    assert.equal(new Set(lines).size,24);
    for (const line of [...lines,...glassChapters]) {
      assert.match(line,/^[А-ЯЁ]/);
      assert.doesNotMatch(line,/[:;]/);
      assert.ok(line.length <= (field === 'title' ? 24 : 105));
    }
  }
  assert.equal(new Set(rosettes.map(p => JSON.stringify([p.sectors,p.start,p.links]))).size,24);
  assert.equal(new Set(rosettes.map(p => p.minimum)).size,12);
  for (const [i,p] of rosettes.entries()) {
    const chapter = Math.floor(i/6);
    assert.equal(p.sectors,[6,8,10,12][chapter]);
    assert.equal(p.start.length,[2,3,4,4][chapter]);
    assert.ok(p.start.some(Boolean) && p.start.every(x => Number.isInteger(x) && x>=0 && x<p.sectors));
    assert.equal(p.links.length,p.start.length);
    p.links.forEach((row,r) => {
      assert.equal(row.length,p.links.length);
      assert.equal(row[r],1);
      row.forEach((delta,j) => {
        assert.ok([-1,0,1].includes(delta));
        if (Math.abs(j-r)>1) assert.equal(delta,0);
      });
    });
    if (i) assert.ok(p.minimum>=rosettes[i-1].minimum);
  }
});

test('clockwise wraps to the top, one-way links do not cascade, and reversing a spin restores all marks', () => {
  const [first,,pair] = rosettes;
  assert.deepEqual(spin(first,first.start,cw(1)),[0,0]);
  assert.deepEqual(spin(pair,pair.start,cw(0)),[0,1]);
  assert.deepEqual(spin(pair,pair.start,ccw(1)),[5,5]);
  const wing = rosettes[8], before = Object.freeze([7,0,0]);
  const after = spin(wing,before,cw(1));
  assert.deepEqual(after,[0,1,7]);
  assert.deepEqual(spin(wing,after,ccw(1)),before);
  assert.deepEqual(spin(rosettes[9],[0,0,0],cw(0)),[1,1,0]);
  assert.deepEqual(spin(rosettes[23],[0,0,0,0],ccw(2)),[0,11,11,1]);
});

test('invalid states never become moves, and an unreachable state does not block later searches', () => {
  const p = rosettes[0];
  for (const bad of [null,[],[1],[0,1,2],[0,-1],[0,6],[1,.1],[NaN,0],['0',0],new Array(2)]) {
    assert.equal(solveGlass(p,bad),null);
    assert.throws(()=>spin(p,bad,cw(0)),RangeError);
  }
  for (const bad of [null,cw(-1),ccw(2),cw(1.5),cw('1'),{ring:1,dir:0},{ring:1,dir:2}])
    assert.throws(()=>spin(p,p.start,bad),RangeError);
  for (const bad of [{sectors:99},{links:[]},{links:[[1,2],[0,1]]},{links:[[1,0],[0,0]]}]) {
    assert.equal(solveGlass({...p,...bad},[0,1]),null);
    assert.throws(()=>spin({...p,...bad},[0,1],cw(1)),RangeError);
  }
  const pair = {...p,links:[[1,1],[1,1]]};
  assert.equal(solveGlass(pair,[1,2]),null);
  assert.equal(solveGlass(pair,[4,4]).length,2);
  assert.deepEqual(solveGlass(pair,[0,0]),[]);
});

test('plans belong to the caller and the cache follows the coupling and sector count', () => {
  const p = rosettes[23];
  const expected = solveGlass(p,p.start), copy = solveGlass({...p,id:24},p.start);
  copy[0].ring = 100;
  copy.length = 0;
  assert.deepEqual(solveGlass(p,p.start),expected);
  const free = rosettes[0];
  assert.deepEqual(solveGlass(free,[0,5]),[cw(1)]);
  assert.equal(solveGlass({...free,sectors:8},[0,5]).length,3);
  assert.equal(solveGlass(rosettes[2],[5,0]).length,2);
  assert.equal(solveGlass(free,[5,0]).length,1);
  assert.deepEqual(solveGlass(p,p.start),expected);
});

// Independent oracle. All turns commute because each contributes a fixed
// displacement vector. Enumerate the net clockwise turns of every control,
// then solve for the position they would take to zero. No graph traversal,
// packed state keys, gameplay spins or solver steps are used for this table.
function oracle({links,sectors}) {
  const positions = new Map(), counts = [];
  function enumerate(length) {
    if (counts.length < links.length) {
      for (let turns=0; turns<sectors; turns++) {
        counts.push(turns);
        enumerate(length+Math.min(turns,sectors-turns));
        counts.pop();
      }
      return;
    }
    const at = links.map((_,j) => {
      const offset = counts.reduce((v,c,i) => v-c*links[i][j],0);
      return ((offset%sectors)+sectors)%sectors;
    });
    const key = at.join(',');
    // Each authored window permits exactly one residue vector per position.
    // A half turn still has two equally short directions.
    if (positions.has(key)) assert.fail('Coincident turn combinations at ' + key);
    positions.set(key,{at,length,counts:counts.slice()});
  }
  enumerate(0);
  return positions;
}

function ways({length,counts},n) {
  const factorial = x => x ? x*factorial(x-1) : 1;
  return counts.reduce((k,c) => k*(c===n/2 ? 2 : 1)/factorial(Math.min(c,n-c)),factorial(length));
}

// Count every optimal route from the authored start by dynamic programming
// over decreasing oracle distances. Confirm all legal spins along the way.
function countPlans(p,positions,at) {
  const state = positions.get(at.join(','));
  if (!state.length) return 1;
  if (state.paths) return state.paths;
  let paths = 0;
  for (const i of at.keys()) for (const move of [cw(i),ccw(i)]) {
    const next = spin(p,at,move);
    if (positions.get(next.join(',')).length === state.length-1)
      paths += countPlans(p,positions,next);
  }
  state.paths = paths;
  return paths;
}

test('independent minima and every possible position of all 24 windows', () => {
  let examined = 0, transitions = 0, minimum = 0, solutions = 0, longest = 0;
  for (const [i,p] of rosettes.entries()) {
    const positions = oracle(p), n = p.sectors;
    assert.equal(positions.size,n**p.start.length);
    const start = positions.get(p.start.join(','));
    assert.equal(start.length,p.minimum,p.title);
    assert.equal(ways(start,n),shortestPaths[i],p.title);
    assert.equal(countPlans(p,positions,p.start),shortestPaths[i],p.title);
    minimum += start.length;
    solutions += shortestPaths[i];
    const actions = p.links.flatMap((_,ring) => [cw(ring),ccw(ring)]);
    for (const {at,length} of positions.values()) {
      const plan = solveGlass(p,at);
      if (plan?.length !== length) assert.fail(JSON.stringify({i,at,length,plan}));
      // Follow the returned plan with an independent signed turn counter.
      const net = at.map(() => 0);
      for (const {ring,dir} of plan) {
        if (!Number.isInteger(ring) || ring < 0 || ring >= net.length || Math.abs(dir)!==1)
          assert.fail('Invalid plan at ' + p.title);
        net[ring]+=dir;
      }
      for (let r=0; r<at.length; r++) {
        const result = net.reduce((value,turns,j) => value+turns*p.links[j][r],at[r]);
        if (result%n) assert.fail(JSON.stringify({i,at,plan,result}));
      }
      // Check game controls independently of the solver's packed turns.
      for (const move of actions) {
        const after = spin(p,at,move);
        for (let j=0; j<at.length; j++) {
          const value = at[j]+move.dir*p.links[move.ring][j];
          const expected = value<0 ? n-1 : value===n ? 0 : value;
          if (after[j]!==expected) assert.fail(JSON.stringify({i,at,move,after,expected}));
        }
        transitions++;
      }
      longest = Math.max(longest,length);
      examined++;
    }
    // Repeated one-step hints must remain optimal after every player action.
    let at = p.start;
    for (let left=p.minimum; left>0; left--) {
      const plan = solveGlass({...p},at);
      assert.equal(plan.length,left);
      at = spin(p,at,plan[0]);
    }
    assert.ok(same(at,p.start.map(()=>0)));
    assert.deepEqual(solveGlass(p,at),[]);
  }
  assert.deepEqual({examined,transitions,minimum,solutions,longest},
    {examined:187704,transitions:1494624,minimum:153,solutions:232979,longest:24});
});
