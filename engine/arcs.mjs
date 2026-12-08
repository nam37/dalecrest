// Things that run over days. Somebody sets out to make the village a bench, and the bench is there
// afterwards. A challenge is thrown down at noon and met at five tomorrow with half the village
// watching. Somebody's boots turn up on the barn ridge, and the joke is paid back. Posies appear on a
// doorstep. Each is a matter (see happenings.mjs) with stages, begun as one of the day's incidents.
import { roll, chance, pick, first, has, affinity, bond, trust, feel, unfeel, talk, told, tally, keep, openMatter, closeMatter, defineMatter,
  byId, nudge, quirk, book, relieve, owe, together } from './happenings.mjs';
import { personAtVisitSite } from './visits.mjs';
import { warmthOf } from './bonds.mjs';
import { place, placesOf } from './roads.mjs';
import { restDay } from './workday.mjs';
import { dateOf } from './calendar.mjs';
import { registerIncident, helpers, children } from './incidents.mjs';

const DAY = 1440;
const { up, whereabouts, warmest, hour, their, they, them, count, near, open } = helpers;
const list = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
const matters = (world, kind) => Object.values(book(world).matters).filter(m => m.kind === kind);
const today = minute => Math.floor(minute / DAY);
// Time a resident can call their own: a rest day, the late afternoon, or once a shift is done.
const free = (actor, minute) => restDay(minute) || hour(minute) >= 15.5 || actor.lastWorkDay === today(minute);
const at = (actor, m) => actor.action.kind === 'matter' && actor.action.matterId === m.id && actor.action.phase === 'working';

// ---------------------------------------------------------------- something made for the village

