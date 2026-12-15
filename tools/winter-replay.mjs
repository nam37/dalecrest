// Compare releases from the same { world, actors, map } save. No API key or database needed.
// node tools/winter-replay.mjs snapshot.json [days=155] [variants=1] [--first-variant=0] [--full-barn] [--without-festival]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { estimateActionTokens } from '../action-turns.mjs';
import { actionBody } from '../decisions.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { configureHappenings } from '../engine/happenings.mjs';
import { formatDate } from '../engine/calendar.mjs';
import { weatherAt } from '../engine/seasons.mjs';
import { availableActions, locationsOf, startChosen, stepVillage } from '../sim.mjs';
import { mulberry, standinChoice } from './interest.mjs';

const args = process.argv.slice(2);
const fullBarn = args.includes('--full-barn');
const withoutFestival = args.includes('--without-festival');
const offset = args.find(arg => arg.startsWith('--first-variant='));
const first = offset ? Number(offset.slice('--first-variant='.length)) : 0;
const [file, days = '155', variants = '1', ...extra] = args.filter(arg => !['--full-barn', '--without-festival', offset].includes(arg));
assert.ok(file && !extra.length && Number.isSafeInteger(first) && first >= 0 && [days, variants].every(n => Number.isSafeInteger(+n) && +n > 0),
  'Usage: node tools/winter-replay.mjs snapshot.json [days] [variants] [--first-variant=N] [--full-barn] [--without-festival]');
const saved = readFileSync(file, 'utf8');
const provisioning = new Set(['fish', 'hunt', 'mendPole', 'dressGame', 'cookFish', 'cureFish', 'cookMeat', 'smokeMeat']);

// Keep the original winter metric comparable. Count the wider food chain
// separately, including the walk to work and the trip home with supplies.
const foodJobs = new Set([...provisioning, 'cookMutton', 'smokeMutton', 'takeMutton',
  'harvest', 'mill', 'bake', 'waterBarley', 'gatherWild', 'fetchBread', 'fetchPreserved',
  'fetchPeas', 'fetchApples', 'fetchBilberries', 'fetchHazelnuts', 'sowPeas', 'tendPeas',
  'harvestPeas', 'plantApple', 'pruneApples', 'harvestApples']);
const freeTime = new Set(['social', 'leisure', 'pastime', 'festival']);

