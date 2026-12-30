// Measures how much there is to watch in a village, from a saved state, without a database or a model.
//   node tools/interest.mjs path/to/snapshot.json [--days 5] [--seeds 3] [--mode standin|local] [--on] [--feed out.json] [--print]
// snapshot.json holds { world, actors, map } as the tick reads them. Each seed variant reruns the same
// village with a different roll of the dice. --on turns the happenings switch on; without it the run is
// the baseline. In standin mode residents wait at each real choice, as they do live, and a stand-in fitted
// from recorded live choices (tools/standin-policy.json) answers in place of the Decisions API.
import { readFileSync, writeFileSync } from 'node:fs';
import { availableActions, startChosen, stepVillage } from '../sim.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { salienceOf, PUBLIC } from '../engine/chronicle.mjs';
import { isNight } from '../engine/standing.mjs';
import { bucketOf, categoryOf } from './fit-standin-policy.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args[i + 1]; };
const has = name => args.includes('--' + name);
const DAYS = Number(flag('days', 5)), SEEDS = Number(flag('seeds', 3)), MODE = flag('mode', 'standin');
const policy = JSON.parse(readFileSync(new URL('./standin-policy.json', import.meta.url), 'utf8'));
// Pick rates for kinds of option the live village has never offered. Calibrated against the real
// Decisions API by tools/calibrate-happenings.mjs where that has been run, otherwise a guess.
let fresh = {};
try { fresh = JSON.parse(readFileSync(new URL('./standin-fresh.json', import.meta.url), 'utf8')); } catch { /* none yet */ }

export const mulberry = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

function rateOf(category, bucket, rates) {
  const row = rates.buckets[bucket]?.[category];
  if (row && row[1] >= 12) return row[0] / row[1];
  const all = rates.overall[category];
  if (all && all[1] >= 5) return all[0] / all[1];
  return fresh[category] ?? fresh[category.split(':')[0]] ?? 0.2;
}
// The kind of option an id stands for. A matter is told apart by what it is and what the response is.
// A pastime is told apart by how weary of routine the resident is.
export function offeredCategory(id, needs) {
  if (!id.startsWith('pastime:')) return categoryOf(id);
  const t = needs?.tedium ?? 50;
  return 'pastime:' + (t < 45 ? 'low' : t < 70 ? 'mid' : 'high');
}
export function categoryIn(state, id, actor) {
  if (!id.startsWith('matter:')) return offeredCategory(id, actor?.needs);
  const [, matter, response] = id.split(':');
  return 'matter:' + (state.world.haps?.matters[matter]?.kind ?? '?') + ':' + response.replace(/^to-.*/, 'to');
}

export function standinWeights(actor, state, menu, rates = policy) {
  const ids = [...menu.keys()], bucket = bucketOf(state.world.minute, actor.needs);
  const groups = new Map();
  for (const id of ids) { const c = categoryIn(state, id, actor); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(id); }
  return [...groups].map(([c, list]) => [c, list, Math.max(0.004, rateOf(c, bucket, rates))]);
}

export function standinChoice(actor, state, menu, rand, rates = policy) {
  const weights = standinWeights(actor, state, menu, rates);
  let roll = rand() * weights.reduce((s, w) => s + w[2], 0);
  const [category, list] = weights.find(w => (roll -= w[2]) <= 0) || weights.at(-1);
  if (category === 'work') {
    const scored = list.map(id => { const row = rates.jobs[id.split(':')[1]]; return [id, row ? Math.max(0.02, row[0] / row[1]) : 0.15]; });
    let pick = rand() * scored.reduce((s, w) => s + w[1], 0);
    return (scored.find(w => (pick -= w[1]) <= 0) || scored.at(-1))[0];
  }
  return list[Math.floor(rand() * list.length)];
}

// A sentence with its names and numbers taken out, so the same thing said of two people counts once.
export function shaper(actors) {
  const first = new RegExp('\\b(' + [...new Set(actors.flatMap(a => a.name.split(' ')))].join('|') + ')\\b', 'g');
  return text => text.replace(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g, 'X').replace(first, 'X').replace(/\d+/g, 'N').slice(0, 90);
}

