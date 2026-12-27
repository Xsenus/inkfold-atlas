import type {Ink} from './core.js';

// Milliseconds. The contact of the press lands at 160 ms.
const lengths = {
  select: 90, rotate: 145, press: 310, win: 780, undo: 235, hint: 165, page: 325, toggle: 115,
  compare: 315, restore: 455, shelve: 365, map: 540, master: 900, journey: 1090,
  slide: 240, unfold: 620, inspect: 285, frame: 620, // Frame follows the last slide.
  pickup: 109, register: 99, withdraw: 140,
  lift: 88, settle: 138, reveal: 960,
  binding: 560, leaf: 105, swap: 260, bound: 590, // The cover closes after the last swap.
  grip: 82, roller: 72, detent: 120, shutter: 174, lantern: 840,
  poster: 735, proof: 185, peel: 265, collect: 135, trace: 96, rewind: 462,
  postmark: 760, perforate: 360, seal: 214,
  glass: 250, align: 445, illuminate: 1135,
};
type Cue = keyof typeof lengths;
type PrintCue = 'press' | 'win' | 'master' | 'journey';
type StampCue = 'postmark' | 'perforate' | 'seal';
type RecentClip = {base: AudioBuffer | StampCue; contact: number; overprint: number; mix: AudioBuffer};
type Direction = 'left' | 'right' | 'up' | 'down';
const colored = new Set<Cue>([
  'select', 'rotate', 'press', 'win', 'master', 'journey', 'slide', 'lift', 'settle', 'proof', 'glass',
  'pickup', 'register', 'withdraw', 'leaf', 'swap', 'grip', 'roller', 'detent', 'shutter', 'trace', 'rewind',
]);
const variants: Partial<Record<Cue, number>> = {page: 3, peel: 3, collect: 2, select: 2, rotate: 2, detent: 2, shutter: 2, press: 2, undo: 2, hint: 2, trace: 2};
const random = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

function instruments(buffer: AudioBuffer, channel = 0) {
  const pcm = buffer.getChannelData(channel);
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

  // Paper flexing under tension. Friction excites a damped bending mode whose
  // resonance falls as more of the sheet clears the rollers or rises as it curls.
  function flex(at: number, ms: number, from: number, to: number, volume: number, damping = .55) {
    const start = samples(at), count = samples(ms);
    let displacement = 0, velocity = 0;
    for (let i = 0; i < count; i++) {
      const x = i / count;
      const step = radians * (to + (from - to) * (1 - x) ** 2);
      const force = Math.random() * 2 - 1;
      displacement += step * velocity;
      velocity += step * (force - displacement - damping * velocity);
      pcm[start + i] += volume * velocity * Math.sin(Math.PI * x);
    }
  }
  // A pane clamped in a lead frame. Two close bending modes beat against
  // one another. The higher, inharmonic modes lose energy more quickly.
  function pane(at: number, ms: number, hz: number, volume: number, pan = 0) {
    const start = samples(at), count = samples(ms);
    const right = buffer.numberOfChannels === 2 ? buffer.getChannelData(1) : undefined;
    const leftGain = right ? .8 - pan : 1;
    function mode(ratio: number, weight: number, damping: number) {
      // Advance a decaying oscillator with just two previous samples.
      const step = radians * hz * ratio, decay = Math.exp(-damping / count);
      const a = 2 * decay * Math.cos(step), b = decay * decay;
      let prev = 0, current = Math.sin(step) * volume * weight;
      for (let i = 1; i < count; i++) {
        const sample = current * Math.min(1, i / 26, (count - i) / 96);
        pcm[start + i] += sample * leftGain;
        if (right) right[start + i] += sample * (.8 + pan);
        const next = a * current - b * prev;
        prev = current;
        current = next;
      }
    }
    mode(1, 1, 5);
    mode(1.009, .34, 7);
    mode(2.37, .22, 11);
    mode(3.82, .096, 17);
  }
  return {pcm, strike, rub, sweep, flex, pane};
}

// Blue has a wet suction sound, vermilion is granular and black rolls on heavy felt.
const inks = {
  // Compensate for the brighter pigment's wider friction bandwidth.
  B: {latch: 420, bed: 115, grain: .34, touch: 1},
  O: {latch: 681, bed: 148, grain: .71, touch: .74},
  K: {latch: 292, bed: 89, grain: .18, touch: 1.14},
};
function soundBuffer(ac: AudioContext, length: number, stereo: boolean, rate: number) {
  if (stereo && ac.destination?.channelCount !== 1) {
    try { return ac.createBuffer(2, length, rate); }
    catch { /* Older WebViews may only accept mono. */ }
  }
  return ac.createBuffer(1, length, rate);
}

