import { atBuilding, groupActivities } from '../engine/hall.mjs';
import { customsOf, settledVisitor } from '../engine/customs.mjs';
import { craftJobs } from '../engine/commodities.mjs';
import { BOARD_MINUTES } from '../engine/children.mjs';
import { formatDate, formatTime } from '../engine/calendar.mjs';
import { indoors } from './ambient.js';

const count = (n, singular, plural) => n + ' ' + (n === 1 ? singular : plural);
const stamp = minute => formatDate(minute, 'short') + ' · ' + formatTime(minute, '12h');
const list = groups => groups.map(g => g.names.join(', ') + ' — ' + g.activity).join(' · ');

// A roll of voters or a list of pupils can include people who have left.
// Both views use the actual walkers, including children, for a live headcount.
export function roomAt(site, world = {}, people = []) {
  if (site?.stage !== 2 || !['hall', 'alehouse'].includes(site.kind)) return null;
  const here = people.filter(p => atBuilding(p, site));
  const inside = here.filter(indoors), outside = here.filter(p => !indoors(p));
  const coming = people.filter(({ action: a }) => a?.target === site.id && a.phase === 'travelling' && a.remaining > 0 && !a.queued);
  const hall = site.kind === 'hall', lesson = hall && world.school?.lesson;
  const candle = hall && world.crafts?.candle?.until > world.minute;
  const n = here.length, studying = here.filter(p => p.action.kind === 'lesson').length;
  const eating = here.filter(p => p.action.kind === 'food').length;
  const practising = here.filter(p => p.action.kind === 'practice').length;
  const time = world.minute % 1440;
  const meal = time >= 300 && time < 600 ? 'Breakfast' : time >= 1020 && time < 1320 ? 'Supper' : 'Meal';
  const summary = [inside.length && inside.length + ' inside', outside.length && outside.length + ' at the door',
    coming.length && coming.length + ' on the way'].filter(Boolean).join(' · ') || 'Quiet at the moment';
  let activity;
  if (hall && world.moot?.agenda) activity = 'Moot';
  else if (lesson || studying) activity = studying ? count(studying, 'pupil', 'pupils') : 'Lessons';
  else if (practising) activity = practising === 2 ? 'Letter practice' : 'At the board';
  else if (!hall && world.alehouseTrial?.site === site.id && world.alehouseTrial.current) activity = 'Hosted evening';
  else if (candle) activity = eating && eating === n ? meal + ' by candlelight' : 'Candlelight';
  else if (eating && eating === n) activity = meal;
  else if (hall && !n && !coming.length && world.minute - world.school?.lastPractice?.minute < 7 * 1440) activity = 'Letters on the board';
  const detail = n ? n + (inside.length === n ? ' inside' : ' here') : coming.length ? coming.length + ' coming' : '';
  const label = [site.name, activity, (studying ? '' : detail)].filter(Boolean).join(' · ');
  const last = hall && !n ? world.lastAtHall ?? null : null;
  const board = hall ? world.school?.lastPractice ?? null : null;
  const practice = practising === 2 && world.school?.practice
    ? world.school.practice.together + ' of ' + BOARD_MINUTES + ' minutes together at the board' : null;
  const expected = groupActivities(coming);
  const customs = customsOf(world, people).filter(r => r.site === site.id);
  for (const group of expected) group.activity = group.activity.replace(/^Eating /, 'Coming for ');
  return { label, summary, inside: groupActivities(inside), outside: groupActivities(outside), coming: expected,
    practice, customs, candle,
    last: last && { when: stamp(last.minute), text: list(last.groups) },
    board: board && { when: stamp(board.minute), marks: board.marks, earlier: world.minute - board.minute >= 7 * 1440 } };
}

// These are current actions, separate from completed events. Never infer a
// reunion from a past visit or from two people walking towards the same room.
export function happeningNow(map, world, people) {
  if (!world.happenings) return [];
  const regulars = new Set();
  for (const custom of world.customs ?? []) {
    const room = map.places.find(p => p.id === custom.site);
    const pair = custom.people.map(ref => people.find(p => p.id === ref.id));
    if (room && pair.every(p => p && atBuilding(p, room) && settledVisitor(p))) {
      for (const person of pair) regulars.add(person.id);
    }
  }
  const groups = new Map();
  for (const person of people) {
    const a = person.action;
    if (!a?.label || !(a.remaining > 0) || a.queued || !['working', 'travelling'].includes(a.phase)) continue;
    const activity = ['matter', 'pastime', 'festival', 'teach', 'lesson', 'practice', 'meeting', 'compose', 'song_lead'].includes(a.kind)
      || a.kind === 'salmonWatch' || a.salmonNet || a.largeCure
      || a.feast || a.alehouseEvening || Object.hasOwn(craftJobs, a.job);
    if (!activity && !regulars.has(person.id)) continue;
    const label = activity ? a.label : 'Keeping company again';
    const key = JSON.stringify([a.target, label, a.phase]);
    if (!groups.has(key)) groups.set(key, { label, site: a.target, coming: a.phase === 'travelling', people: [] });
    groups.get(key).people.push({ id: person.id, name: person.name });
  }
  return [...groups.values()].sort((a, b) => Number(a.coming) - Number(b.coming));
}

export function roomReadings(map, world, people) {
  const readings = new Map();
  for (const site of map?.places || []) {
    const room = roomAt(site, world, people);
    if (room) readings.set(site.id, room);
  }
  return readings;
}

export function roomCaption(site, room) {
  const here = list([...room.inside, ...room.outside]);
  const marks = room.board?.marks.map(mark => mark.name + ' “' + mark.letters + '”').join(' · ');
  return { kicker: site.name + ' · ' + room.summary,
    line: here || (room.last ? 'Last here · ' + room.last.when + ' · ' + room.last.text : ''),
    why: [room.coming.length && 'On the way · ' + list(room.coming), room.practice,
      room.candle && 'Lit by beeswax candle', room.customs?.[0] && 'Regulars · ' + room.customs[0].people.map(p => p.name).join(' and '),
      marks && !room.board.earlier && 'On the board · ' + marks].filter(Boolean).join(' · ') };
}
