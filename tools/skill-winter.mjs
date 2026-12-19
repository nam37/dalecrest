// Run one isolated village from a full local snapshot. No planner calls or database writes.
// node tools/skill-winter.mjs snapshot.json control|peas|fish|open|seasonal|reserved|held|turnips|farms|fields 0 normal|scarce|poor|combined 129 [save.json]
import { applyAgriculture, defaultAgriculture } from '../engine/agriculture.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { availableActions, startChosen, stepVillage } from '../sim.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { formatDate, dateOf } from '../engine/calendar.mjs';
import { skillWorkChoices } from '../engine/skill-work.mjs';
import { PEAS_RIPE, LATE_PEAS_RIPE } from '../engine/smallholding.mjs';
import { farmJobs } from '../engine/commodities.mjs';
import { skillDefinitions } from '../engine/skill-catalog.mjs';
import { skillsOn, progress } from '../engine/skills.mjs';
import { places, validateCatalog, validateDefinition } from '../admin-skill-rules.mjs';
import { mulberry, standinChoice } from './interest.mjs';

const [input, arm, seedText, scenario = 'normal', duration = '129', save] = process.argv.slice(2);
const seed = Number(seedText), days = Number(duration);
const agriculture = ['farms','fields'].includes(arm);
const seasonal = agriculture || ['seasonal', 'reserved', 'held', 'turnips'].includes(arm);
assert.ok((seasonal || ['control', 'peas', 'fish', 'open'].includes(arm)) && ['normal', 'scarce', 'poor', 'combined'].includes(scenario));
assert.ok(Number.isSafeInteger(seed) && seed >= 0 && Number.isSafeInteger(days) && days > 0);
const state = JSON.parse(readFileSync(input, 'utf8'));
const { world, map } = state;
const start = world.minute, DAY = 1440;
const random = mulberry(977 + seed * 131), scarcity = mulberry(254191 + seed * 131);
world.seed = (world.seed + seed * 7919) >>> 0;
world.mortal = true;
assert.ok(skillsOn(world));

// A bad grain year with depleted carryover, applied to the private July
// study only. Leave the actual prepared meals and all household stores alone.
const poor = scenario === 'poor' || scenario === 'combined', year = dateOf(start).year;
if (scenario === 'combined') Object.defineProperty(state, 'fishingFailureRate', { value: 0.5 });
if (poor) {
  assert.equal(dateOf(start).month, 7);
  for (const item of ['grain', 'flour']) world.supplies[item] = Math.floor(world.supplies[item] / 4);
  for (const id in world.fields) world.fields[id] /= 4;
  const fruit = world.smallholding.orchard.fruit;
  fruit.remaining = Math.floor(fruit.remaining / 2);
}
let damagedSowing;
function cropLoss() {
  const garden = world.smallholding.garden;
  if (garden.sownAt != null && garden.sownAt !== damagedSowing &&
      world.minute - garden.sownAt >= (garden.late ? LATE_PEAS_RIPE : PEAS_RIPE)) {
    // Remove standing produce once per sowing, before it can be picked.
    damagedSowing = garden.sownAt;
    garden.picked += Math.floor(((garden.tended ? farmJobs.harvestPeas.maximumOutput.peas : 4) - garden.picked) / 2);
  }
}

const maker = { id: 'whittle', name: 'Woodworking', pastime: 'whittle', nodes: [
  { id: 'rack', name: 'Make a drying rack', rank: 'Hobbyist', needs: { practice: 3 },
    benefit: { kind: 'tool', name: 'Drying rack', place: 'green', minutes: 30, inputs: { wood: 1, willow: 1 }, uses: 6 } },
  { id: 'shed', name: 'Plan a shed', rank: 'Skilled', needs: { practice: 6 }, after: ['rack'],
    benefit: { kind: 'building', name: 'Drying shed', wood: 7, shifts: 6 } },
] };
const food = 'custom-preserving';
function recipe(id, name) {
  const benefit = { kind: 'recipe', name, place: 'hall', minutes: 30,
    inputs: { [id]: 2 }, output: 'preserved', quantity: 2, tool: 'whittle/rack',
    ...(arm !== 'open' && { building: 'whittle/shed' }) };
  if (seasonal) {
    benefit.place = 'green';
    benefit.fair = true;
    benefit.upgrade = { minutes: 20, batches: 2 };
    benefit.policy = id === 'fish'
      ? { keep: 2, expiresHours: 6, lowWood: 2, surplus: 10, months: [7, 8, 9, 10, 11] }
      : { keep: 1, expiresHours: 12, surplus: 4, months: [7, 8, 9, 10, 11] };
    if (arm !== 'seasonal' && id === 'peas') {
      benefit.reservation = { portions: 4, months: [8, 9, 10] };
      if (agriculture || arm === 'held' || arm === 'turnips') benefit.reservation.hold = { crop: id, portions: 4, minutes: 240 };
    }
  }
  return { id, name, needs: { practice: 2 }, benefit };
}
const preserver = { id: food, pastime: food, name: 'Food preservation',
  practice: { place: 'hall', hours: [8, 20], minutes: 30, pose: 'herbs', fair: false },
  nodes: [recipe('peas', 'Dried peas'), ...(seasonal || ['fish', 'open'].includes(arm) ? [recipe('fish', 'Dried fish')] : [])] };
