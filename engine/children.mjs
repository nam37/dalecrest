import { dateOf } from './calendar.mjs';
import { daylight } from './seasons.mjs';
import { ageOf, COMES_OF_AGE, tooIll } from './lives.mjs';
import { sweepCottage, WOODPILE_HOLDS } from './households.mjs';
import { place, route, walkingSegment, walkingSpeed } from './roads.mjs';
import { repairLoss, restDay } from './workday.mjs';
import { appearanceOf, createAppearance } from './appearance.mjs';
import { cobblerJob, cobblerOf, cobblerPracticeJob } from './footwear.mjs';
import { noteSchoolmate, recoverSchoolmate, schoolRecord } from './schooldays.mjs';
import { dispatchMessengers, messengerDestination } from './moot-round.mjs';

const DAY = 1440;
const LESSON_MINUTES = 75;
const BOARD_TIME = 13 * 60 + 15;
export const BOARD_MINUTES = 30;
const PRACTICE_MINUTES = 10;
const PRACTICE_INTERVAL = 7 * DAY;
const LESSON_DAYS = new Set(['Monday', 'Wednesday', 'Saturday']);
const schoolAge = (child, minute) => ageOf(child, minute) >= 6 && ageOf(child, minute) < COMES_OF_AGE;
const sunTime = minute => minute % DAY;
const dayOf = minute => Math.floor(minute / DAY);
const fullName = child => [child.name, child.surname].filter(Boolean).join(' ');

export function childView(child, home, minute) {
  return { id: child.id, name: fullName(child), child: true, age: ageOf(child, minute), born: child.born,
    appearance: appearanceOf(child), role: 'Child', home, action: child.action, position: child.position,
    ...schoolRecord(child) };
}

export function childResidents(world) {
  return Object.entries(world.cottages || {}).flatMap(([home, cottage]) =>
    (cottage.children || []).filter(child => child.id && child.action).map(child => childView(child, home, world.minute)));
}

// The saved cottage record owns the child. Its id follows them through moves and into adulthood.
export function prepareChildren({ world, actors, map }) {
  for (const [home, cottage] of Object.entries(world.cottages || {})) {
    for (const child of cottage.children || []) {
      if (!child.id || !child.action) {
        const site = place(map, home);
        if (!site) continue;
        if (!child.id) {
          world.nextChildId = (world.nextChildId || 0) + 1;
          child.id = 'child-' + world.nextChildId;
        }
        const guardian = actors.find(actor => child.parents?.includes(actor.id));
        child.surname ??= guardian?.name.split(' ').at(-1) || '';
        child.position ??= { x: site.at[0], y: site.at[1] };
        child.action ??= { kind: 'rest', label: 'Staying at home', target: home, phase: 'working', remaining: 0 };
      }
      child.appearance ??= createAppearance(child);
      recoverSchoolmate(child, world);
    }
  }
}

function hallFree({ world, actors, map }) {
  const moot = world.moot;
  return place(map, 'hall')?.stage === 2 && (!moot || world.minute < moot.at - 40 || world.minute > moot.at + 100)
    && !actors.some(actor => actor.action.target === 'hall' && ['meeting', 'ballot'].includes(actor.action.kind));
}

export function lessonOffer(actor, state) {
  const { world } = state, minute = world.minute;
  if (!actor.schoolTeacher || tooIll(actor) || sunTime(minute) < 480 || sunTime(minute) > 630
      || !LESSON_DAYS.has(dateOf(minute).weekday) || restDay(minute) || world.school?.lastDay === dayOf(minute)
      || !hallFree(state)
      || !Object.values(world.cottages || {}).some(cottage => cottage.children?.some(child => schoolAge(child, minute)))) return;
  return { duration: LESSON_MINUTES, reason: 'I can teach the children their letters and reading at the hall this morning.' };
}

export function teachMinute(actor, state) {
  const { world } = state, minute = world.minute;
  if (tooIll(actor) || !hallFree(state)) return false;
  const school = world.school ??= {};
  if (!school.lesson) {
    if (school.lastDay === dayOf(minute) || sunTime(minute) > 660) return false;
    school.lastDay = dayOf(minute);
    school.lesson = { teacher: actor.id, name: actor.name, started: minute, taught: 0, pupils: {} };
  }
  if (school.lesson.teacher !== actor.id) return false;
  school.lesson.taught++;
  school.lesson.lastMinute = minute;
  return true;
}

