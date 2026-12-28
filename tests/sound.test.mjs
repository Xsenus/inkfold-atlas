import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkshopSound} from '../.test-build/sound.js';

function fixture(output = 'stereo') {
  globalThis.document = Object.assign(new EventTarget(), {hidden: false, body: {inert: false}});
  globalThis.window = new EventTarget();
  const contexts = [], played = [], active = new Set(), buses = new Set();
  globalThis.AudioContext = class {
    state = 'running';
    currentTime = 1;
    destination = {channelCount: output === 'mono' ? 1 : 2};
    constructor() { contexts.push(this); }
    async resume() {}
    async close() { this.state = 'closed'; }
    createBuffer(channels, length, sampleRate) {
      if (channels === 2 && output === 'rejectStereo') throw Error('Only mono buffers available');
      const data = Array.from({length: channels}, () => new Float32Array(length));
      return {channels, numberOfChannels: channels, length, sampleRate, duration: length/sampleRate,
        getChannelData: i => data[i]};
    }
    createGain() {
      const gain = {
        setValueAtTime(v) { this.value = v; },
        linearRampToValueAtTime(v, t) { this.value = v; this.until = t; },
        cancelScheduledValues() {}
      };
      return {gain, connect() { buses.add(this); }, disconnect() { buses.delete(this); }};
    }
    createBufferSource() {
      return {
        connect(output) { this.output = output; active.add(this); },
        disconnect() { active.delete(this); },
        start(time) { this.time = time; played.push(this.buffer); },
        stop(time) { this.end = time; }
      };
    }
  };
  const settings = {blocked: false};
  const sound = createWorkshopSound(() => settings.blocked);
  return {sound, settings, contexts, played, active, buses};
}

// Compare timbres under the same input noise without recording every draw.
function repeatNoise(t) {
  const original = Math.random;
  t.after(() => { Math.random = original; });
  let seed;
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2**32;
  return value => { seed = value; };
}

test('gestures have bounded non-silent mono samples and reuse a small cache', async () => {
  const {sound, played, active, contexts} = fixture();
  const cues = ['select','select','rotate','rotate','press','win','undo','hint','page','page','page','toggle'];
  for (const cue of [...cues, ...cues, ...cues]) {
    await sound.play(cue);
    assert.equal(active.size, 1);
    [...active][0].onended();
    assert.equal(active.size, 0);
  }
  assert.equal(contexts.length, 1);
  assert.equal(new Set(played).size, cues.length + 3);
  let bytes = 0;
  for (const [i, buffer] of played.slice(0, cues.length).entries()) {
    assert.equal(played[i + 2 * cues.length], buffer);
    const pcm = buffer.getChannelData(0);
    bytes += pcm.byteLength;
    assert.equal(buffer.channels, 1);
    assert.ok(pcm.length < buffer.sampleRate);
    assert.ok(pcm.every(v => Number.isFinite(v) && Math.abs(v) <= .3));
    assert.ok(pcm.some(v => Math.abs(v) > .04));
    assert.ok(Math.abs(pcm[0]) < .001 && Math.abs(pcm.at(-1)) < .001);
  }
  assert.ok(bytes < 300 * 1024);
});

test('ink-specific sounds, comparison and archive occupy a bounded, reusable cache', async () => {
  const {sound, played} = fixture();
  const playAll = async () => {
    for (const cue of ['select', 'rotate', 'press', 'win', 'master', 'journey', 'select', 'rotate', 'press']) {
      for (const ink of ['B', 'O', 'K']) await sound.play(cue, ink);
    }
    for (const cue of ['undo','hint','undo','hint','toggle','compare','shelve','restore','map','page','page','page'])
      await sound.play(cue);
  };
  await playAll();
  const unique = new Set(played);
  assert.equal(unique.size, 39);
  assert.equal(played.reduce((bytes, b) => bytes + b.length * 4, 0), 1453920);
  for (const b of unique) {
    const pcm = b.getChannelData(0);
    assert.ok(pcm.every(v => Math.abs(v) <= .29));
    assert.ok(pcm.some(v => Math.abs(v) > .04));
    assert.ok(Math.abs(pcm[0]) < .001 && Math.abs(pcm.at(-1)) < .001);
  }
  // Compare isolated resonances after the noisy attack, not random friction.
  for (const [cue, ms] of [48, 112, 185, 185, 185, 185, 48, 112, 185].entries()) {
    const timbres = played.slice(3*cue, 3*cue+3).map(b => b.getChannelData(0).slice(ms*24, ms*24+30).join());
    assert.equal(new Set(timbres).size, 3);
  }
  await playAll();
  assert.equal(played.length, 78);
  assert.ok(played.every(b => unique.has(b)));
});

test('each pigment cycles its own two grips and tooth patterns at the original contact time', async () => {
  const {sound, played} = fixture();
  for (const cue of ['select', 'rotate']) {
    for (const ink of ['B', 'O', 'K', 'B', 'B', 'K', 'O']) await sound.play(cue, ink);
    const [blue, orange, black, blue2, again, black2, orange2] = played.slice(-7);
    assert.equal(blue, again);
    for (const [one, two] of [[blue,blue2], [orange,orange2], [black,black2]]) {
      assert.equal(one.duration, cue === 'select' ? .09 : .145);
      assert.equal(two.duration, one.duration);
      const start = (cue === 'select' ? 48 : 112) * 24;
      assert.notDeepEqual(one.getChannelData(0).slice(start), two.getChannelData(0).slice(start));
    }
  }
});

test('three glass timbres, the pin and the opening window are distinct, level and cached', async () => {
  const {sound, played} = fixture();
  const play = async ink => {
    for (const color of ['B','O','K']) await sound.play('glass', color);
    await sound.play('align', ink);
    await sound.play('illuminate', ink);
  };
  await play('B');
  assert.deepEqual(played.map(b => b.duration), [.25,.25,.25,.445,1.135]);
  // Compare only the free glass response after the randomized felt has stopped.
  const rings = played.slice(0,3).map(b => b.getChannelData(0).slice(160*24,180*24).join());
  assert.equal(new Set(rings).size, 3);
  const levels = [];
  let bytes = 0;
  for (const b of played) {
    for (let c=0; c<b.numberOfChannels; c++) {
      const pcm = b.getChannelData(c);
      bytes += pcm.byteLength;
      const rms = Math.sqrt(pcm.reduce((sum, v) => sum + v*v, 0) / pcm.length);
      assert.ok(rms > .019 && rms < .045);
      assert.ok(pcm.every(v => Number.isFinite(v) && Math.abs(v) <= .29));
      assert.equal(pcm[0], 0);
      assert.equal(pcm.at(-1), 0);
      levels.push(rms);
    }
  }
  assert.ok(Math.max(...levels) / Math.min(...levels) < 1.5);
  assert.equal(bytes, 332640);
  const left = played[4].getChannelData(0), right = played[4].getChannelData(1);
  assert.deepEqual(left.slice(0,225*24), right.slice(0,225*24));
  assert.ok(left.some((v,i) => Math.abs(v-right[i]) > .02));
  assert.ok(left.slice(850*24).some(v => Math.abs(v) > .005));
  await play('K');
  assert.equal(played.length, 10);
  assert.ok(played.slice(5).every((b,i) => b === played[i]));
});

