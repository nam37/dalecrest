// Dalecrest's salmon festival is older than the village record. The calendar
// names the occasion. Only residents' completed choices fill the guest book.
import { dateOf, formatDate } from './calendar.mjs';
import { quirk, relieve } from './happenings.mjs';
import { breakfastLoaves } from './households.mjs';
import { remember } from './memory.mjs';
import { warm } from './bonds.mjs';
import { route, walkingSpeed } from './roads.mjs';
import { introduce } from './interests.mjs';
import { fairActionOpen, finishFair } from './salmon-fair.mjs';

const DAY = 1440;
const FIRST_YEAR = 1295;
const dayOf = minute => Math.floor(minute / DAY);

// First Sunday strictly after the river opens on 12 November, including
// years when the opening day itself is a Sunday. All dates are Julian.
export function festivalDates(minute) {
  const { month, year, day } = dateOf(minute);
  // In some years the fortnight starts on 30 or 31 October.
  if (month !== 11 && !(month === 10 && day >= 30)) return;
  let sunday = (dayOf(minute) + 13 - day + (month === 10 ? 31 : 0)) * DAY;
  while (dateOf(sunday).weekday !== 'Sunday') sunday += DAY;
  const number = year - FIRST_YEAR + 1;
  const suffix = number % 100 >= 11 && number % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][number % 10] ?? 'th';
  return { year, number, title: number + suffix + ' Annual Dalecrest Salmon Festival',
    opens: sunday - 14 * DAY + 360, making: sunday - 7 * DAY + 360,
    starts: sunday + 14 * 60, ends: sunday + 20 * 60, clears: sunday + 4 * DAY + 360 };
}

const attendance = {
  dance: { label: 'Dancing at the Salmon Festival', plan: 'dance', result: 'danced on the green', minutes: 36 },
  music: { label: 'Playing a festival reel', plan: 'play a reel', result: 'played a reel on the green', minutes: 40 },
  visit: { label: 'Taking a quiet seat at the Salmon Festival', plan: 'sit by the green', result: 'took a quiet seat by the green', minutes: 32 },
};
const preparations = {
  carve: { label: 'Carving a wooden salmon for the green', result: 'carved a salmon from an offcut and hung it on the green', minutes: 40 },
  garland: { label: 'Hanging reed garlands for the festival', result: 'strung a garland of river reeds across the green', minutes: 30 },
  rehearse: { label: 'Practising a reel for the Salmon Festival', result: 'practised a reel for the festival in the hall', minutes: 32 },
};

const present = (actor, f) => actor.festival?.year === f.year ? actor.festival : null;
const entry = (actor, minute, task) => ({ id: actor.id, arrived: actor.arrived ?? 0, name: actor.name, minute, task });
const account = (f, task, notable = 3) => ({
  happening: 'festival', festival: { year: f.year, number: f.number, task }, notable,
});