function render(context: AudioContext, cue: Cue, variation: number, ink: Ink, direction: Direction, sizeOrRow: number) {
  const horizontal = cue === 'slide' && (direction === 'left' || direction === 'right');
  const paperPan = cue === 'rewind' || cue === 'perforate';
  const buffer = soundBuffer(context, lengths[cue] * 24, horizontal || paperPan ||
    cue === 'illuminate' || cue === 'reveal' || cue === 'lantern', 24000);
  const {pcm, strike, rub, sweep, flex, pane} = instruments(buffer);
  const {latch, bed, grain, touch} = inks[ink];
  switch (cue) {
    case 'select':
      // Alternate a direct pickup with a softer grip on the far lip.
      rub(0, 46, grain, touch * (variation ? .18 : .16));
      strike(variation ? 18 : 12, 70, latch, variation ? .123 : .15);
      strike(variation ? 34 : 27, 32, latch * 2.54, variation ? .044 : .065);
      if (variation) strike(6, 76, bed * 1.72, .076);
      break;
    case 'pickup':
      // A finger works under the lip. The far corner leaves the tacky pad
      // later than the near one. Nothing sustains while the plate is held.
      rub(0, 46, grain, .086 * touch);
      strike(4, 52, bed * 2.16, .073);
      flex(9, 94, 151, 296 + latch * .45, .091, .36);
      rub(29, 64, grain * .51, .067 * touch);
      if (ink === 'B') flex(39, 54, 184, 663, .067, .32);
      if (ink === 'O') for (const t of [17, 28, 36, 63]) rub(t, 13, .72, .055);
      if (ink === 'K') strike(22, 84, 137, .060);
      strike(61, 46, latch, .052);
      break;
    case 'register':
      // Two guide pins find their holes, then the bed takes the weight.
      rub(0, 44, grain, .083 * touch);
      strike(5, 39, 449 + latch, .087);
      strike(24, 34, 641 + latch, .061);
      strike(28, 69, bed * 1.64, .119);
      flex(28, 63, 326, 121, .082);
      rub(32, 44, .22, .076);
      break;
    case 'withdraw':
      // The lifted edge relaxes as the plate glides back onto felt.
      rub(0, 119, grain * .48, .098 * touch);
      flex(4, 111, 326 + latch * .34, 115, .087);
      rub(56, 79, .14, .092);
      strike(72, 66, bed * 1.65, .078);
      break;
    case 'shutter':
      // A small spring frees the coloured slide. Two leaves meet the stop.
      strike(0, 45, latch * 1.24, .078);
      rub(6, 108, grain * .7, touch * .096);
      flex(9, 106, 137, 348 + latch * .3, .077, .38);
      for (const t of variation ? [23, 62] : [16, 48]) rub(t, 23, .55, .082);
      strike(97, 73, bed * 1.85, .117);
      pane(variation ? 111 : 105, 62, 589 + latch, .034);
      break;
    case 'lantern':
      // The main iris opens, a draught lifts the paper and the lens settles.
      strike(0, 64, 356, .114);
      flex(4, 194, 146, 435, .098, .38);
      for (const t of [22, 62, 91, 114, 133, 149]) rub(t, 42, .43, .089);
      strike(155, 193, 142, .137);
      rub(72, 744, .091, .176);
      flex(202, 412, 429, 123, .124);
      strike(462, 286, 164, .101);
      if (buffer.numberOfChannels === 2) buffer.getChannelData(1).set(pcm);
      pane(163, 198, 932, .048, -.18);
      pane(182, 245, 823, .052, .18);
      pane(475, 355, 581, .062, -.16);
      pane(489, 262, 1217, .036, .23);
      break;
    case 'detent':
      // Two pawls pick up the next tooth. A felt stop damps the axle.
      rub(0, 86, grain * .72, .085 * touch);
      for (const t of variation ? [7, 33] : [4, 39]) {
        rub(t, 14, .58, .065);
        strike(t, 21, latch * 1.37, .047);
      }
      flex(55, 59, 412, bed, .075);
      strike(73, 46, latch * .86, .094);
      break;
    case 'rotate':
      rub(0, 110, grain, touch * (variation ? .137 : .15));
      // A lighter tooth impact leaves room for the pawl to flex. Each
      // spring return finishes before the original stop at 94 ms.
      for (const t of variation ? [0, 30, 66] : [0, 38, 69]) {
        strike(t, 24, latch * 2.03, variation ? .047 : .062);
        rub(t + 1, 12, .39, .056 * touch);
        flex(t + 4, 20, 352 + latch * .35, bed * 1.46, variation ? .074 : .055);
      }
      strike(94, 51, latch * 1.21, variation ? .133 : .16);
      if (variation) strike(101, 44, bed * 2.68, .085);
      break;
    case 'binding':
      // The cloth strap slips free. The stitched spine resists, then opens
      // section by section, and the board comes to rest on the desk.
      rub(0, 97, .26, .134);
      strike(23, 82, 318, .111);
      strike(32, 63, 972, .039);
      flex(57, 252, 172, 392, .128, .32);
      for (const t of [92, 137, 159, 212, 235, 250]) {
        rub(t, 42, .37, .091);
        strike(t, 49, 227, .047);
      }
      rub(149, 294, .31, .124);
      strike(351, 206, 122, .157);
      strike(367, 149, 261, .083);
      rub(373, 181, .14, .138);
      break;
    case 'leaf':
      // A tacky corner breaks free and the thin printed leaf curls up.
      rub(0, 76, grain, .09 * touch);
      flex(5, 96, 173, 215 + latch * .62, .098 * touch);
      for (const t of [16, 34, 46]) rub(t, 16, .71, .051);
      strike(52, 51, latch * 1.23, .069);
      // The free edge brushes the thumb on its way past.
      rub(57, 45, .34, .063);
      break;
    case 'swap': {
      // Two sheets brush past each other. The leading sheet curls towards
      // the light or flattens underneath. The second follows in opposition.
      const up = direction === 'up', high = 394 + latch * .37;
      strike(0, 47, up ? 261 : 434, .073);
      flex(7, 177, up ? 146 : high, up ? high : 146, .109);
      rub(13, 102, up ? .13 : .63, .122);
      rub(41, 157, grain, .098 * touch);
      flex(68, 165, up ? 390 : 157, up ? 157 : 390, .082);
      rub(121, 114, up ? .63 : .13, .122);
      strike(192, 67, up ? 331 : 158, .098);
      strike(214, 45, latch, .065);
      break;
    }
    case 'bound':
      // Air leaves the book as the cover descends. The far corner touches
      // down first, then the broad board, then the softened leather clasp.
      rub(0, 276, .16, .145);
      flex(21, 243, 367, 81, .137);
      for (const t of [73, 137, 181, 205, 218]) rub(t, 58, .39, .086);
      strike(216, 136, 214, .096);
      strike(238, 344, 104, .132);
      strike(251, 217, 171, .078);
      rub(251, 217, .09, .124);
      rub(362, 153, .29, .133);
      strike(452, 127, 382, .076);
      strike(460, 84, 891, .022);
      break;
    case 'grip':
      // Take up slack in the axle before the rubber begins to roll.
      rub(0, 68, .17, .104);
      strike(5, 76, bed * 2.07, .082);
      strike(16, 54, latch * 1.37, .054);
      break;
    case 'roller': {
      // A short stroke only at a row boundary. Uneven seam positions give
      // the roller a physical tread without creating a pitched sequence.
      const seam = [13, 25, 17, 29, 21][sizeOrRow - 1];
      const up = direction === 'up';
      rub(0, 71, grain * .57, .078 * touch);
      flex(0, 69, up ? 187 : 93, up ? 93 : 187, .082);
      rub(up ? 43 - seam : seam, 25, grain, .057 * touch);
      strike(up ? 33 - seam : seam, 38, bed * 1.84, .038);
      break;
    }
    case 'glass':
    case 'align':
    case 'illuminate': {
      // The same catch releases on every turn. Sliding felt damps the glass
      // until the wheel meets a stop or the two spring pins line up.
      const hz = {B: 863, O: 1193, K: 571}[ink];
      strike(0, 79, 322, .108);
      rub(5, 145, .21, .153);
      for (const t of [21, 47, 72, 104]) rub(t, 22, .39, .072);
      strike(148, 95, 263, .119);
      if (cue === 'glass') {
        pane(7, 139, hz, .062);
        pane(154, 94, hz * 1.018, .057);
        break;
      }
      strike(159, 86, 609, .087);
      strike(176, 112, 192, .093);
      if (cue === 'align') {
        pane(10, 138, 856, .044);
        pane(161, 281, 751, .071);
        pane(177, 163, 1327, .034);
        break;
      }
      // The shutter lifts. Air enters through the widening opening, then
      // the panes rattle at their own positions as the frame comes to rest.
      rub(167, 686, .105, .179);
      rub(288, 832, .043, .228);
      strike(217, 310, 128, .107);
      strike(536, 337, 109, .123);
      strike(556, 162, 274, .066);
      if (buffer.numberOfChannels === 2) buffer.getChannelData(1).set(pcm);
      pane(10, 138, 856, .051);
      pane(161, 332, 751, .082);
      pane(225, 411, 528, .066, -.19);
      pane(257, 351, 1143, .04, .2);
      pane(316, 416, 703, .053, -.12);
      pane(398, 307, 997, .033, .18);
      pane(547, 574, 483, .074, .07);
      pane(564, 463, 1261, .024, -.19);
      break;
    }
    case 'lift':
      // A fingertip catches the cut edge. No sustained voice while held.
      rub(0, 62, grain, .078 * touch);
      flex(3, 73, 123, latch * .79, .099 * touch);
      strike(13, 74, latch, .068);
      strike(28, 35, latch * 2.17, .027);
      break;
    case 'settle':
      // The print springs back onto broad felt, without hitting the end stop.
      flex(0, 106, latch * .72, 95, .102 * touch);
      rub(8, 97, grain * .69, .079 * touch);
      strike(57, 81, bed * 1.76, .091);
      strike(74, 49, latch * .83, .026);
      break;
    case 'reveal': {
      // The guard sheet bows away. Two wings of paper unfurl outwards,
      // then the two wooden catches seat at the edges of the living print.
      strike(0, 99, 397, .116);
      rub(8, 282, .23, .153);
      flex(51, 361, 558, 106, .145);
      rub(134, 806, .086, .166);
      strike(419, 266, 134, .113);
      if (buffer.numberOfChannels === 2) buffer.getChannelData(1).set(pcm);
      for (const side of [0,1]) {
        const mono = buffer.numberOfChannels === 1;
        const edge = instruments(buffer, mono ? 0 : side);
        const gain = mono ? .5 : 1, lag = side * 67;
        for (const t of [219, 283, 361, 471])
          edge.rub(t + lag, 138, .44, .094 * gain);
        edge.flex(336 + lag, 386, side ? 418 : 339, 149, .128 * gain);
        edge.strike(601 + lag, 292, side ? 179 : 223, .112 * gain);
        edge.strike(614 + lag, 159, side ? 549 : 491, .054 * gain);
      }
      break;
    }
    case 'slide': {
      // Release, travel along the felt, then seat the tile in the last 46 ms.
      // Larger tiles have lower resonances. Each edge crosses the runner
      // a little sooner as the row gains speed, even on a single speaker.
      const size = sizeOrRow;
      const pitch = size === 2 ? .74 : size === 4 ? 1.29 : 1;
      const rail = {left: 317, right: 416, up: 537, down: 241}[direction] * pitch;
      const lift = direction === 'up' ? .51 : direction === 'down' ? -.48 :
        direction === 'right' ? .17 : -.15;
      strike(0, 51, rail, .092);
      strike(4, 33, latch * 1.64, .054);
      rub(9, 133, .45 - lift * .65, .103);
      rub(48, 135, .45 + lift * .65, .096);
      rub(17, 151, grain, .11 * touch);
      const joints = size === 2 ? [31, 117] : size === 4 ? [24, 65, 101, 132] : [29, 81, 125];
      for (const t of joints) {
        strike(t, 49, 213 * pitch, .069 / pitch);
        rub(t, 26, .31 * pitch, .076);
      }
      if (size === 2) flex(11, 161, 197, 88, .135);
      if (ink === 'B') sweep(36, 67, 381, 245, .019);
      if (ink === 'O') for (const t of [28, 44, 52, 66, 87, 114]) rub(t, 14, .87, .067);
      if (ink === 'K') strike(61, 95, 132, .048);
      strike(194, 46, bed * 1.58 * pitch, .133);
      strike(200, 36, rail * 1.56, .078);
      strike(213, 27, latch, .046);
      break;
    }
    case 'unfold':
      // A cloth portfolio opens, its leaves fan out, then the spine rests flat.
      strike(0, 78, 519, .107);
      strike(18, 132, 1241, .043);
      rub(25, 327, .23, .198);
      for (const t of [82, 174, 240, 291, 332, 364]) rub(t, 99, .64, .104);
      rub(333, 228, .29, .14);
      strike(434, 185, 139, .125);
      strike(449, 111, 311, .068);
      break;
    case 'inspect':
      // A loupe touches down on its rim. The glass responds through the brass.
      rub(0, 93, .35, .105);
      strike(49, 96, 461, .121);
      strike(52, 229, 1397, .051);
      strike(54, 175, 2339, .026);
      rub(114, 136, .18, .075);
      break;
    case 'frame':
      // The print settles between two wooden corners and a hanging ring swings back.
      rub(0, 185, .29, .168);
      strike(35, 206, 162, .158);
      strike(43, 113, 421, .078);
      strike(126, 229, 128, .146);
      strike(132, 107, 336, .061);
      strike(159, 454, 913, .07);
      strike(162, 289, 2125, .028);
      strike(284, 81, 568, .064);
      strike(296, 271, 1411, .033);
      break;
    case 'press':
    case 'win':
    case 'master':
    case 'journey':
      strike(0, 67, 367, variation ? .082 : .11);
      if (variation) {
        // The second stroke takes up a little play before the roller bites.
        strike(12, 63, latch * .74, .084);
        flex(31, 115, bed * 1.87, bed, .069);
      }
      // Keep the press timing fixed. The pigments respond differently
      // both under the rolling cylinder and as the paper separates.
      if (ink === 'B') {
        rub(0, 162, .13, .34);
        flex(19, 135, 375, 146, .133, .33);
        flex(193, 76, 192, 558, .11, .34);
        sweep(195, 57, 298, 712, .037);
      } else if (ink === 'O') {
        rub(0, 162, .17, .27);
        for (const t of [24, 42, 61, 78, 84, 98, 106, 111, 114, 128]) rub(t, 12, .89, .093);
        for (const t of [196, 205, 221, 243]) rub(t, 12, .71, .078);
      } else {
        rub(0, 162, .085, .406);
        flex(5, 154, 127, 82, .174, .27);
        strike(17, 119, 89, .066);
        rub(196, 91, .105, .138);
        strike(193, 116, 185, .116);
      }
      rub(137, 44, grain, .21 * touch);
      strike(160, 148, bed, .21);
      strike(166, 93, 275, .12);
      strike(variation ? 236 : 244, 61, latch, .09);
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
      for (const t of variation ? [9, 56, 88, 114, 134, 149] : [18, 63, 97, 120, 137, 152]) rub(t, 18, .94, .18);
      strike(166, 67, variation ? 254 : 302, .106);
      break;
    case 'page':
      rub(0, 155 + variation * 16, .75, .14);
      rub(82 + variation * 24, 189, .33, .23);
      strike(221 + variation * 10, 84, 183, .086);
      break;
    case 'poster':
      // The feed catch releases. Rubber rollers slow, the broad sheet bows
      // out, then one edge and the opposite corner settle on the delivery tray.
      strike(0, 85, 408, .107);
      strike(19, 116, 186, .116);
      rub(16, 374, .13, .207);
      for (const t of [32, 76, 121, 169, 220, 279, 353]) {
        strike(t, 48, 112, .047);
        rub(t, 31, .38, .066);
      }
      flex(102, 447, 472, 94, .231);
      rub(218, 305, .54, .099);
      rub(386, 109, .82, .093);
      strike(509, 213, 122, .158);
      strike(516, 128, 277, .079);
      flex(514, 215, 238, 131, .15);
      strike(613, 107, 318, .073);
      break;
    case 'proof':
      // A transparent overlay skims cloth and seats against a padded stop.
      rub(0, 144, .12, .163);
      rub(7, 92, grain, .092);
      if (ink === 'B') flex(13, 89, 586, 224, .113);
      if (ink === 'O') for (const t of [14, 25, 44, 53, 74]) rub(t, 12, .86, .073);
      if (ink === 'K') flex(0, 118, 214, 98, .185);
      strike(104, 79, bed * 1.81, .081);
      strike(114, 69, latch, .042);
      break;
    case 'postmark':
      // A loose sheet slides under the die. Leave a moment of stillness
      // before the rubber face compresses against the wooden counter.
      rub(0, 157, .51, .117);
      flex(6, 202, 516, 184, .126);
      rub(79, 151, .28, .132);
      for (const t of [52, 87, 133]) rub(t, 29, .69, .059);
      flex(193, 116, 149, 374, .086);
      rub(214, 93, .18, .095);
      strike(320, 189, 128, .182);
      strike(324, 104, 293, .092);
      rub(320, 41, .27, .126);
      flex(322, 106, 268, 84, .124);
      rub(347, 88, .11, .127);
      // The ink briefly holds the rim. A spring lifts the handle and
      // the far end of the sheet flutters back onto the desk.
      flex(415, 128, 117, 412, .114, .33);
      rub(431, 64, .37, .074);
      strike(499, 85, 442, .054);
      rub(527, 218, .16, .076);
      flex(544, 207, 281, 92, .061);
      break;
    case 'seal':
      // The stamp is already in the hand, with a shorter, firmer stroke.
      rub(0, 59, .24, .092);
      flex(2, 57, 157, 358, .081);
      strike(65, 137, 146, .207);
      strike(69, 69, 321, .101);
      rub(65, 34, .28, .122);
      flex(67, 78, 296, 103, .12);
      flex(133, 77, 142, 472, .097, .36);
      rub(151, 50, .41, .064);
      break;
    case 'perforate':
      // Individual paper bridges snap faster as the edge comes free.
      // Take up the remaining tension more slowly at the last corner.
      flex(0, 142, 137, 482, .095);
      rub(11, 312, .19, .112);
      for (const t of [24, 56, 82, 105, 126, 143, 161, 178, 194, 211, 231, 253, 280, 309]) {
        rub(t, 14, .78, .108);
        flex(t + 1, 21, 594, 174, .094, .33);
        strike(t, 15, 382, .068);
      }
      flex(276, 81, 411, 137, .126);
      rub(290, 60, .41, .091);
      break;
    case 'trace': {
      // A fingertip stops on the wooden registration rail. The pad
      // mutes the wood before the finger brushes off the paper edge.
      const stop = variation ? 10 : 5;
      rub(0, 34, grain * .78, .079 * touch);
      strike(stop, 52, 202 + bed * 1.57, .094);
      strike(stop + 2, 28, 693 + latch * .94, variation ? .034 : .048);
      flex(stop, 68, 381, 146, .064);
      rub(variation ? 42 : 34, 51, .29, .073);
      break;
    }
    case 'rewind':
      // The corner catches, fibres separate faster as tension builds,
      // then several sheets spring free together and hit the far stop.
      rub(0, 74, .26, .118);
      flex(6, 146, 159, 331 + latch * .47, .138, .34);
      for (const t of [19, 54, 78, 97, 111, 120])
        rub(t, 19, .77, .081);
      rub(84, 188, grain * .72, .143 * touch);
      for (const t of [126, 154, 193, 245]) {
        rub(t, 62, .53, .105);
        flex(t, 114, 314 + latch * .48, 109 + bed, .076);
      }
      flex(189, 241, 513, 98, .136, .36);
      rub(227, 196, .23, .145);
      strike(319, 139, 127 + bed * .45, .123);
      strike(348, 92, latch, .063);
      break;
    case 'peel': {
      // Individual fibres release in quicker succession as the corner lifts.
      // Each layer owns just this short sound, never a timer for the next one.
      const grip = variation * 9;
      flex(0, 162 + grip, 185, 571 + 61 * variation, .103);
      rub(14, 148 + grip, .59, .081);
      for (const t of [26, 57, 83, 106, 123, 134, 142]) rub(t + grip, 13, .91, .068);
      strike(156 + grip, 61, 463 + 38 * variation, .063);
      rub(152 + grip, 92, .27, .113);
      break;
    }
    case 'collect':
      // Two stiff cards flick past the thumb and land against the stack.
      rub(0, 59, .72, .092);
      flex(7, 88, 648, 274 + 87 * variation, .12);
      rub(36 + 9 * variation, 61, .38, .139);
      strike(73 + 5 * variation, 56, 236 + 39 * variation, .084);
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
      strike(variation ? 16 : 28, 74, 964, variation ? .063 : .081);
      strike(85, 80, 964, variation ? .074 : .052);
      break;
    case 'toggle':
      strike(0, 70, 588, .119);
      strike(33, 80, 1176, .067);
      break;
  }
  // Leave headroom even when three impacts coincide.
  for (let c = 0; c < (horizontal || paperPan ? 1 : buffer.numberOfChannels); c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) data[i] = .29 * Math.tanh(data[i] / .29);
  }
  if (paperPan) {
    // Peeling a stack starts on the right, tearing a stamp on the left.
    // Mono keeps the mean of the two channels, including on WebViews.
    const span = (cue === 'perforate' ? 309 : 319) * 24;
    const side = cue === 'perforate' ? -.19 : .18;
    const right = buffer.numberOfChannels === 2 ? buffer.getChannelData(1) : undefined;
    for (let i = 0; i < pcm.length; i++) {
      const t = Math.min(1, i / span);
      const pan = side * (1 - 2 * t * t * (3 - 2 * t));
      if (right) right[i] = pcm[i] * (.8 + pan);
      pcm[i] *= right ? .8 - pan : .8;
    }
  }
  if (horizontal && buffer.numberOfChannels === 2) {
    // Pan through the centre, slowing down at the stop. Keep both channels in phase.
    const right = buffer.getChannelData(1), sign = direction === 'left' ? -1 : 1;
    for (let i = 0; i < pcm.length; i++) {
      const t = Math.min(1, i / (194 * 24));
      const pan = sign * (.22 - .44 * (1 - t) ** 2);
      right[i] = pcm[i] * (.76 + pan);
      pcm[i] *= .76 - pan;
    }
  }
  return buffer;
}