test('a glass victory survives mono fallback and a burst of turns stops on mute or pause', async () => {
  for (const output of ['stereo', 'mono', 'rejectStereo']) {
    const {sound, played, active, contexts, buses} = fixture(output);
    for (let i=0; i<9; i++) await sound.play('glass', 'O');
    await sound.play('align');
    await sound.play('illuminate');
    assert.equal(active.size, 3);
    assert.equal(played.length, 11);
    const victory = played.at(-1);
    assert.equal(victory.numberOfChannels, output === 'stereo' ? 2 : 1);
    assert.ok(victory.getChannelData(0).slice(540*24,600*24).some(v => Math.abs(v) > .08));
    sound.setMix(0,1);
    assert.ok([...active].every(s => s.end === contexts[0].currentTime+.04));
    await sound.play('glass');
    assert.equal(played.length, 11);
    sound.setMix(1,1);
    const pending = sound.play('illuminate');
    window.dispatchEvent(new Event('xsen-channel-pause'));
    await pending;
    assert.equal(played.length, 11);
    assert.equal(contexts[0].state, 'closed');
    assert.equal(active.size, 0);
    assert.equal(buses.size, 0);
  }
});

test('poster delivery, proofs and loose sheets have bounded levels and reuse nine short clips', async () => {
  const {sound, played} = fixture();
  const run = async () => {
    await sound.play('poster');
    for (const ink of ['B', 'O', 'K']) await sound.play('proof', ink);
    for (let i = 0; i < 3; i++) await sound.play('peel');
    for (let i = 0; i < 2; i++) await sound.play('collect');
  };
  await run();
  const clips = [...played];
  assert.equal(new Set(clips).size, 9);
  assert.deepEqual(clips.map(b => b.length / 24), [735, 185, 185, 185, 265, 265, 265, 135, 135]);
  let bytes = 0;
  for (const buffer of clips) {
    assert.equal(buffer.numberOfChannels, 1);
    assert.equal(buffer.sampleRate, 24000);
    const pcm = buffer.getChannelData(0);
    bytes += pcm.byteLength;
    const rms = Math.sqrt(pcm.reduce((s, v) => s + v*v, 0) / pcm.length);
    assert.ok(rms > .01 && rms < .05);
    assert.ok(pcm.every(v => Math.abs(v) <= .29));
    assert.equal(pcm[0], 0);
    assert.equal(pcm.at(-1), 0);
  }
  assert.equal(bytes, 226080);
  // The padded stop lasts beyond the cloth scrape. Compare only that deterministic tail.
  const stops = clips.slice(1, 4).map(b => b.getChannelData(0).slice(146*24, 151*24).join());
  assert.equal(new Set(stops).size, 3);
  await run();
  assert.equal(played.length, 18);
  assert.ok(clips.every((b, i) => played[i+9] === b));
});

test('manual browsing cannot advance the peel cycle or pile up a layer replay', async () => {
  const {sound, played, active, contexts} = fixture();
  const layers = [], cards = [];
  for (let i = 0; i < 6; i++) {
    await sound.play('peel');
    layers.push(played.at(-1));
    const [source] = active;
    assert.equal(active.size, 1);
    assert.ok(source.buffer.duration < .3);
    const before = played.length;
    source.onended();
    contexts[0].currentTime += .9;
    assert.equal(played.length, before);
    assert.equal(active.size, 0);
    if (i % 2 === 0) {
      await sound.play('collect');
      cards.push(played.at(-1));
      [...active][0].onended();
    }
  }
  assert.equal(new Set(layers).size, 3);
  assert.ok(layers.slice(3).every((b, i) => b === layers[i]));
  assert.notEqual(cards[0], cards[1]);
  assert.equal(cards[0], cards[2]);
});

test('rapid poster gestures leave headroom alongside the room and stop on a platform pause', async () => {
  const {sound, active, buses, contexts, played} = fixture();
  sound.setAmbience(true, 0);
  for (const cue of ['poster', 'proof', 'collect', 'peel', 'proof', 'poster']) await sound.play(cue);
  assert.equal(active.size, 5);
  // Sum the absolute peaks per source, allowing even worst-case coincident attacks.
  let bound = 0;
  for (const {buffer} of active) {
    let peak = 0;
    for (let i = 0; i < buffer.numberOfChannels; i++) {
      for (const value of buffer.getChannelData(i)) peak = Math.max(peak, Math.abs(value));
    }
    bound += peak;
  }
  assert.ok(bound < 1);
  const count = played.length, pending = sound.play('peel');
  window.dispatchEvent(new Event('xsen-channel-pause'));
  await pending;
  assert.equal(contexts[0].state, 'closed');
  assert.equal(active.size, 0);
  assert.equal(buses.size, 0);
  sound.setMix(0, 0);
  await sound.play('poster');
  assert.equal(contexts.length, 1);
  assert.equal(played.length, count);
});

test('awards preserve the same ink and contact timing, with distinct finishing sounds', async () => {
  const {sound, played} = fixture();
  for (const ink of ['B', 'O', 'K']) {
    for (const cue of ['press', 'win', 'master', 'journey']) await sound.play(cue, ink);
    const [press, win, master, journey] = played.slice(-4).map(b => b.getChannelData(0));
    // At 185–192 ms the contact is isolated from the randomized roller texture.
    const segment = a => a.slice(185 * 24, 192 * 24);
    for (const award of [win, master, journey]) assert.deepEqual(segment(award), segment(press));
    assert.ok(master.slice(460 * 24, 490 * 24).some(v => Math.abs(v) > .08));
    assert.ok(journey.slice(630 * 24, 660 * 24).some(v => Math.abs(v) > .08));
  }
  await sound.play('map', 'B');
  await sound.play('map', 'K');
  assert.equal(played.at(-1), played.at(-2));
});

test('different roller textures precede equally loud impressions', async t => {
  const {sound, played} = fixture();
  const reset = repeatNoise(t);
  for (const ink of ['B','O','K']) {
    reset(103);
    await sound.play('press', ink);
  }
  const pcm = played.map(b => b.getChannelData(0));
  const rms = a => Math.sqrt(a.reduce((s,v) => s+v*v,0)/a.length);
  const levels = pcm.map(rms);
  assert.ok(Math.max(...levels)/Math.min(...levels) < 1.15);
  // First differences emphasise the scratch of grains over the felt rumble.
  const [blue, orange, black] = pcm.map(a => {
    const roll = a.slice(20*24, 136*24);
    return rms(roll.map((x,i) => x - (roll[i-1] ?? x))) / rms(roll);
  });
  assert.ok(orange > blue*1.5 && blue > black*1.1, [blue,orange,black].join());
});

