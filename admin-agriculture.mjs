import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { check } from './admin-skill-rules.mjs';
import { readResidents } from './resident-store.mjs';
import { stepVillage } from './sim.mjs';
import { applyAgriculture, defaultAgriculture, cropReserve } from './engine/agriculture.mjs';
import { dateOf } from './engine/calendar.mjs';
import { farmOutlook } from './engine/farm-outlook.mjs';
import { catalogSources, customFoods } from './engine/custom-commodities.mjs';
import { villageTime } from './engine/exchanges.mjs';
import { skillDefinitions } from './engine/skill-catalog.mjs';
import { VILLAGE_DAY_MINUTES as DAY } from './engine/commodities.mjs';

export const agricultureCommands = ['agriculture-config', 'agriculture-preview', 'agriculture-publish'];
export const agricultureSchema = `
  CREATE TABLE IF NOT EXISTS dalecrest.agriculture_revisions (
    revision integer PRIMARY KEY, minute bigint NOT NULL, operator text NOT NULL, reason text NOT NULL,
    before jsonb NOT NULL, config jsonb NOT NULL, restored integer, changed_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS dalecrest.agriculture_previews (
    operator text PRIMARY KEY, token uuid NOT NULL, proposal jsonb NOT NULL, tested_at timestamptz NOT NULL
  );`;

const days = 3;
const farmWork = new Set(['harvest', 'sowPeas', 'tendPeas', 'harvestPeas', 'plantApple', 'pruneApples',
  'harvestApples', 'harvestCatalogFood', 'clearPlot', 'sowPlot', 'tendPlot', 'reapPlot']);

function trial(snapshot) {
  const state = structuredClone(snapshot);
  state.world.mortal = true;
  const crops = new Set(['peas', 'apples', 'grain', ...customFoods(state.world).map(food => food.id)]);
  const totals = { deaths: 0, departures: 0, missedBreakfasts: 0, hungryAdults: 0, lowReserves: 0,
    harvested: 0, eaten: 0, waste: 0, shifts: { clearPlot: 0, sowPlot: 0, tendPlot: 0, reapPlot: 0 } };
  let farm = 0, other = 0;
  const events = stepVillage(state, { minutes: days * DAY, observe({ actors }) {
    for (const { action } of actors) {
      if (farmWork.has(action.catalogTask ?? action.job)) farm++;
      else if (action.kind === 'work' || action.kind === 'skillWork') other++;
    }
  } });
  for (const { outcome: o } of events) {
    if (!o) continue;
    if (o.life === 'died') totals.deaths++;
    if (o.life === 'left') totals.departures++;
    if (o.foodReserve) {
      totals.hungryAdults += o.hungryAdults ?? 0;
      totals.missedBreakfasts += o.missedBreakfasts ?? 0;
      if (o.foodReserve.readyDays < 1) totals.lowReserves++;
    }
    if (o.status === 'completed' && Object.hasOwn(totals.shifts, o.job)) totals.shifts[o.job]++;
    if (farmWork.has(o.job)) for (const [id, amount] of Object.entries(o.stockDelta ?? {})) {
      if (crops.has(id) && amount > 0) totals.harvested += amount;
    }
    // Prepared dishes only record broad origins such as "produce". Count identifiable crop portions.
    if (o.meal && crops.has(o.meal.food)) totals.eaten += o.meal.portions;
    for (const loss of [o.spoiled, o.larderSpoiled]) {
      if (loss) for (const id of crops) totals.waste += loss[id] ?? 0;
    }
  }
  return { ...totals, workerHours: +(farm / 60).toFixed(1), otherWorkHours: +(other / 60).toFixed(1) };
}

function activityReport({world,map}) {
  const field = world.projects?.find(p => p.kind === 'field');
  const activity = field ? 'Clearing a field · ' + Math.floor(field.done) + ' of ' + field.need + ' shifts'
    : world.proposals?.some(p => p.kind === 'field') ? 'A field proposal is awaiting a vote.' : 'No field proposal pending.';
  const beds = Object.values(world.farmPlots ?? {}).map(({site,index,planting:p}) => {
    const name = (map.places.find(s => s.id === site)?.name ?? site) + ' ' + (index+1);
    if (!p) return {name,crop:'—',stage:'Unplanted',picked:0};
    const age = (world.minute-p.sownAt)/DAY;
    const stage = age < p.crop.maturity ? 'Growing · ' + Math.ceil(p.crop.maturity-age) + ' days to maturity'
      : age >= p.crop.maturity+p.crop.ripeDays ? 'Past harvest'
      : p.crop.harvest.includes(dateOf(world.minute).month) ? 'Ready' : 'Outside harvest months';
    return {name,crop:p.crop.name,stage:stage + (p.tended ? ' · tended' : ''),picked:p.picked};
  });
  const reserves = customFoods(world).filter(f => f.agriculture).map(({id,name}) => {
    const held = cropReserve(world,id);
    return {name,amount:world.supplies[id],held,release:held ? villageTime(world.cropHolds[id].until) : '—'};
  });
  return {activity,beds,reserves};
}