// where is a kind of place. sittings are the evenings of work it takes. after is said of it once it stands.
const WORKS = [
  { key: 'bench', name: 'a bench for the green', the: 'the bench', where: 'green', sittings: 4, begun: 'has begun a bench for the green, of split oak from the coppice',
    done: 'set a bench of split oak on the green, wide enough for three', after: ['{a} and {b} sat out the noon hour on {m}’s bench on the green.', '{a} ate dinner on the bench {m} made and watched the lane.'] },
  { key: 'swing', name: 'a swing for the children', the: 'the swing', where: 'green', sittings: 3, begun: 'has begun plaiting rope for a swing to hang from the big ash on the green',
    done: 'hung a swing from the big ash on the green', after: ['The children have not been off {m}’s swing since it went up.', '{a} was seen on the children’s swing after dark and denies it.'] },
  { key: 'scarecrow', name: 'a scarecrow for the fields', the: 'the scarecrow', where: 'field', sittings: 2, begun: 'has begun a scarecrow for the fields, and is asking round for an old hood',
    done: 'stood a scarecrow in the fields, in a patched hood', after: ['The rooks have taken to sitting on {m}’s scarecrow.', '{a} raised a hand to {m}’s scarecrow in the dusk before seeing what it was.'] },
  { key: 'fingerpost', name: 'a fingerpost for the lane end', the: 'the fingerpost', where: 'green', sittings: 3, begun: 'has begun carving a fingerpost for the lane end',
    done: 'set a carved fingerpost at the lane end, pointing one arm to Ashby and one to the mill', after: ['A carter said {m}’s fingerpost was the first thing that told him he had found Dalecrest.'] },
  { key: 'wellseat', name: 'a stone seat by the well', the: 'the seat by the well', where: 'well', sittings: 4, begun: 'has begun hauling flat stones from the brook for a seat by the well',
    done: 'built a seat of flat brook stones beside the well, for whoever is waiting a turn', after: ['{a} and {b} sat on {m}’s stone seat by the well long after their pails were full.'] },
  { key: 'footbridge', name: 'a footbridge over the ditch', the: 'the footbridge', where: 'pasture', sittings: 3, begun: 'has begun squaring two planks for a footbridge over the pasture ditch',
    done: 'laid a two-plank footbridge over the pasture ditch, with a hazel handrail', after: ['{a} crossed the ditch dry-shod by {m}’s footbridge and said so to everyone met that day.'] },
  { key: 'lantern', name: 'a lantern post by the well', the: 'the lantern post', where: 'well', sittings: 2, begun: 'has begun a post and horn lantern to stand by the well',
    done: 'set a post with a horn lantern by the well, to be lit on dark mornings', after: ['{a} lit {m}’s lantern by the well before dawn, and the first pails were drawn by its light.'] },
  { key: 'handrail', name: 'a rope rail down the fishing bank', the: 'the rope rail', where: 'fishing', sittings: 2, begun: 'has begun driving stakes for a rope rail down the fishing bank',
    done: 'strung a rope rail on stakes down the steep of the fishing bank', after: ['{a} came up the fishing bank by {m}’s rope rail with both hands full of fish.'] },
];
const work = m => WORKS.find(w => w.key === m.data.work);
defineMatter('work', {
  says: (actor, m) => m.owner === actor.id ? 'I am making ' + work(m).name + ': ' + m.data.done + ' of ' + work(m).sittings + ' evenings’ work done.'
    : open(m, actor) ? m.ownerName + ' is making ' + work(m).name + ' and could use a hand.' : null,
  choices(actor, m, state) {
    const minute = state.world.minute, w = work(m), mine = m.owner === actor.id;
    if ((!mine && (!open(m, actor) || !m.data.done)) || m.data.last?.[actor.id] === today(minute) || !free(actor, minute) || hour(minute) > 20.5) return [];
    return [{ key: mine ? 'make' : 'help', label: (mine ? 'Working on ' : 'Helping ' + m.ownerName + ' with ') + w.the, target: m.data.place, minutes: 45,
      describe: mine ? 'Put in an evening’s work on ' + w.name + ', which you have set out to make and which eases tedium' : 'Lend ' + m.ownerName + ' a hand with ' + w.name + ', which ' + they(byId(state, m.owner) || {}) + ' is making for the village',
      score: mine ? 36 + (has(actor, 'steadfast') ? 8 : 0) : 26 + (has(actor, 'generous') ? 10 : 0), reason: mine ? 'I said I would make it.' : first({ name: m.ownerName }) + ' could use a hand.' }];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, minute = world.minute, w = work(m), maker = byId(state, m.owner);
    if (!maker) return closeMatter(world, m);
    if (actor !== maker && !personAtVisitSite(maker, place(state.map, action.target))) return;
    (m.data.last ??= {})[actor.id] = today(minute);
    m.data.done++;
    m.due = Math.max(m.due, minute + 3 * DAY);
    relieve(actor, 30);
    actor.needs.fatigue = Math.min(100, actor.needs.fatigue + 5);
    if (actor !== maker) {
      if (!m.data.helped.includes(actor.id)) m.data.helped.push(actor.id);
      bond(state, maker, actor, 5, { earned: true, text: actor.name + ' lent me a hand with ' + w.the + '.', back: 3 });
    }
    if (m.data.done < w.sittings) {
      return told(state, emit, { text: actor === maker ? maker.name + ' put in an evening on ' + w.the + '. ' + count(w.sittings - m.data.done) + ' more should see it done.'
        : actor.name + ' lent ' + maker.name + ' a hand with ' + w.the + '.', ids: [actor.id, maker.id], kind: 'work', tone: 'warm', notable: 2, thread: m.id });
    }
    const helped = m.data.helped.map(id => byId(state, id)).filter(Boolean);
    const witnesses = state.actors.filter(a => personAtVisitSite(a, place(state.map, m.data.place)));
    (book(world).features ??= []).push({ key: w.key, by: maker.id, byName: maker.name, minute });
    if (book(world).features.length > 10) book(world).features.shift();
    feel(maker, 'proud', minute, 36, 'finishing ' + w.the);
    for (const a of witnesses) if (a !== maker) bond(state, a, maker, 2, { earned: true, text: maker.name + ' made ' + w.name + '.', back: 0 });
    tally(world, 'made', maker.id);
    told(state, emit, { text: maker.name + ' ' + w.done + (helped.length ? ', with a hand from ' + list(helped.map(a => a.name)) + '.' : '. Nobody asked ' + them(maker) + ' to.'),
      ids: [maker.id, actor.id].filter((id, i, ids) => ids.indexOf(id) === i), kind: 'work', tone: 'warm', notable: 7, thread: m.id, importance: 9, site: m.data.place, also: witnesses.map(a => a.id) });
    talk(world, maker.name + ' ' + w.done, [maker.id], 3);
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    const maker = byId(state, m.owner), w = work(m);
    if (!maker) return;
    feel(maker, 'ashamed', state.world.minute, 12, 'leaving ' + w.the + ' half made');
    told(state, emit, { text: maker.name + ' has left ' + w.the + ' half made under a sack' + (m.data.done ? ', ' + count(w.sittings - m.data.done).toLowerCase() + ' evenings short of done.' : ' and has not touched it.'), ids: [maker.id], kind: 'work', tone: 'sour', notable: 4, thread: m.id });
  },
});
registerIncident('work', { every: 3, weight: (state, x) => x.h >= 7 && x.h <= 12 && !matters(state.world, 'work').length ? 7 : 0, begin(state, emit) {
  const { world, map } = state, made = (book(world).features || []).map(f => f.key);
  const options = WORKS.filter(w => !made.includes(w.key)).map(w => [w, placesOf(map, w.where)[0]]).filter(([, site]) => site);
  const maker = pick(world, state.actors.filter(a => quirk(a, 'maker') >= 0.45 && !a.illness));
  if (!options.length || !maker) return false;
  const [w, site] = pick(world, options);
  const m = openMatter(state, 'work', { owner: maker, hours: 80, data: { work: w.key, place: site.id, done: 0, helped: [], open: warmest(state, maker, 4, 25).map(a => a.id) } });
  nudge(state, m.data.open);
  told(state, emit, { text: maker.name + ' ' + w.begun + '.', ids: [maker.id], kind: 'work', tone: 'warm', notable: 5, thread: m.id, also: m.data.open });
} });
// What was made goes on being used.
registerIncident('made', { every: 3, weight: (state) => (book(state.world).features || []).length ? 3 : 0, begin(state, emit) {
  const { world } = state, f = pick(world, book(world).features), w = WORKS.find(x => x.key === f.key);
  if (!w) return false;
  const site = placesOf(state.map, w.where)[0];
  const [a, b] = up(state).filter(p => p.id !== f.by && personAtVisitSite(p, site));
  if (!b) return false;
  const text = pick(world, w.after), ids = [a.id, ...(text.includes('{b}') ? [b.id] : [])];
  told(state, emit, { text: text.replace('{a}', a.name).replace('{b}', b.name).replace('{m}', f.byName), ids, kind: 'made', tone: 'warm', notable: 3 });
} });

