// How the village changes itself. Residents voice concerns that come from their own circumstances,
// win neighbours over in conversation, settle the matter at a moot, and then build what was agreed.
import { dist, clamp } from './geom.mjs';
import { finishUpgrade, viableUpgrade } from './building-upgrades.mjs';
import { fairMotion } from './salmon-fair.mjs';
import { finishSaltWork, saltWorkOpen } from './salt.mjs';
import { fadeFell } from './fell-paths.mjs';
import { place, placesOf, addNode, addEdge, walkLength, clearWalk, touch, route, walkingSegment } from './roads.mjs';
import { FIELD_NAMES, addPlace, pickLot, extendLane, fieldSite } from './sites.mjs';
import { householdHead, isLodger } from './households.mjs';
import { BARLEY_YIELD, GRANARY, NEAR_FULL, foodDays, mouths, ripen } from './stores.mjs';
import { winterGrainTarget } from './nutrition.mjs';
import { breadJobs, VILLAGE_DAY_MINUTES as DAY } from './commodities.mjs';
import { signRoll } from './schooldays.mjs';
import { witnessProposal } from './civic-news.mjs';
import { commitmentsOn, editionOf, noteCommitment, roundsOn } from './commitments.mjs';
import { adjournForMorning, awaitingBallot, collectionVisit, electorate, visitVoters, withdrawn } from './moot-round.mjs';
import { weatherAt } from './seasons.mjs';
import { dateOf } from './calendar.mjs';
import { approvals, farmOutlook, roomForField } from './farm-outlook.mjs';
import { familyCottageNeeded, isFamilyCottage, lodgingFamilyOf, lodgingName, moveFamilyIn } from './families.mjs';
import { daysWaiting, moveLodgersIn, needsSpare, SPARE_COTTAGE, uncoveredHouseholds } from './housing.mjs';
import { ALEHOUSE_MOTION, enactAlehouseTrial, viableAlehouseMotion } from './alehouse.mjs';
import { postWoodPlan, stackWood } from './firewood.mjs';

// Shifts of labour and bundles of wood each kind of work needs.
export const WORKS = {
  salt: { crew: 3 },
  upgrade: { crew: 3 },
  workshop: { crew: 3 }, // The motion records the name and bill the village votes on.
  cottage: { need: 22, wood: 10, crew: 3, a: 'a cottage', the: 'the cottage' },
  field: { need: 16, wood: 0, crew: 4, a: 'a new field', the: 'the new field' },
  granary: { need: 30, wood: 12, crew: 4, a: 'a granary', the: 'the granary' },
  woodshed: { need: 8, wood: 4, crew: 2, a: 'an extra covered stack at the coppice', the: 'the woodshed extension' },
  well: { need: 14, wood: 4, crew: 2, a: 'another well', the: 'the new well' },
  oven: { need: 18, wood: 5, crew: 3, a: 'a bakehouse', the: 'the bakehouse' },
  alehouse: { need: 34, wood: 14, crew: 4, a: 'an alehouse', the: 'the alehouse' },
};
const ALEHOUSES = ['The Barley Mow', 'The Plough', 'The Green Man', 'The Wheatsheaf'];
const PATH_WEAR = 12;
const dayLength = 1440;
const attendanceWindow = 40;
// A booked Saturday at the alehouse needs its keeper and guests. Call a new
// moot on the next free evening, without moving any meeting already announced.
function eveningMoot(world, earliest) {
  let at = earliest - earliest % dayLength + 19 * 60;
  if (at < earliest) at += dayLength;
  const opening = world.alehouseTrial?.nextAt;
  if (opening != null && Math.floor(at / dayLength) === Math.floor(opening / dayLength)) at += dayLength;
  return at;
}

function mootDate(at, minute) {
  const days = Math.floor(at / dayLength) - Math.floor(minute / dayLength);
  return days === 0 ? 'this evening' : days === 1 ? 'tomorrow evening' : 'in two evenings';
}

export const BYLAWS = { allowance: { a: 'a daily bread allowance of one and a half loaves per adult', adultBread: 1.5 } };
export { isLodger };
export { remember } from './memory.mjs';
import { remember } from './memory.mjs';
export const slots = actors => 1 + Math.floor(actors.length / 10);
const namedCottage = p => p.kind === 'cottage' && p.key !== SPARE_COTTAGE && !isFamilyCottage(p.key);
export const backersNeeded = (p, actors) => namedCottage(p) ? 0
  : p.kind === 'cottage' ? Math.max(2, Math.ceil(actors.length / 4)) : Math.max(3, Math.ceil(actors.length / 3));
const wantsSpare = state => needsSpare(state) && !familyCottageNeeded(state);
const ownerOf = (proposal, state) => state.actors.find(a => 'cottage:' + a.id === proposal.key);
function cottageNeeded(p, state) {
  if (p.key === SPARE_COTTAGE) return wantsSpare(state);
  if (isFamilyCottage(p.key)) return familyCottageNeeded(state) === p.key;
  return uncoveredHouseholds(state).some(a => 'cottage:' + a.id === p.key);
}
const lane = (map, site) => map.roads[site.road]?.name;
const whereabouts = (map, site) => lane(map, site) ? ' on ' + lane(map, site) : '';

// Long-run land limit. A traveller also needs a safe near-term food outlook.
export const fieldsFeed = map => map.places.filter(p => p.kind === 'field').length * 6.5 * BARLEY_YIELD;

