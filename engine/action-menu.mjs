import { warmthOf } from './bonds.mjs';
import { preferredOuting } from './foraging.mjs';
import { activeGoals } from './goals.mjs';
import { lifeVerbs, tooIll } from './lives.mjs';
import { place } from './roads.mjs';
import { dogNeedingScraps } from './pets.mjs';
import { isNight, PILOT } from './standing.mjs';
import { lowStamina, lowMorale } from './wellbeing.mjs';
import { festivalShortlist } from './festival.mjs';
import { requestIsOpen } from './request-review.mjs';
import { villageJobs } from './village-work.mjs';
import { isOwnTrade } from './workday.mjs';
import { BREAD_LOW, knownShelfCount } from './storehouse.mjs';
import { growing } from './stores.mjs';
import { HUNGER } from './nutrition.mjs';
import { breadJobs } from './commodities.mjs';
import { shoePickupJob, wornShoes } from './footwear.mjs';
import { ALEHOUSE_MOTION, alehouseJobs } from './alehouse.mjs';
import { busyForVisits, companyVenue } from './visits.mjs';
import { familiarSeat } from './customs.mjs';
import { breakfastStillShort } from './households.mjs';
import { ownTimeOffer } from './own-time.mjs';
import { driveReadings, personalPull } from './drives.mjs';
import { quietPilot } from './agency-mode.mjs';
import { commitmentsOn } from './commitments.mjs';

const TARGET_SIZE = 12;
const VISIT_LIMIT = 4;
const NEWS_LIMIT = 2;
const SUPPER = ['cookFish', 'cookMeat', 'cookMutton', 'dressGame'];
const BREAKFAST = ['fetchPreserved', 'cureFish', 'smokeMeat', 'smokeMutton'];
const OUTINGS = ['fish', 'hunt', 'mendPole'];
const FULL_MEALS = new Set(['draw', 'larder', 'homePreserved', 'cooked', 'preserved', 'travel']);
const FOOD_WORK = new Set([...SUPPER, ...BREAKFAST, ...OUTINGS, 'cut', 'fetchWood', 'deliverWood', 'harvest', 'draw']);

export function restockingPreference(actor, world, feasible) {
  const goals = activeGoals(actor);
  const goalFor = item => goals.some(goal => goal.condition?.type === 'store' && goal.condition.item === item);
  const seen = knownShelfCount(actor);
  const countedEmpty = item => seen?.stock?.[item] === 0 && world.minute - seen.minute <= 1440;
  const choiceFor = (...jobs) => jobs.map(job => [...feasible].find(([, action]) => action.job === job)?.[0]).find(Boolean);
  const preserveGoal = goalFor('preserved');
  if (preserveGoal || countedEmpty('preserved')) {
    const choice = choiceFor('cureFish', 'smokeMeat', 'smokeMutton', 'dressGame');
    if (choice) return { choice, reason: preserveGoal ? 'My goal is to put preserved food on the storehouse shelves.'
      : 'The last storehouse count I know of found no preserved food.' };
  }
  const leatherGoal = goalFor('leather');
  if (leatherGoal || (wornShoes(actor) && countedEmpty('leather'))) {
    const choice = choiceFor('tanHide', 'dressGame');
    if (choice) return { choice, reason: leatherGoal ? 'My goal is to put leather on the storehouse shelves.'
      : 'My shoes need mending and the last count I know of found no leather.' };
  }
}

function closeBy(actor, other) {
  return other && Math.hypot(other.position.x - actor.position.x, other.position.y - actor.position.y) <= 3;
}

function relevantPeople(actor, minute) {
  const ids = new Set([...activeGoals(actor).map(goal => goal.about), actor.courting?.with, actor.proposal?.from]);
  for (const request of Object.values(actor.helpBook || {})) {
    if (!requestIsOpen(request) || request.due < minute) continue;
    ids.add(request.askerId === actor.id ? request.helperId : request.askerId);
  }
  ids.delete(undefined);
  return ids;
}

