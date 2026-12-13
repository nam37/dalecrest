import test from 'node:test';
import assert from 'node:assert/strict';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { addStock, cottageBatches } from './engine/fresh-food.mjs';
import { place } from './engine/roads.mjs';
import { craftRequest, lightHall, passJug } from './engine/crafts.mjs';
import { craftCommodities, craftJobs } from './engine/commodities.mjs';
import { normalizeVillageWork } from './engine/village-work.mjs';
import { waitTurn } from './engine/workday.mjs';

const DAY = 1440;
const advance = (s, minutes = 1) => stepVillage(s, { minutes, externalActions: true });
const who = (s, id) => s.actors.find(a => a.id === id);
const actions = (s, a) => [...availableActions(a, s).values()];
const offers = (s, a, job) => actions(s, a).some(action => action.job === job);

function wait(s, a, id = 'green') {
  const [x, y] = place(s.map, id).at;
  a.position = { x, y };
  a.needs = { hunger: 0, fatigue: 0, loneliness: 30, cold: 0 };
  a.action = { kind: 'waiting', phase: 'waiting', target: id, since: s.world.minute, remaining: 0 };
}
function village(day = 0) {
  const s = createVillage();
  s.world.minute = day * DAY + 540;
  for (const a of s.actors) wait(s, a);
  return s;
}
function select(s, a, match) {
  const entry = [...availableActions(a, s)].find(([, v]) => typeof match === 'string' ? v.job === match : match(v));
  assert.ok(entry, a.name + ' should be able to choose ' + match + ' at ' + s.world.minute);
  assert.ok(startChosen(a, s, entry[0], { id: entry[0] }));
}
function commission(s, a, maker, item) {
  wait(s, a);
  wait(s, maker);
  select(s, a, v => v.verb === 'ask' && v.item === item);
  advance(s, 2);
  const order = Object.values(s.world.helpRequests).find(r => r.item === item);
  assert.equal(order?.status, 'asked');
  assert.equal(order.helperId, maker.id);
  assert.equal(offers(s, maker, order.job), false);
  select(s, maker, v => v.verb === 'accept' && v.requestId === order.id);
  advance(s, 2);
  assert.equal(order.status, 'accepted');
  select(s, maker, order.job);
  return order;
}
function untilParcel(s, maker) {
  const events = [];
  for (let i = 0; i < 180 && !maker.action.parcel; i++) events.push(...advance(s));
  assert.ok(maker.action.parcel);
  assert.equal(maker.action.phase, 'travelling');
  return events.find(e => e.outcome?.status === 'produced')?.outcome;
}

test('old villages acquire empty, capped craft stores with no invented harvest or orders', () => {
  const s = village();
  for (const item in craftCommodities) {
    delete s.world.capacity[item];
    delete s.world.supplies[item];
  }
  normalizeVillageWork(s);
  for (const [id, item] of Object.entries(craftCommodities)) {
    assert.equal(s.world.capacity[id], item.capacity);
    assert.equal(s.world.supplies[id], 0);
  }
  assert.equal(s.world.crafts, undefined);
  s.world.supplies.yarn = 1;
  normalizeVillageWork(s);
  assert.equal(s.world.supplies.yarn, 1);
  assert.equal(craftRequest(who(s, 'agnes'), s), undefined);
});

test('a spring shearing follows the grown flock through the hall, two spinnings and a named doorstep delivery', () => {
  const s = village(288), { world: w } = s;
  const shepherd = who(s, 'oswin'), weaver = who(s, 'edith'), customer = who(s, 'robin');
  const flock = w.smallholding.flock;
  flock.lambs = 2;
  select(s, shepherd, 'shearSheep');
  const shearing = advance(s, 135);
  assert.equal(w.supplies.fleece, 5);
  assert.equal(flock.ewes + flock.rams + flock.spare + flock.lambs, 7);
  assert.equal(offers(s, shepherd, 'shearSheep'), false);
  assert.equal(shearing.find(e => e.outcome?.craft === 'shearSheep')?.outcome.delivery.site, 'hall');
  for (let i = 0; i < 2; i++) {
    wait(s, weaver);
    select(s, weaver, 'spinWool');
    const spun = advance(s, 92).filter(e => e.outcome?.job === 'spinWool');
    assert.deepEqual(spun.map(e => e.outcome.stockDelta), [{ fleece: -1 }, { yarn: 1 }]);
  }
  assert.equal(w.supplies.fleece, 3);
  assert.equal(w.supplies.yarn, 2);
  w.coldHearths = [customer.home];
  const order = commission(s, customer, weaver, 'blanket');
  assert.equal(craftRequest(who(s, 'alice'), s, 'blanket'), undefined);
  assert.deepEqual(untilParcel(s, weaver).stockDelta, { yarn: -2 });
  assert.equal(w.supplies.yarn, 0);
  assert.equal(w.cottages[customer.home].blanket, undefined);
  assert.equal(order.status, 'accepted');
  const saved = JSON.parse(JSON.stringify(s));
  const events = advance(saved, 40);
  const blanket = saved.world.cottages[customer.home].blanket;
  assert.equal(blanket.orderId, order.id);
  assert.equal(blanket.name, weaver.name);
  assert.deepEqual(blanket.from.map(b => [b.name, b.from[0].name]), [[weaver.name, shepherd.name], [weaver.name, shepherd.name]]);
  assert.equal(who(saved, customer.id).helpBook[order.id].status, 'kept');
  assert.equal(saved.world.helpRequests[order.id], undefined);
  assert.equal(events.filter(e => e.outcome?.verb === 'kept' && e.outcome.requestId === order.id).length, 1);
  assert.deepEqual(events.find(e => e.outcome?.delivery?.item === 'blanket').outcome.stockDelta, {});
  assert.deepEqual(advance(s, 40), events);
});

