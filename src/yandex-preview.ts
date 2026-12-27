// Only the explicitly selected Yandex archive preview includes this module.
type EventName='game_api_pause'|'game_api_resume';
type Sdk={
  features:{LoadingAPI:{ready():void};GameplayAPI:{start():void;stop():void}};
  environment?:{i18n?:{lang?:unknown}};
  on(name:EventName,dispatch:()=>void):void;
  off(name:EventName,dispatch:()=>void):void;
};
type GameWindow=Window&{YaGames?:{init():Promise<Sdk>}};

export function installYandexPreview(initiallyPlaying:boolean, silence:()=>void, restore:()=>void){
  const main=document.querySelector('main')!;
  const status=document.querySelector<HTMLElement>('#yandex-stage-status')!;
  const text=status.querySelector<HTMLElement>('span')!;
  const restart=status.querySelector<HTMLAnchorElement>('a')!;
  let sdk:Sdk|undefined, listening=false, syncing=false, resync=false, ready=false, marked=false, paused=false, pageHidden=false, done=false, failed=false;
  let playing=initiallyPlaying, previous:HTMLElement|null=null;
  let pauseHook=false,resumeHook=false;
  function block(message:string, recover=false){
    const wasInteractive=!main.inert;
    if(wasInteractive){
      const active=document.activeElement;
      if(active instanceof HTMLElement&&main.contains(active))previous=active;
    }
    main.inert=true;
    // Modal dialogs escape ancestor inertness. A terminal error must also
    // release their focus trap so the restart link remains reachable.
    for(const dialog of main.querySelectorAll<HTMLDialogElement>('dialog[open]')){
      if(recover)dialog.close();
      else dialog.inert=true;
    }
    text.textContent=message;
    restart.hidden=!recover;
    status.hidden=false;
    if(wasInteractive){try{silence()}catch{/* Media cleanup must not reopen input. */}}
    if(recover)restart.focus({preventScroll:true});
  }
  function unbind(){
    if(pauseHook){try{sdk?.off('game_api_pause',pause)}catch{}pauseHook=false}
    if(resumeHook){try{sdk?.off('game_api_resume',resume)}catch{}resumeHook=false}
  }
  function fail(){
    if(failed||done)return;
    failed=true;
    const needsStop=marked;
    marked=false;
    block('Игровая платформа недоступна. Обновите страницу, чтобы попробовать снова.',true);
    // A signal can apply before throwing. Try once, with input and reentry already blocked.
    if(needsStop){try{sdk?.features.GameplayAPI.stop()}catch{/* SDK state remains unknown. */}}
    unbind();
  }
  function sync(){
    if(failed||done||!sdk||!listening)return;
    if(syncing){resync=true;return}
    syncing=true;
    const interactive=!(paused||pageHidden||document.hidden);
    try{
      if(interactive){
        if(main.inert)for(const dialog of main.querySelectorAll<HTMLDialogElement>('dialog[open]'))dialog.inert=false;
        main.inert=false;
        status.hidden=true;
        if(previous?.isConnected)previous.focus({preventScroll:true});
        previous=null;
        if(!ready){sdk.features.LoadingAPI.ready();ready=true;restore()}
        if(resync)return;
      }else{
        block('Игра на паузе. Вернитесь в мастерскую, чтобы продолжить.');
      }
      const mark=ready&&interactive&&playing;
      if(mark!==marked){
        if(mark){
          marked=true;
          sdk.features.GameplayAPI.start();
        }else{
          sdk.features.GameplayAPI.stop();
          marked=false;
        }
      }
    }catch{fail()}
    finally{
      syncing=false;
      if(resync){resync=false;sync()}
    }
  }
  function pause(){paused=true;sync()}
  function resume(){paused=false;sync()}
  function hide(event:PageTransitionEvent){
    pageHidden=true;sync();
    if(!event.persisted){
      done=true;unbind();clearTimeout(deadline);
      document.removeEventListener('visibilitychange',sync);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',show);
    }
  }
  function show(){pageHidden=false;sync()}
  // inert blocks real focus/pointer input; this also stops dispatched click/submit on a suspended game.
  function preventWhileBlocked(event:Event){if(main.inert){event.preventDefault();event.stopImmediatePropagation()}}
  for(const name of ['click','keydown','submit','cancel'])main.addEventListener(name,preventWhileBlocked,true);
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',hide);
  window.addEventListener('pageshow',show);
  const script=document.createElement('script');
  const deadline=window.setTimeout(fail,8000);
  script.src='/sdk.js';
  script.async=true;
  script.onerror=()=>{clearTimeout(deadline);fail()};
  script.onload=async()=>{
    if(failed||done)return;
    try{
      const init=(window as GameWindow).YaGames;
      if(!init||typeof init.init!=='function')throw new Error('Yandex Games SDK missing');
      const connected=await init.init();
      if(failed||done)return;
      if(typeof connected.features?.LoadingAPI?.ready!=='function'||
         typeof connected.features?.GameplayAPI?.start!=='function'||
         typeof connected.features?.GameplayAPI?.stop!=='function'||
         typeof connected.on!=='function'||typeof connected.off!=='function')throw new Error('Incomplete SDK lifecycle');
      sdk=connected;
      const language=connected.environment?.i18n?.lang;
      // The entire 1,000-order campaign currently ships only in Russian.
      document.documentElement.lang=language==='ru'?language:'ru';
      pauseHook=true;connected.on('game_api_pause',pause);
      resumeHook=true;connected.on('game_api_resume',resume);
      listening=true;
      clearTimeout(deadline);sync();
    }catch{clearTimeout(deadline);fail()}
  };
  document.head.append(script);
  return {
    update(isPlaying:boolean){playing=isPlaying;sync()},
    isBlocked(){return main.inert},
  };
}
