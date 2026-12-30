// The card that opens over a resident on the map: who they are, what they are doing, and what the
// village records say about why. It reports what is stored and does not guess at motives.
import { dateOf, formatDate, formatTime } from '../engine/calendar.mjs';
import { portrait } from './portrait.js';
import { wellbeingMeters } from './wellbeing.js';
import { incidentFor } from './stories.js';
import { mootLink, residentAtLink, residentLink } from './record-links.js';
import { makingLink, useNote } from './landmarks.js';
import { ALEHOUSE_EVENINGS, trialReviewAt } from '../engine/alehouse.mjs';
import { roomAt } from './rooms.js';
import { indoors } from './ambient.js';
import { adultAllowance } from '../engine/storehouse.mjs';
import { COBBLER_ID, cobblerJob } from '../engine/footwear.mjs';
import { hallFoodNames } from '../engine/fresh-food.mjs';
import { craftStock } from './crafts.js';

const el = (tag, cls, value) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value !== undefined) node.textContent = value;
  return node;
};
export const kinds = { village: 'Village', work: 'Work', meal: 'Meal', social: 'Encounter', observation: 'Observation', fieldnote: 'Robin’s notebook', plan: 'Decision', civic: 'Affairs', build: 'Building', arrival: 'Arrival',
  life: 'Lives', visit: 'Visitors', storm: 'Weather', herd: 'Strays', feast: 'Feast day', intention: 'In their words', goal: 'Goals' };

// Why a moment went to the model, in plain words. The engine's own phrases are kept as a fallback.
const whys = {
  'no instruction applies': 'Nothing already settled covers this moment.',
  'instruction lapsed': 'An earlier choice for this routine has run out.',
  'instruction goals changed': 'Their goals have changed since they last chose.',
  'instruction ran its course': 'They have repeated this often enough to think again.',
  'instruction fully rested': 'They feel rested and can decide what to do next.',
  'instructed action cannot start': 'They needed to choose again because the earlier option was no longer available.',
  'learned something new': 'They have heard something new.',
  'something has come up': 'Something has come up that concerns them.',
  'two urgent needs': 'Two needs are pressing at once.',
  'a meal is pressing': 'They are hungry enough to stop and consider a meal.',
  'time for a personal plan': 'They have time to consider a plan of their own.',
  'low stamina before another shift': 'They had little strength left to take on another shift.',
  'low morale before another shift': 'Low spirits gave them reason to reconsider another shift.',
};
function placeReference({ name, kind }) {
  if (kind === 'cottage' && name.endsWith('’s cottage')) return name;
  const lower = name[0].toLowerCase() + name.slice(1);
  return lower.startsWith('the ') ? lower : 'the ' + lower;
}

function visitChangeText(change, names) {
  if (!change) return '';
  const from = names[change.from], to = names[change.to];
  if (!from?.name || !to?.name) return '';
  const earlier = placeReference(from), later = placeReference(to);
  if (earlier === later) return change.name + (to.kind === 'cottage' ? ' went to a different cottage.' : ' went to a different place.');
  return change.name + ' went from ' + earlier + ' to ' + later + '.';
}

export function whyText(why, visitChange, names = {}) {
  const move = visitChangeText(visitChange, names);
  if (move || !why) return move;
  return whys[why] || (why.startsWith('would run into') ? 'Their routine ' + why + '.' : why[0].toUpperCase() + why.slice(1) + '.');
}

export function choiceExplanation(activity, names = {}) {
  const { waited, visitChange } = activity.basis || {};
  const move = visitChangeText(visitChange, names);
  const followed = move && activity.kind === 'social' && activity.friendId === visitChange.friendId && activity.target === visitChange.to;
  const reason = activity.walkEvidence || (followed ? move : [move, activity.reason].filter(Boolean).join(' '));
  if (!waited) return reason;
  return (reason + ' Took ' + waited + ' village ' + (waited === 1 ? 'minute' : 'minutes') + ' to decide.').trim();
}

