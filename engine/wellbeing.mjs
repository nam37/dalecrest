// Positive reserves, separate from urgent needs. They influence preferences
// among possible actions. They never make an unavailable action possible.
import { enjoysFishing } from './foraging.mjs';

const bound = value => Math.max(0, Math.min(100, value));
const DAY = 1440;
export const STAMINA_WINDOW = 2 * DAY;
export const MORALE_WINDOW = 7 * DAY;

// The same surroundings can leave someone tired but encouraged. The body catches
// up within hours, while the effects of a good or bad day linger into the next.
function strength({ fatigue = 0, hunger = 0, cold = 0, loneliness = 0 }) {
  return 100 - 0.88 * fatigue - 0.23 * hunger - 0.32 * cold - 0.08 * loneliness;
}

function outlook({ loneliness = 0, hunger = 0, cold = 0, fatigue = 0 }) {
  return 70 - 0.35 * loneliness - 0.15 * hunger - 0.18 * cold - 0.08 * fatigue;
}

export function startWellbeing(actor) {
  if (!Number.isFinite(actor.stamina)) actor.stamina = bound(strength(actor.needs));
  if (!Number.isFinite(actor.morale)) actor.morale = bound(outlook(actor.needs));
}

// Use the same readings as the meters, including a real zero. Older observations
// without scores give the chooser no information about the resident's reserves.
export function wellbeingOf(actor) {
  if (!Number.isFinite(actor.stamina) || !Number.isFinite(actor.morale)) return;
  return { stamina: Math.round(actor.stamina), morale: Math.round(actor.morale) };
}

export const lowStamina = actor => Number.isFinite(actor?.stamina) && Math.round(actor.stamina) <= 40;
export const lowMorale = actor => Number.isFinite(actor?.morale) && Math.round(actor.morale) <= 50;

const follows = (minutes, halfLife) => 1 - 0.5 ** (minutes / halfLife);
const awakeRate = follows(1, 100), restRate = follows(1, 60), moraleRate = follows(1, DAY);

// The replay can advance a whole interval of like conditions in one step.
export function sustain(actor, minutes = 1) {
  const { needs, action, illness } = actor;
  const walking = action?.phase === 'travelling';
  const resting = !walking && action?.kind === 'rest';
  const effort = walking ? 7 : action?.kind === 'work' ? 10 : resting ? -8 : 0;
  const target = bound(strength(needs) - effort - (illness ? 15 : 0));
  const rate = minutes === 1 ? (resting ? restRate : awakeRate) : follows(minutes, resting ? 60 : 100);
  actor.stamina += (target - actor.stamina) * rate;
  actor.morale += (bound(outlook(needs)) - actor.morale) * (minutes === 1 ? moraleRate : follows(minutes, DAY));
}

function change(actor, minute, reason, morale, stamina = 0) {
  const before = actor.morale, energy = actor.stamina;
  actor.morale = bound(before + morale);
  actor.stamina = bound(energy + stamina);
  const moodChange = Math.round(actor.morale) - Math.round(before);
  const strengthChange = Math.round(actor.stamina) - Math.round(energy);
  const applied = { morale: moodChange, stamina: strengthChange };
  if (moodChange || strengthChange) actor.wellbeingChange = { minute, reason, ...applied };
  return applied;
}

const quiet = new Set(['angle', 'birds', 'stars', 'whittle', 'stitch']);
export const quietPastime = action => action.kind === 'pastime' && quiet.has(action.pastime);
const setbacks = new Set(['low', 'sore', 'ashamed', 'worried', 'shaken', 'envious', 'restless']);
// The tone of retold news, a contest or a nightfall recap doesn't tell us how
// each person felt. Restrict shared changes to direct, two-sided encounters.
const encounters = new Set(['banter', 'thanks', 'comfort', 'confide', 'quarrel', 'grumble', 'coldShoulder',
  'advice', 'tease', 'peace', 'welcome', 'gift', 'compliment', 'knack', 'walkStory']);

