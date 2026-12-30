import { agendaTitle, BYLAWS, concerns, isLodger, mootBusiness, WORKS } from './civic.mjs';
import { remember, memoryKey } from './memory.mjs';
import { attendanceOption, canSpareTime, commitmentsOn, definite, editionOf as edition, noteCommitment,
  saltPurpose, setAttendance } from './commitments.mjs';
import { canContact, canSpeakHere, missedConversation } from './exchanges.mjs';
import { introduce } from './interests.mjs';
import { offerUpgrades, upgradeBenefit } from './building-upgrades.mjs';
import { fairMotion } from './salmon-fair.mjs';
import { saltMotions } from './salt.mjs';
import { placeAt } from './roads.mjs';
import { isFamilyCottage } from './families.mjs';
import { daysWaiting, SPARE_COTTAGE, uncoveredHouseholds } from './housing.mjs';
import { tooIll } from './lives.mjs';
import { agencyLevel } from './agency-mode.mjs';
import { dateOf } from './calendar.mjs';
import { farmOutlook, roomForField } from './farm-outlook.mjs';
import { catalogFor, progress, skillsOn } from './skills.mjs';
import { ALEHOUSE_EVENINGS, ALEHOUSE_MOTION, MIN_ALEHOUSE_FOOD_DAYS, alehouseJobs, alehouseProposal } from './alehouse.mjs';

// An issue can return to the moot. A witness to last year's motion knows nothing of this one yet.
const accountOf = (actor, p) => actor.observations?.civic?.[edition(p)];
const farmer = actor => ['harvest', 'mill'].includes(actor.trade);
const nearby = (a, b) => Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) <= 3;
const siteOf = (actor, map) => placeAt(map, [actor.position.x, actor.position.y])?.id ?? null;

function motionsFor(actor, world) {
  const motions = world.proposals || [];
  if (!world.moot?.attendees?.includes(actor.id)) return motions;
  // Business that was read aloud stays on this voter's ballot until the moot ends.
  return [...motions, ...world.moot.agenda.filter(item => !motions.some(p => edition(p) === edition(item)))];
}

function terms(p) {
  if (p.kind==='fair') return {market:p.year};
  const work = p.saltWork || p.upgrade || p.workshop || p.clearing || WORKS[p.kind];
  if (p.kind === ALEHOUSE_MOTION) return { evenings: ALEHOUSE_EVENINGS, weeklyOn: 'Saturday', suppliesPerEvening: alehouseJobs.brewAle.takes,
    keeper: p.keeperName || p.by, minFoodDays: MIN_ALEHOUSE_FOOD_DAYS };
  return work ? { shifts: work.need, wood: work.wood, ...(p.upgrade && { benefit:upgradeBenefit(p.upgrade.level) }) }
    : { adultBread: BYLAWS[p.kind].adultBread };
}

function termsText(claim) {
  if (claim.market) return 'a communal stall for crafted goods only at the '+claim.market+' Salmon Festival, with proceeds going to village stores';
  if (claim.evenings) return 'one small batch each Saturday for three weeks, using a measure of barley, a bucket of water and a bundle of wood per batch while keeping two days of food in reserve';
  return claim.adultBread != null ? claim.adultBread + ' loaves a day per adult'
    : claim.shifts + ' shifts of work and ' + claim.wood + ' bundles of wood' +
      (claim.benefit ? (/^[A-Z]/.test(claim.benefit) ? '. ' + claim.benefit.replace(/\.$/, '') : ' for ' + claim.benefit) : '');
}

function rememberNews(actor, p, state, news, text, speaker) {
  actor.observations ??= {};
  const book = actor.observations.civic ??= {};
  const current = new Set(motionsFor(actor, state.world).map(edition));
  for (const key of Object.keys(book)) if (!current.has(key)) delete book[key];
  const minute = state.world.minute;
  const observation = actor.id + ':' + ((actor.memorySeq || 0) + 1);
  news = { ...news, chain: [...news.chain, { resident: actor.id, minute, observation }] };
  remember(actor, minute, text, [...new Set([speaker.id, actor.id])], 'observation', {
    source: news.source, concern: p.key, civicNews: news,
    ...(speaker !== actor && { toldBy: speaker.id }), place: news.place ?? null,
  });
  book[edition(p)] = news;
  p.heard ??= [];
  if (!p.heard.includes(actor.id)) p.heard.push(actor.id);
  return news;
}