// One line saying what a resident is doing, for cards and captions.
export function doing(actor, names = {}) {
  const activity = actor.action, at = names[activity.target]?.name || activity.target;
  if (activity.kind === 'waiting') return 'Deciding what to do next';
  if (activity.kind === 'messenger' && activity.phase === 'travelling') return 'Carrying moot ballots to ' + at;
  if (activity.pastime === 'explore' && activity.phase === 'travelling') return 'Walking to ' + placeReference({ name: activity.destination ?? at });
  return activity.phase === 'travelling' ? 'Walking to ' + at : activityLabel(activity);
}

const when = (minute, now) => formatDate(minute, dateOf(minute).year !== dateOf(now).year ? 'full' : 'day') + ' at ' + formatTime(minute, '12h');
const chip = (kind, text) => el('span', 'basis basis-' + kind, text);

// Both the map pane and the permanent record show the same public trail.
// The quoted question is the selected option, never a private reflection.
export function pursuitRows(pursuit, dated, limit = Infinity) {
  const rows = [];
  if (pursuit.purpose) {
    const heading = el('p', 'goal');
    const stage = { active: 'In progress', paused: 'Set aside', finished: 'Finished', abandoned: 'Let go' }[pursuit.status];
    const visits = pursuit.visits === 1 ? 'One visit' : pursuit.visits + ' visits';
    heading.append(el('strong', '', '“' + pursuit.purpose + '”'), el('br'),
      el('span', 'reason', [stage, pursuit.visits ? visits : ''].filter(Boolean).join(' · ')));
    rows.push(heading);
  }
  for (const { minute, text } of pursuit.history.slice(0, limit)) {
    const row = el('p', 'goal');
    row.append(dated(minute), el('br'), text);
    rows.push(row);
  }
  return rows;
}

// Most activity labels already begin with a participle. Requests and ballots are worded as menu commands.
const participles = { Ask: 'asking', Tell: 'telling', Plan: 'planning', Make: 'making', Promise: 'promising', Keep: 'keeping', Set: 'setting',
  Support: 'supporting', Oppose: 'opposing', Abstain: 'abstaining', Share: 'sharing', Let: 'letting', Show: 'showing' };
function activityLabel(a) {
  if (!['tellWalk', 'askWalk', 'answerWalk', 'passWalk', 'appeal', 'tellFind', 'planAttendance', 'cancelAttendance'].includes(a.verb)) return a.label;
  const phrase = activityPhrase(a.label);
  return phrase ? phrase[0].toUpperCase() + phrase.slice(1) : a.label;
}
function activityPhrase(label = '') {
  const words = /^(\w+)\b(.*)$/.exec(label.trim().replace(/[.!?]+$/, ''));
  if (!words) return '';
  const verb = /ing$/i.test(words[1]) ? words[1].toLowerCase() : participles[words[1]];
  if (!verb) return '';
  return (verb + words[2]).replace(/\bmy\b/g, 'their').replace(/\bme\b/g, 'them').replace(/\bI\b/g, 'they')
    .replace(/\bmyself\b/g, 'themselves')
    .replace('aside and decide about it later', 'aside for later');
}

// The decision record keeps the preceding label in its reason once a wait ends.
function previousLabel(action) {
  if (action.kind === 'waiting') return action.previous?.label;
  if (action.reason === 'Chose this.') return '';
  const recorded = /^(?:Chose this|Selected by .+?) after (.+)\.$/.exec(action.reason)
    || /^Chose this\. The previous activity was “(.+)”\.$/.exec(action.reason);
  return recorded?.[1];
}

