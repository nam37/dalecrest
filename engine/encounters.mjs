// What passes between two residents who meet. Before this, every meeting was the same exchange of news
// and every exchange made the pair a little fonder. Here a meeting is one of many kinds, drawn on who the
// two are, how they get on, how each is feeling and where they stand. It can go well or badly, and it can
// leave something open: a quarrel to mend, a wager to settle, a tool to bring back, an hour agreed for
// tomorrow. See happenings.mjs for the shared rules.
import { roll, chance, pick, draw, first, has, affinity, bond, trust, feel, feels, unfeel, spirits, troubled, talk, fresh, told, tally, third, vary,
  openMatter, closeMatter, matterBetween, mattersOf, defineMatter, byId, nudge, quirk, book, relieve, together } from './happenings.mjs';
import { driveReadings } from './drives.mjs';
import { warmthOf } from './bonds.mjs';
import { weatherAt } from './seasons.mjs';
import { place, placesOf } from './roads.mjs';
import { restDay } from './workday.mjs';
import { shareCustom } from './customs.mjs';
import { introduce } from './interests.mjs';
import { notePlace } from './pursuits.mjs';

const DAY = 1440;
const near = (a, b, reach = 4) => Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) <= reach;
const lower = text => text[0].toLowerCase() + text.slice(1);
const TRADE_TALK = { harvest: 'the barley', mill: 'the millstones', bake: 'the oven', cut: 'the coppice', weave: 'the loom', mend: 'a job of joinery',
  draw: 'the well', report: 'what belongs in the Daily', keep: 'the storehouse tally' };
const KNACK = { harvest: 'bind a sheaf so it sheds the rain', mill: 'tell good flour by rubbing it between finger and thumb', bake: 'judge the oven’s heat with a handful of flour',
  cut: 'lay a hazel rod so it will not spring back', weave: 'knot a broken warp thread so the knot does not show', mend: 'cut a peg that swells tight in the hole',
  draw: 'splice a well rope', report: 'keep a tally on a notched stick', keep: 'stack sacks so the damp cannot reach them' };
const THANKS = { harvest: 'the barley brought in', mill: 'the flour', bake: 'the bread', cut: 'the firewood', weave: 'the cloth', mend: 'the mending',
  draw: 'the water drawn', keep: 'keeping the stores straight', report: 'carrying the news round' };
const CRAFT = { harvest: 'bind a sheaf', mill: 'dress a millstone', bake: 'prove a loaf', cut: 'lay a hedge', weave: 'set a warp', mend: 'cut a joint' };
const LOAN = { harvest: 'sickle', mill: 'sieve', bake: 'bread peel', cut: 'billhook', weave: 'pair of shears', mend: 'auger', draw: 'yoke and pails', report: 'lantern', keep: 'set of scales' };
const STAKES = [
  { owed: 'a jug of ale', pay: 'Leave a jug of ale at {w}’s door, as the wager requires', done: '{l} left a jug of ale at {w}’s door to settle their wager.', at: 'home' },
  { owed: 'a day’s water carried', pay: 'Carry {w}’s water from the well, as the wager requires', done: '{l} carried {w}’s water from the well to settle their wager.', at: 'well' },
  { owed: 'a swept threshold', pay: 'Sweep {w}’s threshold, as the wager requires', done: '{l} swept {w}’s threshold to settle their wager.', at: 'home' },
  { owed: 'a bundle of kindling', pay: 'Split a bundle of kindling for {w}, as the wager requires', done: '{l} split a bundle of kindling and left it at {w}’s door to settle their wager.', at: 'home' },
];
// Things two people can agree to do together. where names a kind of place on the map.
export const TOGETHER = [
  { key: 'fish', plan: 'fish the bank together', label: 'fish the bank', where: 'fishing', hour: 17.5 },
  { key: 'morris', plan: 'play nine men’s morris on the green', label: 'play nine men’s morris', where: 'green', hour: 17.75 },
  { key: 'ale', plan: 'share a jug at the alehouse', label: 'share a jug', where: 'alehouse', hour: 18.5 },
  { key: 'walk', plan: 'walk out along the river', label: 'walk out along the river', where: 'fishing', hour: 17.25 },
  { key: 'orchard', plan: 'sit a while in the orchard', label: 'sit in the orchard', where: 'orchard', hour: 17.5 },
];
const RIDDLES = [['what has a bed and never sleeps', 'a river'], ['what goes round the house and leaves one track', 'a wheelbarrow'], ['what is fuller the more you take from it', 'a hole'],
  ['what has teeth and cannot bite', 'a comb'], ['what runs all day and never tires', 'the mill race'], ['what goes up when the rain comes down', 'the brook'], ['what has an eye and cannot see', 'a needle'],
  ['what is taken from you before you have it', 'your likeness, by the look of your father'], ['what walks on its head all day', 'a nail in a shoe'], ['what grows with its root upward', 'an icicle'],
  ['what is it the more you feed it the louder it cries for more', 'the fire'], ['what has a neck and no head', 'a bottle']];
const fill = (text, map) => text.replace(/\{(\w+)\}/g, (_, k) => map[k]);

function quarrelCause(a, b, x) {
  const { world, site } = x, pool = [];
  if (a.spouse === b.id) pool.push('who let the fire go out', 'the hours kept at the alehouse', 'a leak in the thatch nobody has seen to');
  else {
    if (site?.kind === 'oven') pool.push('whose turn it was at the oven');
    if (site?.kind === 'mill') pool.push('whose sacks should be ground first');
    if (site?.kind === 'well') pool.push('who left the well bucket down the shaft');
    if (site?.kind === 'alehouse') pool.push('who was owed the last of the jug');
    if (a.trade && a.trade === b.trade && CRAFT[a.trade]) pool.push('the right way to ' + CRAFT[a.trade], 'the right way to ' + CRAFT[a.trade]);
    const pet = (world.pets || []).find(p => p.owner === b.id);
    if (pet) pool.push(pet.kind === 'dog' ? pet.name + ' barking half the night' : pet.name + ' getting into the larder');
    if (b.trade === 'bake') pool.push('a short-weight loaf');
    if (b.trade === 'mill') pool.push('grit in the last sack of flour');
    if (b.trade === 'draw') pool.push('a pail of well water drawn cloudy');
    if (b.trade === 'cut') pool.push('green wood in the last bundle');
    if (b.trade === 'keep') pool.push('the tally of what was drawn from the stores');
    if (b.trade === 'report') pool.push('what the Daily said and should not have');
    pool.push('smoke blowing across the lane', 'a ladder borrowed and brought back cracked', 'whose turn it was to clear the ditch',
      'something said at the last moot', 'an old debt of a bushel of malt', 'which of them does the harder day’s work',
      'a gate left open on the pasture', 'washing hung across the lane', 'a cockerel that crows before light', 'a hedge cut back too hard',
      'who trod mud across a fresh-swept floor', 'a seat taken on the alehouse bench');
  }
  // The village does not have the same quarrel twice in a fortnight.
  const h = book(world), used = h.causes ??= [];
  const cause = pick(world, pool.filter(c => !used.includes(c)).length ? pool.filter(c => !used.includes(c)) : pool);
  used.push(cause);
  if (used.length > 12) used.shift();
  return cause;
}