if (arm !== 'control') {
  const trees = [...(world.skillDefinitions ?? skillDefinitions), maker, preserver];
  for (const tree of trees) validateDefinition(tree, places(map));
  validateCatalog(trees);
  world.skillDefinitions = trees;
  world.skillRevision = (world.skillRevision ?? 0) + 1;
}
// The existing seasonal-food template with a half-sized four-portion
// harvest. The worker still needs to opt into each shift and deliver it.
const root = 'custom-turnips';
if (agriculture) {
  const config = defaultAgriculture();
  config.enabled = true;
  if (arm === 'fields') Object.assign(config,{sharedGarden:false,plots:0,crops:[]});
  applyAgriculture(state,config);
  world.agricultureRevision = (world.agricultureRevision ?? 0) + 1;
  if (poor) Object.defineProperty(state,'cropYieldFactor',{value:0.5});
}
const startFields = Object.keys(world.fields).length;
const farming = {fieldOffers:0, fieldProposals:0, fieldVotes:[], extraFields:0,
  plotOffers:0, clearPlot:0,sowPlot:0,tendPlot:0,reapPlot:0,lostPlot:0,minutes:0,workers:{}};
if (arm === 'turnips') {
  assert.ok(state.actors.some(a => a.id === 'rohese'));
  assert.ok(map.places.some(p => p.id === 'kitchen-garden' && p.stage === 2));
  assert.ok(!Object.hasOwn(world.supplies, root));
  const crop = { id: root, name: 'Turnips', site: 'kitchen-garden', worker: 'rohese',
    capacity: 32, firstMonth: 10, lastMonth: 11, harvest: 4, regrowDays: 1, duration: 45,
    shelfDays: 90, freshMinutes: 90 * DAY, hungerRelief: 40, preserve: false, unit: 'portions',
    storage: 'hall', active: true, introducedAt: start };
  (world.customCommodities ??= {})[root] = crop;
  world.catalogRevision = (world.catalogRevision ?? 0) + 1;
  world.supplies[root] = 0;
  world.capacity[root] = crop.capacity;
}
const identity = a => a.id + ':' + (a.arrived ?? 0);
const children = () => Object.values(world.cottages).flatMap(c => c.children ?? []);
const originals = state.actors.map(identity), initialChildren = children().map(({id, born}) => ({id, born}));
const prior = state.actors.filter(a => progress(a,maker).earned.has('rack')).length;
const stats = { decisions: 0, refusals: 0, hungry: 0, missed: 0, cold: 0, low: 0, dawns: 0,
  minDays: Infinity, reserveSum: 0, hungryMinutes: 0, adultMinutes: 0, illnesses: 0, practice: 0, woodPractice: 0,
  rack: 0, willow: 0, fish: 0, peas: 0, shared: 0, raised: 0, votes: 0, agreed: 0, rejected: 0,
  harvest: 0, fishIn: 0, cured: 0, cookFish: 0, kept: 0, broken: 0, deaths: [], left: [],
  expiry: 0, fuel: 0, surplus: 0, sheltered: 0, multi: 0, spoiledFish: 0, spoiledPeas: 0,
  grainIn: 0, applesIn: 0, hallPeaMinutes: 0, peaDrawn: 0, spoiledAtHome: 0, peaBlocks: {}, peaAlternatives: {},
  fishingTrips: 0, huntingTrips: 0, gameIn: 0, rootsIn: 0, rootsEaten: 0, rootsSpoiled: 0 };
const practised = new Set(), returned = new Set(), qualified = new Set(), carvers = new Set(), cooks = new Set();
const offered = {}, chose = {}, first = {}, adopters = new Set(), woodworkers = new Set();
const mark = k => first[k] ??= formatDate(world.minute, 'short');
const actionKey = a => a.kind === 'skillWork' ? (a.gatherWillow ? 'willow' : a.node) :
  a.pastime === food ? 'practice' : a.verb === 'raise' && a.proposalKind === 'workshop' ? 'proposal' : null;
