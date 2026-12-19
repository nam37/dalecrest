// Only data supported by a known simulation mechanic may enter the world.
import { compileSkills } from './engine/skills.mjs';
import { PASTIMES } from './engine/pastimes.mjs';
import { commodities } from './engine/commodities.mjs';
import { produceFoods } from './engine/fresh-food.mjs';

const stock = ids => ids.map(id => ({ id, name: commodities[id].name, capacity: commodities[id].capacity }));
export const benefits = {
  materials: stock(['wood', 'willow', 'leather', 'cloth']),
  foods: stock(['peas', 'apples', 'fish', 'meat', 'mutton', 'bilberries', 'hazelnuts'])
    .map(food => ({ ...food, holdable: Object.hasOwn(produceFoods, food.id) })),
  outputs: stock(['preserved', 'cooked']),
};

export function benefitsFor(world) {
  const additions = Object.values(world?.customCommodities ?? {}).filter(f => f.active)
    .map(({id,name,capacity}) => ({id,name,capacity,holdable:false}));
  return { ...benefits, foods:[...benefits.foods,...additions] };
}
export const poses = ['music', 'dance', 'listen', 'watch', 'speak', 'carve', 'play', 'bowls', 'fish', 'weave', 'herbs', 'stars'];
export const pastimes = Object.entries(PASTIMES).map(([id, p]) => ({
  id, name: p.label, finished: ['whittle', 'stitch'].includes(id),
}));
export const places = map => map.places.filter(p => p.stage === 2 && ['green', 'well', 'field', 'wood', 'fishing', 'garden', 'orchard', 'pasture', 'hall'].includes(p.kind))
  .map(({ id, name }) => ({ id, name }));

export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export function validId(id) {
  return typeof id === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(id) && !(id in Object.prototype);
}
const object = value => value && typeof value === 'object' && !Array.isArray(value);
function fields(value, keys, label) {
  check(object(value), 'Enter a valid ' + label + '.');
  for (const key of Object.keys(value)) check(keys.includes(key), 'Unsupported field in ' + label + '.');
}
function text(value, label, max = 100) {
  check(typeof value === 'string' && value.trim().length && value.length <= max && !/[<>\p{Cc}]/u.test(value),
    label + ' needs plain text of 1–' + max + ' characters.');
}
const between = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const validMonths = months => Array.isArray(months) && between(months.length, 1, 12) &&
  new Set(months).size === months.length && months.every(month => between(month, 1, 12));

function recipeOptions(b, label, foods) {
  if ('reservation' in b) {
    fields(b.reservation, ['portions', 'months', 'hold'], 'shelf reservation');
    const { portions, months } = b.reservation;
    check(b.output === 'preserved', label + ' can reserve shelves only for preserved food.');
    check(between(portions, b.quantity, commodities.preserved.capacity),
      label + ' must reserve at least one batch and at most ' + commodities.preserved.capacity + ' portions.');
    check(validMonths(months), label + ' needs distinct reservation months from 1 to 12.');
    if ('hold' in b.reservation) {
      const hold = b.reservation.hold;
      fields(hold, ['crop', 'portions', 'minutes'], 'fresh crop hold');
      check(typeof hold.crop === 'string' && Object.hasOwn(b.inputs, hold.crop) &&
        Object.hasOwn(produceFoods, hold.crop), label + ' needs a fresh crop from the recipe for a hold.');
      check(between(hold.portions, b.inputs[hold.crop], commodities[hold.crop].capacity) &&
        between(hold.minutes, 1, 360), label + ' needs at least one batch of the crop within storage limits and a hold of 1–360 minutes.');
    }
  }
  if ('fair' in b) check(typeof b.fair === 'boolean', label + ' needs a true or false fair-weather setting.');
  if ('upgrade' in b) {
    fields(b.upgrade, ['minutes', 'batches'], 'workshop upgrade');
    check(b.building && between(b.upgrade.minutes, 5, b.minutes) && between(b.upgrade.batches, 1, 4),
      label + ' needs a workshop, 5–' + b.minutes + ' minutes and 1–4 batches for its upgrade.');
  }
  if (!('policy' in b)) return;
  const p = b.policy;
  fields(p, ['keep', 'expiresHours', 'lowWood', 'surplus', 'months'], 'recipe policy');
  check(between(p.keep, 0, 7), label + ' must keep 0–7 portions of each ingredient.');
  check('expiresHours' in p || 'lowWood' in p || 'surplus' in p, label + ' needs at least one recipe trigger.');
  if ('expiresHours' in p) {
    check(between(p.expiresHours, 1, 72), label + ' needs an expiry window of 1–72 hours.');
    check('lowWood' in p || 'surplus' in p || p.expiresHours * 60 > b.minutes,
      label + ' needs time to finish before ingredients expire.');
  }
  if ('lowWood' in p) check(between(p.lowWood, 0, 32), label + ' needs a wood threshold of 0–32.');
  if ('surplus' in p) check(between(p.surplus, 1, 22), label + ' needs a surplus threshold of 1–22.');
  if ('months' in p) {
    check(p.surplus && validMonths(p.months),
      label + ' needs a surplus trigger and distinct months from 1 to 12.');
  }
  for (const [id, n] of Object.entries(b.inputs)) {
    const item = foods.find(food => food.id === id);
    check(n + p.keep <= item.capacity && (p.surplus ?? 0) <= item.capacity,
      label + ' needs a reserve and surplus that fit storage for ' + item.name + '.');
  }
}