// The old proposal lists say who raised, backed or heard the matter. They kept neither the
// witness chain nor a record of terms read aloud. Record the recovery now, without backdating it.
export function normalizeCivicNews(state) {
  for (const p of state.world.proposals || []) {
    if (p.positions) continue;
    p.positions = {};
    const known = new Set([p.by, ...(p.supporters || []), ...(p.heard || [])]);
    for (const actor of state.actors) {
      if (!known.has(actor.id)) continue;
      const title = agendaTitle(p, state);
      const news = rememberNews(actor, p, state, { title, proposedBy: p.by, raised: p.since,
        origin: 'earlier proposal record', source: 'earlier proposal record', witness: null, observed: null,
        claim: null, chain: [] }, 'The earlier proposal record names ' + actor.name +
        ' among those who knew of the motion for ' + title + '.', actor);
      if (p.supporters?.includes(actor.id)) p.positions[actor.id] = { position: 'support',
        source: news.origin, minute: null, traceId: null, observationKeys: news.chain.map(hop => hop.observation) };
    }
  }
}

// Reading the motion at the hall also lets someone check a figure that came by word of mouth.
export function witnessProposal(actor, p, state, { speaker = actor, place, traceId, announcement, messenger } = {}) {
  const prior = accountOf(actor, p);
  if (prior?.source === 'witnessed') return prior;
  const title = agendaTitle(p, state), claim = terms(p);
  if (p.saltWork && commitmentsOn(state.world)) claim.benefit = saltPurpose(p.saltWork.key, state.world);
  const news = { title, proposedBy: p.by, raised: p.since, witness: actor.id, observed: state.world.minute,
    source: 'witnessed', claim, chain: [], ...(place && { place }), ...(traceId != null && { traceId }) };
  if (p.grainCount) news.grainCount = { ...p.grainCount };
  if (messenger) news.deliveredBy = messenger;
  // The reading settles the official terms. Keep what this voter heard on the way to the hall too.
  if (prior) news.previousReport = { claim: prior.claim, chain: prior.chain, toldBy: prior.toldBy,
    source: prior.source, ...(prior.origin && { origin: prior.origin }), witness: prior.witness };
  const text = announcement || (messenger ? messenger + ' brought ' + actor.name + ' the motion for ' :
    actor.name + ' witnessed the motion for ') + title + ', calling for ' + termsText(claim) + '.';
  return rememberNews(actor, p, state, news, text, speaker);
}

// Called only at a real encounter. A second-hand estimate can gain four shifts in the telling.
// The motion and the first witness's observation keep their original figures.
export function shareProposalNews(a, b, state, random) {
  if (!nearby(a, b)) return null;
  for (const [speaker, listener] of [[a, b], [b, a]]) {
    for (const p of state.world.proposals) {
      const prior = accountOf(speaker, p);
      if (!prior || prior.chain.some(hop => hop.resident === listener.id)) continue;
      const known = accountOf(listener, p);
      if (known && (known.claim || !prior.claim) && known.chain.length <= prior.chain.length + 1) continue;
      if (known?.claim && !prior.claim) continue;
      const claim = prior.claim && { ...prior.claim };
      if (prior.source === 'told' && claim?.shifts != null && random() < 0.15) claim.shifts += 4;
      const text = speaker.name + ' told ' + listener.name + ' about the motion for ' + prior.title +
        (claim ? ', reckoned at ' + termsText(claim) : '') + '.';
      const { previousReport, ...report } = prior;
      const news = rememberNews(listener, p, state, { ...report, source: 'told', claim,
        toldBy: speaker.id, place: siteOf(speaker, state.map) }, text, speaker);
      return { key: p.key, text, listenerId: listener.id, details: { civic: 'news', proposalKey: p.key, title: prior.title, news } };
    }
  }
  return null;
}

