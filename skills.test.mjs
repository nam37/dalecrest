import assert from 'node:assert/strict';
import test from 'node:test';
import { availableActions, createVillage, startChosen, stepVillage } from './sim.mjs';
import { compileSkills, progress, recordSkill, skillProfile, skills } from './engine/skills.mjs';
import { finishPastime, pastimeContext } from './engine/pastimes.mjs';
import { introduce } from './engine/interests.mjs';
import { clearHappenings } from './engine/happenings.mjs';
import { shapeActionMenu } from './engine/action-menu.mjs';
import { routineOf } from './engine/standing.mjs';
import { publicResident } from './village-feed.mjs';
import { residentActivity, toolFor } from './public/resident-pose.js';
import { residentCaption } from './public/card.js';

const pipe = skills.get('pipe'), day = 1440;
const base = createVillage(26111, { happenings: true, interests: true });
function fixture(n = 11) {
  const state = structuredClone(base), [host, guest] = state.actors;
  state.world.minute = 2390;
  const [x, y] = state.map.places.find(p => p.id === 'green').at;
  for (const p of [host, guest]) {
    p.position = { x, y };
    Object.assign(p.needs, { hunger: 15, cold: 0, fatigue: 10 });
    p.action = { kind: 'waiting', phase: 'waiting', since: state.world.minute, target: 'green', remaining: 0 };
  }
  host.pastimes = { n: { pipe: n }, work: {}, best: {} };
  return { state, host, guest };
}
const advance = (state, minutes) => stepVillage(state, { minutes, externalActions: true });
function find(actor, state, prefix) {
  const d = {}, choices = availableActions(actor, state, d);
  return [...shapeActionMenu(actor, state, choices, d.ownTrade).menu.keys()].find(id => id.startsWith(prefix));
}
function choose(actor, state, prefix) {
  const id = find(actor, state, prefix);
  assert.ok(id, 'expected ' + prefix);
  assert.ok(startChosen(actor, state, id, { id: 'trace-' + state.world.minute }));
  assert.equal(startChosen(actor, state, id, { id: 'retry' }), null);
  return actor.action;
}

test('a second tree branches, rejoins and uses finished work without changing the evaluator', () => {
  const carving = { id: 'carving', name: 'Carving', pastime: 'whittle', nodes: [
    { id: 'cut', name: 'Make a cut', needs: { practice: 1 } },
    { id: 'spoon', name: 'Carve a spoon', after: ['cut'], needs: { finished: 1 } },
    { id: 'figure', name: 'Carve a figure', after: ['cut'], needs: { practice: 2 } },
    { id: 'set', name: 'Make a set', after: ['spoon', 'figure'], needs: { finished: 1 }, rank: 'Skilled' },
  ] };
  const spec = compileSkills([pipe, carving]).get('carving'), p = {};
  assert.equal(recordSkill(p, spec, 1, 'practice')[0].id, 'cut');
  assert.deepEqual(progress(p, spec).next.map(n => n.node.id), ['spoon', 'figure']);
  assert.deepEqual(recordSkill(p, spec, 2, 'practice').map(n => n.id), ['figure']);
  assert.deepEqual(recordSkill(p, spec, 3, 'practice', true).map(n => n.id), ['spoon', 'set']);
  assert.equal(progress(p, spec).level, 'Skilled');
  assert.equal(recordSkill(p, spec, 3, 'practice', true), undefined);
  assert.equal(recordSkill(p, spec, 2, 'practice'), undefined);
  assert.equal(progress(p, spec).counts.finished, 1);
  assert.throws(() => compileSkills([pipe, pipe]), /duplicate/);
  assert.throws(() => compileSkills([{ ...carving, nodes: carving.nodes.slice(1) }]), /prerequisite/);
  assert.throws(() => compileSkills([{ ...carving, nodes: [{ ...carving.nodes[0], needs: { pretend: 1 } }] }]), /evidence/);
});