// ---------------------------------------------------------------- the kinds of meeting

// Each kind: how likely it is for this pair now (0 for never), and what happens.
const KINDS = [
  { key: 'news', weight: () => 12, run(a, b, x) {
    bond(x.state, a, b, 3);
    told(x.state, x.emit, { text: a.name + ' and ' + b.name + ' exchanged news ' + x.where + '.', ids: [a.id, b.id], kind: 'news', notable: 1, importance: 3 });
  } },

  { key: 'banter', weight: (a) => 7 + (has(a, 'gregarious') ? 7 : 0), run(a, b, x) {
    const about = pick(x.world, [TRADE_TALK[b.trade] && 'about ' + TRADE_TALK[b.trade], TRADE_TALK[a.trade] && 'about ' + TRADE_TALK[a.trade], 'at their own expense', 'about the reeve’s last visit', 'about the Ashby road',
      'about the size of the pike that got away', 'about who snores loudest in the lane', 'about the alehouse bench and who wears it smooth'].filter(Boolean));
    if (chance(x.world, 0.58 + 0.25 * x.af + 0.08 * spirits(b, x.minute))) {
      bond(x.state, a, b, 4);
      feel(b, 'cheerful', x.minute, 4, first(a) + ' made me laugh ' + x.where);
      told(x.state, x.emit, { text: a.name + ' joked ' + about + ' and had ' + b.name + ' laughing ' + x.where + '.', ids: [a.id, b.id], kind: 'banter', tone: 'warm', notable: 2 });
    } else {
      bond(x.state, a, b, 0, { back: -1 });
      told(x.state, x.emit, { text: a.name + ' joked ' + about + ' ' + x.where + ', and ' + b.name + ' did not laugh.', ids: [a.id, b.id], kind: 'banter', tone: 'sour', notable: 2 });
    }
  } },

  { key: 'grumble', weight: (a, b, x) => 4 + (troubled(a, x.minute) ? 9 : 0) + (a.needs.fatigue > 68 ? 5 : 0) + (a.needs.cold > 50 ? 4 : 0), run(a, b, x) {
    const mood = troubled(a, x.minute);
    const about = mood ? third(mood.cause, a) : a.needs.cold > 50 ? 'the cold' : a.needs.fatigue > 68 ? 'a long day and a sore back' : pick(x.world, ['the ' + x.sky.sky + ' weather', 'the price of salt', 'a draught under the door', 'the state of the lane']);
    if (chance(x.world, 0.5 + 0.3 * x.af + (has(b, 'generous') ? 0.2 : 0))) {
      bond(x.state, a, b, 4, { back: 2 });
      told(x.state, x.emit, { text: a.name + ' grumbled to ' + b.name + ' about ' + about + ', and ' + first(b) + ' heard it out.', ids: [a.id, b.id], kind: 'grumble', notable: 2 });
    } else {
      bond(x.state, a, b, -1, { back: -2 });
      told(x.state, x.emit, { text: a.name + ' grumbled to ' + b.name + ' about ' + about + ' until ' + first(b) + ' found somewhere else to be.', ids: [a.id, b.id], kind: 'grumble', tone: 'sour', notable: 2 });
    }
  } },

  // Thanks for work the other really did in the past day.
  { key: 'thanks', weight: (a, b, x) => THANKS[b.trade] && recentWork(b, x.minute) ? 6 + (has(a, 'generous') ? 5 : 0) : 0, run(a, b, x) {
    bond(x.state, a, b, 2, { back: 5, earned: true, backText: a.name + ' thanked me for ' + THANKS[b.trade] + '.' });
    feel(b, 'proud', x.minute, 6, first(a) + ' thanking me for ' + THANKS[b.trade]);
    told(x.state, x.emit, { text: a.name + ' thanked ' + b.name + ' for ' + THANKS[b.trade] + '.', ids: [a.id, b.id], kind: 'thanks', tone: 'warm', notable: 2 });
  } },

  { key: 'confide', weight: (a, b, x) => troubled(a, x.minute) && x.w >= 50 ? 13 : 0, run(a, b, x) {
    const mood = troubled(a, x.minute);
    bond(x.state, a, b, 6, { earned: true, text: 'I told ' + b.name + ' what was weighing on me, and they listened.', backText: a.name + ' confided in me.' });
    trust(x.state, a, b, 2);
    mood.until = Math.min(mood.until, x.minute + 120);
    feel(a, 'grateful', x.minute, 8, first(b) + ' listened when I needed it', b);
    told(x.state, x.emit, { text: a.name + ' told ' + b.name + ' what had been weighing on them: ' + third(mood.cause, a) + '.', ids: [a.id, b.id], kind: 'confide', tone: 'warm', notable: 2, importance: 6 });
    book(x.world).confided = { by: a.id, to: b.id, cause: mood.cause, minute: x.minute, whom: mood.about };
  } },

  // Someone told in confidence lets it slip to a third. The one who confided hears of it in time.
  { key: 'letSlip', weight: (a, b, x) => { const c = book(x.world).confided; return c && c.to === a.id && c.by !== b.id && x.minute - c.minute < 3 * DAY && !has(a, 'steadfast') ? 5 + (has(a, 'gregarious') ? 5 : 0) : 0; }, run(a, b, x) {
    const c = book(x.world).confided, by = byId(x.state, c.by);
    delete book(x.world).confided;
    if (!by) return false;
    told(x.state, x.emit, { text: a.name + ' let slip to ' + b.name + ' what ' + by.name + ' had told them in confidence.', ids: [a.id, b.id], kind: 'letSlip', tone: 'sour', notable: 4, importance: 5 });
    const slip = openMatter(x.state, 'slip', { owner: by, other: a, hours: 72, data: { via: b.name, cause: c.cause }, nudge: false });
    talk(x.world, a.name + ' repeated ' + by.name + '’s confidence to ' + b.name, [a.id, b.id], 3, { slip: slip.id });
  } },

  { key: 'comfort', weight: (a, b, x) => (troubled(b, x.minute) || b.illness) && x.w >= 30 ? 9 + (has(a, 'generous') ? 6 : 0) : 0, run(a, b, x) {
    const why = b.illness ? 'who is unwell' : 'who has been ' + (troubled(b, x.minute).kind === 'sore' ? 'out of temper' : 'low');
    bond(x.state, a, b, 3, { back: 6, earned: true, backText: a.name + ' sat with me when I was low.' });
    const mood = troubled(b, x.minute);
    if (mood) mood.until = Math.min(mood.until, x.minute + 180);
    told(x.state, x.emit, { text: a.name + ' sat a while with ' + b.name + ', ' + why + ', ' + x.where + '.', ids: [a.id, b.id], kind: 'comfort', tone: 'warm', notable: 2 });
  } },

  { key: 'quarrel', weight: (a, b, x) => {
    if (matterBetween(x.world, a, b, 'rift')) return 0;
    // One quarrel wears a village out for the day, and it will not carry three feuds at once.
    const h = book(x.world), rifts = Object.values(h.matters).filter(m => m.kind === 'rift').length, sore = feels(a, 'sore', x.minute, b);
    if (!sore && (rifts >= 2 || x.minute - (h.lastQuarrel ?? -Infinity) < 900)) return 0;
    const heat = 0.5 + (x.af < -0.35 ? 5 : x.af < 0 ? 1.5 : 0) + (feels(a, 'sore', x.minute, b) ? 14 : 0) + (a.needs.fatigue > 72 ? 2.5 : 0) + (a.needs.hunger > 60 ? 2.5 : 0)
      + (has(a, 'restless') ? 1 : 0) - (has(a, 'steadfast') ? 0.8 : 0);
    return (heat + (feels(a, 'restless', x.minute) ? 3 : 0)) * (x.af > 0.4 ? 0.35 : 1);
  }, run(a, b, x) {
    const cause = quarrelCause(a, b, x);
    book(x.world).lastQuarrel = x.minute;
    bond(x.state, a, b, -9, { back: -8, text: 'Quarrelled with ' + b.name + ' over ' + cause + '.', backText: 'Quarrelled with ' + a.name + ' over ' + cause + '.' });
    feel(a, 'sore', x.minute, 30, 'the quarrel with ' + first(b) + ' over ' + cause, b);
    feel(b, 'sore', x.minute, 30, 'the quarrel with ' + first(a) + ' over ' + cause, a);
    const m = openMatter(x.state, 'rift', { owner: a, other: b, hours: 96, data: { cause } });
    const witnesses = x.state.actors.filter(p => p !== a && p !== b && together(a, p)).map(p => p.id);
    told(x.state, x.emit, { text: a.name + ' and ' + b.name + ' quarrelled ' + x.where + ' over ' + cause + '.', ids: [a.id, b.id], kind: 'quarrel', tone: 'sour', notable: 5, thread: m.id, importance: 8, also: witnesses });
    talk(x.world, a.name + ' and ' + b.name + ' fell out over ' + cause, [a.id, b.id], 2, { heard: [a.id, b.id, ...witnesses], thread: m.id });
  } },

  // Still at odds, they pass without a word.
  { key: 'coldShoulder', weight: (a, b, x) => matterBetween(x.world, a, b, 'rift') ? 22 : 0, run(a, b, x) {
    const m = matterBetween(x.world, a, b, 'rift');
    bond(x.state, a, b, -1.5);
    m.data.passed = (m.data.passed || 0) + 1;
    told(x.state, x.emit, { text: a.name + ' and ' + b.name + ', still at odds over ' + m.data.cause + ', passed ' + x.where + ' without a word.', ids: [a.id, b.id], kind: 'coldShoulder', tone: 'sour',
      notable: m.data.passed === 1 ? 3 : 2, thread: m.id });
    return 'cold';
  } },

  { key: 'tease', weight: (a, b, x) => has(a, 'gregarious') && x.w >= 25 ? 5 : 0, run(a, b, x) {
    const about = pick(x.world, ['a hood worn back to front', 'a way of whistling through the teeth', 'being last to the moot', 'a fondness for the alehouse bench', 'always knowing best']);
    if (chance(x.world, 0.6 + 0.3 * x.af - (has(b, 'reserved') ? 0.15 : 0))) {
      bond(x.state, a, b, 3);
      told(x.state, x.emit, { text: a.name + ' teased ' + b.name + ' about ' + about + ', and ' + first(b) + ' gave as good as they got.', ids: [a.id, b.id], kind: 'tease', tone: 'warm', notable: 2 });
    } else {
      bond(x.state, a, b, 0, { back: -4, backText: a.name + ' teased me about ' + about + ' in front of others.' });
      feel(b, 'sore', x.minute, 10, first(a) + ' teasing me about ' + about, a);
      told(x.state, x.emit, { text: a.name + ' teased ' + b.name + ' about ' + about + ' ' + x.where + ', and it stung.', ids: [a.id, b.id], kind: 'tease', tone: 'sour', notable: 2 });
    }
  } },

  { key: 'advice', weight: (a, b) => (has(a, 'meticulous') ? 6 : 2) + (CRAFT[b.trade] ? 1 : -5), run(a, b, x) {
    const on_ = 'how to ' + CRAFT[b.trade];
    if (chance(x.world, 0.5 + 0.3 * x.af - (a.trade === b.trade ? 0 : 0.2))) {
      bond(x.state, a, b, 2, { back: 3 });
      told(x.state, x.emit, { text: a.name + ' had a word of advice for ' + b.name + ' on ' + on_ + ', and ' + first(b) + ' was glad of it.', ids: [a.id, b.id], kind: 'advice', tone: 'warm', notable: 2 });
    } else {
      bond(x.state, a, b, 0, { back: -3, backText: a.name + ' told me how to do my own work.' });
      told(x.state, x.emit, { text: a.name + ' told ' + b.name + ' ' + on_ + '. ' + first(b) + ', who has done it for years, said so.', ids: [a.id, b.id], kind: 'advice', tone: 'sour', notable: 2 });
    }
  } },

  { key: 'knack', weight: (a, b) => KNACK[a.trade] && a.trade !== b.trade ? (has(a, 'generous') ? 5 : 2) : 0, run(a, b, x) {
    bond(x.state, a, b, 3, { back: 4, earned: true });
    told(x.state, x.emit, { text: a.name + ' showed ' + b.name + ' how to ' + KNACK[a.trade] + '.', ids: [a.id, b.id], kind: 'knack', tone: 'warm', notable: 2 });
  } },

  { key: 'gossip', weight: (a, b, x) => fresh(x.world, a, b).length ? 12 : 0, run(a, b, x) {
    const item = fresh(x.world, a, b).sort((p, q) => q.weight - p.weight)[0];
    item.heard.push(b.id);
    if (item.walk && x.world.interests && x.world.explorationEnabled !== false) {
      const site = place(x.state.map, item.walk);
      if (site) introduce(b, 'explore', x.minute, a.name + ' told me about a walk to ' + site.name + '.');
    }
    if (item.that && item.who.includes(b.id)) item.toldSubjectBy = a.id;
    const slip = item.slip != null && book(x.world).matters[item.slip];
    if (slip && b.id === slip.owner) {
      slip.data.learned = true;
      nudge(x.state, [b.id]);
    }
    const subjectMatter = item.secret ?? item.mystery;
    const secret = subjectMatter != null && book(x.world).matters[subjectMatter];
    if (secret && b.id !== secret.owner && !secret.data.open.includes(b.id)) {
      secret.data.open.push(b.id);
      b.lastMatterAt = x.minute;
    }
    bond(x.state, a, b, 2);
    let account = item.that || item.how;
    if (item.who.includes(a.id) && (a.sex === 'm' || a.sex === 'f')) {
      account = account.replaceAll(a.name + '’s', a.sex === 'm' ? 'his' : 'her');
      if (account.startsWith(a.name + ' ')) account = (a.sex === 'm' ? 'he' : 'she') + account.slice(a.name.length);
    }
    told(x.state, x.emit, { text: a.name + ' told ' + b.name + (item.that ? ' that ' : ' how ') + account + '.', ids: [a.id, b.id], kind: 'gossip', notable: 2, thread: item.slip ?? subjectMatter ?? item.thread, details: { storyId: item.id, toldBy: a.id, learnedBy: b.id } });
    if (item.walk) notePlace(b, x.world, item.walk, a.id);
    item.told = (item.told || 0) + 1;
    // A subject within earshot can react to the teller.
    const subject = item.who.map(id => byId(x.state, id)).find(s => s && s !== a && s !== b);
    if (!item.walk && subject && near(subject, a) && subject.action.kind !== 'rest' && item.weight >= 2 && chance(x.world, 0.2) && !feels(subject, 'sore', x.minute, a)) {
      feel(subject, 'sore', x.minute, 12, first(a) + ' carrying tales about me', a);
      bond(x.state, subject, a, -3, { back: 0, text: a.name + ' has been telling the village my business.' });
    }
  } },

  { key: 'wager', weight: (a, b, x) => !(book(x.world).lastWager > x.minute - 2 * DAY) && !mattersOf(x.world, a, 'wager').length && !mattersOf(x.world, b, 'wager').length && !mattersOf(x.world, a, 'forfeit').length && x.w >= 20
    ? 2.5 + (has(a, 'restless') ? 3 : 0) + (has(a, 'gregarious') ? 1.5 : 0) : 0, run(a, b, x) {
    const stake = Math.floor(roll(x.world) * STAKES.length), noon = Math.floor(x.minute / DAY) * DAY + DAY + 720;
    const wet = x.sky.sky === 'overcast' || x.sky.sky === 'rain' ? quirk(a, 'hopeful') < 0.6 : quirk(a, 'hopeful') < 0.3;
    const m = openMatter(x.state, 'wager', { owner: a, other: b, hours: (noon - x.minute) / 60, data: { rain: wet, stake, wet: false }, nudge: false });
    book(x.world).lastWager = x.minute;
    bond(x.state, a, b, 2);
    told(x.state, x.emit, { text: a.name + ' wagered ' + b.name + ' ' + STAKES[stake].owed + ' that it ' + (wet ? 'will' : 'will not') + ' rain before noon tomorrow.', ids: [a.id, b.id], kind: 'wager', notable: 4, thread: m.id });
  } },

  // A trial of strength or speed, settled on the spot.
  { key: 'contest', weight: (a, b, x) => ['green', 'alehouse', 'fishing'].includes(x.site?.kind) && x.w >= 20 ? 3 + (has(a, 'restless') ? 3 : 0) : 0, run(a, b, x) {
    const game = x.site.kind === 'alehouse' ? ['arm-wrestled', 'at arm-wrestling'] : x.site.kind === 'fishing' ? ['skimmed stones', 'at skimming stones'] : pick(x.world, [['ran a footrace', 'at running'], ['threw the stone', 'at throwing the stone']]);
    const edge = quirk(a, game[1]) - quirk(b, game[1]) + (roll(x.world) - 0.5) * 0.8;
    const [w, l] = edge >= 0 ? [a, b] : [b, a];
    const t = tally(x.world, 'contest:' + game[1], w.id);
    bond(x.state, a, b, 3);
    feel(w, 'proud', x.minute, 6, 'beating ' + first(l) + ' ' + game[1]);
    told(x.state, x.emit, { text: a.name + ' and ' + b.name + ' ' + game[0] + ' ' + x.where + ', and ' + first(w) + ' won' + (t[w.id] > 1 ? ', for the ' + ordinal(t[w.id]) + ' time' : '') + '.', ids: [a.id, b.id], kind: 'contest', notable: t[w.id] === 3 ? 3 : 2 });
  } },

  { key: 'loan', weight: (a, b, x) => LOAN[b.trade] && a.trade !== b.trade && !mattersOf(x.world, a, 'loan').length && x.w >= 25 ? 3.5 : 0, run(a, b, x) {
    const item = LOAN[b.trade];
    if (chance(x.world, 0.8 + 0.2 * x.af)) {
      const m = openMatter(x.state, 'loan', { owner: a, other: b, hours: 44, data: { item }, nudge: false });
      trust(x.state, a, b, 1);
      told(x.state, x.emit, { text: b.name + ' lent ' + a.name + ' a ' + item + ', to be brought back within two days.', ids: [a.id, b.id], kind: 'loan', notable: 2, thread: m.id });
    } else {
      bond(x.state, a, b, -3, { back: 0, text: b.name + ' would not lend me a ' + item + '.' });
      told(x.state, x.emit, { text: a.name + ' asked ' + b.name + ' for the loan of a ' + item + ', and ' + first(b) + ' would not lend it.', ids: [a.id, b.id], kind: 'loan', tone: 'sour', notable: 2 });
    }
  } },

  { key: 'tryst', weight: (a, b, x) => x.w >= 38 && !mattersOf(x.world, a, 'tryst').length && !mattersOf(x.world, b, 'tryst').length && !matterBetween(x.world, a, b, 'rift')
    ? 5 + (x.af > 0.2 ? 3 : 0) : 0, run(a, b, x) {
    const options = TOGETHER.map(t => [t, placesOf(x.state.map, t.where)[0]]).filter(([, p]) => p);
    if (!options.length) return false;
    const [what, where] = pick(x.world, options);
    const today = Math.floor(x.minute / DAY) * DAY, slot = Math.round(what.hour * 60);
    let at = today + slot;
    if (at - x.minute < 100) at += DAY;
    // On a day of rest there is no work to keep anyone: the afternoon will do.
    if (restDay(at)) at = Math.floor(at / DAY) * DAY + 14 * 60 + 30;
    if (at - x.minute < 100) at += DAY;
    const m = openMatter(x.state, 'tryst', { owner: a, other: b, hours: (at + 80 - x.minute) / 60, data: { key: what.key, plan: what.plan, label: what.label, place: where.id, placeName: where.name, at, came: {} }, nudge: false });
    bond(x.state, a, b, 2);
    const when = Math.floor(at / DAY) === Math.floor(x.minute / DAY) ? 'this evening' : restDay(at) ? 'tomorrow afternoon' : 'tomorrow evening';
    told(x.state, x.emit, { text: a.name + ' and ' + b.name + ' agreed to ' + what.plan + ' ' + when + '.', ids: [a.id, b.id], kind: 'tryst', tone: 'warm', notable: 2, thread: m.id });
  } },

  { key: 'riddle', weight: (a, b, x) => has(a, 'gregarious') || has(a, 'meticulous') ? 3.5 : 1, run(a, b, x) {
    const used = book(x.world).riddles ??= [], open = RIDDLES.map((r, i) => [r, i]).filter(([, i]) => !used.includes(i));
    const [[riddle, answer], i] = pick(x.world, open.length ? open : RIDDLES.map((r, i) => [r, i]));
    used.push(i);
    if (used.length > 8) used.shift();
    const got = chance(x.world, 0.45 + (has(b, 'meticulous') ? 0.2 : 0));
    bond(x.state, a, b, 3);
    told(x.state, x.emit, { text: a.name + ' asked ' + b.name + ' ' + riddle + '. ' + first(b) + (got ? ' had it at once: ' + answer + '.' : ' gave it up, and was told: ' + answer + '.'), ids: [a.id, b.id], kind: 'riddle', notable: 2 });
  } },

  { key: 'silence', weight: (a, b, x) => has(a, 'reserved') && has(b, 'reserved') && x.w < 35 ? 10 : x.w < 12 ? 4 : 0, run(a, b, x) {
    told(x.state, x.emit, { text: a.name + ' and ' + b.name + ' stood together ' + x.where + ' and found little to say.', ids: [a.id, b.id], kind: 'silence', notable: 1 });
  } },

  // A newcomer of less than a month is shown something worth knowing.
  { key: 'welcome', weight: (a, b, x) => x.minute - arrived(b) < 30 * DAY && x.w < 45 ? 9 : 0, run(a, b, x) {
    const shown = pick(x.world, ['where the well rope catches', 'which end of the green floods', 'the short way to the coppice', 'whose dog bites and whose only barks', 'where the best blackberries grow']);
    bond(x.state, a, b, 3, { back: 6, earned: true, backText: a.name + ' took the trouble to show me how things are here.' });
    told(x.state, x.emit, { text: a.name + ' showed ' + b.name + ', new to Dalecrest, ' + shown + '.', ids: [a.id, b.id], kind: 'welcome', tone: 'warm', notable: 2 });
  } },
];
// When a resident came to Dalecrest: their founding goal dates from that day.
// Other files add kinds of meeting of their own.
export const registerEncounter = kind => { KINDS.push(kind); };
const arrived = actor => actor.goalBook?.find(g => g.source === 'founding')?.since ?? -Infinity;
const ordinal = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