test('a blanket eases the cold only during rest at home and never lights a hearth', () => {
  const s = village(143), a = who(s, 'robin'), b = who(s, 'alice');
  s.world.minute = 143 * DAY + 60;
  s.world.coldHearths = [a.home, b.home];
  s.world.cottages[a.home].blanket = { name: 'Edith Vale' };
  for (const p of [a, b]) {
    wait(s, p, p.home);
    p.action = { kind: 'rest', phase: 'working', target: p.home, remaining: 120, label: 'Sleeping' };
    p.needs.cold = 65;
    p.needs.fatigue = 70;
    s.world.cottages[p.home].floorDue = s.world.minute + DAY;
  }
  advance(s, 20);
  assert.ok(a.needs.cold < b.needs.cold);
  assert.ok(a.needs.fatigue < b.needs.fatigue);
  assert.ok(s.world.coldHearths.includes(a.home));
});

test('hives must mature, yield once per summer and supply real feast bread and a single evening light', () => {
  const s = village(), { world: w } = s, gardener = who(s, 'agnes'), baker = who(s, 'mabel');
  const wood = w.supplies.wood;
  select(s, gardener, 'setHives');
  advance(s, 110);
  assert.equal(w.supplies.wood, wood - 1);
  assert.equal(w.crafts.hives.count, 2);
  assert.ok(!offers(s, gardener, 'gatherHoney'));
  w.minute = 343 * DAY + 540;
  wait(s, gardener);
  select(s, gardener, 'gatherHoney');
  advance(s, 100);
  assert.equal(w.supplies.honey, 3);
  assert.equal(w.supplies.wax, 2);
  assert.ok(!offers(s, gardener, 'gatherHoney'));
  select(s, gardener, 'dipCandles');
  advance(s, 100);
  assert.equal(w.supplies.wax, 1);
  assert.equal(w.supplies.candles, 4);
  w.minute = 343 * DAY + 1320;
  const hall = place(s.map, 'hall'), events = [], emit = (...args) => events.push(args);
  for (const a of [gardener, baker]) {
    wait(s, a, 'hall');
    a.action = { kind: 'leisure', phase: 'travelling', target: 'hall', remaining: 40 };
  }
  gardener.action.phase = 'working';
  lightHall(s, hall, emit);
  assert.equal(w.supplies.candles, 4);
  baker.action.phase = 'working';
  lightHall(s, hall, emit);
  lightHall(s, hall, emit);
  assert.equal(w.supplies.candles, 3);
  assert.equal(events.length, 1);
  assert.equal(w.crafts.candle.from[0].from[0].name, gardener.name);
  w.minute = 423 * DAY + 600;
  for (const a of s.actors) wait(s, a, 'oven');
  for (let i = 0; i < 2; i++) {
    baker.action = { kind: 'work', job: 'bake', target: 'oven', phase: 'working', remaining: 1, label: 'Baking' };
    advance(s, 40);
    assert.equal(w.supplies.honey, 2);
  }
  assert.equal(w.crafts.bake.feast, 'Michaelmas');
  assert.equal(w.crafts.bake.name, baker.name);
  assert.equal(w.crafts.bake.from[0].name, gardener.name);
});