export function civicContext(actor, world, menu) {
  const reports = motionsFor(actor, world).flatMap(p => {
    // Keep the full trail of witnesses for a position, meeting or vote. Once
    // a resident has spoken, routine errands don't need the same trial terms.
    if (menu && (p.kind === ALEHOUSE_MOTION || world.happenings) && ![...menu.values()].some(action =>
      action.proposalKey === p.key || action.kind === 'meeting')) return [];
    const news = accountOf(actor, p);
    return news ? [{ proposalKey: p.key, ...news, ownPosition: p.positions?.[actor.id]?.position || null }] : [];
  });
  let grain = actor.observations?.grain;
  if (grain && menu && agencyLevel(world) >= 2 && world.minute - grain.minute >= 1440) {
    grain = reports.length || [...menu.values()].some(a => a.kind === 'ballot') ? { ...grain, historical: true } : null;
  }
  return { ...(reports.length && { civicNews: reports }), ...(grain && { lastGrainCount: grain }) };
}

export function civicObservationKeys(actor, world, menu) {
  const { civicNews = [], lastGrainCount } = civicContext(actor, world, menu);
  return [...new Set([lastGrainCount?.observation, ...civicNews.flatMap(news => [news.grainCount?.observation,
    ...[...news.chain, ...(news.previousReport?.chain || [])].map(hop => hop.observation)])].filter(Boolean))];
}

function possibleMotions(actor, state) {
  const { world, actors } = state;
  const motions = [];
  const add = (kind, localScore, key = kind, details = {}) => {
    if (world.cooldown?.[key] > world.minute || world.proposals.some(p => p.key === key) ||
        world.projects.some(p => p.key === key)) return;
    motions.push({ key, kind, localScore, ...details });
  };
  const grain = actor.observations?.grain;
  const shortage = item => actor.memories.some(m => m.shortage === item && world.minute - m.minute <= 2880);
  const recentGrain = grain && world.minute - grain.minute <= 2880 ? grain : null;
  const lowGrain = shortage('grain') || Boolean(recentGrain && recentGrain.grain < actors.length);
  const knownWorld = { ...world, supplies: { ...world.supplies, grain: recentGrain?.grain ?? 0 },
    capacity: { ...world.capacity, grain: recentGrain?.capacity ?? world.capacity.grain },
    strain: { ...world.strain, grain: lowGrain ? 2 : 0 } };
  if (world.agriculture?.enabled && farmer(actor)) {
    const plan = world.agriculture.planning, date = dateOf(world.minute);
    if (world.fieldEstimate?.day !== date.villageDay || world.fieldEstimate.plan !== JSON.stringify(plan)) {
      knownWorld.fieldEstimate = plan.months.includes(date.month) && roomForField(state) ? farmOutlook(state) : null;
    }
  }
  let waiting;
  for (const c of concerns(actor, { ...state, world: knownWorld })) {
    // Public buildings and the number of neighbours can ground a case. A case about a reserve
    // also needs something this resident has handled or heard about.
    if (c.kind === 'cottage' && c.key !== SPARE_COTTAGE && !isFamilyCottage(c.key)) {
      waiting ??= uncoveredHouseholds(state);
      const owner = waiting.find(a => c.key === 'cottage:' + a.id);
      if (owner) add(c.kind, c.weight, c.key, { waitingDays: daysWaiting(owner, world.minute) });
      continue;
    }
    if (c.kind === 'field' && !farmer(actor)) continue;
    if (c.kind === 'field' && world.agriculture?.enabled) {
      const { shifts, wood, crew } = world.agriculture.planning;
      add(c.kind, c.weight, c.key, { clearing: { need: shifts, wood, crew },
        estimate: c.claim.startsWith('that ') ? 'I worry ' + c.claim + '.' : c.claim });
      continue;
    }
    if (c.kind === 'granary' && (!farmer(actor) || !recentGrain)) continue;
    if (c.kind === 'well' && (actor.trade !== 'draw' || (world.capacity.water >= actors.length * 2 && !shortage('water')))) continue;
    if (c.kind === 'oven' && (actor.trade !== 'bake' || (world.capacity.bread >= actors.length * 2 && !shortage('bread')))) continue;
    if (c.kind === 'alehouse' && !actor.traits.includes('gregarious')) continue;
    add(c.kind, c.weight, c.key);
  }
  if (!tooIll(actor)) offerUpgrades(actor,state,add);
  if (world.saltPlan?.enabled && !tooIll(actor)) saltMotions(actor,state,add);
  const fair=world.festival?.fair && !tooIll(actor) && fairMotion(world);
  if (fair) add('fair',fair.score,fair.key,{year:fair.year});
  if (world.bylaws?.allowance == null) add('allowance', actor.trade === 'keep' ? 50 : 20);
  const site = !tooIll(actor) && alehouseProposal(actor, state);
  if (site) add(ALEHOUSE_MOTION, 64, ALEHOUSE_MOTION, { site });
  if (skillsOn(world) && !tooIll(actor)) {
    for (const spec of catalogFor(world).values()) {
      let earned;
      for (const node of spec.nodes) {
        if (node.benefit?.kind !== 'building') continue;
        earned ??= progress(actor, spec).earned;
        if (!earned.has(node.id)) continue;
        const skillBuilding = spec.id + '/' + node.id;
        if (state.map.places.some(p => p.skillBuilding === skillBuilding)) continue;
        const { name, wood, shifts } = node.benefit;
        add('workshop', 60, 'workshop:' + skillBuilding, { workshop: { skillBuilding, name, wood, need: shifts } });
      }
    }
  }
  return motions.sort((a, b) => b.localScore - a.localScore);
}