test('each ink swaps sheets in both directions and shares one timed book closure', async t => {
  const {sound, played, active} = fixture();
  const reset = repeatNoise(t);
  const brightness = a => {
    const energy = data => data.reduce((s,v) => s+v*v,0);
    return energy(a.map((v,i) => v-(a[i-1] ?? v))) / energy(a);
  };
  const edges = new Set(), leaves = new Set(), covers = new Set();
  await sound.play('binding');
  assert.equal(played[0].duration, .56);
  for (const ink of ['B','O','K']) {
    reset(125);
    await sound.play('leaf', ink);
    assert.equal(played.at(-1).duration, .105);
    leaves.add(played.at(-1).getChannelData(0).slice(1200,1480).join());
    for (const dir of ['up','down']) {
      reset(121);
      await sound.play('swap', ink, dir);
      const move = played.at(-1), pcm = move.getChannelData(0);
      assert.equal(move.duration, .26);
      const attack = brightness(pcm.slice(18*24,88*24));
      const release = brightness(pcm.slice(136*24,188*24));
      assert.ok(dir === 'up' ? release > attack : attack > release);
      edges.add(pcm.slice(214*24,222*24).join());
      await sound.play('bound', ink, dir);
      assert.equal(played.at(-2), move);
      const [swap, cover] = [...active].slice(-2);
      assert.equal(cover.time, swap.time + move.duration);
      assert.equal(cover.buffer.duration, .59);
      covers.add(cover.buffer);
    }
  }
  assert.deepEqual([edges.size, leaves.size, covers.size], [6,3,1]);
  const cache = new Set(played);
  assert.equal(cache.size, 11);
  assert.equal([...cache].reduce((s,b) => s+b.length*b.numberOfChannels*4,0), 290400);
  for (const b of cache) {
    const pcm = b.getChannelData(0);
    assert.ok(pcm.every(v => Math.abs(v) <= .29));
    assert.ok(pcm.some(v => Math.abs(v) > .05));
    assert.ok(Math.abs(pcm.at(-1)) < .001 && pcm[0] === 0);
  }
});

test('manual roller strokes are short, quiet and bounded to five rows per ink and direction', async t => {
  const {sound, played, active} = fixture();
  const reset = repeatNoise(t);
  const strokes = new Set();
  for (const ink of ['B','O','K']) {
    await sound.play('grip', ink);
    assert.equal(played.at(-1).duration, .082);
    for (const dir of ['up','down']) {
      for (let row=1; row<=5; row++) {
        reset(120);
        await sound.play('roller', ink, dir, row);
        const b = played.at(-1), pcm = b.getChannelData(0);
        const rms = Math.sqrt(pcm.reduce((sum,v) => sum+v*v,0)/pcm.length);
        assert.equal(b.duration, .072);
        assert.ok(rms > .006 && rms < .018);
        assert.ok(pcm.every(v => Math.abs(v) < .1));
        assert.ok(Math.abs(pcm.at(-1)) < .001 && pcm[0] === 0);
        strokes.add(pcm.slice(0,840).join());
        await sound.play('roller', ink, dir, row);
        assert.equal(played.at(-1), b);
      }
    }
  }
  for (const row of [0, 6, 2.7, Infinity, NaN]) await sound.play('roller','K','down',row);
  assert.equal(strokes.size, 30);
  const cache = new Set(played);
  assert.equal(cache.size, 33);
  assert.equal([...cache].reduce((s,b) => s+b.length*b.numberOfChannels*4,0), 230976);
  assert.equal(active.size, 3);
  assert.ok([...active].every(s => !s.loop));
  for (const s of [...active]) s.onended();
  assert.equal(active.size, 0);
});

test('mute retires the scheduled cover, a pause during a stroke cannot replay it', async () => {
  const {sound, played, active, contexts, buses} = fixture();
  sound.setMix(.4, 0);
  await sound.play('bound', 'O', 'up');
  const [move, cover] = active;
  assert.equal(move.output.gain.value, .4);
  assert.equal(move.output, cover.output);
  sound.setMix(0, 0);
  assert.ok(move.end < cover.time && cover.end < cover.time);
  for (const cue of ['binding','leaf','swap','bound','grip','roller']) await sound.play(cue);
  assert.equal(played.length, 2);
  sound.setMix(.3, 0);
  await sound.play('grip','K');
  const pending = sound.play('roller','K','down',5);
  window.dispatchEvent(new Event('xsen-channel-pause'));
  await pending;
  assert.equal(played.length, 3);
  assert.equal(contexts[0].state, 'closed');
  assert.equal(active.size, 0);
  assert.equal(buses.size, 0);
});

test('a grip and its soft return each play once and reuse three ink textures', async () => {
  const {sound, active, played} = fixture();
  for (const cue of ['lift','settle']) {
    for (const ink of ['B','O','K']) {
      await sound.play(cue, ink);
      const clip = played.at(-1);
      assert.equal(clip.duration, cue === 'lift' ? .088 : .138);
      assert.equal(clip.numberOfChannels, 1);
      const pcm = clip.getChannelData(0);
      const rms = Math.sqrt(pcm.reduce((s,x) => s+x*x,0)/pcm.length);
      assert.ok(rms > .009 && rms < .027);
      assert.ok(pcm.every(v => Math.abs(v) < .29));
      assert.equal(pcm[0], 0);
      assert.ok(Math.abs(pcm.at(-1)) < .001);
      const [source] = active;
      assert.ok(!source.loop);
      source.onended();
      assert.equal(active.size, 0);
      await sound.play(cue, ink, 'up', 4);
      assert.equal(played.at(-1), clip);
      [...active][0].onended();
    }
  }
  assert.equal(played.length, 12);
  assert.equal(new Set(played).size, 6);
});

test('living print opens out from the centre, falls back to mono and stops on mute or pause', async () => {
  for (const output of ['stereo','mono','rejectStereo']) {
    const {sound, played, active, buses, contexts} = fixture(output);
    await sound.play('reveal');
    const [b] = played;
    assert.equal(b.duration, .96);
    assert.equal(b.numberOfChannels, output === 'stereo' ? 2 : 1);
    for (let c=0; c<b.numberOfChannels; c++) {
      const data = b.getChannelData(c);
      assert.ok(data.every(v => Math.abs(v) <= .29));
      assert.ok(data.slice(595*24,705*24).some(v => Math.abs(v) > .05));
      assert.ok(Math.abs(data.at(-1)) < .001);
    }
    if (output === 'stereo') {
      const left = b.getChannelData(0), right = b.getChannelData(1);
      assert.deepEqual(left.slice(0,219*24), right.slice(0,219*24));
      assert.ok(left.some((v,i) => Math.abs(v-right[i]) > .075));
    }
    await sound.play('lift');
    await sound.play('settle');
    sound.setMix(0, 1);
    assert.ok([...active].every(s => s.end === contexts[0].currentTime + .04));
    await sound.play('lift');
    sound.setMix(1, 1);
    const pending = sound.play('reveal');
    window.dispatchEvent(new Event('xsen-channel-pause'));
    await pending;
    assert.equal(played.length, 3);
    assert.equal(active.size, 0);
    assert.equal(buses.size, 0);
  }
});

test('three board sizes share one winning frame and keep a bounded cache for 36 distinct slides', async () => {
  const {sound, played} = fixture();
  const attacks = new Set(), frames = new Set();
  for (const size of [2,3,4]) {
    for (const ink of ['B','O','K']) {
      for (const dir of ['left','right','up','down']) {
        await sound.play('slide', ink, dir, size);
        const move = played.at(-1);
        assert.equal(move.duration, .24);
        const pcm = move.getChannelData(0);
        attacks.add(pcm.slice(0,9*24).join());
        assert.ok(pcm.slice(186*24,194*24).every(x => x === 0));
        assert.ok(pcm.slice(194*24).some(x => Math.abs(x) > .04));
        await sound.play('frame', ink, dir, size);
        assert.equal(played.at(-2), move);
        frames.add(played.at(-1));
      }
    }
  }
  assert.equal(attacks.size, 36);
  assert.equal(frames.size, 1);
  const cache = new Set(played);
  assert.equal([...cache].reduce((s,b) => s+b.length*b.numberOfChannels*4,0), 1303680);
  await sound.play('slide', 'B', 'left', 3);
  const standard = played.at(-1);
  for (const size of [undefined,0,2.5,9,NaN]) {
    await sound.play('slide', 'B', 'left', size);
    assert.equal(played.at(-1), standard);
  }
});