// What this resident would change about the village, strongest first.
export function concerns(actor, state) {
  const { world, actors, map } = state;
  const out = [], pop = actors.length;
  const add = (key, weight, claim) => {
    if (weight < 25 || world.cooldown[key] > world.minute || world.projects.some(p => p.key === key)) return;
    out.push({ key, kind: key.split(':')[0], weight, claim });
  };
  if (isLodger(actor, map)) {
    // A couple lodging together ask once, for the family.
    const spouse = actors.find(a => a.id === actor.spouse), sharing = spouse && isLodger(spouse, map);
    const lodging = place(map, actor.home), children = world.cottages?.[actor.home]?.children?.length || 0;
    if (!sharing || actor.id < spouse.id) add('cottage:' + actor.id, sharing ? 95 : 90, actor.home === 'storehouse' ? 'that a cot among the storehouse shelves is no home'
      : lodging?.kind === 'barn' || lodging?.kind === 'alehouse' ? 'that a family of ' + (children + (sharing ? 2 : 1)) + ' cannot go on living in ' + lodgingName(lodging)
      : 'that a corner of the hall is no home');
  }
  const steward = actor.trade === 'mend' || actor.trade === 'keep', generous = actor.traits.includes('generous');
  for (const other of actors) {
    if (other === actor || other.id === actor.spouse || householdHead(other, state) !== other) continue;
    const days = daysWaiting(other, world.minute), warmth = actor.relationships[other.id] || 0;
    if (!steward && !generous && warmth < 30 && days < 7) continue;
    add('cottage:' + other.id, 35 + Math.max(0, warmth) * 0.4 + (generous ? 14 : 0)
      + (steward ? 10 : 0) + Math.min(40, days * 2), 'that ' + other.name + ' needs a cottage');
  }
  const familyCottage = steward && familyCottageNeeded(state);
  if (familyCottage) add(familyCottage, 67, 'that a family expected in Dalecrest needs a cottage');
  if ((steward || generous) && wantsSpare(state)) {
    add(SPARE_COTTAGE, steward ? 55 : 40, 'that the next household will need a home');
  }
  const farms = actor.trade === 'harvest' || actor.trade === 'mill';
  // Farmers ask for land before the village outgrows it; everyone asks once the stores run short.
  if (!world.agriculture?.enabled || roomForField(state)) {
    if (world.strain.grain >= 2) add('field', (farms ? 68 : 40) + world.strain.grain * 4, 'that the strips cannot feed ' + pop + ' mouths');
    else if (fieldsFeed(map) < pop + 1) add('field', farms ? 60 : 28, 'that the strips are stretched to feed ' + pop + ' and could not feed one more');
    else if (world.agriculture?.enabled && farms && world.fieldEstimate?.canPropose) add('field', 60, world.fieldEstimate.summary);
  }
  // The village needs evidence of a harvest pressing on its stores. A one-off
  // delivery in winter and a half-full barn are neither grounds for building.
  const day = Math.floor(world.minute / DAY);
  if (world.supplies.grain >= world.capacity.grain * NEAR_FULL &&
      world.capacity.grain < winterGrainTarget(world, actors) &&
      world.arrivalFoodHistory?.days.some(row => row.grain > 0 && row.day <= day && day - row.day < 7)) {
    add('granary', farms ? 56 : 28, 'that the harvest is filling the barn and we need room for our share of winter bread');
  }
  // A woodworker who has personally stacked wood outside the shelter
  // can ask for space to lay in one more hard day's reserve.
  const count = actor.observations?.woodStack;
  if (actor.trade === 'cut' && !actor.illness && !world.woodshed && world.woodPlan?.stocking &&
      count?.wood > world.woodPlan.covered && world.minute - count.minute < 7 * DAY &&
      place(map, 'wood')?.stage === 2) {
    add('woodshed', 58, 'that the covered stack has overflowed and another day of dry firewood would help');
  }
  if (world.strain.water >= 2 || world.capacity.water < pop * 2) add('well', actor.trade === 'draw' ? 66 : 32, 'that one well cannot water ' + pop + ' residents');
  if (world.strain.bread >= 2 || world.capacity.bread < pop * 2) add('oven', actor.trade === 'bake' ? 64 : 32, 'that the oven cannot keep ' + pop + ' people in bread');
  if (pop >= 11 && !map.places.some(p => p.kind === 'alehouse')) {
    add('alehouse', (actor.traits.includes('gregarious') ? 46 : 22) + (actor.needs.loneliness > 55 ? 12 : 0), 'that Dalecrest wants an alehouse for the long evenings');
  }
  return out.sort((a, b) => b.weight - a.weight);
}

export { shareProposalNews as discuss } from './civic-news.mjs';

function siteScore(kind, state, owner, random) {
  const { map, actors } = state, green = place(map, 'green'), G = [green.x, green.y];
  const spot = lot => [lot.x, lot.y];
  if (kind === 'cottage') {
    const work = owner && place(map, owner.workplace);
    const friends = owner ? actors.filter(a => (owner.relationships[a.id] || 0) >= 40).map(a => place(map, a.home)).filter(Boolean) : [];
    return lot => -dist(spot(lot), G) - (work ? 0.2 * dist(spot(lot), work.at) : 0)
      + (friends.some(f => dist(spot(lot), f.at) < 7) ? 3 : 0) + random() * 2.5;
  }
  if (kind === 'granary') {
    const mill = place(map, 'mill');
    return lot => -0.6 * dist(spot(lot), G) - 0.35 * dist(spot(lot), mill.at) + random() * 2;
  }
  if (kind === 'alehouse' || kind === 'workshop') return lot => -dist(spot(lot), G) + (lot.way === 'road' ? 5 : 0) + random() * 2;
  // A further well or oven goes where homes are worst served by the ones that exist.
  const same = map.places.filter(p => p.kind === kind);
  let worst = null, far = -1;
  for (const home of map.places.filter(p => p.kind === 'cottage')) {
    const nearest = Math.min(...same.map(s => dist(s.at, home.at)));
    if (nearest > far) { far = nearest; worst = home; }
  }
  const T = worst ? worst.at : G;
  return lot => -dist(spot(lot), T) - 0.2 * dist(spot(lot), G) - (same.some(s => dist(s.at, spot(lot)) < 10) ? 50 : 0) + random() * 2;
}