const positions = { support: 'Speaking for', oppose: 'Speaking against', undecided: 'Reserving judgment on' };

function localPosition(actor, p, news, state) {
  if (p.kind === 'cottage' && farmer(actor) && state.world.proposals.some(other => other.kind === 'field' && accountOf(actor, other))) return 'oppose';
  if (p.kind === 'field' && isLodger(actor, state.map)) return 'oppose';
  if (news.source === 'told' && news.claim?.shifts > 30 && actor.traits.includes('reserved')) return 'undecided';
  return 'support';
}

function planFor(actor, state) {
  const w = state.world;
  if (!commitmentsOn(w) || !w.moot || w.moot.at - w.minute <= 40 || w.moot.at - w.minute > 13 * 60) return;
  return attendanceOption(actor, state, mootBusiness(state));
}

const discovery = { spring: ['house', 'the brine spring'], seam: ['mine', 'the rock salt seam'] };
function firstHand(actor, w, site) {
  const found = actor.observations?.[site];
  if (!found || !w.saltPlan?.enabled || !w.salt?.[site] || !Object.hasOwn(discovery, site)) return;
  const [work] = discovery[site];
  if (w.salt.built[work] || actor.agency?.reported?.[site] === found.minute || found.minute > w.minute ||
      w.minute - found.minute > 7 * 1440 || w.projects.some(p => p.key === 'salt:' + work) ||
      w.proposals.some(p => p.key === 'salt:' + work)) return;
  return found;
}

// Residents can spend time making their case. Only the chosen listener
// learns the argument. A report never qualifies them as a site witness.
export function appealChoice(actor, state, add) {
  const { world: w, actors, map } = state;
  if (!commitmentsOn(w) || (!w.proposals.length && !w.salt?.spring) || w.ballotRound || w.moot?.agenda ||
      w.minute % 1440 < 420 || w.minute % 1440 >= 1140 || !canSpareTime(actor, w) ||
      actor.agency?.appealDay === Math.floor(w.minute / 1440)) return;
  const nearby = b => b !== actor && !b.child && canSpeakHere(actor, b) && canContact(actor, b, w.minute) &&
    b.action.phase !== 'travelling';
  // A discovery can be shared even if work must wait for a better meal.
  for (const [site, [work, what]] of Object.entries(discovery)) {
    const found = firstHand(actor, w, site);
    if (!found) continue;
    const friend = actors.find(b => nearby(b) && !b.observations?.[site] && !b.agency?.heardFind?.[site]);
    if (!friend) continue;
    const label = 'Tell ' + friend.name + ' about ' + what + ' I saw on the fell';
    add(['social', friend.id, 'find', site, found.minute].join(':'), {
      kind: 'conversation', verb: 'tellFind', appeal: { site, minute: found.minute }, friendId: friend.id,
      proposalKey: 'salt:' + work, label, onSpot: true, target: siteOf(actor, map), remaining: 10,
      describe: label + '. ' + saltPurpose(work, w)
    }, 44, 'I could let a neighbour know what I saw.');
    return;
  }
  for (const p of w.proposals) {
    const stance = p.positions?.[actor.id], news = accountOf(actor, p);
    if (!definite(stance?.position) || !news?.claim || stance.appeals?.length >= 2 || p.presumed) continue;
    const choices = actors.filter(b => !p.positions?.[b.id] && !stance.appeals?.includes(b.id) && nearby(b));
    const friend = choices.sort((a, b) => Number(!!accountOf(a, p)) - Number(!!accountOf(b, p)) ||
      (actor.relationships[b.id] ?? 0) - (actor.relationships[a.id] ?? 0))[0];
    if (!friend) continue;
    const label = 'Make the case ' + (stance.position === 'support' ? 'for ' : 'against ') + news.title + ' to ' + friend.name;
    const appeal = { since: p.since, position: stance.position, source: news.chain.at(-1).observation };
    add(['social', friend.id, 'appeal', edition(p), appeal.source].join(':'), {
      kind: 'conversation', verb: 'appeal', appeal, proposalKey: p.key, friendId: friend.id, label, onSpot: true,
      target: siteOf(actor, map), remaining: 10, describe: label + '. They can make up their own mind.'
    }, 38, 'I have spoken on this motion and can explain my reasons.');
    return;
  }
}