// A completed sitting, not seeing something on a menu, is evidence of taking
// an interest. A difficult experience can disappoint even an enthusiast.
export function experiencePastime(actor, session, sour = false) {
  const { minute, key, mood, finished, introduction } = session;
  if (key === 'explore') return change(actor, minute, sour ? 'A cold walk' : 'Exploring the countryside',
    sour ? -2 : 3, session.site === 'fell-bilberries' ? -4 : -2);
  if (sour || setbacks.has(mood)) return change(actor, minute, 'A disappointing pastime', -2);
  const reason = finished ? 'Finished a personal project' : introduction ? 'Tried a new pastime' : 'Time for a pastime';
  change(actor, minute, reason, (finished ? 5 : introduction ? 4 : 2) + (mood ? 1 : 0), quiet.has(key) ? 4 : 0);
}

// The same outcomes are used by the live minute and the historical estimate.
// Entries are [reason, morale, stamina]. Spending strength can lift spirits.
const festivalEffects = {
  carve: ['Carved a wooden salmon', 4, 3],
  garland: ['Hung a festival garland', 4, -4],
  rehearse: ['Practised a festival reel', 3, -2],
  dance: ['Danced at the Salmon Festival', 6, -10],
  music: ['Played for the Salmon Festival', 5, -5],
  visit: ['A quiet visit to the festival', 4, 3],
  missed: ['Missed a planned festival visit', -3, 0],
  recall: ['Shared a festival memory', 1, 0],
};

function festivalExperience(actor, minute, { year, task, maker, keptPlan }) {
  const own = actor.festival?.year === year ? actor.festival : null;
  if (own?.effects?.[task]) return;
  let applied;
  if (task.startsWith('plan-')) applied = change(actor, minute, 'Looking forward to the Salmon Festival', 2);
  else if (task === 'thanks' && actor.id === maker) applied = change(actor, minute, 'A neighbour admired my decoration', 3);
  else if (Object.hasOwn(festivalEffects, task)) {
    const [reason, spirits, energy] = festivalEffects[task];
    applied = change(actor, minute, reason, spirits + (keptPlan ? 2 : 0), energy);
  }
  // Save the change actually visible on the meters, including a cap at 100.
  // A later memory may replace wellbeingChange long before the party starts.
  if (own && applied) (own.effects ??= {})[task] = applied;
}

// Only structured outcomes affecting this resident count. A rumour or a
// repeated mention of the same incident is not a second experience.
export function experienceOutcome(actor, minute, outcome) {
  if (outcome.festival?.task) festivalExperience(actor, minute, outcome.festival);
  else if (outcome.happening === 'walkInterrupted') change(actor, minute, 'Had to turn back', -1);
  else if (outcome.happening === 'performance' && outcome.guests > 0)
    change(actor, minute, 'Performed for neighbours', 4, -4);
  else if (outcome.happening === 'performance' && outcome.reply === 'join')
    change(actor, minute, 'Shared a performance', 1);
  else if (outcome.life === 'moved' || outcome.housing?.movedIn.includes(actor.id) ||
      (outcome.arrival === 'family' && !outcome.lodging)) change(actor, minute, 'Settled into a home of my own', 10);
  else if (outcome.housing) change(actor, minute, 'Helped finish a cottage', 3);
  else if (outcome.goal?.status === 'met') change(actor, minute, 'Met a goal', 5);
  else if (outcome.goal?.status === 'missed') change(actor, minute, 'Missed a goal', -4);
  else if (outcome.sharedMeal) change(actor, minute, 'Shared a meal', 1);
  else if (outcome.verb === 'kept') change(actor, minute, 'A promise kept', 2);
  else if (outcome.verb === 'broken') change(actor, minute, 'A broken promise', -3);
  else if (outcome.life === 'married' || outcome.life === 'born') change(actor, minute, 'A family milestone', 8);
  else if (outcome.life === 'ill') change(actor, minute, 'Fell ill', -4, -8);
  else if (outcome.life === 'recovered') change(actor, minute, 'Recovered from illness', 4);
  else if (outcome.status === 'completed' && outcome.job === 'fish' && enjoysFishing(actor)) {
    change(actor, minute, 'Time spent fishing', 2);
  } else if (encounters.has(outcome.happening)) {
    if (outcome.tone === 'warm') change(actor, minute, 'A happy encounter', 1);
    if (outcome.tone === 'sour') change(actor, minute, 'A difficult encounter', -2);
  }
}

