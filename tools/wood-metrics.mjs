// Portable across both sides of the wood change. Observe the action in the
// minute just worked, before the stand-in chooses what to do next.
import assert from 'node:assert/strict';
import { dateOf, villageTime } from '../engine/calendar.mjs';

const day = 1440;
const interest = new Set(['pastime', 'skill', 'skillWork', 'compose', 'song_lead']);
const add = (row, key, n = 1) => { row[key] = (row[key] ?? 0) + n; };
function purpose(a) {
  if (a.job === 'cut') return 'cut';
  if (a.job === 'fetchWood' || a.job === 'deliverWood') return 'carry';
  if (interest.has(a.kind)) return 'interest';
  if (a.kind === 'social' || a.kind === 'leisure') return 'company';
  return a.kind;
}

export function trackFirewood({ world, actors }) {
  const total = {}, winter = {}, byAdult = {};
  let current = {}, month, homes, lastDay, minShared = Infinity, minTotal = Infinity;
  const coldSeason = m => m >= 11 || m <= 3;
  const count = (key, n, m = month) => {
    add(current, key, n);
    add(total, key, n);
    if (coldSeason(m)) add(winter, key, n);
  };
  function observe() {
    const d = Math.floor(world.minute / day);
    if (d !== lastDay || world.minute % day === 360) {
      month = dateOf(world.minute).month;
      lastDay = d;
      homes = [...new Set(actors.map(a => a.home))];
    }
    let home = 0;
    for (const id of homes) {
      const c = world.cottages[id];
      if (c && !c.lodging) home += c.woodpile;
    }
    const shared = world.supplies.wood, all = shared + home;
    assert.ok(Number.isFinite(all) && shared >= 0 && home >= 0);
    current.minShared = Math.min(current.minShared ?? Infinity, shared);
    current.minAll = Math.min(current.minAll ?? Infinity, all);
    if (!shared) count('emptyMinutes', 1);
    if (coldSeason(month)) {
      if (shared < minShared) { minShared = shared; winter.sharedLowAt = villageTime(world.minute); }
      if (all < minTotal) { minTotal = all; winter.lowAt = villageTime(world.minute); }
      winter.minShared = minShared;
      winter.minTotal = minTotal;
      winter.maxShared = Math.max(winter.maxShared ?? 0, shared);
    }
    if (world.minute % day === 360) {
      // Use the same test on old and new saves, independently of the
      // planner. A stocked cottage cannot lend its surplus to the oven.
      const children = Object.values(world.cottages).reduce((n, h) => n + (h.children?.length ?? 0), 0);
      const kitchen = Math.max(1, Math.ceil((actors.length + children) / 4));
      const piles = homes.map(id => {
        const c = world.cottages[id];
        return c && !c.lodging ? c.woodpile : 0;
      });
      let cover = 0;
      for (let d = 1; d * kitchen <= shared; d++) {
        if (d * kitchen + piles.reduce((n, p) => n + Math.max(0, d - p), 0) > shared) break;
        cover = d;
      }
      current.dawn = { date: villageTime(world.minute), shared, home, hearths: homes.length, cover };
      count('weekCovered', Number(cover >= 7));
      count('lessThanThree', Number(cover < 3));
      count('coverAtDawn', cover);
      count('lowHomes', piles.filter((p, i) => world.cottages[homes[i]] && !world.cottages[homes[i]].lodging && p < 2).length);
      count('dawns', 1);
      count('coldHomes', world.coldHearths?.length ?? 0);
      count('coldDawns', Number(Boolean(world.coldHearths?.length)));
      count('sharedAtDawn', shared);
      count('homeAtDawn', home);
      if (dateOf(world.minute).month === 11 && dateOf(world.minute).day === 1) winter.november = current.dawn;
    }
    for (const actor of actors) {
      const action = actor.action, key = purpose(action);
      count(key, 1);
      if (key === 'interest' || key === 'cut' || key === 'carry') {
        const resident = byAdult[actor.id] ??= { cutter: actor.trade === 'cut' };
        add(resident, key);
        if (action.phase === 'working') {
          count(key + 'OnSite', 1);
          add(resident, key + 'OnSite');
          if (key === 'interest') count(action.kind === 'pastime' ? 'hobby' : 'creative', 1);
          if (action.pastime === 'explore') count('exploring', 1);
        }
      }
    }
  }
  function closeDay(events) {
    for (const { minute, outcome: o } of events) {
      if (!o) continue;
      const m = dateOf(minute).month;
      if (o.job === 'cut') {
        if (o.status === 'blocked') {
          count('cutBlocked', 1, m);
          if (o.reason === 'there was too little room in store for wood') count('fullStack', 1, m);
        }
        if (o.status === 'completed') {
          count('loads', 1, m);
          count('gathered', o.stockDelta.wood, m);
        }
      }
      if (o.job === 'fetchWood' || o.job === 'deliverWood') {
        if (o.status === 'blocked') count('carryBlocked', 1, m);
        if (o.status === 'completed') count(o.job === 'deliverWood' ? 'helped' : 'carried', 1, m);
      }
      if (o.verb === 'ask' && (o.terms?.job === 'cut' || o.item === 'wood')) count('requests', 1, m);
      if (o.exploration && o.actionTraceId != null) count('walks', 1, m);
    }
    const result = current;
    current = {};
    return result;
  }
  return { observe, closeDay, summary: () => ({ total, winter, byAdult }) };
}
