// What residents do for its own sake. Before this, an hour not spent on work, food or sleep was a walk
// on the green or a visit. Here each resident has a few pastimes that suit them (Hugh fishes and
// whittles; Elena shoots at the butts), offered when the hour, season and weather allow. A sitting has
// an outcome the engine decides: a fish, a finished spoon, a tune that finally comes right. Things made
// can be given away, and some pastimes build over many sittings. See happenings.mjs for shared rules.
import { roll, chance, pick, draw, first, has, bond, trust, feel, feels, unfeel, talk, told, tally, keep, vary, prepareGift, closeMatter, defineMatter, matterBetween,
  byId, quirk, book, relieve, whereabouts } from './happenings.mjs';
import { warmthOf } from './bonds.mjs';
import { daylight, weatherAt } from './seasons.mjs';
import { lowMorale, lowStamina, wellbeingOf } from './wellbeing.mjs';
import { place, placesOf, route, walkingSpeed } from './roads.mjs';
import { enjoysFishing } from './foraging.mjs';
import { canExplore, extraInterests, interestMenu, interestNotes, interestProfile, introduce, localInterest, recordSitting } from './interests.mjs';
import { dateOf } from './calendar.mjs';
import { restDay } from './workday.mjs';
import { settledVisitor, shareCustom } from './customs.mjs';
import { atBuilding } from './hall.mjs';
import { breakfastStillShort } from './households.mjs';
import { pastimesFor, nextSteps, progress, recordSkill, skillsOn } from './skills.mjs';
import { completedWalk, explorationWalk, finishWalk } from './exploration.mjs';
import { agencyLevel } from './agency-mode.mjs';
import { notePlace } from './pursuits.mjs';
import { goalKey } from './goals.mjs';
import { MAKES, plannedWork, validSitting, craftProgress, craftDelivery, given, pauseDelivery } from './craft-projects.mjs';

const DAY = 1440;
const near = (a, b, reach = 5) => Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) <= reach;
const kindAt = (state, kind) => placesOf(state.map, kind)[0]?.id ?? null;
const home = actor => actor.home;
const others = (state, actor, reach = 6) => state.actors.filter(a => a !== actor && a.action.phase === 'working' && a.action.kind !== 'rest' && near(a, actor, reach));
// A worker at the nearby oven cannot join the chorus through a wall.
function atBench(state, actor) {
  const inn = place(state.map, actor.action.target);
  if (inn?.kind !== 'alehouse' || inn.stage !== 2) return [];
  return others(state, actor).filter(a => atBuilding(a, inn) &&
    (settledVisitor(a) || a.action.job === 'hostAlehouse' || a.action.kind === 'matter'));
}
const say = (state, emit, actor, text, notable = 2, extra = {}) => told(state, emit, { text, ids: [actor.id], kind: 'pastime', notable, cap: 'pastime:' + actor.action.pastime, ...extra });
const mine = actor => actor.pastimes ??= { n: {}, work: {}, best: {} };

const TALES = ['Havelok the Dane', 'the fox and the cheeses', 'how the Devil built the mill bridge in a night', 'the green knight who kept his head under his arm', 'the three dead kings'];
const TUNES = ['“The Cuckoo’s Nest”', '“Sumer Is Icumen In”', '“The Miller’s Daughter”'];


