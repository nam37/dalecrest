// One scale everywhere, independent of the needs list. Large values are good.
const stats = [
  ['stamina', 'Stamina', 'Physical and mental strength left for the day'],
  ['morale', 'Morale', 'Spirits and confidence in the days ahead'],
];

export function wellbeingMeters(actor) {
  const pair = document.createElement('div');
  pair.className = 'wellbeing';
  for (const [key, label, description] of stats) {
    const meter = document.createElement('div');
    meter.className = 'reserve ' + key;
    meter.setAttribute('role', 'meter');
    meter.setAttribute('aria-label', label);
    meter.setAttribute('aria-description', description);
    meter.setAttribute('aria-valuemin', '0');
    meter.setAttribute('aria-valuemax', '100');
    const name = document.createElement('span'), value = document.createElement('span');
    name.className = 'reserve-name';
    name.textContent = label;
    value.className = 'reserve-value';
    meter.append(name, value);
    pair.append(meter);
  }
  updateWellbeing(pair, actor);
  return pair;
}

export function updateWellbeing(pair, actor) {
  pair.hidden = actor.child || stats.some(([key]) => !Number.isFinite(actor[key]));
  if (pair.hidden) return;
  for (const [i, [key, label, description]] of stats.entries()) {
    const meter = pair.children[i], n = Math.round(actor[key]);
    if (meter.getAttribute('aria-valuenow') === String(n)) continue;
    meter.setAttribute('aria-valuenow', n);
    meter.style.setProperty('--amount', n + '%');
    meter.lastElementChild.textContent = n;
    meter.title = label + ' ' + n + '/100 · ' + description;
  }
}

export function scoreChanges(change) {
  return stats.flatMap(([key]) => {
    const by = change[key];
    return by ? [(by > 0 ? '+' : '−') + Math.abs(by) + ' ' + key] : [];
  }).join(', ');
}

// Only a recent, recorded change belongs beside the meters. It is one influence,
// not an explanation of the entire score or of the resident's next choice.
export function changeText(actor, minute) {
  const change = actor.wellbeingChange;
  if (!change || change.minute > minute || minute - change.minute >= 1440) return '';
  return change.reason + ' · ' + scoreChanges(change) + (change.estimated ? ' (estimated)' : '');
}