// The latest shift the other finished within a day, as they remember it.
function recentWork(actor, minute) {
  const m = (actor.memories || []).findLast(m => m.kind === 'work' && minute - m.minute < DAY && m.actorIds?.[0] === actor.id && !/could not|stopped|empty-handed|blocked/.test(m.text));
  return m?.text;
}

// Two residents meet. Returns false to leave the meeting to the ordinary exchange of news, 'cold' when
// they did not speak, or true.
export function meet(actor, other, state, { where, site }, emit) {
  const { world, map } = state, minute = world.minute;
  const x = { state, world, minute, where, site, emit, w: (warmthOf(actor, other.id) + warmthOf(other, actor.id)) / 2, af: affinity(state, actor, other), sky: weatherAt(minute, map.seed) };
  // Either may be the one who speaks first.
  const [a, b] = chance(world, 0.5) ? [actor, other] : [other, actor];
  // In the small hours people who meet say little.
  const t = minute % DAY, late = t >= 1290 || t < 330;
  // Two who are at odds do not fall into easy talk.
  const atOdds = matterBetween(world, a, b, 'rift');
  const cold = atOdds && chance(world, 0.7);
  const mischief = driveReadings(a,world)?.mischief;
  // In a willing encounter, a playful resident may be readier for a joke.
  // A disabled wager or any other zero weight stays at zero.
  const weight = k => {
    const usual = k.weight(a,b,x);
    if (mischief == null || !['banter','riddle','wager','tease'].includes(k.key)) return usual;
    return usual * (0.5 + mischief/50);
  };
  const kind = late || (atOdds && !cold) ? KINDS[0] : cold ? KINDS.find(k => k.key === 'coldShoulder') : draw(world, KINDS.map(k => [weight(k), k])) || KINDS[0];
  const result = kind.run(a, b, x);
  if (result !== false && kind.key !== 'news' && kind.key !== 'silence') for (const p of [a, b]) relieve(p, 5);
  return result === false ? false : result || true;
}

