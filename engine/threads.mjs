// More threads, of the kinds a reader follows from one day to the next: something unexplained in the
// night that somebody has to go and look at, a claim two neighbours both make that the village must
// settle between them, a newcomer nobody has yet called on, and a cottage where the children went
// without breakfast. Each is a matter (see happenings.mjs). The last two grow out of what the village
// already records, so that an arrival or an empty larder is something the neighbours can answer.
import { roll, chance, pick, first, has, bond, trust, feel, talk, told, openMatter, closeMatter, defineMatter, byId, nudge, quirk, book, relieve, owe, vary, together } from './happenings.mjs';
import { personAtVisitSite } from './visits.mjs';
import { warmthOf } from './bonds.mjs';
import { place, placesOf } from './roads.mjs';
import { registerIncident, helpers, children } from './incidents.mjs';
import { onEvents } from './storylines.mjs';
import { breakfastLoaves, breakfastStillShort } from './households.mjs';

const DAY = 1440;
const { up, whereabouts, warmest, hour, their, they, them, count, open } = helpers;
const list = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
const matters = (world, kind) => Object.values(book(world).matters).filter(m => m.kind === kind);
const at = (actor, m) => actor.action.kind === 'matter' && actor.action.matterId === m.id && actor.action.phase === 'working';

// ---------------------------------------------------------------- something unexplained in the night

// where is a kind of place. found lists what a watcher may find there: {x} is the watcher, and a sour
// finding leaves the thing unexplained for somebody else to try.
const MYSTERIES = [
  { key: 'lights', where: 'wood', seen: 'saw a light moving low among the trees in the coppice',
    says: 'Lights have been seen moving in the coppice and nobody knows whose they are.', go: 'Going up to the coppice after dark', why: 'Go up to the coppice after dark to find out whose lights have been seen among the trees',
    did: 'went up to the coppice after dark', gossip: 'saw a light among the trees in the coppice', still: 'Nobody has found out whose lights they were in the coppice, and the path is walked a little faster at dusk.',
    found: [['two charcoal burners from Thornwick camped by their pit, who gave {x} a cup of something hot and asked the way to Ashby', 'warm'], ['a lantern hung on a branch with nobody near it, which {x} brought home; it is on the alehouse shelf for whoever claims it', 'plain'],
      ['a fallen oak so rotten it glowed, and broke off a piece to show at the well', 'warm'], ['nothing, until a light rose on the path behind; {x} did not look twice', 'sour']] },
  { key: 'singing', where: 'fishing', seen: 'heard a strange tune carrying across the fishing bank',
    says: 'Somebody has been heard singing down by the river, and nobody knows who.', go: 'Sitting up by the river after dark', why: 'Sit up by the river after dark to find out who has been singing there at night',
    did: 'sat up by the river after dark', gossip: 'heard singing by the river', still: 'Nobody has found out who sings by the river at night. It was heard again last night.',
    found: [['the carrier’s lad from Ashby on the bank, practising a song for a girl in Thornwick, who begged {x} to say nothing and has been told on already', 'warm'], ['the wind going through a cracked eel-trap, which {x} pulled out and hung on the alehouse wall', 'plain'],
      ['an old shepherd from over the fell, singing to keep awake beside a lame ewe, who shared his bread', 'warm'], ['nobody, and the singing began again as soon as {x} turned for home', 'sour']] },
  { key: 'barn', where: 'barn', seen: 'found the hay in the barn pressed flat in the shape of somebody sleeping, and still warm',
    says: 'Somebody or something has been sleeping in the barn at night.', go: 'Keeping watch in the barn', why: 'Keep watch in the barn after dark to find out who or what has been sleeping in the hay',
    did: 'kept watch in the barn after dark', gossip: 'found the barn hay slept in and still warm', still: 'Whoever sleeps in the barn has not been caught at it, and the hay was flat again this morning.',
    found: [['a pedlar’s boy sleeping rough, whom {x} walked up to the hall for a bowl of pottage', 'warm'], ['a vixen and three cubs under the floor, and has told nobody who keeps hens', 'warm'],
      ['a tramping friar, who blessed the barn, asked after the road to Thornwick and was gone before light', 'plain'], ['nothing but two eyes in the dark at the far end, and did not stay to learn whose', 'sour']] },
  { key: 'orchard', where: 'orchard', seen: 'found three branches broken in the orchard and the windfalls gone, with marks in the grass too big for a dog',
    says: 'Something heavy has been in the orchard at night, breaking branches.', go: 'Keeping watch in the orchard', why: 'Keep watch in the orchard after dark to find out what has been breaking the branches',
    did: 'kept watch in the orchard after dark', gossip: 'found the orchard branches broken and great marks in the grass', still: 'Nobody has caught what comes to the orchard at night. Another branch was down this morning.',
    found: [['the hall’s old sow, loose again and drunk on windfalls, and drove her home with a hazel switch', 'warm'], ['two boys from Ashby with a sack, who ran and left the sack; the apples have gone to the storehouse', 'warm'],
      ['a stag reared up against the best tree with its forefeet in the fork, which looked at {x} a while and went on eating', 'plain'], ['something that went off through the hedge like a cart through a gate, and was not followed', 'sour']] },
];
defineMatter('mystery', {
  says: (actor, m) => open(m, actor) ? MYSTERIES[m.data.which].says : null,
  choices(actor, m, state) {
    const h = hour(state.world.minute), spec = MYSTERIES[m.data.which];
    if (!open(m, actor) || m.data.went.includes(actor.id) || h < 18.5 || h > 21.2) return [];
    return [{ key: 'watch', label: spec.go, target: m.data.place, minutes: 35, describe: spec.why, score: 36 + (quirk(actor, 'bold') >= 0.45 ? 6 : 0) + (has(actor, 'restless') ? 10 : 0) + (has(actor, 'steadfast') ? 6 : 0), reason: 'Somebody should find out what it is.' }];
  },
  tick(m, state) { if (hour(state.world.minute) === 18.5) nudge(state, m.data.open); },
  finish(actor, m, action, state, emit) {
    const { world } = state, spec = MYSTERIES[m.data.which];
    // The second and third to try do not all come home with nothing.
    const [found, tone] = pick(world, spec.found.filter(f => f[1] !== 'sour' || !m.data.went.length || chance(world, 0.5)));
    const what = found.replaceAll('{x}', first(actor));
    m.data.went.push(actor.id);
    relieve(actor, 25);
    feel(actor, tone === 'sour' ? 'shaken' : 'proud', world.minute, 12, 'the night I ' + spec.did);
    told(state, emit, { text: actor.name + ' ' + spec.did + ' and found ' + what + '.', ids: [actor.id], kind: 'mystery', tone, notable: tone === 'sour' ? 5 : 6, thread: m.id, site: m.data.place, importance: 8 });
    talk(world, actor.name + ' ' + spec.did + ' and found ' + what.split(/[,;]/)[0], [actor.id], 3);
    if (tone !== 'sour') closeMatter(world, m);
  },
  lapse(m, state, emit) {
    told(state, emit, { type: 'village', text: 'No one settled the mystery at ' + place(state.map, m.data.place).name + '.', kind: 'mystery', notable: 4, thread: m.id });
  },
});
registerIncident('mystery', { every: 3, weight: (state, x) => !matters(state.world, 'mystery').length && !matters(state.world, 'knocking').length ? 7 : 0, begin(state, emit) {
  const { world, map } = state, h = book(world);
  const options = MYSTERIES.flatMap((spec, i) => placesOf(map, spec.where).flatMap(site =>
    up(state).filter(a => i !== h.lastMystery && personAtVisitSite(a, site) && a.action.phase !== 'travelling')
      .map(a => [i, site, a])));
  if (!options.length) return false;
  const [which, site, hearer] = pick(world, options), spec = MYSTERIES[which];
  h.lastMystery = which;
  const m = openMatter(state, 'mystery', { owner: null, hours: 62, data: { which, place: site.id, went: [], open: [hearer.id] }, nudge: false });
  feel(hearer, 'worried', world.minute, 8, 'what I ' + spec.gossip.replace(/^(saw|heard|found)/, '$1'));
  told(state, emit, { text: hearer.name + ' ' + spec.seen + '.', ids: [hearer.id], kind: 'mystery', notable: 6, thread: m.id, site: site.id, importance: 7 });
  talk(world, hearer.name + ' ' + spec.gossip, [hearer.id], 3, { mystery: m.id });
} });