export function noteExperiences(actors, minute, events) {
  for (const actor of actors) {
    const session = actor.interestHistory?.sessions?.at(-1);
    if (session?.minute === minute) {
      const sour = events.some(e => e.outcome?.happening === 'pastime' && e.outcome.tone === 'sour' && e.actorIds.includes(actor.id));
      experiencePastime(actor, session, sour);
    }
    for (const event of events) {
      if (event.outcome && event.actorIds.includes(actor.id)) experienceOutcome(actor, minute, event.outcome);
    }
  }
}

// Local play already weighs needs, duties, interests and a little chance.
// Tilt close decisions without making a second random draw. Ordinary ratings
// have a small effect, and unusually high or low ones reach a fixed limit.
const fraction = value => Math.max(0, Math.min(1, value));
export function localPreference(actor, choices) {
  const ordinary = choices[0]; // sorted by the local score, highest first
  const reserves = wellbeingOf(actor);
  if (!reserves || !ordinary || ordinary.commitmentId || ordinary.requestId ||
      ordinary.feast || ordinary.householdBreakfast ||
      !['work', 'report', 'rest', 'social', 'leisure', 'pastime', 'compose', 'festival'].includes(ordinary.kind)) return ordinary;
  const tired = fraction((55 - reserves.stamina) / 35);
  const ready = fraction((reserves.stamina - 60) / 30);
  const discouraged = fraction((58 - reserves.morale) / 25);
  const confident = fraction((reserves.morale - 60) / 20);
  // Strength can lag behind a tiring shift. As fatigue rises towards 50,
  // ease off the extra pull of work and let an existing wish to rest stand.
  const fresh = fraction((50 - actor.needs.fatigue) / 15);
  let best = ordinary, highest = -Infinity, boost = 0;
  for (const action of choices) {
    let change = 0;
    if (action.kind === 'rest') change = 30 * tired;
    else if (action.kind === 'festival') {
      const task = action.festivalTask;
      const quiet = ['carve', 'visit', 'plan-visit'].includes(task);
      change = quiet ? 12 * tired + 7 * discouraged : 4 * ready + 3 * confident - 14 * tired;
    }
    else if (action.kind === 'social') change = 14 * discouraged * fraction((actor.relationships?.[action.friendId] ?? 0) / 50);
    else if (action.company) change = 9 * discouraged;
    else if (action.kind === 'pastime' || action.kind === 'compose') {
      const project = action.kind === 'compose' || actor.pastimes?.work?.[action.pastime];
      change = 13 * discouraged + (project ? 5 * confident : 0) + (quietPastime(action) ? 10 : -5) * tired;
    } else if ((action.kind === 'work' || action.kind === 'report') && !action.commitmentId && !action.requestId) {
      const effort = action.remaining >= 45 ? 1 : 0.4;
      change = effort * (fresh * (3 * ready + 6 * confident * (1 - tired)) - 15 * tired - 5 * discouraged);
      if (action.job === 'fish' && enjoysFishing(actor)) change += fresh * 10 * discouraged;
    }
    if (action.score + change > highest) {
      highest = action.score + change;
      best = action;
      boost = change;
    }
  }
  // Only give a personal reason when the preference actually changed the
  // winner. Model replies have their own recorded basis and never come here.
  if (best === ordinary || boost <= 0) return best;
  let reason;
  if (best.kind === 'rest') reason = 'I could use a rest to get my strength back.';
  else if (best.kind === 'social' || best.company) reason = 'Some company might lift my spirits.';
  else if (best.kind === 'pastime' && tired && quietPastime(best)) reason = 'I have enough strength for something quiet that I enjoy.';
  else if (best.kind === 'pastime' && discouraged) reason = 'Time for something I enjoy might lift my spirits.';
  else if (best.job === 'fish' && enjoysFishing(actor) && discouraged) reason = 'Fishing might lift my spirits, and I could bring home supper.';
  return reason ? { ...best, reason } : best;
}