export async function runAgricultureCommand(db, command, input, operator) {
  const publish = command === 'agriculture-publish';
  const { rows: [row] } = await db.query('SELECT state FROM dalecrest.world WHERE id=1' + (publish ? ' FOR UPDATE' : ''));
  check(row, 'The village is unavailable.', 503);
  const world = row.state;
  const revision = world.agricultureRevision ?? 0, catalogRevision = world.catalogRevision ?? 0;
  // A sample crop is only a starting point for the editor. It was never published on a legacy save.
  const before = world.agriculture ?? { ...defaultAgriculture(), crops: [] };
  const { rows: [map] } = await db.query('SELECT state FROM dalecrest.map WHERE id=1');
  const state = { world, map: map.state, actors: await readResidents(db) };
  if (command === 'agriculture-config') {
    const { rows } = await db.query(`SELECT revision, minute::int, operator, reason, restored
      FROM dalecrest.agriculture_revisions ORDER BY revision DESC LIMIT 12`);
    const skills = (world.skillDefinitions ?? skillDefinitions).flatMap(skill => skill.nodes.map(node =>
      ({ id: skill.id + '/' + node.id, name: skill.name + ' · ' + node.name, tool: node.benefit?.kind === 'tool' })));
    return { revision, catalogRevision, ...activityReport(state), config: world.agriculture ?? defaultAgriculture(),
      defaultCrop: defaultAgriculture().crops[0], outlook: farmOutlook(state, before.planning),
      skills, tools: skills.filter(node => node.tool), foods: customFoods(world),
      sites: catalogSources(state.map).filter(site => site.kind !== 'wood').map(({ id, name, kind }) => ({ id, name, kind })),
      history: rows.map(entry => ({ ...entry, at: villageTime(entry.minute) })) };
  }
  check(/^[a-z][a-z0-9-]{0,39}$/.test(operator ?? ''), 'An operator is required.', 403);
  check(input?.expected === revision && input.catalogRevision === catalogRevision,
    'Agriculture or the food catalog changed. Reload before continuing.', 409);
  let config = input.draft;
  const restored = input.restore ?? null;
  if (restored !== null) {
    check(!config && Number.isInteger(restored) && restored >= 1 && restored <= revision, 'Choose a recorded revision.');
    const { rows: [entry] } = await db.query('SELECT before FROM dalecrest.agriculture_revisions WHERE revision=$1', [restored]);
    check(entry, 'The recorded settings are unavailable.');
    config = entry.before;
  }
  const proposal = { revision, catalogRevision, skillRevision: world.skillRevision ?? 0, config, restored };
  const current = publish ? null : structuredClone(state);
  applyAgriculture(state, config);
  world.agricultureRevision = revision + 1;
  world.catalogRevision = catalogRevision + 1;
  if (!publish) {
    const outlook = farmOutlook(state, config.planning);
    const comparison = { days, current: trial(current), draft: trial(state) };
    const hash = randomUUID();
    await db.query(`INSERT INTO dalecrest.agriculture_previews(operator,token,proposal,tested_at) VALUES ($1,$2,$3,now())
      ON CONFLICT (operator) DO UPDATE SET token=excluded.token, proposal=excluded.proposal, tested_at=now()`,
      [operator, hash, proposal]);
    return { revision, config, outlook, trial: comparison, hash };
  }
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  check(reason && reason.length <= 300, 'Give a reason of up to 300 characters.');
  const { rows: [test] } = await db.query(`SELECT token, proposal FROM dalecrest.agriculture_previews
    WHERE operator=$1 AND tested_at > now() - interval '30 minutes' FOR UPDATE`, [operator]);
  check(test && input.hash === test.token && isDeepStrictEqual(test.proposal, proposal),
    'Preview these exact settings again before publishing.', 409);
  await db.query(`INSERT INTO dalecrest.agriculture_revisions(revision,minute,operator,reason,before,config,restored)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [world.agricultureRevision, world.minute, operator, reason, before, config, restored]);
  await db.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [world]);
  return { revision: world.agricultureRevision, at: villageTime(world.minute) };
}