function finishLesson(school, lesson, emit) {
  const pupils = Object.values(lesson.pupils);
  const completed = lesson.taught === LESSON_MINUTES;
  const first = pupils.length > 0 && !school.firstLesson;
  if (first) school.firstLesson = lesson.started;
  const names = pupils.map(pupil => pupil.name).join(', ');
  const text = pupils.length
    ? lesson.name + ' taught ' + (first ? 'the village’s first lesson' : 'a lesson') + ' in letters and reading at the hall. Pupils present included ' + names + '.'
    : lesson.name + ' held time for a lesson at the hall, but no pupils reached it.';
  emit('village', text, [lesson.teacher, ...Object.keys(lesson.pupils)],
    { lesson: 'letters', status: completed ? 'completed' : 'interrupted', first, started: lesson.started,
      minutes: lesson.taught, pupils }, 'hall');
  delete school.lesson;
}

const actionFor = {
  rest: { label: 'Staying at home' },
  outing: { label: 'Exploring the parish' },
  play: { label: 'Playing on the green' },
  salmonWatch: { label: 'Watching the salmon leap' },
  messenger: { label: 'Collecting votes for last night’s moot', reason: 'Too few adults reached the hall last night.' },
  lesson: { label: 'Learning letters at the hall', indoors: true },
  practice: { label: 'Practising letters at the hall', indoors: true },
  sweep: { kind: 'chore', job: 'sweep', label: 'Sweeping the cottage', remaining: 19, indoors: true, reason: 'The cottage floor is due for a sweep.' },
  draw: { kind: 'chore', job: 'draw', label: 'Drawing a pail of water', remaining: 12, reason: 'The common water reserve is low.' },
  kindling: { label: 'Gathering kindling', remaining: 12, reason: 'The woodpile at home is running low.' },
  carrying: { label: 'Taking kindling home', reason: 'The woodpile at home is running low.' },
  apprentice: { job: cobblerPracticeJob, label: 'Sorting leather at the cobbler’s bench', remaining: PRACTICE_MINUTES,
    reason: 'I can learn how to pick leather for a sole while the cobbler works.' },
};

function cobblerPupil(state, weather, lesson) {
  const { world, map } = state, minute = world.minute, time = sunTime(minute);
  if (lesson || time < 540 || time >= 960 || weather.rain > 0.7 || weather.snow > 0.5 || restDay(minute)) return;
  const mentor = cobblerOf(state), action = mentor?.action;
  if (action?.kind !== 'work' || action.job !== cobblerJob || action.target !== mentor.home || action.phase !== 'working'
      || action.apprenticeTaught || action.remaining <= 0 || tooIll(mentor)) return;
  const candidates = [];
  const travel = Math.min(960 - time, action.remaining) - PRACTICE_MINUTES;
  for (const cottage of Object.values(world.cottages || {})) {
    if (cottage.hungry) continue;
    for (const child of cottage.children || []) {
      const age = ageOf(child, minute);
      if (age < 11 || age >= COMES_OF_AGE || !child.action || child.action.kind === 'arrive' || child.action.kind === 'carrying'
          || minute - (child.cobblerPractice?.lastAt ?? -Infinity) < PRACTICE_INTERVAL) continue;
      if (child.action.kind === 'apprentice' && child.action.target === mentor.home) return { child, mentor };
      if (travel < 0) continue;
      const path = route(map, [child.position.x, child.position.y], mentor.home)?.pts;
      if (path && walkingSegment({ child: true, age, position: child.position }, path, travel).passed === path.length) candidates.push(child);
    }
  }
  candidates.sort((a, b) => (a.cobblerPractice?.sessions || 0) - (b.cobblerPractice?.sessions || 0));
  if (candidates.length) return { child: candidates[0], mentor };
}

const choreOf = action => action?.kind === 'chore' ? action.job : action?.kind === 'carrying' ? 'kindling' : action?.kind;

function waterNeeded(world, map) {
  return world.supplies.water + 1 <= world.capacity.water / 2
    && place(map, 'well')?.stage === 2 && repairLoss(world, 'well') !== Infinity;
}

function chooseChore(child, home, cottage, { world, map }, age, day, time, outdoors) {
  const available = job => (time < 900 || choreOf(child.action) === job)
    && !cottage.children.some(sibling => sibling !== child && choreOf(sibling.action) === job);
  if (age >= 10 && outdoors && available('draw') && waterNeeded(world, map)) return ['draw', 'well'];
  if (age >= 8 && outdoors && available('kindling') && cottage.lastKindling !== day
      && !cottage.lodging && cottage.woodpile < 5 && world.supplies.wood > 2) return ['kindling', 'wood'];
  if (available('sweep') && world.minute >= cottage.sweepDue) return ['sweep', home];
}

