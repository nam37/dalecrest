import pg from 'pg';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CUSTOM_PREFIX, catalogSource, catalogSources, customFoods } from './engine/custom-commodities.mjs';
import { VILLAGE_DAY_MINUTES as DAY } from './engine/commodities.mjs';
import { villageTime } from './engine/exchanges.mjs';
import { place, route } from './engine/roads.mjs';
import { readCommodityActivity } from './admin-commodities.mjs';
import { readInteractions } from './admin-interactions.mjs';
import { readWelfare } from './admin-welfare.mjs';
import { runSkillCommand, skillSchema, skillCommands } from './admin-skills.mjs';
import { agricultureCommands, agricultureSchema, runAgricultureCommand } from './admin-agriculture.mjs';
import { buildingCommands, buildingSchema, runBuildingCommand } from './admin-buildings.mjs';
import { fairCommands, fairSchema, runFairCommand } from './admin-fair.mjs';
import { saltCommands, saltSchema, runSaltCommand } from './admin-salt.mjs';
const planCommands=[...buildingCommands,...fairCommands,...saltCommands];

export const catalogSchema = `
  ${skillSchema}
  ${agricultureSchema}
  ${buildingSchema}
  ${fairSchema}
  ${saltSchema}
  CREATE TABLE IF NOT EXISTS dalecrest.catalog_revisions (
    revision integer PRIMARY KEY, minute bigint NOT NULL, operator text NOT NULL, reason text NOT NULL,
    changed_at timestamptz NOT NULL DEFAULT now(), before jsonb NOT NULL, restored integer
  );
`;

class CatalogError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const fields = {
  capacity: [1, 64], firstMonth: [1, 12], lastMonth: [1, 12], harvest: [1, 8],
  regrowDays: [1, 30], duration: [10, 120], shelfDays: [1, 365], hungerRelief: [15, 55],
};
const maxFoods = 24;

async function context(db, locked = false) {
  const { rows: [row] } = await db.query('SELECT state FROM dalecrest.world WHERE id=1' + (locked ? ' FOR UPDATE' : ''));
  if (!row) throw new CatalogError(503, 'The village is unavailable.');
  const { rows: [map] } = await db.query('SELECT state FROM dalecrest.map WHERE id=1');
  const { rows: residents } = await db.query("SELECT id, state->>'name' AS name, state->>'home' AS home FROM dalecrest.actors ORDER BY ordinal");
  return { world: row.state, revision: row.state.catalogRevision ?? 0, map: map.state, residents };
}

function readySite(state, food) {
  const site = catalogSource(state.map, food.site);
  const worker = state.residents.find(row => row.id === food.worker);
  const home = place(state.map, worker?.home);
  if (!site || !home || !route(state.map, home.at, site.id)) {
    throw new CatalogError(400, 'Select a reachable finished worksite and a current resident.');
  }
}

function newFood(state, draft) {
  const slug = draft?.slug;
  const name = typeof draft?.name === 'string' ? draft.name.trim() : '';
  if (typeof slug !== 'string' || !/^[a-z][a-z0-9-]{1,30}$/.test(slug) || !/^\p{L}[\p{L} -]{1,47}$/u.test(name)) {
    throw new CatalogError(400, 'Use a short name and a stable ID made of lowercase letters, digits and hyphens.');
  }
  const id = CUSTOM_PREFIX + slug;
  if (Object.hasOwn(state.world.customCommodities ?? {}, id) || Object.hasOwn(state.world.supplies, id)) {
    throw new CatalogError(409, 'That commodity ID is already in use.');
  }
  if (customFoods(state.world).length >= maxFoods) throw new CatalogError(409, 'The seasonal food catalog is full.');
  const numbers = {};
  for (const [key, [min, max]] of Object.entries(fields)) {
    const value = draft[key];
    if (!Number.isInteger(value) || value < min || value > max) throw new CatalogError(400, key + ' must be between ' + min + ' and ' + max + '.');
    numbers[key] = value;
  }
  if (numbers.harvest > numbers.capacity) throw new CatalogError(400, 'A harvest must fit in the Hall stock capacity.');
  if (typeof draft.preserve !== 'boolean' || (draft.preserve && numbers.capacity < 2)) {
    throw new CatalogError(400, 'The optional preservation recipe needs room for two portions of the crop.');
  }
  const food = { id, name, site: draft.site, worker: draft.worker, ...numbers, preserve: draft.preserve,
    unit: 'portions', storage: 'hall', freshMinutes: numbers.shelfDays * DAY, active: true };
  readySite(state, food);
  return food;
}

