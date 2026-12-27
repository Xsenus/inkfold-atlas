import type {Ink} from './core.js';

// Milliseconds. The contact of the press lands at 160 ms.
const lengths = {
  select: 90, rotate: 145, press: 310, win: 780, undo: 235, hint: 165, page: 325, toggle: 115,
  compare: 315, restore: 455, shelve: 365, map: 540, master: 900, journey: 1090,
};
type Cue = keyof typeof lengths;
const colored = new Set<Cue>(['select', 'rotate', 'press', 'win', 'master', 'journey']);
const random = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

function instruments(buffer: AudioBuffer) {
  const pcm = buffer.getChannelData(0);
  const samples = (ms: number) => Math.round(ms * buffer.sampleRate / 1000);
  const radians = 2 * Math.PI / buffer.sampleRate;

  // The damped resonances of the plate, press bed and finishing bell.
  function strike(at: number, ms: number, hz: number, volume: number) {
    const start = samples(at), count = samples(ms);
    const step = radians * hz;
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

  function sweep(at: number, ms: number, from: number, to: number, volume: number) {
    const start = samples(at), count = samples(ms);
    let phase = 0;
    for (let i = 0; i < count; i++) {
      const x = i / count;
      phase += radians * (from + x * (to - from));
      pcm[start + i] += volume * Math.sin(Math.PI * x) * Math.sin(phase);
    }
  }
  return {pcm, strike, rub, sweep};
}

// Blue has a wet suction sound, vermilion is granular and black rolls on heavy felt.
const inks = {
  B: {latch: 420, bed: 115, grain: .34},
  O: {latch: 681, bed: 148, grain: .71},
  K: {latch: 292, bed: 89, grain: .18},
};
function render(context: AudioContext, cue: Cue, variation: number, ink: Ink) {
  const buffer = context.createBuffer(1, lengths[cue] * 24, 24000);
  const {pcm, strike, rub, sweep} = instruments(buffer);
  const {latch, bed, grain} = inks[ink];
  switch (cue) {
    case 'select':
      rub(0, 46, grain, .16);
      strike(12, 70, latch, .15);
      strike(27, 32, latch * 2.54, .065);
      break;
    case 'rotate':
      rub(0, 110, grain, .15);
      for (const t of [0, 38, 69]) strike(t, 24, latch * 2.03, .08);
      strike(94, 51, latch * 1.21, .16);
      break;
    case 'press':
    case 'win':
    case 'master':
    case 'journey':
      strike(0, 67, 367, .11);
      rub(0, 162, .14, .42);
      rub(137, 44, grain, .21);
      strike(160, 148, bed, .21);
      strike(166, 93, 275, .12);
      if (ink === 'B') sweep(195, 57, 298, 712, .045);
      if (ink === 'O') for (const t of [41, 55, 78, 84, 98, 106, 111, 114]) rub(t, 9, .93, .15);
      if (ink === 'K') strike(193, 116, 185, .116);
      strike(244, 61, latch, .09);
      if (cue !== 'press') {
        rub(231, 160, .53, .09);
        strike(270, 500, 652, .092);
        strike(270, 420, 978, .049);
        strike(270, 295, 1630, .029);
      }
      if (cue === 'master') {
        // A brass badge pressed into card. The pin clicks shut after the die lifts.
        rub(358, 157, .37, .116);
        strike(465, 144, 192, .127);
        strike(468, 415, 1436, .067);
        strike(470, 193, 2511, .036);
        rub(599, 91, .81, .058);
        strike(674, 64, 816, .074);
        strike(685, 131, 1642, .043);
      }
      if (cue === 'journey') {
        // The stack settles under a heavy cover. A sprung catch snaps into place.
        rub(331, 362, .26, .176);
        for (const t of [356, 431, 478, 519, 551, 573, 591]) rub(t, 41, .77, .078);
        strike(633, 316, 104, .159);
        strike(641, 186, 217, .085);
        rub(611, 112, .41, .134);
        strike(813, 87, 576, .102);
        strike(828, 255, 1183, .047);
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
    case 'map':
      // Two folds open in opposite directions and a weighted corner lands.
      rub(0, 182, .69, .13);
      strike(91, 92, 217, .076);
      rub(115, 295, .42, .175);
      for (const t of [175, 198, 238, 290]) rub(t, 24, .85, .094);
      strike(352, 176, 148, .105);
      strike(390, 142, 857, .053);
      break;
    case 'compare':
      rub(0, 145, .44, .16);
      rub(51, 157, .65, .12);
      strike(176, 137, 1293, .065);
      strike(182, 89, 2310, .024);
      break;
    case 'shelve':
      rub(0, 234, .31, .23);
      rub(102, 145, .76, .087);
      strike(221, 140, 151, .147);
      strike(266, 80, 447, .085);
      break;
    case 'restore':
      strike(0, 86, 447, .087);
      rub(31, 282, .43, .16);
      for (const t of [97, 143, 182, 214, 233]) rub(t, 24, .8, .084);
      rub(235, 173, .2, .2);
      strike(329, 120, 213, .106);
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

type Room = 0 | 1 | 2;
function air(context: AudioContext, room: Room) {
  const buffer = context.createBuffer(1, 53600, 16000);
  const pcm = buffer.getChannelData(0);
  const cutoff = [.098, .27, .049][room];
  const volume = [.029, .016, .032][room];
  for (let i = 0; i < pcm.length; i++) pcm[i] = random(-1, 1);
  // Warm both filters from the tail to avoid a periodic step at the loop seam.
  let low = 0, high = 0;
  for (let i = -768; i < pcm.length; i++) {
    const sample = pcm[i < 0 ? pcm.length + i : i];
    low += (sample - low) * .009;
    high += (sample - high) * cutoff;
    if (i >= 0) pcm[i] = Math.max(-.012, Math.min(.012, (high - low) * volume));
  }
  return buffer;
}

// A new stereo event each time. The air is the only loop, with no periodic calls or chimes.
function detail(context: AudioContext, room: Room) {
  const buffer = context.createBuffer(2, 41600, 16000);
  const {pcm, strike, rub, sweep} = instruments(buffer);
  if (room === 0) {
    // A passing tram. Wheel pairs reach the same rail joint in quick succession.
    rub(0, 2600, .105, .08);
    sweep(100, 2300, 139, 108, .009);
    for (let t = 240; t < 2200; t += random(440, 530)) {
      const gain = .034 * Math.sin(Math.PI * t / 2600);
      for (const offset of [0, 91]) {
        strike(t + offset, 164, 169, gain);
        strike(t + offset + 9, 90, 663, gain * .33);
      }
    }
    if (Math.random() < .54) {
      const t = random(310, 930);
      strike(t, 934, 896, .016);
      strike(t, 567, 1511, .009);
    }
  } else if (room === 1) {
    // Leaves brushing against the glass and water dropping off them.
    rub(0, 1740, .47, .026);
    rub(480, 2110, .29, .038);
    for (let t = random(50, 460); t < 2360; t += random(280, 1000)) {
      const f = random(686, 1500);
      strike(t, 156, f, .014);
      sweep(t, 38, f, f * 1.8, .022);
      rub(t + 12, 74, .94, .016);
    }
  } else {
    // Gust at the dome and a cricket rubbing its wings in short bursts.
    rub(0, 2600, .075, .068);
    const f = random(3330, 4000);
    for (let t = random(85, 670); t < 2090; t += random(549, 1234)) {
      const count = Math.floor(random(5, 12));
      for (let i = 0; i < count; i++)
        sweep(t + i * 32, 24, f, f - 160, .008 * Math.sin(Math.PI * (i + 1) / (count + 1)));
    }
  }
  const right = buffer.getChannelData(1);
  const side = random(-.55, .55);
  for (let i = 0; i < pcm.length; i++) {
    const pan = room === 0 ? (i / pcm.length - .5) * 1.24 : side;
    const sample = pcm[i] / (1 + Math.abs(pcm[i]) / .045);
    right[i] = sample * (.7 + .5 * pan);
    pcm[i] = sample * (.7 - .5 * pan);
  }
  return buffer;
}

function ramp(gain: AudioParam, now: number, volume: number) {
  // Read the value at the playhead before replacing an unfinished slider ramp.
  const current = gain.value;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(current, now);
  gain.linearRampToValueAtTime(volume, now + .04);
}

function startRoom(ac: AudioContext, room: Room, quiet: () => boolean, volume: number) {
  const bus = ac.createGain();
  const wind = ac.createBufferSource();
  wind.buffer = air(ac, room);
  wind.loop = true;
  wind.connect(bus);
  bus.connect(ac.destination);
  bus.gain.setValueAtTime(0, ac.currentTime);
  bus.gain.linearRampToValueAtTime(volume, ac.currentTime + .55);
  wind.start();
  let accent: AudioBufferSourceNode | undefined;
  let pending: number | undefined, stopped = false;
  function next(delay: number) {
    const when = ac.currentTime + delay;
    // Leave the gesture and the next frame free to play the press animation.
    if (window.requestIdleCallback) {
      pending = window.requestIdleCallback(() => schedule(when), {timeout: 300});
    } else schedule(when);
  }
  function schedule(when: number) {
    pending = undefined;
    if (stopped || quiet() || ac.state !== 'running') return;
    try {
      const node = ac.createBufferSource();
      node.buffer = detail(ac, room);
      node.connect(bus);
      node.onended = () => {
        node.disconnect();
        if (accent === node) next(random(2.8, 8.5));
      };
      node.start(Math.max(ac.currentTime, when));
      accent = node;
    } catch { /* The room can stay quiet on low-memory devices. */ }
  }
  next(.45);
  function stop(immediate = false) {
    // Invalidate the successor before stopping even a not-yet-started event.
    stopped = true;
    if (pending !== undefined) window.cancelIdleCallback?.(pending);
    const old = accent;
    accent = undefined;
    if (old) old.onended = null;
    const release = () => { wind.disconnect(); old?.disconnect(); bus.disconnect(); };
    if (immediate || ac.state !== 'running') {
      wind.stop();
      old?.stop();
      release();
      return;
    }
    const now = ac.currentTime;
    const volume = bus.gain.value;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(volume, now);
    bus.gain.linearRampToValueAtTime(0, now + .05);
    wind.onended = release;
    wind.stop(now + .05);
    old?.stop(now + .05);
  }
  return {stop, setVolume: (v: number) => ramp(bus.gain, ac.currentTime, v)};
}

export function createWorkshopSound(blocked: () => boolean) {
  let context: AudioContext | undefined;
  let effectsBus: GainNode | undefined;
  let effects = 1, atmosphere = 1, muteVersion = 0;
  let page = 0, leaving = false, request = 0;
  let room: Room | undefined;
  let background: ReturnType<typeof startRoom> | undefined;
  const cache = new Map<string, AudioBuffer>();
  const voices = new Set<AudioBufferSourceNode>();
  const quiet = () => leaving || document.hidden || document.body.inert || blocked();

  function release(source: AudioBufferSourceNode) {
    voices.delete(source);
    source.onended = null;
    source.disconnect();
  }

  function setAmbience(enabled: boolean, edition: number) {
    const next = enabled && (edition === 0 || edition === 1 || edition === 2) ? edition : undefined;
    if (room === next) return;
    background?.stop();
    background = undefined;
    room = next;
  }

  function ensureRoom(ac: AudioContext) {
    if (room !== undefined && atmosphere > 0 && !background)
      background = startRoom(ac, room, quiet, atmosphere);
  }

  function setMix(fx: number, ambience: number) {
    const clamp = (v: number) => Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
    const beforeFx = effects, beforeAir = atmosphere;
    effects = clamp(fx);
    atmosphere = clamp(ambience);
    if (beforeFx && !effects) ++muteVersion;
    if (!context) return;
    try {
      if (effectsBus && effects !== beforeFx) {
        if (voices.size) ramp(effectsBus.gain, context.currentTime, effects);
        else {
          // A silent bus can retain a stale gain.value until the next gesture.
          effectsBus.gain.cancelScheduledValues(context.currentTime);
          effectsBus.gain.setValueAtTime(effects, context.currentTime);
        }
        // A muted award must not resume halfway through after raising the slider.
        if (!effects) for (const source of voices) source.stop(context.currentTime + .04);
      }
      if (atmosphere === beforeAir) return;
      if (!atmosphere) {
        background?.stop();
        background = undefined;
      } else if (background) {
        background.setVolume(atmosphere);
      } else if (!quiet() && context.state === 'running') {
        ensureRoom(context);
      }
    } catch { /* Audio hardware can disappear mid-gesture. Keep the settings. */ }
  }

  function silence() {
    ++request;
    const old = context;
    context = undefined;
    background?.stop(true);
    background = undefined;
    for (const source of voices) release(source);
    effectsBus?.disconnect();
    effectsBus = undefined;
    if (old && old.state !== 'closed') void old.close().catch(() => {});
  }

  async function play(cue: Cue, ink: Ink = 'B') {
    if (quiet() || (!effects && (!atmosphere || room === undefined))) return;
    const effectVersion = effects ? muteVersion : undefined;
    const ticket = ++request;
    try {
      const ac = context ??= new AudioContext();
      await ac.resume();
      // A late resume must never replay a previous move or a muted sound.
      if (ticket !== request || ac.state !== 'running' || quiet()) return;
      if (effectVersion !== muteVersion) {
        ensureRoom(ac);
        return;
      }
      const color = colored.has(cue) ? ink : 'B';
      const variation = cue === 'page' ? page++ % 3 : 0;
      const key = cue + color + variation;
      let buffer = cache.get(key);
      if (!buffer) {
        buffer = render(ac, cue, variation, color);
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
      if (!effectsBus) {
        effectsBus = ac.createGain();
        effectsBus.gain.setValueAtTime(effects, ac.currentTime);
        effectsBus.connect(ac.destination);
      }
      source.connect(effectsBus);
      source.onended = () => release(source);
      source.start();
      voices.add(source);
      ensureRoom(ac);
    } catch {
      // Unavailable or denied Web Audio must never interfere with a move.
    }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });
  window.addEventListener('xsen-channel-pause', silence);
  window.addEventListener('pagehide', () => { leaving = true; silence(); });
  window.addEventListener('pageshow', () => { leaving = false; });
  return {play, silence, setAmbience, setMix};
}
