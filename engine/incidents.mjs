// Things that happen to the village. A day in Dalecrest used to hold nothing its residents had not
// planned. Here one to three things come up each day, drawn on the season, the weather and who is where:
// a ewe in the kitchen garden, a stranger at the door at dusk, a knife lost on the lane. Each is a matter
// (see happenings.mjs) that named residents can act on, with an outcome the engine decides and a cost for
// leaving it. Most leave something behind: a keepsake, a debt of thanks, a tale that goes round.
import { roll, chance, pick, draw, first, has, affinity, bond, trust, feel, unfeel, talk, told, tally, keep, openMatter, closeMatter, defineMatter,
  byId, nudge, quirk, book, relieve, owe } from './happenings.mjs';
import { personAtVisitSite } from './visits.mjs';
import { warmthOf, trustOf } from './bonds.mjs';
import { weatherAt } from './seasons.mjs';
import { place, placesOf } from './roads.mjs';
import { restDay } from './workday.mjs';
import { tooIll } from './lives.mjs';
import { dateOf } from './calendar.mjs';

const DAY = 1440;
const near = (a, b, reach = 4) => Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) <= reach;
const up = state => state.actors.filter(a => a.action.kind !== 'rest' && !tooIll(a));
const whereabouts = (state, other) => other.action.phase === 'travelling' || other.action.kind === 'rest' ? null : place(state.map, other.action.target);
const warmest = (state, x, n = 2, floor = 20) => state.actors.filter(a => a !== x && warmthOf(a, x.id) >= floor)
  .sort((p, q) => warmthOf(q, x.id) - warmthOf(p, x.id)).slice(0, n);
const nearestTo = (state, site, n) => {
  const distance = actor => Math.hypot(actor.position.x - site.at[0], actor.position.y - site.at[1]);
  return up(state).filter(actor => distance(actor) <= 8).sort((a, b) => distance(a) - distance(b)).slice(0, n);
};
const hour = minute => minute % DAY / 60;
const their = a => a.sex === 'f' ? 'her' : a.sex === 'm' ? 'his' : 'their';
const they = a => a.sex === 'f' ? 'she' : a.sex === 'm' ? 'he' : 'they';
const them = a => a.sex === 'f' ? 'her' : a.sex === 'm' ? 'him' : 'them';
const working = a => a.action.kind === 'work' && a.action.phase === 'working';
const count = n => ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][n] ?? String(n);
const TOWNS = ['Ashby', 'Thornwick', 'Marlow Cross', 'Harrowdene', 'Wenlock', 'Stowe Ferry'];
const open = (m, actor) => m.data.open?.includes(actor.id);

// ---------------------------------------------------------------- a ewe in the kitchen garden

defineMatter('ewe', {
  says: (actor, m) => open(m, actor) ? 'A ewe is loose in the kitchen garden and nobody has gone after her yet.' : null,
  choices: (actor, m) => open(m, actor) ? [{ key: 'drive', label: 'Driving the ewe out of the kitchen garden', target: m.data.place, minutes: 18,
    describe: 'Go and drive the stray ewe out of the kitchen garden before she eats the beans', score: 60 + (has(actor, 'steadfast') ? 8 : 0), reason: 'A ewe is loose among the beans.' }] : [],
  finish(actor, m, action, state, emit) {
    if (chance(state.world, 0.68 + (has(actor, 'steadfast') ? 0.12 : 0))) {
      feel(actor, 'proud', state.world.minute, 6, 'getting the ewe out of the kitchen garden');
      told(state, emit, { text: actor.name + ' drove the stray ewe out of the kitchen garden and back through the hurdles before she had done much harm.', ids: [actor.id], kind: 'ewe', tone: 'warm', notable: 4, thread: m.id });
    } else {
      feel(actor, has(actor, 'gregarious') ? 'cheerful' : 'ashamed', state.world.minute, 8, 'the dance the ewe led me through the kitchen garden');
      told(state, emit, { text: 'The stray ewe led ' + actor.name + ' twice round the kitchen garden before she was caught. ' + first(actor) + ' came away muddy to the knees, and half the bean row is flat.', ids: [actor.id], kind: 'ewe', notable: 4, thread: m.id });
      talk(state.world, 'a ewe led ' + actor.name + ' twice round the kitchen garden', [actor.id], 2);
    }
    closeMatter(state.world, m);
  },
  lapse(m, state, emit) {
    told(state, emit, { type: 'village', text: 'Nobody went after the ewe in the kitchen garden. She ate her fill of the beans and wandered back to the pasture on her own.', kind: 'ewe', tone: 'sour', notable: 4, thread: m.id, site: m.data.place });
  },
});

// ---------------------------------------------------------------- something lost, and whoever finds it

const LOST = ['horn-handled knife', 'whetstone', 'bone comb', 'leather purse with a farthing in it', 'pewter spoon', 'good hood'];
defineMatter('lost', {
  says: (actor, m) => m.owner === actor.id ? 'I have lost my ' + m.data.item + ' somewhere near ' + m.data.placeName + '.'
    : m.data.finder === actor.id ? 'I found a ' + m.data.item + ' near ' + m.data.placeName + '. It is ' + m.ownerName + '’s.' : null,
  choices(actor, m, state) {
    const owner = byId(state, m.owner);
    if (!owner) return [];
    if (actor === owner && !m.data.searched && !m.data.finder) return [{ key: 'search', label: 'Searching for my ' + m.data.item, target: m.data.place, minutes: 30,
      describe: 'Go back to ' + m.data.placeName + ' and search for the lost ' + m.data.item, score: 50, reason: 'I have lost my ' + m.data.item + '.' }];
    const ownerSite = whereabouts(state, owner);
    if (m.data.finder === actor.id && ownerSite) return [{ key: 'return', label: 'Taking ' + owner.name + ' the ' + m.data.item + ' I found', target: ownerSite.id, peerId: owner.id, minutes: 8,
      describe: 'Take the ' + m.data.item + ' you found to ' + owner.name + ', who lost it', score: 50 + (has(actor, 'generous') ? 12 : 0) + (has(actor, 'steadfast') ? 6 : 0), reason: 'The ' + m.data.item + ' I found is ' + first(owner) + '’s.' }];
    return [];
  },
  tick(m, state, emit) {
    const { world } = state;
    if (m.data.finder || m.data.findAt < 0 || world.minute < m.data.findAt) return;
    const owner = byId(state, m.owner), finder = up(state).find(a => a.id !== m.owner && personAtVisitSite(a, place(state.map, m.data.place)));
    if (!owner || !finder) return;
    m.data.finder = finder.id;
    m.due = world.minute + 2 * DAY;
    nudge(state, [finder.id]);
    told(state, emit, { text: finder.name + ' found a ' + m.data.item + ' in the grass near ' + m.data.placeName + ' and knew it for ' + owner.name + '’s.', ids: [finder.id], kind: 'lost', notable: 3, thread: m.id });
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, owner = byId(state, m.owner);
    if (action.response === 'search') {
      if (m.data.finder) return;
      m.data.searched = true;
      if (!chance(world, 0.35)) return told(state, emit, { text: actor.name + ' searched near ' + m.data.placeName + ' for the lost ' + m.data.item + ' and did not find it.', ids: [actor.id], kind: 'lost', notable: 2, thread: m.id });
      told(state, emit, { text: actor.name + ' went back over the ground near ' + m.data.placeName + ' and found the lost ' + m.data.item + ' where it had fallen.', ids: [actor.id], kind: 'lost', tone: 'warm', notable: 3, thread: m.id });
      return closeMatter(world, m);
    }
    if (!owner) return closeMatter(world, m);
    bond(state, owner, actor, 8, { earned: true, text: actor.name + ' found my ' + m.data.item + ' and brought it straight back.', back: 3 });
    trust(state, owner, actor, 5);
    feel(owner, 'grateful', world.minute, 12, first(actor) + ' bringing back my ' + m.data.item, actor);
    owe(state, owner, actor, 'bringing back the lost ' + m.data.item);
    told(state, emit, { text: actor.name + ' brought ' + owner.name + ' back the ' + m.data.item + ' ' + they(owner) + ' had lost.', ids: [actor.id, owner.id], kind: 'lost', tone: 'warm', notable: 4, thread: m.id });
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    const owner = byId(state, m.owner), finder = byId(state, m.data.finder);
    if (!owner) return;
    told(state, emit, { text: owner.name + ' has given the ' + m.data.item + ' up for lost.', ids: [owner.id], kind: 'lost', notable: 2, thread: m.id });
    if (finder) keep(finder, m.data.item, state.world.minute, 'Found near ' + m.data.placeName + '.');
  },
});

