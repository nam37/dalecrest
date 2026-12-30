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