export function finishAppeal(actor, state, emit) {
  const { world: w } = state, { appeal, proposalKey, friendId, decisionTraceId } = actor.action;
  if (!commitmentsOn(w) || w.ballotRound || w.moot?.agenda) return;
  const day = Math.floor(w.minute / 1440);
  if (actor.agency?.appealDay === day) return;
  (actor.agency ??= {}).appealDay = day;
  const friend = state.actors.find(b => b.id === friendId);
  if (!friend || !canSpeakHere(actor, friend)) return missedConversation(actor, w.minute, emit, 'they did not meet');
  if (appeal.site) {
    const found = firstHand(actor, w, appeal.site);
    if (!found || found.minute !== appeal.minute || friend.observations?.[appeal.site] || friend.agency?.heardFind?.[appeal.site]) return;
    const [work, what] = discovery[appeal.site];
    const text = actor.name + ' told ' + friend.name + ' about ' + what + ' on the fell. ' + saltPurpose(work, w);
    const ids = [actor.id, friend.id], site = siteOf(actor, state.map);
    remember(friend, w.minute, text, ids, 'social', { toldBy: actor.id, concern: proposalKey, place: site });
    remember(actor, w.minute, text, ids, 'social', { concern: proposalKey, place: site });
    (actor.agency.reported ??= {})[appeal.site] = found.minute;
    const received = (friend.agency ??= {}).heardFind ??= {};
    received[appeal.site] = { by: actor.id, minute: w.minute, evidence: memoryKey(friend, friend.memories.at(-1)) };
    if (appeal.site === 'spring') introduce(friend, 'explore', w.minute, actor.name + ' told me about a spring on the fell.');
    for (const a of [actor, friend]) noteCommitment(a, w, proposalKey, 'reported', text);
    actor.lastChat = friend.lastChat = w.minute;
    emit('civic', text, ids, { civic: 'discovery', proposalKey, traceId: decisionTraceId ?? null }, site);
    return;
  }
  const p = w.proposals.find(p => p.key === proposalKey && p.since === appeal.since);
  const position = p?.positions?.[actor.id], news = p && accountOf(actor, p);
  if (!news?.claim || news.chain.at(-1).observation !== appeal.source || position?.position !== appeal.position ||
      position.appeals?.includes(friendId) || position.appeals?.length >= 2 || p.positions[friendId]) return;
  const ids = [actor.id, friend.id], site = siteOf(actor, state.map);
  const reason = { well: 'Another well would bring water closer to home.', field: 'Another strip of barley could feed more households.',
    oven: 'A second oven could shorten the wait for bread.', granary: 'A granary would keep grain dry through winter.',
    woodshed: 'Another covered stack would let us lay in an extra day of firewood before a frost.',
    cottage: 'Another roof would give a household a home.', allowance: 'Households could draw more bread each morning.' };
  const argument = position.position === 'support' ? news.claim.benefit || reason[p.kind] || 'They discussed the terms of the motion.' :
    news.claim.wood ? 'The timber might be needed elsewhere.' : 'The village has other needs to weigh.';
  const text = actor.name + ' made the case ' + (position.position === 'support' ? 'for ' : 'against ') +
    news.title + ' to ' + friend.name + '. ' + argument.replace(/\.?$/, '.');
  const details = { civic: 'appeal', proposalKey, position: position.position, traceId: decisionTraceId ?? null };
  const known = accountOf(friend, p);
  if (!known && !news.chain.some(hop => hop.resident === friendId)) {
    const { previousReport, ...report } = news;
    rememberNews(friend, p, state, { ...report, claim: { ...news.claim }, source: 'told', toldBy: actor.id,
      place: site }, text, actor);
  } else remember(friend, w.minute, text, ids, 'social', { toldBy: actor.id, concern: p.key, ...details });
  remember(actor, w.minute, text, ids, 'social', { concern: p.key, ...details });
  (position.appeals ??= []).push(friendId);
  noteCommitment(actor, w, p.key, 'appeal', text);
  actor.lastChat = friend.lastChat = w.minute;
  emit('civic', text, ids, details, site);
}