// ---------------------------------------------------------------- what a meeting can leave open

const whereabouts = (state, other) => other.action.phase === 'travelling' || other.action.kind === 'rest' ? null : place(state.map, other.action.target);

// A quarrel. Either may go to make peace; the other may or may not take the offered hand.
defineMatter('rift', {
  says: (actor, m) => 'At odds with ' + (m.owner === actor.id ? m.otherName : m.ownerName) + ' since a quarrel over ' + m.data.cause + '.' + (m.data.refused === actor.id ? ' They would not hear my apology.' : ''),
  choices(actor, m, state) {
    if (m.owner !== actor.id && m.other !== actor.id) return [];
    // Tempers need a few hours to cool, and a refusal needs longer.
    if (state.world.minute - m.since < 300 || m.data.refusedAt > state.world.minute - 600) return [];
    const other = byId(state, m.owner === actor.id ? m.other : m.owner), at = other && whereabouts(state, other);
    if (!at) return [];
    return [{ key: 'peace', label: 'Making peace with ' + other.name, target: at.id, minutes: 14, peerId: other.id,
      describe: 'Go to ' + other.name + ' and make peace after the quarrel over ' + m.data.cause,
      score: 38 + (has(actor, 'generous') ? 10 : 0) + (state.world.minute - m.since) / 120, reason: 'The quarrel with ' + first(other) + ' has gone on long enough.' }];
  },
  finish(actor, m, action, state, emit) {
    const { world } = state, minute = world.minute, other = byId(state, action.peerId);
    if (!other) return closeMatter(world, m);
    const days = (minute - m.since) / DAY;
    if (chance(world, 0.42 + 0.28 * affinity(state, actor, other) + (has(other, 'generous') ? 0.15 : 0) + 0.12 * days + (m.data.refused ? 0.2 : 0))) {
      bond(state, actor, other, 11, { earned: true, text: 'Made peace with ' + other.name + ' after our quarrel over ' + m.data.cause + '.', backText: actor.name + ' came to make peace after our quarrel over ' + m.data.cause + '.' });
      trust(state, other, actor, 3);
      for (const [p, q] of [[actor, other], [other, actor]]) { unfeel(p, 'sore', q); feel(p, 'content', minute, 10, 'making it up with ' + first(q), q); }
      const made = vary(world, 'peace', [actor.name + ' went to ' + other.name + ' to make peace after their quarrel over ' + m.data.cause + ', and ' + first(other) + ' took the offered hand.',
        actor.name + ' knocked at ' + other.name + '’s elbow and said the quarrel over ' + m.data.cause + ' was not worth a week of silence. ' + first(other) + ' agreed it was not.',
        actor.name + ' owned to ' + other.name + ' that the fault in their quarrel over ' + m.data.cause + ' was not all on one side, and the two shook hands on it.',
        actor.name + ' and ' + other.name + ' have made up their quarrel over ' + m.data.cause + '. ' + first(actor) + ' spoke first.',
        actor.name + ' brought ' + other.name + ' a jug and two cups and said nothing about ' + m.data.cause + ' until the jug was empty. They are speaking again.',
        actor.name + ' stopped ' + other.name + ' in the lane and said sorry for the hard words over ' + m.data.cause + '. ' + first(other) + ' said the same, and faster.']);
      told(state, emit, { text: made, ids: [actor.id, other.id], kind: 'peace', tone: 'warm', notable: 5, thread: m.id, importance: 8 });
      closeMatter(world, m);
    } else {
      m.data.refused = actor.id;
      m.data.refusedAt = minute;
      bond(state, actor, other, -2, { back: 0, text: other.name + ' would not hear my apology.' });
      feel(actor, 'low', minute, 12, first(other) + ' would not hear my apology', other);
      const turned = vary(world, 'turned', [actor.name + ' went to ' + other.name + ' to make peace after their quarrel over ' + m.data.cause + '. ' + first(other) + ' was not ready to hear it.',
        actor.name + ' tried to mend the quarrel over ' + m.data.cause + ', and ' + other.name + ' turned away before ' + first(actor) + ' had finished speaking.',
        other.name + ' heard ' + actor.name + ' out on the matter of ' + m.data.cause + ', said “Is that all?”, and went back to work.',
        actor.name + ' held out a hand to ' + other.name + ' over ' + m.data.cause + ', and ' + first(other) + ' looked at it until it was taken back.',
        actor.name + ' began an apology to ' + other.name + ' for the quarrel over ' + m.data.cause + '. ' + first(other) + ' said it was a day late and shut the door.']);
      told(state, emit, { text: turned, ids: [actor.id, other.id], kind: 'peace', tone: 'sour', notable: 4, thread: m.id, importance: 7 });
      nudge(state, [other.id]);
    }
  },
  tick(m, state) {
    const since = state.world.minute - m.since;
    if (since === 300) nudge(state, [m.owner, m.other]);
    // A day on, a friend of both may take it on themselves to bring the two together.
    if (since !== 1320) return;
    const a = byId(state, m.owner), b = byId(state, m.other);
    const friend = a && b && state.actors.filter(f => f !== a && f !== b && warmthOf(f, a.id) >= 45 && warmthOf(f, b.id) >= 45)
      .sort((p, q) => warmthOf(q, a.id) + warmthOf(q, b.id) - warmthOf(p, a.id) - warmthOf(p, b.id))[0];
    if (friend) openMatter(state, 'mediate', { owner: friend, hours: 40, data: { rift: m.id, a: a.id, b: b.id, aName: a.name, bName: b.name, cause: m.data.cause } });
  },
  lapse(m, state, emit) {
    const a = byId(state, m.owner), b = byId(state, m.other);
    if (!a || !b) return;
    bond(state, a, b, -4, { text: 'We never did mend the quarrel over ' + m.data.cause + '.' });
    told(state, emit, { text: a.name + ' and ' + b.name + ' have let their quarrel over ' + m.data.cause + ' lie. Neither has spoken of it since.', ids: [a.id, b.id], kind: 'rift', tone: 'sour', notable: 4, thread: m.id });
  },
});