// ---------------------------------------------------------------- a stranger at the door

const WAYFARERS = [
  { who: 'pilgrim bound for Walsingham', gift: 'a pewter pilgrim’s badge', tale: 'the crowds at the shrine and a man cured of the falling sickness' },
  { who: 'tinker', gift: 'a mended ladle, good as new', tale: 'the great fair at Stourbridge' },
  { who: 'soldier walking home from the Scottish war', short: 'soldier', gift: 'a Scottish silver brooch-pin', tale: 'the siege he had been at and how little glory was in it' },
  { who: 'wandering friar', short: 'friar', gift: 'a written charm against fever', tale: 'the sea at Lynn and a fish there as long as a cart' },
  { who: 'charcoal burner’s widow walking to her kin', short: 'widow', gift: 'a string of dried mushrooms', tale: 'the deep forest and the men who never leave it' },
];
defineMatter('wayfarer', {
  says: (actor, m) => m.owner === actor.id && m.stage === 'open' ? 'A ' + WAYFARERS[m.data.who].who + ' is at my door asking shelter for the night.' : null,
  choices(actor, m) {
    if (m.owner !== actor.id || m.stage !== 'open') return [];
    const w = WAYFARERS[m.data.who].who.split(' ')[0];
    return [
      { key: 'shelter', label: 'Giving the ' + w + ' a place by the fire', target: actor.home, minutes: 12, indoors: true,
        describe: 'Take in the ' + WAYFARERS[m.data.who].who + ' who is asking shelter at your door, and give them a place by your fire for the night', score: 46 + (has(actor, 'generous') ? 18 : 0) + (has(actor, 'gregarious') ? 6 : 0), reason: 'A traveller is asking shelter.' },
      { key: 'turn', label: 'Sending the ' + w + ' on to the hall', target: actor.home, minutes: 4, indoors: true,
        describe: 'Tell the ' + WAYFARERS[m.data.who].who + ' at your door to seek a bed at the hall instead', score: 40 + (has(actor, 'reserved') ? 14 : 0), reason: 'I would rather not have a stranger in the house.' },
    ];
  },
  finish(actor, m, action, state, emit) {
    const w = WAYFARERS[m.data.who];
    if (action.response === 'turn') {
      told(state, emit, { text: actor.name + ' sent the ' + w.who + ' on to the hall for the night.', ids: [actor.id], kind: 'wayfarer', notable: 3, thread: m.id });
      return closeMatter(state.world, m);
    }
    m.stage = 'lodged';
    m.due = Math.floor(state.world.minute / DAY) * DAY + DAY + 372;
    told(state, emit, { text: actor.name + ' took the ' + w.who + ' in and gave them a place by the fire for the night.', ids: [actor.id], kind: 'wayfarer', tone: 'warm', notable: 4, thread: m.id });
  },
  lapse(m, state, emit) {
    const { world } = state, host = byId(state, m.owner), w = WAYFARERS[m.data.who];
    if (!host) return;
    if (m.stage === 'open') return told(state, emit, { text: 'Nobody answered at ' + host.name + '’s door, and the ' + w.who + ' bedded down in the barn.', ids: [host.id], kind: 'wayfarer', notable: 3, thread: m.id });
    const short = w.short || w.who.split(' ')[0], larder = world.cottages?.[host.home];
    const end = draw(world, [[42, 'gift'], [26, 'tale'], [16, 'work'], [16, 'theft']]);
    if (end === 'gift') {
      keep(host, w.gift, world.minute, 'left by a ' + w.who + ' I sheltered');
      feel(host, 'content', world.minute, 10, 'the ' + short + ' I sheltered leaving a gift');
      told(state, emit, { text: 'The ' + short + ' left ' + host.name + '’s cottage at first light with thanks, and left ' + w.gift + ' on the table.', ids: [host.id], kind: 'wayfarer', tone: 'warm', notable: 5, thread: m.id });
      talk(world, host.name + ' sheltered a ' + short + ' who left ' + w.gift + ' behind', [host.id], 2);
    } else if (end === 'tale') {
      feel(host, 'cheerful', world.minute, 10, 'the tales the ' + short + ' told by my fire');
      told(state, emit, { text: 'The ' + short + ' sat late by ' + host.name + '’s fire telling of ' + w.tale + ', and was gone at first light.', ids: [host.id], kind: 'wayfarer', tone: 'warm', notable: 4, thread: m.id });
      talk(world, 'a ' + short + ' told ' + host.name + ' of ' + w.tale, [host.id], 2);
    } else if (end === 'work') {
      told(state, emit, { text: 'The ' + short + ' split ' + host.name + '’s kindling before leaving at first light, by way of thanks for the night’s shelter.', ids: [host.id], kind: 'wayfarer', tone: 'warm', notable: 4, thread: m.id });
    } else {
      const took = larder?.larder >= 1 ? 'a loaf from the larder' : 'the good spoon from the shelf';
      if (larder?.larder >= 1) { larder.larder--; }
      feel(host, 'sore', world.minute, 20, 'the ' + short + ' I sheltered robbing me');
      told(state, emit, { text: host.name + ' woke to find the ' + short + ' gone before light, and ' + took + ' gone too.', ids: [host.id], kind: 'wayfarer', tone: 'sour', notable: 5, thread: m.id, importance: 7,
        details: larder && took.startsWith('a loaf') ? { larderTaken: { home: host.home, bread: 1 } } : {} });
      talk(world, 'the ' + short + ' ' + host.name + ' sheltered went off with ' + took, [host.id], 3);
    }
  },
});

// ---------------------------------------------------------------- a tool broken at work

const TOOLS = { harvest: 'flail', mill: 'sack barrow', bake: 'bread peel', cut: 'billhook', weave: 'shuttle', draw: 'well bucket', keep: 'storehouse ladder', report: 'satchel strap' };
defineMatter('broken', {
  says: (actor, m) => m.owner === actor.id ? 'My ' + m.data.tool + ' is broken and needs mending.' : null,
  choices(actor, m, state) {
    if (m.owner !== actor.id) return [];
    const out = [];
    const smith = state.actors.filter(a => a.trade === 'mend' && a !== actor && whereabouts(state, a)).sort((p, q) => warmthOf(actor, q.id) - warmthOf(actor, p.id))[0];
    if (smith) out.push({ key: 'ask', label: 'Asking ' + smith.name + ' to mend my ' + m.data.tool, target: whereabouts(state, smith).id, minutes: 12, peerId: smith.id,
      describe: 'Take the broken ' + m.data.tool + ' to ' + smith.name + ' the carpenter and ask to have it mended', score: 50, reason: 'My ' + m.data.tool + ' is broken.' });
    if (!m.data.tried) out.push({ key: 'self', label: 'Mending my ' + m.data.tool + ' myself', target: actor.home, minutes: 30, indoors: true,
      describe: 'Sit down at home and try to mend the broken ' + m.data.tool + ' yourself', score: 44 + (has(actor, 'meticulous') ? 10 : 0), reason: 'My ' + m.data.tool + ' is broken.' });
    return out;
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, tool = m.data.tool;
    if (action.response === 'self') {
      m.data.tried = true;
      if (chance(world, 0.45 + (has(actor, 'meticulous') ? 0.25 : 0))) {
        feel(actor, 'proud', world.minute, 6, 'mending my own ' + tool);
        told(state, emit, { text: actor.name + ' mended the broken ' + tool + ' with a binding of rawhide, and it holds.', ids: [actor.id], kind: 'broken', tone: 'warm', notable: 3, thread: m.id });
        return closeMatter(world, m);
      }
      return told(state, emit, { text: actor.name + ' tried to mend the broken ' + tool + ' and made it worse.', ids: [actor.id], kind: 'broken', tone: 'sour', notable: 3, thread: m.id });
    }
    const smith = byId(state, action.peerId);
    if (!smith || !near(actor, smith)) return told(state, emit, { text: actor.name + ' went looking for a carpenter to mend the ' + tool + ' and did not find one.', ids: [actor.id], kind: 'broken', notable: 2, thread: m.id });
    if (chance(world, 0.55)) {
      bond(state, actor, smith, 5, { earned: true, text: smith.name + ' mended my ' + tool + ' on the spot.', back: 2 });
      trust(state, actor, smith, 2);
      told(state, emit, { text: smith.name + ' mended ' + actor.name + '’s broken ' + tool + ' while ' + first(actor) + ' waited.', ids: [smith.id, actor.id], kind: 'broken', tone: 'warm', notable: 3, thread: m.id });
    } else {
      const p = openMatter(state, 'mending', { owner: smith, other: actor, hours: 30, data: { tool } });
      told(state, emit, { text: smith.name + ' took in ' + actor.name + '’s broken ' + tool + ' and promised it mended by tomorrow.', ids: [smith.id, actor.id], kind: 'broken', notable: 3, thread: m.id, details: { next: p.id } });
    }
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    const owner = byId(state, m.owner);
    if (owner) told(state, emit, { text: owner.name + ' is still working with a broken ' + m.data.tool + '.', ids: [owner.id], kind: 'broken', notable: 2, thread: m.id });
  },
});
defineMatter('mending', {
  says: (actor, m) => m.owner === actor.id ? 'I promised ' + m.otherName + ' their ' + m.data.tool + ' mended by tomorrow.' : m.ownerName + ' has my ' + m.data.tool + ' and promised it mended by tomorrow.',
  choices: (actor, m) => m.owner === actor.id ? [{ key: 'mend', label: 'Mending ' + m.otherName + '’s ' + m.data.tool, target: actor.workplace || actor.home, minutes: 25,
    describe: 'Mend ' + m.otherName + '’s ' + m.data.tool + ', as you promised', score: 56 + (has(actor, 'steadfast') ? 10 : 0), reason: 'I promised it by tomorrow.' }] : [],
  finish(actor, m, action, state, emit) {
    const other = byId(state, m.other);
    if (other) {
      trust(state, other, actor, 5, actor.name + ' mended my ' + m.data.tool + ' when they said they would.');
      bond(state, other, actor, 4, { earned: true, back: 1 });
      told(state, emit, { text: actor.name + ' mended ' + other.name + '’s ' + m.data.tool + ' and took it round, as promised.', ids: [actor.id, other.id], kind: 'mending', tone: 'warm', notable: 3, thread: m.id });
    }
    closeMatter(state.world, m);
  },
  lapse(m, state, emit) {
    const smith = byId(state, m.owner), other = byId(state, m.other);
    if (!smith || !other) return;
    trust(state, other, smith, -6, smith.name + ' promised my ' + m.data.tool + ' mended and did not do it.');
    feel(other, 'sore', state.world.minute, 18, first(smith) + ' not mending the ' + m.data.tool + ' as promised', smith);
    told(state, emit, { text: smith.name + ' has not mended the ' + m.data.tool + ' promised to ' + other.name + ' by today.', ids: [smith.id, other.id], kind: 'mending', tone: 'sour', notable: 4, thread: m.id });
  },
});

