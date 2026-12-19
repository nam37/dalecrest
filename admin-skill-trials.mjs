// A controlled rehearsal, independent of the live clock, planner and residents.
// Feed completed evidence through the same evaluator as the simulation. For
// each unlocked social action, also try a fresh invitation with a willing guest.
import { progress, recordSkill, unlockLabels } from './engine/skills.mjs';
import { skillWorkChoices, finishSkillWork } from './engine/skill-work.mjs';
import { civicChoices, enactCivicChoice } from './engine/civic-news.mjs';
import { commodities } from './engine/commodities.mjs';
import { normalizeFreshFood } from './engine/fresh-food.mjs';
import { preservedRoom } from './engine/foraging.mjs';
import { heldForPreserving } from './engine/households.mjs';
import { skillChoices, performMinute, finishPerformance } from './engine/skill-actions.mjs';
import { matterChoices, finishMatter } from './engine/happenings.mjs';
import { pastimeChoices, finishPastime } from './engine/pastimes.mjs';
import { place } from './engine/roads.mjs';
import { weatherAt } from './engine/seasons.mjs';
import { dateOf } from './engine/calendar.mjs';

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

// Test the reservation independently of the date selected for making
// a batch. A recipe may also be usable outside its reserved months.
function rehearseReservation(world, key, reservation) {
  const trial = { ...world, supplies: { ...world.supplies } };
  const state = { world: trial, actors: [] };
  for (let i = 0; i < 12; i++) {
    // The calendar starts on 1 August. Sample a midday in every month.
    trial.minute = (15 + 30 * i) * 1440 + 720;
    const active = reservation.months.includes(dateOf(trial.minute).month);
    const extra = preservedRoom(state, true, key) - preservedRoom(state, true);
    if (extra !== (active ? reservation.portions : 0)) return false;
    if (active && reservation.hold) {
      const { crop, portions } = reservation.hold;
      trial.supplies[crop] = portions;
      trial.freshFood = {};
      normalizeFreshFood(trial);
      if (heldForPreserving(trial, crop) !== portions) return false;
    }
  }
  return true;
}