export function residentCaption(actor, names = {}, events = []) {
  const a = actor.action, recorded = previousLabel(a);
  const current = activityPhrase(a.label), previous = activityPhrase(recorded);
  const transition = a.kind !== 'matter' && !/^(eating|sleeping|resting)\b/.test(previous);
  const after = transition && previous && previous !== current ? 'After ' + previous + ', ' : '';
  const travelling = a.phase === 'travelling';
  const friend = a.kind === 'social' && /^(?:visiting|stopping by to see) (.+)$/.exec(current)?.[1];
  let what;
  if (a.kind === 'waiting') what = 'is deciding what to do next';
  else if (friend) {
    if (travelling) what = 'is on the way to see ' + friend;
    else if (a.basis?.kind === 'standing') what = 'stayed a while longer with ' + friend;
    else what = after ? 'went to see ' + friend : 'is visiting ' + friend;
  } else if (travelling) {
    const to = names[a.target];
    what = a.target === actor.home ? 'is walking home' : to?.name ? 'is walking to ' + placeReference(to) : 'is on the way';
  } else if (current) what = 'is ' + current;
  const line = what ? after + actor.name + ' ' + what + '.' : [actor.name, a.label].filter(Boolean).join(' · ');
  if (a.kind === 'matter') {
    const incident = incidentFor(a, events);
    return { line, why: incident ? formatDate(incident.minute, 'day') + ' · ' + incident.text : '' };
  }

  let why = visitChangeText(a.blockedVisit || a.basis?.visitChange, names);
  if (!why && a.kind === 'waiting' && a.why !== 'no instruction applies') why = whyText(a.why);
  if (a.kind !== 'waiting' && !a.basis && recorded == null) why = a.reason || '';
  if (a.skillGoal) why = 'Practice goal · ' + a.skillGoal;
  if (a.skillEvidence) why = a.skillEvidence;
  if (a.walkEvidence) why = a.walkEvidence;
  return { line, why };
}

// others are the residents under the same roof, when this one is indoors.
export function residentCard(actor, { names = {}, minute = 0, others = [], pets = [], recordHref } = {}) {
  const card = document.createDocumentFragment(), a = actor.action || {};
  const head = el('div', 'map-card-head'), title = el('div');
  const name = el('h3');
  name.append(recordHref ? Object.assign(el('a', 'map-card-link', actor.name), { href: recordHref }) : actor.name);
  title.append(name, el('p', 'role', actor.child ? 'Age ' + actor.age : actor.role));
  head.append(portrait(actor), title);

  const at = names[a.target]?.name || a.target, deciding = a.kind === 'waiting';
  const travelling = !deciding && a.phase === 'travelling', inside = indoors(actor);
  const what = el('div', 'map-card-part');
  const where = at ? (inside ? 'Indoors at ' : 'At ') + at : 'Out in the parish';
  what.append(el('div', 'eyebrow', travelling ? 'On the way' : where), el('strong', 'activity', doing(actor, names)));
  if (travelling) what.append(el('p', 'reason', 'On arrival · ' + activityLabel(a)));
  if (actor.writing) what.append(el('p', 'reason',
    (actor.writing.complete ? 'Can write their name' : 'Letters practised') + ' · ' + actor.writing.letters));
  card.append(head);
  if (!actor.child) card.append(wellbeingMeters(actor));
  card.append(what);

  // The reason is whatever the records hold: a fresh choice, a routine resting on an earlier
  // choice, or the village's own rules speaking in the first person.
  const why = el('div', 'map-card-part'), context = el('div', 'map-card-context');
  context.append(el('span', 'eyebrow', 'Why'));
  why.append(context);
  const say = text => { if (text) why.append(el('p', 'reason', text)); };
  if (deciding) {
    say(a.reason);
    say(whyText(a.why, a.blockedVisit, names));
    if (Number.isFinite(a.since)) say('Since ' + when(a.since, minute));
  } else if (a.basis?.kind === 'standing') {
    const planned = a.basis.routine === 'attend';
    context.append(chip('standing', planned ? 'Moot plan' : 'Routine'));
    if (planned) say(a.reason);
    say((planned ? 'Planned ' : 'Following the choice made ') + when(a.basis.since, minute) + '.');
  } else {
    if (a.basis?.kind === 'fresh') {
      context.append(chip('fresh', 'Fresh choice'));
      if (!visitChangeText(a.basis.visitChange, names)) say(whyText(a.basis.why));
    }
    say(choiceExplanation(a, names));
  }
  if (actor.plan?.reason) say('Today’s intention: ' + actor.plan.reason);
  const pressing = Object.entries(actor.needs || {}).filter(([, value]) => value >= 60).sort((x, y) => y[1] - x[1]).slice(0, 2);
  if (pressing.length) say('Pressing now: ' + pressing.map(([need, value]) => need + ' ' + Math.round(value)).join(', ') + '.');

  if (why.children.length > 1 || context.children.length > 1) card.append(why);
  if (others.length) card.append(el('p', 'map-card-others', 'Also indoors here: ' + others.map(o => o.name.split(' ')[0]).join(', ') + '.'));
  const kept = pets.filter(p => p.owner === actor.id);
  if (kept.length) card.append(el('p', 'map-card-others', kept.map(p => (p.kind === 'dog' ? 'Dog: ' : 'Cat: ') + p.name).join(' · ')));
  return card;
}