// ---------------------------------------------------------------- a rare sight

const SIGHTS = [
  { what: 'a white hart', where: 'wood', at: 'at the edge of the coppice', find: 'a cast antler', sign: 'only its slots in the mud' },
  { what: 'a great otter', where: 'fishing', at: 'on the fishing bank', find: 'a pike it had left half eaten, still fresh', sign: 'only its prints on the bank' },
  { what: 'a pair of cranes', where: 'field', at: 'in the stubble of the strip fields', find: 'a crane’s grey feather as long as a forearm', sign: 'only their droppings in the furrows' },
];
defineMatter('sight', {
  says: (actor, m) => !m.data.went.includes(actor.id) && quirk(actor, 'curious') >= 0.4 ? SIGHTS[m.data.sight].what[0].toUpperCase() + SIGHTS[m.data.sight].what.slice(1) + ' has been seen ' + SIGHTS[m.data.sight].at + '. I have not gone to look.' : null,
  choices(actor, m, state) {
    const s = SIGHTS[m.data.sight], h = hour(state.world.minute);
    // It is the curious who go, and in their own time: after a shift, late in the day, or on a day of rest.
    const free = restDay(state.world.minute) || h >= 15.5 || actor.lastWorkDay === Math.floor(state.world.minute / DAY);
    if (m.data.went.includes(actor.id) || m.data.went.length >= 6 || h < 6 || h > 19 || !free || quirk(actor, 'curious') < 0.4) return [];
    return [{ key: 'look', label: 'Looking for ' + s.what.replace(/^a /, 'the '), target: m.data.place, minutes: 40,
      describe: 'Go and look for ' + s.what.replace(/^a /, 'the ') + ' that has been seen ' + s.at, score: 36 + (has(actor, 'restless') ? 14 : 0), reason: 'I would like to see it for myself.' }];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, s = SIGHTS[m.data.sight], the = s.what.replace(/^a /, 'the ');
    m.data.went.push(actor.id);
    relieve(actor, 30);
    // Each sighting makes the next less likely: the creature grows wary.
    const end = draw(world, [[26 / m.data.seen.length, 'seen'], [m.data.found ? 0 : 14, 'find'], [60, 'sign']]);
    if (end === 'find') m.data.found = true;
    if (end === 'seen') {
      m.data.seen.push(actor.id);
      feel(actor, 'cheerful', world.minute, 10, 'seeing ' + the + ' with my own eyes');
      told(state, emit, { text: actor.name + ' went looking for ' + the + ' ' + s.at + ' and saw ' + (s.what.startsWith('a pair') ? 'them' : 'it') + ', far off and plain as day.', ids: [actor.id], kind: 'sight', tone: 'warm', notable: m.data.seen.length <= 3 ? 4 : 2, thread: m.id });
      talk(world, actor.name + ' has seen ' + the + ' too', [actor.id], 2);
    } else if (end === 'find') {
      keep(actor, s.find, world.minute, 'found while looking for ' + the);
      told(state, emit, { text: actor.name + ' went looking for ' + the + ' and did not see ' + (s.what.startsWith('a pair') ? 'them' : 'it') + ', but came home with ' + s.find + '.', ids: [actor.id], kind: 'sight', notable: 4, thread: m.id });
    } else told(state, emit, { text: actor.name + ' went looking for ' + the + ' ' + s.at + ' and found ' + s.sign + '.', ids: [actor.id], kind: 'sight', notable: m.data.went.length <= 2 ? 3 : 2, thread: m.id });
  },
  lapse(m, state, emit) {
    const s = SIGHTS[m.data.sight];
    told(state, emit, { type: 'village', text: s.what[0].toUpperCase() + s.what.slice(1).replace(/^A /, 'The ') + ' has not been seen ' + s.at + ' these two days. ' + count(m.data.went.length) + ' went looking and ' + count(m.data.seen.length).toLowerCase() + ' saw it.',
      kind: 'sight', notable: 3, thread: m.id });
  },
});

// ---------------------------------------------------------------- a dream that will not be shaken

const DREAMS = [['the river rising to the cottage doors', 'shaken'], ['a hall full of light and everyone they had ever known at table', 'hopeful'], ['all their teeth falling out into the barley', 'shaken'],
  ['flying over the fell on a hurdle', 'cheerful'], ['a brother long gone standing at the well', 'low'], ['the oven baking loaves the size of cartwheels', 'cheerful']];
defineMatter('dream', {
  says: (actor, m) => m.owner === actor.id ? 'I woke from a dream of ' + m.data.dream + ' and have told nobody.' : null,
  choices(actor, m, state) {
    const friend = m.owner === actor.id && byId(state, m.other), at = friend && whereabouts(state, friend);
    return at ? [{ key: 'tell', label: 'Telling ' + friend.name + ' about the dream', target: at.id, minutes: 10, peerId: friend.id,
      describe: 'Find ' + friend.name + ' and tell them the dream you woke from', score: 40 + (has(actor, 'gregarious') ? 8 : -4), reason: 'The dream is still with me.' }] : [];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, friend = byId(state, action.peerId);
    if (!friend || !near(actor, friend)) return;
    const d = m.data.dream;
    bond(state, actor, friend, 4, { earned: true });
    if (has(friend, 'gregarious') && chance(world, 0.6)) {
      told(state, emit, { text: actor.name + ' told ' + friend.name + ' a dream of ' + d + '. ' + first(friend) + ' promised to tell no one and has told three.', ids: [actor.id, friend.id], kind: 'dream', notable: 3, thread: m.id });
      talk(world, actor.name + ' dreamed of ' + d, [actor.id, friend.id], 2);
    } else if (has(friend, 'meticulous')) {
      unfeel(actor, 'shaken');
      told(state, emit, { text: actor.name + ' told ' + friend.name + ' a dream of ' + d + '. ' + first(friend) + ' said it was the cheese at supper and nothing more.', ids: [actor.id, friend.id], kind: 'dream', notable: 3, thread: m.id });
    } else {
      unfeel(actor, 'shaken'); unfeel(actor, 'low');
      told(state, emit, { text: actor.name + ' told ' + friend.name + ' a dream of ' + d + ', and ' + first(friend) + ' heard it out and said it boded no harm.', ids: [actor.id, friend.id], kind: 'dream', tone: 'warm', notable: 3, thread: m.id });
    }
    closeMatter(world, m);
  },
});

