import { place } from './roads.mjs';
import { nextOutdoorStart, SPELL, weatherAt } from './seasons.mjs';
import { addFishingBank, forageJobs, LINE_WEAR_LIMIT, offerForaging, preparedBatchFits } from './foraging.mjs';
import { FIELD_HOLDS, growing, ripeningOn } from './stores.mjs';
import { finishVisitor, visitorChoices, visitorJobs, visitorObstacle } from './visitors.mjs';
import { finishHousehold, householdChoices, householdContext, householdJobs, householdObstacle, prepareHousehold, sweepCottage } from './households.mjs';
import { normalizeFreshFood } from './fresh-food.mjs';
import { HUNGER, winterDailyNeed } from './nutrition.mjs';
import { canStartShoeRepair, cobblerJob, cobblerJobs, cobblerOf, shoeCustomer, shoeJob, shoePickupJob, shoeRepair, wornShoes } from './footwear.mjs';
import { tradeOpen } from './workday.mjs';
import { seeShelves, storehouseOf } from './storehouse.mjs';
import { farmChoices, farmJobs, farmObstacle, finishFarmWork } from './smallholding.mjs';
import { alehouseJobs, alehouseWorkChoices, brewObstacle, finishBrew } from './alehouse.mjs';
import { offerWildForage, wildForage, wildForageJob } from './wild-forage.mjs';
import { basketChoices, basketJob, basketJobs, basketWorkObstacle, finishBasket } from './basketry.mjs';
import { basketryCommodities, breadJobs, commodities, craftCommodities, craftJobs, farmCommodities, materialJobs, wildFoodCommodities } from './commodities.mjs';
import { craftChoices, craftObstacle, finishCraft } from './crafts.mjs';

export const bedJob = 'repairBed';

export const villageJobs = {
  ...forageJobs,
  ...householdJobs,
  ...visitorJobs,
  ...farmJobs,
  ...alehouseJobs,
  ...cobblerJobs,
  ...basketJobs,
  ...craftJobs,
  [wildForageJob]: wildForage,
  [shoeJob]: shoeRepair,
  weed: { label: 'Weeding the barley strip', task: 'weeding', duration: 35, makes: {} },
  waterBarley: materialJobs.waterBarley,
  repairBed: materialJobs.repairBed,
  sweep: { label: 'Sweeping the cottage', task: 'sweeping', duration: 19, makes: {}, indoors: true },
  repairFloor: materialJobs.repairFloor,
};

const DAY = 1440;

export function prepareCottage(world, owner, site) {
  if (site?.kind !== 'cottage') return;
  world.cottages ??= {};
  const cottage = world.cottages[site.id] ??= { brokenBed: owner.id === 'agnes' };
  prepareHousehold(cottage);
  cottage.sweepDue ??= world.minute + (owner.id === 'agnes' ? 0 : 2 * DAY);
  cottage.floorDue ??= world.minute + (owner.id === 'agnes' ? 2 : 9) * DAY;
}

// Keep the common stock order in saved villages and reports residents can remember.
const addedStocks = ['game', 'meat', 'hide', 'fish', 'cooked', 'preserved', 'leather',
  ...Object.keys(farmCommodities), ...Object.keys(wildFoodCommodities), ...Object.keys(basketryCommodities), ...Object.keys(craftCommodities)];

// Allow a fortnight of preserved meals in the Storehouse and a day of
// prepared meals in the hall, even on the coldest days. Keep improvements.
export function expandFoodShelves(world, actors) {
  const demand = winterDailyNeed(world, actors);
  for (const [item, days, batch] of [['preserved', 14, 4], ['cooked', 1, 5]]) {
    const needed = batch * Math.ceil(days * demand / (batch * HUNGER[item]));
    world.capacity[item] = Math.max(world.capacity[item] ?? commodities[item].capacity, needed);
  }
}

export function normalizeVillageWork({ world, actors, map }) {
  expandFoodShelves(world, actors);
  for (const item of addedStocks) {
    world.capacity[item] ??= commodities[item].capacity;
    world.supplies[item] ??= commodities[item].initial;
  }
  normalizeFreshFood(world);
  addFishingBank(map);
  for (const actor of actors) prepareCottage(world, actor, place(map, actor.home));
  const agnes = actors.find(actor => actor.id === 'agnes');
  if (agnes && place(map, agnes.workplace)?.kind === 'field') {
    world.barleyStrip ??= { site: agnes.workplace, keeper: agnes.id, weeds: 2, moisture: 1 };
  }
}

export function tickBarley(world, sky, seed) {
  const strip = world.barleyStrip;
  if (!strip || world.minute % SPELL !== 0) return;
  if (world.minute % 1440 === 360) {
    // A tended strip ripens up to half again as fast as an untended one, and nothing grows in winter.
    const care = (1 + Number(strip.weeds < 2) + Number(strip.moisture >= 2)) / 2;
    world.fields[strip.site] = Math.min(FIELD_HOLDS, (world.fields[strip.site] ?? 0) + ripeningOn(world.minute, seed, sky) * care);
    if (growing(world.minute)) strip.weeds = Math.min(3, strip.weeds + 1);
  }
  if (sky.rain) strip.moisture = Math.min(4, strip.moisture + 1);
  else if ((world.minute % 1440 === 720 || world.minute % 1440 === 900) && sky.temp > 4) {
    strip.moisture = Math.max(0, strip.moisture - 1);
  }
}