// ---------------------------------------------------------------- a challenge

const GAMES = [['a wrestling fall, best of three', 'threw'], ['a race to the mill and back', 'outran'], ['a match at quoits', 'beat'], ['a pull at the rope across the ditch', 'pulled'],
  ['nine men’s morris, best of five', 'beat'], ['a climb to the top of the big ash', 'outclimbed']];
defineMatter('challenge', {
  says: (actor, m, world) => m.stage === 'issued' ? (m.owner === actor.id ? m.otherName + ' has challenged me to ' + m.data.game + ' before the whole village. I have not answered.' : null)
    : m.owner === actor.id || m.other === actor.id ? 'I am to meet ' + (m.owner === actor.id ? m.otherName : m.ownerName) + ' on the green for ' + m.data.game + ', ' + (world.minute < m.data.at - 40 ? 'in ' + Math.round((m.data.at - world.minute) / 60) + ' hours.' : 'now.')
    : world.minute >= m.data.at - 40 ? m.ownerName + ' and ' + m.otherName + ' are about to settle their challenge on the green.' : null,
  choices(actor, m, state) {
    const minute = state.world.minute, party = m.owner === actor.id || m.other === actor.id;
    if (m.stage === 'issued') {
      const other = m.owner === actor.id && byId(state, m.other), where = other && whereabouts(state, other);
      return where ? [{ key: 'accept', label: 'Taking up ' + other.name + '’s challenge', target: where.id, minutes: 8, peerId: other.id,
        describe: 'Go to ' + other.name + ' and take up the challenge to ' + m.data.game, score: 40 + (has(actor, 'restless') ? 12 : 0) - (has(actor, 'reserved') ? 8 : 0), reason: 'I will not have it said I backed down.' }] : [];
    }
    if (m.stage !== 'set' || minute < m.data.at - 40 || minute > m.data.at + 30 || m.data.came[actor.id]) return [];
    return [party ? { key: 'meet', label: 'Meeting the challenge on the green', target: m.data.place, minutes: 50, describe: 'Go to the green for ' + m.data.game + ' against ' + (m.owner === actor.id ? m.otherName : m.ownerName) + ', as agreed before the village', score: 80, reason: 'I gave my word.' }
      : { key: 'watch', label: 'Watching the challenge on the green', target: m.data.place, minutes: 45, describe: 'Go to the green to watch ' + m.ownerName + ' and ' + m.otherName + ' settle their challenge at ' + m.data.game + ', which eases tedium', score: 30 + (has(actor, 'gregarious') ? 12 : 0), reason: 'Half the village will be there.' }];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, challenger = byId(state, m.other);
    if (action.response !== 'accept' || m.stage !== 'issued' || !challenger) return;
    const dawn = today(world.minute) * DAY;
    m.stage = 'set';
    m.data.at = hour(world.minute) < 14 ? dawn + 17 * 60 + 15 : dawn + DAY + 17 * 60 + 15;
    m.due = m.data.at + 120;
    told(state, emit, { text: actor.name + ' has taken up ' + challenger.name + '’s challenge. They meet on the green at five ' + (m.data.at - dawn > DAY ? 'tomorrow' : 'today') + ' for ' + m.data.game + '.', ids: [actor.id, challenger.id], kind: 'challenge', notable: 5, thread: m.id, site: m.data.place });
    talk(world, actor.name + ' and ' + challenger.name + ' are to settle it at ' + m.data.game + ' on the green', [actor.id, challenger.id], 3);
  },
  tick(m, state, emit) {
    const { world } = state, minute = world.minute, a = byId(state, m.owner), b = byId(state, m.other);
    if (!a || !b) return closeMatter(world, m);
    if (m.stage !== 'set') return;
    if (minute === m.data.at - 40) nudge(state, state.actors.map(p => p.id));
    for (const p of state.actors) if (at(p, m)) m.data.came[p.id] ??= minute;
    if (at(a, m) && at(b, m) && !m.data.match) {
      m.data.match = { watchers: state.actors.filter(p => p !== a && p !== b && at(p, m)).map(p => p.id) };
    }
    if (minute < m.data.at + 35) return;
    if (!m.data.match && m.data.came[a.id] && m.data.came[b.id]) {
      told(state, emit, { text: a.name + ' and ' + b.name + ' each went to the green for their challenge, but missed each other.',
        ids: [a.id, b.id], kind: 'challenge', thread: m.id, notable: 3 });
      return closeMatter(world, m);
    }
    const crowd = (m.data.match?.watchers ?? Object.keys(m.data.came)).filter(id => id !== a.id && id !== b.id).map(id => byId(state, id)).filter(Boolean);
    const before = crowd.length > 1 ? ' before ' + count(crowd.length).toLowerCase() + ' of the village' : crowd.length ? ' with only ' + crowd[0].name + ' to see it' : ' with nobody there to see it';
    for (const p of crowd) relieve(p, 28);
    if (m.data.came[a.id] && m.data.came[b.id]) {
      const [w, l] = quirk(a, m.data.game) + roll(world) * 0.9 > quirk(b, m.data.game) + roll(world) * 0.9 ? [a, b] : [b, a], t = tally(world, 'challenge', w.id);
      for (const p of [a, b]) relieve(p, 40);
      feel(w, 'proud', minute, 30, 'beating ' + first(l) + ' at ' + m.data.game);
      feel(l, has(l, 'generous') ? 'content' : 'envious', minute, 24, has(l, 'generous') ? 'a fair match with ' + first(w) : 'losing to ' + first(w) + ' before the village', w);
      bond(state, a, b, has(l, 'generous') ? 6 : -2, { earned: true });
      told(state, emit, { text: w.name + ' ' + m.data.verb + ' ' + l.name + ' at ' + m.data.game + ' on the green' + before + '. ' + (has(l, 'generous') ? first(l) + ' shook ' + their(w) + ' hand and stood the first jug.' : first(l) + ' says the grass was wet.')
        + (t[w.id] > 1 ? ' That is ' + first(w) + '’s ' + ['', '', 'second', 'third', 'fourth', 'fifth'][Math.min(5, t[w.id])] + ' such win.' : ''), ids: [a.id, b.id, ...crowd.map(p => p.id)], kind: 'challenge', tone: 'warm', notable: 7, thread: m.id, importance: 9, site: m.data.place });
      talk(world, w.name + ' ' + m.data.verb + ' ' + l.name + ' at ' + m.data.game, [w.id, l.id], 3);
    } else if (m.data.came[a.id] || m.data.came[b.id]) {
      const [came, missed] = m.data.came[a.id] ? [a, b] : [b, a];
      feel(missed, 'ashamed', minute, 30, 'not showing for the challenge with ' + first(came), came);
      feel(came, 'proud', minute, 12, first(missed) + ' not daring to show');
      trust(state, came, missed, -5, missed.name + ' did not show for our challenge.');
      told(state, emit, { text: came.name + ' stood on the green at five for ' + m.data.game + before + ', and ' + missed.name + ' did not come. ' + first(came) + ' is calling it a win.', ids: [came.id, missed.id, ...crowd.map(p => p.id)], kind: 'challenge', tone: 'sour', notable: 6, thread: m.id, importance: 8, site: m.data.place });
      talk(world, missed.name + ' did not show for the challenge with ' + came.name, [missed.id], 3);
    } else told(state, emit, { text: a.name + ' and ' + b.name + ' were to settle their challenge on the green at five, and neither came. Both say the other would not have.', ids: [a.id, b.id], kind: 'challenge', notable: 4, thread: m.id });
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    const a = byId(state, m.owner), b = byId(state, m.other);
    if (!a || !b || m.stage !== 'issued') return;
    feel(b, 'proud', state.world.minute, 10, first(a) + ' not taking up my challenge');
    told(state, emit, { text: a.name + ' has let ' + b.name + '’s challenge to ' + m.data.game + ' go unanswered, and ' + first(b) + ' is telling it at every door.', ids: [a.id, b.id], kind: 'challenge', notable: 4, thread: m.id });
  },
});
registerIncident('challenge', { every: 3, weight: (state, x) => x.h >= 8 && x.h <= 18 && place(state.map, 'green') && !matters(state.world, 'challenge').length ? 6 : 0, begin(state, emit) {
  const { world } = state, challenger = pick(world, up(state).filter(a => has(a, 'gregarious') || has(a, 'restless')));
  const other = challenger && pick(world, up(state).filter(a => a !== challenger && a.spouse !== challenger.id && affinity(state, a, challenger) < 0.45));
  if (!other) return false;
  const [game, verb] = pick(world, GAMES);
  const m = openMatter(state, 'challenge', { owner: other, other: challenger, hours: 20, stage: 'issued', data: { game, verb, place: 'green', came: {} } });
  told(state, emit, { text: challenger.name + ' has challenged ' + other.name + ' to ' + game + ', and said it loud enough for the lane to hear.', ids: [challenger.id, other.id], kind: 'challenge', notable: 5, thread: m.id });
} });