test('river clay becomes a larder jar, extends only newly stored produce and wears out', () => {
  const s = village(), w = s.world, maker = who(s, 'mabel'), customer = who(s, 'robin');
  const cottage = w.cottages[customer.home];
  cottage.lastLarderFill = w.minute - 1;
  select(s, maker, 'digClay');
  advance(s, 80);
  assert.equal(w.supplies.clay, 2);
  const order = commission(s, customer, maker, 'jar');
  const made = untilParcel(s, maker);
  assert.deepEqual(made.stockDelta, { clay: -1, wood: -1 });
  assert.equal(cottage.jar, undefined);
  advance(s, 50);
  assert.equal(cottage.jar.orderId, order.id);
  assert.equal(cottage.jar.from[0].id, maker.id);
  cottage.jar.uses = 1;
  addStock(w, 'apples', 3, { produce: 1 });
  const expiry = w.freshFood.apples[0].expires;
  wait(s, customer);
  select(s, customer, 'fetchApples');
  advance(s, 45);
  assert.equal(cottageBatches(cottage, 'apples')[0].expires, expiry + DAY);
  assert.equal(w.freshFood.apples[0].expires, expiry);
  assert.equal(cottage.jar.uses, 0);
  assert.equal(craftRequest(customer, s, 'jar'), undefined);
  w.minute += 5 * DAY;
  assert.equal(craftRequest(customer, s, 'jar')?.maker, maker);
});

test('a closed order on the road cannot put a jar in a different home or claim the promise twice', () => {
  const s = village(), w = s.world, maker = who(s, 'mabel'), customer = who(s, 'robin');
  w.cottages[customer.home].lastLarderFill = w.minute;
  w.supplies.clay = 1;
  const order = commission(s, customer, maker, 'jar');
  untilParcel(s, maker);
  delete w.helpRequests[order.id];
  const events = advance(s, 45);
  assert.equal(w.cottages[customer.home].jar, undefined);
  assert.ok(events.some(e => e.outcome?.status === 'blocked' && e.outcome?.job === 'fireJar'));
  assert.equal(events.some(e => e.outcome?.verb === 'kept'), false);
  assert.equal(w.supplies.clay, 0);
});

test('the keeper can order a serving jug and actual company wears it at most once a day', () => {
  const s = village(), w = s.world, keeper = who(s, 'robin'), maker = who(s, 'mabel');
  const pub = place(s.map, 'green');
  pub.kind = 'alehouse';
  pub.name = 'The Barley Mow';
  w.alehouseTrial = { keeper: keeper.id, site: pub.id, evenings: [{ status: 'held', openedAt: 10 }], nextAt: null };
  w.supplies.clay = 1;
  const order = commission(s, keeper, maker, 'jug');
  advance(s, 120);
  assert.equal(w.crafts.jug.orderId, order.id);
  const uses = w.crafts.jug.uses;
  passJug(s, pub.id, keeper, maker, () => {});
  passJug(s, pub.id, maker, keeper, () => {});
  assert.equal(w.crafts.jug.uses, uses - 1);
  assert.equal(craftRequest(keeper, s, 'jug'), undefined);
  w.minute += 6 * DAY;
  w.crafts.jug.uses = 1;
  passJug(s, pub.id, maker, keeper, () => {});
  assert.equal(w.crafts.jug.uses, 0);
  assert.equal(craftRequest(keeper, s, 'jug'), undefined);
  w.supplies.clay = 1;
  assert.equal(craftRequest(keeper, s, 'jug')?.maker, maker);
});

test('pottery shares the oven queue with bread and never consumes scarce fuel or a second batch', () => {
  const s = village(), m = who(s, 'mabel'), a = who(s, 'robin');
  s.world.cottages[a.home].lastLarderFill = s.world.minute;
  Object.assign(s.world.supplies, { wood: 6, clay: 2 });
  assert.equal(craftRequest(a, s, 'jar')?.maker, m, 'a hidden shortage cannot inform the customer');
  a.observations = { ovenStores: { minute: s.world.minute, site: 'oven', wood: 6 } };
  assert.equal(craftRequest(a, s, 'jar'), undefined);
  a.reports = { oven: { fromId: m.id, fact: { id: 'oven-mabel-541', topic: 'oven', observerId: m.id, minute: s.world.minute + 1, site: 'oven', wood: 8 } } };
  s.world.minute++;
  assert.equal(craftRequest(a, s, 'jar')?.maker, m, 'a newer account takes precedence');
  const baking = { action: { kind: 'work', job: 'bake', phase: 'working', target: 'oven', remaining: 3 } };
  m.action = { kind: 'work', job: 'fireJar', phase: 'working', target: 'oven', remaining: craftJobs.fireJar.duration };
  assert.equal(waitTurn(m, [baking, m], s.world.minute), true);
  baking.action.carrying = { bread: 4 };
  assert.equal(waitTurn(m, [baking, m], s.world.minute + 1), false);
  m.action.remaining = 1;
  advance(s);
  assert.equal(s.world.supplies.wood, 6);
  assert.equal(s.world.supplies.clay, 2);
});