export function civicChoices(actor, state, menu) {
  const target = siteOf(actor, state.map);
  const option = planFor(actor, state);
  if (option) {
    const { id, ...action } = option;
    menu.set(id, { ...action, target });
  }
  for (const p of possibleMotions(actor, state)) {
    const title = agendaTitle(p, state);
    const revision = p.saltWork ? state.world.saltRevision : p.upgrade ? state.world.buildingRevision : p.workshop && state.world.skillRevision;
    menu.set('civic:raise:' + p.key + (revision ? ':r' + revision : ''), {
      kind: 'civic', verb: 'raise', proposalKey: p.key, proposalKind: p.kind,
      ...(p.workshop && { skillRevision: revision ?? 0 }),
      ...(p.upgrade && { buildingRevision: revision ?? 0 }),
      ...(p.saltWork && { saltRevision: revision ?? 0 }),
      ...(p.clearing && { clearing: p.clearing }),
      label: 'Proposing ' + title + ' to the moot', onSpot: true, target, remaining: 1,
      localScore: p.localScore, reason: p.kind === ALEHOUSE_MOTION
        ? 'I have spent time at the alehouse and can volunteer to host. ' + termsText(terms({ ...p, by: actor.id })) + '.'
        : p.kind==='fair' ? 'We could agree to '+termsText(terms(p))+'.'
        : p.kind === 'woodshed' ? 'I stacked wood beyond the shelter. Another day of winter cover would take ' + termsText(terms(p)) + '.'
        : p.clearing ? p.estimate + ' Clearing would take ' + termsText(terms(p)) + '.'
        : p.upgrade || p.saltWork ? 'The proposal calls for ' + termsText(terms(p)) + '.'
        : p.workshop ? 'I can ask the village for ' + termsText(terms(p)) + ' to build it.'
        : p.key === SPARE_COTTAGE ? 'The last cottage is taken. We could build one before the next arrival.'
        : p.waitingDays != null ? 'There is no cottage free. The household has waited ' + p.waitingDays + (p.waitingDays === 1 ? ' day.' : ' days.')
        : 'I can bring this matter before the village.' });
  }
  for (const p of state.world.proposals) {
    const news = accountOf(actor, p);
    if (!news || p.positions?.[actor.id] || state.world.ballotRound?.agenda.some(i => edition(i) === edition(p))) continue;
    const preference = localPosition(actor, p, news, state);
    // A better report received while the decision was in flight requires a new choice.
    const reportKey = news.chain.at(-1).observation;
    for (const [position, label] of Object.entries(positions)) {
      menu.set('civic:position:' + edition(p) + ':' + reportKey + ':' + position, { kind: 'civic', verb: 'position',
        proposalKey: p.key, since: p.since, position, label: label + ' ' + news.title,
        onSpot: true, target, remaining: 1, localScore: position === preference ? 76 : 10,
        reason: 'I have heard the motion and can give my view.',
        observationKeys: [news.grainCount?.observation, ...news.chain.map(hop => hop.observation)].filter(Boolean) });
    }
  }
}