// Chooses ground for an agreed work and stakes it out. Returns the new project, or null if no ground suits.
function begin(state, proposal, random, emit) {
  const { world, actors, map } = state, kind = proposal.upgrade?.foundation ? 'workshop' : proposal.kind, green = place(map, 'green');
  if (kind === 'woodshed') {
    if (world.woodshed || place(map, 'wood')?.stage !== 2 || world.projects.some(p => p.id === 'wood')) return null;
    const { need, wood, crew } = WORKS.woodshed;
    const project = { key: proposal.key, kind, id: 'wood', need, wood, crew, done: 0, used: 0,
      since: world.minute, by: proposal.by, backers: proposal.supporters.slice() };
    world.projects.push(project);
    return project;
  }
  if(proposal.saltWork){
    const {site:id,need,wood,crew}=proposal.saltWork;
    if(!saltWorkOpen(world,proposal.saltWork)||!place(map,id)||world.projects.some(p=>p.id===id))return null;
    const project={key:proposal.key,kind,id,need,wood,crew,done:0,used:0,since:world.minute,
      by:proposal.by,saltWork:proposal.saltWork,backers:proposal.supporters.slice()};
    world.projects.push(project);
    return project;
  }
  if (proposal.upgrade) {
    if (!viableUpgrade(state,proposal.upgrade)) return null;
    if (!proposal.upgrade.foundation) {
      const { site:id,need,wood,crew } = proposal.upgrade;
      const project = { key:proposal.key, kind, id, need, wood, crew, done:0, used:0, since:world.minute,
        by:proposal.by, upgrade:proposal.upgrade, backers:proposal.supporters.slice() };
      world.projects.push(project);
      return project;
    }
  }
  const owner = namedCottage(proposal) ? ownerOf(proposal, state) : null;
  if (kind === 'cottage' && !cottageNeeded(proposal, state)) return null;
  let site, props = { stage: 0, founded: world.minute };
  if (proposal.upgrade) props.name = proposal.upgrade.level.name;
  else if (kind === 'workshop') {
    const { skillBuilding, name } = proposal.workshop;
    if (map.places.some(p => p.skillBuilding === skillBuilding)) return null;
    Object.assign(props, { skillBuilding, name });
  }
  if (kind === 'field') {
    site = fieldSite(map, random);
    if (!site) return null;
    const used = new Set(map.places.map(p => p.name));
    props.name = FIELD_NAMES.find(n => !used.has(n)) || 'New field';
  } else {
    const turned = kind === 'cottage' && random() < 0.25;
    const score = siteScore(kind, state, owner, random);
    const houses = placesOf(map, 'cottage', false).length;
    site = pickLot(map, kind, score, { turned });
    if (!site || dist([site.x, site.y], [green.x, green.y]) > 10 + 2.4 * Math.sqrt(houses)) {
      const road = extendLane(map, random);
      if (road >= 0) {
        emit('build', 'With the good ground along the old ways taken, the villagers staked out ' + map.roads[road].name + '.');
        site = pickLot(map, kind, score, { turned }) || site;
      }
    }
    if (!site) return null;
    props.road = site.road;
    if (kind === 'granary') props.name = 'Granary';
    if (kind === 'oven') props.name = 'Bakehouse';
    if (kind === 'well') props.name = (lane(map, site) || 'New') + ' well';
    if (kind === 'alehouse') props.name = ALEHOUSES[Math.floor(random() * ALEHOUSES.length)];
    if (kind === 'well') site = { x: site.x, y: site.y, at: site.at };
  }
  const made = addPlace(map, kind, site, props);
  const { need, wood } = proposal.upgrade || proposal.workshop || proposal.clearing || WORKS[kind];
  const project = { key: proposal.key, kind, id: made.id, need, wood, done: 0, used: 0, since: world.minute, backers: proposal.supporters.slice() };
  if (proposal.upgrade) Object.assign(project,{kind:'upgrade',by:proposal.by,upgrade:proposal.upgrade,crew:proposal.upgrade.crew});
  if (owner) project.for = owner.id;
  if (kind === 'field' && (proposal.clearing || world.agriculture?.enabled)) {
    if (proposal.clearing) project.crew = proposal.clearing.crew;
    world.fieldApprovals = { year: dateOf(world.minute).year, count: approvals(world) + 1 };
  }
  world.projects.push(project);
  return project;
}

function describe(project, state) {
  if (project.saltWork) return project.saltWork.title;
  if (project.upgrade) return project.upgrade.title;
  if (project.kind === 'workshop') return place(state.map, project.id).name;
  if (project.key === SPARE_COTTAGE) return 'a spare cottage for the next household';
  if (isFamilyCottage(project.key)) return 'a cottage for an arriving family';
  const owner = project.for && state.actors.find(a => a.id === project.for);
  return owner ? 'a cottage for ' + ownerWords(owner, state.world) : WORKS[project.kind].a;
}
// A lodging parent asks for a cottage for the whole family.
const ownerWords = (owner, world) => lodgingFamilyOf(world, owner.id) ? 'the ' + owner.name.split(' ').at(-1) + ' family' : owner.name;

export function agendaTitle(proposal, state) {
  if (proposal.saltWork) return proposal.saltWork.title;
  if (proposal.kind==='fair') return 'a communal craft stall at the '+proposal.year+' Salmon Festival';
  if (proposal.upgrade) return proposal.upgrade.title;
  if (proposal.kind === 'workshop') return proposal.workshop?.name ?? describe(proposal, state);
  if (proposal.kind === ALEHOUSE_MOTION) {
    const venue = place(state.map, proposal.site);
    return 'three weekly hosted evenings at ' + (venue?.name || 'the alehouse');
  }
  if (proposal.kind === 'cottage') {
    if (proposal.key === SPARE_COTTAGE) return 'a spare cottage for the next household';
    if (isFamilyCottage(proposal.key)) return 'a cottage for an arriving family';
    const owner = state.actors.find(a => a.id === proposal.key.split(':')[1]);
    return 'a cottage for ' + (owner ? ownerWords(owner, state.world) : 'the lodger');
  }
  return (WORKS[proposal.kind] || BYLAWS[proposal.kind]).a;
}

const choices = ['support', 'oppose', 'abstain'];
const quorumFor = count => Math.max(3, Math.ceil(count * 0.4));
const jsonCopy = value => JSON.parse(JSON.stringify(value));