// ---------------------------------------------------------------- wild honey

defineMatter('honey', {
  says: (actor, m) => m.owner === actor.id ? 'I found a bees’ nest in a hollow ash in the coppice and have marked the tree.' : null,
  choices: (actor, m, state) => m.owner === actor.id && hour(state.world.minute) >= 6 && hour(state.world.minute) <= 18 ? [{ key: 'take', label: 'Taking the honey from the bees’ nest', target: m.data.place, minutes: 40,
    describe: 'Go back to the bees’ nest you found in the coppice, smoke it out and take the honey', score: 48 + (has(actor, 'restless') ? 8 : 0), reason: 'There is wild honey in the tree I marked.' }] : [],
  finish(actor, m, action, state, emit) {
    const { world } = state;
    if (chance(world, 0.55 + (has(actor, 'steadfast') ? 0.12 : 0) + (has(actor, 'meticulous') ? 0.1 : 0))) {
      keep(actor, 'a crock of wild honey', world.minute, 'taken from a bees’ nest in the coppice');
      openMatter(state, 'gift', { owner: actor, hours: 120, data: { item: 'a crock of wild honey' }, nudge: false });
      feel(actor, 'proud', world.minute, 8, 'bringing home wild honey');
      told(state, emit, { text: actor.name + ' smoked out the bees’ nest in the coppice and brought home a crock of wild honey.', ids: [actor.id], kind: 'honey', tone: 'warm', notable: 4, thread: m.id });
    } else {
      feel(actor, 'shaken', world.minute, 8, 'the stinging I took at the bees’ nest');
      told(state, emit, { text: actor.name + ' went after the wild honey in the coppice, was stung about the face and hands for it, and got none.', ids: [actor.id], kind: 'honey', tone: 'sour', notable: 4, thread: m.id });
      talk(world, actor.name + ' was stung black and blue going after wild honey', [actor.id], 2);
    }
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    const { world } = state, owner = byId(state, m.owner), other = pick(world, up(state).filter(a => a.id !== m.owner));
    if (!owner || !other || !chance(world, 0.5)) return;
    keep(other, 'a crock of wild honey', world.minute, 'taken from a bees’ nest in the coppice');
    bond(state, owner, other, -4, { back: 0, text: other.name + ' took the honey from the tree I had marked.' });
    feel(owner, 'sore', world.minute, 16, first(other) + ' taking the honey from the tree I marked', other);
    told(state, emit, { text: other.name + ' came on the bees’ nest ' + owner.name + ' had marked in the coppice and took the honey first.', ids: [other.id, owner.id], kind: 'honey', tone: 'sour', notable: 4, thread: m.id });
  },
});

// ---------------------------------------------------------------- the missing cheese

const TAKEN = ['cheese', 'string of smoked eels', 'cold pie', 'dish of dripping', 'jar of honey', 'crock of butter', 'new-baked loaf', 'flitch of bacon'];
defineMatter('missing', {
  says: (actor, m) => m.owner === actor.id && m.stage === 'open' ? 'A ' + m.data.what + ' has gone from my windowsill. I suspect ' + m.otherName + '.' : null,
  choices(actor, m, state) {
    const suspect = m.owner === actor.id && m.stage === 'open' && !m.data.accused && byId(state, m.other), at = suspect && whereabouts(state, suspect);
    return at ? [{ key: 'accuse', label: 'Asking ' + suspect.name + ' about the ' + m.data.what, target: at.id, minutes: 10, peerId: suspect.id,
      describe: 'Go to ' + suspect.name + ' and ask them straight out about the ' + m.data.what + ' missing from your windowsill', score: 38 + (has(actor, 'reserved') ? -10 : 4), reason: 'Somebody took it, and I think I know who.' }] : [];
  },
  tick(m, state, emit) {
    const { world } = state;
    if (world.minute !== m.data.truthAt) return;
    const victim = byId(state, m.owner), suspect = byId(state, m.other), keeper = byId(state, m.data.keeper);
    if (!victim) return closeMatter(world, m);
    // Now and then nobody took it at all.
    if (chance(world, 0.25)) {
      told(state, emit, { text: victim.name + ' found the missing ' + m.data.what + ' on ' + their(victim) + ' own top shelf, where ' + they(victim) + ' had put it out of harm’s way.' + (m.data.accused && suspect ? ' ' + suspect.name + ' has been told, and is enjoying it.' : ''),
        ids: [victim.id, ...(m.data.accused && suspect ? [suspect.id] : [])], kind: 'missing', notable: 5, thread: m.id });
      unfeel(victim, 'sore');
      if (m.data.accused && suspect) { feel(victim, 'ashamed', world.minute, 20, 'asking ' + first(suspect) + ' about the ' + m.data.what + ' that was on my own shelf', suspect); openMatter(state, 'amends', { owner: victim, other: suspect, hours: 36, data: { why: 'asking after the ' + m.data.what + ' that was never stolen' } }); }
      return closeMatter(world, m);
    }
    const beast = keeper ? keeper.name + '’s ' + m.data.pet.replace(/^the /, '') : m.data.pet;
    told(state, emit, { text: beast[0].toUpperCase() + beast.slice(1) + ' was found asleep under the hedge with what was left of ' + victim.name + '’s ' + m.data.what + '.', ids: [victim.id, ...(keeper ? [keeper.id] : [])], kind: 'missing', notable: 5, thread: m.id });
    talk(world, m.data.pet.split(' ').pop() + ' was the thief of ' + victim.name + '’s ' + m.data.what + ' all along', [victim.id], 3);
    unfeel(victim, 'sore');
    if (m.data.accused && suspect) {
      feel(victim, 'ashamed', world.minute, 20, 'laying the ' + m.data.what + ' at ' + first(suspect) + '’s door when it was the ' + m.data.pet.replace(/^the /, '').split(' ')[0], suspect);
      openMatter(state, 'rift', { owner: victim, other: suspect, hours: 72, data: { cause: 'the ' + m.data.what + ' ' + first(victim) + ' laid at ' + first(suspect) + '’s door' } });
    }
    if (keeper && keeper !== victim) openMatter(state, 'amends', { owner: keeper, other: victim, hours: 36, data: { why: m.data.pet.split(' ').pop() + ' stealing the ' + m.data.what } });
    closeMatter(world, m);
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, suspect = byId(state, action.peerId);
    if (!suspect || !near(actor, suspect)) return;
    m.data.accused = true;
    if (chance(world, 0.5 + 0.3 * affinity(state, actor, suspect))) {
      bond(state, suspect, actor, -2, { back: 0 });
      told(state, emit, { text: actor.name + ' asked ' + suspect.name + ' straight out about the missing ' + m.data.what + '. ' + first(suspect) + ' swore to knowing nothing of it, and ' + first(actor) + ' half believed it.', ids: [actor.id, suspect.id], kind: 'missing', notable: 4, thread: m.id });
    } else {
      bond(state, suspect, actor, -8, { back: -3, text: actor.name + ' as good as called me a thief over a ' + m.data.what + '.' });
      feel(suspect, 'sore', world.minute, 24, first(actor) + ' as good as calling me a thief', actor);
      told(state, emit, { text: actor.name + ' asked ' + suspect.name + ' straight out about the missing ' + m.data.what + ', and ' + first(suspect) + ' took it very ill to be asked.', ids: [actor.id, suspect.id], kind: 'missing', tone: 'sour', notable: 5, thread: m.id, importance: 7 });
    }
  },
});
// Something to make good: an animal's theft, a slight.
defineMatter('amends', {
  says: (actor, m) => m.owner === actor.id ? 'I owe ' + m.otherName + ' something for ' + m.data.why + '.' : null,
  choices(actor, m, state) {
    const other = m.owner === actor.id && byId(state, m.other), at = other && whereabouts(state, other);
    return at ? [{ key: 'amends', label: 'Making it up to ' + other.name, target: at.id, minutes: 10, peerId: other.id,
      describe: 'Take ' + other.name + ' something to make up for ' + m.data.why, score: 48 + (has(actor, 'generous') ? 12 : 0), reason: 'I owe ' + first(other) + ' for it.' }] : [];
  },
  finish(actor, m, action, state, emit) {
    const other = byId(state, m.other);
    if (other) {
      bond(state, other, actor, 6, { earned: true, text: actor.name + ' made good ' + m.data.why + '.', back: 2 });
      trust(state, other, actor, 3);
      told(state, emit, { text: actor.name + ' took ' + other.name + ' a crock of plum preserve to make up for ' + m.data.why + '.', ids: [actor.id, other.id], kind: 'amends', tone: 'warm', notable: 3, thread: m.id });
    }
    closeMatter(state.world, m);
  },
  lapse(m, state) {
    const owner = byId(state, m.owner), other = byId(state, m.other);
    if (owner && other) { bond(state, other, owner, -4, { back: 0, text: owner.name + ' never made good ' + m.data.why + '.' }); feel(other, 'sore', state.world.minute, 16, first(owner) + ' never making good ' + m.data.why, owner); }
  },
});