export function tickFestival({ world, actors }, emit) {
  const { minute } = world;
  if (!world.happenings || world.festivalEnabled === false) return;
  let f = world.festival;
  if (f && minute >= f.clears) {
    if (f.contributions.some(c => c.task !== 'rehearse')) {
      emit('feast', 'The last Salmon Festival decorations came down from the green.', [], account(f, 'clear'), 'green');
    }
    delete world.festival;
    f = null;
  }
  if (!f) {
    const dates = festivalDates(minute);
    if (!dates || minute < dates.opens || minute >= dates.ends) return;
    f = world.festival = { ...dates, contributions: [], guests: [], phase: 'preparing' };
    if (minute < f.starts) {
      emit('feast', 'Since 1295, Dalecrest has honoured the salmon that help feed it through winter. Plans are open for the ' +
        f.title + ' on Sunday, ' + formatDate(f.starts, 'day') + '.', [], account(f, 'open', 5), 'green');
    }
  }
  if (f.phase === 'preparing' && minute >= f.making && minute < f.starts) {
    f.phase = 'making';
    emit('feast', 'In the week before the Salmon Festival there is room for carvers and garland makers on the green and musicians in the hall.',
      [], account(f, 'making'), 'green');
  }
  if ((f.phase === 'preparing' || f.phase === 'making') && minute >= f.starts) {
    f.phase = 'party';
    emit('feast', 'The green is open for the ' + f.title + ' until eight this evening.', [], account(f, 'party', 5), 'green');
  }
  if (f.phase !== 'party' || minute < f.ends) return;
  f.phase = 'after';
  for (const actor of actors) {
    const own = present(actor, f);
    if (!own?.plan || own.attended || own.missed) continue;
    own.missed = minute;
    const text = actor.name + ' had planned to ' + attendance[own.plan].plan + ' but missed the Salmon Festival.';
    remember(actor, minute, text, [actor.id], 'feast', { importance: 5 });
    emit('feast', text, [actor.id], account(f, 'missed', 2));
  }
  const n = f.guests.length;
  const turnout = n ? n + (n === 1 ? ' resident took part.' : ' residents took part.') : 'Nobody took part this year.';
  emit('feast', 'The ' + f.title + ' ended. ' + turnout, [], account(f, 'close', 5), 'green');
}

// A plan is an intention. It gives a later invitation some weight, but does
// not reserve time, commit anyone else or start another activity on its own.
export function festivalChoices(actor, { world, map }, add) {
  const { minute, festival: f } = world;
  if (!world.happenings || !f || minute >= f.ends || minute < f.opens || actor.illness) return;
  const own = present(actor, f), party = minute >= f.starts;
  if (party ? own?.attended : own?.plan && (minute < f.making || own?.prepared)) return;
  const hour = minute % DAY / 60;
  if (!party && (hour < 14 || hour >= 20)) return;
  const needs = actor.needs, cottage = world.cottages?.[actor.home];
  if (needs.hunger >= 45 || needs.fatigue >= 65 || needs.cold >= 45 || needs.loneliness >= 70 || cottage?.woodpile < 2 ||
      (cottage && (cottage.larder ?? 0) < breakfastLoaves(cottage, minute))) return;
  if (Object.values(actor.helpBook ?? {}).some(p => p.status === 'accepted' && p.helperId === actor.id &&
      p.due >= minute && p.due - minute <= 240)) return;

  const walk = new Map();
  const offer = (task, label, minutes, target, score, reason) => {
    if (!walk.has(target)) {
      const path = route(map, [actor.position.x, actor.position.y], target);
      walk.set(target, path ? Math.max(0, Math.ceil(path.length / walkingSpeed(actor)) - 1) : Infinity);
    }
    const deadline = party ? f.ends : Math.min(f.starts, dayOf(minute) * DAY + 20 * 60);
    if (minute + walk.get(target) + minutes >= deadline) return;
    const action = { kind: 'festival', season: f.year, festivalTask: task, label, target, remaining: minutes,
      ...(target === 'hall' && { indoors: true }) };
    // A personal inclination breaks ties between equally suitable activities.
    const inclination = quirk(actor, task.replace(/^plan-/, '') + ':festival:' + f.year);
    add('festival:' + f.year + ':' + task, action, score + 8 * (inclination - 0.5), reason);
  };
  const likes = key => actor.pastimes?.n?.[key] || actor.interestHistory?.sessions?.some(s => s.key === key);
  const musical = likes('pipe') || likes('sing') || actor.songwriting;
  const lively = actor.traits.includes('gregarious');
  const quiet = actor.traits.includes('reserved') || actor.stamina <= 40;
  const interest = { dance: lively ? 9 : 0, visit: quiet ? 10 : 0, music: musical ? 12 : 0 };
  const eagerness = 10 * quirk(actor, dayOf(minute) + ':festival');
  if (party) {
    for (const [task, option] of Object.entries(attendance)) {
      const intended = own?.plan === task;
      const score = 41 + eagerness + interest[task] + (intended ? 12 : 0) + (task === 'music' && own?.prepared === 'rehearse' ? 9 : 0);
      offer(task, option.label, option.minutes, 'green', score,
        intended ? 'I have been looking forward to this since I made my plans.' : 'The Salmon Festival is on the green today.');
    }
    return;
  }
  // Some locals think ahead. Others leave things until the last few
  // afternoons. This changes appeal, never the times they can choose.
  const daysLeft = dayOf(f.starts) - dayOf(minute);
  const timing = days => Math.min(12, Math.abs(daysLeft - days * quirk(actor, f.year + ':organising')) * 2.5);
  if (!own?.plan) {
    for (const [task, option] of Object.entries(attendance)) {
      offer('plan-' + task, 'Making plans to ' + option.plan + ' at the Salmon Festival', 12, 'hall',
        24 + eagerness + interest[task] - timing(14), 'I could put my name down for the Salmon Festival.');
    }
  }
  if (minute >= f.making && !own?.prepared) {
    const affinity = {
      carve: likes('whittle') || actor.trade === 'mend' ? 12 : 0,
      garland: likes('stitch') || actor.trade === 'weave' ? 12 : lively ? 5 : 0,
      rehearse: own?.plan === 'music' || musical ? 12 : 0,
    };
    for (const [task, option] of Object.entries(preparations)) {
      offer(task, option.label, option.minutes, task === 'rehearse' ? 'hall' : 'green',
        25 + eagerness + affinity[task] - timing(7), 'I have time to help prepare for the Salmon Festival.');
    }
  }
}

