// Asks the real Decisions API what residents do when happenings are on the menu, so the stand-in in
// tools/interest.mjs answers as the live model would. It replays a saved village with happenings on,
// and at a sample of the choices where a matter or a pastime is offered it sends the request the live
// server would send. The model's probabilities per kind of option are averaged into tools/standin-fresh.json.
//   node --env-file=.env tools/calibrate-happenings.mjs path/to/snapshot.json [--calls 80] [--days 4] [--seed 0] [--new]
// --begin dispute,mystery starts those incidents each morning at seven, to meet kinds that seldom come up.
// --new asks only about kinds of option that standin-fresh.json has no rate for yet, and leaves the rest as they were.
// Needs OPENAI_KEY (or OPENAI_API_KEY). Spends about 1,700 tokens a call. Nothing is written to a village.
import { readFileSync, writeFileSync } from 'node:fs';
import { availableActions, locationsOf, startChosen, stepVillage } from '../sim.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { actionBody, sendDecision } from '../decisions.mjs';
import { weatherAt } from '../engine/seasons.mjs';
import { standinChoice, categoryIn } from './interest.mjs';
import { beginIncident } from '../engine/incidents.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args[i + 1]; };
const key = process.env.OPENAI_KEY || process.env.OPENAI_API_KEY;
if (!key) throw new Error('Set OPENAI_KEY.');
const CALLS = Number(flag('calls', 80)), DAYS = Number(flag('days', 4)), variant = Number(flag('seed', 0));
const state = JSON.parse(readFileSync(args[0], 'utf8'));
state.world.seed = (state.world.seed + variant * 7919) >>> 0;
state.world.happenings = true;
// This calibration needs menu probabilities, which structured replies do not
// supply. Keep the five drives, but use the classifier in this offline copy.
if (state.world.mindRebuild === 'turns') {
  console.error('Calibrating the drives menu. Use tools/codex-run.mjs for structured resident turns.');
  state.world.mindRebuild = 'drives';
}
let seed = 4242 + variant;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const rates = {}, examples = [];
// Kinds an earlier run met keep the rate it found for them unless this run meets them again.
let before = {};
try { before = JSON.parse(readFileSync(new URL('./standin-fresh.json', import.meta.url), 'utf8')); } catch { /* first run */ }
const onlyNew = args.includes('--new'), known = c => onlyNew && before[c] != null;
// Count observed choices separately from the model's probability estimates. Each menu contributes
// one offer per category, even if it has several options from that category.
const chosen = before.chosen ?? {};
let calls = 0, tokens = 0, trace = 0;

for (let i = 0; i < DAYS * 1440 && calls < CALLS; i++) {
  stepVillage(state, { minutes: 1, externalActions: true });
  if (state.world.minute % 1440 === 420) for (const key of (flag('begin', '') || '').split(',').filter(Boolean)) beginIncident(key, state, () => {});
  for (const actor of state.actors) {
    if (actor.action.kind !== 'waiting') continue;
    const diagnostics = {}, feasible = availableActions(actor, state, diagnostics);
    if (!feasible.size) continue;
    const { menu, context } = shapeActionMenu(actor, state, feasible, diagnostics.ownTrade);
    let id = standinChoice(actor, state, menu, rand);
    const special = [...menu.keys()].filter(k => k.startsWith('matter:') || k.startsWith('pastime:'));
    // Choices with a matter on the menu are asked until each kind has enough answers, and about one in
    // twelve of those with only a pastime, so the sample spreads over the days and the hours.
    const wanted = special.some(k => !known(categoryIn(state, k, actor)) && (rates[categoryIn(state, k, actor)]?.[1] ?? 0) < (k.startsWith('matter:') ? 14 : 30));
    if (special.length && wanted && calls < CALLS && rand() < (special.some(k => k.startsWith('matter:')) ? 0.7 : 0.08)) {
      const body = actionBody(actor, state.world, menu, locationsOf(state.map, state.actors), weatherAt(state.world.minute, state.map.seed).text, context);
      const reply = await sendDecision(body, key);
      calls++;
      let parsed;
      try { parsed = JSON.parse(reply.body); } catch { parsed = null; }
      const answer = parsed?.answers?.find(a => a.name === 'next_action');
      if (reply.status !== 200 || answer?.type !== 'choice' || !menu.has(answer.choice)) {
        console.log('call', calls, 'had no usable choice:', reply.status);
        continue;
      }
      tokens += parsed.usage?.total_tokens || 0;
      const probs = Object.fromEntries((answer.probabilities || []).map(p => [p.value, p.probability]));
      const byCategory = {};
      for (const k of menu.keys()) { const c = categoryIn(state, k, actor); byCategory[c] = (byCategory[c] || 0) + (probs[k] ?? (k === answer.choice ? 1 : 0)); }
      for (const [c, p] of Object.entries(byCategory)) { const row = rates[c] ??= [0, 0]; row[0] += p; row[1]++; }
      id = answer.choice;
      const selected = categoryIn(state, id, actor);
      for (const category of new Set(special.map(k => categoryIn(state, k, actor)))) {
        const counts = chosen[category] ??= [0, 0];
        if (category === selected) counts[0]++;
        counts[1]++;
      }
      const seen = JSON.parse(body).input[0].content[0].data;
      examples.push({ who: actor.name, time: seen.time, tedium: Math.round(actor.needs.tedium ?? -1), why: seen.whyThisIsAChoice, feelings: seen.feelings, openMatters: seen.openMatters, chose: answer.choice, confidence: answer.confidence,
        offered: special.map(k => k + ' = ' + (probs[k] ?? 0).toFixed(2)), top: Object.entries(probs).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, p]) => k + ' ' + p.toFixed(2)) });
    }
    startChosen(actor, state, id, { id: String(++trace) });
  }
}
const fresh = Object.fromEntries(Object.entries(rates).filter(([c]) => c.startsWith('matter') || c.startsWith('pastime')).map(([c, [p, n]]) => [c, +(p / n).toFixed(3)]));
const all = (prefix) => { const rows = Object.entries(rates).filter(([c]) => c.startsWith(prefix)); const n = rows.reduce((s, [, r]) => s + r[1], 0); return n ? +(rows.reduce((s, [, r]) => s + r[0], 0) / n).toFixed(3) : undefined; };
for (const kind of ['matter', 'pastime']) {
  const rate = all(kind);
  if (rate != null) fresh[kind] = rate;
}
console.log(calls + ' calls, ' + tokens + ' tokens');
console.log('expected pick rate when offered:', Object.entries(rates).sort((a, b) => b[1][1] - a[1][1]).map(([c, [p, n]]) => c + ' ' + (100 * p / n).toFixed(0) + '% of ' + n).join(', '));
const merged = onlyNew ? { ...fresh, ...before } : { ...before, ...fresh };
if (calls) {
  const calibrated = { calls: (before.calibrated?.calls ?? 0) + calls, minute: state.world.minute };
  writeFileSync(new URL('./standin-fresh.json', import.meta.url), JSON.stringify({ ...merged, chosen, calibrated }, null, 1));
}
console.log('returned choices / menus offering each kind (including earlier counts):', chosen);
if (flag('examples')) writeFileSync(flag('examples'), JSON.stringify(examples, null, 1));
for (const e of examples.filter(e => e.offered.some(o => o.startsWith('matter:'))).slice(0, 6)) console.log(JSON.stringify(e));
