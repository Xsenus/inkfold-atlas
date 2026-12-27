import test from 'node:test';
import assert from 'node:assert/strict';
import {offlinePage} from '../scripts/offline-page.mjs';

const index='<link rel="icon" href="./favicon.svg">'+
  '<script type="module" crossorigin src="./assets/x-y.js"></script>'+
  '<link rel="stylesheet" crossorigin href="./assets/s.css">';
const files=new Map([['favicon.svg','<svg/>'],['assets/x-y.js','window.title="$& $$ Витражи";'],['assets/s.css','body{color:#123}']]);

test('offline export preserves literal JS, style and icon without network references',()=>{
  const page=offlinePage(index,files);
  assert.equal(page,'<link rel="icon" href="data:image/svg+xml,%3Csvg%2F%3E">'+
    '<script type="module">'+files.get('assets/x-y.js')+'</script>'+
    '<style>'+files.get('assets/s.css')+'</style>');
});

test('offline export refuses missing assets, extra chunks, hosted builds and closing tags',()=>{
  assert.throws(()=>offlinePage(index+index,files));
  assert.throws(()=>offlinePage(index.replace('x-y.js','missing.js'),files));
  assert.throws(()=>offlinePage(index,new Map(files).set('more.js','a')));
  assert.throws(()=>offlinePage(index+'<main id="yandex-stage-status">',files));
  assert.throws(()=>offlinePage(index,new Map(files).set('assets/s.css','</STYLE>')));
  assert.throws(()=>offlinePage(index,new Map(files).set('assets/x-y.js','</script>')));
});