// ---------------------------------------------------------------- hurt at work, or ill: who looks in

const HURTS = { harvest: 'turned an ankle in the furrows', mill: 'was knocked flat by a slipped sack at the mill', bake: 'scalded a wrist at the oven', cut: 'gashed a hand on the billhook',
  weave: 'ran a splinter of the loom deep into a palm', mend: 'brought the mallet down on a thumb', draw: 'wrenched a shoulder at the well windlass', keep: 'fell from the storehouse ladder' };
defineMatter('laidUp', {
  says: (actor, m) => open(m, actor) && !m.data.came.includes(actor.id) ? m.ownerName + ' ' + m.data.why + '. I have not looked in on them.' : null,
  choices(actor, m, state) {
    const owner = byId(state, m.owner);
    if (!owner || !open(m, actor) || m.data.came.includes(actor.id)) return [];
    // Someone laid up is called on where they lie. Once they are up and about, wherever they are.
    const abed = owner.action.kind === 'rest' && owner.action.phase !== 'travelling', site = abed ? place(state.map, owner.action.target) : whereabouts(state, owner);
    if (!site) return [];
    return [{ key: 'visit', label: 'Looking in on ' + owner.name, target: site.id, minutes: 16, peerId: owner.id, ...(abed && { abed }),
      describe: 'Look in on ' + owner.name + ', who ' + m.data.why + ', and take something to ease them', score: 50 + (has(actor, 'generous') ? 14 : 0), reason: first(owner) + ' could use a visit.' }];
  },
  finish(actor, m, action, state, emit) {
    const owner = byId(state, m.owner);
    if (!owner) return closeMatter(state.world, m);
    m.data.came.push(actor.id);
    const brought = pick(state.world, ['a pot of comfrey salve', 'a dish of broth', 'a posset of hot milk and ale', 'a bundle of dry kindling']);
    bond(state, owner, actor, 7, { earned: true, text: actor.name + ' looked in on me with ' + brought + ' when I was laid up.', back: 2 });
    feel(owner, 'grateful', state.world.minute, 12, first(actor) + ' looking in on me', actor);
    owe(state, owner, actor, 'looking in when ' + first(owner) + ' was laid up');
    told(state, emit, { text: actor.name + ' looked in on ' + owner.name + ', who ' + m.data.why + ', and brought ' + brought + '.', ids: [actor.id, owner.id], kind: 'laidUp', tone: 'warm', notable: 3, thread: m.id });
  },
  lapse(m, state, emit) {
    const owner = byId(state, m.owner);
    if (!owner || m.data.came.length) return;
    feel(owner, 'low', state.world.minute, 16, 'nobody looking in on me when I was laid up');
    told(state, emit, { text: 'Nobody looked in on ' + owner.name + ', who ' + m.data.why + '.', ids: [owner.id], kind: 'laidUp', tone: 'sour', notable: 3, thread: m.id });
  },
});

// ---------------------------------------------------------------- a child's mischief

const PRANKS = [['throwing stones at the mill wheel', 'mill'], ['shaking apples out of the orchard trees', 'orchard'], ['chasing the ewes round the pasture', 'pasture'],
  ['letting the well bucket run down the shaft', 'well'], ['riding the storehouse door like a horse', 'storehouse'], ['drawing a face on the oven door in charcoal', 'oven'],
  ['riding a ewe round the green', 'green'], ['selling well water as holy water at a hazelnut a cup', 'well'], ['tying the alehouse door shut from outside', 'alehouse'], ['sliding down the barn thatch on a hurdle', 'barn'],
  ['fishing for the hall cat with a herring on a string', 'hall']];
defineMatter('scamp', {
  says: (actor, m) => m.owner === actor.id ? 'I caught ' + m.data.child + ' ' + m.data.deed + '.' : null,
  choices(actor, m, state) {
    const parent = m.owner === actor.id && byId(state, m.other);
    if (!parent) return [];
    // There is nobody to walk the child home to unless the parent is at home.
    return [
      ...(whereabouts(state, parent)?.id === parent.home ? [{ key: 'home', label: 'Walking ' + m.data.child + ' home to ' + parent.name, target: parent.home, minutes: 8, peerId: parent.id,
        describe: 'Walk ' + m.data.child + ' home to ' + parent.name + ' and say what ' + m.data.pronoun + ' was caught doing', score: 46, reason: 'The parents should hear of it.' }] : []),
      { key: 'chore', label: 'Setting ' + m.data.child + ' to a chore for it', target: m.data.place, minutes: 20,
        describe: 'Set ' + m.data.child + ' to sweeping up as a punishment, and say nothing to the parents', score: 42 + (has(actor, 'steadfast') ? 8 : 0), reason: 'A chore will teach more than a scolding.' },
    ];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, parent = byId(state, m.other);
    if (!parent) return closeMatter(world, m);
    const kind = affinity(state, actor, parent) + (roll(world) - 0.5);
    if (action.response === 'home') {
      if (kind > -0.25) {
        bond(state, parent, actor, 3, { back: 1 });
        told(state, emit, { text: actor.name + ' walked ' + m.data.child + ' home to ' + parent.name + ' for ' + m.data.deed + '. ' + first(parent) + ' thanked ' + first(actor) + ', and ' + m.data.child + ' went to bed without supper.', ids: [actor.id, parent.id], kind: 'scamp', notable: 4, thread: m.id });
      } else {
        bond(state, parent, actor, -6, { back: -4, text: actor.name + ' marched my child home and told me how to raise ' + them({ sex: m.data.sex }) + '.' });
        feel(parent, 'sore', world.minute, 18, first(actor) + ' marching ' + m.data.child + ' home', actor);
        told(state, emit, { text: actor.name + ' walked ' + m.data.child + ' home to ' + parent.name + ' for ' + m.data.deed + '. ' + first(parent) + ' said ' + they(parent) + ' would see to ' + their(parent) + ' own children.', ids: [actor.id, parent.id], kind: 'scamp', tone: 'sour', notable: 4, thread: m.id });
      }
    } else if (kind > -0.45) {
      bond(state, parent, actor, 4, { earned: true, back: 1 });
      told(state, emit, { text: actor.name + ' set ' + m.data.child + ' to sweeping up for ' + m.data.deed + '. ' + m.data.child + ' made a fair job of it, and ' + parent.name + ' was glad to hear how it was handled.', ids: [actor.id, parent.id], kind: 'scamp', tone: 'warm', notable: 4, thread: m.id });
    } else {
      bond(state, parent, actor, -4, { back: 0 });
      told(state, emit, { text: actor.name + ' set ' + m.data.child + ' to sweeping up for ' + m.data.deed + '. ' + parent.name + ' was not pleased to hear of it from a neighbour first.', ids: [actor.id, parent.id], kind: 'scamp', tone: 'sour', notable: 4, thread: m.id });
    }
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    const owner = byId(state, m.owner);
    if (owner) told(state, emit, { text: owner.name + ' let ' + m.data.child + ' off with a look for ' + m.data.deed + '.', ids: [owner.id], kind: 'scamp', notable: 2, thread: m.id });
  },
});

// ---------------------------------------------------------------- a show on the green

