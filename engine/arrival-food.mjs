// A traveller eats from the day they arrive. Count only meals that can reach the
// table in time, without changing the stock counts residents use for other decisions.
import { BATCHES_PER_SHIFT, VILLAGE_DAY_MINUTES as DAY, breadJobs, leatherJobs, provisionJobs, wildFoodCommodities } from './commodities.mjs';
import { forecastHeating, woodYield } from './firewood.mjs';
import { HUNGER, HUNGRY_AT_DAWN, foodReserve, hungerPerMinute } from './nutrition.mjs';
import { tooIll } from './lives.mjs';
import { placesOf } from './roads.mjs';
import { salmonSeason } from './salmon.mjs';
import { chill, dayTemp, fuelPerHearth, weatherAt } from './seasons.mjs';
import { standingProduce } from './smallholding.mjs';
import { daysToHarvest, ripeningOn } from './stores.mjs';
import { sharedFood } from './fresh-food.mjs';
import { wildAvailable } from './wild-forage.mjs';
import { repairLoss, restDay } from './workday.mjs';

const HISTORY = 14, MIN_HISTORY = 7, CREDIT = 0.5;
// The entry check includes private larders and the traveller's pack. Half a
// day must be on shared shelves. Keep the full day for dawn and forecast checks.
const READY_DAYS = 2, SHARED_DAYS = 0.5;
const EMERGENCY_DAYS = 1, MARGIN = 20;
// Two personal meals for the road. They can cover the traveller's own share
// of the first two days, never the village's common emergency reserve.
export const TRAVEL_PORTIONS = 2;
const wildFoods = Object.keys(wildFoodCommodities).filter(item => HUNGER[item]);
const inputs = ['wood', 'grain', 'fish', 'game', 'peas', 'apples', ...wildFoods];
const dayOf = minute => Math.floor(minute / DAY);
const add = (row, key, amount) => { row[key] = (row[key] || 0) + amount; };

// A bounded part of the save. Include blank days, exclude the first partial day
// after an upgrade and never infer a delivery from an unfinished or turned-away load.
export function recordArrivalFood(world, events) {
  const { minute } = world, day = dayOf(minute);
  let history = world.arrivalFoodHistory;
  if (history?.minute !== minute - 1) history = world.arrivalFoodHistory = { days: [], start: minute };
  history.minute = minute;
  if (history.days.at(-1)?.day !== day) {
    history.days.push({ day });
    if (history.days.length > HISTORY + 1) history.days.shift();
  }
  const row = history.days.at(-1);
  for (const { type, outcome } of events) {
    if (!outcome) continue;
    if (outcome.foodReserve && (outcome.hungryAdults || outcome.missedBreakfasts || outcome.foodReserve.readyDays < EMERGENCY_DAYS)) {
      row.shortage = true;
    }
    const losses = outcome.spoiled ?? outcome.larderSpoiled;
    if (losses) for (const [item, amount] of Object.entries(losses)) add(row, item + 'Lost', amount);
    if (type !== 'work' || outcome.status !== 'completed') continue;
    if (outcome.job === 'fish' && !outcome.salmonNet) add(row, 'casts', 1);
    for (const [item, amount] of Object.entries(outcome.stockDelta ?? {})) {
      if (item === 'wood' && outcome.job !== 'cut') continue; // A returned load is not fresh fuel.
      if (amount > 0 && inputs.includes(item)) add(row, item === 'fish' && outcome.salmonNet ? 'salmon' : item, amount);
    }
  }
}

function recentFood(world) {
  const history = world.arrivalFoodHistory, day = dayOf(world.minute);
  // The check runs before the current minute's events are committed.
  const rows = history && (history.minute === world.minute || history.minute === world.minute - 1) ? history.days : [];
  const complete = rows.filter(row => row.day < day && row.day * DAY >= history.start);
  const count = complete.length, enough = count >= MIN_HISTORY;
  const total = key => complete.reduce((sum, row) => sum + (row[key] || 0), 0);
  const average = key => enough ? CREDIT * total(key) / count : 0;
  // Past spoilage remains in the journal. It no longer predicts lost deliveries.
  const rates = Object.fromEntries(inputs.map(item => [item, average(item)]));
  // Cutting stops on days of rest. Apply the safety discount once, to the
  // actual workday rate, including working days when nobody cut anything.
  const workdays = complete.filter(row => !restDay(row.day * DAY));
  const wood = enough && workdays.length
    ? workdays.reduce((n, row) => n + (row.wood ?? 0), 0) / workdays.length : null;
  rates.wood = CREDIT * (wood ?? 0);
  rates.salmon = average('salmon');
  // Count empty trips in the denominator for an ordinary cast.
  const casts = total('casts');
  const perCast = casts >= MIN_HISTORY ? Math.min(CREDIT * fish.makes.fish, rates.fish * count / casts) : 0;
  return { count, rates, perCast, wood,
    shortage: rows.some(row => row.day >= day - 2 && row.shortage) };
}