// where returns the place a resident would do it, or null if they cannot now. suits are the traits it
// appeals to. fair means it wants dry weather. Each done() tells what came of one sitting.
export const PASTIMES = {
  explore: { label: 'Exploration', doing: 'exploration', done: finishWalk },
  angle: { label: 'Fishing for the pleasure of it', doing: 'fishing for pleasure', where: s => kindAt(s, 'fishing'), hours: [6, 19], fair: true, minutes: 55, suits: ['reserved', 'steadfast'],
    done(actor, state, emit) {
      const { world } = state, p = mine(actor), end = draw(world, [[38, 'none'], [30, 'small'], [18, 'good'], [11, 'lost'], [3, 'grim']]);
      const bank = place(state.map, actor.action.target)?.name.toLowerCase() || 'bank';
      if (end === 'none') return say(state, emit, actor, actor.name + ' fished the ' + bank + ' for an hour and caught nothing, and did not much mind.');
      if (end === 'lost') return say(state, emit, actor, actor.name + ' hooked something heavy at the ' + bank + ' and lost it at the reeds. ' + first(actor) + ' says it was the big pike.');
      if (end === 'grim' && !book(world).grim) {
        book(world).grim = actor.id;
        keep(actor, 'the jaw of the great pike', world.minute, 'the old pike of the mill pool, landed after years of trying by half the village');
        feel(actor, 'proud', world.minute, 48, 'landing the great pike of the mill pool');
        talk(world, actor.name + ' landed the great pike of the mill pool', [actor.id], 3);
        return say(state, emit, actor, actor.name + ' landed the great pike of the mill pool, the one half the village has hooked and lost. It was as long as a child of six.', 7, { tone: 'warm', importance: 9 });
      }
      const fish = end === 'small' ? pick(world, ['a brace of dace', 'three gudgeon', 'a small roach']) : pick(world, ['a fine perch', 'a bream as broad as a platter', 'a fat chub']);
      const n = p.n.caught = (p.n.caught || 0) + 1;
      say(state, emit, actor, actor.name + ' fished the ' + bank + ' and caught ' + fish + (end === 'small' ? ', hardly a mouthful, and put the catch back.' : ', and showed it at three doors on the way home.'), 2, { tone: 'warm' });
    } },
  whittle: { label: 'Whittling by the fire', doing: 'whittling', where: (s, a) => home(a), hours: [6, 21.5], minutes: 45, indoors: true, suits: ['meticulous', 'reserved'], done: (a, s, e) => make(a, s, e, 'whittle', 'whittling') },
  stitch: { label: 'Working at a piece of needlework', doing: 'needlework', where: (s, a) => home(a), hours: [6, 21.5], minutes: 45, indoors: true, suits: ['meticulous', 'generous'], done: (a, s, e) => make(a, s, e, 'stitch', 'stitching') },
  pipe: { label: 'Practising the pipe', doing: 'playing the pipe', where: (s, a) => home(a), hours: [7, 21], minutes: 35, indoors: true, suits: ['gregarious', 'restless'],
    practice(actor, state, emit, prior, milestones) {
      const { world } = state, n = mine(actor).n.pipe = prior.counts.practice + 1;
      if (milestones.some(node => node.achievement)) return;
      const neighbour = !prior.level && chance(world, 0.3) && pick(world, state.actors.filter(a => a.home !== actor.home && a.action.target === a.home && a.action.phase !== 'travelling' && near(actor, a, 8)));
      if (n === 1) {
        const pipers = book(world).pipers = (book(world).pipers || 0) + 1;
        return say(state, emit, actor, pipers === 1 ? actor.name + ' has taken up the pipe. The first hour of it was heard three doors down.' : actor.name + ' has got a pipe too, which makes ' + ['two', 'three', 'four', 'five', 'six'][Math.min(pipers, 6) - 2] + ' in Dalecrest, and no two of them in the same key.', pipers <= 2 ? 3 : 2);
      }
      if (neighbour) {
        bond(state, neighbour, actor, -1.5, { back: 0 });
        return told(state, emit, { text: actor.name + ' practised the pipe at home. ' + neighbour.name + ', within hearing, shut the door on it.', ids: [actor.id, neighbour.id], kind: 'pastime', tone: 'sour', notable: 2 });
      }
      say(state, emit, actor, actor.name + ' practised the pipe at home' + (prior.level ? ', and it is beginning to sound like music.' : '.'));
    } },
  butts: { label: 'Shooting at the butts on the green', doing: 'shooting at the butts', where: s => place(s.map, 'green') ? 'green' : null, hours: [7, 18.5], fair: true, minutes: 40, suits: ['restless', 'steadfast'],
    done(actor, state, emit) {
      const { world } = state, p = mine(actor), n = p.n.butts = (p.n.butts || 0) + 1, h = book(world);
      const hits = Math.max(0, Math.min(12, Math.round(2 + 6 * quirk(actor, 'butts') + Math.min(3, n / 4) + (roll(world) - 0.5) * 5)));
      const record = h.butts ?? { hits: 0 };
      if (hits > record.hits) {
        const was = record.id && record.id !== actor.id ? byId(state, record.id) : null;
        h.butts = { hits, id: actor.id, name: actor.name };
        feel(actor, 'proud', world.minute, 12, 'the best score at the butts');
        if (was) feel(was, 'envious', world.minute, 12, first(actor) + ' beating my score at the butts', actor);
        return say(state, emit, actor, actor.name + ' put ' + hits + ' arrows of twelve in the clout at the butts, the best in the village' + (was ? ', beating ' + was.name + '’s ' + record.hits + '.' : '.'), was ? 4 : 2, { tone: 'warm' });
      }
      if (hits > (p.best.butts || 0)) { p.best.butts = hits; return say(state, emit, actor, actor.name + ' put ' + hits + ' arrows of twelve in the clout at the butts, a best of ' + (actor.sex === 'f' ? 'her' : actor.sex === 'm' ? 'his' : 'their') + ' own.'); }
      say(state, emit, actor, actor.name + ' shot at the butts on the green and put ' + hits + ' of twelve in the clout.');
    } },
  ramble: { label: 'Walking out along the wood’s edge', doing: 'walking the wood’s edge', where: s => kindAt(s, 'wood'), hours: [6, 18.5], fair: true, minutes: 60, suits: ['restless', 'reserved'],
    done(actor, state, emit) {
      const { world } = state, month = dateOf(world.minute).month;
      const sight = Object.values(book(world).matters).find(m => m.kind === 'sight' && m.data.place === actor.action.target && !m.data.went.includes(actor.id));
      if (sight && chance(world, 0.4)) {
        sight.data.went.push(actor.id); sight.data.seen.push(actor.id);
        feel(actor, 'cheerful', world.minute, 10, 'coming on the white hart while out walking');
        talk(world, actor.name + ' came on the white hart while out walking', [actor.id], 2);
        return say(state, emit, actor, actor.name + ', out walking the wood’s edge, came on the white hart not thirty paces off. It looked at ' + first(actor) + ' a long moment before it went.', 5, { tone: 'warm', thread: sight.id });
      }
      const end = draw(world, [[34, 'plain'], [month >= 8 && month <= 10 ? 20 : 0, 'berries'], [month >= 9 && month <= 11 ? 16 : 0, 'mushrooms'], [10, 'hare'], [6, 'stone'], [8, 'smoke'], [8, 'lost']]);
      if (end === 'berries') { actor.needs.hunger = Math.max(0, actor.needs.hunger - 8); return say(state, emit, actor, actor.name + ' walked the wood’s edge and came back with purple fingers from the brambles.'); }
      if (end === 'mushrooms') { actor.needs.hunger = Math.max(0, actor.needs.hunger - 10); return say(state, emit, actor, actor.name + ' walked the wood’s edge and came back with a hatful of mushrooms, and fried them for supper.'); }
      if (end === 'hare') return say(state, emit, actor, actor.name + ' walked the wood’s edge and put up a hare, which ran rings round ' + first(actor) + ' and sat down to watch.');
      if (end === 'stone') return say(state, emit, actor, actor.name + ' found the old boundary stone at the wood’s edge fallen on its face and set it upright again.', 2, { tone: 'warm' });
      if (end === 'smoke') return say(state, emit, actor, actor.name + ' walked up to the wood’s edge and stood a while watching the smoke of Dalecrest from above.');
      if (end === 'lost') { actor.needs.fatigue = Math.min(100, actor.needs.fatigue + 8); return say(state, emit, actor, actor.name + ' took a new path home through the coppice, lost it, and came out of the brambles an hour late and scratched to the elbows.', 2, { tone: 'sour' }); }
      say(state, emit, actor, actor.name + ' walked out along the wood’s edge and back.', 1);
    } },
  birds: { label: 'Watching the river', doing: 'watching the river', where: s => kindAt(s, 'fishing'), hours: [5.5, 19], minutes: 40, suits: ['reserved', 'meticulous'],
    done(actor, state, emit) {
      const seen = draw(state.world, [[50, null], [16, 'a kingfisher take three fish in the time it takes to say a paternoster'], [14, 'a heron stand so long it might have been carved'], [10, 'an otter and two cubs playing on the far bank'], [6, 'eleven swans come down on the water together'], [4, 'a fish-hawk stoop and rise with a trout']]);
      if (!seen) return say(state, emit, actor, actor.name + ' sat an hour watching the river go by.', 1);
      feel(actor, 'content', state.world.minute, 6, 'an hour by the river');
      say(state, emit, actor, actor.name + ' sat by the river and watched ' + seen + '.', /otter|swans|fish-hawk/.test(seen) ? 3 : 2);
    } },
  tales: { label: 'Telling a tale at the alehouse', doing: 'telling tales', where: s => kindAt(s, 'alehouse'), hours: [16, 21], minutes: 45, indoors: true, suits: ['gregarious'],
    done(actor, state, emit) {
      const { world } = state, heard = atBench(state, actor), tale = pick(world, TALES), inn = place(state.map, actor.action.target)?.name || 'the alehouse';
      if (!heard.length) return say(state, emit, actor, actor.name + ' sat in ' + inn + ' with a tale ready and nobody to tell it to.');
      for (const a of heard) { bond(state, a, actor, 2, { back: 1 }); a.needs.loneliness = Math.max(0, a.needs.loneliness - 12); }
      for (const a of heard) introduce(a, 'tales', world.minute, 'Heard ' + actor.name + ' tell ' + tale + '.');
      for (const a of heard) shareCustom(state, emit, actor.action.target, 'tales', actor, a);
      actor.needs.loneliness = Math.max(0, actor.needs.loneliness - 25);
      feel(actor, 'cheerful', world.minute, 6, 'a tale well told');
      told(state, emit, { text: actor.name + ' told the tale of ' + tale + ' at ' + inn + ' to ' + (heard.length === 1 ? heard[0].name : heard.length + ' listeners') + '.', ids: [actor.id, ...heard.map(a => a.id)], kind: 'pastime', tone: 'warm', notable: heard.length >= 3 ? 3 : 2 });
    } },
  stars: { label: 'Watching the stars come out', doing: 'watching the stars', where: s => place(s.map, 'green') ? 'green' : null, hours: [18.5, 21.2], fair: true, minutes: 35, suits: ['reserved', 'restless'],
    done(actor, state, emit) {
      const { world } = state, end = draw(world, [[60, 'plain'], [28, 'fall'], [weatherAt(world.minute, state.map.seed).sky === 'clear' ? 4 : 0, 'comet']]);
      if (end === 'fall') { feel(actor, 'hopeful', world.minute, 10, 'a falling star I wished on'); return say(state, emit, actor, actor.name + ' saw a star fall over the fell and wished on it, and will not say what for.'); }
      if (end === 'comet' && !(book(world).comet > world.minute - 60 * DAY)) {
        book(world).comet = world.minute;
        talk(world, actor.name + ' saw a star with a tail hanging over the fell', [actor.id], 3);
        return say(state, emit, actor, actor.name + ' saw a star with a tail hanging over the fell, and has told everyone who will listen. Opinion is divided on what it means.', 6, { importance: 8 });
      }
      say(state, emit, actor, actor.name + ' stood on the green and watched the stars come out.', 1);
    } },
  dice: { label: 'Dicing at the alehouse', doing: 'dicing', where: s => kindAt(s, 'alehouse'), hours: [16, 21.5], minutes: 40, indoors: true, suits: ['restless', 'gregarious'],
    done(actor, state, emit) {
      const { world } = state, rival = pick(world, atBench(state, actor)), inn = place(state.map, actor.action.target)?.name || 'the alehouse';
      if (!rival) return say(state, emit, actor, actor.name + ' rattled the dice at ' + inn + ' and found nobody to play.', 1);
      const won = chance(world, 0.5), [w, l] = won ? [actor, rival] : [rival, actor], t = tally(world, 'dice', w.id);
      const run = (book(world).diceRun?.id === w.id ? book(world).diceRun.n : 0) + 1;
      book(world).diceRun = { id: w.id, n: run };
      bond(state, actor, rival, 2);
      introduce(rival, 'dice', world.minute, 'Played dice with ' + actor.name + '.');
      shareCustom(state, emit, actor.action.target, 'dice', actor, rival);
      for (const a of [actor, rival]) a.needs.loneliness = Math.max(0, a.needs.loneliness - 20);
      told(state, emit, { text: actor.name + ' diced with ' + rival.name + ' at ' + inn + ' for hazelnuts. ' + first(w) + ' went home with ' + first(l) + '’s' + (run >= 3 ? ', the ' + ['third', 'fourth', 'fifth', 'sixth'][Math.min(run, 6) - 3] + ' win running.' : '.'),
        ids: [actor.id, rival.id], kind: 'pastime', notable: run >= 3 ? 3 : 2 });
    } },
  brew: { label: 'Brewing a small ale at home', doing: 'brewing', where: (s, a) => home(a), hours: [6, 18], minutes: 60, indoors: true, suits: ['generous', 'gregarious'],
    done(actor, state, emit) {
      const { world } = state, p = mine(actor);
      if (!p.work.brew) { p.work.brew = { since: world.minute }; return say(state, emit, actor, actor.name + ' set a small ale brewing at home. It will be ready to broach in three days.'); }
      if (world.minute - p.work.brew.since < 3 * DAY) return say(state, emit, actor, actor.name + ' looked to the ale brewing at home and skimmed it.', 1);
      delete p.work.brew;
      const end = draw(world, [[25, 'sour'], [50, 'fair'], [25, 'fine']]);
      if (end === 'sour') { feel(actor, 'ashamed', world.minute, 8, 'my ale turning sour'); talk(world, actor.name + '’s ale turned sour in the cask', [actor.id], 1); return say(state, emit, actor, actor.name + ' broached the home-brewed ale and found it had turned sour. It went on the midden.', 3, { tone: 'sour' }); }
      if (end === 'fair') return say(state, emit, actor, actor.name + ' broached the home-brewed ale and found it fair drinking.', 3);
      const friends = state.actors.filter(a => a !== actor && warmthOf(actor, a.id) >= 40).sort((x, y) => warmthOf(actor, y.id) - warmthOf(actor, x.id)).slice(0, 3);
      for (const f of friends) { bond(state, f, actor, 4, { earned: true, text: actor.name + ' sent round a jug of the best ale they ever brewed.', back: 1 }); feel(f, 'cheerful', world.minute, 6, first(actor) + ' sending round a jug of good ale'); }
      for (const f of friends) introduce(f, 'brew', world.minute, actor.name + ' sent round a jug of home-brewed ale.');
      feel(actor, 'proud', world.minute, 16, 'brewing the best ale I ever made');
      talk(world, actor.name + ' has brewed the best small ale in Dalecrest', [actor.id], 2);
      told(state, emit, { text: actor.name + ' broached the home-brewed ale and found it the best ' + first(actor) + ' ever made' + (friends.length ? ', and sent a jug round to ' + friends.map(f => f.name).join(', ').replace(/, ([^,]*)$/, ' and $1') + '.' : '.'),
        ids: [actor.id, ...friends.map(f => f.id)], kind: 'pastime', tone: 'warm', notable: 4 });
    } },
  play: { label: 'Playing with the children on the green', doing: 'playing with the children', where: s => Object.values(s.world.cottages || {}).some(c => c.children?.length) && place(s.map, 'green') ? 'green' : null, hours: [9, 18], fair: true, minutes: 35, suits: ['generous', 'gregarious'],
    done(actor, state, emit) {
      const { world } = state, kids = Object.values(world.cottages || {}).flatMap(c => c.children || []).filter(c => c.name);
      const kid = pick(world, kids), game = pick(world, ['hoodman-blind', 'leapfrog', 'prisoner’s base', 'hunt-the-fox']);
      if (!kid) return;
      for (const id of kid.parents || []) { const parent = byId(state, id); if (parent && parent !== actor) bond(state, parent, actor, 2, { back: 0, earned: true }); }
      feel(actor, 'cheerful', world.minute, 6, 'a game with the children');
      say(state, emit, actor, actor.name + ' played ' + game + ' with the children on the green. ' + kid.name + ' ' + pick(world, ['won and said so all the way home.', 'would not be caught.', 'laughed until the hiccups came.']), 2, { tone: 'warm' });
    } },
  herbs: { label: 'Gathering simples along the hedgerows', doing: 'gathering herbs', where: s => kindAt(s, 'pasture') || kindAt(s, 'orchard'), hours: [6, 18], fair: true, months: [4, 10], minutes: 45, suits: ['meticulous', 'generous'],
    done(actor, state, emit) {
      const { world } = state, herb = pick(world, ['yarrow for wounds', 'feverfew for the headache', 'comfrey for bruises', 'mint for the stomach', 'elder for a cough']);
      const p = mine(actor); p.n.herbs = (p.n.herbs || 0) + 1;
      const ailing = p.n.herbs % 3 === 0 && state.actors.find(a => a !== actor && (a.illness || feels(a, 'shaken', world.minute)));
      if (ailing) {
        bond(state, ailing, actor, 5, { earned: true, text: actor.name + ' brought me a bundle of ' + herb + '.', back: 1 });
        return told(state, emit, { text: actor.name + ' gathered ' + herb + ' along the hedgerows and took a bundle round to ' + ailing.name + '.', ids: [actor.id, ailing.id], kind: 'pastime', tone: 'warm', notable: 3 });
      }
      say(state, emit, actor, actor.name + ' gathered ' + herb + ' along the hedgerows and hung it to dry.', p.n.herbs === 1 ? 2 : 1);
    } },
  swim: { label: 'Bathing in the river', doing: 'bathing in the river', where: s => kindAt(s, 'fishing'), hours: [11, 19], fair: true, months: [6, 9], minutes: 35, suits: ['restless', 'gregarious'],
    done(actor, state, emit) {
      const end = draw(state.world, [[70, 'plain'], [18, 'eel'], [12, 'clothes']]);
      if (end === 'eel') return say(state, emit, actor, actor.name + ' went bathing in the river and came out a good deal faster than ' + (actor.sex === 'f' ? 'she' : 'he') + ' went in, swearing an eel had the measure of ' + (actor.sex === 'f' ? 'her' : 'his') + ' leg.', 3);
      if (end === 'clothes') { talk(state.world, actor.name + ' walked home from the river in a borrowed sack', [actor.id], 2); return say(state, emit, actor, actor.name + ' went bathing in the river and came out to find the bank bare. ' + first(actor) + ' walked home in a borrowed sack, and the clothes were found on the well-head next morning.', 4); }
      say(state, emit, actor, actor.name + ' bathed in the river and lay on the bank to dry.', 1);
    } },
  hound: { label: 'Teaching the dog a trick', doing: 'training the dog', where: (s, a) => (s.world.pets || []).some(p => p.owner === a.id && p.kind === 'dog') && place(s.map, 'green') ? 'green' : null, hours: [7, 19], fair: true, minutes: 30, suits: ['steadfast', 'gregarious', 'reserved', 'restless'],
    done(actor, state, emit) {
      const { world } = state, dog = world.pets.find(p => p.owner === actor.id && p.kind === 'dog'), p = mine(actor), n = p.n.hound = (p.n.hound || 0) + 1;
      const tricks = [[3, 'to sit and stay sat'], [7, 'to fetch a thrown hood'], [12, 'to carry a basket by the handle'], [18, 'to walk on its hind legs across the green']];
      const got = tricks.find(([at]) => at === n);
      if (got) { feel(actor, 'proud', world.minute, 10, dog.name + ' learning ' + got[1]); talk(world, actor.name + '’s dog ' + dog.name + ' has learned ' + got[1], [actor.id], 2); return say(state, emit, actor, actor.name + ' has taught ' + dog.name + ' ' + got[1] + '.', 4, { tone: 'warm' }); }
      say(state, emit, actor, actor.name + ' spent an hour on the green with ' + dog.name + ', who would rather have been chasing sparrows.', 1);
    } },
  bowls: { label: 'Playing at bowls on the green', doing: 'playing bowls', where: s => place(s.map, 'green') ? 'green' : null, hours: [9, 19], fair: true, minutes: 40, suits: ['gregarious', 'steadfast'],
    done(actor, state, emit) {
      const { world } = state, rival = pick(world, others(state, actor).filter(a => a.action.target === 'green'));
      if (!rival) return say(state, emit, actor, actor.name + ' rolled bowls on the green alone.', 1);
      const [w, l] = quirk(actor, 'bowls') + roll(world) > quirk(rival, 'bowls') + roll(world) ? [actor, rival] : [rival, actor], t = tally(world, 'bowls', w.id);
      bond(state, actor, rival, 3);
      for (const a of [actor, rival]) a.needs.loneliness = Math.max(0, a.needs.loneliness - 20);
      told(state, emit, { text: actor.name + ' drew ' + rival.name + ' into a game of bowls on the green, and ' + first(w) + ' won it' + (t[w.id] >= 3 ? ', which makes ' + t[w.id] + '.' : '.'), ids: [actor.id, rival.id], kind: 'pastime', notable: t[w.id] % 3 === 0 ? 3 : 2 });
    } },
  sing: { label: 'Singing at the alehouse', doing: 'singing', where: s => kindAt(s, 'alehouse'), hours: [16.5, 21], minutes: 40, indoors: true, suits: ['gregarious', 'generous'],
    done(actor, state, emit) {
      const { world } = state, heard = atBench(state, actor), inn = place(state.map, actor.action.target)?.name || 'the alehouse';
      if (!heard.length) return say(state, emit, actor, actor.name + ' sang to the rafters at ' + inn + ', there being nobody else.', 1);
      for (const a of heard) { bond(state, a, actor, 1.5, { back: 1 }); a.needs.loneliness = Math.max(0, a.needs.loneliness - 12); }
      actor.needs.loneliness = Math.max(0, actor.needs.loneliness - 25);
      const joined = heard.length >= 2 && chance(world, 0.5);
      for (const a of heard) {
        introduce(a, 'sing', world.minute, 'Heard ' + actor.name + ' sing at ' + inn + '.');
        shareCustom(state, emit, actor.action.target, 'sing', actor, a);
      }
      told(state, emit, { text: actor.name + ' started up ' + pick(world, TUNES) + ' at ' + inn + (joined ? ', and the whole bench joined in the burden.' : ', and ' + heard[0].name + ' beat time on the table.'), ids: [actor.id, ...heard.map(a => a.id)], kind: 'pastime', tone: 'warm', notable: 2 });
    } },
};