function shortlistVisits(visits, actor, residents, relevant, state) {
  const warmth = ([, a], [, b]) => warmthOf(actor, b.friendId) - warmthOf(actor, a.friendId);
  const lastMet = ([, a], [, b]) => (actor.met?.[a.friendId] ?? -1) - (actor.met?.[b.friendId] ?? -1);
  const nearby = visits.filter(([, action]) => closeBy(actor, residents.get(action.friendId))).sort(warmth);
  const regulars = visits.filter(([, action]) => {
    if (action.workplaceVisit) return false;
    const seat = familiarSeat(actor, state.world, action.target);
    const friend = residents.get(action.friendId);
    return seat && seat.friend.id === friend?.id && seat.friend.arrived === (friend.arrived ?? 0);
  });
  const first = [
    ...visits.filter(([, action]) => relevant.has(action.friendId)).sort(warmth),
    ...regulars,
    ...nearby.slice(0, 1),
    ...visits.slice().sort(warmth).slice(0, 1),
    ...visits.slice().sort(lastMet),
  ];
  const chosen = new Set();
  let green = false;
  for (const [id, action] of first) {
    if (chosen.has(id)) continue;
    if (!relevant.has(action.friendId) && !action.workplaceVisit) {
      const site = place(state.map, action.target);
      if (site && ['green', 'hall', 'alehouse'].includes(site.kind) && busyForVisits(actor, state.actors, site.id)) continue;
      if (action.target === 'green' && green) continue;
    }
    chosen.add(id);
    if (action.target === 'green') green = true;
    if (chosen.size === VISIT_LIMIT) break;
  }
  return chosen;
}

function newsRelevance(action, recipient, actor, relevant) {
  const fact = action.fact;
  if (!recipient || !fact) return -1;
  const trade = fact.topic === 'oven' ? 'bake' : fact.topic === 'store' ? 'keep' : null;
  if (recipient.trade === trade || (fact.site && recipient.workplace === fact.site)) return 2;
  if (relevant.has(recipient.id)) return 1;
  return closeBy(actor, recipient) ? 0 : -1;
}

function workPriority(action) {
  if (action.kind === 'report' || action.job === 'fish' || action.job === 'hunt') return 0;
  return Object.hasOwn(villageJobs, action.job) ? 2 : 1;
}

function companySeen(actor, state, menu) {
  const { actors, map } = state;
  return [...menu.values()].filter(action => action.company).flatMap(action => {
    const venue = place(map, action.target);
    const [x, y] = venue.at;
    if (Math.hypot(actor.position.x - x, actor.position.y - y) > 3) return [];
    const people = actors.filter(other => other !== actor && other.action.phase === 'working'
      && other.action.target === action.target && !['rest', 'arrive'].includes(other.action.kind) && closeBy(actor, other));
    return people.length ? [{ place: venue.name, people: people.map(other => other.name) }] : [];
  });
}