for (let variant = first; variant < first + Number(variants); variant++) {
  const state = JSON.parse(saved), { world, map } = state;
  if (fullBarn) world.supplies.grain = world.capacity.grain;
  if (withoutFestival) {
    world.festivalEnabled = false;
    delete world.festival;
  }
  const residents = state.actors.map(a => [a.id, a.arrived]);
  world.seed = (world.seed + 7919 * variant) >>> 0;
  const random = mulberry(977 + 131 * variant);
  configureHappenings(world, '1', true);
  const totals = { variant, days: +days, fullBarn, startingGrain: world.supplies.grain, harvested: {}, spoiled: {},
    flourMilled: 0, flourBaked: 0, loavesStocked: 0, emptyBreadMinutes: 0, emptyWithoutFlour: 0,
    emptyWithFlourAndWood: 0, preservedFullMinutes: 0, preservedPeak: 0, curedFishStocked: 0, curedFishTurnedAway: 0,
    fishingTrips: 0, netTrips: 0, salmonPortions: 0, huntingTrips: 0, fishLanded: 0, gameTaken: 0, provisioningMinutes: 0,
    life: { foodMinutes: 0, freeMinutes: 0, restMinutes: 0, moraleSum: 0, staminaSum: 0, hourlySamples: 0,
      dawns: 0, readyDaysSum: 0, lowDawns: 0, grown: [] },
    adultMinutes: 0, hunger70: 0, hunger85: 0, missedBreakfasts: 0, arrivals: [], departures: [],
    coldHearthMornings: 0, minutesWithoutWood: 0, decisions: 0, estimatedTokens: 0,
    festival: { enabled: !withoutFestival, menus: 0, minutes: 0, kept: 0, outcomes: {} } };
  for (let i = 0; i < +days * 1440; i++) {
    // Count actual time away, including travel, failed outings and processing.
    for (const { action } of state.actors) {
      if (provisioning.has(action.job)) totals.provisioningMinutes++;
      if (action.kind === 'festival') totals.festival.minutes++;
    }
    const events = stepVillage(state, { minutes: 1, externalActions: true });
    for (const { outcome, type, actorIds } of events) {
      if (type === 'arrival') totals.arrivals.push({ date: formatDate(world.minute),
        trades: actorIds.map(id => state.actors.find(actor => actor.id === id)?.trade) });
      // "departed" below checks the starting cohort. Also follow people who joined on the way.
      if (outcome?.life === 'left' || outcome?.life === 'died') totals.departures.push({
        date: formatDate(world.minute), id: actorIds[0], how: outcome.how,
      });
      if (outcome?.festival) {
        const { task, keptPlan } = outcome.festival, { outcomes } = totals.festival;
        outcomes[task] = (outcomes[task] ?? 0) + 1;
        if (keptPlan) totals.festival.kept++;
      }
      // Count the inputs at the oven and the goods that actually reached the shelves.
      const delta = outcome?.stockDelta;
      if (outcome?.job === 'mill') totals.flourMilled += delta?.flour ?? 0;
      if (outcome?.job === 'bake') {
        totals.flourBaked -= delta?.flour ?? 0;
        totals.loavesStocked += delta?.bread ?? 0;
      }
      if (outcome?.job === 'cureFish') {
        totals.curedFishStocked += delta?.preserved ?? 0;
        totals.curedFishTurnedAway += outcome.delivery?.undelivered?.preserved ?? 0;
      }
      if (outcome?.status === 'completed' && outcome.job === 'fish') {
        totals.fishingTrips++;
        totals.fishLanded += outcome.stockDelta?.fish ?? 0;
        if (outcome.salmonNet) {
          totals.netTrips++;
          totals.salmonPortions += outcome.stockDelta?.fish ?? 0;
        }
      }
      if (outcome?.status === 'completed' && outcome.job === 'hunt') {
        totals.huntingTrips++;
        totals.gameTaken += outcome.stockDelta?.game ?? 0;
      }
      if (outcome?.job === 'harvest' && outcome.stockDelta?.grain > 0) {
        totals.harvested[outcome.site] = (totals.harvested[outcome.site] ?? 0) + outcome.stockDelta.grain;
      }
      for (const [item, amount] of Object.entries(outcome?.spoiled ?? {})) {
        totals.spoiled[item] = (totals.spoiled[item] ?? 0) + amount;
      }
      if (outcome?.life === 'grown') totals.life.grown.push(formatDate(world.minute));
      if (outcome?.foodReserve) {
        totals.life.dawns++;
        totals.life.readyDaysSum += outcome.foodReserve.readyDays;
        if (outcome.foodReserve.readyDays < 1) totals.life.lowDawns++;
        totals.missedBreakfasts += outcome.missedBreakfasts;
        totals.coldHearthMornings += world.coldHearths.length;
      }
    }
    if (!world.supplies.wood) totals.minutesWithoutWood++;
    const { bread, flour, wood, preserved } = world.supplies;
    if (!bread) {
      totals.emptyBreadMinutes++;
      if (flour < 2) totals.emptyWithoutFlour++;
      else if (wood) totals.emptyWithFlourAndWood++;
    }
    if (preserved >= world.capacity.preserved) totals.preservedFullMinutes++;
    totals.preservedPeak = Math.max(totals.preservedPeak, preserved);
    for (const actor of state.actors) {
      totals.adultMinutes++;
      const { life } = totals;
      if (foodJobs.has(actor.action.job)) life.foodMinutes++;
      if (freeTime.has(actor.action.kind)) life.freeMinutes++;
      if (actor.action.kind === 'rest') life.restMinutes++;
      if (world.minute % 60 === 0) {
        life.moraleSum += actor.morale;
        life.staminaSum += actor.stamina;
        life.hourlySamples++;
      }
      if (actor.needs.hunger >= 70) totals.hunger70++;
      if (actor.needs.hunger >= 85) totals.hunger85++;
      if (actor.action.kind !== 'waiting') continue;
      const diagnostics = {}, feasible = availableActions(actor, state, diagnostics);
      const { menu, audit, context } = shapeActionMenu(actor, state, feasible, diagnostics.ownTrade);
      if (!menu.size) continue;
      if ([...menu.values()].some(a => a.kind === 'festival')) totals.festival.menus++;
      const body = actionBody(actor, world, menu, locationsOf(map, state.actors), weatherAt(world.minute, map.seed).text, context, audit);
      totals.estimatedTokens += estimateActionTokens(body);
      const choice = standinChoice(actor, state, menu, random);
      assert.ok(startChosen(actor, state, choice, { id: String(++totals.decisions) }));
    }
    world.haps?.say?.splice(0);
  }
  const departed = residents.filter(([id, arrived]) => !state.actors.some(a => a.id === id && a.arrived === arrived)).map(([id]) => id);
  console.log(JSON.stringify({ ...totals, adultsRemaining: state.actors.length, departed }));
}
