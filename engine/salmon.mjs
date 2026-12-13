import { dateOf, formatDate, formatTime } from './calendar.mjs';

// The run is a property of the river. Using the net is a separate daily decision.
const phases = [
  { name: 'First arrivals', description: 'Scattered salmon are finding their way upstream.', schools: 2, size: 2, interval: 13 },
  { name: 'Peak run', description: 'The salmon are running thick against the current.', schools: 5, size: 5, interval: 5 },
  { name: 'Waning run', description: 'Smaller shoals are passing the bank.', schools: 3, size: 3, interval: 9 },
  { name: 'Last stragglers', description: 'The last salmon are making their way upriver.', schools: 2, size: 1, interval: 16 },
];

export function salmonSeason(minute) {
  const { month, day } = dateOf(minute);
  if (month === 11 && day >= 12) return phases[day < 19 ? 0 : 1];
  if (month === 12 && day <= 25) return phases[day <= 8 ? 1 : day < 20 ? 2 : 3];
}

export function tickSalmon(world, emit) {
  const { minute, salmonRun } = world;
  if (minute % 1440 !== 0 && salmonRun) return;
  const season = salmonSeason(minute);
  if (!season && !salmonRun) return;
  if (!season) {
    if (world.happenings) emit('village', 'The salmon run is over. The village net brought in ' +
      salmonRun.portions + ' portions this season.', [], { happening: 'salmonEnd', notable: 4 }, 'fishing-bank');
    delete world.salmonRun;
  } else if (!salmonRun || salmonRun.year !== dateOf(minute).year) {
    world.salmonRun = { year: dateOf(minute).year, portions: 0 };
    if (world.happenings) emit('village', 'The first salmon are leaping upriver. The village net is out until Christmas.',
      [], { happening: 'salmonStart', notable: 4 }, 'fishing-bank');
  }
}

export function recordSalmon(world, actor, portions) {
  const run = world.salmonRun;
  if (!run || !(portions > 0)) return;
  run.portions += portions;
  run.latest = { name: actor.name, minute: world.minute, portions };
}

export function salmonStory(world) {
  const phase = salmonSeason(world.minute);
  if (!phase) return;
  const { portions = 0, latest } = world.salmonRun ?? {};
  const detail = latest ? latest.name + ' landed ' + latest.portions + ' portions on ' +
    formatDate(latest.minute, 'short') + ' at ' + formatTime(latest.minute) + '.' : 'The first catch is still to come.';
  return { phase: phase.name, description: phase.description, total: portions + ' portions landed this season', detail };
}
