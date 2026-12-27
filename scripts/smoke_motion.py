"""Verify workshop effects, articulated drive wheels, motion preferences and pause."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TRACE = r"""async mode=>{
 const logs=[], normal=mode==='motion', by=id=>document.getElementById(id);
 const checks={},state=()=>({title:by('title').textContent,coats:document.querySelectorAll('.old-coat').length});
 const animate=Element.prototype.animate;
 Element.prototype.animate=function(frames,options){
   const a=animate.call(this,frames,options);
   logs.push({a,d:options.duration,delay:options.delay,element:this});
   return a;
 };
 function press(id){
   const b=id[0]==='.'?document.querySelector(id):by(id);
   if(!b||!b.getClientRects().length||b.disabled)throw Error(id+' unavailable '+JSON.stringify(state()));
   b.click();
 }
 function jump(n){
   const f=by('album-order-number'); f.value=String(n);f.form.requestSubmit();
 }
 if(mode==='setting'){
    press('mix-open');press('still');press('preferences-close');
    if(!document.body.classList.contains('still'))throw Error('setting');
 }
 // Sample actual SVG transforms in engine coordinates, independent of scale
 // and wall-clock frame delivery. All three crankpins must stay on the rod.
 function checkDrive(){
   const train=document.querySelector('.locomotive');
   const inverse=()=>train.getCTM().inverse();
   const drivers=[...train.querySelectorAll('.driver')];
   const rod=train.querySelector('.coupler');
   const effects=logs.filter(x=>train.contains(x.element)||x.element===train);
   if(effects.length!==8||drivers.length!==3)throw Error('missing drive animation');
   function local(el,x,y){
     return new DOMPoint(x,y).matrixTransform(el.getCTM()).matrixTransform(inverse());
   }
   for(const fraction of [0,.15,.28,.42,.64,.88]){
     for(const {a} of effects){
       const {delay,duration}=a.effect.getTiming();
       a.pause();
       a.currentTime=delay+duration*fraction;
     }
     const joint=local(rod,224,132);
     for(const [i,w] of drivers.entries()){
       const {x,y,width,height}=w.getBBox();
       const pin=local(w,x+width/2,y+height/2+5);
       if(Math.hypot(pin.x-joint.x-i*34,pin.y-joint.y)>.15)throw Error('detached rod '+JSON.stringify({i,fraction,pin,joint}));
     }
   }
   for(const {a} of effects){a.currentTime=0;a.play()}
 }
 async function action(label,fn,expected){
   logs.length=0;
   fn();
   const spans=logs.map(x=>x.d);
   checks[label]={durations:spans,delays:logs.map(x=>x.delay)};
   if(normal){
     if(label==='locomotive')checkDrive();
     for(const t of expected) if(!spans.includes(t))throw Error(label+' expected '+t+', got '+spans);
   } else if(logs.length)throw Error(label+' did not honor '+mode);
   for(const x of logs){
     const frames=x.a.effect.getKeyframes();
     if(frames.length<2||frames.some(f=>!Number.isFinite(f.computedOffset)))throw Error(label+' keyframe');
   }
   const running=logs.filter(x=>x.a.playState!=='idle');
   const done=await Promise.allSettled(running.map(x=>x.a.finished));
   await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
   checks[label].finished=done.filter(x=>x.status==='fulfilled').length;
   if(checks[label].finished!==spans.length) throw Error(label+' incomplete');
   if(state().coats||logs.some(x=>x.a.playState==='running'))throw Error('leak after '+label);
 }
 await action('stage',()=>press('shadow-open'),[210]);
 press('shadow-hint');
 await action('spotlights and wings',()=>press('.shadow-tip'),[173,1000,1120,1060,930,360]);
 await action('rewind stage',()=>press('shadow-undo'),[173,530]);
 await action('encore',()=>press('shadow-redo'),[173,1000,1120,1060,930,360]);
 if(normal){
    press('shadow-undo');
    window.dispatchEvent(new Event('xsen-channel-pause'));
    if(logs.some(x=>x.a.playState==='running'))throw Error('stage pause');
 }
 const stageClosed=new Promise(resolve=>by('shadow-room').addEventListener('close',resolve,{once:true}));
 press('shadow-close');await stageClosed;
 await action('clock gallery',()=>press('clock-open'),[210]);
 press('clock-hint');
 await action('clockwork',()=>press('.clock-tip'),[140,280,850]);
 await action('rewind gears',()=>press('clock-undo'),[140,280]);
 await action('repeat gears',()=>press('clock-redo'),[140,280,850]);
 const clockClosed=new Promise(resolve=>by('clock-room').addEventListener('close',resolve,{once:true}));
 press('clock-close');await clockClosed;
 await action('bindings',()=>press('binding-open'),[210]);
 await action('clock cover',()=>press('binding-01'),[195]);
 await action('bound volume',()=>press('.exchange'),[245,248,280]);
 await action('unbound volume',()=>press('binding-undo'),[245,248]);
 await action('bind again',()=>press('binding-redo'),[245,248,280]);
 const bindingClosed=new Promise(resolve=>by('binding').addEventListener('close',resolve,{once:true}));
 press('binding-close');await bindingClosed;
 await action('light table',()=>press('light-switch'),[215,190,365]);
 await action('turn off table',()=>press('light-switch'),[215]);
 await action('magnifier',()=>press('lens-open'),[195]);
 await action('inspect paper',()=>press('.lens-desk .grid button:last-child'),[140]);
 await action('locate ink',()=>press('lens-next'),[140]);
 await action('fit stamp',()=>press('.lens-report button'),[110]);
 await action('ink trial',()=>press('try-print'),[195]);
 await action('first print',()=>press('trial-press'),[265,240,395,860,1010,195,485,320,285]);
 await action('postage arrives',()=>press('post-win'),[255,150,125]);
 if(normal&&checks['postage arrives'].delays.join()!=='0,320,320')throw Error('stamp impact');
 await action('remove postmark',()=>press('post-seal'),[105]);
 await action('repeat postmark',()=>press('post-seal'),[150,125]);
 if(normal&&checks['repeat postmark'].delays.join()!=='65,65')throw Error('second impact');
 await action('unprinted page',()=>press('post-next'),[255]);
 press('post-prev');
 window.dispatchEvent(new Event('xsen-channel-pause'));
 if(logs.some(x=>x.a.playState==='running'))throw Error('postage pause');
 const posted=new Promise(resolve=>by('post').addEventListener('close',resolve,{once:true}));
 press('post-close');await posted;
 await action('poster reveal',()=>press('poster-win'),[520]);
 press('exhibit-close');
 await action('street',()=>press('next'),[910,215]);
 await action('plate',()=>press('p-tower'),[110]);
 await action('manual roller',()=>{
    for(const key of ['End','Enter'])by('roll-handle').dispatchEvent(new KeyboardEvent('keydown',{key}));
 },[140,190,395]);
 if(state().coats||logs.some(x=>x.element.classList.contains('brayer')))throw Error('double roll');
 await action('manual undo',()=>press('undo'),[215]);
 await action('press',()=>press('press'),[240,265,395,320]);
 await action('undo',()=>press('undo'),[215]);
 press('p-tower');press('press');press('p-square');press('press');
 await action('proof',()=>press('compare'),[175]);
 await action('peel',()=>press('.playbar + #layers button:first-child'),[140]);
 await action('inspect overprints',()=>press('trace-open'),[205,174]);
 await action('inspect cell',()=>press('.trace-mat button:nth-child(5)'),[166,152]);
 await action('choose layer',()=>press('.trace-notes button:first-child'),[166,152]);
 await action('lift two layers',()=>press('trace-cut'),[345,172]);
 if(!by('press').getClientRects().length||by('redo').hidden||by('proof').open)throw Error('lift');
 press('redo');press('redo');
 press('poster-win');
 await action('previous poster',()=>press('prev-print'),[215]);
 await action('next poster',()=>press('next-print'),[215]);
 press('exhibit-close');
 await action('greenhouse',()=>jump(9),[820,215]);
 const ink=(shape,angle=0)=>{
   press('p-'+shape);
   for(let i=0; i<4&&!by('inspect').innerText.includes('», '+angle+'°');i++)press('rotate');
 };
 ink('frame');press('press');ink('corners',270);
 await action('garden press',()=>press('press'),[670,890,265,970]);
 await action('observatory',()=>jump(17),[630,215]);
 ink('water');press('press');ink('pier');press('press');ink('boat',270);
 await action('night sky',()=>press('press'),[415,265,840]);
 await action('gulls',()=>jump(25),[1060,215]);
 ink('buoy');press('press');ink('mist',270);press('press');ink('pier');
 await action('boat and lighthouse',()=>press('press'),[1300,880,1210]);
 await action('signal',()=>jump(33),[710,215]);
 ink('left',90);press('press');ink('right');press('press');ink('split');
 await action('locomotive',()=>press('press'),[1290,1280,485]);
 await action('ridge',()=>jump(441),[1090,215]);
 for(const k of ['a','b','spare','ridge']) {ink(k);press('press')}
 ink('blue');
 await action('cable car',()=>press('press'),[1430,1320]);
 await action('map',()=>press('routes-open'),[265,185,170]);
 await action('islands',()=>press('map-island'),[265,185,170,770,1080,1250]);
 await action('switch route',()=>press('route-11'),[170]);
 await action('mainland',()=>press('map-mainland'),[265,185,170]);
 press('route-close');
 await action('gallery',()=>press('folio-open'),[210]);
 await action('picture',()=>press('engraving-01'),[195]);
 press('folio-hint');
 await action('slide',()=>press('.rail button.guided'),[240,320]);
 const closed=new Promise(resolve=>by('folio').addEventListener('close',resolve,{once:true}));
 press('folio-close');await closed;
 await action('windows',()=>press('glass-open'),[210]);
 await action('window',()=>press('rose-1'),[195]);
 await action('illuminate',()=>press('glass-right'),[280,760,850]);
 await action('reverse glass',()=>press('glass-undo'),[280]);
 await action('repeat glass',()=>press('glass-redo'),[280,760,850]);
 await action('collection',()=>press('glass-back'),[210]);
 await action('window three',()=>press('rose-3'),[195]);
 await action('linked glass',()=>press('glass-right'),[280]);
 if(normal&&logs.length!==4)throw Error('linked pair');
 const finish=new Promise(resolve=>by('glass').addEventListener('close',resolve,{once:true}));
 press('glass-close');await finish;
 await action('return',()=>jump(3),[910,215]);
 await action('direct angle',()=>press('angle-3'),[145,110]);
 if(normal){
    const pose=logs.find(x=>x.element.closest('#plates'));
    if(!pose||pose.a.effect.getKeyframes()[0].transform!=='rotate(90deg)')throw Error('long arc');
 }
 await action('angle home',()=>press('angle-0'),[145,110]);
 await action('turn',()=>press('rotate'),[145]);
 press('try-print');
 await action('trial turn',()=>press('trial-turn'),[145]);
 press('trial-close');
 press('press');
 if(normal&&!state().coats)throw Error('missing coat');
 window.dispatchEvent(new Event('xsen-channel-pause'));
 if(state().coats||logs.some(x=>x.a.playState==='running'))throw Error('cancel');
 return checks;
}"""


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=ROOT / 'dist')
    parser.add_argument('--channel', default='chromium')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    assert (args.dist / 'index.html').is_file(), 'Run npm run build first'
    handler = partial(Quiet, directory=str(args.dist.resolve()))
    results = {}
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(channel=args.channel)
                for mode in ('motion', 'system', 'setting'):
                    page = browser.new_page(viewport={'width':1280, 'height':960},
                                            reduced_motion='reduce' if mode == 'system' else 'no-preference')
                    errors = []
                    page.on('pageerror', lambda e: errors.append(str(e)))
                    page.goto(f'http://127.0.0.1:{server.server_port}/')
                    page.locator('#p-stamp').wait_for()
                    results[mode] = page.evaluate(TRACE, mode)
                    assert not errors, errors
                    print(mode, len(results[mode]), 'actions and platform cancellation pass', flush=True)
                    page.close()
                browser.close()
        finally:
            server.shutdown()
    if args.report:
        args.report.write_text(json.dumps(results, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
