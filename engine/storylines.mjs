// Longer threads: things that take several steps and more than one person to come out. A child not home
// at dusk and the neighbours who go looking. A false tale that goes round until its subject hears where
// it began. A kindness that calls for a return. A friend who sits two quarrellers down together. These
// use the same matters as the rest (see happenings.mjs) and are drawn with the day's incidents.
import { roll, chance, pick, draw, first, has, affinity, bond, trust, feel, feels, unfeel, moodsOf, talk, told, tally, keep, openMatter, closeMatter, defineMatter,
  byId, nudge, quirk, book, relieve, owe, third, together, fresh, vary, queueRemark } from './happenings.mjs';
import { warmthOf } from './bonds.mjs';
import { weatherAt, windAt } from './seasons.mjs';
import { place, placesOf } from './roads.mjs';
import { prepareChildren } from './children.mjs';
import { restDay } from './workday.mjs';
import { registerIncident, helpers, children } from './incidents.mjs';
import { registerEncounter } from './encounters.mjs';

const DAY = 1440;
const { up, whereabouts, hour, their, they, them, count, open } = helpers;
const list = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
const kinOf = (state, child) => child.parents.map(id => byId(state, id)).filter(Boolean);
const childOf = child => (child.sex === 'f' ? 'girl' : 'boy');

// ---------------------------------------------------------------- a kindness returned

const TOKENS = ['a dish of baked apples', 'a pot of dripping', 'a pair of tallow candles', 'a jar of pickled onions', 'a hot loaf-end with honey', 'a bunch of dried lavender'];
defineMatter('thanks', {
  says: (actor, m) => m.owner === actor.id ? m.otherName + ' did me a kindness: ' + m.data.forWhat + '. I have not yet returned it.' : null,
  choices(actor, m, state) {
    const other = m.owner === actor.id && state.world.minute - m.since >= 240 && byId(state, m.other), at = other && whereabouts(state, other);
    return at ? [{ key: 'return', label: 'Taking ' + other.name + ' something by way of thanks', target: at.id, minutes: 10, peerId: other.id,
      describe: 'Take ' + other.name + ' a small gift from your own larder by way of thanks for ' + m.data.forWhat, score: 42 + (has(actor, 'generous') ? 12 : 0), reason: first(other) + ' did me a kindness.' }] : [];
  },
  tick(m, state) { if (state.world.minute - m.since === 240) nudge(state, [m.owner]); },
  finish(actor, m, action, state, emit) {
    const other = byId(state, m.other);
    if (other) {
      const token = vary(state.world, 'token', TOKENS);
      bond(state, other, actor, 5, { earned: true, text: actor.name + ' brought me ' + token + ' by way of thanks.', back: 2 });
      told(state, emit, { text: actor.name + ' took ' + other.name + ' ' + token + ' by way of thanks for ' + m.data.forWhat + '.', ids: [actor.id, other.id], kind: 'thanks', tone: 'warm', notable: 3, thread: m.id, cap: 'thanksReturned', most: 1 });
    }
    closeMatter(state.world, m);
  },
});

// ---------------------------------------------------------------- a friend between two quarrellers

defineMatter('mediate', {
  says: (actor, m) => m.owner === actor.id ? m.data.aName + ' and ' + m.data.bName + ', both friends of mine, have not spoken since their quarrel over ' + m.data.cause + '.' : null,
  choices(actor, m, state) {
    if (m.owner !== actor.id || !book(state.world).matters[m.data.rift]) return [];
    const at = placesOf(state.map, 'alehouse')[0] || place(state.map, 'green');
    return at ? [{ key: 'bring', label: 'Bringing ' + m.data.aName + ' and ' + m.data.bName + ' together', target: at.id, minutes: 30,
      describe: 'Get ' + m.data.aName + ' and ' + m.data.bName + ' to sit down together at ' + at.name + ' and settle their quarrel over ' + m.data.cause, score: 40 + (has(actor, 'generous') ? 10 : 0) + (has(actor, 'gregarious') ? 6 : 0), reason: 'Two friends of mine are not speaking.' }] : [];
  },
  tick(m, state) { if (!book(state.world).matters[m.data.rift]) closeMatter(state.world, m); },
  finish(actor, m, action, state, emit) {
    const { world } = state, rift = book(world).matters[m.data.rift], a = byId(state, m.data.a), b = byId(state, m.data.b);
    const at = place(state.map, action.target)?.name || 'the green';
    if (!rift || !a || !b) return closeMatter(world, m);
    if (![a, b].every(p => together(actor, p))) return;
    if (chance(world, 0.5 + 0.25 * affinity(state, a, b) + (has(actor, 'generous') ? 0.15 : 0) + (has(actor, 'gregarious') ? 0.1 : 0))) {
      bond(state, a, b, 9, { earned: true, text: 'We made it up over ' + m.data.cause + ', thanks to ' + actor.name + '.' });
      for (const [p, q] of [[a, b], [b, a]]) { unfeel(p, 'sore', q); bond(state, p, actor, 4, { earned: true, back: 1 }); }
      feel(actor, 'proud', world.minute, 10, 'bringing ' + first(a) + ' and ' + first(b) + ' back to speaking terms');
      told(state, emit, { text: actor.name + ' sat ' + a.name + ' and ' + b.name + ' down together at ' + at + ' over their quarrel about ' + m.data.cause + ', and would not let either leave until they had shaken hands.', ids: [actor.id, a.id, b.id], kind: 'mediate', tone: 'warm', notable: 5, thread: rift.id, importance: 8 });
      closeMatter(world, rift);
    } else {
      const stubborn = chance(world, 0.5) ? a : b;
      feel(actor, 'low', world.minute, 8, 'failing to bring ' + first(a) + ' and ' + first(b) + ' together');
      told(state, emit, { text: actor.name + ' tried to bring ' + a.name + ' and ' + b.name + ' together over their quarrel about ' + m.data.cause + '. ' + first(stubborn) + ' would not come.', ids: [actor.id, a.id, b.id], kind: 'mediate', tone: 'sour', notable: 4, thread: rift.id });
    }
    closeMatter(world, m);
  },
});