// ---------------------------------------------------------------- a joke, and the joke paid back

const JOKES = [['set {v}’s boots on the ridge of the barn', 'boots on the barn ridge'], ['chalked a long-nosed face on {v}’s door', 'face chalked on the door'], ['tied {v}’s door-latch shut with a withy from outside', 'latch tied shut'],
  ['stopped {v}’s chimney-top with a turf, and the cottage filled with smoke', 'turf in the chimney'], ['hung {v}’s washing in the big ash, a garment to a branch', 'washing in the ash tree'],
  ['put a dead mole in {v}’s dinner pail', 'mole in the dinner pail'], ['dressed the scarecrow in {v}’s second-best hood and stood it at {v}’s gate', 'scarecrow at the gate']];
// A trick is played on a cottage with nobody awake in it to see.
function unwatched(state, home, joker) {
  const site = place(state.map, home);
  const present = person => person !== joker && person.action && person.position && personAtVisitSite(person, site);
  return site && !state.actors.some(present) &&
    !Object.values(state.world.cottages || {}).some(cottage => cottage.children?.some(present));
}
defineMatter('joke', {
  says: (actor, m) => m.stage === 'planned' ? (m.other === actor.id ? 'I have thought of a trick to play on ' + m.ownerName + ': the ' + m.data.short + '.' : null)
    : m.owner !== actor.id || m.stage === 'undiscovered' ? null : m.stage === 'known' ? 'It was ' + m.otherName + ' who ' + m.data.deed + '. I have not answered it.' : 'Somebody ' + m.data.deed + ', and I do not yet know who.',
  choices(actor, m, state) {
    // Until somebody goes and does it, a trick is only a thought.
    if (m.stage === 'planned') {
      const victim = m.other === actor.id && byId(state, m.owner);
      if (!victim || !unwatched(state, victim.home, actor)) return [];
      return [{ key: 'play', label: 'Playing a trick on ' + victim.name, target: victim.home, minutes: 15,
        describe: 'Go to ' + victim.name + '’s cottage while nobody is about and play the trick you have thought of: the ' + m.data.short,
        score: 34 + (has(actor, 'restless') ? 10 : 0) + (has(actor, 'gregarious') ? 6 : 0), reason: 'It is too good a trick to waste.' }];
    }
    const joker = m.owner === actor.id && m.stage === 'known' && byId(state, m.other), where = joker && whereabouts(state, joker);
    // A joke is best answered after a night's thought.
    if (!joker || state.world.minute - m.data.knownAt < 300) return [];
    return [...(where ? [{ key: 'laugh', label: 'Laughing it off with ' + joker.name, target: where.id, minutes: 10, peerId: joker.id, describe: 'Find ' + joker.name + ', own that the joke was a good one, and laugh it off', score: 30 + (has(actor, 'generous') ? 12 : 0), reason: 'It was well done.' }] : []),
      ...(unwatched(state, joker.home, actor) ? [{ key: 'repay', label: 'Paying ' + joker.name + ' back in kind', target: joker.home, minutes: 25, describe: 'Go to ' + joker.name + '’s cottage while it is empty and pay the joke back in kind', score: 32 + (has(actor, 'restless') ? 12 : 0) + (has(actor, 'gregarious') ? 6 : 0), reason: 'One good turn deserves another.' }] : [])];
  },
  tick(m, state, emit) {
    const { world } = state, victim = byId(state, m.owner), joker = byId(state, m.other);
    if (!victim || !joker) return closeMatter(world, m);
    if (m.stage === 'undiscovered' && personAtVisitSite(victim, place(state.map, victim.home))) {
      m.stage = 'unknown';
      m.data.knownAt = world.minute;
      told(state, emit, { text: victim.name + ' discovered the ' + m.data.short + ' at home.', ids: [victim.id], kind: 'joke', notable: 3, thread: m.id });
    }
    if (m.stage === 'planned') {
      if (at(joker, m) && joker.action.response === 'play' && together(joker, victim)) joker.action.seenByVictim = true;
      if (hour(world.minute) === 6.5) nudge(state, [joker.id]);
    }
    if (m.stage === 'known' && world.minute === m.data.knownAt + 300) nudge(state, [victim.id]);
    if (m.stage !== 'unknown' || world.minute < m.data.knownAt || hour(world.minute) < 6 || hour(world.minute) > 20) return;
    if (!personAtVisitSite(victim, place(state.map, joker.action.target)) || !near(victim, joker) || joker.action.kind === 'rest' || joker.action.phase === 'travelling') return;
    m.stage = 'known';
    m.data.knownAt = world.minute;
    told(state, emit, { text: joker.name + ' owned to ' + victim.name + ' who was behind the ' + m.data.short + '.', ids: [joker.id, victim.id], kind: 'joke', notable: 4, thread: m.id });
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, joker = byId(state, m.other);
    if (!joker) return closeMatter(world, m);
    if (action.response === 'play') {
      const victim = byId(state, m.owner);
      if (!victim || m.stage !== 'planned') return;
      relieve(actor, 25);
      m.due = Math.max(m.due, world.minute + 44 * 60);
      // Whoever comes home while it is being done sees who did it.
      if (action.seenByVictim || together(actor, victim)) {
        m.stage = 'known';
        m.data.knownAt = world.minute;
        return told(state, emit, { text: actor.name + ' ' + m.data.said + ', and ' + first(victim) + ' came home in time to see who did it.', ids: [actor.id, victim.id], kind: 'joke', notable: 5, thread: m.id, site: victim.home });
      }
      m.stage = 'undiscovered';
      return told(state, emit, { text: actor.name + ' ' + m.data.said + '.', ids: [actor.id], kind: 'joke', notable: 4, thread: m.id, site: victim.home });
    }
    if (action.response === 'laugh') {
      bond(state, actor, joker, 6, { earned: true, text: 'We laughed over the ' + m.data.short + '.' });
      for (const p of [actor, joker]) relieve(p, 20);
      told(state, emit, { text: actor.name + ' found ' + joker.name + ' and owned the ' + m.data.short + ' was well done. The two laughed over it.', ids: [actor.id, joker.id], kind: 'joke', tone: 'warm', notable: 4, thread: m.id });
      return closeMatter(world, m);
    }
    const [deed, short] = pick(world, JOKES.filter(j => j[1] !== m.data.short)), round = m.data.round + 1, said = deed.replaceAll('{v}', joker.name);
    relieve(actor, 30);
    closeMatter(world, m);
    told(state, emit, { text: actor.name + ' ' + said + ', to pay back the ' + m.data.short + '.', ids: [actor.id], kind: 'joke', tone: 'warm', notable: 5, thread: m.id });
    talk(world, actor.name + ' ' + said, [actor.id], 2);
    if (round >= 3) return;
    const next = openMatter(state, 'joke', { owner: joker, other: actor, hours: 40, stage: 'undiscovered', data: { deed: said.replaceAll(joker.name + '’s', 'my'), short, round }, nudge: false });
    next.data.thread = m.data.thread ?? m.id;
  },
  lapse(m, state, emit) {
    const victim = byId(state, m.owner);
    if (victim && m.stage === 'known') told(state, emit, { text: victim.name + ' has let the ' + m.data.short + ' pass without a word.', ids: [victim.id], kind: 'joke', notable: 3, thread: m.id });
  },
});
registerIncident('joke', { every: 3, weight: (state, x) => x.h <= 9 && !matters(state.world, 'joke').length ? 7 : 0, begin(state, emit) {
  const { world } = state, joker = pick(world, state.actors.filter(a => has(a, 'gregarious') || has(a, 'restless')));
  const victim = joker && pick(world, state.actors.filter(a => a !== joker && a.home !== joker.home && place(state.map, a.home) && affinity(state, a, joker) > -0.3 && !a.illness));
  if (!victim) return false;
  const [deed, short] = pick(world, JOKES), said = deed.replaceAll('{v}', victim.name);
  // Nothing has happened yet. The trick is the joker's to play or to think better of.
  openMatter(state, 'joke', { owner: victim, other: joker, hours: 30, stage: 'planned', data: { deed: said.replaceAll(victim.name + '’s', 'my'), said, short, round: 0 }, nudge: false });
  nudge(state, [joker.id]);
} });