function eligible(p, state) {
  if(p.saltWork&&!saltWorkOpen(state.world,p.saltWork))return false;
  if (p.upgrade && !viableUpgrade(state,p.upgrade)) return false;
  const { world, actors } = state;
  if (p.supporters.length < backersNeeded(p, actors) || world.cooldown[p.key] > world.minute) return false;
  if (p.kind === 'cottage' && !cottageNeeded(p, state)) return false;
  if (p.kind === 'field' && world.agriculture?.enabled && !roomForField(state)) return false;
  if (p.kind === ALEHOUSE_MOTION) return viableAlehouseMotion(p, state);
  if (p.kind === 'fair') return p.key === fairMotion(world)?.key;
  if (Object.hasOwn(BYLAWS, p.kind)) return !world.bylaws?.[p.kind] && p.key === p.kind;
  return Object.hasOwn(WORKS, p.kind) && world.projects.length < slots(actors);
}

// Attendance and the order of business survive a save while a Decisions request is in flight.
export function mootBusiness(state) {
  return state.world.moot?.agenda ?? state.world.proposals.filter(p => eligible(p, state));
}

function openMoot(state) {
  const { world, actors } = state, moot = world.moot;
  moot.id = 'moot-' + moot.at;
  moot.quorum = quorumFor(actors.length);
  if (roundsOn(world)) moot.electorate = electorate(actors);
  moot.attendees = [];
  moot.ballots = [];
  moot.agenda = mootBusiness(state)
    .map(p => ({ ...jsonCopy(p), title: agendaTitle(p, state),
      ...(namedCottage(p) && { presumed: true, waitingDays: daysWaiting(ownerOf(p, state), world.minute) }) }))
    .sort((a, b) => (b.waitingDays ?? -1) - (a.waitingDays ?? -1)
      || b.supporters.length - a.supporters.length || a.since - b.since);
}

// There is one question at a time per voter. A replayed reply cannot cast a second ballot.
export function ballotOffers(actor, state) {
  const { world } = state, visit = collectionVisit(actor, state);
  const moot = visit ? world.ballotRound : world.moot;
  if (actor.child || (!visit && (!moot?.attendees?.includes(actor.id) || world.minute > moot.at + 100))) return [];
  const item = moot.agenda.find(p => awaitingBallot(world, moot, p, actor.id));
  if (!item) return [];
  return choices.map(choice => ({ mootId: moot.id, proposalKey: item.key, title: item.title, choice,
    ...(visit && { doorstep: visit.since, messenger: visit.child, site: visit.site }),
    ...(item.presumed && { presumed: true, waitingDays: item.waitingDays }) }));
}

export function recordBallot(actor, state, offer, trace) {
  const permitted = ballotOffers(actor, state).some(b => b.mootId === offer.mootId && b.proposalKey === offer.proposalKey &&
    b.choice === offer.choice && b.doorstep === offer.doorstep && b.messenger === offer.messenger && b.site === offer.site);
  if (!permitted || !trace) return null;
  const ballot = { actorId: actor.id, mootId: offer.mootId, proposalKey: offer.proposalKey,
    choice: offer.choice, minute: state.world.minute, trace: jsonCopy(trace),
    ...(offer.messenger && { via: 'messenger', messenger: offer.messenger, site: offer.site }) };
  (offer.messenger ? state.world.ballotRound : state.world.moot).ballots.push(ballot);
  return ballot;
}

function localBallot(actor, proposal, agenda) {
  const position = proposal.positions?.[actor.id]?.position;
  if (position === 'oppose') return 'oppose';
  if (position === 'undecided') return 'abstain';
  if (proposal.supporters.includes(actor.id)) return 'support';
  const otherPriority = agenda.some(p => p !== proposal && p.supporters.includes(actor.id));
  return otherPriority ? 'abstain' : 'support';
}

export function collectBallots(state, externalBallots) {
  const r = state.world.ballotRound;
  if (!r) return;
  visitVoters(state, (actor, messenger, visit) => {
    for (const p of r.agenda) {
      if (!awaitingBallot(state.world, r, p, actor.id)) continue;
      witnessProposal(actor, p, state, { place: visit.site, messenger: messenger.name });
      if (externalBallots) continue;
      const choice = localBallot(actor, p, r.agenda);
      const option = ballotOffers(actor, state).find(o => o.proposalKey === p.key && o.choice === choice);
      if (option) recordBallot(actor, state, option,
        { source: 'local', position: p.positions?.[actor.id]?.position || null, backedProposal: p.supporters.includes(actor.id) });
    }
  });
}

function enroll(state, externalBallots, emit) {
  const { world, actors } = state, moot = world.moot;
  for (const actor of actors) {
    if (moot.attendees.includes(actor.id) || actor.action.kind !== 'meeting' || actor.action.target !== 'hall' || actor.action.phase !== 'working') continue;
    moot.attendees.push(actor.id);
    signRoll(actor, moot.id, world.minute, emit);
    const plan = actor.agency?.mootPlan;
    const intended = commitmentsOn(world) && plan?.status === 'planned' && plan.at === moot.at &&
      moot.agenda.find(p => editionOf(p) === plan.edition);
    if (intended) {
      plan.status = 'kept';
      const text = actor.name + ' kept the plan to attend the moot about ' + intended.title + '.';
      noteCommitment(actor, world, intended.key, 'attended', text);
      emit('civic', text, [actor.id], { civic: 'keptIntention', proposalKey: intended.key,
        mootId: moot.id, traceId: plan.trace }, 'hall');
    }
    for (const p of moot.agenda) {
      witnessProposal(actor, p, state, { place: 'hall' });
      if (externalBallots) continue;
      const choice = localBallot(actor, p, moot.agenda);
      recordBallot(actor, state, { mootId: moot.id, proposalKey: p.key, choice },
        { source: 'local', position: p.positions?.[actor.id]?.position || null, backedProposal: p.supporters.includes(actor.id) });
    }
  }
}