// ---------------------------------------------------------------- a child not home at dusk

const HIDES = [['wood', 'curled up asleep under a hazel in the coppice', 'asleep in the coppice'], ['barn', 'asleep in the hay in the barn', 'asleep in the barn'],
  ['orchard', 'up an apple tree in the orchard, afraid to climb down', 'up a tree in the orchard'], ['fishing', 'on the fishing bank, watching for the otter', 'down on the fishing bank'],
  ['pasture', 'asleep against a ewe in the pasture', 'asleep in the pasture']];
defineMatter('lostChild', {
  tick(m, state, emit) {
    if (m.stage !== 'outing') return;
    const child = children(state).find(c => c.id === m.data.childId);
    if (!child) return closeMatter(state.world, m);
    if (child.action.target !== m.data.at || child.action.phase !== 'working') return;
    m.stage = 'missing';
    nudge(state, m.data.open);
    for (const parent of m.data.parents.map(id => byId(state, id)).filter(Boolean)) {
      feel(parent, 'worried', state.world.minute, 4, child.name + ' not being home at dusk');
    }
    told(state, emit, { text: child.name + ', ' + m.data.kin + ', has not come home, and it is getting dark.',
      ids: m.data.parents, kind: 'lostChild', tone: 'sour', notable: 6, thread: m.id, importance: 8 });
  },
  says: (actor, m) => m.stage === 'missing' && open(m, actor) && !m.data.searched[actor.id] ? m.data.child + ', ' + m.data.kin + ', has not come home and it is getting dark.' : null,
  choices(actor, m, state) {
    if (m.stage !== 'missing' || !open(m, actor) || m.data.searched[actor.id]) return [];
    // Each searcher takes a different part of the parish.
    const spot = m.data.spots[(m.data.open.indexOf(actor.id) + Object.keys(m.data.searched).length) % m.data.spots.length], site = place(state.map, spot);
    return site ? [{ key: 'search', label: 'Searching for ' + m.data.child, target: spot, minutes: 22,
      describe: 'Go out with a lantern and search ' + site.name + ' for ' + m.data.child + ', ' + m.data.kin + ', who has not come home', score: 70 + (m.data.parents.includes(actor.id) ? 20 : 0), reason: 'A child is missing at dusk.' }] : [];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, site = place(state.map, action.target);
    m.data.searched[actor.id] = action.target;
    // A lantern does not show much: a searcher in the right place can still walk past.
    const child = children(state).find(c => c.id === m.data.childId);
    if (!child || action.target !== m.data.at || !together(actor, child) || !chance(world, 0.8)) return told(state, emit, { text: actor.name + ' searched ' + (site?.name || 'the lanes') + ' by lantern for ' + m.data.child + ' and did not find ' + them({ sex: m.data.sex }) + '.', ids: [actor.id], kind: 'lostChild', notable: 2, thread: m.id });
    const parents = m.data.parents.map(id => byId(state, id)).filter(Boolean);
    for (const p of parents) if (p !== actor) { bond(state, p, actor, 12, { earned: true, text: actor.name + ' found ' + m.data.child + ' and showed the way home.', back: 3 }); feel(p, 'grateful', world.minute, 30, first(actor) + ' finding ' + m.data.child, actor); }
    // One household, one debt of thanks.
    if (parents[0] && parents[0] !== actor) owe(state, parents[0], actor, 'finding ' + m.data.child);
    feel(actor, 'proud', world.minute, 16, 'finding ' + m.data.child);
    const out = Object.keys(m.data.searched).length;
    told(state, emit, { text: actor.name + ' found ' + m.data.child + ' ' + m.data.how + ' and showed the way home' + (out > 2 ? '. ' + count(out) + ' neighbours had been out with lanterns.' : '.'),
      ids: [actor.id, ...parents.map(p => p.id)], kind: 'lostChild', tone: 'warm', notable: 7, thread: m.id, importance: 9 });
    talk(world, actor.name + ' found ' + m.data.child + ' ' + m.data.how, [actor.id], 3);
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    if (m.stage !== 'missing') return;
    const out = Object.keys(m.data.searched).length, parents = m.data.parents.map(id => byId(state, id)).filter(Boolean);
    for (const p of parents) feel(p, 'shaken', state.world.minute, 14, m.data.child + ' being out after dark');
    told(state, emit, { text: m.data.child + ' set off home from ' + place(state.map, m.data.at).name + ' after dark. '
      + (out > 1 ? count(out) + ' neighbours had been out looking and none had found ' + them({ sex: m.data.sex }) + '.' : out ? 'One neighbour had been out looking and had not found ' + them({ sex: m.data.sex }) + '.' : 'Nobody had gone to look.'), ids: parents.map(p => p.id), kind: 'lostChild', notable: 5, thread: m.id });
  },
});