export function bedRepairRequest(actor, world) {
  return Object.values(world.helpRequests || {}).find(request =>
    request.job === bedJob && request.askerId === actor.id && request.due >= world.minute);
}

export function repairBedSpec(actor) {
  const spec = villageJobs.repairBed;
  return actor.trade === 'mend' ? { ...spec, duration: 40, takes: { wood: 1 } } : spec;
}

export function ownWorkChoices(actor, state, offer, weary) {
  const { world, map } = state;
  const strip = world.barleyStrip;
  const daylight = nextOutdoorStart(world.minute) === world.minute, sky = weatherAt(world.minute, map.seed);
  if (strip?.keeper === actor.id && daylight && growing(world.minute)) {
    if (strip.weeds >= 2) offer('weed', strip.site, 54 - weary, 'Weeds are crowding my barley.');
    if (strip.moisture <= 1 && !sky.rain && !sky.snow) {
      offer('waterBarley', strip.site, 56 - weary, 'My barley strip is dry. Watering it takes two buckets from the common reserve.');
    }
  }
  const cottage = world.cottages?.[actor.home];
  if (cottage?.brokenBed && !bedRepairRequest(actor, world)) {
    offer(bedJob, actor.home, 54 - weary * 0.5, 'My broken bed makes it harder to recover when I rest.');
  }
  for (const request of Object.values(world.helpRequests || {})) {
    if (request.job !== bedJob || request.helperId !== actor.id || request.status !== 'accepted' || request.due < world.minute) continue;
    if (!world.cottages?.[request.site]?.brokenBed) continue;
    offer(bedJob, request.site, 76 - weary, 'I promised ' + request.asker + ' I would repair the bed.',
      { commitmentId: request.id, label: 'Repairing ' + request.asker + '’s bed as promised' });
  }
  if (world.minute >= cottage?.sweepDue) offer('sweep', actor.home, 36 - weary, 'The cottage needs sweeping. A clean room is easier to rest in.');
  if (world.minute >= cottage?.floorDue) offer('repairFloor', actor.home, 51 - weary * 0.6, 'A rotten board makes the cottage draughty.');
  const storehouse = storehouseOf(map);
  if (storehouse && wornShoes(actor) && !actor.shoeRepairReady && canStartShoeRepair(actor, state, shoeJob)) {
    offer(shoeJob, storehouse.id, 54 - weary, 'One piece of leather would re-sole my shoes and make long walks less tiring.');
  }
  if (actor.shoeRepairReady) {
    const ready = actor.shoeRepairReady;
    offer(shoePickupJob, ready.site, 68 - weary, 'My shoes are ready at the cottage.', { shoeOrderId: ready.orderId });
  }
  if (actor === cobblerOf(state) && tradeOpen('mend', world.minute)) {
    for (const order of Object.values(world.helpRequests || {})) {
      if (order.status !== 'accepted' || world.minute + cobblerJobs[cobblerJob].duration > order.due) continue;
      const customer = shoeCustomer(state, actor, order);
      if (customer && canStartShoeRepair(actor, state, cobblerJob, order)) offer(cobblerJob, actor.home, 74 - weary, 'I promised to mend ' + customer.name + '’s shoes.',
        { commitmentId: order.id, label: 'Re-soling ' + customer.name + '’s shoes at the bench' });
    }
  }
  offerForaging(actor, state, offer, sky, daylight, weary);
  if (daylight) offerWildForage(actor, state, offer, sky, weary);
  basketChoices(actor, state, offer, sky, weary);
  farmChoices(actor, state, offer, weary, daylight);
  craftChoices(actor, state, offer, sky, weary, daylight);
  householdChoices(actor, { world, map }, offer, weary, world.hearthRate || 0);
  visitorChoices(actor, { world, map }, offer, weary);
  alehouseWorkChoices(actor, state, offer, weary);
}