// Vary the invitation without consuming random numbers or changing what a
// reply can start. Leave the resident free to change their plan at the party.
export function festivalShortlist(actor, minute, ids, feasible) {
  const task = id => feasible.get(id).festivalTask;
  const day = dayOf(minute);
  const rank = id => (actor.festival?.year === feasible.get(id).season && actor.festival.plan === task(id) ? 3 : 0)
    + (Math.round(actor.stamina) <= 40 && ['visit', 'plan-visit', 'carve'].includes(task(id)) ? 1 : 0)
    + quirk(actor, task(id) + ':festival:' + day + ':' + Math.floor(minute / 120));
  const ranked = ids.toSorted((a, b) => rank(b) - rank(a));
  const planning = id => task(id).startsWith('plan-');
  const other = ranked.find(id => planning(id) !== planning(ranked[0]));
  return other ? [ranked[0], other] : ranked.slice(0, 2);
}

// Keep the model's view local. The date and custom are common knowledge.
// Private plans, the guest list and the season's unreported yield stay out.
export function festivalContext(actor, world, menu) {
  const f = world.festival;
  if (!f || ![...menu.values()].some(a => a.kind === 'festival')) return;
  const own = present(actor, f);
  return { occasion: f.title, custom: 'Since 1295 the village has honoured the salmon that help feed it through winter.',
    on: formatDate(f.starts, 'day') + ', 2 to 8 pm on the green',
    ...(f.phase === 'party' && { effort: 'A dance takes strength. A quiet visit can restore it. Plans can change.' }),
    ...(own?.plan && { myPlan: attendance[own.plan].plan }),
    ...(own?.prepared && { myContribution: preparations[own.prepared].result }) };
}

export function festivalActionOpen(action, world) {
  if (action.fair) return fairActionOpen(action, world);
  const f = world.festival;
  if (!world.happenings || !f || f.year !== action.season) return false;
  const task = action.festivalTask;
  if (Object.hasOwn(attendance, task)) return world.minute >= f.starts && world.minute < f.ends;
  const opening = Object.hasOwn(preparations, task) ? f.making : f.opens;
  return world.minute >= opening && world.minute < f.starts && world.minute % DAY >= 14 * 60 && world.minute % DAY < 20 * 60;
}