function benefit(b, sites, label, world) {
  check(object(b) && ['building', 'recipe', 'tool'].includes(b.kind), label + ' needs a supported benefit.');
  text(b.name, 'Benefit name', 60);
  if (b.kind === 'building') {
    fields(b, ['kind', 'name', 'wood', 'shifts'], 'building proposal');
    check(between(b.wood, 1, 12) && between(b.shifts, 2, 40), label + ' needs 1–12 wood and 2–40 shifts.');
    return;
  }
  const tool = b.kind === 'tool';
  fields(b, ['kind', 'name', 'place', 'minutes', 'inputs', ...(tool ? ['uses'] :
    ['output', 'quantity', 'tool', 'building', 'fair', 'upgrade', 'policy', 'reservation'])], b.kind);
  check(sites.some(s => s.id === b.place) && between(b.minutes, 5, 120), label + ' needs a work site and 5–120 minutes.');
  const allowed = tool ? benefits.materials : benefitsFor(world).foods;
  fields(b.inputs, allowed.map(c => c.id), 'inputs');
  check(between(Object.keys(b.inputs).length, 1, 3), label + ' needs 1–3 different inputs.');
  let total = 0;
  for (const [id, quantity] of Object.entries(b.inputs)) {
    const item = allowed.find(c => c.id === id);
    const max = Math.min(8, item.capacity);
    check(between(quantity, 1, max), label + ' needs 1–' + max + ' units of ' + item.name + '.');
    total += quantity;
  }
  if (tool) return check(between(b.uses, 1, 50), label + ' needs 1–50 uses.');
  const output = benefits.outputs.find(c => c.id === b.output);
  check(output && between(b.quantity, 1, Math.min(total, output.capacity)),
    label + ' needs a supported food yield within input and storage limits.');
  recipeOptions(b, label, allowed);
  for (const kind of ['tool', 'building']) {
    if (b[kind] === undefined) continue;
    const parts = typeof b[kind] === 'string' ? b[kind].split('/') : [];
    check(parts.length === 2 && parts.every(validId), label + ' needs a valid ' + kind + ' reference.');
  }
}

function activity(a, sites, label) {
  fields(a, ['audience', 'place', 'reach', 'warmth', 'label', 'doing', 'join', 'pose', 'guestPose', 'hours',
    'minutes', 'round', 'fair', 'evidence'], 'activity');
  for (const k of ['label', 'doing', 'join']) text(a[k], label + ' ' + k);
  if (a.evidence != null) {
    check(Array.isArray(a.evidence) && a.evidence.length === 2, label + ' needs two evidence labels.');
    for (const word of a.evidence) text(word, 'Evidence label');
  }
  for (const k of ['pose', 'guestPose']) check(poses.includes(a[k]), label + ' needs a supported pose.');
  check(Array.isArray(a.hours) && a.hours.length === 2 && a.hours.every(t => between(t, 6, 21)) &&
    between(a.minutes, 5, 120) && a.minutes <= 60 * (a.hours[1] - a.hours[0]) &&
    between(a.round, 1, Math.min(60, a.minutes - 2)), label + ' needs a time window long enough for the activity and guest round.');
  check(a.fair === undefined || typeof a.fair === 'boolean', 'Invalid weather choice.');
  if (a.audience === 'friend') {
    check(between(a.warmth, 0, 100) && a.place === undefined && a.reach === undefined, label + ' needs a friendship threshold from 0 to 100.');
  } else {
    check(a.audience === 'nearby' && sites.some(site => site.id === a.place) && between(a.reach, 1, 20) && a.warmth === undefined,
      label + ' needs a finished meeting place and a reach from 1 to 20.');
  }
}