// ---------------------------------------------------------------- fire in the thatch

defineMatter('fire', {
  says: (actor, m) => open(m, actor) && !m.data.came.includes(actor.id) ? 'The thatch round ' + m.ownerName + '’s chimney is alight.' : null,
  choices: (actor, m) => open(m, actor) && !m.data.came.includes(actor.id) ? [{ key: 'water', label: 'Carrying water to ' + m.ownerName + '’s roof', target: m.data.home, minutes: 14,
    describe: 'Run with buckets to ' + m.ownerName + '’s cottage, where the thatch round the chimney has caught fire', score: 88, reason: 'A roof is on fire.' }] : [],
  finish(actor, m) { m.data.came.push(actor.id); actor.needs.fatigue = Math.min(100, actor.needs.fatigue + 8); },
  lapse(m, state, emit) {
    const { world } = state, owner = byId(state, m.owner), came = m.data.came.map(id => byId(state, id)).filter(a => a && a !== owner);
    if (!owner) return;
    for (const a of came) { bond(state, owner, a, 9, { earned: true, text: a.name + ' came running with buckets when my thatch caught.', back: 3 }); feel(a, 'proud', world.minute, 10, 'helping save ' + first(owner) + '’s roof'); }
    if (came.length >= 3) {
      feel(owner, 'grateful', world.minute, 30, 'the neighbours who saved my roof');
      told(state, emit, { text: list(came.map(a => a.name)) + ' had the fire in ' + owner.name + '’s thatch out with buckets from the well before it took hold. The roof is scorched and whole.', ids: [owner.id, ...came.map(a => a.id)], kind: 'fire', tone: 'warm', notable: 7, thread: m.id, importance: 9, site: m.data.home });
    } else if (came.length) {
      feel(owner, 'shaken', world.minute, 24, 'the fire in my thatch');
      told(state, emit, { text: list(came.map(a => a.name)) + ' helped ' + owner.name + ' put out the fire in the thatch, but not before a cartload of it was lost. The rest of the village was slow to come.', ids: [owner.id, ...came.map(a => a.id)], kind: 'fire', notable: 7, thread: m.id, importance: 9, site: m.data.home });
    } else {
      feel(owner, 'low', world.minute, 36, 'fighting the fire in my thatch alone');
      told(state, emit, { text: owner.name + ' beat out the fire in the thatch alone with a wet sack and lost half the roof on that side. Nobody came.', ids: [owner.id], kind: 'fire', tone: 'sour', notable: 7, thread: m.id, importance: 9, site: m.data.home });
    }
    talk(world, 'the thatch round ' + owner.name + '’s chimney caught fire', [owner.id], 3, { heard: [owner.id, ...came.map(a => a.id)], thread: m.id });
  },
});

// ---------------------------------------------------------------- a false tale

const TALES = { mill: 'keeps a heavy thumb on the mill scale', bake: 'bakes with the sweepings of the bolting-cloth', keep: 'keeps a private tally of the stores', cut: 'sells village firewood on the quiet in Ashby',
  weave: 'weaves short measure and stretches it wet', draw: 'lets the well bucket foul and says nothing', harvest: 'shifts the boundary stakes of the strips by night', mend: 'mends with green wood that will warp by spring',
  report: 'makes up half of what goes in the Daily' };