// ---------------------------------------------------------------- tokens on a doorstep

const posy = minute => { const month = dateOf(minute).month; return month >= 3 && month <= 5 ? 'primroses' : month <= 8 && month >= 6 ? 'dog-roses' : month <= 10 && month >= 9 ? 'michaelmas daisies' : 'holly and ivy'; };
const TOKENS = ['a ribbon tied round a sprig of rosemary', 'a comb of honey in a dock leaf', 'a little bird carved in limewood', 'three russet apples polished like brass', 'a hazel whistle'];
defineMatter('admirer', {
  says(actor, m) {
    if (actor.id === m.other) return 'I would like to leave a small gift on ' + m.ownerName + '’s doorstep.';
    return actor.id === m.owner && m.data.found ? 'I found ' + list(m.data.left.slice(0, m.data.found)) + ' on my doorstep.' : null;
  },
  choices(actor, m, state) {
    const minute = state.world.minute, h = hour(minute);
    if (h < 5.75 || h > 9) return [];
    if (actor.id === m.other && m.data.left.length < 3 && m.data.delivered !== today(minute))
      return [{ key: 'leave', label: 'Leaving a small gift', target: byId(state, m.owner)?.home, minutes: 12, describe: 'Leave a small gift on ' + m.ownerName + '’s doorstep', score: 35, reason: 'I would like to give them something.' }];
    if (actor.id === m.owner && m.data.found && m.data.watched !== today(minute))
      return [{ key: 'watch', label: 'Watching the doorstep', target: actor.home, minutes: 30, describe: 'Watch from home to see who has been leaving gifts', score: 40, reason: 'I want to know who it is.' }];
    return [];
  },
  tick(m, state, emit) {
    const owner = byId(state, m.owner), admirer = byId(state, m.other);
    if (!owner || !admirer || owner.spouse || admirer.spouse) return closeMatter(state.world, m);
    if ((m.data.found || 0) >= m.data.left.length || !personAtVisitSite(owner, place(state.map, owner.home))) return;
    const gifts = m.data.left.slice(m.data.found || 0);
    m.data.found = m.data.left.length;
    told(state, emit, { text: owner.name + ' found ' + list(gifts) + ' on the doorstep.', ids: [owner.id], kind: 'admirer', tone: 'warm', notable: 4, thread: m.id, site: owner.home });
    nudge(state, [owner.id]);
  },
  finish(actor, m, action, state, emit) {
    const { world } = state;
    if (action.response === 'watch') { m.data.watched = today(world.minute); return; }
    const owner = byId(state, m.owner);
    if (!owner || actor.id !== m.other || m.data.delivered === today(world.minute)) return;
    const gift = m.data.left.length ? pick(world, TOKENS.filter(t => !m.data.left.includes(t))) : 'a posy of ' + posy(world.minute);
    m.data.left.push(gift);
    m.data.delivered = today(world.minute);
    if (at(owner, m) && owner.action.response === 'watch' && near(owner, actor))
      return reveal(owner, actor, m, state, emit, owner.name + ' saw ' + actor.name + ' at the gate with ' + gift + '.');
    told(state, emit, { text: actor.name + ' left ' + gift + ' on ' + owner.name + '’s doorstep.', ids: [actor.id], kind: 'admirer', tone: 'warm', notable: 2, thread: m.id, site: owner.home });
  },
});
function reveal(owner, admirer, m, state, emit, how) {
  const { world } = state, glad = chance(world, 0.5 + 0.45 * affinity(state, owner, admirer));
  if (glad) {
    bond(state, owner, admirer, 12, { earned: true, text: admirer.name + ' was the one leaving tokens at my door.', backText: owner.name + ' was glad the tokens were mine.' });
    feel(admirer, 'hopeful', world.minute, 48, first(owner) + ' being glad of the tokens', owner);
    feel(owner, 'cheerful', world.minute, 30, 'the tokens being ' + first(admirer) + '’s', admirer);
  } else {
    feel(admirer, 'low', world.minute, 36, first(owner) + ' thanking me kindly and no more', owner);
    bond(state, admirer, owner, -3, { back: 1 });
  }
  told(state, emit, { text: how + ' ' + (glad ? first(owner) + ' asked ' + them(admirer) + ' in to breakfast.' : first(owner) + ' thanked ' + them(admirer) + ' kindly, and that was all.'), ids: [owner.id, admirer.id], kind: 'admirer', tone: glad ? 'warm' : 'sour', notable: 6, thread: m.id, importance: 9, site: owner.home });
  talk(world, 'it was ' + admirer.name + ' leaving tokens on ' + owner.name + '’s doorstep', [owner.id, admirer.id], 3);
  closeMatter(world, m);
}
registerIncident('admirer', { every: 6, weight: (state, x) => x.h <= 8 && !matters(state.world, 'admirer').length && state.actors.filter(a => !a.spouse).length >= 2 ? 5 : 0, begin(state, emit) {
  const { world } = state, single = state.actors.filter(a => !a.spouse && !a.illness), admirer = pick(world, single);
  const owner = admirer && single.filter(a => a !== admirer && a.home !== admirer.home && affinity(state, admirer, a) > 0).sort((p, q) => warmthOf(admirer, q.id) - warmthOf(admirer, p.id))[0];
  if (!owner) return false;
  openMatter(state, 'admirer', { owner, other: admirer, hours: 96, data: { left: [], found: 0 }, nudge: false });
  nudge(state, [admirer.id]);
} });