export function mootCard(moot) {
  const card = document.createDocumentFragment(), head = el('div', 'map-card-head'), title = el('div');
  title.append(el('div', 'eyebrow', 'Moot in session'), el('h3', '', 'Village hall'));
  head.append(title);
  const business = el('div', 'map-card-part');
  business.append(el('strong', 'activity', `${moot.attendees.length} present · ${moot.quorum} needed`));
  for (const motion of moot.agenda) business.append(el('p', 'reason', motion.title));
  if (!moot.agenda.length) business.append(el('p', 'reason', 'The agenda is empty.'));
  const record = Object.assign(el('a', 'where', 'Open the roll call'), { href: mootLink(moot.id ?? 'moot-' + moot.at) });
  const footer = el('p', 'map-card-part');
  footer.append(record);
  card.append(head, business, footer);
  return card;
}

const buildingUses = {
  cobblerBench: 'Residents can ask for shoe repairs here and collect their re-soled pair when it’s ready.',
  alehouse: 'An evening meeting place, with a loft where an arriving family can lodge.',
  hall: 'A place for meals, company, lessons and the village moot.',
  oven: 'Bakers turn flour and firewood into bread for the village.',
  mill: 'The watermill grinds barley into flour for the bakers.',
  storehouse: 'Residents draw bread and other finished goods here for their households.',
  barn: 'The village keeps barley here. An arriving family can lodge here while it waits for a cottage.',
  granary: 'Adds space to the village’s common barley reserve.',
  workshop: 'A shared workplace for village crafts.',
  well: 'Water drawn here replenishes the common reserve.',
  orchard: 'Apple trees and, once a stand is built, a pair of straw hives.',
  pasture: 'The shepherd checks the flock and shears the grown sheep in dry weather.',
};

export const isCardBuilding = site => Boolean(site && (site.kind === 'landmark' || Object.hasOwn(buildingUses, site.kind)));

function houseStats(site, world) {
  const { supplies, capacity } = world;
  const reserve = item => Math.floor(supplies[item] ?? 0) + ' / ' + capacity[item];
  if (site.kind === 'storehouse') return [['Bread on shelves', reserve('bread')], ['Adult bread allowance per day', adultAllowance(world) + ' loaves'],
    ['Preserved portions', reserve('preserved')], ['Lengths of linen', reserve('cloth')], ['Pieces of leather', reserve('leather')],
    ...(Number.isFinite(capacity.willow) ? [['Bundles of willow rods', reserve('willow')]] : [])];
  if (site.kind === 'oven') return [['Common flour reserve', reserve('flour')], ['Common firewood reserve', reserve('wood')], ['Bread on Storehouse shelves', reserve('bread')]];
  if (site.kind === 'mill') return [['Common barley reserve', reserve('grain')], ['Common flour reserve', reserve('flour')]];
  if (site.kind === 'barn' || site.kind === 'granary') return [['Common barley reserve', reserve('grain')]];
  if (site.kind === 'well') return [['Common water reserve', reserve('water')]];
  if (site.kind === 'hall') return Object.entries(hallFoodNames).filter(([item]) => Number.isFinite(capacity[item]))
    .map(([item, name]) => [name, reserve(item)]);
  return [];
}

