import test from 'node:test';
import assert from 'node:assert/strict';
import { dist, segDist } from './engine/geom.mjs';
import { nearestOnRoads, place, route } from './engine/roads.mjs';
import { riverEast } from './engine/terrain.mjs';
import { addWildPatches, finishWildForage, knownWildPatch, noticeWoodLanePatch, offerWildForage, wildAvailable, wildForageJob } from './engine/wild-forage.mjs';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from './sim.mjs';
import { actionBody } from './decisions.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { wildPatchPlants } from './public/parish.js';
import { batchTotal } from './engine/fresh-food.mjs';
import { commodityStatus } from './admin-commodities.mjs';

const DAY = 1440;
const near = 'wood-lane-juniper', far = 'east-bank-juniper';

test('wild food deliveries survive a save and distinguish larder transfers, meals, seasoning and expiry', () => {
  let state = createVillage();
  state.world.minute = 31 * DAY + 720;
  state.world.capacity.bilberries = 7;
  const activate = (actor, target, action) => {
    const [x, y] = place(state.map, target).at;
    actor.position = { x, y };
    actor.action = { kind: 'work', target, label: 'Test shift', phase: 'working', remaining: 1, ...action };
  };
  const advance = minutes => stepVillage(state, { minutes, externalActions: true });
  const outings = [[near, 'juniper'], ['fell-bilberries', 'bilberries'], ['coppice-hazels', 'hazelnuts']];
  for (const [i, [site]] of outings.entries()) {
    const actor = state.actors[i];
    if (i) state.world.cottages[actor.home].basket = { uses: 2 };
    activate(actor, site, { job: wildForageJob });
  }
  advance(1);
  for (const [i, [, crop]] of outings.entries()) {
    assert.equal(state.world.supplies[crop], 0);
    assert.equal(state.actors[i].action.carrying[crop], i ? 2 : 1);
  }

  state = JSON.parse(JSON.stringify(state));
  const { world, actors: [cook, forager, guest] } = state;
  const delivered = advance(60);
  assert.equal(world.capacity.bilberries, 7);
  for (const [i, [, crop]] of outings.entries()) {
    const delivery = delivered.filter(event => event.outcome?.stockDelta?.[crop] > 0);
    assert.equal(delivery.length, 1);
    assert.equal(delivery[0].outcome.delivery.site, 'hall');
    assert.equal(world.supplies[crop], i ? 2 : 1);
  }
  const berries = world.freshFood.bilberries[0], nuts = world.freshFood.hazelnuts[0];
  assert.equal(berries.expires - delivered.find(e => e.outcome?.stockDelta?.bilberries).minute, 2 * DAY);
  assert.equal(nuts.expires - delivered.find(e => e.outcome?.stockDelta?.hazelnuts).minute, 120 * DAY);

  world.supplies.meat = 2;
  activate(cook, 'hall', { job: 'cookMeat' });
  activate(forager, 'hall', { job: 'fetchBilberries' });
  guest.needs.hunger = 50;
  activate(guest, 'hall', { kind: 'food', meal: 'hazelnuts' });
  const used = advance(1);
  assert.equal(used.find(e => e.outcome?.job === 'cookMeat').outcome.stockDelta.juniper, -1);
  assert.equal(world.supplies.juniper, 0);
  assert.equal(used.find(e => e.outcome?.job === 'fetchBilberries').outcome.stockDelta.bilberries, -2);
  assert.equal(world.supplies.bilberries, 0);
  const larder = world.cottages[forager.home].produce.bilberries;
  assert.equal(batchTotal(larder), 2);
  assert.equal(larder[0].expires, berries.expires);
  assert.equal(used.find(e => e.outcome?.meal?.food === 'hazelnuts').outcome.meal.wildStorage, 'hall');

  forager.needs.hunger = 60;
  activate(forager, forager.home, { kind: 'food', meal: 'bilberries', mealAtHome: true });
  const meal = advance(1).find(e => e.outcome?.meal?.food === 'bilberries').outcome.meal;
  assert.equal(meal.wildStorage, 'larder');
  assert.equal(meal.hungerRelieved, 22);
  assert.equal(batchTotal(larder), 1);
  world.minute = berries.expires - 1;
  assert.deepEqual(advance(1).find(e => e.outcome?.larderSpoiled).outcome.larderSpoiled, { bilberries: 1 });
  assert.equal(world.cottages[forager.home].produce, undefined);
  world.minute = nuts.expires - 1;
  assert.deepEqual(advance(1).find(e => e.outcome?.spoiled?.hazelnuts).outcome.spoiled, { hazelnuts: 1 });
  assert.equal(world.supplies.hazelnuts, 0);
  assert.deepEqual(commodityStatus(world).stocks.find(stock => stock.id === 'bilberries'),
    { id: 'bilberries', name: 'Bilberries', unit: 'handfuls', storage: 'hall', amount: 0, capacity: 7, larders: 0 });
});