test('curiosity and returns fade independently of earned ability, without adding overlapping evidence', () => {
  const { state } = fixture(4), { world } = state;
  const host = state.actors.find(p => p.id === 'mabel');
  host.pastimes = { n: { pipe: 4 }, best: {}, work: {} };
  host.action = { kind: 'waiting', phase: 'waiting', since: world.minute, target: host.home, remaining: 0 };
  introduce(host, 'pipe', world.minute, 'Heard a tune.');
  assert.equal(skillProfile(host, world.minute)[0].interest, 'Curious');
  host.interestHistory.sessions.push({ key: 'pipe', minute: world.minute - day });
  const id = find(host, state, 'pastime:pipe:');
  assert.ok(id);
  assert.equal(find(host, state, 'skill:pipe:'), undefined);
  assert.match(JSON.stringify(pastimeContext(host, world, availableActions(host, state))), /1 practice session to go/);
  assert.equal(host.skillProgress, undefined);
  choose(host, state, id);
  advance(state, 1);
  assert.equal(progress(host, pipe).counts.practice, 4);
  host.action = { kind: 'pastime', pastime: 'pipe', target: host.home };
  finishPastime(host, state, () => {});
  finishPastime(host, state, () => {});
  assert.equal(host.pastimes.n.pipe, 5);
  const shown = publicResident(host, world);
  assert.equal(shown.skillProgress, undefined);
  assert.equal(shown.skills[0].interest, 'Interested');
  assert.equal(shown.skills[0].level, 'Hobbyist');
  assert.equal(shown.skills[0].unlocked.length, 1);
  const [later] = skillProfile(JSON.parse(JSON.stringify(host)), world.minute + 8 * day);
  assert.equal(later.interest, null);
  assert.equal(later.level, 'Hobbyist');
  assert.match(later.evidence, /^5 practice/);
});

test('practice gates independent choices and stale offers are rejected', () => {
  const { host, state } = fixture(5);
  assert.ok(find(host, state, 'skill:pipe:tune:'));
  assert.equal(find(host, state, 'skill:pipe:dance:'), undefined);
  host.pastimes.n.pipe = 11;
  const id = find(host, state, 'skill:pipe:dance:');
  assert.ok(id);
  state.world.minute = 950; // rain
  assert.equal(startChosen(host, state, id, { id: 'rain' }), null);
  state.world.minute = 2390;
  host.needs.hunger = 55;
  assert.equal(find(host, state, 'skill:'), undefined);
  host.needs.hunger = 15;
  host.helpBook = { task: { status: 'accepted', helperId: host.id, due: 2600 } };
  assert.equal(find(host, state, 'skill:'), undefined);
  delete host.helpBook;
  state.world.skillsEnabled = false;
  assert.equal(find(host, state, 'skill:'), undefined);
  assert.equal(publicResident(host, state.world).skills, undefined);
});

test('a dance needs willing guests, survives reload and credits each performance only once', () => {
  const { host, state, guest } = fixture();
  const action = choose(host, state, 'skill:pipe:dance:');
  assert.equal(routineOf(action, state.world.minute), null);
  advance(state, 1);
  assert.equal(toolFor(residentActivity(host, false)), 'pipe');
  assert.match(residentCaption(host).why, /11 completed practice sessions/);
  const key = 'matter:' + action.performance + ':';
  assert.equal(guest.action.kind, 'waiting');
  const join = choose(guest, state, key + 'join');
  advance(state, 1);
  assert.equal(residentActivity(guest, false).job, 'dance');
  const saved = JSON.parse(JSON.stringify(state)), [p, q] = saved.actors;
  advance(saved, join.remaining);
  assert.ok(q.interestHistory.introductions.pipe);
  assert.equal(progress(q, pipe).counts.practice, 0);
  assert.ok(find(q, saved, key + 'leave'));
  choose(q, saved, key + 'ask');
  const events = advance(saved, p.action.remaining + 2);
  const end = events.filter(e => e.outcome?.guests === 1 && e.outcome.node === 'dance');
  assert.equal(end.length, 1);
  assert.equal(end[0].outcome.actionTraceId, 'trace-2390');
  assert.equal(progress(p, pipe).counts.dance, 1);
  assert.equal(progress(p, pipe).counts.practice, 11);
  assert.equal(find(q, saved, key), undefined);
  assert.ok(Object.values(saved.world.haps.matters).some(m => m.kind === 'skillRequest'));
  assert.equal(progress(p, pipe).level, 'Skilled');
  recordSkill(p, pipe, 3000, 'dance');
  recordSkill(p, pipe, 3200, 'dance');
  assert.equal(progress(p, pipe).level, 'Mastered');
});

