// The point on the lane is where walkers arrive. An errand on the way there,
// a queue and an action that just ended do not count as being in the room.
export function atBuilding(person, site) {
  const a = person.action;
  return a?.target === site.id && a.phase === 'working' && a.remaining > 0 && !a.queued
    && !!person.position && !!site.at && Math.hypot(person.position.x - site.at[0], person.position.y - site.at[1]) <= 1.5;
}

export function groupActivities(people) {
  const groups = new Map();
  for (const { name, action } of people) {
    const label = action.kind === 'ballot' ? 'Voting at the moot' : action.label;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(name);
  }
  return Array.from(groups, ([activity, names]) => ({ activity, names }));
}

// Keep a single dated glimpse for an empty hall. This is display state only,
// not a new chronicle item, memory, or prompt. A glimpse records presence,
// never a claim that somebody finished a meal or completed a job.
export function rememberHall(world, hall, actors) {
  if (hall?.stage !== 2) return;
  const people = actors.filter(a => atBuilding(a, hall));
  for (const cottage of Object.values(world.cottages || {})) {
    for (const child of cottage.children || []) {
      if (atBuilding(child, hall)) people.push({ name: [child.name, child.surname].filter(Boolean).join(' '), action: child.action });
    }
  }
  if (people.length) world.lastAtHall = { minute: world.minute, groups: groupActivities(people) };
}
