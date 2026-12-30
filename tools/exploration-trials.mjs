// node tools/exploration-trials.mjs snapshot.json [pairs=6] [days=30] [standin|local] [firstVariant=0] [trace.jsonl]
// Offline only. Each pair starts with the same world, map, villagers and random streams.
import assert from 'node:assert/strict';
import { createWriteStream, readFileSync } from 'node:fs';
import { availableActions, locationsOf, startChosen, stepVillage } from '../sim.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { villageTime } from '../engine/calendar.mjs';
import { FELL } from '../engine/fell-paths.mjs';
import { defaultSaltPlan, validateSaltPlan } from '../engine/salt-plan.mjs';
import { weatherAt } from '../engine/seasons.mjs';
import { estimateActionTokens } from '../action-turns.mjs';
import { actionBody } from '../decisions.mjs';
import { mulberry, standinChoice } from './interest.mjs';

const [file, pairs = '6', days = '30', mode = 'standin', firstVariant = '0', traceFile] = process.argv.slice(2);
const snapshot = JSON.parse(readFileSync(file, 'utf8'));
assert.ok(['standin', 'local'].includes(mode));
assert.ok([pairs, days, firstVariant].every(v => Number.isSafeInteger(+v) && +v >= 0) && +pairs && +days);
assert.ok(snapshot.world.happenings && snapshot.world.interests && !snapshot.world.salt?.spring,
  'Use an Interests save from before the first spring discovery.');
const DAY = 1440;
const trace = traceFile && createWriteStream(traceFile, { flags: 'wx' });