function roomDetails(card, room) {
  for (const [title, groups] of [['Inside now', room.inside], ['At the door', room.outside], ['On the way', room.coming]]) {
    if (!groups.length) continue;
    const part = el('div', 'map-card-part room-company');
    part.append(el('div', 'eyebrow', title));
    for (const group of groups) {
      const line = el('p', 'reason', group.names.join(', '));
      line.append(el('span', '', ' · ' + group.activity));
      part.append(line);
    }
    if (groups === room.inside && room.practice) part.append(el('p', 'reason', room.practice));
    card.append(part);
  }
  if (room.last) {
    const last = el('div', 'map-card-part');
    last.append(el('div', 'eyebrow', 'Last here · ' + room.last.when), el('p', 'reason', room.last.text));
    card.append(last);
  }
  if (room.board) {
    const part = el('div', 'map-card-part'), marks = el('div', 'room-letters');
    part.append(el('div', 'eyebrow', (room.board.earlier ? 'Last letter practice' : 'Practice board') + ' · ' + room.board.when), marks);
    for (const mark of room.board.marks) {
      const line = el('div', '', mark.name);
      line.append(el('span', '', mark.letters));
      if (mark.complete) line.append(el('small', '', 'Name complete'));
      marks.append(line);
    }
    card.append(part);
  }
}

