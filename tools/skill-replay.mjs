// Same saved village and decision stream on each side, no network or database.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { availableActions, createVillage, startChosen, stepVillage } from '../sim.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { pastimesFor } from '../engine/skills.mjs';
import { mulberry, standinChoice } from './interest.mjs';

const [file, duration = '30', stream = '977'] = process.argv.slice(2);
const days = Number(duration);
assert.ok(Number.isSafeInteger(days) && days > 0 && Number.isSafeInteger(Number(stream)));
const snapshot = file && file !== '-' ? JSON.parse(readFileSync(file, 'utf8')) : createVillage(26111);
for (const skillsEnabled of [false, true]) {
  const state = structuredClone(snapshot), rand = mulberry(Number(stream));
  Object.assign(state.world, { happenings: true, interests: true, skillsEnabled });
  const byPastime = pastimesFor(state.world);
  const totals = { decisions: 0, practice: 0, returned: 0, offered: 0, started: 0, completed: 0, attended: 0,
    guests: 0, requests: 0, missedBreakfasts: 0, hungryDawns: 0, kept: 0, broken: 0, exits: 0 };
  const practice = new Map();
  for (let i = 0; i < days * 1440; i++) {
    for (const { outcome: o } of stepVillage(state, { minutes: 1, externalActions: true })) {
      if (!o) continue;
      if (o.happening === 'performance') {
        if (o.guests != null) totals.completed++;
        if (o.guests) totals.attended++;
        if (o.reply === 'join') totals.guests++;
        if (o.reply === 'ask') totals.requests++;
      }
      if (o.requestId && ['kept', 'broken'].includes(o.verb)) totals[o.verb]++;
      if (['left', 'died'].includes(o.life)) totals.exits++;
      totals.missedBreakfasts += o.missedBreakfasts ?? 0;
      totals.hungryDawns += o.hungryAdults ?? 0;
    }
    for (const a of state.actors) {
      const session = a.interestHistory?.sessions.at(-1);
      if (session?.minute === state.world.minute && byPastime.has(session.key)) {
        const key = [a.id, a.arrived, session.key].join(':');
        if (!practice.has(key)) practice.set(key, new Set());
        practice.get(key).add(Math.floor(session.minute / 1440));
        totals.practice++;
      }
      if (a.action.kind !== 'waiting') continue;
      const d = {}, feasible = availableActions(a, state, d);
      if (!feasible.size) continue;
      const { menu } = shapeActionMenu(a, state, feasible, d.ownTrade);
      totals.offered += [...menu.values()].filter(a => a.kind === 'skill').length;
      const id = standinChoice(a, state, menu, rand);
      if (menu.get(id).kind === 'skill') totals.started++;
      assert.ok(startChosen(a, state, id, { id: String(++totals.decisions) }));
    }
    state.world.haps?.say?.splice(0);
  }
  totals.returned = [...practice.values()].filter(days => days.size > 1).length;
  const average = key => Math.round(state.actors.reduce((n, a) => n + a[key], 0) / state.actors.length);
  console.log(JSON.stringify({ days, stream, skillsEnabled, ...totals, stamina: average('stamina'), morale: average('morale') }));
}