test('engravings pan across the row, seat at 194 ms and reuse the move on a 240 ms handoff', async () => {
  const {sound, played, active} = fixture();
  const power = (pcm, from, to) => pcm.slice(from*24, to*24).reduce((n, v) => n + v*v, 0);
  for (const ink of ['B', 'O', 'K']) {
    for (const direction of ['left', 'right', 'up', 'down']) {
      await sound.play('slide', ink, direction);
      const move = played.at(-1);
      assert.equal(move.duration, .24);
      const horizontal = direction === 'left' || direction === 'right';
      assert.equal(move.numberOfChannels, horizontal ? 2 : 1);
      const left = move.getChannelData(0), right = move.getChannelData(1);
      if (horizontal) {
        const [near, far] = direction === 'left' ? [left, right] : [right, left];
        assert.ok(power(near, 0, 14) < power(far, 0, 14));
        assert.ok(power(near, 194, 217) > power(far, 194, 217));
        assert.ok(near.every((v, i) => v*far[i] >= 0)); // No cancellation in a mono downmix.
      }
      assert.equal(power(left, 186, 194), 0);
      assert.ok(power(left, 194, 204) > .05);
      await sound.play('frame', ink, direction);
      assert.equal(played.at(-2), move);
      assert.equal(played.at(-1).duration, .62);
      const [slide, frame] = [...active].slice(-2);
      assert.equal(frame.time, slide.time + move.duration);
      assert.equal(active.size, 3);
    }
  }
  await sound.play('unfold');
  await sound.play('inspect');
  const unique = new Set(played);
  assert.equal(unique.size, 15); // 12 moves, a shared frame, the gallery and the loupe.
  let bytes = 0;
  for (const buffer of unique) {
    for (let i = 0; i < buffer.numberOfChannels; i++) {
      const pcm = buffer.getChannelData(i);
      bytes += pcm.byteLength;
      assert.ok(pcm.every(v => Number.isFinite(v) && Math.abs(v) <= .29));
      assert.ok(pcm.some(v => Math.abs(v) > .04));
      assert.ok(Math.abs(pcm[0]) < .001 && Math.abs(pcm.at(-1)) < .001);
    }
  }
  assert.equal(bytes, 561120);
});

test('mono outputs and WebViews rejecting stereo preserve the rail and ink resonances', async () => {
  for (const output of ['mono', 'rejectStereo']) {
    const {sound, played} = fixture(output);
    for (const direction of ['left', 'right', 'up', 'down']) {
      for (const ink of ['B', 'O', 'K']) await sound.play('slide', ink, direction);
    }
    assert.equal(played.length, 12);
    assert.ok(played.every(b => b.numberOfChannels === 1));
    // Isolate the rail and latch before the first random scrape.
    const attacks = played.map(b => b.getChannelData(0).slice(0, 9*24).join());
    assert.equal(new Set(attacks).size, 12);
  }
});

test('mute and pause cancel both halves of a winning engraving, including pending playback', async () => {
  const {sound, active, played, contexts} = fixture();
  await sound.play('frame');
  const [move, tail] = active;
  sound.setMix(0, 1);
  assert.ok(move.end < tail.time && tail.end < tail.time);
  await sound.play('frame');
  assert.equal(played.length, 2);
  sound.setMix(1, 1);
  const pending = sound.play('frame', 'K', 'left');
  window.dispatchEvent(new Event('xsen-channel-pause'));
  await pending;
  assert.equal(played.length, 2);
  assert.equal(active.size, 0);
  assert.equal(contexts[0].state, 'closed');
  await sound.play('slide', 'B', 'right');
  assert.equal(played.at(-1), move.buffer);
});

test('live mix ramps affect existing sources independently and retire muted ones', async () => {
  const {sound, active, buses, played, contexts} = fixture();
  sound.setMix(0, 0);
  sound.setAmbience(true, 2);
  await sound.play('journey');
  assert.equal(contexts.length, 0);
  sound.setMix(.6, .25);
  await sound.play('master', 'O');
  const [stamp, wind, cricket] = active;
  const fx = stamp.output.gain, room = wind.output.gain;
  assert.equal(wind.output, cricket.output);
  assert.equal(fx.value, .6);
  assert.equal(room.value, .25);
  assert.equal(buses.size, 2);
  sound.setMix(.34, .57);
  assert.deepEqual([fx.value, room.value], [.34, .57]);
  assert.ok(fx.until > contexts[0].currentTime && room.until > contexts[0].currentTime);
  sound.setMix(-1, 3);
  assert.deepEqual([fx.value, room.value], [0, 1]);
  assert.equal(stamp.end, fx.until);
  stamp.onended();
  await sound.play('press');
  assert.equal(played.length, 3);
  assert.equal(active.size, 2);
  sound.setMix(2, 0);
  assert.equal(wind.end, cricket.end);
  wind.onended();
  assert.equal(buses.size, 1);
  await sound.play('map');
  assert.equal(active.size, 1);
  assert.equal([...active][0].output.gain.value, 1);
  sound.setMix(.25, .5);
  assert.equal(active.size, 3);
  assert.equal(buses.size, 2);
  window.dispatchEvent(new Event('xsen-channel-pause'));
  assert.equal(active.size, 0);
  assert.equal(buses.size, 0);
  await sound.play('toggle');
  assert.deepEqual([...buses].map(b => b.gain.value), [.25, .5]);
});

test('zero suppresses stale awards, while ambience alone can use a fresh context', async () => {
  const {sound, played, contexts} = fixture();
  const pending = sound.play('journey');
  sound.setMix(0, 1);
  sound.setMix(1, 1);
  await pending;
  assert.equal(played.length, 0);
  sound.silence();
  sound.setAmbience(true, 1);
  sound.setMix(NaN, Infinity);
  await sound.play('map');
  assert.equal(contexts.length, 1);
  sound.setMix(0, .5);
  await sound.play('master');
  assert.equal(contexts.length, 2);
  assert.equal(played.length, 2);
  assert.ok(played.every(b => b.sampleRate === 16000));
});

