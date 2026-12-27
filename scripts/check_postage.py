"""Inspect the rendered result of every order from a real playthrough after reload."""
CHECK = r"""async ({saved,restored})=>{
  const id=k=>document.getElementById('post-'+k);
  const click=k=>id(k).click();
  const before=JSON.stringify([localStorage,sessionStorage]);
  click('win');
  const card=id('picture'),mark=id('ink'),list=id('list'),shelf=id('series');
  const page=restored?125:0;
  const pad=document.createElement('canvas');
  pad.width=144;pad.height=96;
  const ctx=pad.getContext('2d',{willReadFrequently:true});
  const colours={'·':'255,248,227','≋':'41,89,138','●':'204,71,36','×':'32,45,57'};
  const parse=img=>new DOMParser().parseFromString(decodeURIComponent(img.src.slice(img.src.indexOf(',')+1)),'image/svg+xml');
  let checked=0;
  const places=new Set();
  for(let i=0;i<saved.length;i++){
    const {name,cells}=saved[i],n=Math.sqrt(cells.length);
    const expect=(ok,why)=>{if(!ok)throw Error([i+1,name,why].join(' / '))};
    if(i%8===0){
      shelf.selectedIndex=page+i/8;
      shelf.dispatchEvent(new Event('change'));
      expect(list.children.length===8&&id('count').textContent==='Собрано 8 из 8','missing marks');
    }
    list.children[i%8].click();
    expect(!card.hidden&&!mark.hidden&&!id('save').hidden&&id('title').textContent===name,'wrong stamp');
    await Promise.all([card.decode(),mark.decode()]);
    const base=parse(card),seal=parse(mark),key=String(i+1).padStart(4,'0');
    expect(base.querySelector('[data-code]').textContent===(restored?'Р':'№')+key,'number');
    expect(base.querySelector('[data-title]').textContent===name,'title');
    expect(seal.querySelector('[data-id]').textContent===key,'seal');
    places.add(seal.querySelector('[data-place]').textContent);
    expect(card.naturalWidth===1440&&card.naturalHeight===960,'size');
    ctx.clearRect(0,0,144,96);
    ctx.drawImage(card,0,0,144,96);
    const pixels=ctx.getImageData(0,0,144,96).data;
    for(let j=0;j<n*n;j++){
      const xy=q=>Math.floor((61+100*(q+.5)/n)/5);
      const at=(xy(j%n)+144*xy(Math.floor(j/n)))*4;
      expect(pixels.slice(at,at+3).join()===colours[cells[j]],'pixel '+j+' '+pixels.slice(at,at+3).join());
      checked++;
    }
    expect(!pixels[3]&&pixels[4*(50*144+70)+3]===255,'bad paper');
    const room=document.getElementById('post');
    expect(room.scrollWidth<=room.clientWidth+1,'horizontal overflow');
  }
  click('close');
  if(before!==JSON.stringify([localStorage,sessionStorage]))throw Error('The album changed storage');
  return [checked,places.size];
}"""


def check_postage(page, saved, restored=False):
    assert len(saved)==(48 if restored else 1000)
    cells,scenes=page.evaluate(CHECK,{'saved':saved,'restored':restored})
    assert scenes==(5 if restored else 6)
    print(len(saved),'stamps,',cells,'pixels and',scenes,'landscapes after reload passed',flush=True)