// A wide plate loads the roller earlier. Once lifted, overlapping ink
// stretches into short threads. Neither texture touches the bed strike
// (160 ms), the award bell (270 ms) or the cached source samples.
function impression(ac: AudioContext, base: AudioBuffer, ink: Ink, contact: number, overprint: number) {
  const mix = ac.createBuffer(1, base.length, base.sampleRate);
  const {pcm, rub, flex} = instruments(mix);
  const {grain, touch, latch, bed} = inks[ink];
  const spread = (Math.sqrt(contact) - 1) / 4;
  const roll = Math.round(48 + 68 * spread);
  rub(153 - roll, roll, .11 + grain * (.53 - .29 * spread), (.12 + .114 * spread) * touch);
  flex(153 - roll, roll, 356 - 162 * spread, bed, .081 + .098 * spread, .43);

  if (overprint) {
    // Independent patches add in power. More wet area prolongs the pull,
    // while the fraction already inked determines its strength.
    const strength = Math.sqrt(overprint / contact) * (.7 + .3 * spread);
    const lift = Math.round(39 + 7 * Math.sqrt(overprint));
    flex(193, lift, 121, 231 + latch * .56, .19 * strength, .29);
    rub(193, lift, .15, .183 * strength);
    const threads = Math.ceil(Math.sqrt(overprint));
    for (let i = 0; i < threads; i++) {
      const start = 197 + Math.round((lift - 20) * Math.sqrt(i / threads));
      rub(start, 14, .49, .116 * strength);
    }
  }

  // Sum the two surfaces with a soft bound. Leave unaffected samples
  // bit-identical, including the entire tail of a winning impression.
  const dry = base.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) {
    const x = dry[i], layer = pcm[i];
    pcm[i] = layer ? x + layer * (1 - Math.abs(x) / .29) / (1 + Math.abs(layer) / .23) : x;
  }
  return mix;
}