// One sitting at something made by hand. When it is finished it becomes a keepsake that can be given.
function make(actor, state, emit, key, verb) {
  const { world } = state, p = mine(actor);
  const project = actor.action.projectKey && actor.agency.craft;
  const job = p.work[key] ??= { item: project ? project.item : Math.floor(roll(world) * MAKES[key].length), done: 0 };
  const item = MAKES[key][job.item];
  job.done++;
  if (project) craftProgress(actor, state, job.done);
  if (job.done < item.sittings) return say(state, emit, actor, actor.name + ' sat ' + verb + ' at ' + item.name + (job.done === 1 ? ', newly begun.' : job.done * 2 >= item.sittings ? ', now more than half made.' : '.'), job.done === 1 ? 2 : 1);
  delete p.work[key];
  if (!project) prepareGift(state, actor, item.name, 'made with my own hands', { pastime: key });
  feel(actor, 'proud', world.minute, 8, 'finishing ' + item.name);
  say(state, emit, actor, actor.name + ' finished ' + item.name + ' after ' + item.sittings + ' sittings.', 3, { tone: 'warm' });
}

// Four starting interests, fixed for the resident.
export function likes(actor) {
  return Object.entries(PASTIMES).filter(([, p]) => p.suits).map(([key, p]) => [0.8 * p.suits.filter(t => has(actor, t)).length + 2.4 * quirk(actor, 'likes:' + key), key]).sort((a, b) => b[0] - a[0]).slice(0, 4).map(r => r[1]);
}