function settleItem(p, state, moot, emit, random) {
  const { world } = state, votes = moot.ballots.filter(b => b.proposalKey === p.key);
  const collected = votes.filter(b => b.via === 'messenger');
  const voters = [...new Set([...moot.attendees, ...collected.map(b => b.actorId)])];
  const count = choice => votes.filter(b => b.choice === choice).length;
  const item = { key: p.key, kind: p.kind, title: p.title, by: p.by, status: 'postponed',
    ...(p.presumed && { presumed: true, waitingDays: p.waitingDays }),
    ...(moot.messengers && { collected: collected.length, participants: voters.length }),
    support: count('support'), oppose: count('oppose'), abstain: count('abstain'), missing: voters.length - votes.length };
  if (withdrawn(world, p)) item.reason = 'motion withdrawn';
  else if (voters.length < moot.quorum) item.reason = 'too few attended';
  else if (item.missing) item.reason = 'ballots outstanding';
  else if (item.oppose * 2 > voters.length) item.status = 'rejected';
  else if (!p.presumed && item.support * 2 <= voters.length) item.reason = 'no majority';
  else if (p.kind === 'fair') {
    if (p.key !== fairMotion(world)?.key) item.reason='the stall was no longer available';
    else {
      world.festival.fair.approved=true;
      world.festival.fair.moot=moot.id;
      item.status='enacted';
    }
  } else if (p.kind === ALEHOUSE_MOTION) {
    if (!viableAlehouseMotion(p, state)) item.reason = 'the keeper or alehouse was no longer available';
    else {
      enactAlehouseTrial(p, state, moot.id);
      item.status = 'enacted';
    }
  } else if (Object.hasOwn(BYLAWS, p.kind)) {
    world.bylaws ??= {};
    world.bylaws[p.kind] = { adultBread: BYLAWS[p.kind].adultBread, enactedAt: world.minute, mootId: moot.id };
    item.status = 'enacted';
  } else if (world.projects.length >= slots(state.actors)) item.reason = 'all building crews committed';
  else if (p.kind === 'field' && world.agriculture?.enabled && !roomForField(state)) item.reason = 'the field limit was reached';
  else {
    const backers = votes.filter(b => b.choice === 'support').map(b => b.actorId);
    const project = begin(state, { ...p, supporters: backers }, random, emit);
    if (project) {
      item.status = 'agreed';
      item.projectId = project.id;
    } else item.reason = 'no suitable site';
  }
  if (item.status !== 'postponed') world.proposals = world.proposals.filter(other => other.key !== p.key || other.since !== p.since);
  if (item.status === 'rejected') world.cooldown[p.key] = world.minute + 2880;
  if (item.status === 'postponed' && voters.length >= moot.quorum && item.reason !== 'motion withdrawn') {
    world.cooldown[p.key] = world.minute + (p.key === SPARE_COTTAGE ? 6 : 1) * dayLength;
  }
  const positions = Object.entries(p.positions || {}).map(([actorId, entry]) =>
    ({ actorId, name: state.actors.find(a => a.id === actorId)?.name || actorId, position: entry.position }));
  const tally = item.support + ' in support, ' + item.oppose + ' opposed and ' + item.abstain + ' abstained';
  const verb = item.status === 'agreed' || item.status === 'enacted' ? 'agreed to ' : item.status === 'rejected' ? 'rejected ' : 'postponed ';
  if (commitmentsOn(world)) for (const vote of votes) {
    const actor = state.actors.find(a => a.id === vote.actorId);
    if (!actor) continue;
    const how = { support: 'Voted for ', oppose: 'Voted against ', abstain: 'Abstained on ' }[vote.choice];
    noteCommitment(actor, world, p.key, item.status, how + p.title + '. The moot ' +
      (item.status === 'postponed' ? 'postponed it (' + item.reason + ').' : item.status === 'rejected' ? 'rejected it.' : 'agreed to it.'), p);
  }
  emit('civic', 'The moot ' + verb + p.title + ' (' + tally + (item.missing ? ', ' + item.missing + ' unreturned' : '') + ')'
    + (item.presumed && item.status === 'agreed' ? ' under the custom of housing lodgers unless a majority objects' : '')
    + (collected.length ? ', including ' + collected.length + ' ballots collected in the morning' : '')
    + (item.reason ? ' — ' + item.reason : '') + '.', voters,
    { civic: 'resolution', mootId: moot.id, at: moot.at, proposalKey: p.key, ...item, positions,
      attendees: moot.attendees.slice(), quorum: moot.quorum, ballots: votes }, 'hall');
  return item;
}

function closeMoot(state, emit, random) {
  const { world, actors } = state, moot = world.ballotRound ?? world.moot, ids = moot.attendees;
  if (!world.ballotRound) {
    if (commitmentsOn(world)) for (const actor of actors) {
      const plan = actor.agency?.mootPlan;
      if (plan?.status !== 'planned' || plan.at !== moot.at) continue;
      const listed = moot.agenda.some(p => editionOf(p) === plan.edition);
      plan.status = listed ? 'missed' : 'lapsed';
      const text = listed ? actor.name + ' missed the moot about ' + plan.title + '.' :
        'The motion for ' + plan.title + ' did not reach the agenda.';
      noteCommitment(actor, world, plan.key, plan.status, text);
    }
    for (const a of actors.filter(a => ids.includes(a.id))) {
      if (a.action.kind === 'meeting') a.action.remaining = 1;
      a.needs.loneliness = clamp(a.needs.loneliness - 22, 0, 100);
      remember(a, world.minute, a.name + ' attended the moot at the hall.', [a.id], 'social', { place: 'hall', mootId: moot.id });
    }
    if (adjournForMorning(state, moot, emit)) return;
  }
  const collected = moot.ballots.filter(b => b.via === 'messenger').length;
  if (world.ballotRound) {
    const names = moot.messengers.map(m => m.name);
    const message = names.length ? names.join(' and ') + ' collected ' + collected +
      (collected === 1 ? ' ballot' : ' ballots') + ' for the moot.' : 'No messengers could make the morning round.';
    emit('civic', message, moot.messengers.map(m => m.id),
      { civic: 'round', mootId: moot.id, collected, visited: Object.keys(moot.visits).length }, 'hall');
  }
  const items = moot.agenda.map(p => settleItem(p, state, moot, emit, random));
  const short = items.length ? items.some(i => i.reason === 'too few attended') : ids.length < moot.quorum;
  (world.mootHistory ??= []).push({ id: moot.id, at: moot.at, closedAt: world.minute, attendees: ids,
    ...(moot.messengers && { collected, messengers: moot.messengers.map(m => m.id) }),
    quorum: moot.quorum, status: (items.length ? items.every(i => i.status === 'postponed') : short) ? 'postponed' : 'resolved',
    ballots: moot.ballots, items });
  if (world.mootHistory.length > 10) world.mootHistory.splice(0, world.mootHistory.length - 10);
  delete world.ballotRound;
  world.moot = null;
  if (short && !moot.tries) {
    world.moot = { at: eveningMoot(world, moot.at + dayLength), tries: 1 };
    emit('civic', (moot.messengers ? 'The morning round still left business short of a quorum.' : 'Only ' + ids.length + ' came to the hall.') +
      ' The moot will meet again ' + mootDate(world.moot.at, world.minute) + '.', ids,
      { mootId: moot.id, civic: 'closing', status: 'postponed', quorum: moot.quorum }, 'hall');
  } else if (!items.length) emit('civic', 'The moot met at the hall but found nothing left to settle.', ids,
    { mootId: moot.id, civic: 'closing', status: ids.length < moot.quorum ? 'postponed' : 'resolved', quorum: moot.quorum }, 'hall');
}