async function prepare(db, state, input) {
  if (input?.expected !== state.revision) throw new CatalogError(409, 'The catalog changed. Load the active revision before continuing.');
  const current = state.world.customCommodities ?? {};
  let after, restored;
  if (input.restore === undefined) {
    const food = newFood(state, input.draft);
    after = { ...current, [food.id]: food };
  } else {
    if (!Number.isInteger(input.restore) || input.restore < 1) throw new CatalogError(400, 'Choose a recorded change to restore.');
    const { rows: [entry] } = await db.query('SELECT before FROM dalecrest.catalog_revisions WHERE revision=$1', [input.restore]);
    if (!entry) throw new CatalogError(400, 'That earlier revision is unavailable.');
    restored = input.restore;
    after = Object.fromEntries(Object.entries(current).map(([id, food]) =>
      [id, food.agriculture ? food : { ...food, active: Boolean(entry.before[id]) }]));
  }
  const changes = Object.values(after).filter(food => current[food.id]?.active !== food.active);
  if (!changes.length) throw new CatalogError(409, 'That set of active definitions is already in use.');
  for (const food of changes) {
    if (food.active) readySite(state, food);
    else if (state.world.skillDefinitions?.some(s => s.nodes.some(n => n.benefit?.inputs?.[food.id])))
      throw new CatalogError(409, 'Update the skill recipe using ' + food.name + ' before retiring this food.');
  }
  const hash = createHash('sha256').update(JSON.stringify([state.revision, restored, changes])).digest('hex');
  return { after, changes, restored, hash, revision: state.revision };
}

async function dailyCosts(db, before) {
  if (before != null && !/^[1-9]\d{0,8}$/.test(before)) throw new CatalogError(400, 'Invalid edition number.');
  const { rows } = await db.query(`WITH page AS (
      SELECT day, model, editor_provider, edition IS NOT NULL AS published, attempts FROM dalecrest.daily_editions
      WHERE (attempts > 0 OR edition IS NOT NULL) AND ($1::int IS NULL OR day < $1) ORDER BY day DESC LIMIT 21)
    SELECT p.day, coalesce(p.model, max(u.model), p.editor_provider) AS editor, p.published, p.attempts,
      count(u.input_tokens)::int AS measured, count(u.estimated_usd)::int AS priced, count(u.token_charge)::int AS recorded,
      sum(u.input_tokens)::float8 AS input, sum(u.output_tokens)::float8 AS output, sum(u.token_charge)::float8 AS total,
      sum(u.estimated_usd)::float8 AS usd
    FROM page p LEFT JOIN dalecrest.daily_model_usage u ON u.day=p.day
    GROUP BY p.day,p.model,p.editor_provider,p.published,p.attempts ORDER BY p.day DESC`, [before ?? null]);
  return { editions: rows.slice(0, 20), next: rows.length > 20 ? rows[19].day : null };
}