for (const key of pastimesFor().keys()) {
  if (!Object.hasOwn(PASTIMES, key)) throw Error('Unknown skill pastime: ' + key);
}

function freeTime(actor, world) {
  const h = world.minute % DAY / 60, today = Math.floor(world.minute / DAY), mine_ = actor.pastimes ?? {};
  // Leisure comes after the day's work: on a day of rest, late in the afternoon, or once a shift is done.
  if (actor.needs.hunger >= 55 || actor.needs.fatigue >= 70 || actor.needs.cold >= 70) return;
  if (breakfastStillShort(world.cottages?.[actor.home], world.minute)) return;
  // A free morning need not depend on a completed shift, especially for
  // someone whose trade is out of season. Leave the second sitting for later.
  const ownTime = agencyLevel(world) === 3 && h >= 7 && h < 15.5 &&
    canExplore(actor, world) && (mine_.day !== today || !mine_.sat);
  return ownTime || restDay(world.minute) || h >= 15.5 || actor.lastWorkDay === today;
}

export function leisureTime(actor, world) {
  const p = actor.pastimes ?? {};
  if (!freeTime(actor, world) || (p.day === Math.floor(world.minute / DAY) && p.sat >= 2)) return;
  if (world.minute - (p.at ?? -Infinity) >= 150) return true;
}

