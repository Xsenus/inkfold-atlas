// Pointer capture survives a scroll or a change in the available screen area.
// The preview and the release must refer to the same physical sheet.
export function watchTravel(cancel:()=>void){
  window.addEventListener('scroll',cancel,{capture:true,passive:true});
  window.addEventListener('orientationchange',cancel);
  window.visualViewport?.addEventListener('scroll',cancel);
  window.visualViewport?.addEventListener('resize',cancel);
}

export function sheetStayed(sheet:HTMLElement,at:DOMRect){
  const now=sheet.querySelector('.grid')!.getBoundingClientRect();
  return now.x===at.x&&now.y===at.y&&now.width===at.width&&now.height===at.height;
}