// A confidence let slip. The one who confided can have it out or let it pass.
defineMatter('slip', {
  says: (actor, m) => m.owner === actor.id && m.data.learned ? 'I have heard that ' + m.otherName + ' repeated to ' + m.data.via + ' what I told them in confidence.' : null,
  choices(actor, m, state) {
    if (m.owner !== actor.id || !m.data.learned) return [];
    const other = byId(state, m.other), at = other && whereabouts(state, other);
    if (!at) return [];
    return [{ key: 'confront', label: 'Having it out with ' + other.name, target: at.id, minutes: 12, peerId: other.id,
      describe: 'Go to ' + other.name + ' and have it out about the confidence they repeated', score: 34 + (has(actor, 'reserved') ? -10 : 6), reason: 'What I said in confidence has gone round.' }];
  },
  finish(actor, m, action, state, emit) {
    const other = byId(state, action.peerId), minute = state.world.minute;
    if (!other) return;
    if (chance(state.world, 0.55 + 0.25 * affinity(state, actor, other))) {
      feel(other, 'ashamed', minute, 14, 'repeating what ' + first(actor) + ' told me in confidence', actor);
      bond(state, actor, other, 2, { earned: true, text: other.name + ' owned to repeating my confidence and asked my pardon.', back: 0 });
      told(state, emit, { text: actor.name + ' took ' + other.name + ' to task for repeating a confidence. ' + first(other) + ' owned to it and asked pardon.', ids: [actor.id, other.id], kind: 'slip', notable: 4, thread: m.id });
    } else {
      bond(state, actor, other, -8, { text: other.name + ' repeated my confidence and shrugged it off.', backText: actor.name + ' accused me of carrying tales.' });
      trust(state, actor, other, -8, other.name + ' repeated what I told them in confidence.');
      feel(actor, 'sore', minute, 24, first(other) + ' repeating what I told them', other);
      told(state, emit, { text: actor.name + ' took ' + other.name + ' to task for repeating a confidence, and ' + first(other) + ' shrugged it off. They parted on bad terms.', ids: [actor.id, other.id], kind: 'slip', tone: 'sour', notable: 5, thread: m.id, importance: 8 });
    }
    closeMatter(state.world, m);
  },
  lapse(m, state) {
    const a = byId(state, m.owner), b = byId(state, m.other);
    if (m.data.learned && a && b) trust(state, a, b, -4, b.name + ' repeated what I told them in confidence. I let it pass.');
  },
});

