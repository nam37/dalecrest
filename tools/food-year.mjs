// Offline only. Replay a saved { world, actors, map, ledger } with the fitted
// action policy. Uses the same one-time recovery as the operator command.
// No provider calls, further deliveries, births, deaths or new residents.
// node tools/food-year.mjs snapshot.json > daily.jsonl
// Add --wood to measure household fuel and adult time. --seed N changes
// only the fitted policy's choice stream. --days N runs a shorter check.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { availableActions, startChosen, stepVillage } from '../sim.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { currentFood } from '../engine/arrival-food.mjs';
import { dateOf, villageTime } from '../engine/calendar.mjs';
import { collectionVisit } from '../engine/moot-round.mjs';
import { offerPursuit, choosePursuit } from '../engine/pursuits.mjs';
import { quirk } from '../engine/happenings.mjs';
import { foodLosses, recoveryReceipt } from '../food-recovery.mjs';
import { winterGrainTarget } from '../engine/nutrition.mjs';
import { mulberry, standinChoice } from './interest.mjs';
import { trackFirewood } from './wood-metrics.mjs';

const DAY = 1440;
const { world, actors, map, ledger } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const state = { world, actors, map, fixedPopulation: true };
const profile = JSON.parse(readFileSync(new URL('./agency-policy.json', import.meta.url), 'utf8'));
function integerOption(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i === -1) return fallback;
  const n = Number(process.argv[i + 1]);
  assert.ok(Number.isSafeInteger(n) && n > 0, name + ' needs a positive integer');
  return n;
}
const policySeed = integerOption('--seed', 977);
const random = mulberry(policySeed), start = world.minute, first = dateOf(start);
const children = () => Object.values(world.cottages).reduce((n, c) => n + (c.children?.length ?? 0), 0);
const population = [actors.length, children()], reviewed = new Map();
const before = currentFood(state);
if (!world.foodRecovery) {
  const plan = foodLosses(world, ledger);
  assert.ok(plan.records, 'No refund evidence in this save');
  world.foodRecovery = recoveryReceipt(world, plan);
}
stepVillage(state, { minutes: 0 });
const wood = process.argv.includes('--wood') ? trackFirewood(state) : null;
const balances = () => ({ ...world.foodRecovery.remaining });
const stocks = () => Object.fromEntries(['bread', 'preserved', 'cooked', 'fish', 'meat', 'game', 'flour', 'grain', 'wood']
  .map(item => [item, world.supplies[item]]));
const report = row => console.log(JSON.stringify(row));
const barn = () => ({ at: villageTime(world.minute), grain: world.supplies.grain, capacity: world.capacity.grain,
  target: winterGrainTarget(world, actors), flour: world.supplies.flour, fields: Object.keys(world.fields).length });
report({ start: villageTime(start), population, policySeed, before, recovered: currentFood(state), waiting: balances(), capacity: world.capacity,
  credited: world.foodRecovery.credited, grainDelivery: world.foodRecovery.grainDelivery, barn: barn() });

let decisions = 0;
function decide(actor, visit) {
  // As in agency-trials, give each resident a separate pursuit review at
  // most once per three days. This does not consume the village random stream.
  if (!visit && world.minute - (reviewed.get(actor.id) ?? -Infinity) >= 3 * DAY) {
    const offer = offerPursuit(actor, world);
    if (offer) {
      reviewed.set(actor.id, world.minute);
      const window = Math.floor((world.minute - start) / (3 * DAY));
      const index = Math.floor(quirk(actor, 'review-0-' + window) * offer.options.length);
      choosePursuit(actor, world, offer, offer.options[index].id, null);
    }
  }
  const diagnostics = {}, feasible = availableActions(actor, state, diagnostics);
  const { menu, audit } = shapeActionMenu(actor, state, feasible, diagnostics.ownTrade);
  if (!menu.size) return;
  if (world.supplies.grain < 2) {
    assert.ok(![...menu.values()].some(a => a.verb === 'ask' && a.item === 'flour'));
    assert.ok(!Object.values(audit.protected).includes('oven_check'));
  }
  const choice = standinChoice(actor, state, menu, random, profile);
  assert.ok(startChosen(actor, state, choice, { id: String(++decisions), pastimes: diagnostics.pastimes }));
}