defineMatter('rumour', {
  says: (actor, m) => m.owner === actor.id && m.stage === 'heard' ? 'A tale is going round that ' + actor.name + ' ' + m.data.tale + '. It is a lie, and I am told it began with ' + m.otherName + '.' : null,
  choices(actor, m, state) {
    const source = m.owner === actor.id && m.stage === 'heard' && byId(state, m.other), at = source && whereabouts(state, source);
    return at ? [{ key: 'confront', label: 'Having it out with ' + source.name + ' about the tale', target: at.id, minutes: 12, peerId: source.id,
      describe: 'Go to ' + source.name + ', who started the false tale that ' + actor.name + ' ' + m.data.tale + ', and have it out', score: 50, reason: 'A lie is going round about me.' }] : [];
  },
  tick(m, state, emit) {
    const { world } = state, subject = byId(state, m.owner), source = byId(state, m.other);
    if (!subject || !source) return closeMatter(world, m);
    if (m.stage !== 'open') return;
    const item = book(world).talk.find(t => t.id === m.data.talk);
    if (!item?.heard.includes(subject.id)) return;
    const heard = item.heard.length - 1, teller = byId(state, item.toldSubjectBy);
    m.stage = 'heard';
    m.due = world.minute + 2 * DAY;
    nudge(state, [subject.id]);
    feel(subject, 'sore', world.minute, 30, 'the tale ' + first(source) + ' started about me', source);
    bond(state, subject, source, -8, { back: 0, text: source.name + ' started a false tale that ' + subject.name + ' ' + m.data.tale + '.' });
    told(state, emit, { text: subject.name + ' has heard' + (teller ? ' from ' + teller.name : '') + ' what is being said, that ' + they(subject) + ' ' + m.data.tale + ', and that it began with ' + source.name + '.' + (heard > 1 ? ' ' + count(heard) + ' of the village have had it told them.' : ''),
      ids: teller ? [subject.id, teller.id] : [subject.id], kind: 'rumour', tone: 'sour', notable: 5, thread: m.id, importance: 8,
      details: { storyId: item.id, learnedBy: subject.id, ...(item.toldSubjectBy && { toldBy: item.toldSubjectBy }) } });
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, source = byId(state, action.peerId);
    if (!source) return;
    if (chance(world, 0.5 + 0.2 * affinity(state, actor, source) + (has(source, 'generous') ? 0.15 : 0))) {
      feel(source, 'ashamed', world.minute, 24, 'the tale I started about ' + first(actor), actor);
      unfeel(actor, 'sore', source);
      trust(state, actor, source, -3);
      told(state, emit, { text: actor.name + ' had it out with ' + source.name + ' over the tale that ' + they(actor) + ' ' + m.data.tale + '. ' + first(source) + ' owned it was idle talk and has taken it back before the neighbours.', ids: [actor.id, source.id], kind: 'rumour', notable: 5, thread: m.id, importance: 8 });
      talk(world, source.name + ' has taken back the tale about ' + actor.name, [source.id, actor.id], 2);
    } else {
      bond(state, actor, source, -8, { text: source.name + ' would not take back the tale about me.', backText: actor.name + ' called me a liar to my face.' });
      trust(state, actor, source, -8, source.name + ' spread a tale about me and would not take it back.');
      feel(source, 'sore', world.minute, 24, first(actor) + ' calling me a liar', actor);
      openMatter(state, 'rift', { owner: source, other: actor, hours: 96, data: { cause: 'the tale ' + first(source) + ' told of ' + first(actor) } });
      told(state, emit, { text: actor.name + ' had it out with ' + source.name + ' over the tale that ' + they(actor) + ' ' + m.data.tale + '. ' + first(source) + ' stood by every word, and they parted enemies.', ids: [actor.id, source.id], kind: 'rumour', tone: 'sour', notable: 6, thread: m.id, importance: 9 });
    }
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    const subject = byId(state, m.owner);
    if (subject && m.stage === 'heard') told(state, emit, { text: subject.name + ' has let the talk blow over and said nothing to anyone about it.', ids: [subject.id], kind: 'rumour', notable: 3, thread: m.id });
  },
});

// ---------------------------------------------------------------- knocking in the granary

const FOUND = [['a barn owl shut in behind the grain bins, which {x} let out through the door', 'warm'], ['a hedgehog going round and round in an empty meal tub', 'warm'],
  ['a loose shutter working in the wind, which {x} wedged with a peg', 'plain'], ['nothing at all, and {x} came home a good deal faster than {x} went', 'sour']];
defineMatter('knocking', {
  says: (actor, m) => open(m, actor) ? 'There has been knocking in the granary at night and nobody knows the cause.' : null,
  choices(actor, m, state) {
    const h = hour(state.world.minute);
    if (quirk(actor, 'bold') < 0.45 || h < 18.5 || h > 21.2) return [];
    return [{ key: 'watch', label: 'Keeping watch at the granary', target: m.data.place, minutes: 35,
      describe: 'Keep watch at the granary after dark to find out what has been knocking there at night', score: 42 + (has(actor, 'restless') ? 10 : 0) + (has(actor, 'steadfast') ? 6 : 0), reason: 'Somebody should find out what it is.' }];
  },
  tick(m, state) { if (hour(state.world.minute) === 18.5) nudge(state, state.actors.filter(a => quirk(a, 'bold') >= 0.45).map(a => a.id)); },
  finish(actor, m, action, state, emit) {
    const { world } = state, [found, tone] = pick(world, FOUND);
    relieve(actor, 25);
    feel(actor, tone === 'sour' ? 'shaken' : 'proud', world.minute, 10, 'the night I kept watch at the granary');
    told(state, emit, { text: actor.name + ' kept watch at the granary after dark and found ' + found.replaceAll('{x}', first(actor)) + '.', ids: [actor.id], kind: 'knocking', tone, notable: 5, thread: m.id });
    talk(world, actor.name + ' sat up at the granary and found ' + found.replaceAll('{x}', first(actor)).split(',')[0], [actor.id], 2);
    if (tone === 'sour') return;   // the knocking goes on, and somebody else may try
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    told(state, emit, { type: 'village', text: 'Nobody has got to the bottom of the knocking in the granary, and it is still spoken of after dark.', kind: 'knocking', notable: 3, thread: m.id });
  },
});

// ---------------------------------------------------------------- a dare

const DARES = [['swim the mill pool after dark', 'fishing', 'swam the mill pool after dark and came out blue and grinning', 'waded in to the knees, thought better of it, and has not heard the end of it'],
  ['fetch a sprig of holly from the far side of the coppice at night', 'wood', 'came back out of the dark coppice with a sprig of holly and a torn sleeve', 'came back out of the coppice at a run with no holly at all'],
  ['walk the ridge of the barn roof from end to end', 'barn', 'walked the ridge of the barn roof from end to end with arms out like a rope-dancer', 'got halfway along the barn ridge, sat down astride it, and had to be talked down']];
