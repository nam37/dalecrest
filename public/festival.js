import { formatDate } from '../engine/calendar.mjs';
import { residentAtLink } from './record-links.js';
import { scoreChanges } from './wellbeing.js';

const plans = { dance: 'dance', music: 'play a reel', visit: 'sit by the green' };
const roles = {
  carve: 'Carved a wooden salmon', garland: 'Hung a reed garland', rehearse: 'Rehearsed a reel',
  dance: 'Danced on the green', music: 'Played a reel', visit: 'Sat by the green',
};

export function festivalEntries(person) {
  const own = person.festival;
  if (!own) return [];
  const notes = [];
  function add(minute, task, label) {
    const change = own.effects?.[task];
    notes.push({ minute, label, effect: change ? scoreChanges(change) || 'No change' : '' });
  }
  if (own.plan) add(own.plannedAt, 'plan-' + own.plan, (own.attended || own.missed ? 'Planned to ' : 'Plans to ') + plans[own.plan]);
  if (own.prepared) add(own.preparedAt, own.prepared, roles[own.prepared]);
  if (own.praised) add(own.praised, 'thanks', 'Thanked by a neighbour');
  if (own.attended) add(own.attendedAt, own.attended, roles[own.attended]);
  if (own.missed) add(own.missed, 'missed', 'Missed the gathering');
  if (own.recalled) add(own.recalled, 'recall', 'Shared a memory afterwards');
  return notes.sort((a, b) => a.minute - b.minute);
}

export const festivalStage = {
  preparing: 'Making plans', making: 'Making ready', party: 'On the green now', after: 'After the gathering',
};

export function festivalSummary(f, people) {
  const day = 'Sunday, ' + formatDate(f.starts, 'day');
  if (f.phase === 'party') {
    const present = people.filter(p => p.action?.kind === 'festival' && p.action.phase === 'working').length;
    return (present ? present + (present === 1 ? ' resident is' : ' residents are') + ' taking part now.' :
      'The green is open for dancing, music and company.') + ' The gathering ends at 8 pm.';
  }
  if (f.phase === 'after') {
    const n = f.guests.length;
    const turnout = n ? n + (n === 1 ? ' resident took part' : ' residents took part') : 'Nobody took part';
    return turnout + ' on ' + day + '.' + (f.contributions.some(c => c.task !== 'rehearse') ?
      ' The decorations stay up until ' + formatDate(f.clears, 'day') + '.' : '');
  }
  return day + ' · 2 to 8 pm on the green. ' + (f.phase === 'preparing' ?
    'Decorating and rehearsals begin on ' + formatDate(f.making, 'day') + '.' :
    'Decorating on the green and rehearsals in the hall.');
}

// The roll is a record of finished activities. Link to the resident at
// the time of the entry, even if someone else has since taken their name.
export function renderFestival(panel, world, people) {
  const f = world.happenings && world.festival;
  panel.hidden = !f;
  if (!f) {
    delete panel.dataset.signature;
    return;
  }
  const summary = festivalSummary(f, people);
  const count = people.filter(p => p.festival?.year === f.year && p.festival.plan).length;
  const signature = JSON.stringify([f.year, f.phase, count, f.contributions.length, f.guests.length, summary,f.fair]);
  if (panel.dataset.signature === signature) return;
  panel.dataset.signature = signature;
  panel.querySelector('h2').textContent = f.title;
  panel.querySelector('.eyebrow').textContent = festivalStage[f.phase] + ' · ' + f.year;
  const m=f.fair;
  const number=obj=>Object.values(obj).reduce((s,n)=>s+n,0);
  const fair=m ? ' Salmon Fair · '+(m.closed?'Closed':m.paused?'Paused':m.approved?'Stall approved':'No stall approval')+
    ' · '+number(m.made)+' made · '+number(m.kept)+' kept · '+number(m.sales)+' sold'+
    (m.arrived?' · '+m.visitors.length+' visitors':'')+
    Object.entries(m.imports).map(([id,n])=>' · '+n+' '+id+' received').join('') : '';
  panel.querySelector('.festival-date').textContent = summary+fair;
  const details = panel.querySelector('details'), list = panel.querySelector('dl');
  const entries = [...f.contributions, ...f.guests];
  details.hidden = !entries.length;
  const totals = [];
  if (f.contributions.length) totals.push(f.contributions.length + (f.contributions.length === 1 ? ' contribution' : ' contributions'));
  if (f.phase === 'party' || f.phase === 'after') totals.push(f.guests.length + (f.guests.length === 1 ? ' completed visit' : ' completed visits'));
  panel.querySelector('summary').textContent = 'Village roll · ' + totals.join(' · ');
  const plans = panel.querySelector('.festival-plans');
  plans.hidden = f.phase === 'party' || f.phase === 'after' || !count;
  plans.textContent = count + (count === 1 ? ' resident has' : ' residents have') + ' made plans.';
  // Leave an open roll and its keyboard focus alone as people come and go.
  const key = [f.year, entries.length].join(':');
  if (list.dataset.key === key) return;
  list.dataset.key = key;
  const focused = list.contains(document.activeElement) && document.activeElement.getAttribute('href');
  list.replaceChildren();
  for (const [task, title] of Object.entries(roles)) {
    const rows = entries.filter(row => row.task === task);
    if (!rows.length) continue;
    const names = document.createElement('dd');
    for (const row of rows) {
      if (names.childNodes.length) names.append(', ');
      names.append(Object.assign(document.createElement('a'), { href: residentAtLink(row.id, row.minute), textContent: row.name }));
    }
    const group = document.createElement('div');
    group.append(Object.assign(document.createElement('dt'), { textContent: title }), names);
    list.append(group);
  }
  if (focused) [...list.querySelectorAll('a')].find(a => a.getAttribute('href') === focused)?.focus({ preventScroll: true });
}
