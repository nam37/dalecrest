import { place } from './roads.mjs';
import { passJug } from './crafts.mjs';
import { atBuilding } from './hall.mjs';

const DAY = 1440;
const day = at => Math.floor(at / DAY);
const WINDOW = 14;
const NAMES = {
  breakfast: 'Breakfast companions', dinner: 'The midday table', supper: 'Supper companions',
  company: 'Regular company', tales: 'Tales at the bench', sing: 'An evening singalong', dice: 'A game of dice',
};
const atTable = minute => minute % DAY < 600 ? 'breakfast' : minute % DAY < 1020 ? 'dinner' : 'supper';
const matches = (person, ref) => person.id === ref.id && (person.arrived ?? 0) === ref.arrived;
const member = person => ({ id: person.id, arrived: person.arrived ?? 0 });
const recent = (record, minute) => day(minute) - day(record.last) < WINDOW;
const participants = (pair, actors) => pair.map(ref => actors.find(p => matches(p, ref)));
const atOdds = (world, a, b) => Object.values(world.haps?.matters ?? {}).some(m => m.kind === 'rift' &&
  ((m.owner === a.id && m.other === b.id) || (m.owner === b.id && m.other === a.id)));

// The ledger records encounters, never proximity or menu offers. Keep one
// entry per pair and activity. Additional listeners can become regulars by
// returning themselves, but learn nothing of nights when they were absent.
export function shareCustom(state, emit, site, activity, a, b) {
  const { world, map } = state, { minute } = world;
  const room = place(map, site);
  if (!a || !b || a === b || room?.stage !== 2 ||
      !['hall', 'alehouse'].includes(room.kind) || atOdds(world, a, b)) return;
  if (room.kind === 'alehouse') passJug(state, site, a, b, emit);
  if (!world.happenings) return;
  const kind = activity === 'meal' ? atTable(minute) : activity;
  const pair = a.id < b.id ? [a, b] : [b, a];
  const records = world.gatherings ??= [];
  let row = records.find(r => r.kind === kind && r.site === site && r.pair.every((ref, i) => matches(pair[i], ref)));
  if (row && !recent(row, minute)) {
    records.splice(records.indexOf(row), 1);
    row = null;
  }
  if (!row) {
    records.push({ site, kind, pair: pair.map(member), first: minute, last: minute, days: 1 });
    return;
  }
  if (day(minute) === day(row.last)) return;
  row.last = minute;
  row.days++;
  if (row.days !== 2) return;
  const venue = room.kind === 'hall' ? 'the hall' : room.name;
  const how = { breakfast: 'shared breakfast', dinner: 'shared a midday meal', supper: 'shared supper',
    company: 'sat together', tales: 'came together for a tale', sing: 'came together for a song', dice: 'played dice' };
  emit('social', pair[0].name + ' and ' + pair[1].name + ' ' + how[kind] + ' again at ' + venue + '.',
    pair.map(p => p.id), { custom: 'formed', activity: kind, first: row.first, notable: 4 }, site);
}

// A quarrel puts an end to easy company. A new relationship has to be earned
// again after a fortnight apart, a departure or the loss of the meeting place.
export function tendCustoms({ world, actors, map }, emit) {
  if (!world.gatherings) return;
  world.gatherings = world.gatherings.filter(row => {
    const [a, b] = participants(row.pair, actors);
    const room = place(map, row.site);
    if (!a || !b || room?.stage !== 2 || atOdds(world, a, b)) return false;
    if (recent(row, world.minute)) return true;
    if (world.happenings && row.days > 1) emit('village', 'A fortnight has passed without ' + a.name + ' and ' + b.name +
      ' keeping their custom at ' + (room.kind === 'hall' ? 'the hall' : room.name) + '.',
      [a.id, b.id], { custom: 'faded', activity: row.kind, first: row.first, last: row.last, days: row.days }, row.site);
    return false;
  });
}

// Public summaries use only proven regulars. The one-off candidates stay off
// the stream and are never handed to an action or writing model.
export function customsOf(world, actors) {
  if (!world.gatherings) return world.customs ?? [];
  if (!world.happenings) return [];
  const out = [];
  for (const r of world.gatherings) {
    if (r.days < 2 || !recent(r, world.minute)) continue;
    const [a, b] = participants(r.pair, actors);
    if (!a || !b || atOdds(world, a, b)) continue;
    out.push({ site: r.site, kind: r.kind, title: NAMES[r.kind], first: r.first, last: r.last,
      days: r.days, people: [a, b].map(p => ({ id: p.id, name: p.name })) });
  }
  return out.sort((a, b) => b.last - a.last);
}

// A resident remembers the hour they enjoyed, never where a friend is now.
// One good encounter is a small lead. Actual returns reinforce the habit.
export function familiarSeat(actor, world, site) {
  if (!world.happenings || !world.gatherings) return null;
  const minute = world.minute;
  let best = null;
  for (const row of world.gatherings) {
    if (row.site !== site || !recent(row, minute) || day(row.last) >= day(minute)) continue;
    const index = row.pair.findIndex(p => matches(actor, p));
    if (index < 0) continue;
    const friend = row.pair[1 - index];
    if (atOdds(world, actor, friend)) continue;
    const gap = Math.abs(minute % DAY - row.last % DAY);
    if (gap > 105) continue;
    const appeal = Math.min(3, row.days) * (1 - (day(minute) - day(row.last)) / WINDOW) * (1 - gap / 150);
    if (!best || best.appeal < appeal) best = { friend, appeal, kind: row.kind, last: row.last, days: row.days };
  }
  return best;
}

export const settledVisitor = p => ['social', 'leisure', 'pastime'].includes(p.action.kind) &&
  p.action.phase === 'working' && !p.action.workplaceVisit && !p.action.feast;

export function recordCompany(state, emit, a, b) {
  if (a.action.target !== b.action.target || !settledVisitor(a) || !settledVisitor(b)) return;
  const room = place(state.map, a.action.target);
  if (room && atBuilding(a, room) && atBuilding(b, room)) shareCustom(state, emit, room.id, 'company', a, b);
}
