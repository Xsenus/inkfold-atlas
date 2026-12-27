// One short mono buffer per gesture. The contact of the press lands at 160 ms.
const lengths = {select: 90, rotate: 145, press: 310, win: 780, undo: 235, hint: 165, page: 325, toggle: 115};
type Cue = keyof typeof lengths;
const rate = 24000;
const samples = (ms: number) => Math.round(ms * rate / 1000);

function render(context: AudioContext, cue: Cue, variation: number) {
  const buffer = context.createBuffer(1, samples(lengths[cue]), rate);
  const pcm = buffer.getChannelData(0);

  // The damped resonances of the plate, the press bed and the finishing bell.
  function strike(at: number, ms: number, hz: number, volume: number) {
    const start = samples(at), count = samples(ms);
    const step = 2 * Math.PI * hz / rate;
    for (let i = 0; i < count; i++) {
      const level = Math.exp(-6 * i / count) * Math.min(1, i / 24, (count - i) / 48);
      const phase = step * i;
      pcm[start + i] += volume * level * (Math.sin(phase) + .35 * level * Math.sin(2.63 * phase));
    }
  }

  // Difference of two low-pass filters. Dark rubber and bright paper share the
  // same friction model, with the second cutoff moving as the sheet bends.
  function rub(at: number, ms: number, brightness: number, volume: number) {
    const start = samples(at), count = samples(ms);
    let dark = 0, light = 0;
    for (let i = 0; i < count; i++) {
      const x = i / count, edge = Math.sin(Math.PI * x);
      const noise = Math.random() * 2 - 1;
      dark += (noise - dark) * brightness * .22;
      light += (noise - light) * brightness * (.55 + .45 * edge);
      pcm[start + i] += volume * edge * (light - dark);
    }
  }

  switch (cue) {
    case 'select':
      rub(0, 46, .55, .16);
      strike(12, 70, 420, .15);
      strike(27, 32, 1070, .065);
      break;
    case 'rotate':
      rub(0, 110, .44, .16);
      for (const t of [0, 38, 69]) strike(t, 24, 850, .08);
      strike(94, 51, 510, .16);
      break;
    case 'press':
    case 'win':
      strike(0, 67, 367, .11);
      rub(0, 162, .14, .42);
      rub(137, 44, .48, .25);
      strike(160, 148, 112, .21);
      strike(166, 93, 275, .12);
      strike(244, 61, 486, .09);
      if (cue === 'win') {
        rub(231, 160, .53, .09);
        strike(270, 500, 652, .092);
        strike(270, 420, 978, .049);
        strike(270, 295, 1630, .029);
      }
      break;
    case 'undo':
      rub(0, 164, .7, .14);
      for (const t of [18, 63, 97, 120, 137, 152]) rub(t, 18, .94, .18);
      strike(166, 67, 302, .106);
      break;
    case 'page':
      rub(0, 155 + variation * 16, .75, .14);
      rub(82 + variation * 24, 189, .33, .23);
      strike(221 + variation * 10, 84, 183, .086);
      break;
    case 'hint':
      rub(0, 60, .57, .12);
      strike(28, 74, 964, .081);
      strike(85, 80, 964, .052);
      break;
    case 'toggle':
      strike(0, 70, 588, .119);
      strike(33, 80, 1176, .067);
      break;
  }
  // Leave headroom even when three impacts coincide.
  for (let i = 0; i < pcm.length; i++) pcm[i] = .29 * Math.tanh(pcm[i] / .29);
  return buffer;
}

export function createWorkshopSound(blocked: () => boolean) {
  let context: AudioContext | undefined;
  let page = 0, leaving = false, request = 0;
  const cache = new Map<string, AudioBuffer>();
  const voices = new Set<AudioBufferSourceNode>();
  const quiet = () => leaving || document.hidden || document.body.inert || blocked();

  function release(source: AudioBufferSourceNode) {
    voices.delete(source);
    source.onended = null;
    source.disconnect();
  }

  function silence() {
    ++request;
    const old = context;
    context = undefined;
    for (const source of voices) release(source);
    if (old && old.state !== 'closed') void old.close().catch(() => {});
  }

  async function play(cue: Cue) {
    if (quiet()) return;
    const ticket = ++request;
    try {
      const ac = context ??= new AudioContext();
      await ac.resume();
      // A late resume must never replay a previous move or a muted sound.
      if (ticket !== request || ac.state !== 'running' || quiet()) return;
      const variation = cue === 'page' ? page++ % 3 : 0;
      const key = cue + variation;
      let buffer = cache.get(key);
      if (!buffer) {
        buffer = render(ac, cue, variation);
        cache.set(key, buffer);
      }
      // Keep a burst of rapid keyboard repeats below full scale.
      if (voices.size >= 3) {
        const oldest = voices.values().next().value!;
        oldest.stop();
        release(oldest);
      }
      const source = ac.createBufferSource();
      source.buffer = buffer;
      source.connect(ac.destination);
      source.onended = () => release(source);
      source.start();
      voices.add(source);
    } catch {
      // Unavailable or denied Web Audio must never interfere with a move.
    }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });
  window.addEventListener('xsen-channel-pause', silence);
  window.addEventListener('pagehide', () => { leaving = true; silence(); });
  window.addEventListener('pageshow', () => { leaving = false; });
  return {play, silence};
}
