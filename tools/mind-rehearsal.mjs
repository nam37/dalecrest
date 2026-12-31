// Work on a private, disposable save. The two directories contain git
// archives of the release and the rollback tag. See docs/mind-baseline.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import * as current from '../sim.mjs';
import { configureMindRebuild } from '../engine/agency-mode.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { keepShelves } from '../engine/storehouse.mjs';

const [save, releaseDir, checkpointDir] = process.argv.slice(2);
if (!checkpointDir) throw new Error('Expected a save.json, release directory and checkpoint directory.');
const engine = dir => import(pathToFileURL(resolve(dir, 'sim.mjs')));
const [release, checkpoint] = await Promise.all([engine(releaseDir), engine(checkpointDir)]);
const previousMenu = (await import(pathToFileURL(resolve(releaseDir, 'engine/action-menu.mjs')))).shapeActionMenu;
const source = readFileSync(save, 'utf8');
const tick = (code, village, minutes) => code.stepVillage(village, { minutes, externalActions: true, allowImmigration: false });
const load = code => {
  const s = JSON.parse(source);
  assert.ok(!s.world.mindRebuild && s.world.personalAgency === 'full', 'Use a pre-pilot Personal Agency save');
  tick(code, s, 0);
  return s;
};
const same = (a, b, what) => assert.ok(isDeepStrictEqual(a, b), 'Unexpected change in ' + what);
const village = load(release);
same(village, load(current), 'the upgraded save with the switch off');
const trace = 2_000_000_000;
const byId = (s, id) => s.actors.find(a => a.id === id);
const detail = (s, a, sim, shape) => {
  const diagnostics = {};
  const all = sim.availableActions(a, s, diagnostics);
  const { menu, audit } = shape(a, s, all, diagnostics.ownTrade);
  return { all, menu, audit };
};
const sample = new Set();
const totals = () => ({ feasibleReports: 0, offeredReports: 0, freeWithInterest: 0, offeredInterest: 0, offers: 0 });
const before = totals(), pilot = totals();
function add(out, { all, menu, audit }) {
  const ordinary = actions => [...actions.values()].filter(a => a.verb === 'share' &&
    ['work', 'oven', 'store'].includes(a.fact?.topic) && !a.fact.requestId).length;
  out.feasibleReports += ordinary(all);
  out.offeredReports += ordinary(menu);
  out.freeWithInterest += +audit.ownTime.possible;
  out.offeredInterest += +audit.ownTime.offered;
  out.offers += menu.size;
}

// Use a single control timeline. Pause each resident at their first fresh
// choice and compare both menus at precisely the same decision point.
let saved, sitting, maker;
for (let n = 0; n <= 360; n++) {
  for (const a of village.actors) {
    if (a.action.kind !== 'waiting' || sample.has(a.id)) continue;
    sample.add(a.id);
    const control = detail(village, a, release, previousMenu);
    const copy = structuredClone(village), resident = byId(copy, a.id);
    same(control, detail(copy, resident, current, shapeActionMenu), 'ordinary menu for ' + a.id);
    configureMindRebuild(copy.world, 'quiet');
    const trial = detail(copy, resident, current, shapeActionMenu);
    add(before, control);
    add(pilot, trial);
    if (saved) continue;
    // A scripted sitting tests exactly-once completion across a restart.
    // Use a real offer, without attributing this choice to the resident.
    const entry = [...trial.menu].find(([, o]) => o.kind === 'pastime' && ['stitch', 'whittle'].includes(o.pastime));
    if (!entry) continue;
    const keeper = copy.actors.find(p => p.trade === 'keep');
    assert.ok(keeper && keeper !== resident);
    // Exercise a new optional memory field on the copy before switching off.
    keepShelves(keeper, copy.world, copy.actors);
    keepShelves(keeper, copy.world, copy.actors);
    assert.equal(keeper.memories.at(-1).routineCount, true);
    const result = current.startChosen(resident, copy, entry[0], { id: trace });
    assert.ok(result?.action);
    sitting = result.action.pastime;
    maker = resident.id;
    saved = JSON.stringify(copy);
  }
  if (sample.size === village.actors.length) break;
  tick(release, village, 1);
}
assert.equal(sample.size, village.actors.length, 'A resident never reached a fresh choice');
assert.ok(saved, 'No craft sitting was available in this save');
const original = JSON.parse(saved), resumed = JSON.parse(saved);
assert.ok(configureMindRebuild(resumed.world, '0'));
delete original.world.mindRebuild;
same(original, resumed, 'clock, residents, promises, supplies, memories or earned progress during shutdown');
const restart = code => {
  const s = structuredClone(resumed), emitted = [];
  for (let n = 0; n < 240 && byId(s, maker).action.decisionTraceId === trace; n++)
    emitted.push(...tick(code, s, 1));
  assert.notEqual(byId(s, maker).action.decisionTraceId, trace);
  emitted.push(...tick(code, s, 2));
  const finished = emitted.filter(e => e.outcome?.actionTraceId === trace && e.outcome?.happening === 'pastime');
  assert.equal(finished.length, 1, 'The sitting must complete exactly once after restart');
  return { s, emitted };
};
const after = restart(current);
same(after, restart(release), 'state or events under the deployed engine');
same(after, restart(checkpoint), 'state or events under the rollback tag');
console.log(JSON.stringify({ originalMinute: JSON.parse(source).world.minute, residents: sample.size, before, pilot,
  scripted: { maker, sitting, from: resumed.world.minute, until: after.s.world.minute, completions: 1 },
  identicalStateAndEvents: true }, null, 2));