export async function runCatalogCommand(db, command, payload, operator) {
  if (fairCommands.includes(command)) return runFairCommand(db, command, payload, operator);
  if (saltCommands.includes(command)) return runSaltCommand(db, command, payload, operator);
  if (buildingCommands.includes(command)) return runBuildingCommand(db, command, payload, operator);
  if (agricultureCommands.includes(command)) return runAgricultureCommand(db, command, payload, operator);
  if (skillCommands.includes(command)) return runSkillCommand(db, command, payload, operator);
  if (command === 'welfare') return readWelfare(db);
  if (command === 'daily-costs') return dailyCosts(db, payload.before);
  if (command === 'interactions') return readInteractions(db, payload);
  if (command === 'activity') return readCommodityActivity(db, payload);
  const state = await context(db, command === 'publish');
  if (command === 'config') {
    const { rows } = await db.query(`SELECT revision, minute::integer, operator, reason, restored FROM dalecrest.catalog_revisions
      ORDER BY revision DESC LIMIT 12`);
    return { revision: state.revision, foods: customFoods(state.world), residents: state.residents,
      sites: catalogSources(state.map).map(({ id, name }) => ({ id, name })),
      history: rows.map(row => ({ ...row, at: villageTime(row.minute) })) };
  }
  const next = await prepare(db, state, payload);
  if (command === 'preview') return { revision: next.revision, hash: next.hash, changes: next.changes };
  const reason = typeof payload.reason === 'string' ? payload.reason.trim() : '';
  if (command !== 'publish' || !/^[a-z][a-z0-9-]{0,39}$/.test(operator ?? '') || !reason || reason.length > 300) {
    throw new CatalogError(400, 'Publishing requires an operator and a reason of up to 300 characters.');
  }
  if (payload.hash !== next.hash) throw new CatalogError(409, 'Preview these exact definitions before publishing.');
  const { world } = state;
  const before = Object.fromEntries(customFoods(world).filter(food => food.active).map(food => [food.id, true]));
  world.catalogRevision = state.revision + 1;
  for (const food of next.changes) {
    if (Object.hasOwn(world.customCommodities ?? {}, food.id)) continue;
    next.after[food.id] = { ...food, introducedAt: world.minute };
    world.supplies[food.id] = 0;
    world.capacity[food.id] = food.capacity;
  }
  world.customCommodities = next.after;
  await db.query(`INSERT INTO dalecrest.catalog_revisions(revision,minute,operator,reason,before,restored) VALUES ($1,$2,$3,$4,$5,$6)`,
    [world.catalogRevision, world.minute, operator, reason, before, next.restored ?? null]);
  await db.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [world]);
  return { revision: world.catalogRevision, at: villageTime(world.minute) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000, statement_timeout: 4000 });
  try {
    let text = '';
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) {
      text += chunk;
      if (Buffer.byteLength(text) > 68 * 1024) throw new CatalogError(413, 'The catalog request was too large.');
    }
    const { command, payload, operator } = JSON.parse(text);
    if (!['activity', 'config', 'preview', 'publish', 'interactions', 'daily-costs', 'welfare', ...skillCommands, ...agricultureCommands, ...planCommands].includes(command)) throw new CatalogError(400, 'Unknown panel operation.');
    if (command !== 'skills-save' && !planCommands.includes(command) && !agricultureCommands.includes(command) && Buffer.byteLength(text) > 8192) throw new CatalogError(413, 'The catalog request was too large.');
    await db.connect();
    const write = command === 'publish' || command === 'agriculture-publish' || command === 'agriculture-preview' ||
      (planCommands.includes(command) && !command.endsWith('-config')) ||
      (skillCommands.includes(command) && command !== 'skills-config');
    await db.query(!write ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' :
      ['skills-test', 'agriculture-preview', 'buildings-preview','fair-preview','salt-preview'].includes(command) ? 'BEGIN ISOLATION LEVEL REPEATABLE READ' : 'BEGIN');
    const result = await runCatalogCommand(db, command, payload, operator);
    await db.query('COMMIT');
    console.log(JSON.stringify({ result }));
  } catch (error) {
    console.log(JSON.stringify({ status: error.status ?? 503, error: error.status ? error.message : 'The village records are temporarily unavailable.' }));
  } finally {
    await db.end().catch(() => {});
  }
}
