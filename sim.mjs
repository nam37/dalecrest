// All durable state is plain JSON. No wall-clock reads or process-local random state.
// A village is { world, actors, map }: the map is the generated and grown ground they live on.
import { generateMap, raiseFell, spreadWood } from './engine/worldgen.mjs';
import { r2 } from './engine/geom.mjs';
import { place, placesOf, route, walkingSegment } from './engine/roads.mjs';
import * as civic from './engine/civic.mjs';
import { appealChoice, civicChoices, enactCivicChoice, finishAppeal, normalizeCivicNews } from './engine/civic-news.mjs';
import { commitmentsOn, editionOf } from './engine/commitments.mjs';
import { improvedJob } from './engine/building-upgrades.mjs';
import { grownChild, newcomer, newcomerPlan } from './engine/people.mjs';
import { recordArrivalFood } from './engine/arrival-food.mjs';
import { addBarn, arrivingFamily, feedOxen, recordFamilyBreakfasts, settleLodgingFamilies } from './engine/families.mjs';
import { childResidents, lessonOffer, prepareChildren, teachMinute, tickChildren } from './engine/children.mjs';
import { tickSalmon, recordSalmon } from './engine/salmon.mjs';
import { festivalActionOpen, festivalChoices, finishFestival, recallFestival, tickFestival } from './engine/festival.mjs';
import { fairChoices, tickFair } from './engine/salmon-fair.mjs';
import { prepareSalt, saltChoices, saltActionOpen, finishSalt, noticeBrine, checkSaltLoads } from './engine/salt.mjs';
import { crossFell } from './engine/fell-paths.mjs';
import { recogniseSchoolmates } from './engine/schooldays.mjs';
import { familiarSeat, recordCompany, shareCustom, tendCustoms } from './engine/customs.mjs';
import { rememberHall } from './engine/hall.mjs';
import { restoreLandmarks, useLandmarks } from './engine/landmarks.mjs';
import { dawnLives, finishLifeConversation, lifeChoices, lifeVerbs, maybeCourt, normalizeLife, tickLives, tooIll } from './engine/lives.mjs';
import * as standing from './engine/standing.mjs';
import { agencyLevel, configureAgency, configureMindRebuild, quietPilot } from './engine/agency-mode.mjs';
import { hasOutlook, outlookDay, rememberMoment } from './engine/personal-recall.mjs';
import { recordHunger } from './engine/own-time.mjs';
import { atOven, BATCH_COUNT, inspectOven, knownWood, observeGrain } from './engine/observations.mjs';
import { cuttingOffer, postWoodPlan, reservePlan, stackWood, WOODPILE_HOLDS, woodTrip, woodYield } from './engine/firewood.mjs';
import { requestIsOpen } from './engine/request-review.mjs';
import { appointReporter, reportingGoal, offerReporting, takeFieldNotes } from './engine/reporting.mjs';
import { finishSongSession, offerSongwriting, prepareSongwriter, songwritingWindow } from './engine/songwriting.mjs';
import { finishSongLead, songLeadChoices, songLeadPilot } from './engine/song-leads.mjs';
import { repairConversationChoices, canContact, conversationChoices, finishConversation, missedConversation, recordPrivateReview, requestReviewMenu, knownStores, noteWork, settleHelp, settleShoeWork, expireHelp } from './engine/exchanges.mjs';
import { weatherAt, dayTemp, nextOutdoorStart, chill, fuelPerHearth } from './engine/seasons.mjs';
import { bedJob, expandFoodShelves, finishVillageWork, normalizeVillageWork, ownWorkChoices, repairBedSpec, tickBarley, villageJobs, villageWorkObstacle } from './engine/village-work.mjs';
import { addEastFishingBank, advanceForageShift, finishForageShift, noticeEastFishingBank, outingResult, preservedRoom } from './engine/foraging.mjs';
import { addWillowStand, addWildPatches, finishWildForage, noticeWoodLanePatch, wildForageJob } from './engine/wild-forage.mjs';
import { foodDays, mouths, normalizeStores } from './engine/stores.mjs';
import { BATCHES_PER_SHIFT, breadCapacity, breadJobs, breadQuantity, breadStartingStock, breadWorkResult, commodityJobs, coverCommodityReport,
  juniperSeasoning, leatherCommodities, materialCommodities, materialJobs, numberWords,
  craftJobs, remainingCommonCommodities, salmonCure, wildFoodCommodities } from './engine/commodities.mjs';
import { beforeFeast, craftBatch, craftItem, deliverCraft, isCraftOrder, lightHall, stockMaterials, useMaterials } from './engine/crafts.mjs';
import { closeCommodityBalance, openCommodityBalance } from './engine/commodity-balances.mjs';
import { catalogObstacle, catalogRecipe, catalogWork, customFood, customFoods, finishCatalogWork,
  offerCatalogWork } from './engine/custom-commodities.mjs';
import { breadDraw, breakfastLoaves, breakfastStillShort, burnHearths, drawnItem, foodDraw, spareFood } from './engine/households.mjs';
import { MEAL_FLOOR, STORED, STOREHOUSE, addStorehouse, drawAndEat, drawable, issueAllowance, keepShelves, normalizeAllowance, storehouseOf } from './engine/storehouse.mjs';
import { FEAST_HOURS, feastOf, feastOn, isOwnTrade, normalizeBuildings, repairLoss, restDay, tradeOpen, waitTurn, waitedTooLong, wear } from './engine/workday.mjs';
import { dawnVisitors, tickVisitors } from './engine/visitors.mjs';
import { forgetTold, judge } from './engine/chronicle.mjs';
import { normalizeMemories } from './engine/memory.mjs';
import { noteShift, normalizeGoals, settleGoals, watchGoals } from './engine/goals.mjs';
import { familiar, fade, warm } from './engine/bonds.mjs';
import { addStock, cottageBatches, foodMix, produceFoods, refillRecoveredFood, takeFoodBatches, takeStock } from './engine/fresh-food.mjs';
import { HUNGER, HUNGRY_AT_DAWN, foodReserve, hungerPerMinute, mealRecord, relieveHunger } from './engine/nutrition.mjs';
import { dawnSmallholding, farmJobs, farmOutput, normalizeSmallholding } from './engine/smallholding.mjs';
import { cropReserve, dawnPlots, finishPlot, offerPlots, plotObstacle } from './engine/agriculture.mjs';
import { PET_COMPANY, dawnPets, normalizePets, petAtHome } from './engine/pets.mjs';
import { beginHostedEvening, hostedEveningFor, tickAlehouse } from './engine/alehouse.mjs';
import { cobblerJob, observeWornShoes, shoeJob, shoePickupJob, shoeRepairWait, syncCobblerBench, walkingFatigue } from './engine/footwear.mjs';
import { basketJob } from './engine/basketry.mjs';
import { DROP_IN_MINUTES, VISIT_MINUTES, busyForVisits, canChatDuringVisit, casualHosts, chatGap, companyVenue, finishWorkplaceVisit, hallCompanyOpen, hostStillThere, isWorkplaceVisit, personAtVisitSite } from './engine/visits.mjs';
import * as happenings from './engine/happenings.mjs';
import { meet } from './engine/encounters.mjs';
import { dawnIncidents, tickIncidents } from './engine/incidents.mjs';
import { finishPastime, pastimeChoices } from './engine/pastimes.mjs';
import { interruptCraft } from './engine/craft-projects.mjs';
import { walkStoryChoices, finishWalkStory } from './engine/walk-stories.mjs';
import { deferred, notePlace, pursuitsOn } from './engine/pursuits.mjs';
import { finishPerformance, performMinute, skillChoices } from './engine/skill-actions.mjs';
import { finishSkillWork, skillWorkChoices } from './engine/skill-work.mjs';
import { shelfReservations } from './engine/skills.mjs';
import { recordChoice } from './engine/interests.mjs';
import { greetAtWork, hearOpening } from './engine/resident-turn.mjs';
import { inclinedChoices, noteDriveExperiences } from './engine/drives.mjs';
import { startWellbeing, sustain, noteExperiences, localPreference } from './engine/wellbeing.mjs';
import { aftermath, nightfall } from './engine/storylines.mjs';
import './engine/arcs.mjs';
import './engine/threads.mjs';

export const FOCUSES = ['work', 'social', 'rest', 'food'];
export const DEFAULT_SEED = 26111;
// How long a baker's own count of the oven stores lets her set out to bake without counting again.
const BAKE_FROM_COUNT = 180;