// A wager on tomorrow's weather. It settles itself at noon, and the loser owes the stake.
defineMatter('wager', {
  says: (actor, m) => 'A wager with ' + (m.owner === actor.id ? m.otherName : m.ownerName) + ' on whether it rains before noon tomorrow, for ' + STAKES[m.data.stake].owed + '.',
  tick(m, state) { if (!m.data.wet && state.world.minute >= Math.floor(m.since / DAY + 1) * DAY && weatherAt(state.world.minute, state.map.seed).rain) m.data.wet = true; },
  lapse(m, state, emit) {
    const a = byId(state, m.owner), b = byId(state, m.other);
    if (!a || !b) return;
    const [w, l] = m.data.wet === m.data.rain ? [a, b] : [b, a];
    feel(w, 'cheerful', state.world.minute, 6, 'winning the wager with ' + first(l));
    const f = openMatter(state, 'forfeit', { owner: l, other: w, hours: 36, data: { stake: m.data.stake } });
    told(state, emit, { text: (m.data.wet ? 'Rain came before noon' : 'Noon came with no rain') + ', and ' + w.name + ' won the wager with ' + l.name + '. ' + first(l) + ' owes ' + STAKES[m.data.stake].owed + '.',
      ids: [w.id, l.id], kind: 'wager', notable: 4, thread: m.id, details: { next: f.id } });
  },
});

