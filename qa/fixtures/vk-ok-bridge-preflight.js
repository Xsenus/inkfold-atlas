/* Loopback test fixture only. This is not SDK code, a wire emulator, or an identity provider. */
(() => {
  const spec = window.__inkfoldPreflightConfig?.[location.origin];
  if (!spec || window.top === window || location.hostname !== '127.0.0.1') return;
  const {channel, nativeEvents, initMode} = spec;
  const calls = [], subscribers = new Set();
  let fulfill, reject, main, phase = 'waiting', hiddenByHost = false, pageHidden = false;
  let started = false, deadline;
  const hostHint = new URLSearchParams(location.search).get('vk_client') === 'ok' ? 'ok' : null;

  // This translates only the fixture's own callbacks into the documented public Bridge API shape.
  const bridge = {
    subscribe(fn) { subscribers.add(fn); },
    unsubscribe(fn) { subscribers.delete(fn); },
    send(method) {
      if (method !== 'VKWebAppInit') throw Error('unapproved test fixture method');
      calls.push(method);
      if (initMode === 'reject') return Promise.reject(Error('synthetic init rejected'));
      return new Promise((y,n) => { fulfill=y;reject=n; });
    },
  };

  function sync() {
    if (main) main.inert = phase !== 'ready' || hiddenByHost || pageHidden || document.hidden;
  }
  function eventHandler({detail}) {
    if (!nativeEvents || phase === 'disposed') return;
    if (detail.type === 'VKWebAppViewHide') hiddenByHost = true;
    else if (detail.type === 'VKWebAppViewRestore') hiddenByHost = false;
    else return;
    sync();
  }
  function pageHide(event) {
    pageHidden = true;
    if (!event.persisted) {
      phase = 'disposed';
      clearTimeout(deadline);
      painting.disconnect();
      bridge.unsubscribe(eventHandler);
    }
    sync();
  }
  function prevent(event) {
    if (main.inert) { event.preventDefault();event.stopImmediatePropagation(); }
  }
  function boot() {
    if (started || phase === 'disposed' || !(main = document.querySelector('main'))) return;
    started = true;
    painting.disconnect();
    for (const type of ['click','keydown','submit']) main.addEventListener(type,prevent,true);
    bridge.subscribe(eventHandler);
    sync();
    deadline = setTimeout(() => {
      if (phase === 'waiting') { phase = 'timeout';bridge.unsubscribe(eventHandler);sync(); }
    },initMode === "timeout" ? 800 : 7500);
    void bridge.send('VKWebAppInit').then(() => {
      if (phase === 'waiting') phase = 'ready';
    }, () => {
      if (phase === 'waiting') {
        phase = 'rejected';
        bridge.unsubscribe(eventHandler);
      }
    }).finally(() => { clearTimeout(deadline);sync(); });
  }
  const painting=new MutationObserver(boot);
  painting.observe(document,{childList:true,subtree:true});
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',pageHide);
  window.addEventListener('pageshow',() => { pageHidden=false;sync(); });
  window.__inkfoldFrameProbe = {
    channel, hostHint, calls,
    outcome:() => phase,
    count:() => subscribers.size,
    resolve:() => fulfill?.(),
    reject:() => reject?.(Error('synthetic rejection')),
    event:type => { for (const subscriber of subscribers) subscriber({detail:{type,data:{}}}); },
  };
})();