let end = start + 365 * DAY;
if (dateOf(end).day !== first.day || dateOf(end).month !== first.month) end += DAY;
end = start + integerOption('--days', (end - start) / DAY) * DAY;
let low = currentFood(state), lowDawn, missed = 0, hungry = 0, empty = 0, underDay = 0, last;
const november = [], shifts = {}, output = {};
let peak = barn(), observed = 0;
for (let day = 1; world.minute < end; day++) {
  let minimum, dawn, meals = 0, harvest = 0, milled = 0, rent = 0, ale = 0, seed = 0;
  const openingGrain = world.supplies.grain + (world.foodRecovery.remaining.grain ?? 0);
  const observe = () => {
    observed++;
    wood?.observe();
    const reserve = currentFood(state);
    if (world.supplies.grain > peak.grain) peak = barn();
    if (world.minute % DAY === 0 || world.minute % DAY === 360) {
      const d = dateOf(world.minute);
      if (d.month === 11 && d.day === 1) november.push({ ...barn(), ready: reserve.readyDays, unprepared: reserve.unpreparedDays });
    }
    assert.ok(Number.isFinite(reserve.readyDays) && reserve.readyDays >= 0);
    if (!minimum || reserve.readyDays < minimum.readyDays) minimum = reserve;
    if (reserve.readyDays < low.readyDays) low = { ...reserve, stocks: stocks(), waiting: balances() };
    if (reserve.readyDays === 0) empty++;
    if (reserve.readyDays < 1) underDay++;
    for (const actor of actors) {
      const visit = world.ballotRound && collectionVisit(actor, state);
      if (visit || actor.action.kind === 'waiting') decide(actor, visit);
    }
    world.haps?.say?.splice(0);
    last = reserve;
  };
  const events = stepVillage(state, { minutes: DAY, externalActions: true, allowImmigration: false, observe });
  assert.deepEqual([actors.length, children()], population);
  for (const { outcome: o, type } of events) {
    if (!o) continue;
    assert.ok(!o.spoiled && !o.larderSpoiled);
    if (o.foodReserve) {
      dawn = o.foodReserve;
      missed += o.missedBreakfasts;
      hungry += o.hungryAdults;
      if (!lowDawn || dawn.readyDays < lowDawn.readyDays) lowDawn = dawn;
    }
    meals += o.meal?.portions ?? 0;
    if (type === 'work' && o.status === 'completed' && ['harvest', 'mill', 'bake'].includes(o.job)) {
      shifts[o.job] = (shifts[o.job] ?? 0) + 1;
      const item = { harvest: 'grain', mill: 'flour', bake: 'bread' }[o.job];
      output[item] = (output[item] ?? 0) + (o.stockDelta?.[item] ?? 0);
    }
    if (o.job === 'harvest') harvest += o.stockDelta?.grain ?? 0;
    if (o.job === 'mill') milled -= o.stockDelta?.grain ?? 0;
    if (o.job === 'brewAle') ale -= o.stockDelta?.grain ?? 0;
    if (o.job === 'sowPlot') seed -= o.stockDelta?.grain ?? 0;
    rent += o.rent?.grain ?? 0;
  }
  const closingGrain = world.supplies.grain + (world.foodRecovery.remaining.grain ?? 0);
  const otherGrain = closingGrain - openingGrain - harvest + milled + rent + ale + seed;
  report({ day, date: villageTime(minimum.minute), low: minimum.readyDays, dawn: dawn.readyDays,
    ready: last.readyDays, raw: last.unpreparedDays, meals, harvest, milled, rent, ale, seed, otherGrain,
    stocks: stocks(), waiting: balances(), barn: barn(), missed, hungry, empty, underDay, decisions,
    ...(wood && { wood: wood.closeDay(events) }) });
}
assert.equal(observed, end - start);
report({ finish: villageTime(world.minute), minutes: observed, population, decisions, low, lowAt: villageTime(low.minute),
  shifts, output, peak, november,
  lowDawn, lowDawnAt: villageTime(lowDawn.minute), final: last, missed, hungry, empty, underDay,
  ...(wood && { wood: wood.summary() }) });