defineMatter('forfeit', {
  says: (actor, m) => m.owner === actor.id ? 'I lost a wager to ' + m.otherName + ' and owe ' + STAKES[m.data.stake].owed + '.' : m.ownerName + ' lost a wager to me and owes ' + STAKES[m.data.stake].owed + '.',
  choices(actor, m, state) {
    if (m.owner !== actor.id) return [];
    const winner = byId(state, m.other), stake = STAKES[m.data.stake];
    if (!winner) return [];
    const target = stake.at === 'well' ? placesOf(state.map, 'well')[0]?.id : winner.home;
    return [{ key: 'pay', label: 'Settling the wager with ' + winner.name, target, minutes: stake.at === 'well' ? 30 : 16, peerId: winner.id,
      describe: fill(stake.pay, { w: winner.name }), score: 52 + (has(actor, 'steadfast') ? 10 : 0), reason: 'I lost the wager and owe ' + stake.owed + '.' }];
  },
  finish(actor, m, action, state, emit) {
    const winner = byId(state, m.other);
    if (!winner) return closeMatter(state.world, m);
    trust(state, winner, actor, 4, actor.name + ' paid what they owed on our wager.');
    bond(state, actor, winner, 2, { back: 3, earned: true });
    told(state, emit, { text: fill(STAKES[m.data.stake].done, { l: actor.name, w: winner.name }), ids: [actor.id, winner.id], kind: 'forfeit', tone: 'warm', notable: 3, thread: m.id });
    closeMatter(state.world, m);
  },
  lapse(m, state, emit) {
    const l = byId(state, m.owner), w = byId(state, m.other);
    if (!l || !w) return;
    trust(state, w, l, -7, l.name + ' never paid what they owed on our wager.');
    bond(state, w, l, -4, { back: 0 });
    feel(w, 'sore', state.world.minute, 20, first(l) + ' not paying the wager', l);
    told(state, emit, { text: l.name + ' has not paid ' + w.name + ' the ' + STAKES[m.data.stake].owed.replace(/^an? /, '') + ' owed on their wager.', ids: [l.id, w.id], kind: 'forfeit', tone: 'sour', notable: 4, thread: m.id });
    talk(state.world, l.name + ' lost a wager to ' + w.name + ' and never paid', [l.id, w.id], 2);
  },
});

// A borrowed tool. Brought back in time it builds trust. Kept too long, the lender comes for it.
defineMatter('loan', {
  says: (actor, m) => m.owner === actor.id ? 'I have ' + m.otherName + '’s ' + m.data.item + ' on loan' + (m.stage === 'overdue' ? ', and it is overdue.' : '.') : m.stage === 'overdue' ? m.ownerName + ' still has my ' + m.data.item + ', which was due back.' : null,
  choices(actor, m, state) {
    const borrower = byId(state, m.owner), lender = byId(state, m.other);
    if (!borrower || !lender) return [];
    // A thing borrowed goes back into its owner's hands, wherever they are to be found.
    const lenderAt = whereabouts(state, lender), borrowerAt = whereabouts(state, borrower);
    if (actor === borrower && lenderAt && state.world.minute - m.since >= 300) return [{ key: 'return', label: 'Taking back ' + lender.name + '’s ' + m.data.item, target: lenderAt.id, minutes: 8, peerId: lender.id,
      describe: 'Take the borrowed ' + m.data.item + ' back to ' + lender.name, score: 44 + (has(actor, 'steadfast') ? 12 : 0) + (m.stage === 'overdue' ? 14 : 0), reason: 'The ' + m.data.item + ' I borrowed should go back.' }];
    if (actor === lender && borrowerAt && m.stage === 'overdue') return [{ key: 'fetch', label: 'Fetching my ' + m.data.item + ' back from ' + borrower.name, target: borrowerAt.id, minutes: 10, peerId: borrower.id,
      describe: 'Go to ' + borrower.name + ' for the ' + m.data.item + ' they borrowed and have not returned', score: 47, reason: 'My ' + m.data.item + ' is overdue.' }];
    return [];
  },
  finish(actor, m, action, state, emit) {
    const borrower = byId(state, m.owner), lender = byId(state, m.other);
    if (!borrower || !lender) return closeMatter(state.world, m);
    if (action.response === 'return') {
      const late = m.stage === 'overdue';
      trust(state, lender, borrower, late ? 1 : 4, borrower.name + ' brought back the ' + m.data.item + ' I lent' + (late ? ', late.' : ' when they said they would.'));
      told(state, emit, { text: borrower.name + ' brought back ' + lender.name + '’s ' + m.data.item + (late ? ', late and with an apology.' : '.'), ids: [borrower.id, lender.id], kind: 'loan', notable: late ? 3 : 2, thread: m.id });
    } else {
      trust(state, lender, borrower, -5, 'I had to fetch my own ' + m.data.item + ' back from ' + borrower.name + '.');
      bond(state, lender, borrower, -3, { back: -1 });
      feel(borrower, 'ashamed', state.world.minute, 10, first(lender) + ' having to come for the ' + m.data.item, lender);
      told(state, emit, { text: lender.name + ' found ' + borrower.name + ' and took back the ' + m.data.item + ' that was two days overdue.', ids: [lender.id, borrower.id], kind: 'loan', tone: 'sour', notable: 4, thread: m.id, site: action.target });
    }
    closeMatter(state.world, m);
  },
  lapse(m, state, emit) {
    const borrower = byId(state, m.owner), lender = byId(state, m.other);
    if (!borrower || !lender) return;
    if (m.stage !== 'overdue') {
      m.stage = 'overdue';
      m.due = state.world.minute + 2 * DAY;
      nudge(state, [lender.id, borrower.id]);
      return;
    }
    trust(state, lender, borrower, -9, borrower.name + ' never returned the ' + m.data.item + ' I lent.');
    bond(state, lender, borrower, -6, { back: 0 });
    told(state, emit, { text: borrower.name + ' still has the ' + m.data.item + ' ' + lender.name + ' lent four days ago.', ids: [borrower.id, lender.id], kind: 'loan', tone: 'sour', notable: 4, thread: m.id });
    talk(state.world, borrower.name + ' borrowed ' + lender.name + '’s ' + m.data.item + ' and never took it back', [borrower.id, lender.id], 2);
  },
});

