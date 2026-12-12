import { atBuilding, groupActivities } from '../engine/hall.mjs';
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
  else if (eating && eating === n) activity = meal;
  else if (hall && !n && !coming.length && world.school?.lastPractice) activity = 'Letters on the board';
  const detail = n ? n + (inside.length === n ? ' inside' : ' here') : coming.length ? coming.length + ' coming' : '';
  const label = [site.name, activity, (studying ? '' : detail)].filter(Boolean).join(' · ');
  const last = hall && !n ? world.lastAtHall ?? null : null;
  const board = hall ? world.school?.lastPractice ?? null : null;
  const practice = practising === 2 && world.school?.practice
    ? world.school.practice.together + ' of ' + BOARD_MINUTES + ' minutes together at the board' : null;
  const expected = groupActivities(coming);
  for (const group of expected) group.activity = group.activity.replace(/^Eating /, 'Coming for ');
  return { label, summary, inside: groupActivities(inside), outside: groupActivities(outside), coming: expected,
    practice,
    last: last && { when: stamp(last.minute), text: list(last.groups) },
    board: board && { when: stamp(board.minute), marks: board.marks } };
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
      marks && 'On the board · ' + marks].filter(Boolean).join(' · ') };
}