// ---------------------------------------------------------------- a claim the village must settle

// Two neighbours claim the same thing. It is heard on the green, and whoever comes says whose it is.
const CLAIMS = ['the plum tree that stands on the bound between their gardens', 'a swarm of bees that left one roof and settled in the other', 'a ewe lamb with a torn ear-mark', 'the first cut of reeds on the fishing bank',
  'a load of dung promised to the both of them', 'a strip of the long furlong one plough wide', 'the old grindstone found in the hall ditch', 'a brood of ducklings hatched by one’s duck on the other’s pond'];
const sideOf = (m, actor) => m.owner === actor.id ? 'a' : m.other === actor.id ? 'b' : null;
const partyOf = (state, m, side) => byId(state, side === 'a' ? m.owner : m.other);
defineMatter('dispute', {
  says(actor, m, world) {
    const mine = sideOf(m, actor), soon = world.minute >= m.data.at - 40;
    if (mine) return 'I claim ' + m.data.claim + ', and so does ' + (mine === 'a' ? m.otherName : m.ownerName) + '. It is to be heard on the green ' + (soon ? 'now.' : 'in ' + Math.max(1, Math.round((m.data.at - world.minute) / 60)) + ' hours.');
    if (m.data.sides[actor.id]) return null;
    const asked = m.data.asked[actor.id], who = asked && (asked === 'a' ? m.ownerName : m.otherName);
    return (who ? who + ' has asked me to stand with them: ' : '') + m.ownerName + ' and ' + m.otherName + ' both claim ' + m.data.claim + ', and the village is to say whose it is this evening.';
  },
  choices(actor, m, state) {
    const minute = state.world.minute, mine = sideOf(m, actor);
    if (mine) return minute < m.data.at - 40 || minute > m.data.at + 25 || m.data.came[actor.id] ? [] : [{ key: 'plead', label: 'Putting my claim before the village', target: m.data.place, minutes: 50,
      describe: 'Go to the green, as arranged, and put your claim to ' + m.data.claim + ' before the village, against ' + (mine === 'a' ? m.otherName : m.ownerName) + '. A claimant who stays away is found against', score: 86, reason: 'It is mine, and I will say so.' }];
    // Through the day each neighbour may tell one of the two that they take their part.
    if (m.data.sides[actor.id] || minute >= m.data.at - 15) return [];
    return ['a', 'b'].map(side => {
      const party = partyOf(state, m, side), rival = partyOf(state, m, side === 'a' ? 'b' : 'a'), where = party && whereabouts(state, party);
      return where && rival && { key: 'for-' + side, label: 'Taking ' + party.name + '’s part over ' + m.data.claim, target: where.id, minutes: 8, peerId: party.id,
        describe: (m.data.asked[actor.id] === side ? party.name + ' has asked you to stand with them. ' : '') + 'Go and tell ' + party.name + ' that you take ' + their(party) + ' part against ' + rival.name + ' in their dispute over ' + m.data.claim
          + ', to be counted when the village hears it this evening',
        score: 26 + 0.3 * warmthOf(actor, party.id) + (m.data.asked[actor.id] === side ? 14 : 0), reason: first(party) + ' has the right of it.' };
    }).filter(Boolean);
  },
  finish(actor, m, action, state, emit) {
    const side = action.response === 'for-a' ? 'a' : action.response === 'for-b' ? 'b' : null;
    if (!side || m.data.sides[actor.id]) return;
    const party = partyOf(state, m, side), rival = partyOf(state, m, side === 'a' ? 'b' : 'a');
    if (!party || !rival) return;
    m.data.sides[actor.id] = side;
    bond(state, party, actor, 7, { earned: true, text: actor.name + ' took my part over ' + m.data.claim + '.', back: 2 });
    trust(state, party, actor, 2);
    bond(state, rival, actor, -4, { back: 0, text: actor.name + ' took ' + party.name + '’s part against me over ' + m.data.claim + '.' });
    const n = Object.values(m.data.sides).filter(s => s === side).length;
    told(state, emit, { text: actor.name + ' has taken ' + party.name + '’s part against ' + rival.name + ' over ' + m.data.claim + (n > 1 ? ', which makes ' + count(n).toLowerCase() + ' for ' + first(party) + '.' : '.'), ids: [actor.id, party.id, rival.id], kind: 'dispute',
      notable: 4, thread: m.id, cap: 'dispute:side', most: 3 });
  },
  tick(m, state, emit) {
    const { world } = state, minute = world.minute, a = byId(state, m.owner), b = byId(state, m.other);
    if (!a || !b) return closeMatter(world, m);
    if (minute === m.data.at - 40) nudge(state, [a.id, b.id]);
    for (const p of [a, b]) if (at(p, m)) m.data.came[p.id] ??= minute;
    if (minute < m.data.at + 35) return;
    const voices = side => Object.entries(m.data.sides).filter(([, s]) => s === side).map(([id]) => byId(state, id)).filter(Boolean);
    const forA = voices('a'), forB = voices('b'), hereA = !!m.data.came[a.id], hereB = !!m.data.came[b.id];
    const named = (who, n = 3) => list(who.slice(0, n).map(p => p.name)) + (who.length > n ? ' and ' + count(who.length - n).toLowerCase() + ' more' : '');
    const ids = [a.id, b.id, ...forA.map(p => p.id), ...forB.map(p => p.id)];
    if (!hereA && !hereB) {
      told(state, emit, { text: 'The village was to hear ' + a.name + ' and ' + b.name + ' over ' + m.data.claim + ' on the green, and neither came to speak. It stands where it stood.', ids, kind: 'dispute', tone: 'sour', notable: 4, thread: m.id });
      return closeMatter(world, m);
    }
    // A claimant who does not come to speak loses two voices by it.
    const nA = forA.length + (hereA ? 0 : -2), nB = forB.length + (hereB ? 0 : -2);
    if (nA === nB) {
      for (const p of [a, b]) feel(p, 'sore', minute, 16, 'the village splitting ' + m.data.claim + ' down the middle');
      told(state, emit, { text: a.name + ' and ' + b.name + ' put their claims to ' + m.data.claim + ' on the green' + (forA.length ? ', with ' + named(forA) + ' for ' + first(a) + ' and ' + named(forB) + ' for ' + first(b) : ', and nobody would take either part')
        + '. It is to be shared between them, and neither is pleased.', ids, kind: 'dispute', notable: 6, thread: m.id, importance: 8, site: m.data.place });
      talk(world, a.name + ' and ' + b.name + ' must share ' + m.data.claim, [a.id, b.id], 2);
      return closeMatter(world, m);
    }
    const [w, l, forW, forL, away] = nA > nB ? [a, b, forA, forB, !hereB] : [b, a, forB, forA, !hereA];
    feel(w, 'proud', minute, 24, 'the village finding for me over ' + m.data.claim);
    feel(l, 'sore', minute, 36, 'the village finding for ' + first(w) + ' over ' + m.data.claim, w);
    bond(state, l, w, -6, { back: -1, text: 'The village gave ' + w.name + ' ' + m.data.claim + '.' });
    const after = away ? first(l) + ' did not come to speak, and it told against ' + them(l) + '.'
      : vary(world, 'verdict', [first(l) + ' says the green was packed with ' + first(w) + '’s friends.', first(l) + ' walked off before the last voice had spoken.', first(l) + ' took it with a nod and has not been seen at the well since.',
        first(l) + ' has said ' + they(l) + ' will remember who spoke.']);
    told(state, emit, { text: 'The village found for ' + w.name + ' against ' + l.name + ' over ' + m.data.claim + (forW.length ? ': ' + named(forW) + ' stood with ' + first(w) + (forL.length ? ', and ' + named(forL) + ' with ' + first(l) : ', and nobody with ' + first(l)) : '') + '. ' + after,
      ids, kind: 'dispute', notable: 7, thread: m.id, importance: 9, site: m.data.place });
    talk(world, 'the village gave ' + w.name + ' ' + m.data.claim + ' over ' + l.name, [w.id, l.id], 3);
    closeMatter(world, m);
  },
});
registerIncident('dispute', { every: 5, weight: (state, x) => x.h >= 6 && x.h <= 11 && place(state.map, 'green') && !matters(state.world, 'dispute').length && state.actors.length >= 8 ? 7 : 0, begin(state, emit) {
  const { world } = state, h = book(world), able = up(state).filter(p => world.cottages?.[p.home]);
  const a = pick(world, able), b = a && pick(world, able.filter(p => p !== a && p.home !== a.home && p.spouse !== a.id));
  if (!b) return false;
  const used = h.claims ??= [], free = CLAIMS.filter(c => !used.includes(c)), claim = pick(world, free.length ? free : CLAIMS);
  used.push(claim);
  if (used.length > 5) used.shift();
  const dawn = Math.floor(world.minute / DAY) * DAY, when = dawn + 17 * 60 + 30;
  // Each asks the two neighbours they are closest to, the other claimant's household apart.
  const asked = {};
  for (const [p, q, side] of [[a, b, 'a'], [b, a, 'b']]) for (const f of warmest(state, p, 3, 15).filter(f => f !== q && f.home !== q.home && !asked[f.id]).slice(0, 2)) asked[f.id] = side;
  const m = openMatter(state, 'dispute', { owner: a, other: b, hours: (when + 120 - world.minute) / 60, data: { claim, place: 'green', at: when, came: {}, sides: {}, asked, open: state.actors.filter(p => p !== a && p !== b).map(p => p.id) } });
  nudge(state, Object.keys(asked));
  for (const [p, q] of [[a, b], [b, a]]) feel(p, 'worried', world.minute, 10, first(q) + ' laying claim to ' + claim, q);
  told(state, emit, { text: a.name + ' and ' + b.name + ' both lay claim to ' + claim + ', and neither will give way. It is to be heard on the green this evening, and the village will say whose it is.', ids: [a.id, b.id], kind: 'dispute', tone: 'sour', notable: 6,
    thread: m.id, importance: 8 });
  talk(world, a.name + ' and ' + b.name + ' both claim ' + claim, [a.id, b.id], 3);
} });