function gesture(ac: AudioContext, cache: Map<string, AudioBuffer>, cue: Cue,
                 ink: Ink, direction: Direction, variation: number, sizeOrRow = 3): AudioBuffer[] {
  const size = sizeOrRow === 2 || sizeOrRow === 4 ? sizeOrRow : 3;
  const row = Number.isInteger(sizeOrRow) && sizeOrRow >= 1 && sizeOrRow <= 5 ? sizeOrRow : 3;
  const vertical = direction === 'up' ? 'up' : 'down';
  function clip(name: Cue) {
    const color = colored.has(name) ? ink : 'B';
    const key = name + color + (name === 'slide' ? direction + size :
      name === 'swap' ? vertical : name === 'roller' ? vertical + row : variation);
    let buffer = cache.get(key);
    if (!buffer) {
      buffer = render(ac, name, variation, color, direction, name === 'roller' ? row : size);
      cache.set(key, buffer);
    }
    return buffer;
  }
  // Each award adds one shared tail, starting exactly when the last move ends.
  if (cue === 'frame') return [clip('slide'), clip('frame')];
  if (cue === 'bound') return [clip('swap'), clip('bound')];
  return [clip(cue)];
}

// Two one-pole filters bound the noise spectrum. Keep the six backgrounds
// close in perceived level, even when more of the high frequencies pass.
const rooms = [
  {name: 'city', low: .009, high: .098, volume: .029},
  {name: 'garden', low: .009, high: .27, volume: .016},
  {name: 'night', low: .009, high: .049, volume: .032},
  {name: 'harbour', low: .015, high: .155, volume: .022},
  {name: 'pines', low: .027, high: .214, volume: .018},
  {name: 'depot', low: .006, high: .061, volume: .036},
] as const;
type Room = typeof rooms[number];