defineMatter('dare', {
  says: (actor, m) => m.owner === actor.id ? m.otherName + ' dared me to ' + DARES[m.data.dare][0] + '.' : null,
  choices(actor, m, state) {
    const h = hour(state.world.minute);
    if (m.owner !== actor.id || h < 16 || h > 21.2) return [];
    return [{ key: 'do', label: 'Taking up ' + m.otherName + '’s dare', target: m.data.place, minutes: 25,
      describe: 'Take up ' + m.otherName + '’s dare and ' + DARES[m.data.dare][0], score: 34 + (has(actor, 'restless') ? 16 : 0) - (has(actor, 'meticulous') ? 10 : 0), reason: 'I will not have it said I did not dare.' }];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, darer = byId(state, m.other), d = DARES[m.data.dare];
    relieve(actor, 40);
    if (chance(world, 0.45 + 0.4 * quirk(actor, 'bold'))) {
      feel(actor, 'proud', world.minute, 20, 'doing what ' + m.otherName + ' dared');
      if (darer) bond(state, darer, actor, 4, { earned: true, back: 2 });
      told(state, emit, { text: actor.name + ' ' + d[2] + ', as ' + m.otherName + ' had dared.', ids: [actor.id, ...(darer ? [darer.id] : [])], kind: 'dare', tone: 'warm', notable: 5, thread: m.id });
      talk(world, actor.name + ' ' + d[2], [actor.id], 2);
    } else {
      feel(actor, has(actor, 'gregarious') ? 'cheerful' : 'ashamed', world.minute, 12, 'the dare that went wrong');
      told(state, emit, { text: actor.name + ', dared by ' + m.otherName + ', ' + d[3] + '.', ids: [actor.id, ...(darer ? [darer.id] : [])], kind: 'dare', notable: 5, thread: m.id });
      talk(world, actor.name + ' ' + d[3], [actor.id], 2);
    }
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    const actor = byId(state, m.owner);
    if (actor) told(state, emit, { text: actor.name + ' has thought better of ' + m.otherName + '’s dare to ' + DARES[m.data.dare][0] + '.', ids: [actor.id], kind: 'dare', notable: 3, thread: m.id });
  },
});
registerEncounter({ key: 'dare', weight: (a, b, x) => ['alehouse', 'green'].includes(x.site?.kind) && x.w >= 30 && x.minute % DAY >= 900 && has(a, 'gregarious') !== has(b, 'reserved')
  && !Object.values(book(x.world).matters).some(m => m.kind === 'dare') ? 3 + (has(b, 'restless') ? 3 : 0) : 0, run(a, b, x) {
  const options = DARES.map((d, i) => [i, placesOf(x.state.map, d[1])[0]]).filter(([, p]) => p);
  if (!options.length) return false;
  const [dare, site] = pick(x.world, options);
  const m = openMatter(x.state, 'dare', { owner: b, other: a, hours: 30, data: { dare, place: site.id } });
  bond(x.state, a, b, 2);
  told(x.state, x.emit, { text: a.name + ' dared ' + b.name + ' ' + x.where + ' to ' + DARES[dare][0] + '.', ids: [a.id, b.id], kind: 'dare', notable: 4, thread: m.id });
} });

// ---------------------------------------------------------------- the day's incidents this file adds

