// The standalone and Android builds already share a single entry. Keep the
// same bytes (including the fflate notice) in the downloadable HTML edition.
export function offlinePage(index,files){
  const js=/<script type="module" crossorigin src="\.\/(assets\/[\w-]+\.js)"><\/script>/g;
  const css=/<link rel="stylesheet" crossorigin href="\.\/(assets\/[\w-]+\.css)">/g;
  if(files.size!==3||!files.has('favicon.svg')||!index.includes('href="./favicon.svg"')||
     [...index.matchAll(js)].length!==1||[...index.matchAll(css)].length!==1||
     index.includes('yandex-stage-status'))throw Error('Expected the four-file standalone build');
  const inline=(tag,pattern,attrs='')=>{
    index=index.replace(pattern,(_,name)=>{
      const content=files.get(name);
      if(!content||content.toLowerCase().includes('</'+tag))throw Error('Cannot embed '+name);
      return '<'+tag+attrs+'>'+content+'</'+tag+'>';
    });
  };
  index=index.replace('href="./favicon.svg"',()=>'href="data:image/svg+xml,'+encodeURIComponent(files.get('favicon.svg'))+'"');
  inline('style',css);
  inline('script',js,' type="module"');
  return index;
}
