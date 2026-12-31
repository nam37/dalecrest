import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { skillDefinitions } from './engine/skill-catalog.mjs';
import { skillLibrary } from './skill-library.mjs';
import { nextSteps, progress, skillsOn, unlockLabels } from './engine/skills.mjs';
import { benefitsFor, check, pastimes, places, poses, validId, validateCatalog, validateDefinition } from './admin-skill-rules.mjs';
import { checkFarmSkills } from './engine/agriculture.mjs';
import { checkBuildingSkills } from './engine/building-upgrades.mjs';
import { checkFairSkills } from './engine/fair-plan.mjs';
import { trialTree } from './admin-skill-trials.mjs';

export const skillCommands = ['skills-config', 'skills-save', 'skills-discard', 'skills-test', 'skills-publish'];
export const skillSchema = `
  CREATE SEQUENCE IF NOT EXISTS dalecrest.skill_draft_versions;
  CREATE TABLE IF NOT EXISTS dalecrest.skill_drafts (
    id text PRIMARY KEY, definition jsonb NOT NULL, base_revision integer NOT NULL,
    version integer NOT NULL, operator text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS dalecrest.skill_revisions (
    revision integer PRIMARY KEY, definitions jsonb NOT NULL, minute bigint NOT NULL, operator text NOT NULL,
    reason text NOT NULL, skill_id text, restored integer, changed_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS dalecrest.skill_sources (
    id text PRIMARY KEY, pastime text UNIQUE NOT NULL
  );
  CREATE TABLE IF NOT EXISTS dalecrest.skill_tests (
    operator text PRIMARY KEY, token uuid NOT NULL, fingerprint text NOT NULL, tested_at timestamptz NOT NULL
  );`;

async function context(db, lock) {
  const { rows: [row] } = await db.query('SELECT state FROM dalecrest.world WHERE id=1' + (lock ? ' FOR UPDATE' : ''));
  check(row, 'The village is unavailable.', 503);
  const world = row.state;
  const { rows: [map] } = await db.query('SELECT state FROM dalecrest.map WHERE id=1');
  const { rows: actors } = await db.query(`SELECT a.id, a.state->>'name' AS name, a.state->'pastimes' AS pastimes,
      a.state->'skillProgress' AS "skillProgress", a.state->'action' AS action,
      coalesce(a.state->'interestHistory', i.value) AS "interestHistory"
    FROM dalecrest.actors a LEFT JOIN dalecrest.resident_parts i ON i.actor_id=a.id AND i.part='interestHistory'
    ORDER BY a.ordinal`);
  const { rows: reserved } = await db.query('SELECT id, pastime FROM dalecrest.skill_sources');
  return { world, map: map.state, actors, reserved: [...skillDefinitions, ...reserved],
    revision: world.skillRevision ?? 0, definitions: world.skillDefinitions ?? skillDefinitions };
}

async function savedDrafts(db) {
  return (await db.query(`SELECT definition, version, operator, updated_at AS "updatedAt",
    base_revision AS "baseRevision" FROM dalecrest.skill_drafts ORDER BY updated_at DESC`)).rows;
}

// A preset may only add a tree. Preserve local edits, even unpublished ones,
// and never reassign a retired ID or its existing resident evidence.
function libraryOptions(state, drafts) {
  return skillLibrary.map(({ group, description, definition: spec }) => {
    const matches = s => s.id === spec.id || s.pastime === spec.pastime ||
      s.name.trim().toLowerCase() === spec.name.toLowerCase();
    const active = state.definitions.find(matches);
    const draft = drafts.find(d => matches(d.definition))?.definition;
    const reserved = state.reserved.find(s => (s.id === spec.id) !== (s.pastime === spec.pastime));
    const status = active ? 'published' : draft ? 'draft' : reserved ? 'reserved' : 'available';
    return { group, description, definition: spec, status, existingId: active?.id ?? draft?.id };
  });
}