export function validateDefinition(spec, sites, world) {
  fields(spec, ['id', 'name', 'pastime', 'practice', 'legacyCounter', 'nodes'], 'skill');
  check(validId(spec.id), 'Use a skill ID beginning with a lowercase letter, up to 40 characters.');
  text(spec.name, 'Skill name', 60);
  const source = pastimes.find(p => p.id === spec.pastime);
  if (spec.practice) {
    const p = spec.practice;
    fields(p, ['minutes', 'hours', 'place', 'fair', 'pose'], 'practice routine');
    check(!source && spec.id === spec.pastime && spec.id.startsWith('custom-'), 'A custom practice needs its own skill ID.');
    check(p.place === 'home' || sites.some(s => s.id === p.place), 'Choose a finished practice site or home.');
    check(poses.includes(p.pose) && typeof p.fair === 'boolean', 'Choose a practice pose and weather.');
    check(Array.isArray(p.hours) && p.hours.length === 2 && p.hours.every(h => between(h, 6, 21)) &&
      between(p.minutes, 5, 120) && p.minutes <= 60 * (p.hours[1] - p.hours[0]), 'The practice session must fit within its hours.');
  } else check(source && !spec.id.startsWith('custom-'), 'Choose a supported practice activity.');
  check(spec.legacyCounter === undefined || (spec.id === 'pipe' && spec.legacyCounter === 'pipe'), 'Legacy practice counters are fixed.');
  check(Array.isArray(spec.nodes) && between(spec.nodes.length, 1, 24), 'A tree needs 1–24 milestones.');
  const seen = new Set(), activities = new Set();
  const ranks = ['Hobbyist', 'Skilled', 'Mastered'];
  let rank = -1;
  for (const n of spec.nodes) {
    fields(n, ['id', 'name', 'rank', 'after', 'needs', 'activity', 'achievement', 'benefit'], 'milestone');
    text(n.name, 'Milestone name', 60);
    check(validId(n.id) && !seen.has(n.id) && !['practice', 'finished'].includes(n.id), 'Use unique milestone IDs. Practice and finished are reserved.');
    if (n.after !== undefined) check(Array.isArray(n.after) && n.after.every(id => seen.has(id)) && new Set(n.after).size === n.after.length,
      n.name + ' can depend only on earlier milestones. Check for missing parents or a cycle.');
    check(object(n.needs) && Object.keys(n.needs).length, n.name + ' needs at least one threshold.');
    for (const [key, count] of Object.entries(n.needs)) {
      check(between(count, 1, 500), n.name + ' thresholds must be whole numbers from 1 to 500.');
      check(key === 'practice' || (key === 'finished' && source?.finished) || activities.has(key),
        n.name + ' must use practice, a supported finished piece, or a previous activity with guests.');
    }
    if (n.rank != null) {
      const i = ranks.indexOf(n.rank);
      check(i >= 0 && i >= rank, 'Put ranks in ascending order from Hobbyist to Skilled to Mastered.');
      rank = i;
    }
    if (n.benefit !== undefined) benefit(n.benefit, sites, n.name, world);
    if (n.activity != null) {
      activity(n.activity, sites, n.name);
      activities.add(n.id);
    }
    if (n.achievement != null) {
      const a = n.achievement;
      fields(a, ['text', 'pride', 'hours', 'notable', 'news'], 'achievement');
      text(a.text, 'Achievement', 200);
      text(a.pride, 'Reason for pride', 200);
      if (a.news != null) text(a.news, 'News', 200);
      check(!/[{}]/.test(a.text.replaceAll('{practice}', '').replaceAll('{tune}', '')), 'Unknown achievement placeholder.');
      check(between(a.hours, 1, 72) && between(a.notable, 1, 5), 'Choose 1–72 hours of pride and importance from 1 to 5.');
    }
    seen.add(n.id);
  }
  return spec;
}

export function validateCatalog(definitions) {
  check(definitions.length <= 32, 'A village can have up to 32 active skill trees.');
  check(new Set(definitions.map(d => d.pastime)).size === definitions.length, 'This practice activity already has a tree. Edit it instead.');
  check(new Set(definitions.map(d => d.name.trim().toLowerCase())).size === definitions.length, 'Each skill needs a distinct name.');
  try { compileSkills(definitions); }
  catch (error) { check(false, error.message); }
  // Recipes may depend on another maker's tree. Check the entire proposed
  // revision, including unchanged recipes that an edit might strand.
  const kinds = new Map(definitions.flatMap(s => s.nodes.map(n => [s.id + '/' + n.id, n.benefit?.kind])));
  const reserved = Array(13).fill(0);
  for (const spec of definitions) for (const { benefit: b } of spec.nodes) {
    if (b?.kind !== 'recipe') continue;
    for (const month of b.reservation?.months ?? []) {
      reserved[month] += b.reservation.portions;
      check(reserved[month] <= commodities.preserved.capacity,
        'Shelf reservations for month ' + month + ' exceed ' + commodities.preserved.capacity + ' portions.');
    }
    for (const kind of ['tool', 'building']) {
      if (b[kind] !== undefined) check(kinds.get(b[kind]) === kind, b.name + ' requires a published ' + kind + ' or one in this tree.');
    }
  }
}