const childOffset = child => Number(child.id.split('-').at(-1)) % 8 * 8;
const playAt = child => 720 + childOffset(child);
const playEnds = (child, age) => playAt(child) + (age < 8 ? 120 : 180);

function chooseChild(child, home, cottage, state, age, lesson, weather, workshop) {
  const { world } = state;
  const { minute } = world, time = sunTime(minute);
  if (child.action.kind === 'arrive' && child.action.phase === 'travelling') return ['arrive', home];
  if (child.privateOuting != null) {
    const outing = world.happenings && world.haps?.matters[child.privateOuting];
    if (outing?.kind === 'lostChild') return ['outing', outing.data.at];
    delete child.privateOuting;
  }
  if (child.action.kind === 'carrying') return ['carrying', home];
  if (age < 5 || time >= 1080) return ['rest', home];
  if (lesson && age >= 6 && age < COMES_OF_AGE && !cottage.hungry) return ['lesson', 'hall'];
  if (cottage.hungry && time < 680) return ['rest', home];
  if (workshop?.child === child) return ['apprentice', workshop.mentor.home];
  const day = dayOf(minute), offset = childOffset(child);
  const outdoors = !(weather.rain > 0.7 || weather.snow > 0.5);
  if (age >= 6 && time >= 540 + offset && child.lastChoreDay !== day && !restDay(minute)) {
    const chore = chooseChore(child, home, cottage, state, age, day, time, outdoors);
    if (chore) return chore;
  }
  if (outdoors && time >= playAt(child) && time < playEnds(child, age)) {
    const watch = world.salmonRun?.watch;
    if (watch?.id === child.id && minute < watch.until && !child.illness && !cottage.hungry) return ['salmonWatch', 'fishing-bank'];
    return ['play', 'green'];
  }
  return ['rest', home];
}

// A short detour from play, chosen once. Use the ordinary child routine to check
// both pupils before either moves, so a chore or a change of weather releases both.
const nameLetters = child => Array.from(child.name).filter(letter => /\p{L}/u.test(letter));
const lastTurn = child => child.writing ? dayOf(child.writing.at) : -2;
const atDoor = (child, site) => child.action.phase === 'working' && child.action.target === site.id
  && Math.hypot(child.position.x - site.at[0], child.position.y - site.at[1]) <= 0.1;

function choosePair({ world, map, actors }, free) {
  const green = place(map, 'green'), hall = place(map, 'hall'), day = dayOf(world.minute);
  if (!green || actors.filter(a => a.action.target === 'hall' && a.action.remaining > 0).length > 3) return;
  const outward = route(map, green.at, 'hall'), back = route(map, hall.at, 'green');
  if (!outward || !back) return;
  const pupils = free.filter(({ child }) => day - lastTurn(child) >= 2 && child.action.kind === 'play' && atDoor(child, green));
  const sunset = daylight(world.minute).sunset, pairs = [];
  for (const older of pupils) for (const younger of pupils) {
    if (older.age < 9 || older.age <= younger.age) continue;
    const both = [older, younger];
    if (both.every(({ child }) => child.writing?.complete)) continue;
    const speed = walkingSpeed({ child: true, age: younger.age });
    const walk = Math.ceil(outward.length / speed);
    const end = BOARD_TIME + walk + BOARD_MINUTES + Math.ceil(back.length / speed) + 2;
    if (end >= sunset || both.some(({ child, age }) => end >= playEnds(child, age))) continue;
    pairs.push({ older: older.child, younger: younger.child, walk,
      sameHome: older.home === younger.home, last: Math.max(lastTurn(older.child), lastTurn(younger.child)),
      repeat: older.child.writing?.partner === younger.child.id });
  }
  // Prefer mixing households, then the pair that has waited longest. Stable
  // tie-breaks keep the same pair across saves without using the village's dice.
  const order = (a, b) => lastTurn(a) - lastTurn(b) || a.id.localeCompare(b.id);
  pairs.sort((a, b) => a.sameHome - b.sameHome || a.last - b.last || a.repeat - b.repeat
    || order(a.younger, b.younger) || order(a.older, b.older));
  const pair = pairs[0];
  if (pair) return { pupils: [pair.older.id, pair.younger.id], until: world.minute + pair.walk + BOARD_MINUTES + 1, together: 0 };
}