async function config(db, state) {
  const { revision, definitions, reserved, world, actors, map } = state;
  const drafts = await savedDrafts(db);
  const { rows: history } = await db.query(`SELECT revision, minute::int, operator, reason, skill_id AS "skillId",
    restored, changed_at AS "changedAt" FROM dalecrest.skill_revisions ORDER BY revision DESC`);
  const stats = {};
  for (const spec of definitions) {
    const stat = stats[spec.id] = { practising: 0, hobbyist: 0, skilled: 0, mastered: 0, residents: [] };
    for (const p of actors) {
      const { level, counts, next } = progress(p, spec);
      if (counts.practice) stat.residents.push({ name: p.name, level, sessions: counts.practice,
        finished: counts.finished, next: nextSteps(spec, next.filter(n => n.node.rank))[0] });
      if (p.interestHistory?.sessions?.some(s => s.key === spec.pastime && s.minute > world.minute - 10080 && s.minute <= world.minute)) stat.practising++;
      if (level === 'Hobbyist') stat.hobbyist++;
      if (level === 'Skilled') stat.skilled++;
      if (level === 'Mastered') stat.mastered++;
    }
  }
  return { revision, enabled: Boolean(skillsOn(world)), definitions, drafts, history, stats, library: libraryOptions(state, drafts),
    places: places(map), poses, benefits:benefitsFor(world),
    pastimes: pastimes.map(p => ({ ...p, reservedId: reserved.find(r => r.pastime === p.id)?.id })) };
}

function edited(state, definition) {
  const spec = validateDefinition(definition, places(state.map),state.world);
  const source = state.reserved.find(s => s.id === spec.id || s.pastime === spec.pastime);
  check(!source || (source.id === spec.id && source.pastime === spec.pastime),
    'A published skill ID stays with its practice activity, even after a restore.', 409);
  if (source?.legacyCounter) spec.legacyCounter = source.legacyCounter;
  const index = state.definitions.findIndex(d => d.id === spec.id);
  const definitions = state.definitions.slice();
  if (index < 0) definitions.push(spec);
  else definitions[index] = spec;
  validateCatalog(definitions);
  return definitions;
}

async function draftFor(db, id, version) {
  check(validId(id) && Number.isSafeInteger(version) && version >= 0, 'Choose a skill and draft version.');
  const { rows: [draft] } = await db.query('SELECT definition, version, base_revision FROM dalecrest.skill_drafts WHERE id=$1', [id]);
  check((draft?.version ?? 0) === version, 'This draft changed. Refresh Skills before continuing.', 409);
  return draft;
}

async function save(db, state, input, operator) {
  const { definition, version } = input;
  const draft = await draftFor(db, definition?.id, version);
  edited(state, definition);
  if (!draft) {
    const { rows: [row] } = await db.query('SELECT count(*)::int AS total FROM dalecrest.skill_drafts');
    check(row.total < 24, 'Discard an unused draft before creating another.', 409);
  }
  // Use a sequence so discarding and recreating a draft cannot revive an old test.
  await db.query(`INSERT INTO dalecrest.skill_drafts(id, definition, version, base_revision, operator)
    VALUES ($1,$2,nextval('dalecrest.skill_draft_versions'),$3,$4)
    ON CONFLICT (id) DO UPDATE SET definition=excluded.definition, version=excluded.version,
      base_revision=excluded.base_revision, operator=excluded.operator, updated_at=now()`,
  [definition.id, definition, state.revision, operator]);
}

function standing(actor, spec) {
  if (!spec) return 'Not available';
  const { earned, level } = progress(actor, spec);
  if (!earned.size) return 'No milestone';
  return [level, ...spec.nodes.filter(n => earned.has(n.id)).map(n => unlockLabels(n).join(' + ') || n.name)].filter(Boolean).join(' · ');
}

function compare(state, next) {
  const changes = [], impact = [], busy = [], updated = [];
  const carry = new Map();
  const before = new Map(state.definitions.map(d => [d.id, d]));
  const after = new Map(next.map(d => [d.id, d]));
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(id), spec = after.get(id);
    if (isDeepStrictEqual(old, spec)) continue;
    const name = (spec ?? old).name;
    changes.push({ id, name, kind: !old ? 'added' : !spec ? 'removed' : 'edited' });
    if (spec) updated.push(spec);
    for (const actor of state.actors) {
      const was = standing(actor, old), now = standing(actor, spec);
      // Interest history rolls off after a week. Pin existing completed work
      // once, including progress below the first rank. Never add it twice.
      const prior = !old && !actor.skillProgress?.[id] && progress(actor, spec).counts;
      if (prior?.practice) {
        if (!carry.has(actor.id)) carry.set(actor.id, {});
        const minute = Math.max(0, ...(actor.interestHistory?.sessions ?? []).filter(s => s.key === spec.pastime).map(s => s.minute ?? 0));
        carry.get(actor.id)[id] = { counts: prior, minute };
        const evidence = prior.practice + (prior.practice === 1 ? ' session' : ' sessions') + (prior.finished ? ' · ' + prior.finished + ' finished' : '');
        impact.push({ name: actor.name, skill: name, before: was, after: now + ' · ' + evidence });
      } else if (was !== now && (old || now !== 'No milestone') && (spec || was !== 'No milestone'))
        impact.push({ name: actor.name, skill: name, before: was, after: now });
      const a = actor.action;
      if (a?.kind === 'pastime' && a.pastime === old?.pastime && a.remaining > 0 && old?.practice &&
          !isDeepStrictEqual(old.practice, spec?.practice)) busy.push(actor.name);
      if (['skill', 'skillWork'].includes(a?.kind) && a.skill === id && a.remaining > 0) {
        const field = a.kind === 'skillWork' ? 'benefit' : 'activity';
        const previous = old?.nodes.find(n => n.id === a.node)?.[field];
        const current = spec?.nodes.find(n => n.id === a.node)?.[field];
        if (!current || !isDeepStrictEqual(previous, current) || !progress(actor, spec).earned.has(a.node)) busy.push(actor.name);
      }
    }
  }
  return { changes, impact, busy, updated, carry: [...carry].map(([id, entries]) => ({ id, entries })) };
}