test('ambience requires opt-in and a permitted gesture; changing rooms retires both sources', async () => {
  const {sound, settings, contexts, played, active} = fixture();
  const roomSources = () => [...active].filter(s => s.buffer.sampleRate === 16000);
  sound.setAmbience(false, 0);
  await sound.play('toggle');
  assert.equal(played.length, 1);
  sound.silence();
  settings.blocked = true;
  sound.setAmbience(true, 0);
  await sound.play('toggle');
  assert.equal(contexts.length, 1);
  settings.blocked = false;
  for (const room of [0, 1, 2, 3, 4, 5]) {
    await sound.play('page');
    const [wind, accent] = roomSources();
    assert.equal(roomSources().length, 2);
    assert.ok(wind.loop && !accent.loop);
    assert.equal(accent.buffer.channels, 2);
    assert.equal(wind.buffer.duration, 3.35);
    assert.equal(accent.buffer.duration, 2.6);
    assert.equal((wind.buffer.length + 2 * accent.buffer.length) * 4, 547200);
    assert.ok(accent.time > contexts.at(-1).currentTime);
    for (const pcm of [wind.buffer.getChannelData(0), accent.buffer.getChannelData(0), accent.buffer.getChannelData(1)]) {
      assert.ok(pcm.every(v => Math.abs(v) < .05));
      const power = pcm.reduce((sum, v) => sum + v*v, 0) / pcm.length;
      assert.ok(power > .0000001 && power < .000225);
    }
    sound.setAmbience(true, room);
    await sound.play('hint');
    assert.deepEqual(roomSources(), [wind, accent]);
    accent.onended();
    const later = roomSources()[1];
    assert.notEqual(later.buffer, accent.buffer);
    assert.ok(later.time >= contexts.at(-1).currentTime + 2.8);
    const late = later.onended;
    sound.setAmbience(room < 5, room + 1);
    assert.equal(wind.end, later.end);
    assert.ok(wind.end > contexts.at(-1).currentTime);
    wind.onended();
    late();
    assert.deepEqual(roomSources(), []);
  }
  await sound.play('toggle');
  assert.deepEqual(roomSources(), []);
  assert.equal(contexts.at(-1).state, 'running');
});

test('six distinct room textures at equal input, bounded stereo peaks and phase-safe mono fallback', async t => {
  const reset = repeatNoise(t);
  const air = new Set(), events = new Set();
  for (let scene = 0; scene < 6; scene++) {
    let left, right;
    for (const output of ['stereo', 'mono', 'rejectStereo']) {
      reset(124);
      const {sound, played, active, buses} = fixture(output);
      sound.setMix(0, 1);
      sound.setAmbience(true, scene);
      await sound.play('press');
      assert.equal(played.length, 2);
      const [bed, detail] = played;
      const ambient = bed.getChannelData(0);
      assert.equal(bed.numberOfChannels, 1);
      assert.ok(ambient.every(x => Math.abs(x) < .012001));
      const pcm = detail.getChannelData(0);
      assert.equal(detail.numberOfChannels, output === 'stereo' ? 2 : 1);
      if (output === 'stereo') {
        left = pcm;
        right = detail.getChannelData(1);
        assert.ok(left.some((x,i) => Math.abs(x-right[i]) > .001));
        assert.ok(left.every((x,i) => x*right[i] >= 0));
      } else {
        assert.ok(pcm.every((x,i) => Math.abs(x-(left[i]+right[i])/2) < 1e-8));
        assert.equal((ambient.length + pcm.length) * 4, 380800);
        for (const data of [ambient, pcm]) {
          const rms = Math.sqrt(data.reduce((sum,x) => sum + x*x, 0) / data.length);
          assert.ok(rms > .0019 && rms < .005, `scene ${scene} rms ${rms}`);
        }
        air.add(ambient.slice(0, 128).join());
        events.add(pcm.slice(16000, 16200).join());
      }
      sound.silence();
      assert.equal(active.size, 0);
      assert.equal(buses.size, 0);
    }
  }
  assert.equal(air.size, 6);
  assert.equal(events.size, 6);
});