function air(context: AudioContext, room: Room) {
  const buffer = context.createBuffer(1, 53600, 16000);
  const pcm = buffer.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) pcm[i] = random(-1, 1);
  // Warm both filters from the tail to avoid a periodic step at the loop seam.
  let low = 0, high = 0;
  for (let i = -768; i < pcm.length; i++) {
    const sample = pcm[i < 0 ? pcm.length + i : i];
    low += (sample - low) * room.low;
    high += (sample - high) * room.high;
    if (i < 0) continue;
    // A diesel idling in the yard. Whole cycles preserve the loop seam.
    const idle = room.name === 'depot' ? 1 + .16 * Math.sin(74 * Math.PI * i / pcm.length) : 1;
    pcm[i] = Math.max(-.012, Math.min(.012, (high - low) * room.volume * idle));
  }
  return buffer;
}

// A distant gull opens its beak, then its breath runs out. A short upward
// inflection, a longer fall, uneven air pressure and a raspy second harmonic.
function gull(pcm: Float32Array, at: number, ms: number, hz: number, level: number) {
  const start = Math.round(at * 16), count = Math.round(ms * 16);
  let phase = 0, breath = 0;
  for (let i = 0; i < count; i++) {
    const t = i / count;
    breath += .18 * (random(-1, 1) - breath);
    const pitch = .87 + .17 * Math.min(1, t * 5) - .41 * t * t + .034 * breath;
    phase += 2 * Math.PI * hz * pitch / 16000;
    const voice = Math.sin(phase) + .26 * Math.sin(2 * phase);
    pcm[start + i] += level * Math.min(1, 7 * t, 1.9 * (1 - t)) * (1 + .43 * breath) * voice;
  }
}

