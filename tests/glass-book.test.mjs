import test from 'node:test';
import assert from 'node:assert/strict';
import {createGlassBook,GLASS_KEY} from '../.test-build/glass-book.js';
import {rosettes,solveGlass} from '../.test-build/rosettes.js';
import {roseArt} from '../.test-build/rose-art.js';
import {SLOTS} from '../.test-build/save.js';

function store(){
  const data=new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
}
const first={ring:1,dir:1}, reverse={ring:1,dir:-1};

test('the glass book verifies 24 optimal proofs, including reload and undo at every step',()=>{
  const disk=store(), tab=store();
  for(const k of SLOTS)disk.setItem(k,'campaign');
  let book=createGlassBook(disk,tab);
  for(const [i,p] of rosettes.entries()){
    assert.ok(book.select(i));
    assert.equal(book.best(i),null);
    const plan=solveGlass(p,p.start);
    for(const move of plan){
      const old=book.board;
      assert.deepEqual(book.hint(),move);
      assert.ok(book.play(move));
      const next=book.board;
      book=createGlassBook(disk,tab);
      assert.equal(book.index,i);
      assert.deepEqual(book.board,next);
      assert.deepEqual(book.last,move);
      assert.ok(book.undo());
      assert.deepEqual(book.board,old);
      assert.deepEqual(book.nextRedo,move);
      assert.ok(book.redo());
      assert.deepEqual(book.board,next);
    }
    assert.equal(book.hint(),null);
    assert.ok(book.solved);
    assert.equal(book.moves,p.minimum);
    assert.equal(book.best(i),p.minimum);
    assert.equal(book.play(first),false);
    assert.ok(book.reset());
    assert.deepEqual(book.board,p.start);
    assert.equal(book.best(i),p.minimum);
  }
  const another=createGlassBook(disk,store());
  assert.equal(another.count(),24);
  for(const k of SLOTS)assert.equal(disk.getItem(k),'campaign');
});

test('a longer win in a stale tab cannot lower the record, and branching drops redo',()=>{
  const disk=store(),a=createGlassBook(disk,store()),b=createGlassBook(disk,store());
  assert.equal(b.best(0),null);
  b.play(reverse);b.play(reverse);b.undo();b.play(first);
  assert.equal(b.canRedo,false);
  a.play(first);
  b.play(first);
  assert.equal(b.moves,3);
  assert.equal(b.best(0),1);
  assert.equal(createGlassBook(disk,store()).best(0),1);
});

test('blocked proof retries after closing and resetting the completed window',()=>{
  const disk=store(),tab=store(),write=disk.setItem;
  disk.setItem=()=>{throw new Error('quota')};
  const book=createGlassBook(disk,tab);
  book.play(first);
  assert.ok(book.notice);
  book.reset();
  assert.equal(createGlassBook(disk,store()).best(0),null);
  disk.setItem=write;
  const restored=createGlassBook(disk,tab);
  assert.equal(restored.best(0),1);
  restored.play(reverse);
  assert.equal(createGlassBook(disk,store()).best(0),1);
});

test('forged records, drafts and moves are rejected and damaged slots left untouched',()=>{
  const key=GLASS_KEY+'rose-1';
  for(const forged of ['','A','BB','D','💡','1'.repeat(17000)]){
    const disk=store(),tab=store();
    disk.setItem(key,forged);tab.setItem(key+'.draft','2/'+forged);
    const b=createGlassBook(disk,tab);
    assert.equal(b.best(0),null);
    assert.ok(b.notice);
    for(const move of [null,{}, {ring:2,dir:1},{ring:1.2,dir:1},{ring:1,dir:0}])
      assert.equal(b.play(move),false);
    assert.equal(b.moves,0);
    b.play(first);
    assert.ok(b.solved);
    assert.equal(disk.getItem(key),forged);
    assert.equal(tab.getItem(key+'.draft'),'2/'+forged);
  }
});

test('every window has unique leadwork or colours and a numbered marker for each track',()=>{
  const windows=new Set();
  for(const [i,p] of rosettes.entries()){
    const svg=roseArt(i),thumb=roseArt(i,true);
    assert.equal(svg.match(/class="rose-marker"/g).length,p.start.length);
    assert.equal(svg.match(/class="rose-track"/g).length,p.start.length);
    assert.equal(thumb.includes('rose-marker'),false);
    assert.doesNotMatch(svg,/<script|<image|<foreignObject/);
    windows.add(thumb);
  }
  assert.equal(windows.size,24);
});
