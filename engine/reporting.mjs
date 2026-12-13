import { remember } from './civic.mjs';
import { EAST_FISHING_BANK, knownEastFishingBank } from './foraging.mjs';
import { memoryKey } from './memory.mjs';
import { place } from './roads.mjs';

export const reportingGoal = 'Report what my neighbours do for the Dalecrest Daily and follow up on unfinished business';
const beats = new Set(['oven', 'mill', 'field', 'wood', 'fishing', 'well', 'hall', 'green', 'alehouse', 'storehouse']);
const DAY = 1440;

function workComparison(actor, site, personId, activity, minute) {
  const day = Math.floor(minute / DAY);
  const previous = actor.memories.findLast(note => note.site === site && note.workSight?.personId === personId);
  if (!previous || Math.floor(previous.minute / DAY) !== day - 1 || previous.workSight.activity === activity) return null;
  return { kind: 'changed_work', personId, basis: [memoryKey(actor, previous)], previousActivity: previous.workSight.activity };
}

function quietRound(actor, site, minute) {
  const day = Math.floor(minute / DAY);
  const nearbyInTime = note => note.site === site && note.workSight && Math.abs(note.minute % DAY - minute % DAY) <= 90;
  const yesterday = actor.memories.filter(note => nearbyInTime(note) && Math.floor(note.minute / DAY) === day - 1);
  for (const note of yesterday.toReversed()) {
    const earlier = actor.memories.findLast(previous => nearbyInTime(previous) && Math.floor(previous.minute / DAY) === day - 2 &&
      previous.workSight.personId === note.workSight.personId);
    if (earlier) return { kind: 'quiet_round', personId: note.workSight.personId, personName: note.workSight.personName,
      basis: [memoryKey(actor, earlier), memoryKey(actor, note)] };
  }
  return null;
}

export function appointReporter(actor) {
  if (actor.id !== 'robin' || actor.trade !== 'harvest') return;
  actor.role = 'Village journalist';
  actor.trade = 'report';
  actor.workplace = 'hall';
  actor.goals[0] = reportingGoal;
  const calling = actor.desires?.find(d => d.id === 'calling');
  if (calling) calling.label = reportingGoal;
}

export function offerReporting(actor, { world, map }, offer, weary) {
  for (const site of map.places) {
    if (site.stage !== 2 || !beats.has(site.kind)) continue;
    if (site.id === EAST_FISHING_BANK && !knownEastFishingBank(actor)) continue;
    const last = actor.rounds?.[site.id];
    const due = last == null ? 1 : Math.min(1, (world.minute - last) / 720);
    offer('report', 'Gathering news at ' + site.name, site.id, 55, 44 + 19 * due - weary,
      'I can see what is happening at ' + site.name + ' and put it in my notebook.');
  }
}

// A note records only what is visible during a round. An activity in progress is
// distinct from a completed shift, whose outcome is recorded by the simulation.
export function takeFieldNotes(actor, { actors, map, world }, emit) {
  const action = actor.action, site = place(map, action.target);
  if (!site || action.phase !== 'working' || Math.hypot(actor.position.x - site.at[0], actor.position.y - site.at[1]) > 0.1) return;
  actor.rounds ??= {};
  actor.rounds[site.id] = world.minute;
  action.noted ??= [];
  const leads = world.songLeadsPilot && actor.id === 'robin' && (actor.arrived ?? 0) === 0;
  const write = (text, ids, workSight, lead) => {
    remember(actor, world.minute, text, ids, 'fieldnote', { site: site.id, ...(workSight && { workSight }),
      ...(lead && { lead, importance: 4 }) });
    emit('fieldnote', text, ids, lead ? { notebook: { kind: lead.kind, basis: lead.basis, personId: lead.personId } } : undefined, site.id);
  };
  // The decorations outlast their makers. A reporter on the green can
  // count the pieces once per season, without inferring who made them.
  const festival = world.happenings && world.festival;
  if (site.id === 'green' && festival && actor.observations?.festival?.year !== festival.year) {
    const fish = festival.contributions.filter(c => c.task === 'carve').length;
    const reeds = festival.contributions.filter(c => c.task === 'garland').length;
    if (fish || reeds) {
      const seen = [fish && fish + ' wooden salmon', reeds && reeds + (reeds === 1 ? ' reed garland' : ' reed garlands')];
      actor.observations ??= {};
      actor.observations.festival = { minute: world.minute, year: festival.year, fish, reeds };
      write('On the green, Robin counted ' + seen.filter(Boolean).join(' and ') + ' hung for the ' + festival.title + '.', [actor.id]);
    }
  }
  for (const other of actors) {
    const seen = other.action;
    if (other === actor || seen.phase !== 'working' || seen.target !== site.id || seen.remaining <= 0 ||
        Math.hypot(other.position.x - actor.position.x, other.position.y - actor.position.y) > 1) continue;
    let activity;
    if (seen.kind === 'festival') activity = seen.label.replace(/^./, c => c.toLowerCase());
    else if (seen.job === 'hunt') activity = seen.label.toLowerCase();
    else if (seen.kind === 'work' || seen.kind === 'inspect') activity = seen.label.toLowerCase().split(' for ')[0];
    else if (seen.kind === 'meeting') activity = 'attending the moot';
    else if (seen.kind === 'food') activity = seen.meal === 'draw' ? 'drawing the day’s bread' : seen.meal ? 'stopping for a meal' : 'stopping for bread';
    else if (seen.kind === 'social' || seen.kind === 'conversation') activity = 'there on a visit';
    else continue;
    const entry = other.id + '/' + activity;
    if (action.noted.includes(entry)) continue;
    action.noted.push(entry);
    const workSight = leads && seen.kind === 'work' && { personId: other.id, personName: other.name, activity };
    const lead = workSight && workComparison(actor, site.id, other.id, activity, world.minute);
    const change = lead ? ', after seeing the same person ' + lead.previousActivity + ' here yesterday' : '';
    write('At ' + site.name + ', Robin saw ' + other.name + ' ' + activity + change + '.', [actor.id, other.id], workSight, lead);
  }
  if (action.remaining === 0) {
    if (!action.noted.length) {
      const lead = leads && quietRound(actor, site.id, world.minute);
      const change = lead ? ' He had seen ' + lead.personName + ' at work here around this time on both previous days.' : '';
      write('Robin finished a round at ' + site.name + ' without seeing anyone at work there.' + change, [actor.id], null, lead);
    }
    actor.lastJob = world.minute;
    const day = Math.floor(world.minute / DAY);
    if (actor.lastWorkDay !== day) { actor.daysWorked++; actor.lastWorkDay = day; }
  }
}