const SHOWS = [
  { who: 'juggler', a: 'A juggler', moment: 'pulled a farthing from behind {x}’s ear, to the delight of everyone but {x}' },
  { who: 'man with a dancing bear', a: 'A man with a dancing bear', moment: 'had {x} hold the bear’s chain, which {x} did without flinching' },
  { who: 'ballad singer', a: 'A ballad singer', moment: 'sang a verse about a faithless miller and looked straight at {x} the while' },
  { who: 'puppet-man', a: 'A puppet-man with a show of Saint George', moment: 'had {x} up to play the dragon’s roar, and {x} roared well' },
];
defineMatter('show', {
  says: (actor, m) => !m.data.watched.includes(actor.id) ? SHOWS[m.data.show].a + ' is on the green until dusk.' : null,
  choices: (actor, m) => m.data.watched.includes(actor.id) ? [] : [{ key: 'watch', label: 'Watching the ' + SHOWS[m.data.show].who + ' on the green', target: 'green', minutes: 35, company: true,
    describe: 'Go to the green and watch the ' + SHOWS[m.data.show].who + ' who is there until dusk, a rare break in the sameness of the days', score: 56 + (has(actor, 'gregarious') ? 8 : 0), reason: 'It is not every day there is a show on the green.' }],
  finish(actor, m, action, state, emit) {
    const { world } = state, s = SHOWS[m.data.show];
    m.data.watched.push(actor.id);
    relieve(actor, 45);
    feel(actor, 'cheerful', world.minute, 8, 'the ' + s.who + ' on the green');
    actor.needs.loneliness = Math.max(0, actor.needs.loneliness - 15);
    if (!m.data.moment && chance(world, 0.3)) {
      m.data.moment = actor.id;
      told(state, emit, { text: 'The ' + s.who + ' on the green ' + s.moment.replaceAll('{x}', actor.name) + '.', ids: [actor.id], kind: 'show', tone: 'warm', notable: 4, thread: m.id, site: 'green' });
      talk(world, 'the ' + s.who + ' ' + s.moment.replaceAll('{x}', actor.name), [actor.id], 2);
    } else told(state, emit, { text: actor.name + ' stopped to watch the ' + s.who + ' on the green.', ids: [actor.id], kind: 'show', notable: 2, thread: m.id, site: 'green' });
  },
  lapse(m, state, emit) {
    const s = SHOWS[m.data.show], n = m.data.watched.length;
    told(state, emit, { type: 'visit', text: 'The ' + s.who + ' packed up at dusk and took the road to ' + m.data.town + '. ' + (n ? count(n) + ' of the village had stopped to watch.' : 'Nobody in Dalecrest had stopped to watch.'), kind: 'show', notable: 4, thread: m.id, site: 'green' });
  },
});

// ---------------------------------------------------------------- a neighbour's nuisance

defineMatter('nuisance', {
  says: (actor, m) => m.owner === actor.id ? m.otherName + '’s ' + m.data.what + '. I have said nothing yet.' : null,
  choices(actor, m, state) {
    const other = m.owner === actor.id && byId(state, m.other), at = other && whereabouts(state, other);
    if (!other) return [];
    return [
      ...(at ? [{ key: 'speak', label: 'Speaking to ' + other.name + ' about it', target: at.id, minutes: 10, peerId: other.id,
        describe: 'Go to ' + other.name + ' and speak about ' + their(other) + ' ' + m.data.what, score: 44, reason: 'It will not mend itself.' }] : []),
      { key: 'quiet', label: 'Putting it right myself', target: actor.home, minutes: 20,
        describe: 'Put it right yourself and say nothing to ' + other.name, score: 40 + (has(actor, 'reserved') ? 10 : 0), reason: 'It is less trouble than a quarrel.' },
    ];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, other = byId(state, m.other);
    if (!other) return closeMatter(world, m);
    if (action.response === 'quiet') {
      feel(actor, 'sore', world.minute, 8, first(other) + '’s ' + m.data.what, other);
      told(state, emit, { text: actor.name + ' put right ' + other.name + '’s ' + m.data.what + ' and said nothing of it.', ids: [actor.id], kind: 'nuisance', notable: 2, thread: m.id });
    } else if (!near(actor, other)) return;
    else if (chance(world, 0.55 + 0.35 * affinity(state, actor, other))) {
      bond(state, actor, other, 2, { earned: true });
      trust(state, actor, other, 2);
      told(state, emit, { text: actor.name + ' spoke to ' + other.name + ' about ' + their(other) + ' ' + m.data.what + ', and ' + first(other) + ' put it right within the hour with an apology.', ids: [actor.id, other.id], kind: 'nuisance', tone: 'warm', notable: 3, thread: m.id });
    } else {
      bond(state, actor, other, -8, { text: 'Quarrelled with ' + other.name + ' over ' + their(other) + ' ' + m.data.what + '.', backText: actor.name + ' came complaining about my ' + m.data.what + '.' });
      feel(actor, 'sore', world.minute, 24, 'the words with ' + first(other), other);
      feel(other, 'sore', world.minute, 24, 'the words with ' + first(actor), actor);
      const r = openMatter(state, 'rift', { owner: other, other: actor, hours: 96, data: { cause: first(other) + '’s ' + m.data.what } });
      told(state, emit, { text: actor.name + ' spoke to ' + other.name + ' about ' + their(other) + ' ' + m.data.what + '. Words followed, and they parted on bad terms.', ids: [actor.id, other.id], kind: 'nuisance', tone: 'sour', notable: 5, thread: m.id, importance: 8, details: { next: r.id } });
      talk(world, actor.name + ' and ' + other.name + ' fell out over ' + first(other) + '’s ' + m.data.what, [actor.id, other.id], 2);
    }
    closeMatter(world, m);
  },
  lapse(m, state) {
    const owner = byId(state, m.owner), other = byId(state, m.other);
    if (owner && other) feel(owner, 'sore', state.world.minute, 20, first(other) + '’s ' + m.data.what, other);
  },
});

// ---------------------------------------------------------------- Sunday sports on the green

const SPORTS = [{ key: 'wrestling', a: 'wrestling', the: 'the wrestling', won: '{w} threw {l} in the last bout of the wrestling on the green' }, { key: 'footrace', a: 'a footrace', the: 'the footrace', won: '{w} beat {l} by a stride in the footrace round the green' },
  { key: 'stone', a: 'a stone-throw', the: 'the stone-throw', won: '{w} out-threw {l} at the stone on the green' }];
defineMatter('sports', {
  says: (actor, m) => !m.data.in.includes(actor.id) && !m.data.watched.includes(actor.id) ? 'There is ' + SPORTS[m.data.sport].a + ' on the green this afternoon for anyone who cares to try.' : null,
  choices(actor, m, state) {
    const s = SPORTS[m.data.sport], champion = book(state.world).champions?.[s.key];
    if (m.data.in.includes(actor.id) || m.data.watched.includes(actor.id)) return [];
    return [
      { key: 'enter', label: 'Taking a turn at ' + s.the, target: 'green', minutes: 40, company: true,
        describe: 'Go to the green and take a turn at ' + s.the + (champion && champion.id !== actor.id ? ', where ' + champion.name + ' is the one to beat' : ''), score: 30 + 30 * quirk(actor, s.key) + (has(actor, 'restless') ? 10 : 0), reason: 'I fancy my chances.' },
      { key: 'watch', label: 'Watching ' + s.the + ' on the green', target: 'green', minutes: 40, company: true,
        describe: 'Go to the green and watch ' + s.the + ' with the rest of the village, a break in the week', score: 46 + (has(actor, 'gregarious') ? 8 : 0), reason: 'Half the village will be there.' },
    ];
  },
  finish(actor, m, action) {
    m.data[action.response === 'enter' ? 'in' : 'watched'].push(actor.id);
    relieve(actor, 45);
    actor.needs.loneliness = Math.max(0, actor.needs.loneliness - 20);
    if (action.response === 'enter') actor.needs.fatigue = Math.min(100, actor.needs.fatigue + 6);
  },
  lapse(m, state, emit) {
    const { world } = state, s = SPORTS[m.data.sport], h = book(world), was = (h.champions ??= {})[s.key];
    const field = m.data.in.map(id => byId(state, id)).filter(Boolean).map(a => [quirk(a, s.key) + roll(world) * 0.7, a]).sort((p, q) => q[0] - p[0]).map(r => r[1]);
    const crowd = m.data.watched.length;
    const looking = crowd ? ', with ' + count(crowd).toLowerCase() + ' looking on' : '';
    if (!field.length) return told(state, emit, { type: 'village', text: 'Nobody could be found to try ' + s.the + ' on the green this Sunday.', kind: 'sports', notable: 3, thread: m.id, site: 'green' });
    const [w, l] = field;
    if (!l) {
      h.champions[s.key] = { id: w.id, name: w.name };
      return told(state, emit, { text: 'Only ' + w.name + ' came forward for ' + s.the + ' on the green, and was declared the winner for want of a challenger.', ids: [w.id], kind: 'sports', notable: 4, thread: m.id, site: 'green' });
    }
    const t = tally(world, 'sports:' + s.key, w.id);
    const title = was && was.id !== w.id && m.data.in.includes(was.id) ? ' ' + first(w) + ' takes the title from ' + was.name + '.' : was?.id === w.id ? ' ' + first(w) + ' keeps the title' + (t[w.id] > 2 ? ', now ' + t[w.id] + ' Sundays running.' : '.') : '';
    h.champions[s.key] = { id: w.id, name: w.name };
    feel(w, 'proud', world.minute, 30, 'winning ' + s.the + ' on the green');
    feel(l, has(l, 'gregarious') ? 'cheerful' : 'sore', world.minute, 10, 'losing ' + s.the + ' to ' + first(w), w);
    bond(state, w, l, 2);
    told(state, emit, { text: s.won.replace('{w}', w.name).replace('{l}', l.name) + looking + '.' + title, ids: field.map(a => a.id), kind: 'sports', tone: 'warm', notable: 6, thread: m.id, site: 'green', importance: 6 });
    talk(world, w.name + ' beat ' + l.name + ' at ' + s.the, [w.id, l.id], 2);
  },
});