async function prepare(db, state, input) {
  const { restore, id, version, library } = input;
  let next;
  if (library !== undefined) {
    check(Array.isArray(library) && library.length > 0 && library.length <= skillLibrary.length &&
      library.every(validId) && new Set(library).size === library.length, 'Choose distinct skills from the library.');
    const selected = libraryOptions(state, await savedDrafts(db)).filter(item => library.includes(item.definition.id));
    check(selected.length === library.length, 'Unknown skill in the library.');
    check(selected.every(item => item.status === 'available'), 'A selected skill is in use. Reload the library and review the selection.', 409);
    const sites = places(state.map);
    next = state.definitions.concat(selected.map(item => validateDefinition(item.definition, sites, state.world)));
    validateCatalog(next);
  } else if (restore != null) {
    check(id === undefined && version === undefined && Number.isInteger(restore) && restore >= 0 && restore < state.revision, 'Choose an earlier skill revision.');
    const { rows: [row] } = await db.query('SELECT definitions FROM dalecrest.skill_revisions WHERE revision=$1', [restore]);
    check(row, 'That revision was not found.', 404);
    next = row.definitions;
    const sites = places(state.map);
    for (const spec of next) validateDefinition(spec, sites,state.world);
    validateCatalog(next);
  } else {
    const draft = await draftFor(db, id, version);
    check(draft, 'Save the draft before testing.', 409);
    check(draft.base_revision === state.revision, 'The published trees changed. Review and save the draft again.', 409);
    next = edited(state, draft.definition);
  }
  const catalog = new Map(next.map(spec => [spec.id,spec]));
  checkFarmSkills(state.world.agriculture,catalog);
  checkBuildingSkills(state.world.buildingPlan,catalog);
  checkFairSkills(state.world.fairPlan,catalog);
  checkFairSkills(state.world.fairSeasonPlan,catalog);
  const diff = compare(state, next);
  if (!diff.changes.length && id) diff.updated.push(next.find(s => s.id === id));
  // JSONB returns a stable key order. Include eligibility changes so a test
  // cannot silently approve newly affected residents between village ticks.
  const fingerprint = createHash('sha256').update(JSON.stringify([state.revision, state.world.catalogRevision, id, version, restore, next, diff.impact, diff.carry])).digest('hex');
  return { next, ...diff, fingerprint };
}

async function testChange(db, state, planned, operator) {
  const { changes, impact, busy, updated, fingerprint } = planned;
  const trials = updated.flatMap(spec => trialTree(state.map, spec, planned.next ?? state.definitions,state.world.customCommodities));
  const warnings = [];
  if (!skillsOn(state.world)) warnings.push('Happenings and Interests must be on for residents to use skills.');
  if (busy.length) warnings.push('Wait for these residents to finish before publishing: ' + busy.join(', ') + '.');
  if (changes.some(c => c.kind === 'removed')) warnings.push('Restoring hides removed trees. Residents retain their evidence.');
  if (changes.some(c => [state.definitions, planned.next].some(list => list.find(s => s.id === c.id)?.nodes.some(n => n.benefit))))
    warnings.push('Tests supply materials and any required tools and buildings. Publishing leaves existing stock, tools, motions and construction in place.');
  const passed = trials.every(row => row.passed);
  if (!passed) warnings.push('A milestone, guest action or shared benefit could not be completed. Review its requirements.');
  const result = { changes, impact, trials, warnings, residents: state.actors.length, minute: state.world.minute };
  if (!changes.length) return { ...result, token: null };
  const token = randomUUID();
  await db.query(`INSERT INTO dalecrest.skill_tests(operator,token,fingerprint,tested_at) VALUES ($1,$2,$3,now())
    ON CONFLICT (operator) DO UPDATE SET token=excluded.token, fingerprint=excluded.fingerprint, tested_at=now()`,
  [operator, token, passed ? fingerprint : 'failed']);
  return { ...result, token: passed ? token : null };
}