// What is being built and debated, in words, for whoever shows the village to a visitor.
export function affairs(state) {
  const { world, actors, map } = state, round = world.ballotRound;
  const title = proposal => {
    const words = agendaTitle(proposal, state);
    return words[0].toUpperCase() + words.slice(1);
  };
  return {
    moot: world.moot ? world.moot.at : null,
    ...(round && { round: { id: round.id, start: round.start, end: round.end, attended: round.attendees.length,
      quorum: round.quorum, messengers: round.messengers.map(m => m.name),
      collected: round.ballots.filter(b => b.via === 'messenger').length } }),
    mootHistory: (world.mootHistory || []).slice(-10).map(m => ({ ...m,
      ballots: (m.ballots ?? []).map(({ actorId, proposalKey, choice, via }) =>
        ({ actorId, proposalKey, choice, ...(via && { via }) })) })),
    bylaws: world.bylaws || {},
    works: (world.projects || []).map(p => {
      const site = place(map, p.id);
      return { id: p.id, title: p.kind === 'field' ? site.name : title(p), where: lane(map, site) || '', done: Math.min(p.need, Math.floor(p.done)), need: p.need, stage: site.stage };
    }),
    talk: (world.proposals || []).map(p => ({
      title: title(p), voices: p.supporters.length,
      opposed: Object.values(p.positions || {}).filter(s => s.position === 'oppose').length,
      undecided: Object.values(p.positions || {}).filter(s => s.position === 'undecided').length,
      needed: backersNeeded(p, actors),
      ...(namedCottage(p) && { presumed: true }),
    })).sort((a, b) => Number(!!b.presumed) - Number(!!a.presumed)
      || b.voices / Math.max(1, b.needed) - a.voices / Math.max(1, a.needed)),
  };
}

// If nobody has spoken for a household by five, the custom itself puts the
// question before the evening moot. This records no invented speaker or vote.
function lodgeRequests(state, emit) {
  const { world } = state;
  for (const owner of uncoveredHouseholds(state)) {
    const key = 'cottage:' + owner.id;
    if (world.cooldown[key] > world.minute || world.proposals.some(p => p.key === key)) continue;
    const p = { key, kind: 'cottage', since: world.minute, by: null, supporters: [], heard: [], positions: {} };
    world.proposals.push(p);
    const title = agendaTitle(p, state);
    emit('civic', 'Under village custom, the moot will consider ' + title + ' unless a home falls vacant.',
      [owner.id], { civic: 'housing', proposalKey: key, title, presumed: true }, 'hall');
  }
}

// Called once a simulated minute.
export function tick(state, emit, random, onMootInterruption, { externalBallots = false } = {}) {
  const { world, actors } = state, minute = world.minute;
  if (world.ballotRound) {
    if (minute >= world.ballotRound.end || !roundsOn(world)) closeMoot(state, emit, random);
    return;
  }
  if (minute % dayLength === 17 * 60) lodgeRequests(state, emit);
  if (minute % 20 === 0 && !world.moot) {
    world.proposals = world.proposals.filter(p => p.kind === 'cottage'
      ? cottageNeeded(p, state) : minute - p.since < 6 * dayLength);
    if (world.proposals.some(p => eligible(p, state))) {
      const at = eveningMoot(world, minute + 90);
      world.moot = { at, tries: 0 };
      emit('civic', 'Word goes round Dalecrest: a moot will meet at the hall ' + mootDate(at, minute) + '.',
        [], { mootId: 'moot-' + at, civic: 'scheduled' });
    }
  }
  if (!world.moot) return;
  // Shortly before the moot, wakeful residents reconsider unless they have already chosen to attend.
  if (minute === world.moot.at - 35) {
    for (const actor of actors) {
      const { action } = actor;
      // A resident carrying finished goods can reconsider at the delivery boundary.
      if (action.kind === 'meeting' || action.carrying || action.remaining <= 0 || (action.kind === 'rest' && actor.needs.fatigue >= 60)) continue;
      onMootInterruption?.(actor);
      action.remaining = 0;
    }
  }
  if (minute < world.moot.at) return;
  const moot = world.moot;
  if (!moot.agenda) openMoot(state);
  const attendanceCloses = moot.at + attendanceWindow;
  if (minute <= attendanceCloses) enroll(state, externalBallots, emit);
  if (minute >= attendanceCloses && (moot.ballots.length === moot.agenda.length * moot.attendees.length ||
      minute >= moot.at + 100)) closeMoot(state, emit, random);
}

export function mootAttendanceOpen(moot, minute) {
  return Boolean(moot && minute >= moot.at - 40 && minute <= moot.at + 25);
}