// A new stereo event each time. The air is the only loop, with no periodic calls or chimes.
function detail(context: AudioContext, room: Room, first: boolean) {
  const buffer = soundBuffer(context, 41600, true, 16000);
  const {pcm, strike, rub, sweep, flex} = instruments(buffer);
  if (room.name === 'city') {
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
  } else if (room.name === 'garden') {
    // Leaves brushing against the glass and water dropping off them.
    rub(0, 1740, .47, .026);
    rub(480, 2110, .29, .038);
    for (let t = random(50, 460); t < 2360; t += random(280, 1000)) {
      const f = random(686, 1500);
      strike(t, 156, f, .014);
      sweep(t, 38, f, f * 1.8, .022);
      rub(t + 12, 74, .94, .016);
    }
  } else if (room.name === 'night') {
    // Gust at the dome and a cricket rubbing its wings in short bursts.
    rub(0, 2600, .075, .068);
    const f = random(3330, 4000);
    for (let t = random(85, 670); t < 2090; t += random(549, 1234)) {
      const count = Math.floor(random(5, 12));
      for (let i = 0; i < count; i++)
        sweep(t + i * 32, 24, f, f - 160, .008 * Math.sin(Math.PI * (i + 1) / (count + 1)));
    }
  } else if (room.name === 'harbour') {
    // A swell breaks, pushes foam up the slipway and drains through shingle.
    const crest = random(250, 570);
    rub(0, 2600, .074, .074);
    rub(crest, 1220, .36, .037);
    rub(crest + 620, 1340, .23, .022);
    for (let t = crest + 360; t < 2100; t += random(32, 114)) {
      const f = random(460, 1280);
      sweep(t, random(14, 33), f, f * 1.6, .009);
      rub(t, 46, .69, .013);
    }
    if (first || Math.random() < .42) {
      const t = random(120, 880), f = random(860, 1100);
      gull(pcm, t, random(360, 610), f, .012);
      if (Math.random() < .55) gull(pcm, t + random(660, 1070), random(250, 440), f * .94, .008);
    }
  } else if (room.name === 'pines') {
    // A gust excites a narrow moving resonance between trunks. The canopy
    // catches up later, with a few dry, irregular knocks from the branches.
    const peak = random(287, 406);
    flex(0, 1610, 164, peak, .013, .055);
    flex(1050, 1550, peak, 196, .012, .048);
    rub(0, 2600, .114, .054);
    rub(random(330, 700), 1850, .52, .019);
    for (let t = random(830, 1310); t < 1920; t += random(92, 561)) {
      strike(t, 71, random(292, 683), .011);
      rub(t, 44, .56, .014);
    }
  } else {
    // A shunter slows to a halt. Axles cross the points farther apart in
    // time, air vents from the brake line, then the couplings take up slack.
    flex(0, 2030, random(143, 167), 73, .044, .21);
    rub(0, 2200, .045, .076);
    const spacing = random(390, 485);
    for (const t of [95, 95 + spacing, 95 + spacing * 2.54]) {
      for (const offset of [0, t * .072 + 89]) {
        strike(t + offset, 201, 109, .029);
        strike(t + offset + 12, 116, 433, .012);
        rub(t + offset, 86, .31, .021);
      }
    }
    const vent = random(1220, 1450);
    rub(vent, 287, .58, .03);
    rub(vent + 50, 988, .29, .034);
    strike(2015, 378, 152, .032);
    strike(2047, 467, 719, .012);
    strike(2126, 278, 103, .019);
  }
  const right = buffer.numberOfChannels === 2 ? buffer.getChannelData(1) : undefined;
  const side = random(-.55, .55);
  for (let i = 0; i < pcm.length; i++) {
    const t = i / pcm.length;
    const pan = room.name === 'city' ? (t - .5) * 1.24 :
      room.name === 'depot' ? .96 * (1 - t) ** 2 - .41 :
      room.name === 'pines' || room.name === 'harbour' ? side * (1 - 2 * t) : side;
    const sample = pcm[i] / (1 + Math.abs(pcm[i]) / .045);
    if (right) right[i] = sample * (.7 + .5 * pan);
    pcm[i] = sample * (right ? .7 - .5 * pan : .7);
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
  let pending: number | undefined, stopped = false, first = true;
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
      node.buffer = detail(ac, room, first);
      node.connect(bus);
      node.onended = () => {
        node.disconnect();
        if (accent !== node) return;
        accent = undefined;
        next(random(2.8, 8.5));
      };
      node.start(Math.max(ac.currentTime, when));
      first = false;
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
  const nextTake = new Map<string, number>();
  let leaving = false, request = 0;
  let room: Room | undefined;
  let background: ReturnType<typeof startRoom> | undefined;
  const cache = new Map<string, AudioBuffer>();
  const voices = new Set<AudioBufferSourceNode>();
  // Stamps share the three most recent impression slots. Even the
  // stereo tear occupies less space than a single journey impression.
  const recent: RecentClip[] = [];
  const quiet = () => leaving || document.hidden || document.body.inert || blocked();

  function release(source: AudioBufferSourceNode) {
    voices.delete(source);
    source.onended = null;
    source.disconnect();
  }

  function setAmbience(enabled: boolean, scene: number) {
    const next = enabled && Number.isInteger(scene) ? rooms[scene] : undefined;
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
    recent.length = 0;
    effectsBus?.disconnect();
    effectsBus = undefined;
    if (old && old.state !== 'closed') void old.close().catch(() => {});
  }

  function play(cue: Cue, ink: Ink = 'B', direction: Direction = 'right', sizeOrRow = 3) {
    return perform(cue, ink, direction, sizeOrRow, 0, 0);
  }

  function recentClip(base: AudioBuffer | StampCue, create: () => AudioBuffer, contact = 0, overprint = 0) {
    const hit = recent.find(item => item.base === base && item.contact === contact && item.overprint === overprint);
    if (hit) return hit.mix;
    const mix = create();
    if (recent.length === 3) recent.shift();
    recent.push({base, contact, overprint, mix});
    return mix;
  }

  function mixImpression(ac: AudioContext, base: AudioBuffer, ink: Ink, contact: number, overprint: number) {
    try {
      return recentClip(base, () => impression(ac, base, ink, contact, overprint), contact, overprint);
    } catch {
      // A low-memory WebView may still play the original press.
      return base;
    }
  }

  function print(cue: PrintCue, ink: Ink, contact: number, overprint: number) {
    const cells = Number.isInteger(contact) ? Math.max(0, Math.min(25, contact)) : 0;
    const wet = Number.isInteger(overprint) ? Math.max(0, Math.min(cells, overprint)) : 0;
    return perform(cue, ink, 'right', 3, cells, wet);
  }

  async function perform(cue: Cue, ink: Ink, direction: Direction, sizeOrRow: number,
                         contact: number, overprint: number) {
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
      let variation = 0;
      const count = variants[cue];
      if (count) {
        // Picking up an orange plate must not advance the next blue pickup.
        const key = colored.has(cue) ? cue + ink : cue;
        variation = nextTake.get(key) ?? 0;
        nextTake.set(key, (variation + 1) % count);
      }
      const buffers = cue === 'postmark' || cue === 'perforate' || cue === 'seal'
        ? [recentClip(cue, () => render(ac, cue, 0, 'B', 'right', 3))]
        : gesture(ac, cache, cue, ink, direction, variation, sizeOrRow);
      if (contact) buffers[0] = mixImpression(ac, buffers[0], ink, contact, overprint);
      // Keep a burst of rapid keyboard repeats below full scale.
      while (voices.size + buffers.length > 3) {
        const oldest = voices.values().next().value!;
        oldest.stop();
        release(oldest);
      }
      if (!effectsBus) {
        effectsBus = ac.createGain();
        effectsBus.gain.setValueAtTime(effects, ac.currentTime);
        effectsBus.connect(ac.destination);
      }
      let at = ac.currentTime;
      for (const buffer of buffers) {
        const source = ac.createBufferSource();
        source.buffer = buffer;
        source.connect(effectsBus);
        source.onended = () => release(source);
        source.start(at);
        voices.add(source);
        at += buffer.duration;
      }
      ensureRoom(ac);
    } catch {
      // Unavailable or denied Web Audio must never interfere with a move.
    }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });
  window.addEventListener('xsen-channel-pause', silence);
  window.addEventListener('pagehide', () => { leaving = true; silence(); });
  window.addEventListener('pageshow', () => { leaving = false; });
  return {play, print, silence, setAmbience, setMix};
}