// The full feasible menu is used for standing instructions and late replies. This pass only shapes
// what the model sees for a fresh choice. Conditions such as an exclusive request review apply first.
export function shapeActionMenu(actor, state, feasible, ownTrade) {
  const { minute, supplies } = state.world;
  const betweenHarvests = !growing(minute);
  const cooked = (supplies.cooked ?? 0) + (state.world.foodRecovery?.remaining.cooked ?? 0);
  const lowBread = betweenHarvests && supplies.bread + cooked < BREAD_LOW;
  const target = lowBread ? 10 : TARGET_SIZE;
  // Save a full portion until it will do a full meal's worth of good.
  // Keep lighter foods, the sick resident's meal and an early supper before bed.
  // This only curates new choices. It never invalidates a meal already chosen.
  const omitted = new Map();
  const saveMeal = betweenHarvests && actor.needs.hunger < HUNGER.preserved && !actor.illness && minute % 1440 < 19 * 60;
  const rows = [...feasible];
  if (saveMeal) {
    for (const [id, action] of rows) {
      if (action.kind === 'food' && FULL_MEALS.has(action.meal)) omitted.set(id, 'save_portion');
    }
    if (omitted.size === rows.length) omitted.clear();
  }
  const residents = new Map(state.actors.map(other => [other.id, other]));
  const relevant = relevantPeople(actor, minute);
  const protectedChoices = new Map();
  const protect = (id, reason) => { if (id && !protectedChoices.has(id)) protectedChoices.set(id, reason); };
  protect(rows.find(([, action]) => action.kind === 'civic' && action.verb === 'raise')?.[0], 'proposal');
  const committed = commitmentsOn(state.world);
  for (const [id, action] of rows) {
    if (omitted.has(id)) continue;
    if (action.proposalKind === ALEHOUSE_MOTION || Object.hasOwn(alehouseJobs, action.job) || action.alehouseEvening) protect(id, 'alehouse_trial');
    if (action.job === shoePickupJob) protect(id, 'shoe_pickup');
    if (action.kind === 'civic' && action.verb === 'position') protect(id, 'position');
    if (committed && (action.appeal || action.verb === 'planAttendance' || action.verb === 'cancelAttendance' ||
        action.proposalKind === 'salt' || action.saltProject && state.world.projects.some(p =>
          p.key === action.saltProject && p.backers?.includes(actor.id)))) protect(id, 'commitment');
    if (action.kind === 'ballot') protect(id, 'ballot');
    if (action.kind === 'review' || action.requestId || action.commitmentId || action.verb === 'ask' ||
        (action.verb === 'share' && action.fact?.kept && action.fact?.requestId)) protect(id, 'request');
    if (lifeVerbs.has(action.verb)) protect(id, 'life');
    if (action.kind === 'meeting' || action.feast) protect(id, 'village_event');
    if (action.kind === 'teach') protect(id, 'lesson');
    if (action.kind === 'compose') protect(id, 'songwriting_project');
    if (action.leadKey) protect(id, 'song_lead');
    if (action.kind === 'matter') protect(id, 'open_matter');
    if (action.kind === 'pastime') protect(id, 'pastime');
    if (action.walkStory) protect(id, 'walk_story');
    if (action.kind === 'skill' || action.kind === 'skillWork') protect(id, 'skill');
    if (action.kind === 'food' && actor.needs.hunger >= PILOT.mealAt) protect(id, 'due_meal');
    if (action.preparedMealNearby) protect(id, 'nearby_prepared_meal');
    if (action.job === 'fetchPreserved' || action.householdBreakfast) protect(id, 'household_breakfast');
    if (action.seasonalFood) protect(id, 'seasonal_food');
    if (action.urgentWood) protect(id, 'winter_hearth');
    if (action.wildForage || action.scoutingFishing || action.salmonNet) protect(id, 'foraging_outing');
    if (action.largeCure) protect(id, 'winter_supplies');
    if (action.kind === 'rest' && (isNight(minute) || tooIll(actor) ||
        Math.max(actor.needs.fatigue, actor.needs.cold ?? 0) >= PILOT.urgent)) protect(id, 'rest');
  }
  const trade = rows.filter(([, action]) => isOwnTrade(actor, action));
  if (actor.trade === 'report') {
    trade.sort(([, a], [, b]) => (actor.rounds?.[a.target] ?? -1) - (actor.rounds?.[b.target] ?? -1));
  }
  protect(trade[0]?.[0], 'own_trade');
  if (actor.trade === 'bake' && !trade.length && supplies.grain >= breadJobs.mill.takes.grain)
    protect(rows.find(([, action]) => action.kind === 'inspect')?.[0], 'oven_check');
  protect(preferredOuting(actor, feasible)?.choice, 'preferred_outing');
  protect(restockingPreference(actor, state.world, feasible)?.choice, 'restocking');
  if (dogNeedingScraps(state.world, actor)) protect(rows.find(([, action]) => action.job === 'fetchBread')?.[0], 'pet_care');

  // With no meal to hand, let a hungry household see a way to make one.
  // Work still needs a willing resident, daylight and actual ingredients.
  const meal = rows.some(([id, a]) => a.kind === 'food' && !omitted.has(id));
  const childrenMissed = breakfastStillShort(state.world.cottages?.[actor.home], minute);
  const short = actor.needs.hunger >= PILOT.mealAt || childrenMissed;
  let provision;
  if (short && !meal) {
    const choices = childrenMissed && actor.needs.hunger < PILOT.urgent ? [...BREAKFAST, ...SUPPER] : [...SUPPER, ...BREAKFAST];
    for (const job of [...choices, ...OUTINGS]) {
      provision = rows.find(([, a]) => a.job === job)?.[0];
      if (provision) break;
    }
    protect(provision, 'food_shortage');
  }

  // Leave room to heat the cottage before proposing extra food outings.
  const home = state.world.cottages?.[actor.home];
  if (betweenHarvests && home?.woodpile < 2 && protectedChoices.size < target) {
    protect(rows.find(([, a]) => a.job === 'fetchWood')?.[0], 'winter_hearth');
  }
  // Replenish before the last salt fish is eaten. Use existing slots and
  // feasible outings only, so snow, daylight and a worn line still matter.
  if (lowBread && supplies.preserved < state.actors.length) {
    for (const job of OUTINGS) {
      if (job === 'hunt' && (supplies.meat >= 3 || supplies.game >= 2)) continue;
      if (protectedChoices.size >= target) break;
      protect(rows.find(([, a]) => a.job === job)?.[0], 'winter_supplies');
    }
  }

  const visits = shortlistVisits(rows.filter(([, a]) => a.kind === 'social'), actor, residents, relevant, state);
  const ordinaryNews = rows.filter(([id, action]) => action.verb === 'share' && !protectedChoices.has(id))
    .map(([id, action]) => ({ id, action, relevance: newsRelevance(action, residents.get(action.friendId), actor, relevant) }));
  const distantNews = new Set(ordinaryNews.filter(news => news.relevance < 0).map(news => news.id));
  const news = new Set(ordinaryNews.filter(item => item.relevance >= 0)
    .sort((a, b) => b.relevance - a.relevance || Number(Boolean(b.action.onSpot)) - Number(Boolean(a.action.onSpot)) ||
      (b.action.fact?.minute ?? 0) - (a.action.fact?.minute ?? 0))
    .slice(0, NEWS_LIMIT).map(item => item.id));

  const venues = new Set(rows.filter(([, a]) => a.company).map(([, a]) => a.target));
  const venue = rows.find(([, a]) => a.alehouseEvening)?.[1].target ?? companyVenue(actor, state, venues);
  const hungry = protectedChoices.size < target && (provision || meal && (actor.needs.hunger >= 65 || childrenMissed));
  // Leave room for other plans once the shelves are stocked. Keep personal
  // preferences, scouting, the salmon run and trade choices protected above.
  const stocked = supplies.bread + cooked + supplies.preserved >= 2 * state.actors.length;
  const work = [], company = [], visiting = [], telling = [], needs = [], other = [], festival = [];
  for (const [id, action] of rows) {
    if (protectedChoices.has(id) || omitted.has(id)) continue;
    if (stocked && !short && ((action.job === 'fish' && supplies.fish >= 4) ||
        (action.job === 'hunt' && (supplies.meat >= 3 || supplies.game >= 1)))) {
      omitted.set(id, 'food_in_store');
      continue;
    }
    // A pressing meal puts casual calls and walks on hold. If there is
    // food work to do but nothing ready to eat, leave optional chores
    // for later. Protected duties and a resident's own trade stay in view.
    if (hungry && (action.kind === 'social' || action.kind === 'leisure' ||
        provision && action.kind === 'work' && !FOOD_WORK.has(action.job))) {
      omitted.set(id, 'meal_due');
    } else if (action.kind === 'festival') festival.push(id);
    else if (action.kind === 'social') {
      if (visits.has(id)) visiting.push(id);
      else omitted.set(id, 'visit_limit');
    } else if (action.verb === 'share') {
      if (news.has(id)) telling.push(id);
      else omitted.set(id, distantNews.has(id) ? 'news_audience' : 'news_limit');
    } else if (action.company && action.target === venue) company.push(id);
    else if (action.kind === 'leisure' && venues.has(action.target)) omitted.set(id, 'company_by_place');
    else if (action.kind === 'work' || action.kind === 'report') work.push(id);
    else if (['food', 'rest', 'inspect'].includes(action.kind)) needs.push(id);
    else other.push(id);
  }
  work.sort((a, b) => workPriority(feasible.get(b)) - workPriority(feasible.get(a)));
  const groups = [work, company, needs, visiting, telling, other];
  const selected = new Set(protectedChoices.keys());
  for (let i = 0; selected.size < target && groups.some(group => i < group.length); i++) {
    for (const group of groups) {
      if (group[i]) selected.add(group[i]);
      if (selected.size >= target) break;
    }
  }
  // Start with the usual menu. A break or a friend may replace an ordinary
  // social option, never dinner, a shift or a household duty. Keep rest
  // available even if all the other places are needed for essential work.
  function offerCare(id, reason) {
    if (!id) return;
    if (!selected.has(id) && selected.size >= target) {
      const spare = [...selected].reverse().find(key => !protectedChoices.has(key) &&
        (visiting.includes(key) || company.includes(key) || telling.includes(key)));
      if (spare) selected.delete(spare);
      else if (reason === 'festival' || (reason === 'low_morale' && betweenHarvests)) return;
    }
    protect(id, reason);
    selected.add(id);
  }
  if (lowStamina(actor)) offerCare(rows.find(([, action]) => action.kind === 'rest')?.[0], 'low_stamina');
  if (lowMorale(actor) && !isNight(minute) && !actor.illness && !short && protectedChoices.size < target) {
    const friend = visiting.filter(id => warmthOf(actor, feasible.get(id).friendId) > 0).sort((a, b) =>
      warmthOf(actor, feasible.get(b).friendId) - warmthOf(actor, feasible.get(a).friendId))[0];
    offerCare(friend ?? company[0], 'low_morale');
  }
  // Use a spare or recreational spot only. An invitation cannot displace a
  // meal, an inspection, a trip to the river, or the resident's own trade.
  if (festival.length && !short) {
    for (const id of festivalShortlist(actor, minute, festival, feasible)) offerCare(id, 'festival');
  }
  const drives = driveReadings(actor,state.world);
  // Retain one highly relevant personal opportunity when ordinary stock
  // reports would otherwise crowd it out. Never drop a protected choice.
  if (drives && !short && !isNight(minute) && !tooIll(actor)) {
    const pull = id => personalPull(actor,feasible.get(id),drives);
    const better = [...visiting,...company,...other].filter(id=>!selected.has(id) && pull(id)>=5)
      .sort((a,b)=>pull(b)-pull(a))[0];
    if (better) {
      const spare = [...selected].find(id=>telling.includes(id) && !protectedChoices.has(id));
      if (spare || selected.size<target) {
        if (spare) { selected.delete(spare); omitted.set(spare,'personal_interest'); }
        selected.add(better);
      }
    }
  }
  const menu = new Map(rows.filter(([id]) => selected.has(id)));
  const audit = {
    ...(quietPilot(state.world, actor) && { mindRebuild: 'quiet' }),
    ...(state.world.interests && { ownTime: ownTimeOffer(actor, state.world, feasible, menu) }),
    target,
    feasible: feasible.size,
    protected: Object.fromEntries(protectedChoices),
    omitted: rows.filter(([id]) => !selected.has(id)).map(([id, action]) => ({
      id, reason: omitted.get(id) ?? 'menu_target', kind: action.kind, ...(action.job && { job: action.job }),
    })),
    ...(ownTrade && { ownTrade: { job: actor.trade, status: ownTrade.status } }),
  };
  const companions = companySeen(actor, state, menu);
  const seat = venue && familiarSeat(actor, state.world, venue);
  if (seat && [...menu.values()].some(a => a.company && !a.alehouseEvening && a.target === venue)) {
    audit.familiarSeat = { site: venue, friend: seat.friend.id, last: seat.last, days: seat.days, kind: seat.kind };
  }
  const familiar = audit.familiarSeat && seat.days > 1 && residents.get(seat.friend.id);
  return { menu, audit, context: {
    ...(familiar && (familiar.arrived ?? 0) === seat.friend.arrived && {
      usualCompany: 'I have met ' + familiar.name + ' at ' + place(state.map, venue).name + ' around this hour on ' + seat.days + ' days.',
    }),
    ...(ownTrade?.note && { ownTrade: ownTrade.note }),
    ...(companions.length && { nearbyCompany: companions }),
  } };
}
