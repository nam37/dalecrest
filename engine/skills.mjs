import { skillDefinitions } from './skill-catalog.mjs';
import { dateOf } from './calendar.mjs';

const DAY = 1440;
const validId = id => typeof id === 'string' && /^[a-z][a-zA-Z0-9_-]*$/.test(id) && !(id in Object.prototype);
const count = n => Number.isSafeInteger(n) && n > 0 ? n : 0;

// Validate once, before a bad reference can leave a saved village with an
// impossible goal. Parents precede their children, so cycles cannot compile.
export function compileSkills(definitions) {
  const catalog = new Map(), sources = new Set();
  for (const spec of definitions) {
    const { id, name, pastime, nodes, legacyCounter } = spec;
    if (!validId(id) || catalog.has(id) || !name || !validId(pastime) || sources.has(pastime) ||
        (legacyCounter != null && !validId(legacyCounter)) || !Array.isArray(nodes) || !nodes.length)
      throw Error('Invalid or duplicate skill: ' + id);
    const seen = new Set(), metrics = new Set(['practice', 'finished']);
    for (const node of nodes) {
      const { id: key, after = [], needs, activity: a } = node;
      const fail = reason => { throw Error(id + '/' + key + ': ' + reason); };
      if (!validId(key) || !node.name || seen.has(key) || ['practice', 'finished'].includes(key)) fail('invalid or duplicate milestone');
      if (!Array.isArray(after) || after.some(parent => !seen.has(parent))) fail('unknown or forward prerequisite');
      if (!needs || !Object.keys(needs).length || Object.entries(needs).some(([k, n]) => !metrics.has(k) || !count(n)))
        fail('unknown evidence or invalid threshold');
      if (node.rank && !['Hobbyist', 'Skilled', 'Mastered'].includes(node.rank)) fail('unknown rank');
      if (node.achievement && (!node.achievement.text || !count(node.achievement.hours) || !node.achievement.pride))
        fail('invalid achievement');
      if (a) {
        if (!['friend', 'nearby'].includes(a.audience) || !a.label || !a.doing || !a.join ||
            !count(a.minutes) || !count(a.round) || a.minutes <= a.round + 1 ||
            !Array.isArray(a.hours) || a.hours.length !== 2 || !(0 <= a.hours[0] && a.hours[0] < a.hours[1] && a.hours[1] <= 24) ||
            (a.audience === 'friend' && (a.place || !Number.isFinite(a.warmth) || a.warmth < 0 || a.warmth > 100)) ||
            (a.audience === 'nearby' && (!a.place || !count(a.reach)))) fail('invalid social activity');
        metrics.add(key);
      }
      seen.add(key);
    }
    sources.add(pastime);
    catalog.set(id, spec);
  }
  return catalog;
}

export const skills = compileSkills(skillDefinitions);
const indexPastimes = catalog => new Map([...catalog.values()].map(s => [s.pastime, s]));
export const byPastime = indexPastimes(skills);
const defaults = { catalog: skills, pastimes: byPastime };
const indexes = new WeakMap();

// Published arrays are replaced as a unit. Revisions are local to a world,
// so two snapshots at the same revision must never share a compiled index.
function indexesFor(world) {
  const definitions = world?.skillDefinitions;
  if (definitions == null) return defaults;
  const revision = world.skillRevision ?? 0;
  const cached = indexes.get(world);
  if (cached?.definitions === definitions && cached.revision === revision) return cached;
  const catalog = compileSkills(definitions);
  const result = { definitions, revision, catalog, pastimes: indexPastimes(catalog) };
  indexes.set(world, result);
  return result;
}

export const catalogFor = world => indexesFor(world).catalog;
export const pastimesFor = world => indexesFor(world).pastimes;
export const skillsOn = world => world?.happenings && world.interests && world.skillsEnabled !== false;

// A reserved portion already on the shelf (or claimed by a cook) counts
// towards its own quota. Drawing it for a meal releases that slot again.
export function shelfReservations(world, owner) {
  if (!skillsOn(world) || !world.skillDefinitions) return;
  let slots, month;
  for (const tree of catalogFor(world).values()) for (const node of tree.nodes) {
    const r = node.benefit?.reservation;
    if (!r) continue;
    const key = tree.id + '/' + node.id;
    if (key !== owner && r.months.includes(month ??= dateOf(world.minute).month))
      (slots ??= new Map()).set(key, r.portions);
  }
  if (slots) for (const batch of world.freshFood?.preserved ?? []) {
    if (slots.has(batch.recipe)) slots.set(batch.recipe, Math.max(0, slots.get(batch.recipe) - batch.quantity));
  }
  return slots;
}