// ---------------------------------------------------------------- a cart in the ford

defineMatter('cart', {
  says: (actor, m) => open(m, actor) && !m.data.came.includes(actor.id) ? 'A carrier’s cart is stuck to the axle in the ford and he is calling for hands.' : null,
  choices: (actor, m) => open(m, actor) && !m.data.came.includes(actor.id) ? [{ key: 'push', label: 'Helping heave the cart out of the ford', target: m.data.place, minutes: 20,
    describe: 'Go down to the ford and help heave the carrier’s cart out of the mud', score: 46 + (has(actor, 'generous') ? 10 : 0), reason: 'A man is stuck in the ford.' }] : [],
  finish(actor, m) { m.data.came.push(actor.id); actor.needs.fatigue = Math.min(100, actor.needs.fatigue + 6); relieve(actor, 15); },
  lapse(m, state, emit) {
    const { world } = state, came = m.data.came.map(id => byId(state, id)).filter(Boolean);
    if (came.length >= 2) {
      const gift = pick(world, ['a twist of pepper', 'a paper of pins', 'a lump of sea salt the size of a fist', 'a ballad sheet from the Ashby fair']);
      keep(came[0], gift, world.minute, 'from the carrier whose cart we heaved out of the ford');
      for (const a of came) for (const b of came) if (a.id < b.id) bond(state, a, b, 3, { earned: true });
      told(state, emit, { text: list(came.map(a => a.name)) + ' heaved the carrier’s cart out of the ford, mud to the thigh. He gave ' + first(came[0]) + ' ' + gift + ' for it and said he would speak well of Dalecrest in ' + m.data.town + '.', ids: came.map(a => a.id), kind: 'cart', tone: 'warm', notable: 6, thread: m.id });
    } else told(state, emit, { type: 'village', text: (came.length ? came[0].name + ' alone could not shift the carrier’s cart, and he' : 'Nobody came down to the carrier stuck in the ford. He') + ' dug it out himself by dusk and drove on to ' + m.data.town + ' saying what he thought of Dalecrest.',
      ids: came.map(a => a.id), kind: 'cart', tone: 'sour', notable: 5, thread: m.id });
  },
});
registerIncident('cart', { every: 7, weight: (state, x) => x.h >= 8 && x.h <= 15 && placesOf(state.map, 'fishing')[0] ? (x.sky.rain ? 9 : 3) : 0, begin(state, emit) {
  const { world, map } = state, site = placesOf(map, 'fishing')[0], who = up(state).sort((p, q) => Math.hypot(p.position.x - site.x, p.position.y - site.y) - Math.hypot(q.position.x - site.x, q.position.y - site.y)).slice(0, 7);
  const m = openMatter(state, 'cart', { owner: null, hours: 2.2, data: { place: site.id, came: [], town: pick(world, ['Ashby', 'Thornwick', 'Marlow Cross']), open: who.map(a => a.id) }, nudge: false });
  nudge(state, m.data.open);
  told(state, emit, { type: 'visit', text: 'A carrier’s cart has stuck to the axle in the ford below the fishing bank, and he is calling for hands.', kind: 'cart', notable: 5, thread: m.id, site: site.id, also: m.data.open });
} });