// ---------------------------------------------------------------- what can come up, and when

const NEWS = [['that a sister is safely delivered of a son', 'cheerful', 24], ['that a brother has gone for a soldier', 'worried', 36], ['that an old debt owed to the family has been paid at last', 'cheerful', 20],
  ['that a father is failing and not expected to see the spring', 'low', 60], ['that a cousin means to come to Dalecrest when the roads dry', 'hopeful', 30]];

// Each: how likely now (0 for cannot happen), and how it begins. begin returns false if it found no one.
const INCIDENTS = {
  ewe: { weight: (state, x) => state.world.smallholding?.flock?.ewes > 0 && placesOf(state.map, 'garden')[0] && x.h >= 7 && x.h <= 17 ? 8 : 0, begin(state, emit) {
    const garden = placesOf(state.map, 'garden')[0], who = nearestTo(state, garden, 3);
    if (!who.length) return false;
    const m = openMatter(state, 'ewe', { owner: null, hours: 2.5, data: { place: garden.id, open: who.map(a => a.id) } });
    nudge(state, m.data.open);
    told(state, emit, { type: 'village', text: 'A ewe slipped the pasture hurdles and got in among the beans in the kitchen garden.', kind: 'ewe', notable: 4, thread: m.id, site: garden.id, also: m.data.open });
  } },
  lost: { weight: () => 9, begin(state, emit) {
    const { world, map } = state, owner = pick(world, up(state).filter(a => a.action.phase === 'working' && place(map, a.action.target)));
    if (!owner) return false;
    const site = place(map, owner.action.target), item = pick(world, LOST), name = site.kind === 'cottage' ? 'the lane' : site.name;
    const m = openMatter(state, 'lost', { owner, hours: 40, data: { item, place: site.kind === 'cottage' ? 'green' : site.id, placeName: name, findAt: world.minute + 150 + Math.floor(roll(world) * 600) } });
    if (!chance(world, 0.7)) m.data.findAt = -1;
    told(state, emit, { text: owner.name + ' cannot find ' + their(owner) + ' ' + item + ' and thinks it fell somewhere near ' + name + '.', ids: [owner.id], kind: 'lost', notable: 2, thread: m.id });
  } },
  wayfarer: { weight: (state, x) => x.h >= 17.5 && x.h <= 19.5 ? 26 : 0, begin(state, emit) {
    const { world } = state, host = pick(world, state.actors.filter(a => !tooIll(a) && world.cottages?.[a.home] && (a.action.target === a.home || a.action.kind !== 'rest')));
    if (!host) return false;
    const who = Math.floor(roll(world) * WAYFARERS.length);
    const m = openMatter(state, 'wayfarer', { owner: host, hours: 2.5, data: { who } });
    told(state, emit, { text: 'A ' + WAYFARERS[who].who + ' came to ' + host.name + '’s door at dusk asking shelter for the night.', ids: [host.id], kind: 'wayfarer', notable: 4, thread: m.id, site: host.home });
  } },
  broken: { weight: (state) => state.actors.some(a => working(a) && TOOLS[a.trade]) ? 8 : 0, begin(state, emit) {
    const owner = pick(state.world, state.actors.filter(a => working(a) && TOOLS[a.trade]));
    if (!owner) return false;
    const m = openMatter(state, 'broken', { owner, hours: 48, data: { tool: TOOLS[owner.trade] } });
    told(state, emit, { text: owner.name + '’s ' + TOOLS[owner.trade] + ' broke in the middle of the day’s work.', ids: [owner.id], kind: 'broken', notable: 3, thread: m.id });
  } },
  sight: { weight: (state, x) => x.h >= 6 && x.h <= 9 ? 5 : 1, begin(state, emit) {
    const { world, map } = state, options = SIGHTS.map((s, i) => [i, placesOf(map, s.where)[0]]).filter(([, p]) => p);
    const seer = pick(world, up(state));
    if (!options.length || !seer) return false;
    const [sight, site] = pick(world, options), s = SIGHTS[sight];
    const m = openMatter(state, 'sight', { owner: null, hours: 52, data: { sight, place: site.id, seen: [seer.id], went: [seer.id] }, nudge: false });
    feel(seer, 'cheerful', world.minute, 8, 'seeing ' + s.what + ' ' + s.at);
    told(state, emit, { text: seer.name + ' saw ' + s.what + ' ' + s.at + ' ' + (hour(world.minute) < 9 ? 'at first light' : 'today') + '.', ids: [seer.id], kind: 'sight', notable: 5, thread: m.id, site: site.id });
    talk(world, seer.name + ' saw ' + s.what + ' ' + s.at, [seer.id], 3);
  } },
  dream: { weight: (state, x) => x.h >= 6 && x.h <= 8.5 ? 6 : 0, begin(state, emit) {
    const { world } = state, owner = pick(world, state.actors.filter(a => warmest(state, a, 1, 35).length));
    if (!owner) return false;
    const [dream, mood] = pick(world, DREAMS), friend = warmest(state, owner, 1, 35)[0];
    feel(owner, mood, world.minute, 12, 'a dream of ' + dream);
    const m = openMatter(state, 'dream', { owner, other: friend, hours: 14, data: { dream }, nudge: false });
    nudge(state, [owner.id]);
    told(state, emit, { text: owner.name + ' woke from a dream of ' + dream + ' and could not shake it.', ids: [owner.id], kind: 'dream', notable: 3, thread: m.id });
  } },
  honey: { weight: (state, x) => x.month >= 5 && x.month <= 10 && placesOf(state.map, 'wood')[0] ? 5 : 0, begin(state, emit) {
    const wood = placesOf(state.map, 'wood')[0], owner = pick(state.world, state.actors.filter(a => working(a) && ['cut', 'harvest'].includes(a.trade))) || pick(state.world, up(state));
    if (!owner) return false;
    const m = openMatter(state, 'honey', { owner, hours: 30, data: { place: wood.id } });
    told(state, emit, { text: owner.name + ' found a bees’ nest in a hollow ash in the coppice and marked the tree.', ids: [owner.id], kind: 'honey', notable: 3, thread: m.id });
  } },
  missing: { every: 3, weight: (state) => state.world.pets?.length ? 8 : 0, begin(state, emit) {
    const { world } = state, pet = pick(world, world.pets), keeper = byId(state, pet.owner);
    const victim = pick(world, state.actors.filter(a => a.id !== pet.owner && world.cottages?.[a.home] && !tooIll(a)));
    const suspect = victim && state.actors.filter(a => a !== victim && a !== keeper && a.spouse !== victim.id).sort((p, q) => trustOf(victim, p.id) + warmthOf(victim, p.id) / 2 - trustOf(victim, q.id) - warmthOf(victim, q.id) / 2)[0];
    if (!victim || !suspect) return false;
    const what = pick(world, TAKEN);
    const m = openMatter(state, 'missing', { owner: victim, other: suspect, hours: 40, data: { what, pet: 'the ' + pet.kind + ' ' + pet.name, keeper: keeper?.id ?? null, truthAt: world.minute + 420 + Math.floor(roll(world) * 720) }, nudge: false });
    nudge(state, [victim.id]);
    feel(victim, 'sore', world.minute, 20, 'the ' + what + ' taken from my windowsill');
    told(state, emit, { text: 'A ' + what + ' went missing from ' + victim.name + '’s windowsill. ' + first(victim) + ' has ' + their(victim) + ' suspicions.', ids: [victim.id], kind: 'missing', notable: 4, thread: m.id, site: victim.home });
  } },
  hurt: { weight: (state) => state.actors.some(a => working(a) && HURTS[a.trade]) ? 5 : 0, begin(state, emit) {
    const { world } = state, owner = pick(world, state.actors.filter(a => working(a) && HURTS[a.trade]));
    if (!owner) return false;
    const friends = warmest(state, owner, 3, 30);
    const m = openMatter(state, 'laidUp', { owner, hours: 26, data: { why: HURTS[owner.trade], open: friends.map(a => a.id), came: [] }, nudge: false });
    nudge(state, m.data.open);
    feel(owner, 'shaken', world.minute, 12, 'the hurt I took at work');
    owner.needs.fatigue = Math.min(100, owner.needs.fatigue + 8);
    told(state, emit, { text: owner.name + ' ' + HURTS[owner.trade] + ' and finished the shift with it bound up in a rag.', ids: [owner.id], kind: 'hurt', tone: 'sour', notable: 4, thread: m.id, also: m.data.open });
  } },
  ill: { weight: (state) => state.actors.some(a => a.illness && !Object.values(book(state.world).matters).some(m => m.kind === 'laidUp' && m.owner === a.id)) ? 30 : 0, begin(state, emit) {
    const owner = state.actors.find(a => a.illness && !Object.values(book(state.world).matters).some(m => m.kind === 'laidUp' && m.owner === a.id));
    const friends = owner && warmest(state, owner, 3, 30);
    if (!friends?.length) return false;
    const m = openMatter(state, 'laidUp', { owner, hours: 30, data: { why: 'is ill at home', open: friends.map(a => a.id), came: [] }, nudge: false });
    nudge(state, m.data.open);
  } },
  scamp: { every: 3, weight: (state, x) => x.h >= 8 && x.h <= 17 && children(state).length ? 8 : 0, begin(state, emit) {
    const { world, map } = state, child = pick(world, children(state));
    const options = PRANKS.map(p => [p, placesOf(map, p[1])[0]]).filter(([, site]) => site);
    const parents = child.parents.map(id => byId(state, id)).filter(Boolean);
    const catcher = pick(world, up(state).filter(a => !child.parents.includes(a.id)));
    if (!options.length || !parents.length || !catcher) return false;
    const [[deed], site] = pick(world, options), parent = pick(world, parents);
    const kin = parents.map(first).join(' and ') + '’s ' + (child.sex === 'f' ? 'girl' : 'boy');
    const m = openMatter(state, 'scamp', { owner: catcher, other: parent, hours: 3, data: { child: child.name, sex: child.sex, pronoun: child.sex === 'f' ? 'she' : 'he', deed, place: site.id }, nudge: false });
    nudge(state, [catcher.id]);
    told(state, emit, { text: catcher.name + ' caught ' + child.name + ', ' + kin + ', ' + deed + '.', ids: [catcher.id], kind: 'scamp', notable: 4, thread: m.id, site: site.id });
  } },
  show: { weight: (state, x) => x.h >= 10 && x.h <= 13 && !x.sky.rain && !x.sky.snow && place(state.map, 'green') ? 4 : 0, begin(state, emit) {
    const { world } = state, show = Math.floor(roll(world) * SHOWS.length), dusk = Math.floor(world.minute / DAY) * DAY + 17 * 60 + 30;
    const m = openMatter(state, 'show', { owner: null, hours: (dusk - world.minute) / 60, data: { show, watched: [], town: pick(world, TOWNS), open: state.actors.map(a => a.id) }, nudge: false });
    nudge(state, m.data.open);
    told(state, emit, { type: 'visit', text: SHOWS[show].a + ' has set up on the green and will stay until dusk.', kind: 'show', notable: 6, thread: m.id, site: 'green' });
  } },
  nuisance: { weight: () => 4, begin(state, emit) {
    const { world } = state, owner = pick(world, state.actors.filter(a => world.cottages?.[a.home] && !tooIll(a)));
    const other = owner && pick(world, state.actors.filter(a => a.home !== owner.home && world.cottages?.[a.home]));
    if (!other) return false;
    const pet = (world.pets || []).find(p => p.owner === other.id);
    const what = pick(world, [pet?.kind === 'dog' && 'dog ' + pet.name + ' digging in the leek bed', pet?.kind === 'cat' && 'cat ' + pet.name + ' sleeping in the bread crock',
      'woodpile stacked against the wall', 'ash heap blowing over the fence', 'thatch-rake left across the path', 'washing hung where it drips on the doorstep'].filter(Boolean));
    const m = openMatter(state, 'nuisance', { owner, other, hours: 30, data: { what }, nudge: false });
    nudge(state, [owner.id]);
    told(state, emit, { text: owner.name + ' came home to find ' + other.name + '’s ' + what + '.', ids: [owner.id], kind: 'nuisance', notable: 3, thread: m.id, site: owner.home });
  } },
  word: { weight: (state, x) => x.h >= 9 && x.h <= 16 ? 3 : 0, begin(state, emit) {
    const { world } = state, who = pick(world, state.actors.filter(a => /from ([A-Z][a-z]+(?: [A-Z][a-z]+)?)/.test(a.backstory || '')));
    if (!who) return false;
    const town = /from ([A-Z][a-z]+(?: [A-Z][a-z]+)?)/.exec(who.backstory)[1], [news, mood, hours] = pick(world, NEWS);
    feel(who, mood, world.minute, hours, 'word from ' + town + ' ' + news);
    told(state, emit, { text: 'A carter brought ' + who.name + ' word from ' + town + ' ' + news + '.', ids: [who.id], kind: 'word', tone: mood === 'cheerful' || mood === 'hopeful' ? 'warm' : 'sour', notable: 5, importance: 8 });
    talk(world, who.name + ' has had word from ' + town + ' ' + news, [who.id], 2);
  } },
};
export const registerIncident = (key, spec) => { INCIDENTS[key] = spec; };
// Starts one incident by name, whatever the hour. For tests and for an administrator.
export const beginIncident = (key, state, emit) => INCIDENTS[key]?.begin(state, emit) !== false;
export const helpers = { up, whereabouts, warmest, nearestTo, hour, their, they, them, working, count, near, open };
export const children = state => Object.values(state.world.cottages || {}).flatMap(c => c.children || []).filter(c => c.name && c.parents?.length && (state.world.minute - c.born) / (365.25 * DAY) >= 6);