function evidence(actor, spec) {
  const saved = actor.skillProgress?.[spec.id];
  if (saved) return saved.counts;
  // The lifetime counter and recent history overlap. Never add them, or
  // infer a number of days, dates or performances from a lifetime total.
  const rows = actor.interestHistory?.sessions?.filter(s => s.key === spec.pastime) ?? [];
  return { practice: Math.max(count(actor.pastimes?.n?.[spec.legacyCounter]), rows.length),
    finished: rows.filter(s => s.finished).length };
}

export function progress(actor, spec) {
  const counts = evidence(actor, spec), earned = new Set(), next = [];
  let level = null;
  for (const node of spec.nodes) {
    if (node.after?.some(key => !earned.has(key))) continue;
    const missing = Object.entries(node.needs).filter(([key, n]) => count(counts[key]) < n);
    if (missing.length) {
      next.push({ node, missing: missing.map(([key, n]) => [key, n - count(counts[key])]) });
      continue;
    }
    earned.add(node.id);
    if (node.rank) level = node.rank;
  }
  return { counts, earned, next, level };
}

// Only completed actions reach this point. One resident can complete at most
// one action per minute. A single watermark per skill survives save/reload.
export function recordSkill(actor, spec, minute, key, finished = false, before = progress(actor, spec)) {
  const previous = actor.skillProgress?.[spec.id];
  if (previous?.minute >= minute) return;
  if (key !== 'practice' && (!before.earned.has(key) || !spec.nodes.find(n => n.id === key)?.activity)) return;
  const counts = { ...before.counts, [key]: count(before.counts[key]) + 1 };
  if (key === 'practice' && finished) counts.finished = count(counts.finished) + 1;
  (actor.skillProgress ??= {})[spec.id] = { counts, minute };
  const progressAfter = progress(actor, spec).earned;
  return spec.nodes.filter(n => !before.earned.has(n.id) && progressAfter.has(n.id));
}

function amount(spec, key, value) {
  const suffix = value === 1 ? '' : 's';
  if (key === 'practice') return value + ' practice session' + suffix;
  if (key === 'finished') return value + ' finished piece' + suffix;
  const node = spec.nodes.find(n => n.id === key);
  const word = node.activity?.evidence?.[value === 1 ? 0 : 1];
  return word ? value + ' ' + word : value + ' × ' + node.name;
}

export function nextSteps(spec, next) {
  return next.map(({ node, missing }) => node.name + ' (' +
    missing.map(([key, n]) => amount(spec, key, n)).join(', ') + ' to go)');
}

export function unlockLabels(node) {
  const b = node.benefit;
  const labels = node.activity ? [node.activity.label] : [];
  if (b) labels.push(({ tool: 'Make ', recipe: 'Prepare ', building: 'Propose ' })[b.kind] + b.name);
  return labels;
}

export function skillProfile(actor, minute, world) {
  const result = [];
  for (const spec of catalogFor(world).values()) {
    const { counts, level, earned, next } = progress(actor, spec);
    const recent = t => t <= minute && t > minute - 7 * DAY;
    const days = new Set(actor.interestHistory?.sessions?.filter(s => s.key === spec.pastime && recent(s.minute))
      .map(s => Math.floor(s.minute / DAY)));
    const curious = days.size || recent(actor.interestHistory?.introductions?.[spec.pastime]?.minute);
    if (!curious && !counts.practice) continue;
    const evidence = ['practice', 'finished', ...spec.nodes.map(n => n.id)].filter(key => counts[key])
      .map(key => amount(spec, key, counts[key])).join(' · ');
    result.push({ name: spec.name, level, interest: days.size >= 2 ? 'Interested' : curious ? 'Curious' : null,
      evidence: evidence || 'No completed practice yet.',
      unlocked: spec.nodes.filter(n => earned.has(n.id)).flatMap(unlockLabels),
      next: nextSteps(spec, next) });
  }
  for (const c of Object.values(actor.fairCrafts??{})) {
    result.push({name:c.name,level:c.grade,evidence:c.count+' made for the Salmon Fair',unlocked:[],next:[]});
  }
  return result;
}