function share(a, b, minute, text, emit, outcome, site) {
  const ids = [a.id, b.id];
  for (const [actor, other] of [[a, b], [b, a]]) {
    warm(actor, other.id, 2, minute, text);
    remember(actor, minute, text, ids, 'social', { importance: 5 });
  }
  emit('feast', text, ids, outcome, site);
}

// Someone sitting on the green can thank a maker in person. A maker who
// stayed home has no way to know a stranger admired their work.
function admire(visitor, { actors, world }, emit) {
  const f = world.festival;
  const maker = actors.find(other => other !== visitor && present(other, f)?.prepared &&
    !other.festival.praised && other.festival.prepared !== 'rehearse' &&
    other.action.target === 'green' && other.action.phase === 'working' &&
    Math.hypot(other.position.x - visitor.position.x, other.position.y - visitor.position.y) <= 3);
  if (!maker) return;
  maker.festival.praised = world.minute;
  const piece = maker.festival.prepared === 'carve' ? 'wooden salmon' : 'reed garland';
  const outcome = account(f, 'thanks', 4);
  outcome.festival.maker = maker.id;
  share(visitor, maker, world.minute, visitor.name + ' thanked ' + maker.name + ' for the ' + piece +
    ' on the festival green.', emit, outcome, 'green');
}

export function finishFestival(actor, state, emit) {
  const { world } = state, { action } = actor;
  if (action.fair) return finishFair(actor,state,emit);
  if (!festivalActionOpen(action, world) || action.phase !== 'working') return;
  const { minute, festival: f } = world, task = action.festivalTask;
  const own = present(actor, f) ?? { year: f.year };
  const plan = task.startsWith('plan-') && task.slice(5);
  let text;
  if (plan) {
    if (own.plan || !Object.hasOwn(attendance, plan)) return;
    own.plan = plan;
    own.plannedAt = minute;
    text = actor.name + ' made plans to ' + attendance[plan].plan + ' at the ' + f.title + '.';
  } else if (Object.hasOwn(preparations, task)) {
    if (own.prepared) return;
    own.prepared = task;
    own.preparedAt = minute;
    f.contributions.push(entry(actor, minute, task));
    text = actor.name + ' ' + preparations[task].result + '.';
    introduce(actor, { carve: 'whittle', garland: 'stitch', rehearse: 'pipe' }[task], minute, text);
  } else {
    if (own.attended || !Object.hasOwn(attendance, task)) return;
    own.attended = task;
    own.attendedAt = minute;
    f.guests.push(entry(actor, minute, task));
    text = actor.name + ' ' + attendance[task].result + ' at the ' + f.title + '.';
    if (task === 'dance') actor.needs.fatigue = Math.min(100, actor.needs.fatigue + 5);
  }
  actor.festival = own;
  relieve(actor, plan ? 5 : own.attended ? 36 : 20);
  remember(actor, minute, text, [actor.id], 'feast', { importance: plan ? 4 : 6 });
  const outcome = account(f, task, plan ? 2 : 4);
  if (own.attended && own.attended === own.plan) outcome.festival.keptPlan = true;
  if (action.decisionTraceId != null) outcome.actionTraceId = action.decisionTraceId;
  emit('feast', text, [actor.id], outcome, action.target);
  if (task === 'visit') admire(actor, state, emit);
}

// A later friendly meeting can turn to the festival. Both had to be there,
// though each may have spent the afternoon doing something different.
export function recallFestival(a, b, world, emit) {
  const f = world.festival;
  if (f?.phase !== 'after' || !world.happenings || ![a, b].every(p => present(p, f)?.attended && !p.festival.recalled)) return;
  a.festival.recalled = b.festival.recalled = world.minute;
  share(a, b, world.minute, a.name + ' and ' + b.name + ' talked over their afternoon at the ' +
    f.title + '.', emit, account(f, 'recall'), a.action.target);
}
