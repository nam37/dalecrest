// Only data supported by a known simulation mechanic may enter the world.
import { compileSkills } from './engine/skills.mjs';
import { PASTIMES } from './engine/pastimes.mjs';

export const poses = ['music', 'dance', 'listen', 'watch', 'speak', 'carve', 'play', 'bowls', 'fish', 'weave', 'herbs', 'stars'];
export const pastimes = Object.entries(PASTIMES).map(([id, p]) => ({
  id, name: p.label, finished: ['whittle', 'stitch'].includes(id),
}));
export const places = map => map.places.filter(p => p.stage === 2 && ['green', 'well', 'field', 'wood', 'fishing', 'garden', 'orchard', 'pasture'].includes(p.kind))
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

export function validateDefinition(spec, sites) {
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
    fields(n, ['id', 'name', 'rank', 'after', 'needs', 'activity', 'achievement'], 'milestone');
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
}
