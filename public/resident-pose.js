// Both views read the same action and animate the same trade, using their own drawing styles.
import { exchange } from '../engine/visits.mjs';
export const villageColors = ['#976048', '#65785a', '#b27a4b', '#537470', '#797291', '#856144', '#527997', '#957050'];
export const aprons = { bake: '#ebe4cf', mill: '#e2dac4', mend: '#8a6a45' };
export const residentScale = actor => actor.child ? 0.56 + Math.min(13, Math.max(0, actor.age)) * 0.026 : 1;

const tools = {
  cut: 'axe', build: 'mallet', mend: 'mallet', harvest: 'sickle', weed: 'hoe', bait: 'rod',
  bake: 'peel', draw: 'pail', waterBarley: 'pail', fish: 'rod', mill: 'sack', weave: 'shuttle',
  keep: 'board', report: 'board', fetchWood: 'bundle', cobbleShoes: 'mallet',
  gift: 'parcel', herbs: 'sprig', bowls: 'bowl', garland: 'sprig', music: 'pipe', carve: 'offcut',
};

// What someone has in hand on the way somewhere: the goods of a delivery, or the tool of the work they
// are walking to. Grain and flour go in a sack on the shoulder, wood in a bundle, cloth and leather in a
// bolt, and food in a basket.
const loads = { grain: 'sack', flour: 'sack', wood: 'bundle', willow: 'bundle', cloth: 'bolt', leather: 'bolt', hide: 'bolt' };
function carried(action) {
  if (action?.kind === 'carrying' && action.phase === 'travelling') return 'bundle';
  if (action?.phase !== 'travelling') return null;
  if (action.salmonNet) return 'net';
  if (action.saltLoad) return 'sack';
  if (action.kind==='salt') return action.saltTask==='boil'?'pail':action.saltTask==='scout'?null:'mallet';
  if (action.kind === 'chore' && action.job === 'draw') return 'pail';
  if (action.carrying) return loads[Object.keys(action.carrying)[0]] ?? 'basket';
  return action.kind === 'work' && action.job !== 'fetchWood' && Object.hasOwn(tools, action.job) ? tools[action.job] : null;
}

// Read the public action, never the private matter or the wording of a label.
function gesture(action) {
  if (action.skillPose) return action.skillPose;
  if (action.kind==='salt') return action.saltTask==='boil'?'draw':action.saltTask==='scout'?'watch':'build';
  if (action.kind === 'salmonWatch') return 'watch';
  if (action.fair) return action.fair.task==='trade'?'gift':action.fair.task==='gather'?'garland':
    action.fair.input==='wood'?'carve':'build';
  if (action.kind === 'festival') return action.festivalTask === 'visit' ? 'listen' : action.festivalTask;
  if (action.kind === 'compose') return 'report';
  if (action.kind === 'pastime') {
    if (action.pastime === 'angle') return 'fish';
    if (['stars', 'herbs', 'ramble', 'play', 'swim', 'hound', 'bowls'].includes(action.pastime)) return action.pastime;
    return 'watch';
  }
  if (action.kind !== 'matter') return null;
  const meeting = exchange(action);
  if (meeting) return action.met != null ? meeting : 'watch';
  if (['make', 'help', 'mend'].includes(action.response)) return 'build';
  if (['watch', 'search', 'look', 'quiet', 'silence'].includes(action.response)) return 'watch';
  if (['play', 'laugh', 'banter', 'tease'].includes(action.response)) return 'play';
  if (['comfort', 'thanks', 'confide'].includes(action.response)) return 'listen';
  return 'speak';
}

export function residentActivity(actor, moving, position = {}) {
  const action = actor.action ?? {}, { kind, phase, job, queued, cast } = action;
  const ready = !moving && phase === 'working' && !queued;
  const doing = ready && !action.indoors && (position.gesture || gesture(action));
  const working = ready && (Boolean(doing) || kind === 'work' || kind === 'report' || kind === 'chore' || kind === 'apprentice');
  return { kind, working, job: doing || (kind === 'report' ? 'report' : job === 'fish' && !cast ? 'bait' : job),
    carry: moving ? carried(action) : null, ...(action.salmonNet && { salmonNet: true }),
    ...(position.seated && { seated: position.seated }) };
}

// The thing in someone's hands: the tool of the work they are at, or what they carry on the way.
export const toolFor = ({ working, job, carry, salmonNet }) =>
  working && salmonNet ? 'net' : working && Object.hasOwn(tools, job) ? tools[job] : carry ?? null;

const chopRate = 0.75;
const actorTime = (now, index) => now / 1000 + index * 1.7;

export function chopDelay(now, index) {
  const phase = (actorTime(now, index) * chopRate) % 1;
  return ((0.98 - phase + 1) % 1) / chopRate;
}

