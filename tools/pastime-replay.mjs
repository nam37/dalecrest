// Compare fresh decisions with the same starting villages and streams of stand-in choices.
// node tools/pastime-replay.mjs [days] [stream]   (no network, model or database)
import assert from 'node:assert/strict';
import { availableActions, createVillage, startChosen, stepVillage } from '../sim.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { mulberry, standinChoice } from './interest.mjs';

const days = Number(process.argv[2] ?? 14);
const streams = process.argv[3] ? [Number(process.argv[3])] : [977, 4913];
assert.ok(Number.isSafeInteger(days) && days > 0 && streams.every(Number.isSafeInteger));

function replay(seed, stream, interests) {
  const state = createVillage(seed, { happenings: true, interests, songwriting: true, songLeads: true });
  const founders = new Set(state.actors), rand = mulberry(stream), swapped = new Map(), pairs = new Map();
  const totals = { decisions: 0, swaps: 0, eligible: 0, offered: 0, chosen: 0, completed: 0, compared: 0, crafts: 0,
    meals: 0, work: 0, kept: 0, broken: 0, hungry: 0, minutes: 0 };
  function pair(actor, key) {
    const id = actor.id + '/' + key;
    if (!pairs.has(id)) pairs.set(id, { eligible: 0, offered: 0, chosen: 0, completed: 0, days: new Set() });
    return pairs.get(id);
  }
  let trace = 0;
  for (let i = 0; i < days * 1440; i++) {
    const events = stepVillage(state, { minutes: 1, externalActions: true });
    const minute = state.world.minute, day = Math.floor(minute / 1440);
    for (const event of events) {
      if (event.type === 'meal') totals.meals++;
      if (event.type === 'work') totals.work++;
      if (event.outcome?.requestId && ['kept', 'broken'].includes(event.outcome.verb)) totals[event.outcome.verb]++;
    }
    for (const a of state.actors) {
      totals.minutes++;
      if (a.needs.hunger >= 70) totals.hungry++;
      const session = a.interestHistory?.sessions.at(-1);
      if (founders.has(a) && session?.minute === minute) {
        const p = pair(a, session.key);
        p.days.add(day);
        p.completed++;
        totals.completed++;
        if (session.compared) totals.compared++;
        if (session.finished) totals.crafts++;
      }
      if (a.action.kind !== 'waiting') continue;
      const diagnostics = {}, feasible = availableActions(a, state, diagnostics);
      if (!feasible.size) continue;
      const { menu } = shapeActionMenu(a, state, feasible, diagnostics.ownTrade);
      const id = standinChoice(a, state, menu, rand);
      const shown = [...menu.values()].filter(b => b.kind === 'pastime').map(b => b.pastime);
      assert.ok(shown.length <= 2);
      assert.ok(startChosen(a, state, id, { id: String(++trace) }));
      if (!shown.length) continue;
      const d = a.interestHistory.decisions.at(-1);
      assert.deepEqual(d.shown, shown);
      if (d.swapped) {
        assert.notEqual(swapped.get(a), day);
        swapped.set(a, day);
        for (const key of d.eligible.slice(0, 2)) if (a.pastimes?.work[key]) assert.ok(shown.includes(key));
      }
      if (!founders.has(a)) continue;
      totals.decisions++;
      if (d.swapped) totals.swaps++;
      for (const key of d.eligible) { totals.eligible++; pair(a, key).eligible++; }
      for (const key of shown) { totals.offered++; pair(a, key).offered++; }
      if (d.picked) { totals.chosen++; pair(a, d.picked).chosen++; }
    }
  }
  const rows = [...pairs.values()];
  totals.tried = rows.filter(p => p.completed).length;
  totals.repeated = rows.filter(p => p.completed >= 2).length;
  totals.returned = rows.filter(p => p.days.size >= 2).length;
  return { seed, stream, interests, totals, pairs: Object.fromEntries([...pairs].map(([id, p]) => [id, { ...p, days: p.days.size }])) };
}

for (const stream of streams) for (const seed of [26111, 26112, 26113]) {
  for (const interests of [false, true]) console.log(JSON.stringify(replay(seed, stream, interests)));
}