function practicePair(state, weather, workshop) {
  const { world, actors } = state, { minute, school } = world;
  if (!school || (!school.practice && sunTime(minute) !== BOARD_TIME)) return;
  const stop = () => { delete school.practice; };
  if (school.lesson || school.lastDay === dayOf(minute) || restDay(minute) || !hallFree(state)
      || repairLoss(world, 'hall') === Infinity || actors.some(a => a.action.kind === 'teach')
      || (world.moot && world.moot.at >= minute && world.moot.at <= minute + 120)
      || (school.practice && minute >= school.practice.until)) return stop();
  const free = [];
  for (const [home, cottage] of Object.entries(world.cottages || {})) {
    if (cottage.hungry) continue;
    for (const child of cottage.children || []) {
      if (!child.action || !child.position || child.illness || child.privateOuting != null || !schoolAge(child, minute)
          || child.lastLessonAt == null || minute <= child.lastLessonAt || minute - child.lastLessonAt > 7 * DAY) continue;
      const age = ageOf(child, minute);
      if (chooseChild(child, home, cottage, state, age, null, weather, workshop)[0] === 'play') free.push({ child, age, home });
    }
  }
  if (!school.practice) {
    const pair = choosePair(state, free);
    if (!pair) return;
    school.practice = pair;
  }
  const pair = school.practice.pupils.map(id => free.find(p => p.child.id === id)?.child);
  if (pair.some(child => !child)) return stop();
  return pair;
}

function practiseLetters({ world, map }, pair, emit) {
  const { school, minute } = world, hall = place(map, 'hall');
  if (!pair.every(child => child.action.kind === 'practice' && atDoor(child, hall))) return;
  if (++school.practice.together < BOARD_MINUTES) return;
  const marks = pair.map((child, i) => {
    const name = nameLetters(child), done = Array.from(child.writing?.letters || '').length;
    const letters = name.slice(0, done + 1).join(''), complete = done + 1 >= name.length;
    const partner = pair[1 - i];
    noteSchoolmate(child, partner, minute);
    if (complete && !child.writing?.complete) {
      emit('village', fullName(child) + ' wrote “' + letters + '” in full for the first time while practising with ' + fullName(partner) + '.',
        [child.id, partner.id], { writing: 'complete', letters, notable: 4 }, 'hall');
    }
    child.writing = { at: minute, partner: partner.id, letters, complete,
      ...(complete && { learnedAt: child.writing?.learnedAt ?? (child.writing?.complete ? child.writing.at : minute) }) };
    return { name: fullName(child), letters, complete };
  });
  school.lastPractice = { minute, marks };
  delete school.practice;
}

function setChildAction(child, activity, target, map) {
  const spec = actionFor[activity], kind = spec?.kind ?? activity;
  if (child.action.kind === kind && child.action.job === spec?.job && child.action.target === target) return;
  const path = route(map, [child.position.x, child.position.y], target)?.pts;
  if (!path) return;
  child.action = { remaining: 1, ...spec, kind, target, phase: 'travelling', path };
}

function finishChore(child, home, day, chore, result, emit, site, effects) {
  child.lastChoreDay = day;
  child.lastChore = chore;
  emit('work', fullName(child) + ' ' + result + '.', [child.id, ...(child.parents || [])],
    { chore, status: 'completed', home, ...effects }, site);
}