// Only the work the resident actually chose can get an extra sitting.
// Continuing still needs a fresh decision, travel and a full working period.
function canContinue(actor, world, project) {
  const p = actor.pastimes, last = project.last, now = world.minute;
  if (!p || !last || last.interrupted || last.minute !== p.at || p.day !== Math.floor(now / DAY) ||
      p.sat >= 3 || actor.illness || !canExplore(actor, world) || !freeTime(actor, world) ||
      !wellbeingOf(actor) || lowStamina(actor) || lowMorale(actor)) return false;
  const preferred = actor.sheet.impressions.preferences.some(r => r.pastime === project.key);
  const effort = PASTIMES[project.key].minutes;
  const afterDark = now % DAY + effort > daylight(now).sunset;
  const breakMinutes = effort + (p.sat - 1) * 30 + (afterDark ? 30 : 0) + (preferred ? 0 : 15);
  return now - p.at >= breakMinutes;
}

// Generic sessions use the same leisure budget, menu, evidence and memory
// as other pastimes. They cannot manufacture goods or run operator code.
function pastime(key, world) {
  if (PASTIMES[key]) return PASTIMES[key];
  const spec = skillsOn(world) && pastimesFor(world).get(key);
  if (!spec?.practice) return;
  const p = spec.practice;
  return { ...p, label: 'Practising ' + spec.name, indoors: p.place === 'home',
    where: (state, actor) => p.place === 'home' ? actor.home : p.place,
    done(actor, state, emit) {
      say(state, emit, actor, actor.name + ' spent ' + p.minutes + ' minutes practising ' + spec.name + '.',
        2, { details: { skill: key } });
    } };
}