// At dawn the day's incidents get their hours. What each one is, is drawn when its hour comes.
export function dawnIncidents(state) {
  const { world } = state, h = book(world), today = Math.floor(world.minute / DAY) * DAY;
  const n = draw(world, [[15, 4], [35, 5], [30, 6], [20, 7]]);
  // One of them falls early, so that what is done in the night is found in the morning.
  h.today = [today + 365 + Math.floor(roll(world) * 100), ...Array.from({ length: n - 1 }, () => today + 440 + Math.floor(roll(world) * 680))].sort((a, b) => a - b);
  // Some evenings something happens at dusk.
  if (chance(world, 0.5)) h.today.push(today + 1040 + Math.floor(roll(world) * 110));
}

export function tickIncidents(state, emit) {
  const { world, map } = state, h = book(world), minute = world.minute;
  // On a fair Sunday, after dinner, there are sports on the green.
  if (minute % DAY === 14 * 60 && restDay(minute) === 'Sunday' && place(map, 'green') && !weatherAt(minute, map.seed).rain) {
    const sport = Math.floor(roll(world) * SPORTS.length);
    const m = openMatter(state, 'sports', { owner: null, hours: 2.5, data: { sport, in: [], watched: [], open: state.actors.map(a => a.id) }, nudge: false });
    nudge(state, m.data.open);
    told(state, emit, { type: 'village', text: 'After Sunday dinner there is ' + SPORTS[sport].a + ' on the green for anyone who cares to try.', kind: 'sports', notable: 5, thread: m.id, site: 'green' });
  }
  if (!h.today?.length || h.today[0] > minute) return;
  h.today.shift();
  const x = { h: hour(minute), sky: weatherAt(minute, map.seed), month: dateOf(minute).month };
  h.last ??= {};
  const rows = Object.entries(INCIDENTS).map(([key, spec]) => [minute - (h.last[key] ?? -Infinity) < (spec.every ?? 5) * DAY ? 0 : spec.weight(state, x), key]);
  // If the first draw finds nobody it can happen to, one more is tried.
  for (let tries = 0; tries < 2; tries++) {
    const key = draw(world, rows);
    if (!key) return;
    if (INCIDENTS[key].begin(state, emit) !== false) { h.last[key] = minute; return; }
    rows.find(r => r[1] === key)[0] = 0;
  }
}