registerIncident('lostChild', { weight: (state, x) => x.h >= 17 && x.h <= 19 && children(state).length ? 12 : 0, begin(state, emit) {
  prepareChildren(state);
  const { world, map } = state, child = pick(world, children(state).filter(c => !c.privateOuting && c.id));
  if (!child) return false;
  const parents = kinOf(state, child);
  const spots = HIDES.map(([kind, how, where]) => [placesOf(map, kind)[0]?.id, how, where]).filter(([id]) => id);
  if (!parents.length || spots.length < 3) return false;
  const [at, how, where] = pick(world, spots), kin = parents.map(first).join(' and ') + '’s ' + childOf(child);
  const m = openMatter(state, 'lostChild', { owner: null, hours: 2.6, stage: 'outing', data: { childId: child.id, child: child.name, sex: child.sex, kin, parents: parents.map(p => p.id), at, how, where, spots: spots.map(s => s[0]), searched: {}, open: up(state).map(a => a.id) }, nudge: false });
  child.privateOuting = m.id;
} });
registerIncident('fire', { weight: (state, x) => x.h >= 7 && x.h <= 20 && x.sky.temp < 14 ? 2.5 : 0, begin(state, emit) {
  const { world, map } = state, owner = pick(world, state.actors.filter(a => world.cottages?.[a.home]));
  const site = owner && place(map, owner.home);
  if (!site) return false;
  const who = up(state).sort((p, q) => Math.hypot(p.position.x - site.x, p.position.y - site.y) - Math.hypot(q.position.x - site.x, q.position.y - site.y)).slice(0, 8);
  const m = openMatter(state, 'fire', { owner, hours: 1, data: { home: owner.home, came: [], open: who.map(a => a.id) }, nudge: false });
  nudge(state, m.data.open);
  // A fire does not wait for anyone to finish what they were doing.
  for (const a of who) if (['leisure', 'social'].includes(a.action.kind)) a.action.remaining = Math.min(a.action.remaining, 1);
  told(state, emit, { text: 'A spark from the chimney set the thatch of ' + owner.name + '’s cottage alight.', ids: [owner.id], kind: 'fire', tone: 'sour', notable: 7, thread: m.id, site: owner.home, importance: 9, also: m.data.open });
} });
registerIncident('rumour', { every: 4, weight: (state) => state.actors.some(a => TALES[a.trade]) ? 7 : 0, begin(state, emit) {
  const { world } = state, source = pick(world, state.actors.filter(a => has(a, 'gregarious') || has(a, 'restless')));
  const subject = source && pick(world, state.actors.filter(a => a !== source && a.spouse !== source.id && TALES[a.trade] && affinity(state, a, source) < 0.25));
  if (!subject) return false;
  const tale = TALES[subject.trade];
  talk(world, '', [subject.id], 3, { heard: [source.id], that: subject.name + ' ' + tale });
  const item = book(world).talk.at(-1);
  item.thread = openMatter(state, 'rumour', { owner: subject, other: source, hours: 96, data: { tale, talk: item.id }, nudge: false }).id;
} });
registerIncident('knocking', { weight: (state, x) => x.h <= 10 && placesOf(state.map, 'granary')[0] ? 4 : 0, begin(state, emit) {
  const { world, map } = state, site = pick(world, placesOf(map, 'granary')), hearer = pick(world, state.actors);
  if (!hearer) return false;
  const m = openMatter(state, 'knocking', { owner: null, hours: 62, data: { place: site.id, open: state.actors.filter(a => quirk(a, 'bold') >= 0.45).map(a => a.id) }, nudge: false });
  feel(hearer, 'shaken', world.minute, 8, 'the knocking in the granary last night');
  told(state, emit, { text: hearer.name + ' heard knocking from inside the granary last night, with the door barred and nobody in it, and will not walk past it after dark.', ids: [hearer.id], kind: 'knocking', notable: 5, thread: m.id, site: site.id });
  talk(world, hearer.name + ' heard knocking in the barred granary at night', [hearer.id], 3);
} });
registerIncident('bakeOff', { weight: (state, x) => x.h >= 8 && x.h <= 11 && state.actors.filter(a => a.trade === 'bake').length >= 2 && place(state.map, 'green') ? 4 : 0, begin(state, emit) {
  const { world } = state, [a, b] = state.actors.filter(p => p.trade === 'bake').sort(() => roll(world) - 0.5);
  const judges = up(state).filter(j => j !== a && j !== b && j.spouse !== a.id && j.spouse !== b.id).sort(() => roll(world) - 0.5).slice(0, 3);
  if (judges.length < 3) return false;
  const votes = judges.map(j => warmthOf(j, a.id) / 200 + quirk(a, 'baking') + roll(world) * 0.8 > warmthOf(j, b.id) / 200 + quirk(b, 'baking') + roll(world) * 0.8 ? a : b);
  const forA = votes.filter(v => v === a).length, [w, l, n] = forA >= 2 ? [a, b, forA] : [b, a, 3 - forA];
  const t = tally(world, 'bakeOff', w.id);
  feel(w, 'proud', world.minute, 24, 'my loaf being judged the better');
  feel(l, 'envious', world.minute, 24, first(w) + '’s loaf being judged better than mine', w);
  bond(state, l, w, -3, { back: 0 });
  told(state, emit, { text: a.name + ' and ' + b.name + ' each claimed the better loaf, so ' + list(judges.map(j => j.name)) + ' tasted both on the green. ' + (n === 3 ? 'All three' : 'Two of the three') + ' gave it to ' + first(w)
    + (t[w.id] > 1 ? ', as they did last time.' : '.') + ' ' + first(l) + ' says the judges have no palate.', ids: [a.id, b.id, ...judges.map(j => j.id)], kind: 'bakeOff', notable: 5, site: 'green' });
  talk(world, w.name + '’s loaf was judged better than ' + l.name + '’s', [w.id, l.id], 2);
} });
registerIncident('weather', { weight: (state, x) => windAt(state.world.minute, state.map.seed).strength > 0.72 || x.sky.temp <= 0 || (x.sky.rain > 0.6) ? 9 : 0, begin(state, emit) {
  const { world, map } = state, sky = weatherAt(world.minute, map.seed), who = pick(world, up(state)), other = who && pick(world, up(state).filter(a => a !== who));
  if (!who) return false;
  if (windAt(world.minute, map.seed).strength > 0.72) {
    feel(who, 'sore', world.minute, 4, 'the gale taking my washing');
    return void told(state, emit, { text: 'The gale took ' + who.name + '’s washing off the hedge and carried a shift as far as the mill race, where ' + first(who) + ' waded in after it.', ids: [who.id], kind: 'weather', notable: 4 });
  }
  if (sky.temp <= 0) return void told(state, emit, { text: who.name + ' went down full length on the ice in the lane' + (other ? ', in front of ' + other.name + ', who did not laugh until ' + first(who) + ' did.' : '.'), ids: [who.id, ...(other ? [other.id] : [])], kind: 'weather', notable: 4 });
  told(state, emit, { text: 'The rain came through ' + who.name + '’s thatch over the bed, and ' + first(who) + ' has moved the bed and set a crock under the drip.', ids: [who.id], kind: 'weather', notable: 3 });
} });

// ---------------------------------------------------------------- how the day sat with them

const ENDED = { sore: 'out of temper', low: 'with a heavy heart', ashamed: 'ashamed', worried: 'uneasy', shaken: 'shaken', envious: 'eaten with envy', proud: 'well pleased', cheerful: 'in high spirits',
  grateful: 'grateful', hopeful: 'hopeful', content: 'content', restless: 'restless' };