export function pastimeChoices(actor, state, add, scout) {
  const { world, map } = state, h = world.minute % DAY / 60, sky = weatherAt(world.minute, map.seed), mine_ = actor.pastimes ?? {};
  const craft = actor.agency?.craft;
  const project = craft && plannedWork(actor, state, craft.key);
  const extra = !leisureTime(actor, world);
  if (extra && !(project && canContinue(actor, world, project))) return;
  const month = dateOf(world.minute).month;
  const starting = likes(actor), possible = new Map();
  function consider(key) {
    if (key === 'explore') return; // The route, time and destination are chosen together below.
    if ((extra && key !== project.key) || (key === craft?.key && (project === null || (project && actor.illness)))) return;
    const p = pastime(key, world);
    if (!p || h < p.hours[0] || h > p.hours[1] || (p.fair && (sky.rain || sky.snow)) || (p.months && (month < p.months[0] || month > p.months[1]))) return;
    const target = p.where(state, actor);
    const path = target && route(map, [actor.position.x, actor.position.y], target);
    if (path && (!(p.pose || key === project?.key) || h * 60 + Math.ceil(path.length / walkingSpeed(actor)) + p.minutes <= p.hours[1] * 60))
      possible.set(key, target);
  }
  for (const key of starting) consider(key);
  if (project && !starting.includes(project.key)) consider(project.key);
  const explore = !extra && canExplore(actor, world);
  const walk = explore && explorationWalk(actor, state, sky, scout);
  const trees = skillsOn(world) ? pastimesFor(world) : null;
  if (explore) {
    if (trees) {
      const novel = [];
      for (const [key, spec] of trees) {
        if (progress(actor, spec).counts.practice || actor.interestHistory?.introductions?.[key]?.minute > world.minute - 7 * DAY) consider(key);
        else if (spec.practice) novel.push(key);
      }
      // Each resident can discover one unfamiliar practice at a time.
      if (novel.length) consider(novel[(Math.floor(world.minute / DAY) + Math.floor(quirk(actor, 'practice') * novel.length)) % novel.length]);
    }
    // A new suggestion fills a spare place. An unfinished piece can also qualify for the daily swap.
    for (const key of extraInterests(actor, world.minute)) {
      if (!starting.includes(key) && (possible.size < 2 || mine_.work?.[key])) consider(key);
    }
    if (possible.size === 1 && enjoysFishing(actor) && !starting.includes('angle')) consider('angle');
    if (walk) possible.set('explore', walk.target);
  }
  if (!possible.size) return;
  const offer = interestMenu(actor, world, [...possible.keys()]);
  // A morning duty can leave room for a second chance after lunch.
  // Once they pick a different pastime, leave the ordinary rotation alone.
  if (walk?.pursuitKey) {
    const alreadyAsked = actor.interestHistory?.decisions?.some(d =>
      d.pursuit === walk.pursuitKey && Math.floor(d.minute / DAY) === Math.floor(world.minute / DAY) &&
      (d.picked || h < 12 || d.minute % DAY >= 720));
    if (!alreadyAsked && !offer.shown.includes('explore')) {
      const spare = offer.shown.findLastIndex(key => !mine_.work?.[key]);
      if (spare >= 0) {
        offer.shown[spare] = 'explore';
        // Don't use up another interest's daily turn if it wasn't shown.
        if (spare === 1) delete offer.swapped;
        offer.preferredWalk = true;
      }
    }
    if (offer.shown.includes('explore')) offer.pursuit = walk.pursuitKey;
  }
  if (project && possible.has(project.key) && !offer.shown.includes(project.key)) {
    const free = offer.shown.findLastIndex(key => key !== 'explore' && !mine_.work?.[key]);
    if (free >= 0) {
      offer.shown[free] = project.key;
      if (free === 1) delete offer.swapped;
    }
  }
  if (walk) offer.exploration = walk.target;
  const firstRank = starting.indexOf(offer.shown[0]);
  const baseWeight = firstRank < 0 ? 0 : 4 * (3 - firstRank);
  for (const [index, key] of offer.shown.entries()) {
    const p = pastime(key, world), target = possible.get(key);
    const rank = starting.indexOf(key);
    const weight = explore ? Math.min(12, baseWeight - index + localInterest(actor, world.minute, key)) : 4 * (3 - rank);
    const spec = trees?.get(key);
    const goal = spec && nextSteps(spec, progress(actor, spec).next.filter(n => n.missing.some(([k]) => k === 'practice' || k === 'finished')))[0];
    const version = spec?.practice ? ':r' + world.skillRevision : '';
    const activity = key === 'explore' ? walk : { label: p.label, target, remaining: p.minutes, ...(p.indoors && { indoors: true }), ...(p.pose && { skillPose: p.pose }),
      describe: p.label + (rank < 0 ? ', something to try' : ', a pastime of yours') + (mine_.work?.[key]?.done ? ' with a piece of work already begun' : '') + ', which eases tedium' };
    if (project?.key === key) {
      activity.projectKey = goalKey(actor, project);
      activity.projectStep = project.done;
      if (extra) activity.continuation = true;
      const piece = MAKES[key][project.item];
      activity.describe = (project.done ? 'Continue ' : 'Begin ') + piece.name + ' (' + project.done + '/' + piece.sittings + ' sittings).';
    }
    const plan = activity.projectKey ? ':' + activity.projectKey + ':' + activity.projectStep : activity.pursuitKey ? ':' + activity.pursuitKey : '';
    add('pastime:' + key + ':' + target + version + plan, { kind: 'pastime', pastime: key, ...activity, ...(goal && { skillGoal: goal }) },
      18 + weight + (has(actor, 'restless') ? 3 : 0) + (actor.needs.tedium ?? 30) * 0.4 - Math.max(0, actor.needs.hunger - 45) * 0.6 - Math.max(0, actor.needs.loneliness - 55) * 0.3, activity.reason ?? 'I have an hour to myself.');
  }
  return offer;
}

