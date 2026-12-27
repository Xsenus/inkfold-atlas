import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkshopSound} from '../.test-build/sound.js';

function fixture() {
  globalThis.document = Object.assign(new EventTarget(), {hidden: false, body: {inert: false}});
  globalThis.window = new EventTarget();
  const contexts = [], played = [], active = new Set(), buses = new Set();
  globalThis.AudioContext = class {
    state = 'running';
    currentTime = 1;
    constructor() { contexts.push(this); }
    async resume() {}
    async close() { this.state = 'closed'; }
    createBuffer(channels, length, sampleRate) {
      const data = Array.from({length: channels}, () => new Float32Array(length));
      return {channels, length, sampleRate, getChannelData: i => data[i]};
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

test('gestures have bounded non-silent mono samples and reuse a small cache', async () => {
  const {sound, played, active, contexts} = fixture();
  const cues = ['select','rotate','press','win','undo','hint','page','page','page','toggle'];
  for (const cue of [...cues, ...cues]) {
    await sound.play(cue);
    assert.equal(active.size, 1);
    [...active][0].onended();
    assert.equal(active.size, 0);
  }
  assert.equal(contexts.length, 1);
  assert.equal(new Set(played).size, cues.length);
  let bytes = 0;
  for (const [i, buffer] of played.slice(0, cues.length).entries()) {
    assert.equal(played[i + cues.length], buffer);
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
    for (const cue of ['select', 'rotate', 'press', 'win', 'master', 'journey']) {
      for (const ink of ['B', 'O', 'K']) await sound.play(cue, ink);
    }
    for (const cue of ['undo','hint','toggle','compare','shelve','restore','map','page','page','page'])
      await sound.play(cue);
  };
  await playAll();
  const unique = new Set(played);
  assert.equal(unique.size, 28);
  assert.ok(played.reduce((bytes, b) => bytes + b.length * 4, 0) < 1250 * 1024);
  for (const b of unique) {
    const pcm = b.getChannelData(0);
    assert.ok(pcm.every(v => Math.abs(v) <= .29));
    assert.ok(pcm.some(v => Math.abs(v) > .04));
    assert.ok(Math.abs(pcm[0]) < .001 && Math.abs(pcm.at(-1)) < .001);
  }
  // Compare isolated resonances after the noisy attack, not random friction.
  for (const [cue, ms] of [48, 112, 185, 185, 185, 185].entries()) {
    const timbres = played.slice(3*cue, 3*cue+3).map(b => b.getChannelData(0).slice(ms*24, ms*24+30).join());
    assert.equal(new Set(timbres).size, 3);
  }
  await playAll();
  assert.equal(played.length, 56);
  assert.ok(played.every(b => unique.has(b)));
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
  for (const room of [0, 1, 2]) {
    await sound.play('page');
    const [wind, accent] = roomSources();
    assert.equal(roomSources().length, 2);
    assert.ok(wind.loop && !accent.loop);
    assert.equal(accent.buffer.channels, 2);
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
    sound.setAmbience(room < 2, room + 1);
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