// Each trial gets a private store and a fresh opportunity to propose a
// workshop, even if a real one already exists in the running village.
function rehearseBenefit(map, definitions, spec, node, learner, customCommodities, workshop = !!node.benefit.building) {
  const b = node.benefit, key = spec.id + '/' + node.id;
  const location = place(map, b.place ?? 'green');
  if (!location) return false;
  const actor = participant('Maker', location.id, location.at);
  actor.skillProgress = structuredClone(learner.skillProgress);
  actor.home = map.places.find(p => p.kind === 'cottage' && p.stage === 2)?.id;
  const world = { happenings: true, interests: true, minute: 600, skillDefinitions: definitions,
    proposals: [], projects: [], cooldown: {}, strain: {}, condition: {},
    supplies: Object.fromEntries(Object.keys(commodities).map(id => [id, 0])),
    capacity: Object.fromEntries(Object.entries(commodities).map(([id, item]) => [id, item.capacity])) };
  world.customCommodities = customCommodities;
  for (const food of Object.values(customCommodities ?? {})) {
    world.supplies[food.id] = 0;
    world.capacity[food.id] = food.capacity;
  }
  const sites = map.places.filter(p => !p.skillBuilding);
  const state = { world, actors: [actor], map: { ...map, places: sites } };
  if (b.reservation && !rehearseReservation(world, key, b.reservation)) return false;
  if (b.kind === 'building') {
    const menu = new Map();
    civicChoices(actor, state, menu);
    const offer = [...menu.values()].find(a => a.verb === 'raise' && a.proposalKey === 'workshop:' + key);
    if (!offer) return false;
    actor.action = { ...offer, phase: 'working', remaining: 0 };
    enactCivicChoice(actor, state, () => {});
    const terms = world.proposals[0]?.workshop;
    return terms?.skillBuilding === key && terms.wood === b.wood && terms.need === b.shifts;
  }
  const upgrade = workshop && b.upgrade;
  const minutes = upgrade?.minutes ?? b.minutes;
  const expiring = b.policy?.expiresHours * 60 > minutes;
  const keep = b.policy?.keep ?? 0, inputs = Object.entries(b.inputs);
  const room = Array(13).fill(world.capacity[b.output]);
  if (b.output === 'preserved') {
    for (const tree of definitions) for (const other of tree.nodes) {
      if (tree.id === spec.id && other.id === node.id) continue;
      const reservation = other.benefit?.reservation;
      if (reservation) for (const month of reservation.months) room[month] -= reservation.portions;
    }
  }
  let batches = upgrade?.batches ?? 1;
  if (b.output) batches = Math.min(batches,
    ...inputs.map(([id, n]) => Math.floor((world.capacity[id] - keep) / n)));
  if (b.tool) {
    const [tree, milestone] = b.tool.split('/');
    const uses = definitions.find(d => d.id === tree)?.nodes.find(n => n.id === milestone)?.benefit?.uses;
    if (!uses) return false;
    batches = Math.min(batches, uses);
  }
  // Noon starts a three-hour weather spell, long enough for the entire shift.
  for (let day = 0; ; day++) {
    if (day === 732) return false;
    world.minute = day * 1440 + 720;
    const month = dateOf(world.minute).month;
    if (!expiring && b.policy?.lowWood == null && b.policy?.months && !b.policy.months.includes(month)) continue;
    if (b.output && room[month] < b.quantity) continue;
    if (b.fair && !workshop) {
      const sky = weatherAt(world.minute, map.seed);
      if (sky.rain || sky.snow) continue;
    }
    if (b.output) batches = Math.min(batches, Math.floor(room[month] / b.quantity));
    break;
  }
  if (b.tool) world.skillTools = { [b.tool]: { uses: batches, makerName: 'Neighbour', name: 'Trial tool' } };
  for (const [id, n] of inputs) world.supplies[id] = Math.max(n * batches + keep, b.policy?.surplus ?? 0);
  const before = { ...world.supplies };
  normalizeFreshFood(world);
  if (expiring) world.freshFood[inputs[0][0]][0].expires = world.minute + minutes + 1;
  if (workshop) sites.push({ ...location, id: 'trial-workshop', kind: 'workshop', skillBuilding: b.building });
  let offer;
  if (keep) {
    const [id, n] = inputs[0];
    world.supplies[id] = keep + n - 1;
    skillWorkChoices(actor, state, (_, action) => { offer = action; }, key);
    if (offer) return false;
    world.supplies[id] = before[id];
  }
  skillWorkChoices(actor, state, (_, action) => { offer = action; }, key);
  const trigger = b.policy && (expiring ? 'expiry' : b.policy.lowWood != null ? 'fuel' : 'surplus');
  if (!offer || offer.remaining !== minutes || (offer.batches ?? 1) !== batches ||
      offer.trigger !== trigger || Boolean(offer.upgraded) !== Boolean(upgrade) ||
      offer.target !== (workshop ? 'trial-workshop' : location.id)) return false;
  actor.action = { ...offer, phase: 'working', remaining: 0 };
  world.minute += minutes;
  let delta;
  if (!finishSkillWork(actor, state, (_, __, ___, outcome) => { delta = outcome.stockDelta; }) ||
      inputs.some(([id, n]) => world.supplies[id] !== before[id] - n * batches || delta?.[id] !== -n * batches)) return false;
  if (b.kind === 'tool') return world.skillTools?.[key]?.uses === b.uses;
  return world.supplies[b.output] === b.quantity * batches && delta[b.output] === b.quantity * batches &&
    (!b.tool || world.skillTools[b.tool].uses === 0);
}

export function trialTree(map, spec, definitions = [spec], customCommodities) {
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
    const passed = earned && (!node.activity || rehearse(map, spec, node, actor)) &&
      (!node.benefit || (rehearseBenefit(map, definitions, spec, node, actor, customCommodities) &&
        (!node.benefit.upgrade || rehearseBenefit(map, definitions, spec, node, actor, customCommodities, false))));
    trials.push({ skill: spec.name, milestone: node.name, steps, passed,
      actions: passed ? unlockLabels(node) : [] });
  }
  return trials;
}