const upkeep = action => {
  if (action.kind === 'rest') return isNightLabel(action) ? 'sleep' : 'rest';
  if (action.kind === 'waiting') return 'waiting';
  return { work: 'work', report: 'work', inspect: 'work', teach: 'work', food: 'food', social: 'visit', leisure: 'leisure',
    meeting: 'civic', ballot: 'civic', civic: 'civic', conversation: 'ask', review: 'ask', compose: 'pastime' }[action.kind] || action.kind;
};
const isNightLabel = action => /^Sleeping/.test(action.label || '');

export function run(snapshot, { variant = 0, days = DAYS, mode = MODE, on = false, set = {} } = {}) {
  const state = structuredClone(snapshot);
  state.world.seed = (state.world.seed + variant * 7919) >>> 0;
  if (on) state.world.happenings = true; else delete state.world.happenings;
  Object.assign(state.world, set);
  const rand = mulberry(977 + variant * 131), shape = shaper(state.actors);
  const start = state.world.minute, feed = [], all = [], share = {}, labels = new Map(), perDay = [];
  const population = state.actors.length;
  let trace = 0, decisions = 0, awake = 0, hunger = 0, samples = 0;
  const happened = {}, voiced = [];
  const startDay = Math.floor(start / 1440);
  const tally = () => {
    for (const actor of state.actors) {
      const k = upkeep(actor.action);
      share[k] = (share[k] || 0) + 1;
      if (k !== 'sleep') { awake++; labels.set(actor.action.label, (labels.get(actor.action.label) || 0) + 1); }
      hunger += actor.needs.hunger; samples++;
    }
  };
  for (let i = 0; i < days * 1440; i++) {
    const events = stepVillage(state, mode === 'standin' ? { minutes: 1, externalActions: true } : { minutes: 1 });
    if (mode === 'standin') for (const actor of state.actors) {
      if (actor.action.kind !== 'waiting') continue;
      const diagnostics = {}, feasible = availableActions(actor, state, diagnostics);
      if (!feasible.size) continue;
      const { menu } = shapeActionMenu(actor, state, feasible, diagnostics.ownTrade);
      const id = standinChoice(actor, state, menu, rand);
      if (startChosen(actor, state, id, { id: String(++trace) })) decisions++;
    }
    tally();
    // What the village would hand to the voice worker (see remarks.mjs), kept for tools/voices-preview.mjs.
    for (const job of state.world.haps?.say?.splice(0) || []) { const who = state.actors.find(a => a.id === job.actorId); if (who) voiced.push({ ...job, day: Math.floor(job.minute / 1440) - startDay, speaker: who.name, role: who.role, traits: who.traits }); }
    for (const e of events) {
      const salience = e.salience ?? salienceOf(e);
      all.push({ minute: e.minute, type: e.type, salience, text: e.text });
      if (e.outcome?.happening) happened[e.outcome.happening] = (happened[e.outcome.happening] || 0) + 1;
      if (salience >= PUBLIC) feed.push({ minute: e.minute, day: Math.floor(e.minute / 1440) - startDay, type: e.type, salience, text: e.text, actorIds: e.actorIds || [], shape: shape(e.text), thread: e.outcome?.thread ?? null, tone: e.outcome?.tone ?? null, kind: e.outcome?.happening ?? (e.outcome?.remark ? 'remark' : null) });
    }
  }
  // Per day: entries, distinct shapes, shapes not seen on any earlier day of the run, residents who appear.
  const seen = new Set(), threads = new Map();
  for (let day = 0; day < days; day++) {
    const today = feed.filter(e => e.day === day), shapes = new Set(today.map(e => e.shape));
    const novel = [...shapes].filter(s => !seen.has(s)).length;
    shapes.forEach(s => seen.add(s));
    const covered = new Set(today.flatMap(e => e.actorIds)).size;
    let continued = 0;
    for (const e of today) if (e.thread != null) { if (threads.has(e.thread) && threads.get(e.thread) < e.minute - 30) continued++; if (!threads.has(e.thread)) threads.set(e.thread, e.minute); }
    perDay.push({ entries: today.length, shapes: shapes.size, novel, covered, continued, sour: today.filter(e => e.tone === 'sour').length });
  }
  const counts = new Map();
  for (const e of feed) counts.set(e.shape, (counts.get(e.shape) || 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1]);
  const mean = key => perDay.reduce((s, d) => s + d[key], 0) / days;
  const total = Object.values(share).reduce((s, n) => s + n, 0);
  const awakeShare = Object.fromEntries(Object.entries(share).filter(([k]) => k !== 'sleep').map(([k, n]) => [k, +(100 * n / awake).toFixed(1)]));
  const beyond = Object.entries(share).filter(([k]) => !['sleep', 'rest', 'work', 'food', 'waiting'].includes(k)).reduce((s, [, n]) => s + n, 0);
  const types = {};
  for (const e of feed) types[e.type] = (types[e.type] || 0) + 1;
  return { variant, on, mode, days, decisionsPerDay: +(decisions / days).toFixed(0),
    entries: +mean('entries').toFixed(1), shapes: +mean('shapes').toFixed(1), novel: +mean('novel').toFixed(1), distinct: counts.size,
    covered: +mean('covered').toFixed(1), continued: +mean('continued').toFixed(1), sour: +mean('sour').toFixed(1),
    topShare: feed.length ? +(100 * top[0][1] / feed.length).toFixed(0) : 0, top: top.slice(0, 6),
    sleepShare: +(100 * (share.sleep || 0) / total).toFixed(1), awakeShare, beyondUpkeep: +(100 * beyond / awake).toFixed(1),
    activityLabels: labels.size, hunger: +(hunger / samples).toFixed(1), population: state.actors.length, left: population - state.actors.length,
    supplies: { bread: state.world.supplies.bread, flour: state.world.supplies.flour, grain: state.world.supplies.grain, firewood: state.world.supplies.firewood, preserved: state.world.supplies.preserved },
    types, happened, voiced, feed, all, state };
}