// ---------------------------------------------------------------- where somebody goes of an evening

// One resident is seen going off alone at dusk and will not say why. A neighbour may follow, or the
// one with the secret may tell a friend. {w} is whose secret it is and {x} who learns it.
const SECRETS = [
  { where: 'wood', mean: 'There is a vixen with a broken leg laid up in a hollow oak in the coppice. I mean to take her scraps at dusk and tell nobody', go: 'Taking scraps up to the vixen in the coppice',
    why: 'Go up to the coppice with a covered basket and feed the lame vixen in the hollow oak, which nobody knows about', truth: 'feeding a vixen with a broken leg, laid up in a hollow oak',
    after: '{w} made {x} swear to say nothing to anyone who keeps hens.' },
  { where: 'barn', mean: 'I mean to learn the harvest dance before anyone sees me try it, alone in the barn after supper', go: 'Practising the dance alone in the barn',
    why: 'Go to the barn at dusk and practise the harvest dance alone, which nobody knows about', truth: 'dancing alone between the hay bays, counting the steps aloud',
    after: '{w} says it is for the harvest supper, and that {x} is to forget what was seen.' },
  { where: 'fishing', mean: 'I have an old psalter and mean to teach myself my letters from it, a line a night, down on the fishing bank where nobody will hear', go: 'Taking the psalter down to the fishing bank',
    why: 'Go down to the fishing bank at dusk with the old psalter and learn another line of letters, which nobody knows about', truth: 'learning letters out of an old psalter and saying them over to the river',
    after: '{w} read {x} a line of the first psalm to prove it.' },
  { where: 'orchard', mean: 'My grandfather swore he buried a pot of pennies behind the orchard wall in the year of the great frost. I mean to dig for it by lantern and tell nobody', go: 'Digging behind the orchard wall by lantern',
    why: 'Go to the orchard at dusk and dig behind the wall for the pot of pennies your grandfather said he buried, which nobody knows about', truth: 'digging behind the wall for a pot of pennies a grandfather swore he buried there in the year of the great frost',
    after: 'Nothing has come up yet but a horseshoe and a great many roots.' },
  { where: 'pasture', mean: 'I mean to build a dry-stone seat on the far side of the pasture, facing the fell, a few stones each evening, and say nothing until it is done', go: 'Carrying stones out to the seat in the pasture',
    why: 'Carry stones out to the far side of the pasture at dusk and build a little more of the dry-stone seat, which nobody knows about', truth: 'building a dry-stone seat facing the fell',
    after: '{w} will not say whom it is for.' },
];
function revealSecret(state, m, actor, other, telling, emit, traceId) {
  const owner = telling ? actor : other, spec = SECRETS[m.data.which];
  const text = telling ? actor.name + ' told ' + other.name + ' about the evening spent ' + spec.truth + '.'
    : actor.name + ' found ' + owner.name + ' ' + spec.truth + ' at dusk.';
  const after = spec.after.replaceAll('{w}', first(owner)).replaceAll('{x}', first(telling ? other : actor));
  bond(state, actor, other, telling ? 5 : 2, { earned: true, text });
  const details = telling ? { toldBy: actor.id, learnedBy: other.id } : {};
  if (traceId != null) details.actionTraceId = traceId;
  told(state, emit, { text: text + ' ' + after, ids: [actor.id, other.id], kind: 'secret', notable: 6,
    thread: m.id, site: actor.action.target, details });
  closeMatter(state.world, m);
}
defineMatter('secret', {
  says(actor, m) {
    const spec = SECRETS[m.data.which];
    if (actor.id === m.owner) return m.data.visits ? 'I have spent time ' + spec.truth + '.' : spec.mean + '.';
    if (open(m, actor)) return 'I know ' + m.ownerName + ' spent an evening at ' + m.data.placeName + '. I wonder why.';
  },
  choices(actor, m, state) {
    const { world } = state, evening = hour(world.minute) >= 17.5 && hour(world.minute) <= 21;
    const spec = SECRETS[m.data.which], site = place(state.map, m.data.place);
    if (!site) return [];
    if (actor.id === m.owner) {
      const options = [];
      if (evening && m.data.lastDay !== Math.floor(world.minute / DAY)) options.push({
        key: 'practice', label: spec.go, target: site.id, minutes: 55,
        describe: m.data.visits ? 'Spend another quiet evening ' + spec.truth : spec.why, score: 40, reason: 'I want a little time for this.' });
      const friend = m.data.visits && warmest(state, actor, 1, 35)[0], where = friend && whereabouts(state, friend);
      if (where) options.push({ key: 'tell', label: 'Confiding in ' + friend.name, target: where.id, minutes: 12, peerId: friend.id,
        describe: 'Tell ' + friend.name + ' about the time you spent ' + spec.truth,
        score: 34, reason: 'I would like to tell a friend.' });
      return options;
    }
    if (!evening || !open(m, actor) || m.data.went.includes(actor.id)) return [];
    return [{ key: 'follow', label: 'Keeping watch at ' + site.name, target: site.id, minutes: 20,
      describe: 'Watch for ' + m.ownerName + ' at ' + site.name + ' and see what brings them there',
      score: 36, reason: 'I am curious about what I heard or saw.' }];
  },
  tick(m, state, emit) {
    if (hour(state.world.minute) === 17.5) nudge(state, [m.owner, ...m.data.open]);
    const owner = byId(state, m.owner);
    if (!owner || !at(owner, m) || owner.action.response !== 'practice') return;
    const watcher = state.actors.find(p => at(p, m) && p.action.response === 'follow' && together(p, owner));
    if (watcher) revealSecret(state, m, watcher, owner, false, emit, watcher.action.decisionTraceId);
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, owner = byId(state, m.owner), spec = SECRETS[m.data.which];
    if (!owner) return closeMatter(world, m);
    if (action.response === 'practice') {
      m.data.lastDay = Math.floor(world.minute / DAY);
      m.data.visits = (m.data.visits || 0) + 1;
      const witness = state.actors.find(p => p !== owner && together(owner, p) && !m.data.open.includes(p.id));
      told(state, emit, { text: owner.name + ' spent the evening ' + spec.truth + '.', ids: [owner.id],
        kind: 'secret', notable: 2, thread: m.id, site: action.target });
      if (witness) {
        m.data.open.push(witness.id);
        const how = owner.name + ' spent part of the evening at ' + m.data.placeName;
        told(state, emit, { text: witness.name + ' saw ' + owner.name + ' at ' + m.data.placeName + ' that evening.',
          ids: [witness.id], kind: 'secret', notable: 3, thread: m.id, site: action.target });
        talk(world, how, [owner.id], 2, { heard: [witness.id, owner.id], secret: m.id });
        nudge(state, [witness.id]);
      }
      return;
    }
    const telling = action.response === 'tell', other = telling ? byId(state, action.peerId) : owner;
    if (!telling) m.data.went.push(actor.id);
    if (!other || (!telling && !(together(actor, other) && owner.action.matterId === m.id && owner.action.response === 'practice' && owner.action.phase === 'working'))) {
      if (!telling) told(state, emit, { text: actor.name + ' watched at ' + m.data.placeName + ' and saw nothing of the private outing.',
        ids: [actor.id], kind: 'secret', notable: 2, thread: m.id, site: action.target });
      return;
    }
    revealSecret(state, m, actor, other, telling, emit);
  },
});
registerIncident('secret', { every: 5, weight: (state, x) => x.h >= 7 && x.h <= 16 && !matters(state.world, 'secret').length ? 7 : 0, begin(state) {
  const { world, map } = state, h = book(world);
  const options = SECRETS.map((spec, i) => [i, placesOf(map, spec.where)[0]]).filter(([i, site]) => site && i !== h.lastSecret);
  const owner = pick(world, up(state));
  if (!options.length || !owner) return false;
  const [which, site] = pick(world, options);
  h.lastSecret = which;
  openMatter(state, 'secret', { owner, hours: 70, data: { which, place: site.id, placeName: site.name, visits: 0, went: [], open: [] } });
} });