test('room changes and visibility cancel stale idle work, invalid scene ids stay silent', async () => {
  const {sound, contexts, played, active, buses} = fixture();
  const idle = [], cancelled = [];
  window.requestIdleCallback = fn => idle.push(fn);
  window.cancelIdleCallback = token => cancelled.push(token);
  sound.setMix(0, 1);
  for (const id of [-1, 6, 3.5, NaN, Infinity]) {
    sound.setAmbience(true, id);
    await sound.play('page');
  }
  assert.equal(contexts.length, 0);
  sound.setAmbience(true, 3);
  await sound.play('toggle');
  const [sea] = active;
  sound.setAmbience(true, 4);
  assert.deepEqual(cancelled, [1]);
  sea.onended();
  await sound.play('page');
  idle[0]();
  assert.equal(played.length, 2);
  idle[1]();
  assert.equal(played.length, 3);
  const [wind, gust] = active;
  gust.onended();
  sound.setMix(0, 0);
  assert.deepEqual(cancelled, [1, 3]);
  wind.onended();
  idle[2]();
  assert.equal(active.size, 0);
  sound.setAmbience(true, 5);
  sound.setMix(0, .5);
  assert.equal(played.length, 4);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  idle[3]();
  assert.deepEqual(cancelled, [1, 3, 4]);
  assert.equal(contexts[0].state, 'closed');
  assert.equal(active.size, 0);
  assert.equal(buses.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(played.length, 4);
  await sound.play('page');
  idle[4]();
  assert.equal(played.length, 6);
  assert.equal(contexts.length, 2);
  assert.equal(active.size, 2);
});

test('pause and mute cancel idle work, scheduled events and future ambience', async () => {
  const {sound, played, active, contexts} = fixture();
  const idle = [], cancelled = [];
  window.requestIdleCallback = fn => idle.push(fn);
  window.cancelIdleCallback = id => cancelled.push(id);
  sound.setAmbience(true, 1);
  await sound.play('toggle');
  assert.equal(played.length, 2);
  window.dispatchEvent(new Event('xsen-channel-pause'));
  assert.deepEqual(cancelled, [1]);
  idle[0]();
  assert.equal(played.length, 2);
  assert.equal(active.size, 0);
  await sound.play('select');
  idle[1]();
  assert.equal(played.length, 5);
  const late = [...active].find(s => s.buffer.channels === 2).onended;
  sound.silence();
  late();
  assert.equal(idle.length, 2);
  assert.equal(active.size, 0);
  assert.ok(contexts.every(c => c.state === 'closed'));
});

test('overlapping presses are bounded, and mute disconnects all sources', async () => {
  const {sound, active, contexts, settings} = fixture();
  settings.blocked = true;
  await sound.play('press');
  assert.equal(contexts.length, 0);
  settings.blocked = false;
  for (let i = 0; i < 12; i++) await sound.play('press');
  assert.equal(active.size, 3);
  settings.blocked = true;
  sound.silence();
  sound.silence();
  assert.equal(contexts[0].state, 'closed');
  assert.equal(active.size, 0);
});

test('hide and channel pause cancel pending resume and require a new gesture', async () => {
  const {sound, played, contexts} = fixture();
  const pending = sound.play('win');
  document.body.inert = true;
  window.dispatchEvent(new Event('xsen-channel-pause'));
  document.body.inert = false;
  await pending;
  assert.equal(played.length, 0);
  assert.equal(contexts[0].state, 'closed');
  await sound.play('select');
  assert.equal(played.length, 1);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  await sound.play('hint');
  assert.equal(contexts[1].state, 'closed');
  window.dispatchEvent(new Event('pagehide'));
  document.hidden = false;
  await sound.play('hint');
  window.dispatchEvent(new Event('pageshow'));
  assert.equal(played.length, 1);
  await sound.play('page');
  assert.equal(contexts.length, 3);
  assert.equal(played.length, 2);
});

test('a newer gesture supersedes late audio, missing or denied Web Audio is optional', async () => {
  const {sound, played} = fixture();
  await Promise.all([sound.play('press'), sound.play('undo')]);
  assert.equal(played.length, 1);
  sound.silence();
  delete globalThis.AudioContext;
  await sound.play('select');
  globalThis.AudioContext = class { async resume() { throw Error('permission denied'); } };
  await sound.play('select');
  assert.equal(played.length, 1);
});

test('clock detents alternate by ink, respect the effects level and reuse buffers', async t => {
  const {sound,played,contexts}=fixture('mono');
  const reset=repeatNoise(t);
  sound.setMix(0,1);
  await sound.play('detent');
  assert.equal(contexts.length,0);
  sound.setMix(1,1);
  for(const ink of 'BOKBOKBOK'){
    reset(731);
    await sound.play('detent',ink);
  }
  assert.equal(new Set(played).size,6);
  for(let i=0;i<3;i++)assert.equal(played[i],played[i+6]);
  const prints=played.slice(0,6).map(b=>{
    const p=b.getChannelData(0);
    assert.deepEqual([b.numberOfChannels,b.sampleRate,b.length],[1,24000,2880]);
    assert.ok(p.every(v=>Math.abs(v)<.16)&&p[0]===0&&p.at(-1)===0);
    assert.ok(p.slice(73*24,92*24).some(v=>Math.abs(v)>.04));
    return p.join();
  });
  assert.equal(new Set(prints).size,6);
});

test('the shutters and press keep independent takes with a fixed impact time', async t => {
  const reset=repeatNoise(t);
  const {sound,played}=fixture();
  for(const cue of ['shutter','press','undo','hint']){
    const colors=cue==='shutter'||cue==='press'?'BOK':'B';
    const n=colors.length;
    for(const ink of colors.repeat(3)){
      reset(731);
      await sound.play(cue,ink);
    }
    const clips=played.slice(-3*n);
    const voices=new Set();
    for(let i=0;i<2*n;i++){
      const b=clips[i], p=b.getChannelData(0);
      assert.equal(b.numberOfChannels,1);
      assert.ok(p.every(x=>Math.abs(x)<.29));
      voices.add(p.join());
      if(i<n)assert.equal(clips[i+2*n],b);
      if(cue==='shutter'){
        assert.equal(b.length,174*24);
        assert.ok(p.slice(97*24,105*24).some(x=>Math.abs(x)>.06));
      }
      if(cue==='press'&&i>=n)
        assert.deepEqual(p.slice(185*24,192*24),clips[i-n].getChannelData(0).slice(185*24,192*24));
    }
    assert.equal(voices.size,2*n);
  }
});

test('the lantern opens once in stereo or mono and stops on mute or pause', async () => {
  for(const mode of ['stereo','rejectStereo']){
    const {sound,contexts,active,played}=fixture(mode);
    sound.setMix(0,1);
    await sound.play('shutter');
    assert.equal(contexts.length,0);
    sound.setMix(1,1);
    await sound.play('lantern');
    const b=played[0], left=b.getChannelData(0);
    assert.deepEqual([b.length,b.numberOfChannels],[840*24,mode==='stereo'?2:1]);
    if(mode==='stereo')assert.ok(left.some((x,i)=>Math.abs(x-b.getChannelData(1)[i])>.02));
    assert.ok(left.slice(705*24).some(x=>Math.abs(x)>.005));
    sound.setMix(0,1);
    assert.equal([...active][0].end,contexts[0].currentTime+.04);
    sound.setMix(1,1);
    const pending=sound.play('lantern');
    window.dispatchEvent(new Event('xsen-channel-pause'));
    await pending;
    assert.equal(played.length,1);
    assert.equal(active.size,0);
  }
});

test('contact area changes roller pressure and wet ink changes only the lift', async t => {
  const reset = repeatNoise(t);
  for (const ink of ['B','O','K']) {
    const {sound, played} = fixture();
    reset(142);
    await sound.play('win', ink);
    const original = played[0].getChannelData(0).slice();
    const sample = async (area, wet) => {
      reset(846);
      await sound.print('win', ink, area, wet);
      const b = played.at(-1), pcm = b.getChannelData(0);
      assert.deepEqual([b.numberOfChannels, b.sampleRate, b.length], [1, 24000, 780*24]);
      assert.ok(pcm.every(x => Math.abs(x) <= .29));
      assert.deepEqual(pcm.slice(153*24,193*24), original.slice(153*24,193*24));
      assert.deepEqual(pcm.slice(268*24), original.slice(268*24));
      return pcm;
    };
    const point = await sample(1,0), full = await sample(25,0);
    const spot = await sample(25,1), patch = await sample(25,9), wet = await sample(25,25);
    const energy = (pcm, from, to) => {
      let sum = 0;
      for (let i = from*24; i < to*24; i++) sum += (pcm[i]-original[i])**2;
      return sum;
    };
    assert.equal(energy(point,0,105),0);
    assert.ok(energy(point,105,153) > 0);
    assert.ok(energy(full,37,153) > 3*energy(point,37,153));
    assert.equal(energy(full,193,268),0);
    assert.deepEqual(full.slice(0,193*24),wet.slice(0,193*24));
    assert.ok(energy(spot,193,268)>0);
    assert.ok(energy(patch,193,268)>energy(spot,193,268));
    assert.ok(energy(wet,193,268)>energy(patch,193,268));
    assert.deepEqual(played[0].getChannelData(0),original);
  }
});

test('an impression uses a single voice and preserves both takes and every award', async () => {
  const {sound, played, active, contexts} = fixture();
  for (const cue of ['press','win','master','journey']) {
    const count = cue === 'press' ? 2 : 1;
    for (let i=0; i<count; i++) await sound.play(cue,'K');
    const base = played.slice(-count);
    for (let i=0; i<2*count; i++) {
      const before = played.length;
      await sound.print(cue,'K',7,3);
      const b = played.at(-1), ref = base[i%count];
      assert.equal(played.length,before+1);
      assert.equal(b.length,ref.length);
      assert.equal(b.numberOfChannels,1);
      assert.notEqual(b,ref);
      if (i>=count) assert.equal(b,played.at(-1-count));
      const pcm = b.getChannelData(0), dry = ref.getChannelData(0);
      assert.deepEqual(pcm.slice(153*24,193*24),dry.slice(153*24,193*24));
      assert.deepEqual(pcm.slice(268*24),dry.slice(268*24));
      assert.notDeepEqual(pcm.slice(193*24,268*24),dry.slice(193*24,268*24));
    }
  }
  assert.equal(active.size,3);
  const journey = played.at(-1);
  contexts[0].createBuffer = () => { throw Error('no memory'); };
  await sound.print('journey','K',9,5);
  const fallback = played.at(-1);
  await sound.play('journey','K');
  assert.notEqual(fallback,journey);
  assert.equal(fallback,played.at(-1));
});

test('only three mixed impressions are retained and pause discards pending work', async () => {
  const {sound, active, contexts, played, buses} = fixture();
  sound.setMix(0,1);
  await sound.print('journey','B',4,2);
  assert.equal(contexts.length,0);
  sound.setMix(.35,1);
  const print = async (cells,wet) => {
    await sound.print('journey','B',cells,wet);
    return played.at(-1);
  };
  const clips = [await print(1,0),await print(25,1),await print(25,25)];
  assert.equal(clips.reduce((n,b)=>n+b.length*4,0),313920);
  assert.equal(await print(1,-3),clips[0]);
  assert.equal(await print(25,1),clips[1]);
  assert.equal(await print(30,26),clips[2]);
  await print(5,2);
  assert.notEqual(await print(1,0),clips[0]);
  assert.equal(active.size,3);
  assert.ok([...active].every(node=>node.output.gain.value===.35));
  const count = played.length;
  const muted = sound.print('master','B',6,1);
  sound.setMix(0,1);
  await muted;
  assert.ok([...active].every(node=>node.end===contexts[0].currentTime+.04));
  sound.setMix(1,1);
  const paused = sound.print('press','K',5,2);
  window.dispatchEvent(new Event('xsen-channel-pause'));
  await paused;
  document.hidden = true;
  await sound.print('win','O',9,8);
  assert.equal(played.length,count);
  assert.equal(contexts[0].state,'closed');
  assert.equal(active.size,0);
  assert.equal(buses.size,0);
});

test('a finger on the registration rail alternates independently for each pigment', async t => {
  const reset = repeatNoise(t);
  const {sound,played} = fixture();
  for (const ink of 'BOKBBKOOK') {
    reset(321);
    await sound.play('trace',ink);
  }
  const taps = new Set(played);
  assert.equal(taps.size,6);
  assert.equal(played[0],played[4]);
  assert.equal(played[1],played[7]);
  assert.equal(played[2],played[8]);
  const voices = new Set();
  for (const b of taps) {
    assert.deepEqual([b.numberOfChannels,b.sampleRate,b.length],[1,24000,96*24]);
    const p = b.getChannelData(0);
    assert.ok(p.every(x=>Math.abs(x)<.20));
    assert.equal(p[0],0);
    assert.equal(p.at(-1),0);
    const rms = Math.sqrt(p.reduce((s,x)=>s+x*x,0)/p.length);
    assert.ok(rms>.011 && rms<.022);
    voices.add(p.slice(5*24,25*24).join());
  }
  assert.equal(voices.size,6);
  assert.equal([...taps].reduce((s,b)=>s+b.length*4,0),55296);
});

test('rewinding a stack runs right to left and preserves the entire peel in mono', async t => {
  const reset = repeatNoise(t);
  const energy = p => p.reduce((s,x)=>s+x*x,0);
  const average = new Map(), timbres = new Set();
  for (const mode of ['stereo','mono','rejectStereo']) {
    const {sound,played} = fixture(mode);
    for (const ink of 'BOK') {
      reset(913);
      await sound.play('rewind',ink);
      const b = played.at(-1);
      assert.deepEqual([b.numberOfChannels,b.sampleRate,b.length],[mode==='stereo'?2:1,24000,462*24]);
      for (let c=0; c<b.numberOfChannels; c++) {
        const p = b.getChannelData(c);
        assert.ok(p.every(x=>Math.abs(x)<.25));
        assert.equal(p[0],0);
        assert.equal(p.at(-1),0);
        const rms = Math.sqrt(energy(p)/p.length);
        assert.ok(rms>.017 && rms<.036);
      }
      const left = b.getChannelData(0);
      if (mode==='stereo') {
        const right = b.getChannelData(1);
        assert.ok(energy(right.slice(0,75*24))>1.8*energy(left.slice(0,75*24)));
        assert.ok(energy(left.slice(319*24))>2*energy(right.slice(319*24)));
        assert.ok(left.every((x,i)=>x*right[i]>=0));
        average.set(ink,left.map((x,i)=>(x+right[i])/2));
        timbres.add(left.slice(348*24,415*24).join());
      } else {
        const mix = average.get(ink);
        assert.ok(left.every((x,i)=>Math.abs(x-mix[i])<1e-6));
      }
      await sound.play('rewind',ink,'left');
      assert.equal(played.at(-1),b);
    }
    const clips = new Set(played);
    assert.equal(clips.size,3);
    assert.equal([...clips].reduce((s,b)=>s+b.length*b.numberOfChannels*4,0),mode==='stereo'?266112:133056);
  }
  assert.equal(timbres.size,3);
});

test('rapid history browsing shares the effects bus and cancels on mute or platform pause', async () => {
  const {sound,active,contexts,played,buses} = fixture();
  sound.setMix(0,1);
  await sound.play('trace');
  await sound.play('rewind');
  assert.equal(contexts.length,0);
  sound.setMix(.35,1);
  for (const cue of ['trace','trace','rewind','trace','rewind']) await sound.play(cue,'O');
  assert.equal(played.length,5);
  assert.equal(active.size,3);
  assert.equal(buses.size,1);
  assert.ok([...active].every(s=>s.output.gain.value===.35));
  const pending = sound.play('rewind','K');
  sound.setMix(0,1);
  await pending;
  assert.ok([...active].every(s=>s.end===contexts[0].currentTime+.04));
  sound.setMix(1,1);
  const tap = sound.play('trace','B');
  window.dispatchEvent(new Event('xsen-channel-pause'));
  await tap;
  document.hidden = true;
  await sound.play('rewind','B');
  assert.equal(played.length,5);
  assert.equal(contexts[0].state,'closed');
  assert.equal(contexts.length,1);
  assert.equal(active.size,0);
  assert.equal(buses.size,0);
});

test('lifting, registering and returning a plate use nine short ink-specific clips', async t => {
  const reset = repeatNoise(t);
  const {sound,played,active} = fixture('rejectStereo');
  const gestures = [['pickup',109],['register',99],['withdraw',140]];
  const levels = new Map();
  for (const [cue,ms] of gestures) {
    const timbres = new Set();
    for (const ink of 'BOK') {
      reset(461);
      await sound.play(cue,ink);
      const b = played.at(-1), p = b.getChannelData(0);
      assert.deepEqual([b.numberOfChannels,b.sampleRate,b.length],[1,24000,ms*24]);
      assert.ok(p.every(x=>Math.abs(x)<.20));
      assert.equal(p[0],0);
      assert.equal(p.at(-1),0);
      const rms = Math.sqrt(p.reduce((s,x)=>s+x*x,0)/p.length);
      assert.ok(rms>.011 && rms<.033);
      levels.set(cue+ink,rms);
      timbres.add(p.slice(8*24,48*24).join());
      assert.ok(![...active].at(-1).loop);
    }
    assert.equal(timbres.size,3);
  }
  for (const ink of 'BOK') {
    assert.ok(levels.get('withdraw'+ink)<levels.get('pickup'+ink));
    assert.ok(levels.get('withdraw'+ink)<levels.get('register'+ink));
  }
  for (const [cue] of gestures) for (const ink of 'BOK') await sound.play(cue,ink,'left',5);
  assert.equal(played.length,18);
  assert.ok(played.slice(9).every((b,i)=>b===played[i]));
  const cache = new Set(played);
  assert.equal(cache.size,9);
  assert.equal([...cache].reduce((s,b)=>s+b.length*4,0),100224);
  assert.equal(active.size,3);
});

test('the guide pins seat in sequence and both ratchet takes lock at 94 ms', async t => {
  // Silence the noise driving the paper and pawl to isolate rigid contacts.
  const random = Math.random;
  t.after(()=>{Math.random=random;});
  Math.random = () => .5;
  const {sound,played} = fixture();
  const peak = (p,start,end) => p.slice(start*24,end*24).reduce((v,x)=>Math.max(v,Math.abs(x)),0);
  for (const ink of 'BOK') {
    await sound.play('register',ink);
    const pins = played.at(-1).getChannelData(0);
    assert.equal(peak(pins,0,5),0);
    assert.ok(peak(pins,5,12)>.05);
    assert.ok(peak(pins,24,28)>.03);
    assert.ok(peak(pins,28,45)>.07);
    for (const teeth of [[0,38,69],[0,30,66]]) {
      await sound.play('rotate',ink);
      const p = played.at(-1).getChannelData(0);
      assert.equal(p.length,145*24);
      for (const [i,at] of teeth.entries()) {
        const tooth = peak(p,at,at+24);
        assert.ok(tooth>.022 && tooth<.08);
        assert.equal(peak(p,at+24,teeth[i+1]??94),0);
      }
      assert.ok(peak(p,94,101)>.085);
    }
  }
});

test('a plate drag shares the press bus and cannot resume after mute or pause', async () => {
  const {sound,played,contexts,active,buses} = fixture();
  sound.setMix(0,1);
  await sound.play('pickup','B');
  assert.equal(contexts.length,0);
  sound.setMix(.27,1);
  await sound.play('pickup','O');
  await sound.play('register','O');
  await sound.print('press','O',6,2);
  assert.equal(played.length,3);
  assert.equal(active.size,3);
  assert.equal(buses.size,1);
  assert.ok([...active].every(node=>node.output.gain.value===.27));
  const release = sound.play('withdraw','K');
  sound.setMix(0,1);
  await release;
  assert.ok([...active].every(node=>node.end===contexts[0].currentTime+.04));
  sound.setMix(1,1);
  const snap = sound.play('register','B');
  window.dispatchEvent(new Event('xsen-channel-pause'));
  await snap;
  document.hidden = true;
  await sound.play('withdraw','K');
  assert.equal(played.length,3);
  assert.equal(contexts[0].state,'closed');
  assert.equal(active.size,0);
  assert.equal(buses.size,0);
});

test('the full and pocket stamps share a firm impact but touch at 320 and 65 ms', async t => {
  const {sound, played} = fixture();
  const random = Math.random;
  t.after(()=>{Math.random=random;});
  // Leave only rigid contacts. Silence before the hit must be exact.
  Math.random = () => .5;
  for (const [cue,ms,hit] of [['postmark',760,320],['seal',214,65]]) {
    await sound.play(cue);
    const b = played.at(-1), pcm = b.getChannelData(0);
    assert.deepEqual([b.numberOfChannels,b.sampleRate,b.length],[1,24000,ms*24]);
    assert.ok(pcm.slice(0,hit*24+1).every(x=>x===0));
    assert.ok(pcm[hit*24+1] > 0);
    assert.ok(pcm.slice(hit*24,(hit+14)*24).some(x=>Math.abs(x)>.15));
    assert.equal(pcm.at(-1),0);
  }
  await sound.play('perforate');
  const paper = played.at(-1).getChannelData(0);
  const snaps = [];
  for (let i=0; i<paper.length; i++) {
    if (Math.abs(paper[i])>.01) {
      snaps.push(Math.floor(i/24));
      i+=14*24;
    }
  }
  assert.equal(snaps.length,14);
  assert.equal(snaps[0],24);
  assert.equal(snaps.at(-1),309);
  assert.ok(snaps[1]-snaps[0]>snaps[8]-snaps[7]);
});

test('the stamp sheet rustles, tears left to right and folds down to mono without losing a tooth', async t => {
  const reset = repeatNoise(t);
  const rms = p => Math.sqrt(p.reduce((s,x)=>s+x*x,0)/p.length);
  let mono;
  for (const output of ['stereo','mono','rejectStereo']) {
    const {sound,played} = fixture(output);
    for (const cue of ['postmark','perforate','seal']) {
      reset(582);
      await sound.play(cue);
    }
    const [mark,tear,seal] = played;
    const channels = output==='stereo'?2:1;
    assert.deepEqual([tear.numberOfChannels,tear.sampleRate,tear.length],[channels,24000,360*24]);
    for (const b of played) for (let i=0; i<b.numberOfChannels; i++) {
      const p = b.getChannelData(i);
      assert.ok(p.every(x=>Math.abs(x)<.24));
      assert.equal(p[0],0);
      assert.equal(p.at(-1),0);
      assert.ok(rms(p)>.016 && rms(p)<.045);
    }
    const paper = mark.getChannelData(0), tap = seal.getChannelData(0);
    assert.ok(rms(paper.slice(0,170*24))>.012);
    const tail = rms(paper.slice(590*24));
    assert.ok(tail>.002 && tail<.012);
    assert.ok(rms(paper.slice(320*24,361*24))>4*tail);
    assert.ok(rms(tap.slice(65*24,92*24))>2*rms(tap.slice(0,60*24)));
    const left = tear.getChannelData(0);
    if (channels===2) {
      const right = tear.getChannelData(1);
      assert.ok(rms(left.slice(0,75*24))>1.35*rms(right.slice(0,75*24)));
      assert.ok(rms(right.slice(280*24))>1.35*rms(left.slice(280*24)));
      assert.ok(left.every((x,i)=>x*right[i]>=0));
      mono = left.map((x,i)=>(x+right[i])/2);
    } else assert.ok(left.every((x,i)=>Math.abs(x-mono[i])<1e-6));
  }
});

test('stamp sounds reuse three impression slots and respect the instrument mix and pause', async () => {
  const {sound,played,contexts,active,buses} = fixture();
  const cues = ['postmark','perforate','seal'];
  sound.setMix(0,1);
  for (const cue of cues) await sound.play(cue);
  assert.equal(contexts.length,0);
  sound.setMix(.32,1);
  for (const ink of ['B','K']) for (const cue of cues) await sound.play(cue,ink);
  assert.equal(played.length,6);
  assert.ok(played.slice(3).every((b,i)=>b===played[i]));
  assert.equal(played.slice(0,3).reduce((s,b)=>s+b.length*b.numberOfChannels*4,0),162624);
  assert.equal(active.size,3);
  assert.equal(buses.size,1);
  assert.ok([...active].every(source=>source.output.gain.value===.32 && !source.loop));
  // The new effects cannot grow beyond the existing three mixed impressions.
  for (const n of [1,2,3]) await sound.print('journey','B',n,0);
  for (const cue of cues) await sound.play(cue);
  assert.ok(played.slice(-3).every((b,i)=>b!==played[i]));
  const pending = sound.play('postmark');
  sound.setMix(0,1);
  await pending;
  assert.ok([...active].every(s=>s.end===contexts[0].currentTime+.04));
  sound.setMix(1,1);
  const tear = sound.play('perforate');
  window.dispatchEvent(new Event('xsen-channel-pause'));
  await tear;
  document.hidden = true;
  await sound.play('seal');
  assert.equal(played.length,12);
  assert.equal(active.size,0);
  assert.equal(buses.size,0);
  assert.equal(contexts[0].state,'closed');
});