function count(table, k) { if (k) table[k] = (table[k] ?? 0) + 1; }
function report(final) {
  const here = new Set(state.actors.map(identity));
  const kids = new Set(children().map(c => c.id));
  const site = map.places.find(p => p.skillBuilding === 'whittle/shed');
  console.log(JSON.stringify({ arm, scenario, seed, final, from: formatDate(start), to: formatDate(world.minute),
    day: Math.floor((world.minute - start) / DAY), original: originals.filter(id => here.has(id)).length,
    children: initialChildren.filter(c => kids.has(c.id)).length,
    grownFromStart: initialChildren.filter(c => state.actors.some(a => a.id === c.id && a.born === c.born)).length,
    total: state.actors.length, prior, farming,
    tried: practised.size, returned: returned.size, qualified: qualified.size, carvers: carvers.size,
    cooks: cooks.size, woodworkers: woodworkers.size, adopters: adopters.size, offered, chose, first,
    stage: site?.stage ?? -1, stored: world.supplies.preserved, ...stats }));
}
const daysTried = new Map(), seenVotes = new Set();
for (let i = 0; i < days * DAY; i++) {
  const badYear = poor && dateOf(world.minute).year === year;
  if (badYear) cropLoss();
  const before = badYear && (world.minute + 1) % DAY === 360 ? { ...world.fields } : null;
  const events = stepVillage(state, { minutes: 1, externalActions: true });
  // Dawn is the only field growth step. Scale gains only, leaving ordinary
  // losses to weather, visitors and work untouched.
  if (before) for (const [id, amount] of Object.entries(before))
    world.fields[id] -= 0.75 * Math.max(0, world.fields[id] - amount);
  assert.ok(world.mortal);
  if (world.supplies.peas > 0) stats.hallPeaMinutes++;
  for (const {outcome:o, actorIds, text} of events) {
    if (!o) continue;
    if (o.proposalKey === 'field') {
      if (o.civic === 'proposal') {
        farming.fieldProposals++;
        mark('fieldProposed');
        farming.firstReason ??= world.proposals.find(p => p.key === 'field')?.estimate;
      }
      if (o.civic === 'resolution') farming.fieldVotes.push({at:formatDate(world.minute),status:o.status,
        by:o.by,support:o.support,oppose:o.oppose,abstain:o.abstain,reason:o.reason});
    }
    if (o.job === 'lostPlot') farming.lostPlot++;
    if (o.plot && o.status === 'completed') {
      farming[o.job]++;
      farming.minutes += o.farmMinutes;
      farming.workers[o.workerId] = (farming.workers[o.workerId] ?? 0) + 1;
      mark(o.job);
    }
    if (o.life === 'died' || o.life === 'left')
      stats[o.life === 'died' ? 'deaths' : 'left'].push([formatDate(world.minute, 'short'), actorIds[0], text]);
    if (o.life === 'ill') stats.illnesses++;
    if (o.requestId && ['kept','broken'].includes(o.verb)) stats[o.verb]++;
    if (o.civic === 'proposal' && o.proposalKey === 'workshop:whittle/shed') { stats.raised++; mark('proposal'); }
    if (o.foodReserve) {
      stats.dawns++;
      const ready = o.foodReserve.readyDays;
      stats.minDays = Math.min(stats.minDays, ready);
      stats.reserveSum += ready;
      if (ready < 1) stats.low++;
      stats.missed += o.missedBreakfasts;
      stats.cold += world.coldHearths.length;
      stats.hungry += o.hungryAdults;
    }
    if (o.stockDelta?.fish > 0) stats.fishIn += o.stockDelta.fish;
    if (o.stockDelta?.game > 0) stats.gameIn += o.stockDelta.game;
    if (o.stockDelta?.[root] > 0) stats.rootsIn += o.stockDelta[root];
    stats.rootsEaten += o.commonUsed?.[root] ?? 0;
    stats.rootsSpoiled += o.spoiled?.[root] ?? 0;
    if (o.status === 'completed' && o.job === 'fish') stats.fishingTrips++;
    if (o.status === 'completed' && o.job === 'hunt') stats.huntingTrips++;
    if (o.stockDelta?.peas > 0) stats.harvest += o.stockDelta.peas;
    if (o.stockDelta?.grain > 0) stats.grainIn += o.stockDelta.grain;
    if (o.stockDelta?.apples > 0) stats.applesIn += o.stockDelta.apples;
    if (o.job === 'fetchPeas' && o.stockDelta?.peas < 0) stats.peaDrawn -= o.stockDelta.peas;
    stats.spoiledAtHome += o.larderSpoiled?.peas ?? 0;
    stats.spoiledFish += o.spoiled?.fish ?? 0;
    stats.spoiledPeas += (o.spoiled?.peas ?? 0) + (o.larderSpoiled?.peas ?? 0);
    if (o.status !== 'completed') continue;
    if (o.job === 'cookFish' || o.job === 'cureFish') stats[o.job === 'cookFish' ? 'cookFish' : 'cured']++;
    if (o.job === 'cutWillow' && o.skill) stats.willow++;
    if (o.job !== 'skillWork') continue;
    mark(o.node);
    const batches = o.batches ?? 1;
    stats[o.node] += batches;
    if (o.trigger) stats[o.trigger] += batches;
    if (o.upgraded) stats.sheltered += batches;
    if (batches > 1) stats.multi++;
    adopters.add(o.workerId);
    if (o.node === 'rack') carvers.add(o.workerId);
    else { cooks.add(o.workerId); if (o.workerId !== o.maker) stats.shared += batches; }
  }
  if ((i+1)%DAY === 0) {
    farming.extraFields = Object.keys(world.fields).length - startFields;
    if (farming.extraFields) mark('newField');
  }
  const moot = world.mootHistory?.at(-1);
  if (moot && !seenVotes.has(moot.id)) {
    seenVotes.add(moot.id);
    for (const item of moot.items) if (item.key === 'workshop:whittle/shed') {
      stats.votes++; if (['agreed','rejected'].includes(item.status)) stats[item.status]++;
    }
  }
  if (stats.raised && !first.built && map.places.some(p => p.skillBuilding === 'whittle/shed' && p.stage === 2)) mark('built');
  for (const a of state.actors) {
    stats.adultMinutes++;
    if (a.needs.hunger >= 85) stats.hungryMinutes++;
    const session = a.interestHistory?.sessions.at(-1);
    if (session?.minute === world.minute && session.key === 'whittle') {
      stats.woodPractice++;
      woodworkers.add(identity(a));
    }
    if (session?.minute === world.minute && session.key === food) {
      stats.practice++; mark('practice');
      const id = identity(a), date = Math.floor(world.minute / DAY);
      practised.add(id);
      if (!daysTried.has(id)) daysTried.set(id, date);
      if (daysTried.get(id) !== date) returned.add(id);
      if (progress(a, preserver).earned.has('peas')) qualified.add(id);
    }
    if (a.action.kind !== 'waiting') continue;
    const diagnostics = {}, feasible = availableActions(a, state, diagnostics);
    if (!feasible.size) continue;
    const {menu} = shapeActionMenu(a, state, feasible, diagnostics.ownTrade);
    if (!menu.size) continue;
    let id = standinChoice(a, state, menu, random);
    const outing = act => ['fish', 'hunt'].includes(act.job);
    if (scenario === 'scarce' && outing(menu.get(id)) && scarcity() < 0.5) {
      const other = new Map([...menu].filter(([,act]) => !outing(act)));
      if (other.size) { id = standinChoice(a, state, other, random); stats.refusals++; }
    }
    for (const a of menu.values()) {
      count(offered, actionKey(a));
      if (a.farm) farming.plotOffers++;
      if (a.verb === 'raise' && a.proposalKind === 'field') farming.fieldOffers++;
    }
    if (arm !== 'control' && world.supplies.peas > 0) {
      const hasPeas = choices => [...choices.values()].some(act => actionKey(act) === 'peas');
      let why;
      if (hasPeas(menu)) {
        why = 'offered';
        const chosen = menu.get(id);
        count(stats.peaAlternatives, actionKey(chosen) ?? chosen.job ?? chosen.kind);
      } else if (hasPeas(feasible)) why = 'filtered';
      else skillWorkChoices(a, state, () => { why = 'otherMenu'; }, food + '/peas', reason => { why = reason; });
      count(stats.peaBlocks, why);
    }
    count(chose, actionKey(menu.get(id)));
    assert.ok(startChosen(a, state, id, {id: String(++stats.decisions)}));
  }
  world.haps?.say?.splice(0);
  if ((i + 1) % DAY === 0) report(i + 1 === days * DAY);
}
if (save) writeFileSync(save, JSON.stringify(state), { flag: 'wx' });