// ---------------------------------------------------------------- a strayed beast

// A strange animal walks in. Whoever takes it in has it until its owner comes, who may be grateful or not.
const STRAYS = [['A grey pony with a broken halter', 'pony', 'eating the hall’s cabbages', ['Dumpling', 'Greycoat', 'Thistle']], ['A nanny goat with a bell on her neck', 'goat', 'standing on the well-head eating the rope', ['Bellwether', 'Madam', 'Nan']],
  ['A gander with one white wing', 'gander', 'holding the lane against all comers', ['Bishop', 'Reeve', 'Old Hissing']], ['A spotted pig with a notched ear', 'pig', 'rooting up the green', ['Blossom', 'Notch', 'Sir Hog']]];
const REWARDS = ['a paper of pins', 'a twist of pepper', 'a whetstone from the Thornwick quarry', 'a length of red ribbon', 'a horn spoon'];
defineMatter('stray', {
  says: (actor, m) => m.stage === 'loose' && open(m, actor) ? 'A strayed ' + m.data.beast + ' is loose in the village, ' + m.data.doing + ', and nobody knows whose it is.'
    : m.stage === 'kept' && m.owner === actor.id ? 'I am keeping the strayed ' + m.data.beast + ', ' + m.data.name + ', until somebody comes for it.' : null,
  choices(actor, m, state) {
    if (m.stage !== 'loose' || !open(m, actor) || !state.world.cottages?.[actor.home]) return [];
    return [{ key: 'take', label: 'Taking in the strayed ' + m.data.beast, target: m.data.place, minutes: 20,
      describe: 'Catch the strayed ' + m.data.beast + ' that is ' + m.data.doing + ', tether it behind your cottage and feed it until its owner is found', score: 40 + (has(actor, 'generous') ? 12 : 0) + (has(actor, 'steadfast') ? 6 : 0), reason: 'Somebody will be missing it.' }];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state;
    if (m.stage !== 'loose') return;
    const kids = children(state).filter(c => c.parents.includes(actor.id));
    m.stage = 'kept'; m.owner = actor.id; m.ownerName = actor.name;
    m.data.name = pick(world, m.data.names);
    // The owner comes on the second or third day, in daylight.
    m.data.comesAt = Math.floor(world.minute / DAY) * DAY + DAY * (1 + Math.floor(roll(world) * 2)) + 540 + Math.floor(roll(world) * 420);
    m.due = m.data.comesAt + 60;
    feel(actor, 'content', world.minute, 20, 'having the strayed ' + m.data.beast + ' to look after');
    told(state, emit, { text: actor.name + ' caught the strayed ' + m.data.beast + ' with a crust and a halter of plaited straw, and has it tethered behind the cottage. ' + (kids.length ? kids[0].name + ' has named it ' : first(actor) + ' calls it ') + m.data.name + '.',
      ids: [actor.id], kind: 'stray', tone: 'warm', notable: 5, thread: m.id, site: actor.home });
    talk(world, actor.name + ' has taken in the strayed ' + m.data.beast, [actor.id], 2);
  },
  tick(m, state, emit) {
    const { world } = state, keeper = m.stage === 'kept' && byId(state, m.owner);
    if (m.stage !== 'kept' || world.minute !== m.data.comesAt) return;
    if (!keeper) return closeMatter(world, m);
    const end = chance(world, 0.62) ? 'thanks' : chance(world, 0.65) ? 'blame' : 'gone', from = pick(world, ['Thornwick', 'Ashby', 'Stowe Ferry']);
    if (end === 'thanks') {
      const reward = pick(world, REWARDS);
      keeper.keepsakes ??= [];
      keeper.keepsakes.push({ name: reward, since: world.minute, note: 'left by the owner of ' + m.data.name + ', the ' + m.data.beast + ' I took in' });
      feel(keeper, 'proud', world.minute, 20, 'the thanks I had for keeping the strayed ' + m.data.beast);
      told(state, emit, { text: 'A chapman from ' + from + ' came looking for his ' + m.data.beast + ' and found it fed and brushed behind ' + keeper.name + '’s cottage. He left ' + first(keeper) + ' ' + reward + ' and his thanks, and ' + m.data.name + ' went off down the road looking back.',
        ids: [keeper.id], kind: 'stray', tone: 'warm', notable: 6, thread: m.id, importance: 8 });
    } else if (end === 'blame') {
      feel(keeper, 'sore', world.minute, 24, 'being all but called a thief over the strayed ' + m.data.beast);
      told(state, emit, { text: 'A farmer from ' + from + ' came for his ' + m.data.beast + ' and all but called ' + keeper.name + ' a thief before the neighbours put him right. He led ' + m.data.name + ' away without a word of thanks.',
        ids: [keeper.id], kind: 'stray', tone: 'sour', notable: 6, thread: m.id, importance: 8 });
      talk(world, keeper.name + ' was all but called a thief for keeping a strayed ' + m.data.beast, [keeper.id], 3);
    } else {
      feel(keeper, 'low', world.minute, 16, m.data.name + ' slipping the tether and going');
      told(state, emit, { text: m.data.name + ', the strayed ' + m.data.beast + ', slipped the tether behind ' + keeper.name + '’s cottage in the night and was gone by morning, halter and all.', ids: [keeper.id], kind: 'stray', tone: 'sour', notable: 5, thread: m.id });
    }
    closeMatter(world, m);
  },
  lapse(m, state, emit) {
    if (m.stage === 'loose') told(state, emit, { type: 'village', text: 'The strayed ' + m.data.beast + ' had its fill and wandered off down the Ashby road at dusk. Nobody had taken it in.', kind: 'stray', notable: 4, thread: m.id });
  },
});
registerIncident('stray', { every: 7, weight: (state, x) => x.h >= 7 && x.h <= 14 && place(state.map, 'green') && !matters(state.world, 'stray').length ? 5 : 0, begin(state, emit) {
  const { world } = state, h = book(world), options = STRAYS.map((s, i) => [s, i]).filter(([, i]) => i !== h.lastStray);
  const [[what, beast, doing, names], i] = pick(world, options);
  h.lastStray = i;
  const m = openMatter(state, 'stray', { owner: null, hours: (19 - x_hour(world.minute)), stage: 'loose', data: { beast, doing, names, place: 'green', open: up(state).filter(p => world.cottages?.[p.home]).map(p => p.id) }, nudge: false });
  nudge(state, m.data.open);
  told(state, emit, { type: 'village', text: what + ' walked into Dalecrest this morning and is ' + doing + '. Nobody knows whose it is.', kind: 'stray', notable: 6, thread: m.id, site: 'green', importance: 7 });
} });
const x_hour = minute => Math.min(18, hour(minute));