function run(variant, enabled) {
  const state = structuredClone(snapshot), w = state.world, start = w.minute;
  const standin = mode === 'standin', random = mulberry(977 + variant * 131);
  w.seed = (w.seed + 7919 * variant) >>> 0;
  w.explorationEnabled = enabled;
  w.saltPlan ??= validateSaltPlan({ ...defaultSaltPlan(), enabled: true }, w);
  w.saltRevision ??= 1;
  assert.ok(w.saltPlan.enabled);
  const previous = { ...w.salt?.springSearches }, attempts = w.salt?.tried.scout ?? 0;
  const r = { start: villageTime(start), adults: state.actors.length, mode, variant, enabled, days: 0,
    eligible: 0, shown: 0, chosen: 0, arrived: 0, completed: 0, fell: 0, explorers: 0, returned: 0,
    exploration: 0, scouting: 0, foraging: 0, firstDay: '', finder: '', method: '', houseDay: '', seamDay: '', mineDay: '',
    hungryMornings: 0, missedBreakfasts: 0, brokenPromises: 0, remainingAdults: 0, stamina: 0, morale: 0,
    decisions: 0, estimatedTokens: 0, scoutingShown: 0, firstWalkDay: '', firstExplorer: '',
    firstWalkSearchDay: '', afterStory: 0, observedAt: '' };
  const walks = new Map();
  const dayOf = event => event ? Math.ceil((event.minute - start) / DAY) : '';
  function note(a, stage, minute, details) {
    trace?.write(JSON.stringify({ variant, enabled, at: villageTime(minute), day: dayOf({ minute }),
      actor: a.name, stage, ...details }) + '\n');
  }
  let samples = 0;
  function choose(actor) {
    const diagnostics = {};
    const feasible = availableActions(actor, state, diagnostics);
    const { menu, context, audit } = shapeActionMenu(actor, state, feasible, diagnostics.ownTrade);
    // Scouting was never chosen in 2,147 applied decisions. Preserve its slot
    // on the actual menu, but give deliberate scouting zero selection weight
    // in both arms. Leave exploration in the ordinary pastime category.
    const candidates = new Map([...menu].filter(([id]) => !id.startsWith('salt:scout:')));
    if (!candidates.size) return;
    if (menu.size > candidates.size) r.scoutingShown++;
    const id = standinChoice(actor, state, candidates, random);
    const body = actionBody(actor, w, menu, locationsOf(state.map, state.actors),
      weatherAt(w.minute, state.map.seed).text, context, audit);
    r.estimatedTokens += estimateActionTokens(body);
    assert.ok(startChosen(actor, state, id, { id: String(++r.decisions), pastimes: diagnostics.pastimes }));
  }
  function observe() {
    for (const a of state.actors) {
      if (standin && a.action.kind === 'waiting') choose(a);
      const decision = a.interestHistory?.decisions.at(-1);
      if (decision?.minute === w.minute && decision.exploration) {
        r.eligible++;
        if (decision.shown.includes('explore')) r.shown++;
        if (decision.picked === 'explore') {
          r.chosen++;
          note(a, 'chose', w.minute, { offered: decision.shown, why: a.action.describe, id: decision.traceId });
        }
      }
      if (a.action.pastime === 'explore' && a.action.arrived === w.minute) {
        r.arrived++;
        note(a, 'arrived', w.minute, { target: a.action.target, id: a.action.decisionTraceId });
      }
      const session = a.interestHistory?.sessions.at(-1);
      if (session?.minute === w.minute && session.key === 'explore' && session.introduction) r.afterStory++;
      if (w.minute % 60 === 0) {
        r.stamina += a.stamina;
        r.morale += a.morale;
        samples++;
      }
    }
  }
  for (let day = 1; day <= +days && state.actors.length; day++) {
    const events = stepVillage(state, { minutes: DAY, externalActions: standin, observe, allowImmigration: false });
    for (const { minute, actorIds, outcome: o, text } of events) {
      if (trace && (o?.exploration || o?.salt?.found || o?.proposalKey?.startsWith('salt:'))) {
        const a = state.actors.find(a => a.id === actorIds[0]);
        note(a ?? { name: actorIds[0] }, o.exploration ? 'completed' : 'salt', minute,
          { id: o.actionTraceId, ...o.exploration, text });
      }
      if (o?.exploration) {
        if (!r.completed) {
          r.firstWalkDay = dayOf({ minute });
          r.firstExplorer = state.actors.find(a => a.id === actorIds[0])?.name ?? actorIds[0];
        }
        r.completed++;
        if (o.exploration.target === FELL) r.fell++;
        if (o.exploration.found != null && !r.firstWalkSearchDay) r.firstWalkSearchDay = dayOf({ minute });
        if (!walks.has(actorIds[0])) walks.set(actorIds[0], new Set());
        walks.get(actorIds[0]).add(Math.floor(minute / DAY));
      }
      if (o?.foodReserve) {
        r.hungryMornings += o.hungryAdults;
        r.missedBreakfasts += o.missedBreakfasts;
      }
      if (o?.verb === 'broken') r.brokenPromises++;
    }
    r.days = day;
  }
  const s = w.salt;
  for (const key of ['exploration', 'scouting', 'foraging']) {
    r[key] = (s.springSearches?.[key] ?? 0) - (previous[key] ?? 0);
  }
  assert.equal(s.tried.scout - attempts, r.exploration + r.scouting + r.foraging);
  assert.ok(r.exploration <= r.fell && r.completed <= r.arrived && r.arrived <= r.chosen && r.chosen <= r.shown);
  if (!enabled) assert.equal(r.eligible, 0);
  if (standin) assert.equal(r.scouting, 0);
  r.explorers = walks.size;
  r.returned = [...walks.values()].filter(d => d.size > 1).length;
  if (s.spring) r.observedAt = villageTime(s.spring.minute);
  r.firstDay = dayOf(s.spring);
  r.finder = s.spring?.by ?? '';
  r.method = s.spring?.method ?? '';
  r.houseDay = dayOf(s.built.house);
  r.seamDay = dayOf(s.seam);
  r.mineDay = dayOf(s.built.mine);
  r.remainingAdults = state.actors.length;
  for (const key of ['stamina', 'morale']) r[key] = +(r[key] / samples).toFixed(2);
  if (!standin) r.decisions = r.estimatedTokens = r.scoutingShown = '';
  return r;
}
function csv(value) {
  const s = String(value);
  return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}

for (let variant = +firstVariant; variant < +firstVariant + +pairs; variant++) {
  for (const enabled of [false, true]) {
    const row = run(variant, enabled);
    if (variant === +firstVariant && !enabled) console.log(Object.keys(row).join(','));
    console.log(Object.values(row).map(csv).join(','));
  }
}
trace?.end();