// ---------------------------------------------------------------- something turned up

const FINDS = { harvest: ['a silver penny of some old king, turned up by the plough', 'the old penny'], cut: ['a flint arrowhead in the roots of a windthrown oak', 'the elf-shot'],
  draw: ['a bronze brooch in the mud of the well bucket', 'the brooch from the well'], mill: ['a mason’s mark and a date cut in the underside of the old millstone', null],
  mend: ['a child’s shoe, dry as a leaf, walled up in the hall chimney', 'the shoe from the chimney'], keep: ['a tally stick at the back of the storehouse, notched for a debt nobody remembers', 'the old tally stick'],
  weave: ['a spindle whorl of green stone in the garden bed', 'the green whorl'], bake: ['a horseshoe baked into the oven floor, under the old tiles', null], report: ['a ballad nobody here knows, written on the back of an old rent roll', 'the old ballad'] };
registerIncident('find', { every: 4, weight: (state, x) => x.h >= 8 && x.h <= 17 ? 6 : 0, begin(state, emit) {
  const { world } = state, used = book(world).found ??= [], who = pick(world, up(state).filter(a => FINDS[a.trade] && !used.includes(a.trade)));
  if (!who) return false;
  const [what, kept] = FINDS[who.trade], asker = pick(world, up(state).filter(a => a !== who && has(a, 'gregarious')));
  used.push(who.trade);
  if (kept) keep(who, kept, world.minute, 'found at work');
  feel(who, 'cheerful', world.minute, 12, 'what I found at work');
  told(state, emit, { text: who.name + ' found ' + what + '.' + (kept ? ' ' + first(who) + ' has it on the mantelshelf' + (asker ? ', and ' + first(asker) + ' has been round twice to look at it.' : '.') : ' Half the village has been to look.'), ids: [who.id, ...(asker ? [asker.id] : [])], kind: 'find', tone: 'warm', notable: 5 });
  talk(world, who.name + ' found ' + what, [who.id], 2);
} });

