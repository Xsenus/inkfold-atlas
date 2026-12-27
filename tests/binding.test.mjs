import assert from 'node:assert/strict';
import test from 'node:test';
import {createBindingBook,bindingChapters,BINDING_KEY} from '../.test-build/binding.js';
import {catalog} from '../.test-build/levels.js';
import {chapterScenes} from '../.test-build/scenery.js';
import {replay} from '../.test-build/core.js';
import {SLOTS} from '../.test-build/save.js';

const memory = () => {
  const data = new Map();
  return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
};
const book = (storage=memory(),tab=memory())=>createBindingBook(catalog,storage,tab);
const expected = [
  [387,1,1,1], [33,1,1,1], [937,2,1,1], [20,2,2,1], [857,3,1,2], [582,3,2,2],
  [453,4,2,3], [530,4,1,3], [298,5,2,6], [853,5,2,5], [464,6,1,16], [442,6,2,9],
  [419,7,3,14], [563,7,3,35], [495,8,3,90], [488,8,3,126], [583,9,2,168], [612,10,1,768],
  [421,10,14,768], [440,11,2,2310], [450,12,15,14223], [600,13,4,21450],
  [416,14,2,64064], [444,15,1,292864]
];

// Rotate the matrix directly, then read each pixel from the top down.
function printer(p) {
  const n = p.level.target.length;
  const coats = p.layers.map(({id,turn})=>{
    const plate = p.level.plates.find(a=>a.id===id);
    assert.ok(plate?.turns.includes(turn));
    let rows = plate.mask.map(r=>[...r]);
    for (let i=0; i<turn; i++) rows = rows[0].map((_,x)=>rows.map(row=>row[x]).reverse());
    return rows.flat().map(c=>c==='#'?plate.ink:'.');
  });
  return key => {
    const stack = [...key].reverse().map(i=>coats[i]);
    return Array.from({length:n*n},(_,k)=>stack.find(c=>c[k]!=='.')?.[k]??'.').join('');
  };
}

function* permutations(source, prefix='') {
  if (!source) yield prefix;
  for (const c of source) yield* permutations(source.replace(c,''),prefix+c);
}

function neighbours(key) {
  return Array.from({length:key.length-1},(_,i)=>{
    const next = [...key];
    [next[i],next[i+1]] = [next[i+1],next[i]];
    return next.join('');
  });
}

// Independent multi-source breadth-first search. The descending edges
// partition all shortest paths by their first exchange.
function graph(p) {
  const image = printer(p), target = p.level.target.join('');
  const start = p.layers.map((_,i)=>i).join('');
  const all = new Map(), queue = [];
  for (const key of permutations(start)) {
    const pixels = image(key);
    assert.equal(replay(p.level,[...key].map(i=>p.layers[i])).join(''),pixels);
    const errors = [...pixels].filter((c,i)=>c!==target[i]).length;
    if (!errors) queue.push(key);
    all.set(key,{errors, pixels, distance:errors?Infinity:0, paths:errors?0:1, next:neighbours(key)});
  }
  const wins = queue.length;
  for (const key of queue) {
    const state = all.get(key);
    for (const next of state.next) {
      const other = all.get(next);
      if (other.distance===Infinity) {
        other.distance = state.distance+1;
        queue.push(next);
      }
      if (other.distance===state.distance+1) other.paths += state.paths;
    }
  }
  assert.equal(queue.length,all.size);
  return {all,start,wins};
}

test('each chapter visits all six scenes and each layer affects the picture', () => {
  const {puzzles} = book();
  assert.equal(puzzles.length,24);
  assert.equal(new Set(bindingChapters).size,4);
  for (const k of ['title','brief','order','id']) assert.equal(new Set(puzzles.map(p=>p[k])).size,24);
  for (let i=0;i<24;i+=6) {
    const scenes = puzzles.slice(i,i+6).map(p=>{
      const chapter = catalog.orders[p.order-1].chapterIndex;
      return chapterScenes.get(catalog.chapters[chapter].definition.id);
    });
    assert.deepEqual(scenes.sort(),[0,1,2,3,4,5]);
  }
  for (const [i,p] of puzzles.entries()) {
    assert.equal(p.id,'binding-'+String(i+1).padStart(2,'0'));
    assert.equal(p.level,catalog.orders[p.order-1].level);
    assert.equal(new Set(p.layers.map(m=>m.id)).size,p.layers.length);
    // No isolated or disconnected groups. An edge means that exchanging
    // two plates at the very top changes at least one colour.
    const connected = new Set([0]);
    for (const a of connected) for (let b=0;b<p.layers.length;b++) {
      if (connected.has(b)) continue;
      const pair = [p.layers[a],p.layers[b]];
      if (replay(p.level,pair).join('')!==replay(p.level,pair.reverse()).join('')) connected.add(b);
    }
    assert.equal(connected.size,p.layers.length);
  }
});