const { mill, bake } = breadJobs;
const { cookFish, fish } = provisionJobs;
const meatPerGame = leatherJobs.dressGame.makes.meat;
const nonNegative = n => Math.max(0, n);

// Allow four shifts per worker and up to six per working site, respecting the
// queue and the smaller batches from a worn mill or oven. Never round up inputs.
function batches(sites, workers, output, available) {
  let made = 0, used = 0, shifts = 0;
  for (const loss of sites) {
    const count = Math.min(6, workers * 4 - shifts, Math.ceil((available - used) / BATCHES_PER_SHIFT));
    if (count <= 0) break;
    const loads = Math.min(available - used, count * BATCHES_PER_SHIFT);
    made += loads * (output - loss);
    used += loads;
    shifts += count;
  }
  return { made, used, shifts };
}

function forecast(state, recent, reserve, { traveller = true, fishing = 1, salmon = true, cooling = 0, outlook = false, farm } = {}) {
  const { actors, map, world } = state, { capacity, minute } = world;
  const supplies = sharedFood(world);
  const able = actors.filter(actor => !tooIll(actor));
  const millers = able.filter(actor => actor.trade === 'mill').length;
  const bakers = able.filter(actor => actor.trade === 'bake').length;
  const sites = kind => placesOf(map, kind).map(p => repairLoss(world, p.id)).filter(Number.isFinite).sort();
  const mills = sites('mill'), ovens = sites('oven'), fields = sites('field').length;
  const hall = sites('hall').length > 0, wood = sites('wood').length > 0, bank = sites('fishing').length > 0;
  const garden = sites('garden').length > 0, orchard = sites('orchard').length > 0;
  const patches = placesOf(map, 'wildPatch').filter(site => wildFoods.includes(site.crop));
  const dailyAdults = temp => (actors.length + Number(traveller)) * DAY * hungerPerMinute(chill(temp));
  const heat = forecastHeating(world, actors, traveller);
  const children = reserve.dailyNeed - dailyAdults(dayTemp(minute, map.seed));
  const days = farm?.days ?? daysToHarvest(minute) + MARGIN;
  const { rates } = recent;
  const rawBatches = Math.floor(supplies.fish / cookFish.takes.fish)
    + Math.floor((supplies.meat + supplies.game * meatPerGame) / provisionJobs.cookMeat.takes.meat)
    + Math.floor(supplies.mutton / provisionJobs.cookMutton.takes.mutton);
  const game = wood ? Math.min(capacity.game, able.length, rates.game) : 0;
  const meat = Math.min(capacity.meat, game * meatPerGame);
  // Picking the same peas twice cannot help a later day. Produce and the
  // weather are shared by all trials because no specialist changes them.
  const picked = { peas: 0, apples: 0 };
  const calendar = Array.from({ length: days }, (_, i) => {
    const when = minute + (farm ? i + 1 : i) * DAY, temp = dayTemp(when, map.seed) - cooling, sky = weatherAt(when, map.seed);
    const crop = standingProduce(world.smallholding, when);
    let produce = wildFoods.reduce((points, item) => {
      const available = patches.filter(site => site.crop === item).reduce((sum, site) =>
        sum + wildAvailable({ minute: when, wildPatches: world.wildPatches }, site), 0);
      return points + HUNGER[item] * Math.min(rates[item], available, capacity[item], able.length);
    }, 0);
    for (const item of ['peas', 'apples']) {
      if (item === 'peas' ? !garden : !orchard) continue;
      const amount = Math.min(rates[item], nonNegative(crop[item] - picked[item]), able.length, capacity[item]);
      picked[item] += amount;
      produce += amount * HUNGER[item];
    }
    // Today's dawn may already have charged the households.
    const dawn = !farm && minute % DAY >= 360 ? when + DAY : when;
    const fuel = heat(fuelPerHearth(dayTemp(dawn, map.seed) - cooling)).shared;
    return { need: children + dailyAdults(temp), fuel, load: woodYield(sky), work: !restDay(when),
      grain: farm ? ripeningOn(when, map.seed, sky) : Math.min(rates.grain, fields * ripeningOn(when, map.seed, sky)),
      produce: farm ? produce * farm.yield + farm.pick(when) : produce,
      fishing: bank && sky.snow < 0.55, salmon: salmon && salmonSeason(when) ? rates.salmon : 0 };
  });
  return trade => {
    let grain = supplies.grain, storedBatches = rawBatches;
    let flour = supplies.flour, fuel = supplies.wood - (farm?.wood ?? 0), bread = supplies.bread;
    let preserved = supplies.preserved * HUNGER.preserved;
    let other = reserve.readyDays * reserve.dailyNeed - bread * HUNGER.bread - preserved;
    let minimum = reserve.readyDays;
    let lowDay = 0, shortOnDay = minimum < EMERGENCY_DAYS ? 0 : null, fuelLimited = null;
    const points = { bread: 0, provisions: 0, produce: 0 };
    let limit = null;
    for (const [i, day] of calendar.entries()) {
      // Credit half a specialist's work from tomorrow. A second fisher cannot add a second net.
      const extra = job => i > 0 && job === trade ? CREDIT : 0;
      if (farm) grain += farm.reap(i + 1, day, capacity.grain - grain);
      if (day.work) {
        if (wood) {
          const gathered = (farm ? farm.cutters * 4 * day.load : Math.min(rates.wood, able.length * day.load))
            + extra('cut') * day.load;
          // Do not discard an existing outdoor stack. No speculative gathering
          // beyond the planned space once it is stocked.
          fuel += Math.min(nonNegative(capacity.wood - fuel), gathered);
        }
        if (!farm) grain = Math.min(capacity.grain, grain + Math.min(day.grain, able.length * breadJobs.harvest.maximumOutput.grain));
        const ground = batches(mills, millers + extra('mill'), mill.makes.flour,
          Math.floor(Math.min(grain / mill.takes.grain, (capacity.flour - flour) / mill.makes.flour)));
        flour += ground.made;
        grain -= ground.used * mill.takes.grain;
      }
      if (outlook && fuel < day.fuel) fuelLimited ??= i + 1;
      fuel = nonNegative(fuel - day.fuel);
      let loaves = 0;
      if (day.work) {
        const room = Math.floor(Math.min(flour / bake.takes.flour, (capacity.bread - bread) / bake.makes.bread));
        const loads = Math.min(room, Math.floor(fuel / bake.takes.wood) * BATCHES_PER_SHIFT);
        const baked = batches(ovens, bakers + extra('bake'), bake.makes.bread, loads);
        if (outlook && loads < room && batches(ovens, bakers, bake.makes.bread, room).made > baked.made) fuelLimited ??= i + 1;
        loaves = baked.made;
        bread += loaves;
        flour -= baked.used * bake.takes.flour;
        fuel -= baked.shifts * bake.takes.wood;
        if (farm && bread < day.need / HUNGER.bread) {
          if (room > baked.used) limit ??= loads < room ? 'fuel' : 'oven';
          else if (grain >= mill.takes.grain && flour < bake.takes.flour) limit ??= 'mill';
          else if (capacity.bread < bake.makes.bread) limit ??= 'bread storage';
        }
      }
      // Already stored fish and meat wait for labour and fuel. Count each batch
      // once, without banking speculative catches beyond the day of the catch.
      const catchToday = day.fishing ? fishing * Math.min(capacity.fish, able.length * fish.makes.fish + day.salmon,
        rates.fish + day.salmon + (extra('fish') ? recent.perCast : 0)) : 0;
      const expected = catchToday / cookFish.takes.fish + meat / provisionJobs.cookMeat.takes.meat;
      const available = hall ? Math.min(Math.floor(capacity.cooked / cookFish.makes.cooked), able.length, storedBatches + (i ? expected : 0)) : 0;
      const cookedBatches = Math.min(available, Math.floor(fuel / cookFish.takes.wood));
      if (outlook && cookedBatches < available) fuelLimited ??= i + 1;
      fuel -= cookedBatches * cookFish.takes.wood;
      storedBatches = nonNegative(storedBatches - cookedBatches);
      const cooked = cookedBatches * cookFish.makes.cooked * HUNGER.cooked;
      points.bread += loaves * HUNGER.bread;
      points.provisions += cooked;
      points.produce += day.produce;
      // Limit prospective meals to that day's demand, even with a strong catch.
      const packedMeal = traveller && i < TRAVEL_PORTIONS ? HUNGER.preserved : 0;
      // Empty the bread shelf before drawing on the preserved reserve.
      // Otherwise the next bake has no room and days of rest cause false shortages.
      const need = nonNegative(day.need - packedMeal - cooked - day.produce);
      const fromBread = Math.min(bread * HUNGER.bread, nonNegative(need - other));
      preserved -= nonNegative(need - other - fromBread);
      other = nonNegative(other - need);
      bread -= fromBread / HUNGER.bread;
      const left = (other + bread * HUNGER.bread + preserved) / day.need;
      if (left < minimum) lowDay = i + 1;
      minimum = Math.min(minimum, left);
      // The arrival check stops on the first breach. A report follows the
      // same trial to its lowest point, stopping at an empty reserve.
      if (outlook) {
        if (minimum < EMERGENCY_DAYS) shortOnDay ??= i + 1;
        if (!farm && minimum <= 0) break;
        continue;
      }
      if (!Number.isFinite(minimum) || minimum < EMERGENCY_DAYS) return { safe: false, days, shortOnDay: i + 1, minimum, points };
    }
    // A negative balance here measures cumulative unmet demand. Carry it
    // forward so a second field can still be compared after an early shortage.
    if (farm) return { minimum, lowDay, shortOnDay, fuelLimited, limit, loaves: points.bread / HUNGER.bread };
    if (outlook) return { days, minimum: nonNegative(minimum), lowDay, shortOnDay, fuelLimited };
    return { safe: true, days, minimum, points };
  };
}