export function enactCivicChoice(actor, state, emit) {
  const { world } = state, action = actor.action;
  if (action.verb === 'planAttendance' || action.verb === 'cancelAttendance') {
    const option = planFor(actor, state);
    if (option && ['verb','at','proposalKey','since','position'].every(key => option[key] === action[key])) {
      setAttendance(actor, world, option, emit);
    }
    return;
  }
  let p = world.proposals.find(p => p.key === action.proposalKey);
  const traceId = action.decisionTraceId ?? null;
  if (action.verb === 'raise') {
    const motion = possibleMotions(actor, state).find(m => m.key === action.proposalKey && m.kind === action.proposalKind);
    if (!motion) return;
    // Reject an outdated invitation. Once raised, the motion keeps its
    // original terms through the vote and any subsequent construction.
    if (motion.workshop && action.skillRevision !== (world.skillRevision ?? 0)) return;
    if (motion.upgrade && action.buildingRevision !== (world.buildingRevision ?? 0)) return;
    if (motion.saltWork && action.saltRevision !== (world.saltRevision ?? 0)) return;
    if (motion.kind === 'field' && JSON.stringify(motion.clearing) !== JSON.stringify(action.clearing)) return;
    p = { key: motion.key, kind: motion.kind, by: actor.id, since: world.minute, supporters: [], heard: [], positions: {},
      ...(motion.workshop && { workshop: motion.workshop }),
      ...(motion.kind==='fair' && {year:motion.year}),
      ...(motion.saltWork && {saltWork:motion.saltWork}),
      ...(motion.upgrade && { upgrade: structuredClone(motion.upgrade) }),
      ...(motion.clearing && { clearing: motion.clearing, estimate: motion.estimate }),
      ...(motion.site && { site: motion.site, keeperName: actor.name }) };
    if (['granary', 'field'].includes(p.kind) && actor.observations?.grain) p.grainCount = { ...actor.observations.grain };
    world.proposals.push(p);
  } else if (action.verb !== 'position' || !Object.hasOwn(positions, action.position) ||
      !p || p.since !== action.since || !accountOf(actor, p) || p.positions?.[actor.id] ||
      world.ballotRound?.agenda.some(i => edition(i) === edition(p))) return;
  const raised = action.verb === 'raise';
  const position = raised ? 'support' : action.position;
  const title = agendaTitle(p, state);
  const observationKeys = action.observationKeys || (p.grainCount ? [p.grainCount.observation] : []);
  p.positions ??= {};
  p.positions[actor.id] = { position, minute: world.minute, traceId, observationKeys };
  p.supporters = (p.supporters || []).filter(id => id !== actor.id);
  if (position === 'support') p.supporters.push(actor.id);
  const details = { civic: raised ? 'proposal' : 'position', proposalKey: p.key, title, position, traceId, observationKeys };
  const words = raised ? ' put forward ' : position === 'support' ? ' spoke for ' : position === 'oppose' ? ' spoke against ' : ' reserved judgment on ';
  const cited = raised && p.grainCount ? ', citing a count of ' + p.grainCount.grain + ' measures of barley' : '';
  const text = actor.name + words + title + (raised ? ', calling for ' + termsText(terms(p)) : '') + cited + '.'
    + (raised && p.kind === ALEHOUSE_MOTION ? ' ' + actor.name + ' volunteered to keep the alehouse for the trial.' : '');
  const witnesses = [actor];
  if (raised) witnessProposal(actor, p, state, { traceId, place: action.target, announcement: text });
  if (raised) for (const other of state.actors) {
    if (other === actor || other.action.kind === 'rest' || other.action.phase === 'travelling' || !nearby(actor, other)) continue;
    witnessProposal(other, p, state, { speaker: actor, place: action.target, traceId, announcement: text });
    witnesses.push(other);
  }
  if (!raised) remember(actor, world.minute, text, [actor.id], 'social', { ...details, concern: p.key });
  if (commitmentsOn(world) && definite(position)) {
    p.positions[actor.id].evidence = memoryKey(actor, actor.memories.at(-1));
    noteCommitment(actor, world, p.key, raised ? 'raised' : position, text, p);
  }
  emit('civic', text, witnesses.map(person => person.id), details, action.target);
  return details;
}