// ---------------------------------------------------------------- a newcomer nobody has called on

const BROUGHT = ['a new loaf', 'a crock of dripping', 'a bundle of kindling', 'a dish of stewed apples', 'a pot of honey', 'a jug of small ale'];
defineMatter('newcomer', {
  says: (actor, m) => open(m, actor) && !m.data.called.includes(actor.id) ? m.data.name + ' is new to Dalecrest and knows nobody here.' + (m.data.called.length ? '' : ' Nobody has called on them yet.') : null,
  choices(actor, m, state) {
    const h = hour(state.world.minute), other = byId(state, m.data.id), where = other && whereabouts(state, other);
    if (!open(m, actor) || m.data.called.includes(actor.id) || !where || h < 8 || h > 20) return [];
    return [{ key: 'call', label: 'Calling on ' + other.name + ' with a welcome', target: where.id, minutes: 12, peerId: other.id,
      describe: 'Go and make yourself known to ' + other.name + ', who came to Dalecrest ' + (state.world.minute - m.since < DAY ? 'today' : 'lately') + ' and knows nobody, and take something by way of welcome',
      score: 34 + (has(actor, 'generous') ? 12 : 0) + (has(actor, 'gregarious') ? 8 : 0), reason: 'A newcomer should not sit alone.' }];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, other = byId(state, m.data.id);
    if (!other) return closeMatter(world, m);
    const firstCaller = !m.data.called.length, gift = vary(world, 'brought', BROUGHT);
    m.data.called.push(actor.id);
    bond(state, other, actor, firstCaller ? 10 : 6, { earned: true, text: actor.name + ' came to welcome me when I knew nobody here.', back: 3 });
    other.needs.loneliness = Math.max(0, other.needs.loneliness - 25);
    if (firstCaller) { feel(other, 'grateful', world.minute, 24, first(actor) + ' being the first to call on me here', actor); owe(state, other, actor, 'the welcome when I first came'); }
    told(state, emit, { text: firstCaller ? actor.name + ' was the first to call on ' + other.name + ', new to Dalecrest, and brought ' + gift + '.' : actor.name + ' called on ' + other.name + ' too, with ' + gift + '.',
      ids: [actor.id, other.id], kind: 'newcomer', tone: 'warm', notable: firstCaller ? 5 : 2, thread: m.id });
    if (m.data.called.length >= 3) closeMatter(world, m);
  },
  lapse(m, state, emit) {
    const other = byId(state, m.data.id);
    if (!other || m.data.called.length) return;
    feel(other, 'low', state.world.minute, 30, 'nobody calling on me since I came here');
    told(state, emit, { text: other.name + ' has been two days in Dalecrest and nobody has yet knocked at ' + their(other) + ' door.', ids: [other.id], kind: 'newcomer', tone: 'sour', notable: 5, thread: m.id });
  },
});