export function farmTrial(state, farm) {
  const reserve = foodReserve(state, chill(dayTemp(state.world.minute, state.map.seed)));
  return forecast(state, recentFood(state.world), reserve,
    { traveller: false, outlook: true, fishing: farm.fishing, farm })();
}

// Current residents only. Recount at the moment of a choice or completion.
// This is the same ready reserve as Welfare, without a traveller or a forecast.
export function currentFood(state, extraAdults = 0) {
  return foodReserve(state, chill(dayTemp(state.world.minute, state.map.seed)), extraAdults);
}

export function foodOutlook(state) {
  const recent = recentFood(state.world);
  const current = currentFood(state), enlarged = currentFood(state, 1);
  const firewood = recent.wood == null ? null : { cautious: recent.rates.wood, observed: recent.wood };
  const trial = (options = {}, history = recent) => forecast(state, history, options.traveller ? enlarged : current,
    { outlook: true, traveller: false, ...options })();
  return {
    current, firewood, historyDays: recent.count, minimumHistory: MIN_HISTORY, recentShortage: recent.shortage,
    entry: { ...assessArrivalFood(state), readyTarget: READY_DAYS, sharedTarget: SHARED_DAYS,
      withPack: enlarged.readyDays + TRAVEL_PORTIONS * HUNGER.preserved / enlarged.dailyNeed },
    scenarios: current.dailyNeed ? {
      expected: trial(),
      ...(firewood && { recentWood: trial({}, { ...recent, rates: { ...recent.rates, wood: firewood.observed } }) }),
      poorFishing: trial({ fishing: 0.5 }), noSalmon: trial({ salmon: false }),
      harshWinter: trial({ cooling: 5 }), traveller: trial({ traveller: true }),
    } : {},
  };
}

export function assessArrivalFood(state) {
  const { actors, world } = state;
  const reserve = currentFood(state, 1);
  const recent = recentFood(world);
  const base = { readyDays: reserve.readyDays, commonDays: reserve.hallDays + reserve.storehouseDays,
    travelPortions: TRAVEL_PORTIONS, historyDays: recent.count, safe: false };
  if (recent.shortage || actors.some(a => a.needs.hunger >= HUNGRY_AT_DAWN)) return { ...base, reason: 'hunger' };
  const packedDays = TRAVEL_PORTIONS * HUNGER.preserved / reserve.dailyNeed;
  if (base.readyDays + packedDays < READY_DAYS || base.commonDays < SHARED_DAYS) return { ...base, reason: 'reserve' };
  const trial = forecast(state, recent, reserve);
  const ordinary = trial();
  if (ordinary.safe) return { ...base, ...ordinary, reason: 'sufficient' };
  if (recent.count >= MIN_HISTORY) {
    for (const trade of ['bake', 'mill', 'cut', 'fish']) {
      const assisted = trial(trade);
      if (assisted.safe) return { ...base, ...assisted, trade, reason: 'specialist' };
    }
  }
  return { ...base, ...ordinary, reason: 'shortfall' };
}