export function noteLeisure(actor, minute) {
  const p = mine(actor), today = Math.floor(minute / DAY);
  p.sat = p.day === today ? p.sat + 1 : 1;
  p.day = today;
  p.at = minute;
}

export function finishPastime(actor, state, emit) {
  if (!state.world.happenings) return;
  const p = pastime(actor.action.pastime, state.world);
  if (!p || actor.pastimes?.at >= state.world.minute) return;
  if (Object.hasOwn(MAKES, actor.action.pastime) && !validSitting(actor, state)) return;
  if (actor.action.pastime === 'explore') {
    if (!completedWalk(actor, state)) return;
  } else actor.needs.fatigue = Math.max(0, actor.needs.fatigue - 6);
  relieve(actor, 36);
  const mine_ = mine(actor);
  noteLeisure(actor, state.world.minute);
  const key = actor.action.pastime, before = mine_.work[key], moods = new Set(actor.moods);
  const spec = pastimesFor(state.world).get(key), prior = spec && progress(actor, spec);
  p.done?.(actor, state, emit);
  if (key === 'ramble' || key === 'birds') notePlace(actor, state.world, actor.action.target);
  const finished = before && !mine_.work[key] && MAKES[key]?.[before.item]?.name;
  const milestones = spec ? recordSkill(actor, spec, state.world.minute, 'practice', finished, prior) ?? [] : [];
  p.practice?.(actor, state, emit, prior, milestones);
  for (const node of milestones) {
    const a = node.achievement;
    if (!a) continue;
    const { world } = state;
    feel(actor, 'proud', world.minute, a.hours, a.pride);
    if (a.news) talk(world, actor.name + ' ' + a.news, [actor.id], 2);
    const text = a.text.replace('{practice}', prior.counts.practice + 1).replace('{tune}', () => pick(world, TUNES));
    say(state, emit, actor, actor.name + ' ' + text, a.notable, { tone: 'warm', details: { skill: spec.id, node: node.id } });
  }
  const feeling = actor.moods?.find(m => !moods.has(m));
  recordSitting(actor, state.world.minute, key, feeling?.kind, finished, spec?.practice && p.label);
}