export function villageWorkObstacle(actor, state, sky) {
  const { world } = state;
  const { job, target, commitmentId } = actor.action;
  if (job === 'brewAle') return brewObstacle(actor, state);
  if (!preparedBatchFits(actor, state, job, false)) return 'the hall already had enough prepared portions';
  if (Object.hasOwn(basketJobs, job)) return basketWorkObstacle(actor, state);
  if (Object.hasOwn(craftJobs, job)) return craftObstacle(actor, state, sky);
  if (Object.hasOwn(householdJobs, job)) return householdObstacle(actor, world);
  if (Object.hasOwn(visitorJobs, job)) return visitorObstacle(actor, world);
  if (Object.hasOwn(farmJobs, job)) return farmObstacle(world, job);
  if (job === shoeJob && (!wornShoes(actor) || actor.shoeRepairReady)) return 'the shoes no longer needed mending';
  if (job === shoePickupJob && (actor.shoeRepairReady?.orderId !== actor.action.shoeOrderId || actor.shoeRepairReady?.site !== target)) {
    return 'there was no pair waiting at this cottage';
  }
  if (job === cobblerJob) {
    const order = world.helpRequests?.[commitmentId];
    if (actor.home !== target || order?.status !== 'accepted' || !shoeCustomer(state, actor, order)) return 'the shoe order was no longer open at this bench';
  }
  if (job === 'weed' && !(world.barleyStrip?.weeds >= 2)) return 'the strip had already been weeded';
  if (job === 'waterBarley' && (!(world.barleyStrip?.moisture <= 1) || sky.rain || sky.snow)) return 'the strip no longer needed watering';
  if (job === bedJob) {
    if (!world.cottages?.[target]?.brokenBed) return 'the bed had already been repaired';
    if (commitmentId && world.helpRequests?.[commitmentId]?.status !== 'accepted') return 'the request was no longer open';
    if (!commitmentId && bedRepairRequest(actor, world)) return 'there was already a request open for the bed';
  }
  if (job === 'sweep' && !(world.minute >= world.cottages?.[target]?.sweepDue)) return 'the cottage had already been swept';
  if (job === 'repairFloor' && !(world.minute >= world.cottages?.[target]?.floorDue)) return 'the floorboard had already been replaced';
  return null;
}

export function finishVillageWork(actor, state, spec) {
  const { world, map } = state;
  const { job, target } = actor.action;
  if (job === cobblerJob) {
    const order = world.helpRequests[actor.action.commitmentId];
    const customer = shoeCustomer(state, actor, order);
    customer.shoeRepairReady = { orderId: order.id, site: target, cobblerId: actor.id };
    return 're-soled ' + customer.name + '’s shoes and left them ready to collect';
  }
  if (job === shoePickupJob) {
    actor.shoeWear = 0;
    return 'collected their re-soled shoes from the cobbler’s cottage';
  }
  if (job === 'brewAle') return finishBrew(world);
  if (job === basketJob) return finishBasket(actor, world);
  if (Object.hasOwn(craftJobs, job)) return finishCraft(actor, world, spec);
  if (job === 'hostAlehouse') return 'hosted the trial evening at ' + place(map, target).name;
  if (Object.hasOwn(householdJobs, job)) return finishHousehold(actor, world, spec.takes);
  if (Object.hasOwn(visitorJobs, job)) return finishVisitor(actor, { world, map });
  if (Object.hasOwn(farmJobs, job)) return finishFarmWork(world, job, spec.makes);
  if (job === shoeJob) {
    actor.shoeWear = 0;
    seeShelves(actor, world, 'mending shoes');
    return 're-soled their shoes with a piece of leather from the storehouse';
  }
  if (job === 'weed') {
    world.barleyStrip.weeds = 0;
    return 'cleared the weeds from the barley at ' + place(map, target).name;
  }
  if (job === 'waterBarley') {
    world.barleyStrip.moisture = 4;
    return 'watered the barley at ' + place(map, target).name + ' with two buckets from the common reserve';
  }
  if (job === bedJob) {
    world.cottages[target].brokenBed = false;
    const request = world.helpRequests?.[actor.action.commitmentId];
    return request ? 'repaired ' + request.asker + '’s broken bed' : 'repaired the broken bed at home';
  }
  if (job === 'sweep') {
    sweepCottage(world.cottages[target], world.minute);
    return 'swept the hearth and cottage floor';
  }
  if (job === 'repairFloor') {
    world.cottages[target].floorDue = world.minute + 18 * DAY;
    return 'replaced a rotten floorboard at home';
  }
}

export function ownWorkContext(actor, world) {
  const strip = world.barleyStrip?.keeper === actor.id ? world.barleyStrip : null;
  const cottage = world.cottages?.[actor.home];
  const chores = [];
  if (world.minute >= cottage?.sweepDue) chores.push('The floor needs sweeping.');
  if (world.minute >= cottage?.floorDue) chores.push('A rotten floorboard lets in a draught.');
  if (cottage?.basket?.uses === 0) chores.push('The household foraging basket has split.');
  return {
    ...(strip && { ownBarleyStrip: { weeds: strip.weeds >= 2 ? 'crowded' : 'light', soil: strip.moisture <= 1 ? 'dry' : 'moist',
      barleyReady: world.fields[strip.site] >= breadJobs.harvest.makes.grain } }),
    ...(cottage?.brokenBed && { ownBed: 'Broken. Rest at home restores less energy until the bed is repaired.' }),
    ...(chores.length && { ownCottage: chores }),
    ...(cottage?.basket?.uses > 0 && { foragingBasket: 'I can bring back a second handful when the crop is plentiful.' }),
    ...(wornShoes(actor) && { ownShoes: actor.shoeRepairReady ? 'My re-soled shoes are ready for me to collect at the cobbler’s cottage.'
      : 'My soles are worn through. Long walks tire me more until they are re-soled.' }),
    ...householdContext(actor, world, world.hearthRate || 0),
    ...(actor.fishing && { fishingGear: { bait: actor.fishing.bait, poleNeedsRepair: actor.fishing.wear >= LINE_WEAR_LIMIT } })
  };
}
