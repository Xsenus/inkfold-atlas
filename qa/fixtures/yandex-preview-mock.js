// Synthetic QA fixture, served only on loopback by yandex-preview-browser.py.
(() => {
  const fixture = window.__mockYandex;
  const listeners = new Map();
  const calls = [];
  let finish, active = false;
  const throwsStart = fixture.mode === 'throw-start' || fixture.mode === 'throw-start-stop';
  const pairedEvents = () => {
    listeners.get('game_api_pause')?.();
    listeners.get('game_api_resume')?.();
  };
  const sdk = {
    environment: {i18n: {lang: fixture.language}},
    features: {
      LoadingAPI: {ready() {
        const interactive = !document.querySelector('main').inert && document.querySelector('#yandex-stage-status').hidden;
        const controls = document.querySelector('#plates button') &&
          (!document.querySelector('#press').disabled || !document.querySelector('#undo').disabled);
        if (!interactive || !controls) throw Error('ready raised before real game controls');
        calls.push('ready');
      }},
      GameplayAPI: {
        start() {
          calls.push('start');
          active = true;
          if (throwsStart) {
            pairedEvents();
            throw Error('fixture start partially applied before error');
          }
        },
        stop() {
          calls.push('stop');
          if (throwsStart) {
            if (!document.querySelector('main').inert) calls.push('unexpected gameplay input');
            pairedEvents();
            if (fixture.mode === 'throw-start-stop') throw Error('fixture stop did not acknowledge');
          }
          active = false;
        },
      },
    },
    on(name, fn) { if (listeners.has(name)) throw Error('duplicate subscription'); listeners.set(name, fn); },
    off(name, fn) { if (listeners.get(name) === fn) { listeners.delete(name);calls.push('off:'+name); } },
  };
  window.YaGames = {init() {
    calls.push('init');
    if (fixture.mode === 'reject') return Promise.reject(Error('fixture rejected init'));
    if (fixture.mode === 'malformed') return Promise.resolve({features:{LoadingAPI:{ready:sdk.features.LoadingAPI.ready}}});
    if (fixture.mode === 'held' || fixture.mode === 'timeout') return new Promise(resolve => {finish=resolve;});
    return Promise.resolve(sdk);
  }};
  window.__probe12 = {
    calls, active() { return active; }, finish() { if (finish) finish(sdk); },
    emit(name) { listeners.get(name)?.(); }, count() { return listeners.size; },
  };
})();