export function residentPose({ moving, gone, now, index, kind, job, working, carry, seated, salmonNet, still = false }) {
  const t = actorTime(still ? 0 : now, index);
  let legSwing = 0, armR = 0, armL = 0, spreadR = -0.13, lean = 0, sway = 0, nod = 0, lift = 0;
  if (moving) {
    const stride = still ? 0 : Math.sin(gone * 9);
    legSwing = stride * 0.62; armR = -stride * 0.5; armL = stride * 0.5; lean = -0.07; lift = still ? 0 : Math.abs(Math.cos(gone * 9)) * 0.007;
    // A load stills the arm that holds it: both arms round a bundle, a hand up to steady a sack on the
    // shoulder, an arm down for a basket or pail, and a little forward for anything else.
    if (carry === 'bundle') { armR = armL = -1.05; lean = -0.1; }
    else if (carry === 'sack') armR = -2.5;
    else if (carry === 'basket' || carry === 'pail') armR = -0.08;
    else if (carry) armR = -0.35;
  } else if (seated === 'swing') {
    armR = armL = -3; spreadR = 0.29;
  } else if (working && job === 'dance') {
    const beat = (still ? 0 : now) * 0.0062 + (index % 2) * Math.PI;
    legSwing = 0.51 * Math.sin(beat);
    armR = -1.39 - 0.49 * Math.cos(beat); armL = -1.37 + 0.49 * Math.cos(beat);
    spreadR = -0.65; lift = 0.022 * Math.abs(Math.sin(beat)); sway = 0.12 * Math.cos(beat);
  } else if (working && job === 'music') {
    armR = -1.99; armL = -1.68; spreadR = 0.27;
    sway = 0.065 * Math.cos(t * 3.1); nod = 0.14 + 0.045 * Math.sin(t * 6.2);
  } else if (working && job === 'garland') {
    armR = -2.34 + 0.42 * Math.sin(t * 2.1); armL = -2.32; nod = -0.21;
  } else if (working && job === 'carve') {
    armR = -1.24; armL = -1.1 + 0.23 * Math.sin(t * 4.9); nod = 0.3; lean = -0.19;
  } else if (working && (job === 'gift' || job === 'receive')) {
    const reach = 0.5 + 0.5 * Math.sin((still ? 0 : now) * 0.0016);
    armR = -0.96 - 0.51 * reach; armL = job === 'gift' ? -0.74 : armR;
    lean = -0.12 * reach; nod = 0.16 - 0.12 * reach;
  } else if (working && job === 'peace') {
    const bow = (1 + Math.sin(t * 1.55)) / 2;
    armR = -1.13 - 1.08 * bow; spreadR = 0.36 * bow; armL = -0.33; lean = -0.27 * bow; nod = 0.1 + 0.21 * bow;
  } else if (working && job === 'listen') {
    nod = 0.11 + Math.max(0, Math.sin(t * 2.4)) * 0.2; armR = -0.48; lean = -0.07;
  } else if (working && job === 'watch') {
    armR = -2.67; spreadR = 0.21; lean = -0.13; sway = Math.sin(t * 0.85) * 0.12; nod = -0.1;
  } else if (working && job === 'stars') {
    nod = -0.55; lean = 0.16; sway = Math.sin(t * 0.47) * 0.08; armR = armL = 0.25;
  } else if (working && job === 'ramble') {
    armR = 0.28; armL = -0.38; nod = Math.sin(t * 0.85) * 0.18; sway = Math.sin(t) * 0.1;
  } else if (working && job === 'swim') {
    lean = -0.64; armR = -1.07 + Math.sin(t * 2.5); armL = -1.07 - Math.sin(t * 2.5); sway = Math.cos(t * 2.5) * 0.16;
  } else if (working && job === 'play') {
    const up = Math.max(0, Math.sin(t * 3.4));
    armR = -0.85 - 1.45 * up; armL = armR; lift = up * 0.034; sway = Math.cos(t * 1.7) * 0.14;
  } else if (working && job === 'hound') {
    nod = 0.35; armR = -1.12 - Math.max(0, Math.sin(t * 2)) * 1.13; lean = -0.26;
  } else if (working && job === 'bowls') {
    lean = -0.46; armR = -0.3 + Math.sin(t * 2.2) * 0.86; armL = -1.15; nod = 0.12;
  } else if (working && job === 'cut') {
    // Raise the tool slowly and bring it down fast.
    const s = (t * chopRate) % 1, up = s < 0.72 ? s / 0.72 : 1 - (s - 0.72) / 0.28;
    armR = -0.5 - 2.0 * up; armL = -0.4 - 0.9 * up; lean = -0.12 - 0.16 * (1 - up);
  } else if (working && (job === 'build' || job === 'mend')) {
    // Brace the piece in one hand and tap it with the mallet.
    const tap = Math.pow(Math.max(0, Math.sin(t * (job === 'build' ? 5 : 7))), 2);
    armR = -1.2 - 0.85 * tap; armL = -1.19; lean = -0.2; nod = 0.19;
  } else if (working && job === 'cobbleShoes') {
    const tap = Math.pow(Math.max(0, Math.sin(t * 9)), 2);
    armR = -1.14 - 0.32 * tap; armL = -1.08; lean = -0.29; nod = 0.24;
  } else if (working && job === 'sortLeather') {
    armR = -1.1 + 0.22 * Math.sin(t * 3); armL = -1.06 - 0.18 * Math.sin(t * 3); lean = -0.23; nod = 0.23;
  } else if (working && (job === 'gatherWild' || job === 'herbs')) {
    armR = -0.85 - 0.32 * Math.sin(t * 2.3); armL = -0.68; lean = -0.35; nod = 0.17;
  } else if (working && (job === 'harvest' || job === 'weed' || job === 'bait')) {
    // Bent to the corn, sweeping the sickle across.
    lean = -0.62; armR = -0.75 + Math.sin(t * 2.6) * 0.28; spreadR = -0.13 + Math.sin(t * 2.6) * 0.55; armL = -0.95; nod = 0.25;
  } else if (working && job === 'bake') {
    // Working the peel in and out of the oven mouth.
    const push = Math.sin(t * 1.9) * 0.24; armR = -1.3 + push; armL = -1.15 + push; lean = -0.1 - push * 0.25;
  } else if (working && job === 'draw') {
    // Hauling the rope hand over hand.
    armR = -1.25 + Math.sin(t * 3.2) * 0.5; armL = -1.25 - Math.sin(t * 3.2) * 0.5; lean = -0.08;
  } else if (working && job === 'waterBarley') {
    armR = -1.2 - Math.sin(t * 1.8) * 0.35; armL = -0.9; lean = -0.3;
  } else if (working && salmonNet) {
    const liftNet = (1 + Math.sin(t * 1.45)) / 2;
    armR = -0.8 - liftNet * 0.85; armL = armR + 0.18;
    lean = -0.34 + liftNet * 0.3; nod = 0.17;
  } else if (working && job === 'fish') {
    armR = -1.3 + Math.sin(t * 0.8) * 0.07; armL = -0.85; sway = Math.sin(t * 0.6) * 0.03;
  } else if (working && job === 'hunt') {
    lean = -0.18; nod = 0.22 + Math.sin(t * 1.1) * 0.1; sway = Math.sin(t * 1.3) * 0.09;
  } else if (working && job === 'mill') {
    armR = -1.0; armL = -1.0; lean = -0.14; sway = Math.sin(t * 1.3) * 0.04;
  } else if (working && job === 'weave') {
    armR = -1.05 + Math.sin(t * 5) * 0.14; armL = -1.0 - Math.sin(t * 5) * 0.14; lean = -0.1; nod = 0.18;
  } else if (working && job === 'keep') {
    armR = -0.87 - Math.max(0, Math.sin(t * 2.8)) * 0.75; armL = -1.02; nod = 0.21;
  } else if (working && job === 'report') {
    // Hold the board steady and make short marks with the other hand.
    armR = -1.35 + Math.sin(t * 4.4) * 0.16; armL = -1.02; nod = 0.3;
  } else if (working && job === 'fetchWood') {
    armR = -1.12; armL = -1.12; sway = Math.sin(t * 1.4) * 0.08; lean = -0.24;
  } else if (kind === 'waiting') {
    // A hand to the chin, and the weight shifting from foot to foot.
    armR = -2.25 + Math.sin(t * 0.8) * 0.06; armL = -0.2; nod = 0.14; sway = Math.sin(t * 0.7) * 0.05;
  } else if (kind === 'social' || kind === 'meeting' || (working && job === 'speak')) {
    // Talking with the hands, now and then.
    const speak = Math.max(0, Math.sin(t * 1.1)) * Math.max(0, Math.sin(t * 0.37 + 1));
    armR = -0.25 - speak * 0.95; armL = -0.1 - Math.max(0, Math.sin(t * 0.9 + 2)) * 0.25; sway = Math.sin(t * 0.6) * 0.03; nod = Math.sin(t * 1.4) * 0.05;
  } else {
    sway = Math.sin(t * 0.8) * 0.025; armR = Math.sin(t * 0.8) * 0.04; armL = -armR;
  }
  return { legSwing, armR, armL, spreadR, lean, sway, nod, lift };
}