test('patches use the bridge and a clear woodland approach without altering the road or trees', () => {
  const { map } = createVillage();
  const saved = structuredClone(map);
  delete saved.wildPatchVersion;
  saved.places = saved.places.filter(p => p.kind !== 'wildPatch');
  addWildPatches(saved);
  const sites = map.places.filter(p => p.kind === 'wildPatch');
  assert.equal(sites.length, 5);
  assert.deepEqual(saved.places.filter(p => p.kind === 'wildPatch'), sites);
  assert.deepEqual(saved.trees, map.trees);
  assert.deepEqual(saved.edges, map.edges);
  for (const site of sites) {
    const anchor = map.nodes[site.node];
    assert.ok(dist(anchor, site.at) > 2);
    assert.ok(map.trees.every(tree => segDist(tree, anchor, site.at).d >= 0.36));
    if (site.crop === 'hazelnuts') assert.ok(map.trees.some(tree => dist(tree, site.at) < 5));
    if (site.id === near || site.id === 'coppice-hazels') continue;
    const journey = route(map, place(map, 'green').at, site.id).pts;
    assert.deepEqual(journey.slice(-2), [anchor, site.at]);
    assert.ok(map.edges.some(([a, b, kind]) => kind === 'bridge' && [a, b].every(node => journey.some(point => dist(point, map.nodes[node]) < 0.05))));
  }
});

test('the shared crop can be picked bare, then grows back, and berries and nuts have different seasons', () => {
  const state = createVillage(), { map, world, actors } = state;
  const juniper = place(map, near), berries = place(map, 'fell-bilberries'), nuts = place(map, 'coppice-hazels');
  world.minute = 120 * DAY + 720;
  assert.equal(wildAvailable(world, berries), 0);
  assert.equal(wildAvailable(world, nuts), 0);
  assert.equal(wildAvailable(world, juniper), 2);
  for (const [index, actor] of actors.slice(0, 3).entries()) {
    actor.action.target = near;
    const result = finishWildForage(actor, state, () => {});
    assert.deepEqual(result.makes, index < 2 ? { juniper: 1 } : {});
  }
  assert.equal(wildAvailable(world, juniper), 0);
  assert.equal(world.supplies.juniper, 0, 'picked goods are credited on delivery');
  const restored = JSON.parse(JSON.stringify(world));
  restored.minute += 2 * DAY;
  assert.equal(wildAvailable(restored, juniper), 0);
  restored.minute += DAY;
  assert.equal(wildAvailable(restored, juniper), 1);

  world.minute = 720;
  assert.equal(wildAvailable(world, berries), 3);
  assert.equal(wildAvailable(world, nuts), 0);
  world.minute += 65 * DAY;
  assert.equal(wildAvailable(world, berries), 0);
  assert.equal(wildAvailable(world, nuts), 3);
});

test('a saved Wood Lane patch moves away from the chopping ground and keeps its crop and identity', () => {
  const state = JSON.parse(JSON.stringify(createVillage())), { map, world, actors: [forager] } = state;
  const clearing = place(map, 'wood'), juniper = place(map, near), distant = { ...place(map, far) };
  map.wildPatchVersion = 1;
  juniper.at = [clearing.at[0] + 0.5, clearing.at[1]];
  [juniper.x, juniper.y] = juniper.at;
  juniper.node = clearing.node;
  world.wildPatches = { [near]: { minute: world.minute, left: 1 } };
  forager.action = { kind: 'work', job: wildForageJob, phase: 'working', target: near, remaining: 8, path: [juniper.at] };

  stepVillage(state, { minutes: 0 });

  assert.equal(place(map, near).id, near);
  assert.ok(dist(juniper.at, clearing.at) >= 8);
  assert.equal(wildAvailable(world, juniper), 1);
  assert.deepEqual(place(map, far), distant);
  assert.equal(forager.action.phase, 'travelling');
  assert.equal(forager.action.path, undefined);
  assert.equal(forager.action.remaining, 8);
  const plants = wildPatchPlants(juniper, map);
  assert.deepEqual(plants, wildPatchPlants(juniper, JSON.parse(JSON.stringify(map))));
  assert.ok(plants.length >= 4);
  assert.ok(plants.every(plant => nearestOnRoads(map, [plant.x, plant.y]).d >= 0.64 + plant.spread));
  assert.equal(new Set(plants.map(plant => plant.spread)).size, plants.length);
});

