// A controlled rehearsal, independent of the live clock, planner and residents.
// Feed completed evidence through the same evaluator as the simulation. For
// each unlocked social action, also try a fresh invitation with a willing guest.
import { progress, recordSkill } from './engine/skills.mjs';
import { skillChoices, performMinute, finishPerformance } from './engine/skill-actions.mjs';
import { matterChoices, finishMatter } from './engine/happenings.mjs';
import { pastimeChoices, finishPastime } from './engine/pastimes.mjs';
import { place } from './engine/roads.mjs';
import { weatherAt } from './engine/seasons.mjs';

function participant(id, target, [x, y]) {
  return { id, name: id, traits: [], memories: [], relationships: {}, position: { x, y },
    needs: { hunger: 10, cold: 0, fatigue: 10, tedium: 50, loneliness: 25 },
    action: { kind: 'waiting', phase: 'waiting', remaining: 0, target } };
}

function rehearsePractice(map, spec) {
  const p = spec.practice;
  const home = map.places.find(s => s.kind === 'cottage' && s.stage === 2)?.id;
  const target = p.place === 'home' ? home : p.place;
  const site = place(map, target);
  if (!site) return false;
  const host = participant('Learner', target, site.at);
  host.home = home;
  const world = { happenings: true, interests: true, seed: 7, skillDefinitions: [spec], skillRevision: 1 };
  const state = { world, map, actors: [host] };
  let offer;
  for (let day = 30; !offer && day < 120; day++) {
    world.minute = day * 1440 + p.hours[0] * 60;
    host.lastWorkDay = day;
    // Make the new activity due for the normal exploration slot.
    host.interestHistory = { sessions: [], introductions: {}, decisions: [1, 2, 3].map(n =>
      ({ minute: world.minute - n * 180, eligible: [spec.pastime], shown: [] })) };
    pastimeChoices(host, state, (id, a) => { if (a.pastime === spec.pastime) offer = a; });
  }
  if (!offer || offer.target !== target || offer.remaining !== p.minutes) return false;
  host.action = { ...offer, phase: 'working', remaining: 0 };
  world.minute += p.minutes;
  finishPastime(host, state, () => {});
  return progress(host, spec).counts.practice === 1;
}

function rehearse(map, spec, node, actor) {
  const a = node.activity, target = a.place ?? 'green', location = place(map, target);
  if (!location) return false;
  const host = participant('Host', target, location.at), guest = participant('Guest', target, location.at);
  host.relationships[guest.id] = 100;
  host.skillProgress = structuredClone(actor.skillProgress);
  const world = { happenings: true, interests: true, seed: 7, skillDefinitions: [spec], skillRevision: 1 };
  const state = { world, map, actors: [host, guest] };
  let offer;
  // Rotate through the ordinary menu and look for a dry window when required.
  for (let day = 30; !offer && day < 120; day++) {
    host.lastWorkDay = day;
    world.minute = day * 1440 + 60 * a.hours[0];
    if (a.fair) {
      const sky = weatherAt(world.minute, map.seed);
      if (sky.rain || sky.snow) continue;
    }
    skillChoices(host, state, (id, action) => { if (action.node === node.id) offer = action; });
  }
  if (!offer) return false;
  const before = progress(host, spec).counts[node.id] ?? 0;
  host.action = { ...offer, phase: 'working' };
  if (!performMinute(host, state)) return false;
  let join;
  matterChoices(guest, state, (id, action) => { if (action.response === 'join') join = action; });
  if (!join) return false;
  guest.action = { ...join, phase: 'working', remaining: 0 };
  world.minute += a.round;
  host.action.remaining -= a.round;
  finishMatter(guest, state, () => {});
  world.minute += host.action.remaining;
  host.action.remaining = 0;
  finishPerformance(host, state, () => {});
  return progress(host, spec).counts[node.id] === before + 1;
}

export function trialTree(map, spec) {
  const actor = {};
  let steps = 0;
  const trials = [];
  if (spec.practice) trials.push({ skill: spec.name, milestone: 'Practice routine', steps: 1,
    passed: rehearsePractice(map, spec), actions: ['Practising ' + spec.name] });
  for (const node of spec.nodes) {
    // Earlier milestones have already been exercised. Reuse their evidence
    // across branches. One completed piece is also one practice session.
    const counts = progress(actor, spec).counts;
    const pieces = Math.max(0, (node.needs.finished ?? 0) - counts.finished);
    const sittings = Math.max(pieces, (node.needs.practice ?? 0) - counts.practice);
    for (let i = 0; i < sittings; i++) recordSkill(actor, spec, ++steps, 'practice', i < pieces);
    for (const [key, n] of Object.entries(node.needs)) {
      if (key === 'practice' || key === 'finished') continue;
      for (let i = counts[key] ?? 0; i < n; i++) recordSkill(actor, spec, ++steps, key);
    }
    const earned = progress(actor, spec).earned.has(node.id);
    const passed = earned && (!node.activity || rehearse(map, spec, node, actor));
    trials.push({ skill: spec.name, milestone: node.name, steps, passed,
      actions: node.activity && passed ? [node.activity.label] : [] });
  }
  return trials;
}