export function canAttendMoot(actor, { world: { moot, minute }, map }) {
  if (!mootAttendanceOpen(moot, minute) || moot.attendees?.includes(actor.id)) return false;
  const path = route(map, [actor.position.x, actor.position.y], 'hall');
  // Enrollment runs before movement, so even the last arrival needs one more tick to be counted.
  const walkingMinutes = moot.at + attendanceWindow - minute - 1;
  return Boolean(path && walkingSegment(actor, path.pts, walkingMinutes).passed === path.pts.length);
}

const shiftWork = actor => actor.trade === 'mend' ? 1.5 : 1;
function timberDue(p, actor) {
  if (!p.upgrade && !p.saltWork && p.kind !== 'workshop' && p.kind !== 'field') return p.used < p.wood ? 1 : 0;
  // A short job can consume several bundles in a shift. Use cumulative
  // progress so a faster builder and a reloaded save pay the same total.
  const after = Math.min(p.need, p.done + shiftWork(actor));
  return Math.max(0, Math.ceil(after * p.wood / p.need) - p.used);
}

// The agreed work this resident would most readily put a shift into.
export function buildChoice(actor, state) {
  const { world, actors, map } = state;
  let best = null;
  for (const p of world.projects) {
    if(p.saltWork&&(!saltWorkOpen(world,p.saltWork)||world.supplies.wood<timberDue(p,actor)+world.saltPlan.woodFloor))continue;
    if (world.supplies.wood < timberDue(p, actor)) continue;
    // A site only has room for so many hands at once.
    if (actors.filter(a => a !== actor && a.action.job === 'build' && a.action.target === p.id).length >= (p.crew ?? WORKS[p.kind].crew)) continue;
    const score = 36 + (actor.trade === 'mend' ? 16 : 0) + (p.for === actor.id ? 24 : 0) + (p.backers.includes(actor.id) ? 9 : 0)
      + Math.min(10, (world.minute - p.since) / 300);
    if (!best || score > best.score) best = { project: p, score };
  }
  if (!best) return null;
  const p = best.project, site = place(map, p.id);
  if(p.saltWork){
    best.label='Building '+p.saltWork.title;
    best.reason='The moot agreed to '+p.saltWork.title+'. '+Math.floor(p.done)+' of '+p.need+' shifts are done.';
    return best;
  }
  if (p.upgrade) {
    best.label = (p.upgrade.foundation ? 'Building ' : 'Fitting ') + p.upgrade.level.name;
    best.reason = 'The moot agreed to '+p.upgrade.title+'. '+Math.floor(p.done)+' of '+p.need+' shifts are done.';
    return best;
  }
  const the = p.for === actor.id ? 'my own cottage' : p.kind === 'workshop' ? site.name : WORKS[p.kind].the;
  best.label = p.kind === 'field' ? 'Clearing ground for ' + site.name : site.stage === 0 ? 'Setting the footings of ' + the : 'Raising ' + the;
  best.reason = 'The moot agreed to ' + (p.kind === 'field' ? 'clear' : 'build') + ' ' + describe(p, state) + ', and '
    + Math.floor(p.done) + ' of ' + p.need + ' shifts are done.';
  return best;
}

function complete(project, state, emit) {
  const { world, actors, map } = state, site = place(map, project.id);
  const tell = (text, ids = []) => {
    if (project.kind !== 'cottage') return emit('build', text, ids, undefined, site.id);
    const helpers = actors.filter(a => !ids.includes(a.id) && project.builders?.[a.id] === (a.arrived ?? 0));
    for (const a of helpers) remember(a, world.minute, a.name + ' helped finish ' + describe(project, state) + '.',
      [a.id, ...ids], 'work', { place: site.id });
    emit('build', text, [...ids, ...helpers.map(a => a.id)], { housing: { movedIn: ids } }, site.id);
  };
  world.projects = world.projects.filter(p => p !== project);
  if (project.kind === 'woodshed') {
    world.woodshed = { built: world.minute, by: project.by };
    postWoodPlan(state);
    tell('The extra stack at the coppice is roofed. There is cover for ' + world.woodPlan.covered + ' bundles of firewood.');
    return;
  }
  if(project.saltWork)return finishSaltWork(state,project,site,emit);
  if (project.upgrade) {
    if (project.upgrade.foundation) site.built = world.minute;
    finishUpgrade(state,project,site,emit);
    touch(map);
    return;
  }
  site.built = world.minute;
  if (project.kind === 'cottage') {
    const owner = actors.find(a => a.id === project.for), family = owner && lodgingFamilyOf(world, owner.id);
    const from = family && lodgingName(place(map, family.lodging)), moved = family ? moveFamilyIn(state, family, site) : [];
    if (moved.length) {
      tell('The cottage' + whereabouts(map, site) + ' is finished, and ' + moved.map(a => a.name).join(' and ') + ' have moved their family in from ' + from + '.', moved.map(a => a.id));
      for (const parent of moved) remember(parent, world.minute, parent.name + ' moved the family into a cottage of their own' + whereabouts(map, site) + '.', moved.map(a => a.id), 'work');
    } else if (owner && isLodger(owner, map)) {
      const from = owner.home === 'storehouse' ? 'the storehouse' : 'the hall';
      const household = moveLodgersIn(state, owner, site), ids = household.map(a => a.id);
      for (const a of household) {
        remember(a, world.minute, a.name + ' moved into a cottage of their own' + whereabouts(map, site) + '.', ids, 'work');
      }
      tell('The cottage' + whereabouts(map, site) + ' is finished, and ' + household.map(a => a.name).join(' and ')
        + (ids.length > 1 ? ' have moved in together.' : ' has moved in from ' + from + '.'), ids);
    } else tell('A cottage' + whereabouts(map, site) + ' is finished and stands empty.');
  } else if (project.kind === 'field') {
    world.fields[site.id] = 0;
    world.strain.grain = 0;
    if (site.felled) stackWood(world, Math.min(4, site.felled));
    tell(site.name + ' is cleared and ploughed. Dalecrest now works ' + placesOf(map, 'field').length + ' fields.');
  } else if (project.kind === 'granary') {
    world.capacity.grain += GRANARY.grain; world.capacity.flour += GRANARY.flour;
    tell('The granary' + whereabouts(map, site) + ' is finished. The village can now store ' + world.capacity.grain + ' measures of barley.');
  } else if (project.kind === 'well') {
    world.capacity.water += 16;
    tell('Water has been struck at the new well' + whereabouts(map, site) + '.');
  } else if (project.kind === 'oven') {
    world.capacity.bread += 20;
    tell('The bakehouse' + whereabouts(map, site) + ' has fired its first loaves.');
  } else tell(site.name + ' has opened its door' + whereabouts(map, site) + '.');
}

