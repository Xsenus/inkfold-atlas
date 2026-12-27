import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkshopSound} from '../.test-build/sound.js';

function fixture() {
  globalThis.document = Object.assign(new EventTarget(), {hidden: false, body: {inert: false}});
  globalThis.window = new EventTarget();
  const contexts = [], played = [], active = new Set();
  globalThis.AudioContext = class {
    state = 'running';
    constructor() { contexts.push(this); }
    async resume() {}
    async close() { this.state = 'closed'; }
    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return {channels, sampleRate, getChannelData: () => data};
    }
    createBufferSource() {
      return {
        connect() { active.add(this); },
        disconnect() { active.delete(this); },
        start() { played.push(this.buffer); },
        stop() { this.stopped = true; }
      };
    }
  };
  const settings = {blocked: false};
  const sound = createWorkshopSound(() => settings.blocked);
  return {sound, settings, contexts, played, active};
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