// ---------------------------------------------------------------- a cottage without breakfast

// A neighbour with bread to spare may take a loaf round. The loaf leaves their own larder.
function spare(world, actor) {
  const home = world.cottages?.[actor.home];
  return home?.larder >= 3 && home.larder > breakfastLoaves(home, world.minute);
}
const restocked = (world, home) => home?.hungry && !breakfastStillShort(home, world.minute);
defineMatter('hungry', {
  says: (actor, m, world) => open(m, actor) && spare(world, actor) && !restocked(world, world.cottages[m.data.home]) ? 'The children at ' + m.data.whose + ' cottage went without breakfast this morning. There is bread to spare in my larder.' : null,
  choices(actor, m, state) {
    if (!open(m, actor) || !spare(state.world, actor) || hour(state.world.minute) > 20 ||
        restocked(state.world, state.world.cottages[m.data.home])) return [];
    return [{ key: 'loaf', label: 'Taking a loaf round to ' + m.data.whose + ' cottage', target: m.data.home, minutes: 10,
      describe: 'Take a loaf from your own larder round to ' + m.data.whose + ' cottage, where the children went without breakfast this morning', score: 46 + (has(actor, 'generous') ? 16 : 0), reason: 'Children should not go hungry while I have bread.' }];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, from = world.cottages?.[actor.home], to = world.cottages?.[m.data.home];
    if (!to || restocked(world, to)) return closeMatter(world, m);
    if (!spare(world, actor)) return;
    from.larder--; to.larder = (to.larder || 0) + 1;
    const parents = state.actors.filter(p => p.home === m.data.home);
    for (const p of parents) { bond(state, p, actor, 9, { earned: true, text: actor.name + ' brought a loaf when our larder was empty.', back: 3 }); feel(p, 'grateful', world.minute, 24, first(actor) + ' bringing a loaf for the children', actor); }
    if (parents[0]) owe(state, parents[0], actor, 'the loaf brought round when the larder was empty');
    told(state, emit, { text: actor.name + ' took a loaf from ' + their(actor) + ' own larder round to ' + m.data.whose + ' cottage, where the children had gone without breakfast.', ids: [actor.id, ...parents.map(p => p.id)], kind: 'hungry', tone: 'warm',
      notable: 5, thread: m.id, site: m.data.home, importance: 8 });
    closeMatter(world, m);
  },
});

// What the village's own record sets going.
onEvents((state, events) => {
  const { world } = state;
  for (const e of events) {
    if (e.type === 'arrival' && world.minute > DAY && state.actors.length >= 6) {
      const comer = byId(state, e.actorIds?.[0]);
      if (!comer || matters(world, 'newcomer').some(m => m.data.id === comer.id)) continue;
      const m = openMatter(state, 'newcomer', { owner: null, hours: 46, data: { id: comer.id, name: comer.name, called: [], open: state.actors.filter(p => p !== comer && p.home !== comer.home).map(p => p.id) }, nudge: false });
      nudge(state, m.data.open);
    }
    const home = e.type === 'village' && e.outcome?.hungry && e.place?.id;
    if (home && !matters(world, 'hungry').some(m => m.data.home === home)) {
      const parents = state.actors.filter(p => p.home === home);
      if (!parents.length) continue;
      const m = openMatter(state, 'hungry', { owner: null, hours: 12, data: { home, whose: parents.map(first).join(' and ') + '’s', open: state.actors.filter(p => p.home !== home).map(p => p.id) }, nudge: false });
      nudge(state, m.data.open.filter(id => spare(world, byId(state, id))));
    }
  }
});