export const pastimeProfile = (history, minute) => interestProfile(history, minute, PASTIMES);

export function pastimeContext(actor, world, menu) {
  const context = { pastimes: likes(actor).map(key => PASTIMES[key].doing) };
  if (!world || !canExplore(actor, world)) return context;
  const memories = [];
  for (const { pastime: key, skillGoal } of menu.values()) {
    if (!key) continue;
    const notes = interestNotes(actor, world.minute, key);
    if (skillGoal) notes.push('Practice goal: ' + skillGoal + '.');
    const work = actor.pastimes?.work[key];
    if (key === 'brew' && work) {
      const days = Math.floor((world.minute - work.since) / DAY);
      notes.push('I set this ale brewing ' + (days ? days + (days === 1 ? ' day' : ' days') + ' ago' : 'within the past day') + (days >= 3 ? '. It is ready to open.' : '. It takes three days.'));
    } else if (work?.done) notes.push('I have begun ' + MAKES[key][work.item].name + '.');
    if (key === 'angle' && enjoysFishing(actor)) notes.push('I enjoy fishing from the bank.');
    if (notes.length) memories.push(pastime(key, world).label + '. ' + notes.join(' '));
  }
  if (memories.length) context.pastimeMemories = memories;
  return context;
}

// ---------------------------------------------------------------- giving

// Older saves recorded the offer and its keepsake in the same minute. Never substitute
// a gift from somebody else or guess between indistinguishable older items.
function offeredKeepsake(actor, m) {
  if (actor.id !== m.owner) return;
  const { item, keepsakeId } = m.data;
  const matches = (actor.keepsakes ?? []).filter(k => k.name === item && k.from == null &&
    (keepsakeId != null ? k.id === keepsakeId : k.id == null && k.since === m.since));
  if (matches.length === 1) return matches[0];
}

// Something made or come by can be given. A gift to someone you are at odds with is a peace offering.
const gift = {
  says: (actor, m) => offeredKeepsake(actor, m) ? 'I have ' + m.data.item + ' I could give to someone.' : null,
  choices(actor, m, state) {
    if (!offeredKeepsake(actor, m)) return [];
    const rift = Object.values(book(state.world).matters).find(r => r.kind === 'rift' && (r.owner === actor.id || r.other === actor.id));
    const estranged = rift && byId(state, rift.owner === actor.id ? rift.other : rift.owner);
    const dear = state.actors.filter(a => a !== actor && a !== estranged && warmthOf(actor, a.id) >= 35).sort((x, y) => (y.id === actor.spouse) - (x.id === actor.spouse) || warmthOf(actor, y.id) - warmthOf(actor, x.id)).slice(0, 2);
    const intended = m.kind === 'projectGift' && craftDelivery(actor, state, m);
    const recipients = m.kind === 'projectGift' ? (intended ? [intended] : []) : [...(estranged ? [estranged] : []), ...dear];
    return recipients.filter(to => whereabouts(state, to)).map(to => ({ key: 'to-' + to.id, label: 'Giving ' + to.name + ' ' + m.data.item, target: whereabouts(state, to).id, minutes: 8, peerId: to.id,
      ...(intended && { projectKey: m.data.projectKey }),
      describe: 'Take ' + m.data.item + ' to ' + to.name + ' as a gift' + (to === estranged ? ', to make peace after your quarrel' : ''),
      score: 36 + (has(actor, 'generous') ? 12 : 0) + (to === estranged ? 6 : 0), reason: 'It would please ' + first(to) + '.' }));
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, to = byId(state, action.peerId), piece = offeredKeepsake(actor, m);
    if (m.kind === 'projectGift' && (!to || !piece || action.projectKey !== m.data.projectKey || craftDelivery(actor, state, m) !== to)) return;
    if (!to || !piece) return closeMatter(world, m);
    actor.keepsakes.splice(actor.keepsakes.indexOf(piece), 1);
    const received = keep(to, piece.name, world.minute, 'a gift from ' + actor.name, actor.id);
    if (piece.id != null) received.id = piece.id;
    if (m.kind === 'projectGift') given(actor, state);
    if (MAKES[m.data.pastime]) introduce(to, m.data.pastime, world.minute, actor.name + ' gave me ' + m.data.item + '.');
    const rift = matterBetween(world, actor, to, 'rift');
    bond(state, to, actor, rift ? 12 : 8, { earned: true, text: actor.name + ' gave me ' + m.data.item + '.', back: 3 });
    feel(to, 'grateful', world.minute, 16, first(actor) + ' giving me ' + m.data.item, actor);
    if (rift) {
      for (const [p, q] of [[actor, to], [to, actor]]) unfeel(p, 'sore', q);
      closeMatter(world, rift);
      told(state, emit, { text: actor.name + ' took ' + to.name + ' ' + m.data.item + ' as a peace offering after their quarrel over ' + rift.data.cause + ', and it was accepted.', ids: [actor.id, to.id], kind: 'gift', tone: 'warm', notable: 5, thread: rift.id, importance: 8 });
    } else told(state, emit, { text: actor.name + ' gave ' + to.name + ' ' + m.data.item + (m.data.item.startsWith('a crock') ? '.' : ', made with ' + (actor.sex === 'f' ? 'her' : actor.sex === 'm' ? 'his' : 'their') + ' own hands.'), ids: [actor.id, to.id], kind: 'gift', tone: 'warm', notable: 4, thread: m.id, importance: 6 });
    closeMatter(world, m);
  },
};
defineMatter('gift', gift);
// Older engines do not treat a directed gift as an open offer.
defineMatter('projectGift', { choices: gift.choices, finish: gift.finish, lapse: pauseDelivery });