const TOGETHER_ENDS = {
  fish: (a, b, world) => pick(world, [first(a) + ' landed a bream and ' + first(b) + ' lost a better one.', 'Neither caught anything worth carrying home, and neither minded.', first(b) + ' pulled out a fine perch.']),
  morris: (a, b, world) => { const w = chance(world, 0.5) ? a : b; const t = tally(world, 'morris', w.id); return first(w) + ' won two games of three' + (t[w.id] > 2 ? ' and now leads by ' + (t[w.id] - (t[w === a ? b.id : a.id] || 0)) : '') + '.'; },
  ale: (a, b, world) => pick(world, ['They sat until the light went.', 'They put the village to rights between them.', first(a) + ' told the tale of how they came to Dalecrest.']),
  walk: (a, b, world) => pick(world, ['They saw a heron take a fish.', 'They walked as far as the bend and back.', 'They watched the swallows over the water.']),
  orchard: (a, b, world) => pick(world, ['They talked until the dew came down.', 'They said little and were easy in it.', first(b) + ' fell asleep against a tree.']),
};

// An hour agreed between two people. Keeping it draws them closer; leaving the other waiting costs trust.
defineMatter('tryst', {
  says: (actor, m, world) => 'Agreed with ' + (m.owner === actor.id ? m.otherName : m.ownerName) + ' to ' + m.data.plan + ' at ' + m.data.placeName + ', '
    + (world.minute < m.data.at - 30 ? 'in ' + Math.round((m.data.at - world.minute) / 60) + ' hours.' : 'now.'),
  choices(actor, m, state) {
    const minute = state.world.minute;
    if ((m.owner !== actor.id && m.other !== actor.id) || m.stage !== 'open' || minute < m.data.at - 35 || minute > m.data.at + 50 || m.data.came[actor.id]) return [];
    const other = byId(state, m.owner === actor.id ? m.other : m.owner);
    if (!other) return [];
    return [{ key: 'keep', label: 'Meeting ' + other.name + ' to ' + m.data.label, target: m.data.place, minutes: 50, peerId: other.id, company: false,
      describe: 'Go to ' + m.data.placeName + ' to ' + m.data.plan.replace(' together', '') + ' with ' + other.name + ', as the two of you agreed', score: 74, reason: 'I agreed to meet ' + first(other) + '.' }];
  },
  tick(m, state, emit) {
    const { world } = state, minute = world.minute, a = byId(state, m.owner), b = byId(state, m.other);
    if (!a || !b) return closeMatter(world, m);
    if (minute === m.data.at - 35) nudge(state, [a.id, b.id]);
    if (m.stage !== 'open') return;
    for (const p of [a, b]) if (p.action.kind === 'matter' && p.action.matterId === m.id && p.action.phase === 'working') m.data.came[p.id] ??= minute;
    if ([a, b].every(p => p.action.kind === 'matter' && p.action.matterId === m.id && p.action.phase === 'working')) {
      m.stage = 'kept';
      bond(state, a, b, 7, { earned: true, text: 'We kept our hour to ' + m.data.plan + '.' });
      if (m.data.key === 'ale') shareCustom(state, emit, m.data.place, 'company', a, b);
      trust(state, a, b, 2); trust(state, b, a, 2);
      for (const p of [a, b]) { feel(p, 'content', minute, 8, 'an hour well spent with ' + first(p === a ? b : a)); p.needs.loneliness = Math.max(0, p.needs.loneliness - 30); relieve(p, 35); }
      told(state, emit, { text: a.name + ' and ' + b.name + ' met at ' + m.data.placeName + ' to ' + m.data.plan.replace(' together', '') + ', as they had agreed. ' + TOGETHER_ENDS[m.data.key](a, b, world),
        ids: [a.id, b.id], kind: 'tryst', tone: 'warm', notable: 4, thread: m.id, site: m.data.place });
    } else if (minute >= m.data.at + 55 && m.data.came[a.id] && m.data.came[b.id]) {
      told(state, emit, { text: a.name + ' and ' + b.name + ' both went to ' + m.data.placeName + ' but missed each other.',
        ids: [a.id, b.id], kind: 'tryst', notable: 3, thread: m.id });
      closeMatter(world, m);
    } else if (minute >= m.data.at + 55 && (m.data.came[a.id] || m.data.came[b.id])) {
      const [came, missed] = m.data.came[a.id] ? [a, b] : [b, a];
      m.stage = 'missed';
      trust(state, came, missed, -6, missed.name + ' left me waiting at ' + m.data.placeName + '.');
      bond(state, came, missed, -5, { back: 0 });
      feel(came, 'sore', minute, 20, first(missed) + ' leaving me waiting at ' + m.data.placeName, missed);
      feel(missed, 'ashamed', minute, 16, 'leaving ' + first(came) + ' waiting at ' + m.data.placeName, came);
      told(state, emit, { text: came.name + ' waited at ' + m.data.placeName + ' for ' + missed.name + ', who had agreed to come and did not.', ids: [came.id, missed.id], kind: 'tryst', tone: 'sour', notable: 4, thread: m.id, site: m.data.place, importance: 7 });
      const r = openMatter(state, 'rift', { owner: missed, other: came, hours: 72, data: { cause: 'the hour ' + first(missed) + ' did not keep' } });
      r.data.from = m.id;
    }
  },
  finish() {},
  lapse(m, state, emit) {
    if (m.stage !== 'open') return;
    const a = byId(state, m.owner), b = byId(state, m.other);
    if (a && b) told(state, emit, { text: a.name + ' and ' + b.name + ' had agreed to ' + m.data.plan + ', and in the end neither went.', ids: [a.id, b.id], kind: 'tryst', notable: 3, thread: m.id });
  },
});