// The last column of places a household started at is its workplace; 'cottages' means the resident's own home.
const households = [
  ['agnes', 'Agnes Reed', 'Farmer', 'fields', 'Agnes took over three strips of barley when her older brother left for town. She keeps the first sheaf of every harvest above her door.', ['steadfast', 'generous'], 'Keep a reserve of grain for lean weeks', 'harvest', 'hugh'],
  ['hugh', 'Hugh Fen', 'Miller', 'mill', 'Hugh learned the mill from his aunt. He can hear a loose paddle from the far bank, though he still counts sacks on his fingers.', ['meticulous', 'reserved'], 'Keep the grindstones fed and the flour bin full', 'mill', 'mabel'],
  ['mabel', 'Mabel Ash', 'Baker', 'oven', 'Mabel rebuilt the common oven with clay from the riverbank. She recognizes each household by the mark it presses into its loaves.', ['generous', 'gregarious'], 'Put fresh loaves on every table', 'bake', 'agnes'],
  ['oswin', 'Oswin Holt', 'Woodward', 'wood', 'Oswin marks each season’s cut with a notch on his staff. A good fire at the oven matters more to him than a straight stack.', ['steadfast', 'reserved'], 'Keep the oven supplied with seasoned billets', 'cut', 'edith'],
  ['edith', 'Edith Vale', 'Weaver', 'cottages', 'Edith’s loom fills half her cottage. Her blue cloth once bought seed for a neighbor, and she remembers the bargain fondly.', ['meticulous', 'generous'], 'Finish a bolt of cloth for the village store', 'weave', 'oswin'],
  ['thomas', 'Thomas Pike', 'Carpenter', 'hall', 'Thomas grew up sleeping beneath his father’s workbench. Now he mends the doors, shutters and benches he climbed as a boy.', ['meticulous', 'steadfast'], 'Keep the common buildings in good repair', 'mend', 'alice'],
  ['alice', 'Alice Brook', 'Wellkeeper', 'well', 'Alice came to Dalecrest in a dry summer. She has tended the well rope ever since, and knows who needs a second bucket carried home.', ['gregarious', 'generous'], 'Keep the water barrels filled', 'draw', 'edith'],
  ['robin', 'Robin Marsh', 'Village journalist', 'hall', 'Robin was hired for a single harvest and stayed. He still makes time after work to hear the old field songs on the green.', ['gregarious', 'restless'], reportingGoal, 'report', 'agnes'],
];
// Each job is done at the nearest finished place of its kind; 'home' is the resident's own house.
const jobs = {
  ...villageJobs,
  ...breadJobs,
  cut: materialJobs.cut,
  weave: materialJobs.weave,
  mend: materialJobs.mend,
  draw: materialJobs.draw,
  keep: { at: 'storehouse', label: 'Counting the storehouse shelves', duration: 40, makes: {}, result: 'counted the shelves at the storehouse' },
};
const { cloth, repair } = materialCommodities;
const CAPACITY = { ...breadCapacity, cloth: cloth.capacity, repair: repair.capacity, water: leatherCommodities.water.capacity };
const clamp = (n, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
function random(world) {
  world.seed = (Math.imul(world.seed, 1664525) + 1013904223) >>> 0;
  return world.seed / 4294967296;
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const memory = civic.remember;

export function placeName(p, actors) {
  if (p.kind !== 'cottage') return p.name;
  const owners = actors.filter(a => a.home === p.id);
  return owners.length ? owners[0].name + '’s cottage' : p.stage < 2 ? 'New cottage' : 'Empty cottage';
}
function wherePhrase(p, actors) {
  const name = placeName(p, actors);
  if (p.kind === 'cottage' || name.startsWith('The ')) return 'at ' + name;
  return (p.kind === 'field' ? 'in the ' : 'at the ') + name.toLowerCase();
}
// Every place a resident can be, keyed by id, for whoever draws or describes the village.
export function locationsOf(map, actors) {
  return Object.fromEntries(map.places.map(p => [p.id, { id: p.id, kind: p.kind, name: placeName(p, actors), x: p.at[0], y: p.at[1], stage: p.stage }]));
}

function inferDesires(actor) {
  const friend = Object.entries(actor.relationships).sort((a, b) => b[1] - a[1])[0]?.[0];
  // A newcomer knows no one yet, so their wish for company has no particular target.
  return [
    { id: 'calling', label: actor.goals[0], focus: 'work', weight: actor.traits.includes('steadfast') ? 9 : 5 },
    { id: 'kinship', label: actor.goals[1], focus: 'social', ...(friend ? { target: friend } : {}), weight: actor.traits.includes('gregarious') ? 12 : 5 },
  ];
}
function desireWeight(actor, focus, target) {
  return clamp(actor.desires.reduce((sum, d) => {
    if (d.focus !== focus || (d.target && d.target !== target) || !Number.isFinite(d.weight)) return sum;
    return sum + d.weight;
  }, 0), -40, 40);
}

function decisionAfter(verb, label = '') {
  const activity = label.trim().replace(/[.!?]+$/, '');
  if (/^[a-z]+ing\b/i.test(activity)) return verb + ' after ' + activity[0].toLowerCase() + activity.slice(1) + '.';
  return verb + '.' + (activity ? ' The previous activity was “' + activity + '”.' : '');
}

// Fills in anything a stored village predates. Safe to repeat.
function normalize({ world, actors, map }) {
  world.mortal ??= true;
  restoreLandmarks(world, map);
  // A village founded with today's stores has its barn already.
  if (!world.capacity) { world.capacity = { ...CAPACITY }; world.barn = true; }
  normalizeStores(world);
  world.fields ??= {};
  for (const field of placesOf(map, 'field')) world.fields[field.id] ??= 6;
  world.strain ??= { grain: 0, bread: 0, water: 0 };
  world.proposals ??= [];
  world.projects ??= [];
  world.moot ??= null;
  world.wear ??= {};
  world.cooldown ??= {};
  world.lastArrival ??= world.minute;
  world.arrivals ??= 0;
  world.coldHearths ??= [];
  world.fuelCarry ??= 0;
  normalizePets(world);
  for (const actor of actors) {
    appointReporter(actor);
    observeWornShoes(actor, world.minute);
    actor.needs.cold ??= 0;
    startWellbeing(actor);
    normalizeMemories(actor);
    normalizeLife(actor, world.minute);
    normalizeGoals(actor, world.minute);
    prepareSongwriter(actor, world);
    if (!Array.isArray(actor.desires)) actor.desires = inferDesires(actor);
    const lastChoice = /^Selected by .+? after (.+)\.$/.exec(actor.action.reason);
    if (lastChoice) actor.action.reason = decisionAfter('Chose this', lastChoice[1]);
    if (actor.action.kind === 'waiting') actor.action.reason = decisionAfter('Will decide', actor.action.previous?.label);
    if (!actor.action.reason) actor.action.reason = 'Continuing an activity chosen earlier in the day.';
  }
  normalizeCivicNews({ world, actors, map });
  normalizeVillageWork({ world, actors, map });
  addStorehouse(map);
  addBarn(map);
  spreadWood(map);
  raiseFell(map);
  normalizeSmallholding({ world, map });
  addWildPatches(map, actors);
  prepareSalt(world,map);
  addWillowStand(map);
  addEastFishingBank(map);
  normalizeAllowance({ world, actors });
  normalizeBuildings({ world, map });
  prepareChildren({ world, actors, map });
  if (!world.woodPlan) world.capacity.wood = Math.max(world.capacity.wood ?? 0,
    world.supplies.wood, reservePlan(world, actors).covered);
  syncCobblerBench({ actors, map });
}

export function createVillage(seed = DEFAULT_SEED, { songwriting = false, songLeads = false, happenings: lively = false, interests = false, personalAgency = false, mindRebuild } = {}) {
  const map = generateMap(seed);
  const world = { minute: 420, barn: true, seed: (62491 + Math.imul(seed - DEFAULT_SEED, 7919)) >>> 0,
    supplies: { ...breadStartingStock, cloth: cloth.initial, repair: repair.initial, water: leatherCommodities.water.initial } };
  if (songwriting) world.songwritingPilot = true;
  if (songwriting && songLeads) world.songLeadsPilot = true;
  if (lively) world.happenings = true;
  if (lively && interests) world.interests = true;
  configureAgency(world, personalAgency);
  configureMindRebuild(world, mindRebuild);
  const actors = households.map(([id, name, role, site, backstory, traits, goal, trade, friend], i) => {
    const home = 'cottage-' + (i + 1), workplace = site === 'cottages' ? home : site, at = place(map, workplace).at;
    return {
      id, name, role, home, workplace, backstory, traits, trade,
      goals: [goal, 'Make time for ' + households.find(h => h[0] === friend)[1]],
      needs: { hunger: 28 + i * 3, fatigue: 17 + i, loneliness: 19 + i * 5, cold: 0 },
      relationships: Object.fromEntries(households.filter(h => h[0] !== id).map(h => [h[0], h[0] === friend ? 57 : 18 + ((i + h[1].length) % 17)])),
      memories: [], plan: null, position: { x: at[0], y: at[1] },
      action: { kind: 'idle', label: 'Starting the day', reason: 'The morning bell has just rung.', target: workplace, phase: 'working', remaining: 0 },
      lastChat: -100, lastJob: -400, daysWorked: 0, lastWorkDay: -1,
    };
  });
  for (const actor of actors) actor.desires = inferDesires(actor);
  const village = { world, actors, map, events: [{ type: 'village', minute: world.minute, actorIds: [], text: 'The morning bell rings across Dalecrest.' }] };
  normalize(village);
  world.mapRevision = map.revision;
  return village;
}

// Gives a village stored before the map existed a generated one, and moves its residents onto it.
export function adoptVillage({ world, actors }, seed = DEFAULT_SEED) {
  const map = generateMap(seed);
  actors.forEach((actor, i) => {
    actor.home = place(map, 'cottage-' + (i + 1)) ? 'cottage-' + (i + 1) : 'hall';
    if (actor.workplace === 'cottages') actor.workplace = actor.home;
    if (!place(map, actor.action.target)) actor.action.target = actor.home;
    delete actor.action.path;
    const here = place(map, actor.action.phase === 'travelling' ? actor.home : actor.action.target);
    actor.position = { x: here.at[0], y: here.at[1] };
  });
  normalize({ world, actors, map });
  world.mapRevision = map.revision;
  return map;
}

function workSite(actor, key, { world, map }) {
  if (key === 'mend' && world.carpentrySite && repairLoss(world, world.carpentrySite) !== Infinity)
    return world.carpentrySite;
  const { at: kind, makes } = jobs[key];
  if (kind === 'home') return actor.home;
  const strip = world.barleyStrip;
  if (kind === 'field' && strip?.keeper === actor.id && world.fields[strip.site] >= makes.grain && place(map, strip.site)?.stage === 2) return strip.site;
  let best, value = -Infinity;
  for (const p of map.places) {
    if (p.kind !== kind || p.stage !== 2) continue;
    let score = -Math.hypot(p.at[0] - actor.position.x, p.at[1] - actor.position.y);
    if (world.improvements && (key === 'mill' || key === 'bake')) {
      if (repairLoss(world,p.id) === Infinity) continue;
      const level = world.improvements[p.id]?.level;
      if (level) score += Math.max(0, level.batches - BATCHES_PER_SHIFT);
    }
    if (kind === 'field') {
      if ((world.fields[p.id] || 0) < makes.grain) continue;
      score += world.fields[p.id] * 6;
    }
    if (score > value) { value = score; best = p.id; }
  }
  return best;
}
function stockObstacle(world, job, allowUnknown = false) {
  for (const [item, quantity] of Object.entries(job.takes || {})) {
    if (allowUnknown && world.supplies[item] == null) continue;
    if (!(world.supplies[item] >= quantity)) return 'there was too little ' + item + ' in store';
  }
  for (const [item, quantity] of Object.entries(job.makes)) {
    if (item === 'wood') continue; // A finished load can be stacked outside.
    if (allowUnknown && world.supplies[item] == null) continue;
    if (!(world.supplies[item] <= world.capacity[item] - quantity)) return 'there was too little room in store for ' + item;
  }
  return null;
}

const workBuildings = { mill: 'mill', bake: 'oven', draw: 'well' };

function batchAt(key, job, world, site) {
  job = improvedJob(world,site,key,job);
  const building = key === 'mend' && site === world.carpentrySite ? 'workshop' : workBuildings[key];
  const wear = building ? repairLoss(world, site) : 0;
  if (!wear) return job;
  if (wear === Infinity) return { ...job, blocked: 'the ' + building + ' was out of use for want of repair' };
  const makes = Object.fromEntries(Object.entries(job.makes).map(([item, amount]) => [item, Math.max(0, amount - wear)]));
  if (!Object.values(makes).some(Boolean)) return { ...job, blocked: 'the ' + building + ' was too worn to turn out a batch' };
  return { ...job, makes, wornBuilding: building };
}

// Decide the load when work finishes. Keep the last small batch possible
// and leave space for loaves already on the road to the storehouse.
function fillShift(key, job, { world, actors }, site) {
  if (job.blocked) return job;
  if (key === 'harvest') {
    const ripe = world.fields[site] ?? 0;
    if (ripe < job.makes.grain) return { ...job, blocked: 'the ripe barley had already been gathered' };
    const room = world.capacity.grain - world.supplies.grain;
    if (room < job.makes.grain) return job; // stockObstacle handles a full barn
    const grain = Math.floor(Math.min(ripe, room, job.maximumOutput.grain) / job.makes.grain) * job.makes.grain;
    return { ...job, makes: { grain } };
  }
  if (key !== 'mill' && key !== 'bake') return job;
  const input = key === 'mill' ? 'grain' : 'flour', output = key === 'mill' ? 'flour' : 'bread';
  const coming = actors.reduce((sum, other) => sum + (other.action.carrying?.[output] || 0), 0);
  const room = world.capacity[output] - world.supplies[output] - coming;
  const loads = Math.min(job.batches ?? BATCHES_PER_SHIFT, Math.floor(world.supplies[input] / job.takes[input]),
    Math.floor(room / job.makes[output]));
  if (room < job.makes[output] && coming) return { ...job, blocked: 'the incoming bread had claimed the last shelf space' };
  if (loads <= 1) return job;
  return { ...job, takes: { ...job.takes, [input]: loads * job.takes[input] }, makes: { [output]: loads * job.makes[output] } };
}

function jobCandidate(actor, key, state, perceived, daylight) {
  const job = jobs[key];
  if (!tradeOpen(key, perceived.minute)) {
    return restDay(perceived.minute)
      ? { status: 'rest_day', note: 'My trade observes the day of rest.' }
      : { status: 'hours', note: 'This is outside my trade’s working hours.' };
  }
  if (!daylight && (job.at === 'field' || job.at === 'wood')) {
    return { status: 'daylight', note: 'There is too little daylight to start my work outdoors.' };
  }
  if (key === 'keep' && perceived.minute - (actor.lastShelfCount?.minute ?? -Infinity) < 360) {
    return { status: 'recent_count', note: 'I counted the shelves recently. My next round is later.' };
  }
  const site = workSite(actor, key, state);
  const batch = site ? batchAt(key, job, state.world, site) : job;
  const obstacle = batch.blocked || stockObstacle(perceived, batch, true);
  if (obstacle) return { status: 'stocks', note: 'As far as I know, ' + obstacle + ' for my trade.' };
  if (!site) return job.at === 'field'
    ? { status: 'no_ripe_barley', note: 'There is no strip ready to reap.' }
    : { status: 'no_site', note: 'There is no place ready for my trade.' };
  // A baker who counted this oven's stores lately can set out to bake from anywhere. The stores are
  // checked again on arrival, and a shortfall found there ends the shift with a fresh count.
  const counted = actor.observations?.ovenStores;
  if (key === 'bake' && (counted?.site !== site ||
      (!atOven(actor, place(state.map, site)) && perceived.minute - counted.minute >= BAKE_FROM_COUNT))) {
    return { status: 'oven_check', note: 'I need to go to the oven and check its flour and firewood before I can bake.' };
  }
  if (key === 'cut') {
    const plan = cuttingOffer(actor, state, knownWood(actor));
    if (!plan) return { status: 'stocks', note: 'The planned firewood is stacked or being cut.' };
    return { status: 'available', site, plan };
  }
  return { status: 'available', site };
}

function jobOptions(actor, state, perceived, allFeasible, diagnostics) {
  // When stores run low, anyone can lend a hand in the fields or coppice.
  // Fishing, including a fisher's own work, goes through the daily outing and weather checks.
  const list = [...new Set([actor.trade, 'harvest', 'cut', 'draw'])].filter(key => jobs[key] && key !== 'fish');
  const options = [];
  // The fields and the coppice are worked by daylight: from first light until half an hour before sunset.
  const light = nextOutdoorStart(perceived.minute) === perceived.minute;
  for (const key of list) {
    const job = jobs[key];
    const candidate = jobCandidate(actor, key, state, perceived, light);
    if (diagnostics && key === actor.trade) diagnostics.ownTrade = candidate;
    if (candidate.status !== 'available') continue;
    if (candidate.plan) {
      options.push({ key, site: candidate.site, ...candidate.plan });
      continue;
    }
    const material = Object.keys(job.makes)[0];
    const amount = perceived.supplies[material];
    const shortage = amount == null ? 0.5 : 1 - amount / perceived.capacity[material];
    if (!allFeasible && key !== actor.trade && shortage < 0.67) continue;
    const pledged = shortage > 0.5 && actor.memories.some(m => m.shortage === material && perceived.minute - m.minute < 480);
    const score = 22 + 33 * shortage + (actor.trade === key ? 13 : 0) + (pledged ? 12 : 0);
    options.push({ key, score, site: candidate.site });
  }
  return options.sort((a, b) => b.score - a.score);
}
function nearest(actor, map, kind) {
  let best, gap = Infinity;
  for (const p of map.places) {
    if (p.kind !== kind || p.stage !== 2) continue;
    const d = Math.hypot(p.at[0] - actor.position.x, p.at[1] - actor.position.y);
    if (d < gap) { gap = d; best = p; }
  }
  return best;
}

function choose(actor, state, menu, diagnostics) {
  const { world, actors, map } = state;
  const choices = [];
  const dayTime = world.minute % 1440;
  const night = standing.isNight(world.minute);
  const { hunger, fatigue, loneliness } = actor.needs;
  if (!menu && actor.plan && (!FOCUSES.includes(actor.plan.focus) || !Number.isFinite(actor.plan.until) || actor.plan.until <= world.minute)) actor.plan = null;
  if (!place(map, actor.home)) actor.home = 'hall';
  function offer(kind, label, target, duration, score, reason, extra = {}) {
    if (menu) {
      const id = [kind, extra.job || extra.friendId || extra.meal || extra.songTask || (extra.feast && 'feast') ||
        (extra.alehouseEvening && 'hostedEvening') || (extra.company && 'company'), target,
        extra.job === cobblerJob || Object.hasOwn(craftJobs, extra.job) ? extra.commitmentId : extra.commodity,
        extra.woodHome,
        extra.farm && [extra.catalogTask, extra.farm.key, 'r' + extra.farm.revision].join(':'),
        extra.salmonNet && 'net', extra.largeCure && 'four'].filter(Boolean).join(':');
      menu.set(id, { kind, label, target, remaining: duration, ...extra });
      return;
    }
    const focus = kind === 'report' ? 'work' : kind;
    score += desireWeight(actor, focus, extra.friendId || extra.job || target);
    if (actor.plan?.focus === focus) {
      score += 15;
      reason = reason.replace(/\.$/, '') + ', in keeping with today’s intention.';
    }
    choices.push({ score: score + 4 * random(world), kind, label, reason, target, remaining: duration, ...extra });
  }
  const seen = actor.observations?.ovenStores, hearth = actor.observations?.hearth;
  const known = knownStores(actor);
  const wood = knownWood(actor);
  const bare = hearth && !hearth.lit && !world.cottages?.[actor.home] && hearth.minute > (wood?.minute ?? -1);
  const perceived = { ...world, supplies: { ...world.supplies, flour: known?.flour, wood: bare ? 0 : wood?.wood } };
  const jobsHere = jobOptions(actor, state, perceived, Boolean(menu), diagnostics);
  const duty = actor.traits.includes('steadfast') ? 5 : 0;
  const weary = (night ? 48 : 0) + Math.max(0, fatigue - 65);
  if (actor.trade === 'report' && !night) offerReporting(actor, state, offer, weary);
  const ill = tooIll(actor);
  const lesson = lessonOffer(actor, state);
  if (lesson) offer('teach', 'Teaching letters and reading', 'hall', lesson.duration, 80 - weary, lesson.reason, { indoors: true });
  for (const job of (ill ? [] : menu ? jobsHere : jobsHere.slice(0, 1))) {
    const spec = improvedJob(world,job.site,job.key,jobs[job.key]);
    const material = Object.keys(spec.makes)[0];
    const reason = perceived.supplies[material] == null ? 'I can put in a shift at the ' + spec.at + '.'
      : 'The last known reserve of ' + material + ' was ' + perceived.supplies[material] + ' units.';
    offer('work', job.label ?? spec.label, job.site, spec.duration, job.score + duty - weary, reason,
      { job: job.key, ...(job.short && { urgentWood: true }) });
  }
  if (!ill) {
    const offerWork = (job, target, score, reason, extra = {}) => {
      const spec = shiftSpec(actor, world, { job, ...extra });
      if (extra.catalogTask === 'preserveCatalogFood' && world.supplies[extra.commodity] - cropReserve(world,extra.commodity) < 2) return;
      // The posted round already accounts for hand loads. A stale oven count
      // must not keep a household from answering it.
      if (!woodTrip(job) && (menu ? stockObstacle(perceived, spec, true) : stockObstacle(world, spec))) return;
      if ((job === 'trade' || extra.catalogTask) && spec.makes.preserved && shelfReservations(world) &&
          spec.makes.preserved > preservedRoom(state, true)) return;
      const { label = spec.label, duration = spec.duration, ...details } = extra;
      offer('work', label, target, duration, score, reason, { job, ...(spec.indoors && { indoors: true }), ...details });
    };
    ownWorkChoices(actor, state, offerWork, weary);
    offerCatalogWork(actor, state, offerWork, weary, nextOutdoorStart(world.minute) === world.minute);
    if (world.agriculture) offerPlots(actor, state, offerWork, weary, nextOutdoorStart(world.minute) === world.minute);
  }
  if (!menu) {
    const proposals = new Map();
    civicChoices(actor, state, proposals);
    for (const action of proposals.values()) {
      const { kind, label, target, remaining, localScore, reason, ...details } = action;
      offer(kind, label, target, remaining, localScore - weary, reason, details);
    }
    const conversations = new Map();
    if (!ill) repairConversationChoices(actor, state, conversations);
    // Courtship under local rules: the asking and the answer weighed on warmth.
    lifeChoices(actor, state, (id, action, score) => {
      const { kind, label, target, remaining, ...extra } = action;
      offer(kind, label, target, remaining, score - weary, extra.verb === 'propose' ? 'We have walked out together a while now.' : 'I have been asked to marry.', extra);
    });
    for (const action of conversations.values()) {
      const { kind, label, target, remaining, verb, ...extra } = action;
      const shoes = action.item === 'shoes' || actor.helpBook?.[action.requestId]?.job === cobblerJob;
      const basket = action.item === 'basket' || actor.helpBook?.[action.requestId]?.job === basketJob;
      const craft = craftItem(action.item) || isCraftOrder(actor.helpBook?.[action.requestId]);
      const ask = shoes ? 40 + (actor.traits.includes('gregarious') ? 6 : 0) : basket ? 51 : craft ? 55 : 46;
      const score = verb === 'ask' ? ask + (action.onSpot ? 12 : 0) : verb === 'accept' ? 72 : 40;
      offer(kind, label, target, remaining, score - weary, shoes ? 'There is a pair of worn shoes that needs mending.'
        : basket ? 'A sound basket would help bring more forage home in one trip.'
          : craft ? 'There is a neighbour who needs a piece of work done.'
          : 'There is a broken bed that needs attention.', { verb, ...extra });
    }
  }
  const build = !ill && tradeOpen('build', world.minute) && civic.buildChoice(actor, { ...state, world: perceived });
  if (build) offer('work', build.label, build.project.id, build.project.saltWork?.minutes??70, build.score + duty - weary,
    build.reason, { job: 'build', ...(build.project.saltWork&&{saltProject:build.project.key}) });
  if (civic.canAttendMoot(actor, state)) {
    const backs = world.proposals.some(p => p.supporters.includes(actor.id));
    const plan = actor.agency?.mootPlan;
    const business = commitmentsOn(world) && civic.mootBusiness(state)
      .filter(p => p.positions?.[actor.id] && actor.observations?.civic?.[editionOf(p)]).map(editionOf);
    const intended = plan?.status === 'planned' && plan.at === world.moot.at && business && business.includes(plan.edition);
    offer('meeting', 'Attending the moot', 'hall', 75, 82 + (backs ? 10 : 0), 'The moot meets at the hall this evening to settle what the village should build.',
      { ...(business?.length && { business }), ...(intended && { plannedFor: plan.edition }) });
  }
  const oven = world.improvements && actor.trade === 'bake'
    ? place(map,workSite(actor,'bake',state)) : nearest(actor, map, 'oven');
  // Every count asks for a fresh choice. Once a recount within the hour has found the same stores, a
  // third tells nothing new: a baker with nothing to bake once counted again and again and spent her
  // hour's tokens. A single recount, such as a requester checking on promised work, is still offered.
  const recount = seen && seen.site === oven?.id && seen.recount;
  const countedTwice = recount && world.minute - seen.minute < 60;
  // Anyone else counts the oven once a day at most, unless a request they are party to is open: then a
  // count is how a requester learns whether promised work arrived.
  const party = Object.values(actor.helpBook || {}).some(r => (r.askerId === actor.id || r.helperId === actor.id) &&
    requestIsOpen(r) && (r.item === 'flour' || r.item === 'wood') && (r.since >= (seen?.minute ?? -1) ||
      world.minute - (seen?.minute ?? -Infinity) >= BAKE_FROM_COUNT));
  // A routine baker's count helps when a batch could be made. A request may still need its own check.
  const batch = batchAt('bake', jobs.bake, world, oven?.id);
  const batchFits = !batch.blocked && world.supplies.bread <= world.capacity.bread - batch.makes.bread;
  // If two counts confirmed there is not even a batch of flour, give the
  // mill half a working day. An open request or fresh news can bring us back
  // sooner. Never look through the mill wall to find out if it has delivered.
  const milled = actor.reports?.work?.fact;
  const waitingForFlour = recount && seen.flour < jobs.bake.takes.flour && world.minute - seen.minute < 360 &&
    known.minute <= seen.minute && !(milled?.minute > seen.minute && milled.produced?.flour > 0);
  const curious = party || (actor.trade === 'bake' ? !waitingForFlour && tradeOpen('bake', world.minute) && batchFits
    : seen?.site !== oven?.id || world.minute - seen.minute >= 1440);
  // A resident needs a reason to inspect an oven. A second bakehouse
  // shares the stock and does not start a new round of checking.
  const quiet = agencyLevel(world) > 0;
  const freshDelivery = milled?.produced?.flour > 0 && milled.minute > (seen?.minute ?? -1);
  const dueCheck = party && world.minute - (seen?.minute ?? -Infinity) >= 360;
  const baking = actor.trade === 'bake' && (known?.flour == null || known.flour >= jobs.bake.takes.flour ||
    world.minute - known.minute >= 360);
  const milling = actor.trade === 'mill' && known?.flour > world.capacity.flour - jobs.mill.makes.flour;
  const personal = (hunger >= standing.PILOT.mealAt || actor.goalBook?.some(g => g.status === 'active' &&
    g.condition?.type === 'store' && g.condition.item === 'flour')) && world.minute - (known?.minute ?? -Infinity) >= 1440;
  if (oven && !countedTwice && curious && (!quiet || dueCheck || baking || milling || personal || freshDelivery)) {
    const canBake = jobsHere.some(job => job.key === 'bake');
    const needsCheck = seen?.site !== oven.id || world.minute - seen.minute >= BAKE_FROM_COUNT || (!atOven(actor, oven) && !canBake);
    // A miller can otherwise keep treating a full flour bin as full forever.
    // Use the usual daily inspection to check for room, without seeing through
    // the oven wall or asking for an additional decision.
    const checkRoom = actor.trade === 'mill' && known?.flour > world.capacity.flour - jobs.mill.makes.flour &&
      world.minute - known.minute >= 1440 && world.supplies.grain >= jobs.mill.takes.grain;
    const score = (actor.trade === 'bake' && needsCheck) || checkRoom ? 60 - weary : 6;
    offer('inspect', 'Checking the oven for flour and firewood', oven.id, 3, score, 'I can go to the oven and count what is on hand.');
  }
  // Nobody is offered a meal before they are hungry. Bread is drawn at the storehouse against the
  // household's allowance and eaten at home; salt fish and cooked food are served at the hall.
  if (hunger >= MEAL_FLOOR) {
    const cottage = world.cottages?.[actor.home];
    if (actor.travelPortions > 0) offer('food', 'Eating a meal from my travelling pack', 'hall', 15,
      hunger * 1.35, 'I brought preserved food for the journey and can save the village stores.', { meal: 'travel', indoors: true });
    const draw = storehouseOf(map) && drawable(actor, world) >= 1;
    if (draw) offer('food', cottage ? 'Drawing the household’s bread at the storehouse' : 'Drawing my bread at the storehouse',
      STOREHOUSE, 17, hunger * 1.35 - 16 - (cottage?.larder >= 1 ? 8 : 0), 'The day’s bread is due at the storehouse and my hunger is ' + Math.round(hunger) + ' out of 100.', { meal: 'draw' });
    const reserved = cottage?.larder <= breakfastLoaves(cottage, world.minute) &&
      (draw || world.supplies.cooked > 0 || world.supplies.preserved > 0 || Object.keys(produceFoods).some(item => world.supplies[item] > 0));
    if (cottage?.larder >= 1 && !reserved) offer('food', 'Eating bread at home', actor.home, 15, hunger * 1.35 - 12,
      'There is bread in the larder at home.', { meal: 'larder', indoors: true });
    if (spareFood(cottage, 'preserved', world.minute) >= 1) {
      offer('food', 'Eating preserved food at home', actor.home, 15, hunger * 1.35 - 12,
        'There is a preserved portion in the larder beyond what the children need for breakfast.', { meal: 'homePreserved', indoors: true });
    }
    const hall = place(map, 'hall');
    if (hall && world.supplies.cooked > 0) {
      const preparedMealNearby = !night && Math.hypot(actor.position.x - hall.x, actor.position.y - hall.y) <= 10;
      offer('food', 'Eating a cooked meal', hall.id, 21, hunger * 1.35 - 11 + (preparedMealNearby ? 16 : 0),
        'A cooked portion is ready at the hall.', { meal: 'cooked', indoors: true, ...(preparedMealNearby && { preparedMealNearby }) });
    }
    if (world.supplies.preserved > 0) offer('food', 'Eating preserved food at the hall', 'hall', 20, hunger * 1.35 - 21,
      'The hall serves preserved food from the storehouse.', { meal: 'preserved', indoors: true });
    for (const [food, portion] of Object.entries(produceFoods)) {
      const lightMeal = hunger <= HUNGER[food] + 12;
      if (spareFood(cottage, food, world.minute) >= 1) offer('food', 'Eating ' + portion + ' at home', actor.home, 12,
        hunger * 1.35 - (lightMeal ? 8 : 17), 'There is ' + portion + ' in the larder at home.', { meal: food, mealAtHome: true, indoors: true });
      if (world.supplies[food] > 0) {
        offer('food', 'Eating ' + portion, 'hall', 14, hunger * 1.35 - 18 + (lightMeal ? 9 : 0),
          'There is ' + portion + ' ready to eat at the hall.',
          { meal: food, indoors: true });
      }
    }
    for (const food of customFoods(world)) {
      const lightMeal = hunger <= food.hungerRelief + 12;
      const name = food.name.toLowerCase();
      if (cottage?.produce?.[food.id] && spareFood(cottage, food.id, world.minute) >= 1) {
        offer('food', 'Eating ' + name + ' at home', actor.home, 12, hunger * 1.35 - (lightMeal ? 8 : 17),
          'There is a portion of ' + name + ' in the larder at home.', { meal: food.id, mealAtHome: true, indoors: true });
      }
      if (world.supplies[food.id] <= cropReserve(world,food.id,hunger)) continue;
      offer('food', 'Eating ' + name, 'hall', 14, hunger * 1.35 - 18 + (lightMeal ? 9 : 0),
        'There is a portion of ' + name + ' at the hall.',
        { meal: food.id, indoors: true });
    }
  }
  const lodging = civic.isLodger(actor, map);
  // Someone chilled through goes home to the fire, if there is one.
  const chilled = !night && actor.needs.cold > 45 && !world.coldHearths.includes(actor.home);
  const lodged = place(map, actor.home)?.kind;
  offer('rest', (night ? 'Sleeping ' : chilled ? 'Warming up ' : 'Resting ') + (!lodging ? 'at home' : actor.home === STOREHOUSE ? 'at the storehouse'
    : lodged === 'barn' ? 'in the barn' : lodged === 'alehouse' ? 'in the alehouse loft' : 'at the hall'), actor.home, night ? 105 : 54,
    fatigue + (night ? 48 : -9) + (chilled ? (actor.needs.cold - 45) * 0.9 : 0),
    night ? 'It is time to sleep and recover for tomorrow.' : chilled ? 'I am chilled through and there is a fire at home.' : 'My fatigue has reached ' + Math.round(fatigue) + ' out of 100.');
  // Seek a friend with a reachable destination. Recent pleasant meetings favor a return visit.
  let visit, best = -Infinity;
  for (const other of casualHosts(actor, state)) {
    if (!canContact(actor, other, world.minute)) continue;
    const site = place(map, other.action.target);
    if (!site) continue;
    const workplaceVisit = isWorkplaceVisit(site, other, world.minute);
    if (workplaceVisit ? !personAtVisitSite(other, site) : !canChatDuringVisit(actor, other, world)) continue;
    const label = (workplaceVisit ? 'Stopping by to see ' : 'Visiting ') + (menu ? other.name : other.name.split(' ')[0]);
    const duration = workplaceVisit ? DROP_IN_MINUTES : VISIT_MINUTES;
    const extra = { friendId: other.id, ...(workplaceVisit && { workplaceVisit }),
      ...(!workplaceVisit && other.action.indoors && ['hall', 'alehouse'].includes(site.kind) && { indoors: true }) };
    if (menu) {
      offer('social', label, site.id, duration, 0, '', extra);
      continue;
    }
    if (!workplaceVisit && ['green', 'hall', 'alehouse'].includes(site.kind) && busyForVisits(actor, actors, site.id)) continue;
    const recent = actor.memories.slice(-5).some(m => m.kind === 'social' && m.actorIds.includes(other.id));
    const seat = !workplaceVisit && familiarSeat(actor, world, site.id);
    const habit = seat && seat.friend.id === other.id && seat.friend.arrived === (other.arrived ?? 0) ? seat.appeal * 6 : 0;
    const appeal = (actor.relationships[other.id] || 0) * 0.35 + desireWeight(actor, 'social', other.id) + (recent ? 6 : 0) + habit
      - Math.hypot(site.at[0] - actor.position.x, site.at[1] - actor.position.y) * 0.17 + random(world) * 16;
    if (appeal > best) { best = appeal; visit = { label, target: site.id, duration, extra, name: other.name }; }
  }
  if (visit) offer('social', visit.label, visit.target, visit.duration,
    loneliness + (actor.traits.includes('gregarious') ? 13 : 0) - (night ? 28 : 0),
    visit.extra.workplaceVisit ? 'I can stop for a quick word.' : 'I could use some company and know where to find ' + visit.name + '.', visit.extra);
  const alehouse = dayTime >= 960 && nearest(actor, map, 'alehouse');
  const hosted = alehouse && hostedEveningFor(actor, state);
  const hallOpen = !ill && hallCompanyOpen(actor, state);
  const venue = !menu && companyVenue(actor, state, new Set(['green', hallOpen && 'hall', alehouse?.id].filter(Boolean)));
  // A quiet spell in the hall replaces the ordinary walk in local play.
  // Keep its appeal and duration so it doesn't also compete harder with rest or work.
  const leisureScore = 30 + (actor.traits.includes('restless') ? 6 : 0) - (night ? 17 : 0);
  if (alehouse && (menu || venue === alehouse.id)) offer('leisure', 'Sitting in ' + alehouse.name, alehouse.id, 50,
    26 + loneliness * 0.4 + (actor.traits.includes('gregarious') ? 8 : 0) - (night ? 12 : 0),
    'I could find company at ' + alehouse.name + '.', { indoors: true, ...(!menu && { company: true }) });
  if (hosted) offer('leisure', 'Joining the hosted evening', hosted.site.id, hosted.duration, 44 + loneliness * 0.45 - weary,
    'The keeper has opened the alehouse for the trial.', { company: true, indoors: true, alehouseEvening: hosted.openedAt });
  else if (menu && alehouse) offer('leisure', 'Looking for company at the alehouse', alehouse.id, 50, 0, '', { company: true, indoors: true });
  if (hallOpen && (menu || venue === 'hall')) offer('leisure', 'Looking for company in the hall', 'hall', 44,
    leisureScore, 'I could sit with neighbours in the hall.', { company: true, indoors: true });
  const feast = feastOn(world.minute);
  if (feast) offer('leisure', 'Keeping ' + feast + ' at the feast on the green', 'green', Math.max(20, FEAST_HOURS[1] - dayTime), 64 + loneliness * 0.3 - weary * 0.5,
    'The village keeps ' + feast + ' with a feast on the green this afternoon.', { feast });
  if (menu || venue === 'green') offer('leisure', 'Walking on the green', 'green', 44, leisureScore, 'A walk on the green will ease my fatigue.');
  if (menu) offer('leisure', 'Spending time on the green', 'green', 44, 0, '', { company: true });
  if (!ill) offerSongwriting(actor, state, offer, weary);
  let scout;
  if(!ill&&world.saltPlan?.enabled)saltChoices(actor,state,(id,action,score,reason)=>{
    if (action.saltTask === 'scout') scout = action;
    if(menu)menu.set(id,action);
    else choices.push({...action,score:score-weary,reason});
  });
  // Whatever has come up that this resident could act on. See engine/happenings.mjs.
  let pastimes;
  if (!ill && happenings.on(world)) {
    const add = (id, action, score, reason) => {
      // A directed delivery may be offered outside leisure hours. Keep
      // the piece with its maker while the same care rule would stop it.
      if (action.projectKey && personalInterruption(actor, world)) return;
      if (menu) menu.set(id, action);
      else choices.push({ ...action, score: score - weary + 4 * random(world), reason });
    };
    happenings.matterChoices(actor, state, add);
    pastimes = pastimeChoices(actor, state, add, scout);
    walkStoryChoices(actor, state, add);
    appealChoice(actor, state, add);
    skillChoices(actor, state, add);
    skillWorkChoices(actor, state, add);
    if (diagnostics && pastimes) diagnostics.pastimes = pastimes;
    // Merely considering the festival must not change the village's random stream.
    const seasonal = (id, action, score, reason) => {
      if (menu) menu.set(id, action);
      else choices.push({ ...action, score: score - weary, reason });
    };
    if (world.festival) {
      festivalChoices(actor,state,seasonal);
      if (world.festival.fair) fairChoices(actor,state,seasonal);
    }
  }
  if (menu) return;
  choices.sort((a, b) => b.score - a.score);
  // Keep the existing response to meals, illness, warming up and urgent needs.
  // The model-driven village makes its own decision from the feasible menu.
  const pressing = night || ill || chilled || hunger >= standing.PILOT.mealAt ||
    Math.max(fatigue, loneliness, actor.needs.cold ?? 0) >= standing.PILOT.urgent;
  const { score, ...chosen } = pressing ? choices[0] : localPreference(actor, inclinedChoices(actor, world, choices));
  recordChoice(actor, pastimes, chosen.pastime);
  chosen.phase = chosen.onSpot ? 'working' : 'travelling';
  actor.action = chosen;
}

// Walks one minute along the route to the current destination. Returns true on arrival.
function travel(actor, state, emit) {
  const { map } = state, action = actor.action;
  if (!action.path) {
    const found = route(map, [actor.position.x, actor.position.y], action.target);
    if (!found) {
      endShiftEarly(actor, state, emit, 'blocked', action.carrying ? 'the destination could not be reached' : 'the worksite could not be reached');
      if (action.kind === 'conversation') missedConversation(actor, state.world.minute, emit, 'the meeting place could not be reached');
      action.remaining = 0;
      return false;
    }
    action.path = found.pts;
    if(state.world.saltPlan?.enabled&&map.fellWalks?.some(leg=>leg.site===action.target||
      (actor.position.x===map.nodes[leg.to][0]&&actor.position.y===map.nodes[leg.to][1]))){
      action.fellFrom=[actor.position.x,actor.position.y];
    }
    if (found.direct && found.from && found.length >= 5 && found.byRoad > found.length * 1.25) action.across = found.from;
  }
  const { points, passed, walked } = walkingSegment(actor, action.path);
  if (points.length) {
    const [x, y] = points.at(-1);
    actor.position = { x, y };
    actor.needs.fatigue = clamp(actor.needs.fatigue + walkingFatigue(actor, walked, state.world.minute));
    noticeWoodLanePatch(actor, state, emit);
  }
  noticeEastFishingBank(actor, state, emit);
  if(action.fellFrom&&passed){
    const climb=crossFell(state,[action.fellFrom,...action.path.slice(0,passed)],emit);
    if(climb)actor.needs.fatigue=clamp(actor.needs.fatigue+climb);
    action.fellFrom=action.path[passed-1];
  }
  action.path.splice(0, passed);
  if (action.path.length) return false;
  delete action.fellFrom;
  delete action.path;
  if (action.across) {
    const from = action.across;
    delete action.across;
    civic.tread(state, from, action.target, emit);
  }
  action.phase = 'working';
  if (action.pastime === 'explore') action.arrived = state.world.minute;
  if (action.kind === 'matter' && happenings.on(state.world)) happenings.noteErrandMeeting(actor, state);
  return true;
}

export function availableActions(actor, state, diagnostics) {
  if (diagnostics) delete diagnostics.pastimes;
  const menu = new Map();
  for (const ballot of civic.ballotOffers(actor, state)) {
    const verb = { support: 'Support', oppose: 'Oppose', abstain: 'Abstain on' }[ballot.choice];
    const delivery = ballot.messenger ? [ballot.messenger, ballot.doorstep] : [];
    menu.set(['ballot', ballot.mootId, ballot.proposalKey, ...delivery, ballot.choice].join(':'), {
      ...ballot, kind: 'ballot', label: verb + ' ' + ballot.title, target: ballot.site ?? 'hall', onSpot: true, remaining: 1,
    });
  }
  if (menu.size) return menu;
  choose(actor, state, menu, diagnostics);
  civicChoices(actor, state, menu);
  repairConversationChoices(actor, state, menu);
  conversationChoices(actor, state, menu);
  lifeChoices(actor, state, (id, action) => menu.set(id, action));
  const ill = tooIll(actor);
  if (!ill && songLeadPilot(actor, state.world)) songLeadChoices(actor, state, menu, songwritingWindow(actor, state));
  if (ill) for (const [id, action] of menu) if (action.kind === 'work' || action.kind === 'report') menu.delete(id);
  const reachable = new Map();
  for (const [id, action] of menu) {
    if (action.onSpot) continue;
    if (!reachable.has(action.target)) reachable.set(action.target, Boolean(route(state.map, [actor.position.x, actor.position.y], action.target)));
    if (!reachable.get(action.target)) menu.delete(id);
  }
  const urgent = agencyLevel(state.world) && (ill || Math.max(actor.needs.hunger, actor.needs.cold, actor.needs.fatigue) >= standing.PILOT.urgent ||
    breakfastStillShort(state.world.cottages?.[actor.home], state.world.minute));
  const review = urgent ? menu : requestReviewMenu(actor, menu);
  if (diagnostics && review !== menu) delete diagnostics.pastimes;
  if (diagnostics && actor.trade) {
    if (review !== menu) diagnostics.ownTrade = { status: 'request_review' };
    else if (ill) diagnostics.ownTrade = { status: 'ill', note: 'I am too ill to work at my trade right now.' };
    else if ([...menu.values()].some(action => isOwnTrade(actor, action))) diagnostics.ownTrade = { status: 'available' };
    else if (diagnostics.ownTrade?.status === 'available') diagnostics.ownTrade = { status: 'unreachable', note: 'I cannot get to my worksite.' };
    else if (actor.trade === 'report') diagnostics.ownTrade = standing.isNight(state.world.minute)
      ? { status: 'hours', note: 'I take my reporting rounds by day.' }
      : { status: 'unreachable', note: 'I cannot get to any of my reporting beats.' };
  }
  return review;
}

// A resident with a real choice to make waits for it where they stand. The clock and everyone else carry on.
function waitForDecision(actor, minute, { fresh: why, blockedVisit }) {
  if (actor.action.kind === 'waiting') return false;
  const { kind, label, target, job } = actor.action;
  actor.action = { kind: 'waiting', phase: 'waiting', label: 'Choosing the next activity', target, remaining: 0,
    since: minute, previous: { kind, label, target, ...(job ? { job } : {}) }, why, reason: decisionAfter('Will decide', label),
    ...(blockedVisit && { blockedVisit }) };
  actor.plan = null;
  return true;
}

const brief = ({ kind, label, target, job }) => ({ kind, label, target, ...(job ? { job } : {}) });

// One activity boundary in the model-driven village. Routine follows a standing instruction a model
// already gave. Anything else waits for a fresh decision. A resident who is already waiting is
// reconsidered each minute, so nightfall can send them to bed on a valid instruction.
function atBoundary(actor, state, records, pilot) {
  const minute = state.world.minute, waiting = actor.action.kind === 'waiting';
  const finished = waiting ? actor.action.previous : actor.action;
  if (!waiting) finishWorkplaceVisit(actor, minute);
  const verdict = standing.consider(actor, state, availableActions(actor, state), finished, pilot);
  for (const end of verdict.ended) records?.push({ actorId: actor.id, minute, basis: 'instruction_ended', routine: end.routine, reason: end.reason, traceId: end.trace });
  if (!verdict.follow) {
    if (waiting && verdict.fresh?.startsWith('would run into my promise') && actor.action.why !== verdict.fresh) {
      actor.action.why = verdict.fresh;
      actor.action.since = minute;
      delete actor.action.blockedVisit;
    }
    if (waitForDecision(actor, minute, verdict)) records?.push({ actorId: actor.id, minute, basis: 'waiting', reason: verdict.fresh, action: brief(finished) });
    return;
  }
  const { routine, id, action, instruction } = verdict.follow;
  const waited = waiting ? minute - actor.action.since : 0;
  instruction.uses++;
  actor.action = { ...action, phase: 'travelling', choiceId: id,
    basis: { kind: 'standing', routine, trace: instruction.trace, since: instruction.since, ...(waited ? { waited } : {}) },
    reason: routine === 'attend' ? 'Keeping my plan to attend the moot about ' + actor.agency.mootPlan.title + '.' :
      'Following a choice made earlier for this routine.' };
  if (routine === 'attend') actor.mootWeighed = state.world.moot.at;
  records?.push({ actorId: actor.id, minute, basis: 'standing', routine, traceId: instruction.trace, waited, action: brief(actor.action) });
}

// Starts an action the Decisions API chose, if the engine still offers it, and keeps the choice as
// the standing instruction for the routine it answers. Returns null when it can no longer start.
export function startChosen(actor, state, id, trace, pilot = standing.PILOT) {
  // An answer handed to a messenger is a decision, not a change of activity.
  // Rebuild the offer to check both people are still at the same door.
  if (state.world.ballotRound && id.startsWith('ballot:')) {
    const action = availableActions(actor, state).get(id);
    const ballot = action?.messenger && civic.recordBallot(actor, state, action, { source: 'decisions', traceId: trace.id });
    return ballot ? { action, waited: state.world.minute - action.doorstep, ballot } : null;
  }
  if (actor.action.kind !== 'waiting') return null;
  const diagnostics = {};
  const menu = availableActions(actor, state, diagnostics), action = menu.get(id);
  if (!action) return null;
  const minute = state.world.minute, { since, why, previous, blockedVisit } = actor.action;
  // The reply and ballot are committed together, even if this is the last minute of voting.
  const ballot = action.kind === 'ballot' && civic.recordBallot(actor, state, action, { source: 'decisions', traceId: trace.id });
  if (action.kind === 'ballot' && !ballot) return null;
  // Immediate choices use the current menu. A delayed reply carries the offer the model actually saw.
  if (state.world.moot && (trace.mootWasOffered ?? menu.has('meeting:hall'))) actor.mootWeighed = state.world.moot.at;
  if (trace.preparedMealWasOffered ?? menu.get('food:cooked:hall')?.preparedMealNearby) actor.lastPreparedMealChoice = minute;
  if (happenings.on(state.world)) {
    const offer = trace.pastimes === undefined ? diagnostics.pastimes : trace.pastimes;
    recordChoice(actor, offer, action.pastime, trace.id);
  }
  if (action.update) actor.helpBook[action.requestId].consideredFact = action.update.factId;
  // Offline callers have no reservation step.
  if (!trace.reserved && hasOutlook(actor, state.world, menu)) (actor.agency ??= {}).outlookDay = outlookDay(minute);
  let visitChange = blockedVisit;
  // The friend may have started somewhere else while the resident was waiting for the decision.
  if (blockedVisit && action.kind === 'social' && action.friendId === blockedVisit.friendId && action.target !== blockedVisit.from) {
    visitChange = { ...blockedVisit, to: action.target };
  }
  actor.action = { ...action, phase: action.onSpot ? 'working' : 'travelling', choiceId: id, decisionTraceId: trace.id,
    basis: { kind: 'fresh', trace: trace.id, waited: minute - since, ...(why ? { why } : {}),
      ...(visitChange?.to && { visitChange }) },
    reason: decisionAfter('Chose this', previous?.label) };
  actor.plan = null;
  actor.lastModelPlanAt = actor.decidedAt = minute;
  // A delayed answer was chosen with the reserves in the original observation.
  const kept = standing.keep(actor, state, action, trace.id, pilot, trace.wellbeing);
  return { action: actor.action, waited: minute - since, why, routine: kept ? standing.routineOf(action, minute) : null, ...(ballot && { ballot }) };
}

const tracksShift = action => action.kind === 'work' && (action.job === 'bake' || action.job === 'cut' || Object.hasOwn(villageJobs, action.job));

function shiftSpec(actor, world, action) {
  if (action.farm) return action.farm.spec;
  if (action.job === 'cureFish' && action.largeCure) return { ...jobs.cureFish, ...salmonCure };
  const item = catalogWork(world, action);
  return item ? catalogRecipe(item, action.catalogTask) : action.job === bedJob ? repairBedSpec(actor) : jobs[action.job];
}

function recordWork(actor, minute, emit, text, status, stockDelta, { reason, delivery, basketUse, repairWait } = {}) {
  const { action } = actor;
  const completedCommodityWork = status === 'completed' && Object.hasOwn(commodityJobs, action.job);
  const outcome = tracksShift(action) || action.commitmentId || completedCommodityWork || delivery ? {
    job: action.catalogTask ?? action.job, site: action.workedAt ?? action.target, workerId: actor.id, helperIds: action.helpers || [],
    ...(action.farm && {plot:action.farm.key, commodity:action.commodity, farmMinutes:action.farm.spec.duration}),
    status, stockDelta, ...(action.salmonNet && { salmonNet: true }), ...(reason && { reason }),
    ...(Object.hasOwn(craftJobs, action.job) && { craft: action.parcel || action.job }),
    ...(action.feastBake && { craft: 'honeyBread', feast: action.feastBake.feast }),
    ...(action.basis && { basis: action.basis.kind }),
    traceId: action.basis?.trace ?? action.decisionTraceId ?? null,
    ...(action.commitmentId != null && { commitmentId: action.commitmentId }),
    ...(action.shoeOrderId && { requestId: action.shoeOrderId }), ...(delivery && { delivery }), ...(basketUse && { basketUse }),
    ...(repairWait && { repairWait })
  } : undefined;
  // A storekeeper's count is already remembered, with its shortage, as what was seen.
  const last = actor.memories.at(-1);
  if (!(last?.minute === minute && last.text === text)) memory(actor, minute, text, [actor.id], 'work');
  emit('work', text, [actor.id], outcome);
}

// A delivery that cannot reach its destination does not change the shelves.
function endShiftEarly(actor, state, emit, status, reason) {
  const minute = state.world.minute;
  if (actor.action.carrying) return failDelivery(actor, state, emit, reason);
  if (!tracksShift(actor.action) && !actor.action.commitmentId) return;
  const spec = shiftSpec(actor, state.world, actor.action);
  const task = { bake: 'baking', cut: 'woodcutting' }[actor.action.job] || spec?.task || spec?.label.toLowerCase() || 'work';
  recordWork(actor, minute, emit, actor.name + ' could not finish the ' + task + ' shift because ' + reason + '.', status, {}, { reason });
}

// What neighbours worry over when they meet. Food and water are judged by how many days they would last,
// so a new granary with room to spare no longer reads as a shortage. Other stores are judged by the bin.
function shortTalk({ world, actors }) {
  const m = mouths({ world, actors });
  if (foodDays(world, m) < 4) return 'grain';
  if (world.supplies.water < actors.length * 1.5) return 'water';
  return Object.keys(materialCommodities).find(k => world.supplies[k] < world.capacity[k] * materialCommodities[k].lowFraction);
}

const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const listed = names => names.length > 3 ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' others'
  : names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];

// Under a roof: at home, at a meeting or the alehouse, or at an indoor trade.
const indoors = action => action.phase === 'working' && (action.kind === 'rest' || action.kind === 'meeting'
  || action.indoors || (action.kind === 'leisure' && action.target !== 'green')
  || (action.kind === 'work' && !action.carrying && (villageJobs[action.job]?.indoors || ['bake', 'weave', 'mill', 'keep'].includes(action.job))));
// Indoors with a fire going. A house that got no firewood this morning has none. The oven warms
// whoever is baking, and the hall and alehouse keep a fire while the common store has wood.
function byAFire(actor, world) {
  const action = actor.action;
  if (!indoors(action) || world.coldHearths.includes(action.target)) return false;
  return action.target === actor.home || (action.job === 'bake' && !action.carrying) || world.supplies.wood > 0;
}

// Each morning in cold weather every hearth burns its day's firewood: a cottage from its own woodpile,
// and the hall, while anyone lodges there, from the common store. A hearth may burn a fraction of a
// bundle, and what is owed beyond whole bundles carries to tomorrow.
function fuelHearths({ world, actors, map }) {
  const minute = world.minute, rate = fuelPerHearth(dayTemp(minute, map.seed));
  const homes = [...new Set(actors.map(a => a.home))].sort();
  world.hearthRate = rate;
  world.coldHearths = [];
  if (!rate) { world.fuelCarry = 0; return { taken: 0, cold: [], hearths: homes.length, lit: homes.length }; }
  const { cold, hallTaken } = burnHearths(world, homes, rate);
  world.coldHearths = cold;
  const taken = hallTaken, lit = homes.length - cold.length;
  for (const actor of actors) {
    actor.observations ??= {};
    actor.observations.hearth = { minute, lit: !world.coldHearths.includes(actor.home) };
  }
  return { taken, cold: world.coldHearths, hearths: homes.length, lit };
}

// Dry yield is measured when the shift finishes, even across a weather change.
const snowedWood = {
  2: { makes: { wood: 2 }, result: 'dug two bundles of dry wood out from under the snow' },
  4: { makes: { wood: 4 }, result: 'stacked four bundles of wood, the rest too wet with snow to burn' },
};

function finishShift(actor, state, emit, sky) {
  const { world } = state;
  if (actor.action.carrying) return deliver(actor, state, emit);
  const { job: key, target } = actor.action;
  const minute = world.minute, dry = key === 'cut' ? woodYield(sky) : null;
  const item = catalogWork(world, actor.action);
  let spec = shiftSpec(actor, world, actor.action);
  if (!spec) return endShiftEarly(actor, state, emit, 'blocked', 'the work was no longer available');
  // A bread draw takes what is due to the household, settled now.
  if (key === 'fetchBread') spec = { ...spec, takes: breadDraw(actor, world) };
  if (woodTrip(key)) {
    const home = actor.action.woodHome ?? actor.home, c = world.cottages[home];
    const room = c && !c.lodging ? WOODPILE_HOLDS - c.woodpile : 0;
    const n = Math.min(room, actor.action.woodLoad ?? spec.takes.wood, world.supplies.wood);
    if (n <= 0 || !state.actors.some(a => a.home === home)) {
      postWoodPlan(state);
      return endShiftEarly(actor, state, emit, 'blocked', !world.supplies.wood
        ? 'there was too little wood in store' : 'the cottage no longer needed the load');
    }
    spec = { ...spec, takes: { wood: n } };
  }
  const drawnFood = drawnItem(actor.action);
  if (drawnFood) spec = { ...spec, takes: { [drawnFood]: foodDraw(actor, world, drawnFood) } };
  // On heating days a second batch can use the hall fire while it is hot.
  // Settle this at the hearth, so two cooks cannot claim the same embers.
  const cooking = target === 'hall' && spec.hallFire && world.hearthRate > 0;
  const sharing = cooking && world.hallEmbersUntil >= minute;
  if (sharing) {
    const { wood, ...takes } = spec.takes;
    spec = { ...spec, takes, result: spec.result + ' over the last cook’s embers' };
  }
  const feastBake = key === 'bake' && beforeFeast(actor, world);
  if (feastBake) spec = { ...spec, takes: { ...spec.takes, honey: 1 } };
  if (juniperSeasoning.jobs.includes(key) && world.supplies.juniper >= juniperSeasoning.quantity) {
    spec = { ...spec, takes: { ...spec.takes, juniper: juniperSeasoning.quantity }, result: spec.result + ' and seasoned it with juniper' };
  }
  const changes = key === wildForageJob && !item && !actor.action.farm ? finishWildForage(actor, state, emit)
    : snowedWood[dry] ?? outingResult(actor, state, sky);
  let job = batchAt(key, changes ? { ...spec, ...changes } : spec, world, target);
  if(key===wildForageJob&&world.saltPlan?.enabled)noticeBrine(actor,state,emit);
  if (!feastBake) job = fillShift(key, job, state, target);
  const localObstacle = actor.action.farm ? plotObstacle(actor,state) : item ? catalogObstacle(actor, state, item) : villageWorkObstacle(actor, state, sky);
  if (!localObstacle && Object.hasOwn(farmJobs, key)) job = { ...job, makes: farmOutput(world, key, job) };
  if (!localObstacle && Object.hasOwn(craftJobs, key)) job = { ...job, makes: craftBatch(world, key) };
  const heldCrop = item && job.takes?.[item.id] > world.supplies[item.id] - cropReserve(world,item.id);
  const obstacle = job.blocked || localObstacle || (heldCrop && 'the remaining crop was reserved for meals') || stockObstacle(world, job) ||
    (job.makes.preserved && job.makes.preserved > preservedRoom(state) && 'there was too little unreserved shelf space');
  if (obstacle) {
    if (key === 'hunt' || key === 'fish') finishForageShift(actor, world, job.result);
    endShiftEarly(actor, state, emit, 'blocked', obstacle);
    return;
  }
  if (key === 'harvest') world.fields[target] -= job.makes.grain;
  const stockDelta = {}, ingredients = {};
  const salt=world.saltPlan;
  if(key==='cureFish'&&salt?.enabled&&salt.cureBonus&&world.supplies.salt>=salt.reserve+salt.cureCost&&
    preservedRoom(state,true,undefined,actor)>=job.makes.preserved+salt.cureBonus){
    job={...job,takes:{...job.takes,salt:salt.cureCost},makes:{...job.makes,preserved:job.makes.preserved+salt.cureBonus},
      result:'cured '+(job.makes.preserved+salt.cureBonus)+' portions of fish with local salt'};
    world.salt.used+=salt.cureCost;
  }
  if (sharing) delete world.hallEmbersUntil;
  else if (cooking) world.hallEmbersUntil = minute + 120;
  const cottage = drawnFood && world.cottages[actor.home];
  const larder = drawnFood ? cottageBatches(cottage, drawnFood, true) : undefined;
  const jar = cottage?.jar?.uses > 0 && drawnFood !== 'preserved';
  const sources = useMaterials(world, job.takes);
  if (sources.length) actor.action.sources = sources;
  for (const [item, quantity] of Object.entries(job.takes || {})) {
    stockDelta[item] = -quantity;
    for (const [source, amount] of Object.entries(takeStock(world, item, quantity, larder, jar ? 1440 : 0))) {
      ingredients[source] = (ingredients[source] || 0) + amount;
    }
  }
  if (key === 'bake') inspectOven(actor, place(state.map, target), world, emit, BATCH_COUNT);
  const origins = job.foodSource ? { [job.foodSource]: 1 } : foodMix(ingredients);
  // Stock carried to the hall or Storehouse is available there once the shift delivers it.
  const store = job.delivery ? place(state.map, job.delivery) : storehouseOf(state.map), carried = {};
  for (const [item, quantity] of Object.entries(job.makes)) {
    if (store?.stage === 2 && (job.delivery || STORED.includes(item)) && quantity > 0) carried[item] = quantity;
    else {
      if (item === 'wood') stackWood(world, quantity);
      else addStock(world, item, quantity, origins);
      stockDelta[item] = (stockDelta[item] || 0) + quantity;
    }
  }
  if (actor.action.salmonNet) recordSalmon(world, actor, stockDelta.fish);
  if (key === 'fetchBread') actor.action.drawn = job.takes.bread;
  if (item) finishCatalogWork(world, actor.action.catalogTask, item);
  if (actor.action.farm) finishPlot(state,actor.action);
  actor.lastJob = minute;
  if (actor.lastWorkDay !== Math.floor(minute / 1440)) { actor.daysWorked++; actor.lastWorkDay = Math.floor(minute / 1440); }
  if (key === 'cut' || woodTrip(key)) {
    (actor.observations ??= {}).woodStack = { minute, wood: world.supplies.wood };
    if (key === 'deliverWood') {
      const load = { wood: job.takes.wood };
      recordWork(actor, minute, emit, actor.name + ' collected firewood for a neighbour.', 'produced', stockDelta);
      Object.assign(actor.action, { phase: 'travelling', workedAt: target, target: actor.action.woodHome,
        carrying: load, remaining: 1 });
      delete actor.action.path;
      postWoodPlan(state);
      return;
    }
  }
  let result = key === 'keep' ? keepShelves(actor, world, state.actors)
    : Object.hasOwn(breadJobs, key) ? breadWorkResult(key, job)
      : finishVillageWork(actor, state, job) || finishForageShift(actor, world, job.result);
  if (key === 'cut' || key === 'fetchWood') postWoodPlan(state);
  if (drawnFood && drawnFood !== 'preserved') cottage.lastLarderFill = minute;
  if (jar) {
    cottage.jar.last = minute;
    result += --cottage.jar.uses ? ', sealed in a larder jar' : ', the last filling before the jar cracked';
  }
  if (feastBake) {
    actor.action.feastBake = feastBake;
    result += ', sweetened with honey for ' + feastBake.feast;
  }
  if (job.wornBuilding) {
    if (key === 'draw') result = 'filled ' + numberWords(job.makes.water) + ' buckets at the well';
    result += ', the ' + job.wornBuilding + ' being in poor repair';
  }
  const order = world.helpRequests?.[actor.action.commitmentId];
  if (isCraftOrder(order) && order.job === key) {
    actor.action.parcel = order.item;
    recordWork(actor, minute, emit, actor.name + ' ' + result + ' for ' + order.asker + ' and set out to deliver it.',
      'produced', stockDelta);
    Object.assign(actor.action, { label: 'Delivering the ' + order.item + ' for ' + order.asker,
      target: order.site, phase: 'travelling', remaining: 1, carrying: {}, workedAt: target, indoors: false });
    delete actor.action.path;
    return;
  }
  if (Object.keys(carried).length) {
    // Book inputs at the worksite and outputs when the worker reaches the shelves.
    const what = goodsWords(carried);
    if (Object.values(stockDelta).some(Boolean) || job.basketUse) {
      emit('work', actor.name + ' ' + result + (result.includes(',') ? ',' : '') + ' and set out with ' + what + '.', [actor.id],
        { job: actor.action.catalogTask ?? key, site: target, workerId: actor.id, status: 'produced', stockDelta, traceId: actor.action.basis?.trace ?? null,
          ...(job.basketUse && { basketUse: job.basketUse }) });
    }
    // Keep the legacy batch summary on the saved action so an older release can finish it after rollback.
    const batchDelta = { ...stockDelta };
    for (const [item, amount] of Object.entries(carried)) batchDelta[item] = (batchDelta[item] || 0) + amount;
    Object.assign(actor.action, { label: 'Carrying ' + what + ' to the ' + (store.id === 'hall' ? 'hall' : 'storehouse'),
      target: store.id, phase: 'travelling', remaining: 1, carrying: carried, ...(origins && { foodOrigins: origins }),
      workedAt: actor.action.target, result, stockDelta: batchDelta, indoors: false });
    delete actor.action.path;
    return;
  }
  settleShift(actor, state, emit, actor.name + ' ' + result + '.', stockDelta, key, undefined, job.basketUse);
}

// The record of a finished shift, its credit and what the worker now knows.
function settleShift(actor, state, emit, text, stockDelta, key, delivery, basketUse) {
  const { world } = state;
  if (Object.hasOwn(craftJobs, key)) stockMaterials(actor, world, stockDelta);
  if (actor.action.feastBake && stockDelta.bread > 0) {
    (world.crafts ??= {}).bake = { ...actor.action.feastBake, at: world.minute, id: actor.id, name: actor.name,
      ...(actor.action.sources && { from: actor.action.sources }), loaves: stockDelta.bread };
  }
  const repairCustomer = key === shoeJob ? actor : key === cobblerJob
    ? state.actors.find(resident => resident.id === world.helpRequests[actor.action.commitmentId].askerId) : null;
  const repairWait = shoeRepairWait(repairCustomer, world.minute);
  recordWork(actor, world.minute, emit, text, 'completed', stockDelta, { delivery, basketUse, repairWait });
  if (key === 'hunt' && (actor.action.workedAt ?? actor.action.target) === 'wood') notePlace(actor, world, 'wood');
  observeGrain(actor, state, key);
  noteShift(actor, key);
  // A storekeeper's count is passed on as the count itself, not as an account of the work.
  // A neighbour returning spare wood has moved it, not gathered it afresh.
  if (key !== 'keep') noteWork(actor, world, text, key === 'deliverWood' ? {} : stockDelta);
  if (actor.action.commitmentId) settleHelp(actor, state, stockDelta, emit);
  if (key === shoeJob || key === shoePickupJob) settleShoeWork(actor, state, emit);
}

const GOODS = { wood: ['bundle of firewood', 'bundles of firewood'], cloth: ['length of linen', 'lengths of linen'], preserved: ['portion', 'portions'], leather: ['piece of leather', 'pieces of leather'],
  willow: ['bundle of willow rods', 'bundles of willow rods'],
  fleece: ['bundle of fleece', 'bundles of fleece'], yarn: ['skein of yarn', 'skeins of yarn'],
  clay: ['lump of clay', 'lumps of clay'], candles: ['candle', 'candles'], wax: ['cake of beeswax', 'cakes of beeswax'],
  honey: ['pot of honey', 'pots of honey'],
  peas: ['portion of peas', 'portions of peas'], apples: ['apple', 'apples'], mutton: ['portion of mutton', 'portions of mutton'],
  juniper: ['handful of juniper berries', 'handfuls of juniper berries'], bilberries: ['handful of bilberries', 'handfuls of bilberries'], hazelnuts: ['handful of hazelnuts', 'handfuls of hazelnuts'] };
function goodsWords(goods) {
  return Object.entries(goods).map(([item, n]) => item === 'bread' ? breadQuantity(item, n)
    : numberWords(n) + ' ' + (GOODS[item]?.[n === 1 ? 0 : 1] ?? item)).join(' and ');
}

function failDelivery(actor, state, emit, reason) {
  const { action } = actor;
  const delivery = { site: action.target, undelivered: action.carrying };
  const text = actor.name + ' could not deliver ' + (action.parcel ? 'the ' + action.parcel : goodsWords(action.carrying)) + ' because ' + reason + '.';
  const returned = {};
  if (action.job === 'deliverWood') {
    returned.wood = action.carrying.wood;
    stackWood(state.world, returned.wood);
    postWoodPlan(state);
  }
  recordWork(actor, state.world.minute, emit, text, 'blocked', returned, { reason, delivery });
  delete action.carrying;
  delete action.foodOrigins;
  action.remaining = 0;
}

function deliver(actor, state, emit) {
  const { world } = state, action = actor.action;
  const at = place(state.map, action.target);
  if (at?.stage !== 2) return failDelivery(actor, state, emit, 'the destination was unavailable');
  if (Math.hypot(actor.position.x - at.at[0], actor.position.y - at.at[1]) >= 0.2) {
    action.phase = 'travelling';
    action.remaining = 1;
    delete action.path;
    return;
  }
  if (action.job === 'deliverWood') {
    const c = world.cottages?.[at.id], resident = state.actors.find(a => a.home === at.id);
    if (!c || c.lodging || !resident) return failDelivery(actor, state, emit, 'the household had moved');
    const n = Math.max(0, Math.min(action.carrying.wood, WOODPILE_HOLDS - c.woodpile));
    if (!n) return failDelivery(actor, state, emit, 'the cottage already had enough wood');
    const spare = action.carrying.wood - n;
    if (spare) stackWood(world, spare);
    c.woodpile += n;
    delete action.carrying;
    action.remaining = 0;
    postWoodPlan(state);
    const text = actor.name + ' brought ' + goodsWords({ wood: n }) + ' to ' + resident.name + '’s cottage.';
    memory(resident, world.minute, text, [resident.id, actor.id], 'social');
    warm(resident, actor.id, 2, world.minute, text);
    return settleShift(actor, state, emit, text, spare ? { wood: spare } : {}, action.job, { site: at.id, wood: n });
  }
  if (action.parcel) {
    const delivered = deliverCraft(actor, state);
    if (!delivered) return failDelivery(actor, state, emit, 'the order had closed or the customer had moved');
    delete action.carrying;
    action.remaining = 0;
    return settleShift(actor, state, emit, actor.name + ' ' + delivered + '.', {}, action.job, { site: at.id, item: action.parcel });
  }
  const stockDelta = {}, undelivered = {};
  for (const [item, quantity] of Object.entries(action.carrying)) {
    const room = Math.max(0, (world.capacity[item] ?? Infinity) - world.supplies[item]), placed = Math.min(quantity, room);
    addStock(world, item, placed, action.foodOrigins);
    if (placed) stockDelta[item] = placed;
    if (placed < quantity) undelivered[item] = quantity - placed;
  }
  const them = Object.values(action.carrying).reduce((a, b) => a + b, 0) === 1 ? 'it' : 'them';
  const destination = action.target === 'hall' ? 'hall' : 'storehouse';
  const leftovers = Object.keys(undelivered).length > 0;
  const deposit = leftovers && !Object.keys(stockDelta).length ? ', but there was no room at the ' + destination
    : (action.result.includes(',') ? ',' : '') + ' and took ' + (leftovers ? goodsWords(stockDelta) : them) + ' to the ' + destination
      + (leftovers ? ', where there was no room for ' + goodsWords(undelivered) : '');
  const text = actor.name + ' ' + action.result + deposit + '.';
  delete action.carrying;
  delete action.foodOrigins;
  action.remaining = 0;
  settleShift(actor, state, emit, text, stockDelta, action.job, { site: at.id, ...(leftovers && { undelivered }) });
}

// Where an event took place: at the site named for it, or wherever its first resident stood.
// A resident who has settled to something is at a place with a name. One on the road is not.
function spotOf({ actors, map }, actorIds, site) {
  const named = site && place(map, site);
  if (named) return { place: { x: r2(named.x), y: r2(named.y), id: named.id } };
  const who = actors.find(a => a.id === actorIds[0]);
  if (!who?.position) return {};
  const settled = who.action?.phase === 'working' && place(map, who.action.target);
  return { place: { x: r2(who.position.x), y: r2(who.position.y), ...(settled && { id: settled.id }) } };
}

function registerArrival({ world, actors }, resident) {
  normalizeLife(resident, world.minute);
  startWellbeing(resident);
  resident.desires = inferDesires(resident);
  normalizeGoals(resident, world.minute);
  actors.push(resident);
  expandFoodShelves(world, actors);
  if (resident.sex === 'f' && resident.name.split(' ')[0] === world.nextFemaleArrivalName) {
    delete world.nextFemaleArrivalName;
  }
  world.lastArrival = world.minute;
  world.arrivals = (world.arrivals ?? 0) + 1;
}

function arrival(state, trade, travelPortions = 0) {
  const { world } = state;
  const resident = newcomer(state, () => random(world), trade);
  if (travelPortions) resident.travelPortions = travelPortions;
  // A traveller is allowed a loaf on the day they arrive.
  if (!world.cottages?.[resident.home]) resident.ration = 1;
  registerArrival(state, resident);
  return { type: 'arrival', minute: world.minute, actorIds: [resident.id], ...spotOf(state, [resident.id]),
    text: resident.name + ', a ' + resident.role.toLowerCase() + ', came up the road ' + (resident.home === STOREHOUSE
      ? 'to keep the storehouse, and will sleep there until there is a cottage to spare.'
      : 'looking for work and will lodge at the hall.' + (travelPortions ? ' There are two meals left in the travelling pack.' : '')) };
}

// The storehouse needs a keeper. One is sent for as soon as it stands, whatever the season.
function needsKeeper({ actors, map }) {
  return storehouseOf(map) && !actors.some(a => a.trade === 'keep');
}

export function welcomeResidents(state, minimum) {
  const events = [];
  if (state.actors.length >= minimum) return events;
  const beds = 2 - state.actors.filter(actor => actor.home === 'hall').length;
  for (let i = 0; i < beds && state.actors.length < minimum; i++) events.push(arrival(state));
  return events;
}

// The first person to finish leaves a note on the other diner's current action.
// Only a second successful serving confirms a shared meal. A walk, an empty
// larder or an interruption cannot earn credit, and each meal pairs at most once.
function shareTable(actor, state, emit) {
  const { world, actors } = state, { action } = actor, { minute } = world;
  const site = action.target;
  const atTable = seat => seat.kind === 'food' && seat.phase === 'working' && seat.target === site
    && seat.satDown != null && minute - seat.satDown + 1 >= 5;
  if (!atTable(action)) return;
  if (!action.tablemate) {
    const diner = actors.find(other => other !== actor && other.action.remaining > 0
      && !other.action.tablemate && atTable(other.action));
    if (diner) diner.action.tablemate = { id: actor.id, arrived: actor.arrived };
    return;
  }
  const other = actors.find(a => a.id === action.tablemate.id && a.arrived === action.tablemate.arrived);
  if (!other) return;
  const [a, b] = actor.id < other.id ? [actor, other] : [other, actor];
  const ids = [a.id, b.id];
  const text = a.name + ' and ' + b.name + (site === 'hall' ? ' sat together over a meal at the hall.' : ' shared a meal at home.');
  for (const [diner, companion] of [[a, b], [b, a]]) {
    diner.needs.loneliness = clamp(diner.needs.loneliness - 8);
    warm(diner, companion.id, 2, minute, text);
    memory(diner, minute, text, ids, 'social', { source: 'witnessed', place: site });
  }
  emit('social', text, ids, { sharedMeal: true }, site);
  if (site === 'hall') shareCustom(state, emit, site, 'meal', a, b);
}

function personalInterruption(actor, world) {
  if (breakfastStillShort(world.cottages?.[actor.home], world.minute)) return 'The household needed food for the children.';
  if (actor.illness || Math.max(actor.needs.hunger, actor.needs.cold, actor.needs.fatigue) >= standing.PILOT.urgent)
    return 'They needed to look after their health.';
}

function interruptWalk(actor, state, emit, reason) {
  const { action } = actor;
  action.remaining = 0;
  happenings.told(state, emit, { kind: 'walkInterrupted', ids: [actor.id], tone: 'sour',
    text: actor.name + ' turned back. ' + reason, details: { interruptedWalk: action.target,
      actionTraceId: action.decisionTraceId } });
  if (action.pursuitKey) deferred(actor, state.world, reason);
}

function walkInterruption(actor, world, sky) {
  const care = personalInterruption(actor, world);
  if (care) return care;
  if (sky.rain > 0.7 || sky.snow > 0.55) return 'The weather closed in.';
  if (Object.values(actor.helpBook ?? {}).some(r => r.helperId === actor.id && r.status === 'accepted' &&
      r.due <= world.minute + 120)) return 'A promise needed keeping.';
}

function stepMinute(state, events, externalActions, records, pilot, songDrafts, allowImmigration) {
  const { world, actors, map } = state;
  const minute = ++world.minute, first = events.length;
  if ((world.happeningsUntil != null && minute >= world.happeningsUntil && world.happenings) ||
      (!world.happenings && world.haps)) happenings.clearHappenings(world, actors);
  const emit = (type, text, actorIds = [], outcome, site) => events.push({ type, minute, text, actorIds, ...(outcome && { outcome }), ...spotOf(state, actorIds, site) });
  if (!world.woodPlan) postWoodPlan(state);
  refillRecoveredFood(state);
  tickSalmon(world, emit);
  if(world.salt?.inTransit)checkSaltLoads(state,emit);
  tickFestival(state, emit);
  if (world.fairPlan || world.fairSeasonPlan) tickFair(state, emit);
  expireHelp(state, emit);
  const sky = weatherAt(minute, map.seed), bite = chill(sky.temp);
  const dawn = minute % 1440 === 360;
  let hungryAdults, missedBreakfasts;
  if (dawn) {
    hungryAdults = actors.filter(actor => actor.needs.hunger >= HUNGRY_AT_DAWN).length;
    civic.dawn(state);
    tendCustoms(state, emit);
    forgetTold(world);
    for (const actor of actors) fade(actor, minute);
    if (happenings.on(world)) { happenings.settleBonds(state); dawnIncidents(state); }
    const before = { cloth: world.supplies.cloth, repair: world.supplies.repair, hay: world.supplies.hay };
    for (const [key, used] of Object.entries({ cloth: 1, water: actors.length })) world.supplies[key] = Math.max(0, world.supplies[key] - used);
    wear(state, emit);
    dawnVisitors(state, emit, () => random(world), sky);
    dawnSmallholding(state, emit);
    if (world.farmPlots) dawnPlots(world, emit);
    dawnPets(state, emit);
    feedOxen(world);
    const burned = fuelHearths(state);
    postWoodPlan(state);
    issueAllowance(state);
    const commonUsed = Object.fromEntries(Object.entries(before).filter(([id, amount]) => amount > world.supplies[id])
      .map(([id, amount]) => [id, amount - world.supplies[id]]));
    emit('village', 'Dawn breaks ' + sky.phrase + '. The households collect water and take what they need from the village stores'
      + (world.hearthRate ? ', and light their hearths.' : '.'), [], Object.keys(commonUsed).length ? { commonUsed } : undefined);
    if (burned.cold.length) {
      const without = actors.filter(a => burned.cold.includes(a.home));
      const houses = burned.cold.map(home => { const p = place(map, home); return p ? placeName(p, actors).replace(/^The /, 'the ') : 'the hall'; });
      emit('village', 'The firewood ran out at ' + listed(houses) + ', and ' + listed(without.map(a => a.name)) + ' woke to a cold house.', without.map(a => a.id),
        { hearths: burned.hearths, lit: burned.lit, firewoodTaken: burned.taken });
      for (const actor of without) {
        const own = world.cottages?.[actor.home];
        memory(actor, minute, actor.name + ' woke to a cold hearth. ' + (own ? 'The woodpile at home had run out.' : 'There was no firewood left in the common store for the hall.'),
          [actor.id], 'observation', own ? { shortage: 'woodpile' } : { shortage: 'wood' });
      }
    }
    missedBreakfasts = dawnLives(state, emit, () => random(world), (child, home) => {
      const grown = grownChild(state, child, home, () => random(world));
      startWellbeing(grown);
      recogniseSchoolmates(grown, actors);
      grown.desires = inferDesires(grown);
      normalizeGoals(grown, minute);
      actors.push(grown);
      expandFoodShelves(world, actors);
      emit('life', grown.name + ' has come of age and takes up work as a ' + grown.role.toLowerCase() + '.', [grown.id], { life: 'grown' });
    });
    settleLodgingFamilies(state, emit);
    recordFamilyBreakfasts(state);
    const reserve = world.foodReserve = foodReserve(state, chill(dayTemp(minute, map.seed)));
    emit('village', 'The dawn food count reckoned what was ready to eat and what still needed preparing.', [],
      { foodReserve: reserve, hungryAdults, missedBreakfasts });
  }
  tickLives(state, emit);
  tickVisitors(state, emit);
  if (happenings.on(world)) { happenings.tickMatters(state, emit); tickIncidents(state, emit); nightfall(state, emit); }
  if (minute % 1440 === FEAST_HOURS[0] && feastOf(minute)) emit('feast', 'Dalecrest keeps ' + feastOf(minute) + ' with a feast on the green this afternoon.', [], undefined, 'green');
  tickBarley(world, sky, map.seed);
  const family = allowImmigration && minute % 1440 === 540 && arrivingFamily(state, () => random(world));
  const traveller = allowImmigration && !family && minute % 1440 === 540 && newcomerPlan(state);
  if (family) {
    for (const adult of family.adults) registerArrival(state, adult);
    emit('arrival', family.text, family.parents, family.outcome);
  } else if (traveller && random(world) < 0.7) {
    events.push(arrival(state, traveller.trade, traveller.travelPortions));
  } else if (allowImmigration && minute % 60 === 0 && minute % 1440 >= 480 && minute % 1440 <= 1080 && needsKeeper(state)) {
    events.push(arrival(state, 'keep'));
  }
  civic.tick(state, emit, () => random(world), actor => {
    if (actor.action.pastime === 'explore' && pursuitsOn(world)) {
      interruptWalk(actor, state, emit, 'The village moot interrupted the walk.');
    }
    if (actor.action.projectKey) interruptCraft(actor, state, 'The village moot was about to begin.');
    endShiftEarly(actor, state, emit, 'interrupted', 'the village moot was about to begin');
    if (actor.action.kind === 'conversation') missedConversation(actor, minute, emit, 'the village moot was about to begin');
    if (actor.action.kind === 'compose') finishSongSession(actor, minute, emit, true);
  }, { externalBallots: externalActions });
  for (const actor of actors) {
    const n = actor.needs;
    const action = actor.action;
    if(action.kind==='salt'&&!saltActionOpen(action,world))action.remaining=0;
    if (action.kind === 'festival' && !festivalActionOpen(action, world)) action.remaining = 0;
    if (externalActions && action.kind === 'meeting' && civic.ballotOffers(actor, state).length) action.remaining = 0;
    const resting = action.kind === 'rest' && action.phase === 'working';
    const warm = bite > 0 && byAFire(actor, world);
    const cottage = world.cottages?.[action.target];
    const covered = resting && action.target === actor.home && cottage?.blanket;
    const poorRest = (bite && !warm && !covered && n.cold > 50) || cottage?.brokenBed || (bite && minute >= cottage?.floorDue);
    const recovery = poorRest ? -0.15 : minute >= cottage?.sweepDue ? -0.21 : -0.24;
    // Cold air sharpens the appetite.
    n.hunger = clamp(n.hunger + hungerPerMinute(bite));
    // Nobody sleeps well in a house without a fire.
    n.fatigue = clamp(n.fatigue + (resting ? recovery * (actor.illness ? 0.7 : 1) : (action.kind === 'work' ? 0.074 : 0.043) * (actor.illness ? 1.5 : 1)));
    n.cold = clamp(n.cold + (!bite ? -0.25 : warm ? -0.4 : covered ? -0.12 : bite * (indoors(action) ? 0.07 : sky.rain || sky.snow ? 0.15 : 0.11)));
    n.loneliness = clamp(n.loneliness + (resting ? 0.006 : 0.043 * (petAtHome(world, actors, actor) ? PET_COMPANY : 1)));
    if (happenings.on(world)) happenings.tickTedium(actor, minute);
    sustain(actor);
    if (action.projectKey && action.remaining > 0) {
      const care = personalInterruption(actor, world);
      if (care) interruptCraft(actor, state, care);
    }
    if (action.pastime === 'explore' && action.remaining > 0 && pursuitsOn(world)) {
      const reason = walkInterruption(actor, world, sky);
      if (reason) interruptWalk(actor, state, emit, reason);
    }
    if (action.kind === 'social' && action.friendId && !hostStillThere(action, actors.find(other => other.id === action.friendId), place(map, action.target))) {
      action.remaining = 0;
    }
    if (action.remaining <= 0) {
      if (externalActions) atBoundary(actor, state, records, pilot);
      else {
        finishWorkplaceVisit(actor, minute);
        choose(actor, state);
      }
      continue;
    }
    if (action.phase === 'travelling') {
      if (!travel(actor, state, emit)) continue;
      // A remembered count can be out of date. Discover the obstacle at the oven,
      // after the decision, so a change elsewhere cannot silently alter the offered menu.
      if (action.job === 'bake' && !action.carrying) {
        const batch = batchAt('bake', jobs.bake, world, action.target);
        const obstacle = batch.blocked || stockObstacle(world, batch);
        if (obstacle) {
          endShiftEarly(actor, state, emit, 'blocked', obstacle);
          inspectOven(actor, place(map, action.target), world, emit, 'checking a blocked baking shift');
          action.remaining = 0;
          continue;
        }
      }
    }
    if (waitTurn(actor, actors, minute)) {
      if (waitedTooLong(actor, minute)) {
        endShiftEarly(actor, state, emit, 'blocked', 'the ' + (action.job === 'mill' ? 'millstones' : 'oven') + ' stayed in use too long');
        action.remaining = 0;
      }
      continue;
    }
    if (action.kind === 'teach') {
      action.remaining = teachMinute(actor, state) ? action.remaining - 1 : 0;
      continue;
    }
    if (action.job === 'hostAlehouse' && (tooIll(actor) || !beginHostedEvening(actor, state, emit))) {
      endShiftEarly(actor, state, emit, 'blocked', 'the trial evening could no longer open');
      action.remaining = 0;
      continue;
    }
    if (action.alehouseEvening && action.alehouseEvening !== world.alehouseTrial?.current?.openedAt) {
      action.remaining = 0;
      continue;
    }
    advanceForageShift(actor);
    if (action.kind === 'skill' && !performMinute(actor, state)) {
      action.remaining = 0;
      continue;
    }
    if (action.kind === 'compose') action.songStarted ??= minute;
    if (action.kind === 'food' && action.meal !== 'draw' && (action.target === 'hall' || world.cottages?.[action.target])) {
      action.satDown ??= minute;
    }
    action.remaining--;
    if (action.kind === 'report') takeFieldNotes(actor, state, emit);
    if (action.remaining > 0) continue;
    if (action.kind === 'compose') {
      const draft = finishSongSession(actor, minute, emit);
      if (draft) songDrafts?.push(draft);
    } else if (action.kind === 'salt') {
      finishSalt(actor,state,emit);
    } else if (action.kind === 'festival') {
      finishFestival(actor, state, emit);
    } else if (['matter', 'pastime', 'skill', 'skillWork'].includes(action.kind)) {
      const finish = { matter: happenings.finishMatter, pastime: finishPastime, skill: finishPerformance, skillWork: finishSkillWork }[action.kind];
      const traceId = action.decisionTraceId;
      finish(actor, state, traceId == null ? emit : (type, text, ids, outcome, site) =>
        emit(type, text, ids, { ...outcome, actionTraceId: traceId }, site));
    } else if (action.kind === 'civic') {
      enactCivicChoice(actor, state, emit);
    } else if (action.kind === 'review') {
      recordPrivateReview(actor, minute, emit, world);
    } else if (action.kind === 'song_lead' || action.verb === 'ask_song_lead') {
      finishSongLead(actor, state, emit);
    } else if (action.kind === 'conversation') {
      if (action.walkStory) finishWalkStory(actor, state, emit);
      else if (action.appeal) finishAppeal(actor, state, emit);
      else if (lifeVerbs.has(action.verb)) finishLifeConversation(actor, state, emit, missedConversation);
      else finishConversation(actor, state, emit);
    } else if (action.kind === 'inspect') {
      inspectOven(actor, place(map, action.target), world, emit);
    } else if (action.kind === 'work' && action.job === 'build') {
      civic.labour(actor, state, emit);
      noteShift(actor, 'build');
    } else if (action.kind === 'work') {
      finishShift(actor, state, emit, sky);
    } else if (action.kind === 'food' && action.meal === 'travel') {
      if (!(actor.travelPortions > 0)) continue;
      if (--actor.travelPortions === 0) delete actor.travelPortions;
      const relief = relieveHunger(actor, HUNGER.preserved);
      emit('meal', actor.name + ' ate a preserved meal from their travelling pack.', [actor.id],
        { meal: mealRecord(actor.home, 'travel', relief, { travel: 1 }) });
      shareTable(actor, state, emit);
    } else if (action.kind === 'food' && action.meal === 'draw') {
      const meal = drawAndEat(actor, world);
      if (!meal) {
        memory(actor, minute, actor.name + ' went to draw bread and found the shelves at the storehouse bare.', [actor.id], 'observation', { shortage: 'bread', site: STOREHOUSE });
        actor.lastLowCount = { minute, item: 'bread' };
        continue;
      }
      const relief = relieveHunger(actor, HUNGER.bread);
      emit('meal', actor.name + ' ' + meal + '.', [actor.id], { meal: mealRecord(actor.home, 'bread', relief) }, STOREHOUSE);
    } else if (action.kind === 'food') {
      // A loaf taken at the oven is how a village before the storehouse ate. An activity begun then finishes so.
      const atHome = action.meal === 'larder' || action.meal === 'homePreserved' || action.mealAtHome;
      if (atHome && action.target !== actor.home) continue;
      const item = action.meal === 'larder' ? 'bread' : action.meal === 'homePreserved' ? 'preserved' : action.meal ?? 'bread';
      const larder = world.cottages?.[actor.home];
      let amounts;
      if (atHome && item === 'bread') {
        if (!(larder?.larder >= 1)) continue;
        larder.larder--;
      } else if (atHome) {
        if (spareFood(larder, item, minute) < 1) continue;
        amounts = takeFoodBatches(cottageBatches(larder, item), 1);
      } else {
        if (!(world.supplies[item] > cropReserve(world,item,actor.needs.hunger))) continue;
        amounts = takeStock(world, item, 1);
      }
      const added = customFood(world, item);
      const relief = relieveHunger(actor, HUNGER[item] ?? added?.hungerRelief);
      const meal = added ? 'ate a portion of ' + added.name.toLowerCase() + (atHome ? ' from the larder at home' : ' at the hall')
        : produceFoods[item] ? 'ate ' + produceFoods[item] + (atHome ? ' from the larder at home' : ' at the hall')
        : atHome ? 'ate ' + (item === 'bread' ? 'bread' : 'preserved food') + ' from the larder at home'
        : item === 'bread' ? 'took a loaf from the ' + (action.target === 'oven' ? 'common oven' : 'bakehouse')
          : 'ate ' + (item === 'cooked' ? 'a cooked meal' : 'a preserved portion') + ' at the hall';
      const outcome = mealRecord(actor.home, item, relief, amounts);
      if (Object.hasOwn(wildFoodCommodities, item)) outcome.wildStorage = atHome ? 'larder' : 'hall';
      const commonUsed = !atHome && (Object.hasOwn(remainingCommonCommodities, item) || added) ? { [item]: outcome.portions } : null;
      emit('meal', actor.name + ' ' + meal + '.', [actor.id], { meal: outcome, ...(commonUsed && { commonUsed }) });
      shareTable(actor, state, emit);
    } else if (action.kind === 'leisure') {
      n.fatigue = clamp(n.fatigue - 7);
      happenings.relieve(actor, action.feast ? 45 : 12);
      if (place(map, action.target)?.kind === 'alehouse') actor.lastAlehouseVisit = { minute, site: action.target };
      if (action.feast) {
        // Everyone at the feast eats from the common stores while there is bread or salt fish to share.
        const shared = world.supplies.bread > 0 ? 'bread' : world.supplies.preserved > 0 ? 'preserved' : null;
        if (shared) {
          const taken = takeStock(world, shared, 1);
          const relief = relieveHunger(actor, 40);
          emit('meal', actor.name + ' ate ' + (shared === 'bread' ? 'bread' : 'preserved food') + ' at the feast on the green.',
            [actor.id], { meal: mealRecord(actor.home, shared, relief, taken),
              ...(shared === 'preserved' && { commonUsed: { preserved: 1 } }) }, 'green');
        }
        n.loneliness = clamp(n.loneliness - 35);
        memory(actor, minute, actor.name + ' kept ' + action.feast + ' at the feast on the green.', [actor.id], 'social', { importance: 4 });
      }
      if (action.target !== 'green') n.loneliness = clamp(n.loneliness - 8);
    }
  }
  tickAlehouse(state, emit);
  // Conversations need physical proximity. Both parties remember the same encounter.
  // A guest who has arrived gets a chance to speak to their host before a
  // bystander can draw either of them into a chance conversation.
  const lively = happenings.on(world), gap = chatGap(world);
  const calling = a => a.action.kind === 'social' && a.action.phase === 'working';
  const guests = actors.filter(calling);
  const speakers = guests.length ? guests.concat(actors.filter(a => !calling(a))) : actors;
  for (const actor of speakers) {
    if (actor.action.phase !== 'working' || actor.action.kind === 'rest' || minute - actor.lastChat < gap) continue;
    const nearby = b => b !== actor && b.action.phase === 'working' && b.action.kind !== 'rest'
      && minute - b.lastChat >= gap && distance(actor.position, b.position) <= 3;
    const host = calling(actor) && actors.find(b => b.id === actor.action.friendId && nearby(b));
    const other = host || actors.find(b => nearby(b)
      && ((actor.action.company && actor.action.target === b.action.target)
        || (actor.needs.loneliness > 46 && b.needs.loneliness > 35)
        || (lively && actor.action.target === b.action.target && happenings.chance(world, 0.025))));
    if (!other) continue;
    const ids = [actor.id, other.id];
    const speaker = actor.name + ' and ' + other.name;
    const here = place(map, actor.action.target);
    const where = here ? wherePhrase(here, actors) : 'on the road';
    let text = speaker + ' exchanged news ' + where + '.';
    let bond = 3, type = 'social', raised;
    const details = {};
    // A passing meeting need not invent a conversation from village-wide stock.
    const shortage = quietPilot(world, actor) || quietPilot(world, other) ? null : shortTalk(state);
    // With happenings on, a meeting is one of many kinds and tells its own tale. A third of meetings in
    // a shortage, and any that raise a civic concern, still go the ordinary way.
    const varied = lively && !(shortage && happenings.chance(world, 0.35));
    if ((raised = civic.discuss(actor, other, state, () => random(world)))) {
      text = raised.text;
      details.concern = raised.key;
      Object.assign(details, raised.details);
      type = 'civic';
    } else if (shortage) {
      text = speaker + ' discussed the dwindling ' + (shortage === 'grain' ? 'food stores' : shortage + ' reserve') + ' ' + where + '.';
      details.shortage = shortage;
    } else if (!varied && (actor.action.kind === 'work' || other.action.kind === 'work')) {
      const worker = actor.action.kind === 'work' ? actor : other;
      const helper = worker === actor ? other : actor;
      if (jobs[worker.action.job] && !['hunt', 'fish', 'hostAlehouse'].includes(worker.action.job) && worker.action.remaining > 4) {
        worker.action.remaining -= 4;
        helper.needs.fatigue = clamp(helper.needs.fatigue + 2);
        if (tracksShift(worker.action)) {
          worker.action.helpers ??= [];
          if (!worker.action.helpers.includes(helper.id)) worker.action.helpers.push(helper.id);
        }
        text = helper.name + ' lent ' + worker.name + ' a hand with ' + jobs[worker.action.job].label.toLowerCase() + '.';
        bond = 4;
      }
    }
    const beforeMeeting = events.length;
    const met = varied && !raised && meet(actor, other, state, { where, site: here }, emit);
    if (met) {
      const moment = events[beforeMeeting]?.outcome;
      if (met!=='cold' && moment?.happening!=='silence') {
        hearOpening(actor,other,state,emit);
        hearOpening(other,actor,state,emit);
      }
      if (met !== 'cold' && moment?.happening && moment.tone !== 'sour' && moment.happening !== 'silence') {
        recordCompany(state, emit, actor, other);
        recallFestival(actor, other, world, emit);
      }
      for (const a of [actor, other]) {
        a.needs.loneliness = clamp(a.needs.loneliness - (met === 'cold' ? 10 : 41));
        familiar(a, a === actor ? other.id : actor.id, minute);
        a.lastChat = minute;
      }
      if (met !== 'cold') maybeCourt(actor, other, state, emit);
      continue;
    }
    for (const [a, b] of [[actor, other], [other, actor]]) {
      a.needs.loneliness = clamp(a.needs.loneliness - 41);
      warm(a, b.id, bond, minute);
      familiar(a, b.id, minute);
      a.lastChat = minute;
      if (a.id !== raised?.listenerId) memory(a, minute, text, ids, 'social', details);
    }
    emit(type, text, ids, raised?.details);
    if (!raised && !shortage) {
      hearOpening(actor,other,state,emit);
      hearOpening(other,actor,state,emit);
      recordCompany(state, emit, actor, other);
      recallFestival(actor, other, world, emit);
    }
    maybeCourt(actor, other, state, emit);
  }
  if (world.mindRebuild==='turns') for (const guest of guests) {
    if (!guest.action.workplaceVisit) continue;
    const host=actors.find(a=>a.id===guest.action.friendId);
    greetAtWork(guest,host,state,emit);
  }
  tickChildren(state, sky, emit);
  if (world.ballotRound) civic.collectBallots(state, externalActions);
  lightHall(state, place(map, 'hall'), emit);
  rememberHall(world, place(map, 'hall'), actors);
  // Goals the record now settles are settled, and anything consequential calls for a review.
  settleGoals(state, emit);
  for (const actor of actors) watchGoals(actor, minute);
  if (happenings.on(world)) aftermath(state, events.slice(first));
  if (world.landmarks?.length) {
    const playing = world.landmarks.some(f => f.key === 'swing' && !f.firstUse);
    useLandmarks(state, playing ? childResidents(world) : []);
  }
  // Each minute's entries are judged as they happen, so the record is the same however the clock is stepped.
  const recent = events.slice(first);
  if (recent.some(event => event.outcome?.chore === 'kindling')) postWoodPlan(state);
  recordArrivalFood(world, recent);
  noteExperiences(actors, minute, recent);
  noteDriveExperiences(actors, world, recent);
  if (agencyLevel(world) >= 2 && recent.length) for (const a of actors) rememberMoment(a, minute);
  if (externalActions) {
    // A shift and its outcomes count before deciding whether to repeat it.
    for (const actor of actors) if (actor.action.remaining <= 0 && actor.action.kind !== 'waiting') atBoundary(actor, state, records, pilot);
  }
  judge(world, recent);
}

// With externalActions the Decisions API chooses at each real choice and the engine never picks an
// activity itself. records, when given, receives how each activity came about.
export function stepVillage(state, { minutes = 5, externalActions = false, records = null, pilot = standing.PILOT, observe, songDrafts, allowImmigration = true } = {}) {
  if (!Number.isSafeInteger(minutes) || minutes < 0) throw new RangeError('minutes must be a nonnegative integer');
  normalize(state);
  const events = [];
  const firstMinute = state.world.minute + 1;
  for (let i = 0; i < minutes; i++) {
    openCommodityBalance(state.world);
    stepMinute(state, events, externalActions, records, pilot, songDrafts, allowImmigration);
    closeCommodityBalance(state.world);
    recordHunger(state);
    observe?.(state);
  }
  coverCommodityReport(state.world, firstMinute, 'breadReportCoverage');
  coverCommodityReport(state.world, firstMinute, 'leatherReportCoverage');
  coverCommodityReport(state.world, firstMinute, 'wildFoodReportCoverage');
  coverCommodityReport(state.world, firstMinute, 'basketReportCoverage');
  coverCommodityReport(state.world, firstMinute, 'suppliesReportCoverage');
  syncCobblerBench(state);
  state.world.mapRevision = state.map.revision;
  return events;
}