test('a private tune can be declined, and an interrupted party gives no credit', () => {
  const { host, state, guest } = fixture();
  const action = choose(host, state, 'skill:pipe:tune:');
  advance(state, 1);
  const key = 'matter:' + action.performance + ':';
  choose(guest, state, key + 'decline');
  advance(state, 1);
  assert.equal(find(guest, state, key), undefined);
  advance(state, action.remaining);
  assert.equal(progress(host, pipe).counts.tune, undefined);
  assert.equal(guest.interestHistory?.introductions.pipe, undefined);
  const other = fixture();
  const dance = choose(other.host, other.state, 'skill:pipe:dance:');
  advance(other.state, 1);
  choose(other.guest, other.state, 'matter:' + dance.performance + ':join');
  clearHappenings(other.state.world, other.state.actors);
  advance(other.state, 65);
  assert.equal(other.host.skillProgress, undefined);
  assert.equal(other.guest.interestHistory?.introductions.pipe, undefined);
});

test('a friend who cannot finish work before the tune ends is left to work', () => {
  const { state, host, guest } = fixture();
  host.relationships = { [guest.id]: 55 };
  guest.action = { kind: 'work', phase: 'working', target: 'green', remaining: 70 };
  assert.equal(find(host, state, 'skill:pipe:tune:'), undefined);
  guest.action.remaining = 12;
  assert.ok(find(host, state, 'skill:pipe:tune:'));
});

test('PostgreSQL restores skill evidence and both public views agree after restart',
  { skip: !process.env.DALECREST_TEST_ADMIN_URL }, async () => {
    const { default: pg } = await import('pg');
    const { randomUUID } = await import('node:crypto');
    const { writeResident, readResident } = await import('./resident-store.mjs');
    const { recordPage } = await import('./record-pages.mjs');
    const url = new URL(process.env.DALECREST_TEST_ADMIN_URL);
    const admin = new pg.Client({ connectionString: url.href });
    const name = 'dalecrest_skills_' + randomUUID().replaceAll('-', '');
    await admin.connect();
    let db, created = false;
    try {
      await admin.query('CREATE DATABASE ' + name);
      created = true;
      url.pathname = '/' + name;
      Object.assign(process.env, { DATABASE_URL: url.href, VILLAGE_HAPPENINGS: '1', VILLAGE_INTERESTS: '1' });
      db = await import('./db.mjs');
      await db.initialize();
      const a = await readResident(db.pool, 'agnes');
      a.pastimes = { n: { pipe: 11 }, work: {}, best: {} };
      a.interestHistory = { decisions: [], introductions: {}, sessions: [{ key: 'pipe', minute: 320 }] };
      recordSkill(a, pipe, 400, 'dance');
      await writeResident(db.pool, a);
      await db.initialize();
      const saved = await readResident(db.pool, a.id);
      assert.deepEqual(saved.skillProgress, a.skillProgress);
      const page = await recordPage(db.pool, { kind: 'residents', id: a.id }, new URLSearchParams('at=420'));
      const shown = publicResident(saved, (await db.snapshot()).world);
      assert.deepEqual(page.body.person.skills, shown.skills);
      assert.equal(shown.skills[0].level, 'Skilled');
      assert.match(shown.skills[0].next[0], /2 dances with guests/);
      assert.equal(page.body.person.skillProgress, undefined);
    } finally {
      if (db) await db.pool.end();
      if (created) await admin.query('DROP DATABASE ' + name);
      await admin.end();
    }
  });