if (process.argv[1]?.endsWith('interest.mjs')) {
  const snapshot = JSON.parse(readFileSync(args[0], 'utf8'));
  const conditions = has('both') ? [false, true] : [has('on')];
  const out = [];
  for (const on of conditions) {
    const runs = [];
    for (let v = 0; v < SEEDS; v++) runs.push(run(snapshot, { variant: v, on }));
    const avg = key => +(runs.reduce((s, r) => s + r[key], 0) / runs.length).toFixed(1);
    const summary = { on, mode: MODE, days: DAYS, seeds: SEEDS, entries: avg('entries'), shapes: avg('shapes'), novel: avg('novel'), distinct: avg('distinct'),
      covered: avg('covered'), continued: avg('continued'), sour: avg('sour'), topShare: avg('topShare'), beyondUpkeep: avg('beyondUpkeep'), sleepShare: avg('sleepShare'),
      activityLabels: avg('activityLabels'), decisionsPerDay: avg('decisionsPerDay'), hunger: avg('hunger'), left: avg('left') };
    console.log('\n' + (on ? 'HAPPENINGS ON' : 'BASELINE') + '  ' + JSON.stringify(summary));
    console.log('awake time', JSON.stringify(runs[0].awakeShare), 'supplies', JSON.stringify(runs[0].supplies), 'public by type', JSON.stringify(runs[0].types));
    if (on) console.log('happenings (all, public or not):', JSON.stringify(runs[0].happened));
    console.log('commonest:', runs[0].top.map(([s, n]) => n + '× ' + s).join('\n           '));
    if (has('print')) {
      const day = Number(flag('print-day', 1));
      for (const e of runs[0].feed.filter(e => e.day === day)) console.log(String(Math.floor(e.minute % 1440 / 60)).padStart(2, '0') + ':' + String(e.minute % 60).padStart(2, '0') + '  ' + e.text);
    }
    out.push({ summary, runs: runs.map(({ state, all, ...rest }) => rest) });
  }
  if (flag('feed')) writeFileSync(flag('feed'), JSON.stringify(out));
}
