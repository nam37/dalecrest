// The intermediate settings let the study isolate the cost and effect of each
// change. Old saves and villages without Interests keep their original rules.
export function agencyLevel(world) {
  if (!world?.interests || !world.happenings) return 0;
  const mode = world.personalAgency;
  return mode === true || mode === 'full' ? 3 : mode === 'recall' ? 2 : mode === 'routines' ? 1 : 0;
}

export function configureAgency(world, value) {
  const before = world.personalAgency;
  if (value === '1' || value === true || value === 'full') world.personalAgency = 'full';
  else if (value === 'routines' || value === 'recall') world.personalAgency = value;
  else delete world.personalAgency;
  return before !== world.personalAgency;
}

// Each newer mode includes the preceding stages. Disabling any prerequisite
// also disables the overlay when loading an old or partially configured save.
export const projectMode = world => agencyLevel(world) === 3 && ['projects', 'drives', 'turns'].includes(world.mindRebuild);
export const driveMode = world => projectMode(world) && world.mindRebuild !== 'projects';
export const turnMode = world => driveMode(world) && world.mindRebuild === 'turns';

// The quiet and projects modes run village-wide. The older quiet-only
// allowlist remains readable for rehearsals of the first release.
export function configureMindRebuild(world, value) {
  const before = world.mindRebuild;
  if (agencyLevel(world) === 3 && typeof value === 'string' && /^(?:turns|drives|projects|quiet(?::[a-z0-9_-]+(?:,[a-z0-9_-]+)*)?)$/.test(value)) {
    world.mindRebuild = value;
  } else delete world.mindRebuild;
  return before !== world.mindRebuild;
}

export function quietPilot(world, actor) {
  const mode = world?.mindRebuild;
  if (typeof mode !== 'string' || agencyLevel(world) !== 3) return false;
  return projectMode(world) || mode === 'quiet' || (mode.startsWith('quiet:') && mode.slice(6).split(',').includes(actor.id));
}