function stepChild(child, home, cottage, state, lesson, weather, workshop, emit, pair, carrier) {
  const { world, map } = state, age = ageOf(child, world.minute);
  const door = carrier && messengerDestination(child, carrier, state);
  const [activity, target] = door ? ['messenger', door]
    : pair?.includes(child) ? ['practice', 'hall']
    : chooseChild(child, home, cottage, state, age, lesson, weather, workshop);
  if (world.salmonRun?.watch?.id === child.id && activity !== 'salmonWatch') delete world.salmonRun.watch;
  setChildAction(child, activity, target, map);
  const action = child.action;
  if (action.phase === 'travelling') {
    const guardian = action.kind === 'arrive' && state.actors.find(actor => actor.id === child.parents?.[0]);
    if (guardian?.action?.kind === 'arrive' && guardian.action.target === home) {
      child.position = { ...guardian.position };
      action.phase = guardian.action.phase;
      action.familyPace = walkingSpeed(guardian);
      return;
    }
    delete action.familyPace;
    if (!action.path) action.path = route(map, [child.position.x, child.position.y], action.target)?.pts;
    if (!action.path) return;
    const { points, passed } = walkingSegment({ child: true, age, position: child.position, action }, action.path);
    if (points.length) {
      const [x, y] = points.at(-1);
      child.position = { x, y };
    }
    action.path.splice(0, passed);
    if (action.path.length) return;
    delete action.path;
    action.phase = 'working';
  }
  if (action.kind === 'lesson' && lesson) {
    const pupil = lesson.pupils[child.id] ??= { id: child.id, name: fullName(child), minutes: 0 };
    pupil.minutes++;
    child.lastLessonAt = world.minute;
  } else if (action.kind === 'apprentice' && workshop?.child === child && --action.remaining <= 0) {
    const { mentor } = workshop, sessions = (child.cobblerPractice?.sessions || 0) + 1;
    child.cobblerPractice = { sessions, lastAt: world.minute, mentor: mentor.name };
    mentor.action.apprenticeTaught = true;
    emit('work', fullName(child) + ' sorted leather with ' + mentor.name + ' and learned how to pick a piece for a sole.',
      [child.id, mentor.id], { apprenticeship: 'cobbling', sessions }, mentor.home);
    setChildAction(child, 'rest', home, map);
  } else if (action.kind === 'chore' && --action.remaining <= 0) {
    const day = dayOf(world.minute);
    if (action.job === 'sweep' && action.target === home && world.minute >= cottage.sweepDue) {
      sweepCottage(cottage, world.minute);
      finishChore(child, home, day, 'sweep', 'swept the cottage floor', emit, home);
    }
    if (action.job === 'draw' && waterNeeded(world, map)) {
      world.supplies.water++;
      finishChore(child, home, day, 'draw', 'drew a pail of water for the common reserve', emit, action.target, { stockDelta: { water: 1 } });
    }
    setChildAction(child, 'rest', home, map);
  } else if (action.kind === 'kindling' && --action.remaining <= 0) {
    setChildAction(child, 'carrying', home, map);
  } else if (action.kind === 'carrying') {
    const day = dayOf(world.minute);
    if (!cottage.lodging && cottage.lastKindling !== day && cottage.woodpile < WOODPILE_HOLDS && world.supplies.wood > 2) {
      cottage.lastKindling = day;
      cottage.woodpile++;
      world.supplies.wood--;
      finishChore(child, home, day, 'kindling', 'brought a bundle of kindling home', emit, home,
        { stockDelta: { wood: -1 }, householdDelta: { woodpile: 1 } });
    }
    setChildAction(child, 'rest', home, map);
  }
}

// One older child can spend part of an ordinary play break watching the run.
// Leave time for the walk back before dusk. No adult decision or random draw.
function salmonWalk(state, weather, workshop, lesson, pair) {
  const { world, map } = state, { salmonRun, minute } = world;
  if (!salmonRun || sunTime(minute) !== 835 || dayOf(minute) % 3 || lesson) return;
  const bank = place(map, 'fishing-bank'), green = place(map, 'green');
  if (!bank || !green) return;
  const out = route(map, green.at, bank.id), back = route(map, bank.at, green.id);
  if (!out || !back) return;
  const candidates = [];
  for (const [home, cottage] of Object.entries(world.cottages || {})) {
    if (cottage.hungry) continue;
    for (const child of cottage.children || []) {
      const age = ageOf(child, minute);
      if (age < 8 || child.illness || child.action?.kind !== 'play' || !atDoor(child, green) || pair?.includes(child)) continue;
      if (chooseChild(child, home, cottage, state, age, null, weather, workshop)[0] !== 'play') continue;
      const speed = walkingSpeed({ child: true, age }), duration = Math.ceil(out.length / speed) + 16;
      if (835 + duration + Math.ceil(back.length / speed) >= Math.min(playEnds(child, age), daylight(minute).sunset)) continue;
      candidates.push({ id: child.id, until: minute + duration });
    }
  }
  if (candidates.length) salmonRun.watch = candidates[Math.floor(dayOf(minute) / 3) % candidates.length];
}

export function tickChildren(state, weather, emit) {
  const { world, actors } = state;
  prepareChildren(state);
  const school = world.school, lesson = school?.lesson;
  const active = lesson?.lastMinute === world.minute ? lesson : null;
  const workshop = cobblerPupil(state, weather, active);
  const pair = practicePair(state, weather, workshop);
  const messengers = world.ballotRound && dispatchMessengers(state, weather, active, workshop, emit);
  salmonWalk(state, weather, workshop, active, pair);
  for (const [home, cottage] of Object.entries(world.cottages || {})) {
    for (const child of cottage.children || []) if (child.action) stepChild(child, home, cottage, state, active, weather, workshop, emit, pair, messengers?.get(child));
  }
  if (pair) practiseLetters(state, pair, emit);
  if (lesson && (!active || actors.find(actor => actor.id === lesson.teacher)?.action.remaining === 0)) finishLesson(school, lesson, emit);
}