// At nightfall, a word on the one or two residents the day marked most. A feeling is told once.
export function nightfall(state, emit) {
  const { world } = state, minute = world.minute;
  if (minute % DAY !== 19 * 60 + 50 + Math.floor(minute / DAY) * 37 % 70) return;
  const marked = state.actors.flatMap(a => moodsOf(a, minute).filter(m => !m.said && m.since > minute - 14 * 60 && m.until > minute + 120 && m.kind !== 'content' && m.kind !== 'restless').map(m => [a, m]))
    .sort((p, q) => (q[1].until - q[1].since) - (p[1].until - p[1].since));
  const seen = new Set();
  for (const [actor, mood] of marked) {
    // Two sides of one quarrel are one piece of news.
    if (seen.has(actor.id) || seen.has(mood.about) || seen.size >= 1) continue;
    seen.add(actor.id);
    mood.said = true;
    // How the day has left them is theirs to say: it goes to the voice model, and the plain record stays private.
    const text = actor.name + ' ended the day ' + ENDED[mood.kind] + ': ' + third(mood.cause, actor) + '.';
    told(state, emit, { text, ids: [actor.id], kind: 'nightfall', tone: ['sore', 'low', 'ashamed', 'worried', 'shaken', 'envious'].includes(mood.kind) ? 'sour' : 'warm', notable: 2, importance: 4 });
    queueRemark(state, { ids: [actor.id], text: 'At the end of the day: ' + text, kind: 'nightfall' });
  }
}

// ---------------------------------------------------------------- meetings that carry a thread on

// Asking the person a tale is about whether it is true.
const asked = (x, a, b) => book(x.world).talk.find(t => t.how && !t.that && t.who.includes(b.id) && t.heard.includes(a.id) && !t.who.includes(a.id) && x.minute - t.minute >= 180 && x.minute - t.minute < 3 * DAY && !(t.asked || []).includes(a.id));
registerEncounter({ key: 'askAfter', weight: (a, b, x) => asked(x, a, b) ? 11 : 0, run(a, b, x) {
  const item = asked(x, a, b), mood = moodsOf(b, x.minute)[0]?.kind;
  (item.asked ??= []).push(a.id);
  bond(x.state, a, b, 2);
  const how = item.how.replace(b.name + '’s', their(b)).replace(b.name, they(b));
  const answer = ['sore', 'ashamed', 'low', 'shaken'].includes(mood) ? first(b) + ' said ' + they(b) + ' had heard enough about it for one week.'
    : has(b, 'reserved') ? first(b) + ' said there was nothing in it worth the telling, and then told it.' : first(b) + ' told it again from the beginning, with improvements.';
  told(x.state, x.emit, { text: a.name + ' asked ' + b.name + ' ' + x.where + ' whether it was true that ' + how + '. ' + answer, ids: [a.id, b.id], kind: 'askAfter', notable: 2 });
} });

// A weather sign read aloud, and remembered when the weather comes.
const SIGNS = [['the rooks are flying low', true], ['the smoke is lying flat along the thatch', true], ['the cat has washed behind both ears', true], ['an old break in the shin is aching', true],
  ['the sunset was red as a forge', false], ['the spiders are spinning long threads', false], ['the swifts were high at dusk', false], ['the dew was heavy on the green', false]];
defineMatter('forecast', {
  says: () => null,
  lapse(m, state, emit) {
    const { world, map } = state, a = byId(state, m.owner), b = byId(state, m.other);
    if (!a) return;
    let rained = false;
    for (let t = m.since; t <= m.due; t += 30) { const sky = weatherAt(t, map.seed); if (sky.rain || sky.snow) rained = true; }
    const right = rained === m.data.rain, t = tally(world, 'forecast:' + a.id, right ? 'right' : 'wrong'), n = (t.right || 0) + (t.wrong || 0);
    const record = n > 1 ? ' That is ' + count(t.right || 0).toLowerCase() + ' right out of ' + count(n).toLowerCase() + ' for ' + first(a) + '’s weather.' : '';
    if (right) feel(a, 'proud', world.minute, 8, 'reading the weather right');
    told(state, emit, { text: right ? (m.data.rain ? 'The rain came' : 'The day held dry') + ', as ' + a.name + ' said it would when ' + m.data.sign + '.' + (b ? ' ' + first(b) + ' has been reminded of it.' : '') + record
      : (m.data.rain ? 'No rain came' : 'It rained') + ', for all ' + a.name + ' said when ' + m.data.sign + (b ? ', and ' + first(b) + ' has asked after the sign since.' : '.') + record, ids: [a.id, ...(b ? [b.id] : [])], kind: 'forecast', tone: right ? 'warm' : 'plain', notable: 3, thread: m.id });
  },
});
registerEncounter({ key: 'forecast', weight: (a, b, x) => (has(a, 'steadfast') || has(a, 'reserved') || quirk(a, 'weatherwise') > 0.7) && x.minute % DAY >= 360 && x.minute % DAY <= 1140
  && !Object.values(book(x.world).matters).some(m => m.kind === 'forecast') ? 4 : 0, run(a, b, x) {
  const [sign, rain] = pick(x.world, SIGNS), dusk = Math.floor(x.minute / DAY) * DAY + DAY + 19 * 60;
  const m = openMatter(x.state, 'forecast', { owner: a, other: b, hours: (dusk - x.minute) / 60, data: { sign, rain }, nudge: false });
  bond(x.state, a, b, 2);
  told(x.state, x.emit, { text: a.name + ' told ' + b.name + ' ' + x.where + ' that ' + sign + ', and there will be ' + (rain ? 'rain before tomorrow night.' : 'no rain before tomorrow night.'), ids: [a.id, b.id], kind: 'forecast', notable: 2, thread: m.id });
} });