async function publish(db, state, input, planned, operator) {
  const { next, busy, fingerprint, carry } = planned;
  const reason = typeof input.reason === 'string' && input.reason.trim();
  check(reason && reason.length <= 300 && !/[\p{Cc}<>]/u.test(reason), 'Give a short publication reason (up to 300 characters).');
  check(!busy.length, 'Wait until the affected activity has ended, then try again.', 409);
  const { rows: [test] } = await db.query(`SELECT token, fingerprint FROM dalecrest.skill_tests WHERE operator=$1
    AND tested_at > now() - interval '30 minutes' FOR UPDATE`, [operator]);
  check(test && test.token === input.token && test.fingerprint === fingerprint,
    'Test this exact change and review the current resident impact before publishing.', 409);
  const { world } = state;
  if (!state.revision) {
    await db.query(`INSERT INTO dalecrest.skill_revisions(revision,definitions,minute,operator,reason)
      VALUES (0,$1,$2,'system','Original skill catalog')`, [JSON.stringify(state.definitions), world.minute]);
  }
  for (const spec of next) {
    await db.query('INSERT INTO dalecrest.skill_sources(id,pastime) VALUES ($1,$2) ON CONFLICT (id) DO NOTHING', [spec.id, spec.pastime]);
  }
  if (carry.length) await db.query(`UPDATE dalecrest.actors a SET state=jsonb_set(a.state, '{skillProgress}',
    coalesce(nullif(a.state->'skillProgress', 'null'::jsonb), '{}'::jsonb) || c.entries)
    FROM jsonb_to_recordset($1::jsonb) AS c(id text, entries jsonb) WHERE a.id=c.id`, [JSON.stringify(carry)]);
  world.skillDefinitions = next;
  world.skillRevision = state.revision + 1;
  const change = input.library ? 'Library · ' + input.library.length + (input.library.length === 1 ? ' skill' : ' skills') : input.id;
  await db.query(`INSERT INTO dalecrest.skill_revisions(revision,definitions,minute,operator,reason,skill_id,restored)
    VALUES ($1,$2,$3,$4,$5,$6,$7)`, [world.skillRevision, JSON.stringify(next), world.minute, operator, reason, change, input.restore]);
  await db.query('UPDATE dalecrest.world SET state=$1 WHERE id=1', [world]);
  if (input.id) await db.query('DELETE FROM dalecrest.skill_drafts WHERE id=$1', [input.id]);
  await db.query('DELETE FROM dalecrest.skill_tests WHERE operator=$1', [operator]);
  state.revision = world.skillRevision;
  state.definitions = next;
  state.reserved.push(...next);
}

// The catalog host opens one transaction per command. Never hold the village
// row for a rehearsal. Publication locks the same row as the minute writer.
export async function runSkillCommand(db, command, input, operator) {
  check(typeof operator === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(operator), 'Sign in as an operator.', 403);
  check(input && typeof input === 'object' && !Array.isArray(input), 'Invalid skill request.');
  if (input.library !== undefined) check(['skills-test', 'skills-publish'].includes(command) &&
    [input.id, input.version, input.restore, input.definition].every(v => v === undefined),
    'Choose either library skills, a single tree or an earlier revision.');
  const state = await context(db, ['skills-save', 'skills-discard', 'skills-publish'].includes(command));
  if (command === 'skills-config') return config(db, state);
  check(state.revision === input.expected, 'The active skill revision changed. Refresh Skills and review the draft.', 409);
  if (command === 'skills-save') await save(db, state, input, operator);
  else if (command === 'skills-discard') {
    check(await draftFor(db, input.id, input.version), 'Draft not found.', 404);
    await db.query('DELETE FROM dalecrest.skill_drafts WHERE id=$1', [input.id]);
  } else {
    check(['skills-test', 'skills-publish'].includes(command), 'Unknown skill operation.');
    if (command === 'skills-test' && input.version === 0 && input.restore == null) {
      const active = state.definitions.find(s => s.id === input.id);
      check(active, 'Choose a published skill or save a new draft first.');
      return testChange(db, state, { changes: [], impact: [], busy: [], updated: [active] }, operator);
    }
    const planned = await prepare(db, state, input);
    if (command === 'skills-test') return testChange(db, state, planned, operator);
    check(planned.changes.length, 'These trees are already active.', 409);
    await publish(db, state, input, planned, operator);
  }
  return config(db, state);
}