test('all permutations, shortest paths, reachable exchanges and optimal hints', () => {
  const game = book();
  let total=0, reached=0, length=0, paths=0, wins=0;
  for (const [i,p] of game.puzzles.entries()) {
    const g=graph(p), root=g.all.get(g.start);
    assert.deepEqual([p.order,root.distance,g.wins,root.paths],expected[i]);
    assert.equal(p.minimum,root.distance);
    total+=g.all.size;
    wins+=g.wins;
    paths+=root.paths;
    assert.ok(game.select(i));
    assert.equal(game.board.join(''),g.start);
    while (!game.solved) {
      assert.ok(game.play(game.hint()));
      assert.ok(game.moves<=p.minimum);
    }
    length+=game.moves;
    assert.equal(game.best(i),p.minimum);
    const routes = new Map([[g.start,[]]]);
    for (const [key,path] of routes) {
      game.reset();
      for (const at of path) assert.ok(game.play({at}));
      assert.equal(game.board.join(''),key);
      const state=g.all.get(key);
      assert.equal(game.solved,state.errors===0);
      const hint=game.hint();
      if (game.solved) {
        assert.equal(hint,null);
        assert.equal(game.play({at:0}),false);
        continue;
      }
      const after=g.all.get(state.next[hint.at]);
      assert.equal(after.distance,state.distance-1);
      assert.ok(after.errors<=state.errors);
      for (const [at,next] of state.next.entries()) {
        if (!routes.has(next)) routes.set(next,[...path,at]);
        assert.ok(game.play({at}));
        assert.equal(game.board.join(''),next);
        assert.equal(game.solved,!g.all.get(next).errors);
        assert.ok(game.undo());
        assert.equal(game.board.join(''),key);
      }
    }
    for (const [k,state] of g.all) if (!routes.has(k)) {
      assert.equal(state.distance,0);
      assert.ok(state.next.every(n=>g.all.get(n).distance===0));
    }
    reached+=routes.size;
  }
  assert.deepEqual({total,reached,wins,paths,length},{total:5330,reached:5328,wins:71,paths:396930,length:166});
  assert.equal(game.count(),24);
});

test('multiple winning orders, undo across reload, branching and independent album', () => {
  const storage=memory(), tab=memory();
  for (const k of SLOTS) storage.setItem(k,'unrelated');
  const game=book(storage,tab);
  game.select(3);
  for (const at of [0,1,0]) assert.ok(game.play({at}));
  assert.ok(game.solved);
  assert.equal(game.best(3),3);
  const first=game.board;
  assert.ok(game.undo());
  const next=book(storage,tab);
  assert.equal(next.index,3);
  assert.deepEqual(next.board,game.board);
  assert.deepEqual(next.last,{at:1});
  assert.deepEqual(next.nextRedo,{at:0});
  assert.ok(next.redo() && next.solved && next.undo());
  assert.ok(next.play({at:1}));
  assert.ok(!next.canRedo && next.reset());
  for (const at of [1,0]) assert.ok(next.play({at}));
  assert.ok(next.solved);
  assert.notDeepEqual(next.board,first);
  assert.equal(game.best(3),2);
  assert.equal(book(storage).count(),1);
  for (const k of SLOTS) assert.equal(storage.getItem(k),'unrelated');
});

test('invalid exchanges and forged proofs are ignored, unavailable storage can recover', () => {
  const storage=memory(), tab=memory(), game=book();
  for (const bad of [null,{},0,{at:1},{at:-1},{at:.5},{at:'0'}]) assert.equal(game.play(bad),false);
  for (const i of [-1,24,1.5]) assert.equal(game.select(i),false);
  assert.equal(game.moves,0);
  const key=BINDING_KEY+game.puzzle.id;
  for (const raw of ['AA','B','a','A'.repeat(16385),'']) {
    storage.setItem(key,raw);
    tab.setItem(key+'.draft','1/'+raw);
    const broken=book(storage,tab);
    assert.equal(broken.best(0),null);
    assert.equal(broken.moves,0);
    assert.ok(broken.notice && broken.play({at:0}));
    assert.equal(storage.getItem(key),raw);
    assert.equal(tab.getItem(key+'.draft'),'1/'+raw);
  }
  const fail=()=>{throw Error('blocked')};
  const draft=memory(), denied={getItem:fail,setItem:fail};
  const first=book(denied,draft);
  first.select(23);
  while (!first.solved) assert.ok(first.play(first.hint()));
  assert.ok(first.notice && book(denied,draft).reset());
  const permanent=memory(), restored=book(permanent,draft);
  assert.equal(restored.best(23),15);
  assert.equal(restored.moves,0);
  assert.ok(restored.play(restored.hint()));
  assert.equal(book(permanent).best(23),15);
});