export function buildingCard(site, { world, name, people, actors, room, lastMoot, round }) {
  const card = document.createDocumentFragment(), head = el('div', 'map-card-head'), title = el('div');
  if (site.kind === 'landmark') {
    title.append(el('h3', '', site.name), el('p', 'role', formatDate(site.minute) + ' · ' + formatTime(site.minute)));
    head.append(title);
    const maker = el('p', 'map-card-part', 'Made by ');
    maker.append(Object.assign(el('a', '', site.byName), { href: residentAtLink(site.by, site.minute) }));
    if (site.helpers?.length) maker.append(' with help from ' + site.helpers.join(', '));
    card.append(head, maker);
    if (useNote(site)) card.append(el('p', 'map-card-part', useNote(site)));
    card.append(Object.assign(el('a', 'where', 'Read how it was made'), { href: makingLink(site) }));
    return card;
  }
  room ??= roomAt(site, world, people);
  title.append(el('h3', '', name || site.name), el('p', 'role', room?.summary ?? buildingUses[site.kind]));
  head.append(title);
  card.append(head);
  const works = world.projects?.find(project => project.id === site.id);
  if (works?.upgrade) {
    const progress = Math.min(works.need, Math.floor(works.done)) + ' of ' + works.need + ' shifts';
    card.append(el('p','map-card-part',works.upgrade.level.name+' · '+progress+' · '+works.used+' of '+works.wood+' timber'));
    if (site.stage < 2) return card;
  }
  if (site.stage < 2) {
    const progress = works ? `${Math.min(works.need, Math.floor(works.done))} of ${works.need} shifts finished` : 'Under construction';
    card.append(el('p', 'map-card-part', progress));
    if (works?.kind === 'workshop') card.append(el('p', 'map-card-part', works.used + ' of ' + works.wood + ' bundles of wood used'));
    return card;
  }
  if (room) roomDetails(card, room);
  if (room?.customs?.length) {
    const roll = el('div', 'map-card-part');
    roll.append(el('div', 'eyebrow', 'Regulars'));
    for (const custom of room.customs.slice(0, 3)) {
      const row = el('p', 'reason');
      const [a, b] = custom.people;
      row.append(el('strong', '', custom.title), ' · ' + a.name + ' and ' + b.name,
        el('br'), custom.days + ' days together · Last ' + when(custom.last, world.minute));
      roll.append(row);
    }
    card.append(roll);
  }
  const stocks = houseStats(site, world);
  const rows = site.kind === 'hall' ? [] : stocks;
  const installed = world.improvements?.[site.id];
  if (installed) {
    const l = installed.level;
    const proposer = actors?.find(a=>a.id===installed.by);
    rows.push(['Improvement',l.name],['Completed',when(installed.minute,world.minute)]);
    if (proposer) rows.push(['Proposed by',proposer.name]);
    rows.push(['Full shift',l.minutes+' min · '+(l.kind==='workshop' ? l.output+' repair units'
      : l.kind==='oven' ? l.batches*5+' loaves for '+l.fuel+' wood' : l.batches*3+' flour')]);
    if (l.kind==='workshop') rows.push(['Daily repair limit',l.limit+' units · '+l.points+' points each']);
  }
  const { hives, shearing, jug, candle, bake } = world.crafts ?? {};
  if (site.kind === 'orchard') {
    rows.push(['Apple trees', world.smallholding?.orchard?.trees ?? 0]);
    if (hives) rows.push(['Straw hives', hives.count + ' set by ' + hives.name],
      ['Honey and wax', hives.last != null ? 'Gathered ' + when(hives.last, world.minute) : 'Awaiting the first harvest']);
  }
  if (site.kind === 'pasture' && shearing) rows.push(['Last shearing', shearing.count + ' bundles · ' + shearing.name + ' · ' + when(shearing.at, world.minute)]);
  if (site.kind === 'oven' && bake) rows.push([bake.feast + ' bread', 'Sweetened with honey by ' + bake.name + ' · ' + when(bake.at, world.minute)]);
  if (site.kind === 'alehouse' && jug?.site === site.id) rows.push(['Serving jug', 'Made by ' + jug.name],
    ['Condition', jug.uses === 0 ? 'Cracked handle' : jug.last == null ? 'Ready for company' : 'Last passed round ' + when(jug.last, world.minute)]);
  if (site.kind === 'hall' && candle) rows.push(['Beeswax candle', candle.until > world.minute
    ? 'Burning until ' + formatTime(candle.until, '12h') : 'Last lit ' + when(candle.at, world.minute)]);
  const condition = world.condition?.[site.id];
  if (Number.isFinite(condition)) rows.push(['Condition', Math.round(condition) + ' / 100']);
  if (!room && people.length) rows.push(['Here now', people.map(person => person.name).join(', ')]);
  if (site.kind === 'hall') {
    const moot = world.moot;
    if (moot) rows.unshift(moot.agenda ? ['Moot in session', moot.attendees.length + ' attended · ' + moot.quorum + ' needed']
      : ['Next moot', when(moot.at, world.minute)]);
    else if (round) rows.unshift(['Morning ballot round', round.attended + ' at the hall · ' + round.collected +
      ' by messenger · Due by noon on ' + formatDate(round.end, 'short')]);
    else if (lastMoot) {
      const record = el('p', 'map-card-part');
      record.append(Object.assign(el('a', 'where', 'Last moot · ' + formatDate(lastMoot.at, 'short')), { href: mootLink(lastMoot.id) }),
        el('span', 'reason', ' · ' + lastMoot.attendees.length + ' attended'));
      card.append(record);
    }
  }
  if (site.kind === 'cobblerBench') {
    const waiting = Object.values(world.helpRequests || {}).filter(order => order.job === cobblerJob && order.status === 'accepted').length;
    const ready = actors.filter(actor => actor.shoeRepairReady?.site === site.home).length;
    rows.push(['Repairs promised', waiting], ['Pairs ready to collect', ready]);
  }
  const trial = world.alehouseTrial;
  if (site.kind === 'alehouse' && trial?.site === site.id) {
    const current = trial.current, previous = trial.evenings.at(-1);
    const guests = count => count + (count === 1 ? ' guest' : ' guests');
    rows.push(['Trial keeper', trial.keeperName], ['Evenings held', trial.evenings.filter(item => item.status === 'held').length + ' of ' + ALEHOUSE_EVENINGS]);
    if (current) rows.push(['Hosted evening', guests(current.attendees.length) + ' so far']);
    else if (trial.nextAt != null) rows.push(['Next trial evening', when(trial.nextAt, world.minute)]);
    else {
      const review = trialReviewAt(trial);
      rows.push(['Trial', 'Complete']);
      if (review != null) rows.push(['Another trial', world.minute < review ? 'Can be proposed from ' + when(review, world.minute) : 'Open to a new proposal']);
    }
    if (previous) rows.push(['Last trial evening', previous.status === 'held'
      ? guests(previous.attendees.length) + ' · ' + previous.cups + (previous.cups === 1 ? ' cup served' : ' cups served')
      : 'Missed · ' + previous.reason]);
  }
  function statsList(items) {
    const stats = el('dl', 'map-card-part map-card-stats');
    for (const [label, value] of items) stats.append(el('dt', '', label), el('dd', '', value));
    return stats;
  }
  if (rows.length) card.append(statsList(rows));
  if (site.kind === 'hall') {
    const tools = Object.values(world.skillTools ?? {});
    if (tools.length) {
      const shared = el('details', 'map-card-part craft-stores');
      shared.append(el('summary', '', 'Shared tools and makers'), statsList(tools.map(tool =>
        [tool.name, tool.makerName + ' · ' + (tool.uses ? tool.uses + (tool.uses === 1 ? ' use left' : ' uses left') : 'Worn out')])));
      card.append(shared);
    }
  }
  if (site.kind === 'hall' && craftStock(world).length) {
    const materials = el('details', 'map-card-part craft-stores');
    materials.append(el('summary', '', 'Craft supplies and makers'), statsList(craftStock(world)));
    card.append(materials);
  }
  if (site.kind === 'hall' && stocks.length) {
    const stores = el('details', 'map-card-part hall-stores');
    stores.append(el('summary', '', 'Food at the hall'), statsList(stocks));
    card.append(stores);
  }
  const mootId = site.kind === 'hall' && round ? round.id
    : site.kind === 'hall' && world.moot ? world.moot.id ?? 'moot-' + world.moot.at
    : site.kind === 'alehouse' && trial?.site === site.id ? trial.mootId : null;
  if (mootId) {
    const record = el('p', 'map-card-part');
    record.append(Object.assign(el('a', 'where', site.kind === 'hall' ? 'Moot record' : 'Trial’s moot record'), { href: mootLink(mootId) }));
    card.append(record);
  }
  if (site.kind === 'alehouse' && trial?.site === site.id && trial.previous?.mootId) {
    const previous = el('p', 'map-card-others'), held = trial.previous.evenings.filter(e => e.status === 'held');
    previous.append(Object.assign(el('a', '', 'Previous trial'), { href: mootLink(trial.previous.mootId) }),
      ' · ' + trial.previous.keeperName + ' held ' + held.length + ' of ' + ALEHOUSE_EVENINGS + ' evenings.');
    card.append(previous);
  }
  if (site.kind === 'cobblerBench') {
    const cobbler = actors.find(actor => actor.id === COBBLER_ID);
    if (cobbler) {
      const owner = el('p', 'map-card-part');
      owner.append(Object.assign(el('a', 'where', cobbler.name + ' · part-time cobbler'), { href: residentLink(cobbler) }));
      card.append(owner);
    }
  }
  return card;
}

// What the chronicle holds for one spot on the map, newest first. place is the id of a named place, if any.
export function eventCard(events, { names = {}, minute = 0, place } = {}) {
  const card = document.createDocumentFragment(), head = el('div', 'map-card-head'), title = el('div');
  title.append(el('div', 'eyebrow', 'From the chronicle'), el('h3', '', names[place]?.name ? 'At ' + names[place].name : 'Out of doors'));
  head.append(title);
  card.append(head);
  for (const e of events) {
    const part = el('div', 'map-card-part'), text = el('p', 'memory-text');
    text.append(el('span', 'kind kind-' + e.type, kinds[e.type] || e.type), document.createTextNode(e.text));
    part.append(el('time', 'journal-time', when(e.minute, minute)), text);
    if (e.account) part.append(el('p', 'civic-account', 'Model-written account · ' + e.account));
    card.append(part);
  }
  return card;
}