// A good word said to someone's face.
const PRAISE = { harvest: 'binds the neatest sheaf in the parish', mill: 'grinds the finest flour between here and Ashby', bake: 'bakes a loaf a bishop would not send back', cut: 'lays a hedge a hare could not get through',
  weave: 'makes cloth that would pass at Thornwick fair', mend: 'cuts a joint you could not slip a hair into', draw: 'has never once sent a pail up half full', keep: 'keeps the stores so a mouse could not steal unseen',
  report: 'could make a wet Monday sound worth reading about' };
registerEncounter({ key: 'compliment', weight: (a, b, x) => PRAISE[b.trade] && x.af > 0.05 && a.spouse !== b.id ? (!a.spouse && !b.spouse ? 5 : 1.5) + (has(a, 'generous') ? 2 : 0) : 0, run(a, b, x) {
  bond(x.state, a, b, 3, { back: 6, earned: true, backText: a.name + ' said I ' + PRAISE[b.trade].replace(/^(\w+)s /, '$1 ') + '.' });
  feel(b, 'cheerful', x.minute, 8, first(a) + '’s good word about my work', a);
  told(x.state, x.emit, { text: a.name + ' told ' + b.name + ' ' + x.where + ' that ' + they(b) + ' ' + PRAISE[b.trade] + '. ' + first(b) + ' ' + (has(b, 'reserved') ? vary(x.world, 'praised:shy', ['went red to the ears and found something to do.', 'said it was nothing, and was seen smiling at the well an hour later.', 'looked for the catch in it and could not find one.'])
      : vary(x.world, 'praised', ['said ' + first(a) + ' might say so more often.', 'said it was no more than the truth.', 'asked what ' + first(a) + ' wanted to borrow.', 'made ' + first(a) + ' say it again in front of a witness.'])),
    ids: [a.id, b.id], kind: 'compliment', tone: 'warm', notable: 2 });
} });

// ---------------------------------------------------------------- promises kept and broken

// The record of a promise kept or broken is plain. What it does between two people is not.
defineMatter('letdown', {
  says: (actor, m) => m.owner === actor.id ? 'I did not do the work I promised ' + m.otherName + ', and have said nothing to them about it.' : null,
  choices(actor, m, state) {
    const other = m.owner === actor.id && byId(state, m.other), at = other && whereabouts(state, other);
    return at ? [{ key: 'explain', label: 'Owning the broken promise to ' + other.name, target: at.id, minutes: 10, peerId: other.id,
      describe: 'Go to ' + other.name + ' and own that the work you promised was not done', score: 36 + (has(actor, 'steadfast') ? 12 : 0), reason: 'I gave my word and did not keep it.' }] : [];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, other = byId(state, action.peerId);
    if (!other) return;
    if (chance(world, 0.55 + 0.25 * affinity(state, other, actor) + (has(other, 'generous') ? 0.15 : 0))) {
      unfeel(other, 'sore', actor);
      bond(state, other, actor, 5, { earned: true, text: actor.name + ' came and owned the promise was not kept.', back: 2 });
      told(state, emit, { text: actor.name + ' went to ' + other.name + ' and owned that the promised work was not done. ' + first(other) + ' said to say no more about it.', ids: [actor.id, other.id], kind: 'letdown', tone: 'warm', notable: 4, thread: m.id });
    } else {
      feel(actor, 'ashamed', world.minute, 16, 'the promise to ' + first(other) + ' I did not keep', other);
      bond(state, actor, other, -2, { back: -2 });
      told(state, emit, { text: actor.name + ' went to ' + other.name + ' to explain the promise that was not kept. ' + first(other) + ' said a promise is a promise and went on with the work.', ids: [actor.id, other.id], kind: 'letdown', tone: 'sour', notable: 4, thread: m.id });
    }
    closeMatter(world, m);
  },
});
// Other files answer the village's own record too (see threads.mjs).
const watchers = [];
export const onEvents = fn => { watchers.push(fn); };
export function aftermath(state, events) {
  const { world } = state;
  for (const fn of watchers) fn(state, events);
  for (const e of events) {
    const verb = e.outcome?.verb, r = e.outcome?.terms;
    if (e.type !== 'social' || !r || (verb !== 'broken' && verb !== 'kept')) continue;
    const asker = byId(state, r.askerId), helper = byId(state, r.helperId);
    if (!asker || !helper || asker === helper) continue;
    if (verb === 'kept') {
      feel(asker, 'grateful', world.minute, 8, first(helper) + ' doing what was promised', helper);
      bond(state, asker, helper, 4, { earned: true, text: helper.name + ' did what was promised.', back: 2 });
      trust(state, asker, helper, 2);
      if (chance(world, 0.3)) owe(state, asker, helper, 'the promised work done in good time');
      continue;
    }
    feel(asker, 'sore', world.minute, 24, 'the promise ' + first(helper) + ' did not keep', helper);
    bond(state, asker, helper, -5, { back: 0, text: helper.name + ' promised me a shift and did not do it.' });
    talk(world, helper.name + ' did not keep a promise to ' + asker.name, [helper.id, asker.id], 2);
    if (!Object.values(book(world).matters).some(m => m.kind === 'letdown' && m.owner === helper.id)) openMatter(state, 'letdown', { owner: helper, other: asker, hours: 30, data: {} });
  }
}