test('a first local find leads to the far bank, and goods must walk back to the hall', () => {
  const state = createVillage(), { map, world, actors } = state;
  const oswin = actors.find(a => a.id === 'oswin'), clearing = place(map, near);
  const [x, y] = map.nodes[clearing.node];
  world.minute = 720;
  oswin.position = { x, y };
  oswin.needs = { hunger: 0, fatigue: 0, loneliness: 0, cold: 0 };
  assert.equal(knownWildPatch(oswin, near), undefined);
  noticeWoodLanePatch(oswin, state, () => {});
  assert.equal(knownWildPatch(oswin, near).ripe, true);
  assert.equal(knownWildPatch(oswin, far), undefined);

  const [ax, ay] = place(map, 'green').at;
  oswin.position = { x: ax, y: ay };
  oswin.action = { kind: 'waiting', phase: 'waiting', target: 'green', since: world.minute, remaining: 0 };
  const exposed = [...availableActions(oswin, state)].filter(([, a]) => a.job === wildForageJob);
  assert.equal(exposed.length, 1);
  assert.equal(exposed[0][1].target, far);
  assert.ok(startChosen(oswin, state, exposed[0][0], { id: 'wild-outing' }));
  let sawEast = false, sawBasket = false;
  const events = stepVillage(state, { minutes: 130, externalActions: true, observe: () => {
    const { x, y } = oswin.position;
    if (x > riverEast(map.terrain, y) + map.terrain.riverWidth / 2) sawEast = true;
    if (!oswin.action.carrying?.juniper) return;
    sawBasket = true;
    assert.equal(world.supplies.juniper, 0);
  } });
  assert.ok(sawEast && sawBasket);
  assert.equal(world.supplies.juniper, 1);
  assert.ok(events.some(e => e.outcome?.job === wildForageJob && e.outcome.site === far && e.outcome.stockDelta.juniper === 1));
  assert.equal(knownWildPatch(oswin, far).observerId, oswin.id);
  const offered = [];
  offerWildForage(oswin, state, (...args) => offered.push(args), { rain: 0, snow: 0 }, 0);
  assert.equal(offered.length, 0, 'a resident takes time between outings');
});

test('a curious resident sees a seasonal lead ahead of juniper and can discover and harvest it', () => {
  const state = createVillage(), { map, world, actors } = state;
  const scout = actors.find(actor => actor.id === 'robin');
  world.minute = 31 * DAY + 720;
  const [x, y] = place(map, near).at;
  scout.position = { x, y };
  noticeWoodLanePatch(scout, state, () => {});
  const green = place(map, 'green');
  scout.position = { x: green.x, y: green.y };
  scout.action = { kind: 'waiting', phase: 'waiting', target: 'green', since: world.minute, remaining: 0 };
  scout.needs = { hunger: 0, fatigue: 0, loneliness: 0, cold: 0 };

  assert.ok(knownWildPatch(scout, near));
  const { menu, audit } = shapeActionMenu(scout, state, availableActions(scout, state));
  const outings = [...menu].filter(([, action]) => action.job === wildForageJob);
  assert.equal(outings.length, 1);
  const [[id, outing]] = outings;
  const patch = place(map, outing.target);
  assert.ok(['bilberries', 'hazelnuts'].includes(patch.crop));
  assert.equal(audit.protected[id], 'foraging_outing');
  assert.equal(knownWildPatch(scout, patch.id), undefined);
  const request = JSON.parse(actionBody(scout, world, menu, locationsOf(map, actors)));
  assert.deepEqual(request.input[0].content[0].data.preferredActivity, {
    choice: id, reason: 'It is the season for ' + patch.crop + '. I would like to see whether I can find a ripe patch.',
  });
  assert.match(request.questions[0].instructions, /Favor the preferred activity/);
  assert.ok(startChosen(scout, state, id, { id: 'seasonal-outing' }));
  const events = stepVillage(state, { minutes: 150, externalActions: true });
  assert.ok(events.some(event => event.outcome?.discoveredForage === patch.id));
  assert.ok(events.some(event => event.outcome?.stockDelta?.[patch.crop] === 1));
  assert.equal(knownWildPatch(scout, patch.id).observerId, scout.id);
});

test('a neighbor hears a sourced discovery in person through the existing conversation path', () => {
  const state = createVillage(), { map, world, actors } = state;
  const oswin = actors.find(a => a.id === 'oswin'), agnes = actors.find(a => a.id === 'agnes');
  const clearing = place(map, near), [x, y] = map.nodes[clearing.node];
  world.minute = 720;
  oswin.position = { x, y };
  noticeWoodLanePatch(oswin, state, () => {});
  const [gx, gy] = place(map, 'green').at;
  for (const actor of [oswin, agnes]) {
    actor.position = { x: gx, y: gy };
    actor.action = { kind: 'waiting', phase: 'waiting', target: 'green', since: world.minute, remaining: 0 };
    actor.needs = { hunger: 0, fatigue: 0, loneliness: 0, cold: 0 };
  }
  assert.equal(knownWildPatch(agnes, near), undefined);
  const tell = [...availableActions(oswin, state)].find(([, a]) => a.verb === 'share' && a.fact?.patch === near && a.friendId === agnes.id);
  assert.ok(tell);
  assert.ok(startChosen(oswin, state, tell[0], { id: 'tell-about-juniper' }));
  stepVillage(state, { minutes: 2, externalActions: true });
  assert.equal(knownWildPatch(agnes, near).observerId, oswin.id);
  assert.equal(agnes.observations?.wildPatches?.[near], undefined);
  assert.ok([...availableActions(agnes, state).values()].some(a => a.job === wildForageJob && a.target === far));
});