// ---------------------------------------------------------------- small mishaps, each told once

const MISHAPS = { mill: ['{x} came out of the mill white from cap to clogs after a sack split on the hoist, and sneezed the length of the lane.', '{x} found a mouse’s nest in the meal bin and carried it, mice and all, to the barn in a hat.'],
  bake: ['{x}’s dough rose over the trough and down the table leg while {x} stood talking at the door.', '{x} burned a peel of loaves black and buried them in the midden before anyone saw. Everyone saw.'],
  cut: ['{x}’s axe-head flew off the haft into the brook, and {x} spent an hour feeling for it barefoot.', '{x} dropped a hazel pole square across {their} own dinner.'],
  weave: ['{x} wove half a yard before seeing the pattern was a row out, and unpicked it by rushlight with remarks.', 'A wren got into {x}’s cottage and sat on the loom beam until {x} gave up work to watch it.'],
  draw: ['{x} lost the well bucket off the hook and fished for it with a grapnel until noon, with advice from everyone who came for water.', '{x} drew up a frog with the first pail and set it down in the kitchen garden with a blessing.'],
  mend: ['{x} sat down to try a newly mended stool and went through it.', '{x} hunted an hour for the good chisel and found it in {their} own belt.'],
  keep: ['{x} counted the sacks three times, got three answers, and has started again with pebbles.', '{x} was shut in the storehouse by a gust and hammered on the door until someone came by.'],
  harvest: ['{x} sat down behind a hedge at noon for a moment and woke at dusk with a snail on one boot.', '{x} chased a hare the length of the strips with a hoe and came back saying it had only been to see it off.'],
  report: ['{x} read the Daily aloud on the green and was put right on three points by the people in it.', '{x} wrote half a page about a strange light in the east before learning it was the charcoal burners.'] };
registerIncident('mishap', { every: 2, weight: (state, x) => x.h >= 7 && x.h <= 18 ? 4 : 0, begin(state, emit) {
  const { world } = state, used = book(world).mishaps ??= [];
  const options = up(state).flatMap(a => (MISHAPS[a.trade] || []).map((text, i) => [a, text, a.trade + i])).filter(o => !used.includes(o[2]));
  if (!options.length) return false;
  const [who, text, key] = pick(world, options), said = text.replaceAll('{x}', who.name).replaceAll('{their}', their(who)).replace(new RegExp('(?<=.)' + who.name, 'g'), first(who));
  used.push(key);
  if (used.length > 14) used.shift();
  told(state, emit, { text: said, ids: [who.id], kind: 'mishap', notable: 4 });
  talk(world, '', [who.id], 1, { that: said.replace(/\.$/, '') });
} });

// ---------------------------------------------------------------- what the children are at

const GAMES_CHILD = ['{a} and {b} have dammed the ditch by the lane with turf and are sailing bark boats on it.', '{a} is teaching {b} to walk on hazel stilts, and both have bark off their knees.',
  '{a} and {b} held a funeral for a dead sparrow behind the barn, with a sermon.', '{a} has been following {r} about all day asking why.', '{b} told {r} that {a} can whistle with two fingers, and {a} was made to prove it.',
  '{a} and {b} have a den in the hazels and a password, which is known to the whole village.', '{a} brought {r} a jar of sticklebacks as a present and was thanked with a face.'];
registerIncident('children', { every: 3, weight: (state, x) => x.h >= 8 && x.h <= 18 && children(state).length >= 2 ? 3 : 0, begin(state, emit) {
  const { world } = state, used = book(world).childGames ??= [], [a, b] = children(state).sort(() => roll(world) - 0.5), r = pick(world, up(state).filter(p => !a.parents.includes(p.id)));
  const options = GAMES_CHILD.map((t, i) => [t, i]).filter(([t, i]) => !used.includes(i) && (r || !t.includes('{r}')));
  if (!options.length) return false;
  const [text, i] = pick(world, options);
  used.push(i);
  if (used.length > 5) used.shift();
  if (text.includes('{r}')) relieve(r, 10);
  told(state, emit, { text: text.replaceAll('{a}', a.name).replaceAll('{b}', b.name).replaceAll('{r}', r?.name), ids: text.includes('{r}') ? [r.id] : a.parents, kind: 'children', tone: 'warm', notable: 2 });
} });