// A finished shift on a building site.
export function labour(actor, state, emit) {
  const { world, map } = state;
  const project = world.projects.find(p => p.id === actor.action.target);
  if (!project) return;
  const due = timberDue(project, actor);
  if(project.saltWork&&(!saltWorkOpen(world,project.saltWork)||actor.action.saltProject!==project.key||
    world.supplies.wood<due+world.saltPlan.woodFloor))return;
  if (due) {
    if (!(world.supplies.wood >= due)) return;
    world.supplies.wood -= due;
    project.used += due;
  }
  project.done += shiftWork(actor);
  if (project.kind === 'cottage' || project.upgrade || project.saltWork) (project.builders ??= {})[actor.id] = actor.arrived ?? 0;
  const site = place(map, project.id);
  const stage = project.done >= project.need ? 2 : project.done >= project.need * 0.35 ? 1 : 0;
  remember(actor, world.minute, actor.name + ' put in a shift on ' + (project.for === actor.id ? 'their own cottage' : describe(project, state)) + '.', [actor.id], 'work');
  if (commitmentsOn(world) && project.backers.includes(actor.id) &&
      !actor.agency?.commitments?.some(e => e.key === project.key && e.phase === 'helped' && e.minute >= project.since)) {
    noteCommitment(actor, world, project.key, 'helped', 'Worked on ' + describe(project, state) + ' after voting for it.');
  }
  if (project.kind === 'woodshed' || project.saltWork || project.upgrade && !project.upgrade.foundation) {
    if (stage === 2) complete(project,state,emit);
    return;
  }
  if (stage === site.stage) return;
  site.stage = stage;
  touch(map);
  if (stage === 2) complete(project, state, emit);
  else emit('build', project.kind === 'field' ? 'The brush is cleared from ' + site.name + ' and the first furrows are cut.'
    : 'The frame of ' + describe(project, state) + ' stands' + whereabouts(map, site) + '.', [actor.id]);
}

// Daily reckoning, taken at dawn before the households draw on the stores.
export function dawn(state) {
  const { world, actors, map } = state, pop = actors.length;
  ripen(world, placesOf(map, 'field'), world.minute, world.barleyStrip?.site, map.seed, weatherAt(world.minute, map.seed));
  if (world.agriculture?.enabled) {
    const plan = world.agriculture.planning;
    const { canPropose, summary } = plan.months.includes(dateOf(world.minute).month) && roomForField(state)
      ? farmOutlook(state) : { canPropose: false };
    world.fieldEstimate = { day: dateOf(world.minute).villageDay, plan: JSON.stringify(plan), canPropose, summary };
  }
  const strain = (key, short) => { world.strain[key] = short ? Math.min(6, world.strain[key] + 1) : Math.max(0, world.strain[key] - 0.5); };
  strain('grain', foodDays(world, mouths(state)) < 2);
  strain('bread', world.supplies.bread < pop * 0.5 && world.supplies.flour >= 2 * breadJobs.bake.takes.flour);
  strain('water', world.supplies.water < pop);
  fadeFell(world);
  const regrowth=world.saltPlan?.enabled?world.saltPlan.townRegrowth:1;
  for (const key of Object.keys(world.wear)) if ((world.wear[key]-=regrowth) <= 0) delete world.wear[key];
  for (const key of Object.keys(world.cooldown)) if (world.cooldown[key] <= world.minute) delete world.cooldown[key];
}

// Counts a walk straight across open ground. Enough of them wear a path into the map.
export function tread(state, fromId, toId, emit) {
  const { world, map } = state, key = [fromId, toId].sort().join('|');
  world.wear[key] = (world.wear[key] || 0) + 1;
  if (world.wear[key] < (world.saltPlan?.enabled?world.saltPlan.townCrossings:PATH_WEAR)) return;
  delete world.wear[key];
  const a = place(map, fromId), b = place(map, toId);
  if (!a || !b || !clearWalk(map, a.at, b.at, [fromId, toId]) || walkLength(map, fromId, toId) < dist(a.at, b.at) * 1.25) return;
  const ends = [a, b].map(p => {
    if (dist(map.nodes[p.node], p.at) < 0.05) return p.node;
    const n = addNode(map, p.at[0], p.at[1]);
    addEdge(map, n, p.node, 'track');
    return p.node = n;
  });
  const length = dist(a.at, b.at), steps = Math.max(1, Math.round(length / 2.8));
  const road = map.roads.push({ name: null, kind: 'path' }) - 1, bend = (key.length % 2 ? 1 : -1) * length * 0.05;
  let last = ends[0];
  for (let i = 1; i < steps; i++) {
    const t = i / steps, k = Math.sin(t * Math.PI) * bend;
    const n = addNode(map, a.at[0] + (b.at[0] - a.at[0]) * t - (b.at[1] - a.at[1]) / length * k, a.at[1] + (b.at[1] - a.at[1]) * t + (b.at[0] - a.at[0]) / length * k);
    addEdge(map, last, n, 'path', road);
    last = n;
  }
  addEdge(map, last, ends[1], 'path', road);
  const label = p => p.kind === 'cottage' ? 'the cottages' : p.name.startsWith('The ') ? p.name : 'the ' + p.name.toLowerCase();
  emit('build', 'So many feet have crossed between ' + label(a) + ' and ' + label(b) + ' that a path is worn into the grass.');
}
