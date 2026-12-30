// An outing is a pastime. Pick a place from the resident's own experience
// before considering whether any work or discovery is possible there.
import { FELL } from './fell-paths.mjs';
import { dist } from './geom.mjs';
import { feel, has, quirk, talk, told } from './happenings.mjs';
import { place, route, walkingSpeed } from './roads.mjs';
import { confirmReportedSpring, exploreForBrine, recentSpringReport } from './salt.mjs';
import { daylight } from './seasons.mjs';
import { activePursuit, notePlace, pursuitKey, pursuitsOn } from './pursuits.mjs';
import { lowStamina } from './wellbeing.mjs';

const DAY = 1440, VISIT = 40;
const walks = new Map([
  ['wood', {
    label: 'Exploring the edge of the coppice',
    sights: ['followed a narrow trail among the trees', 'found a sheltered spot at the edge of the coppice'],
  }],
  ['fishing-bank', {
    label: 'Exploring the riverbank',
    sights: ['watched the eddies along the riverbank', 'walked the riverbank looking for tracks in the mud'],
  }],
  [FELL, {
    label: 'Exploring the Lower fell',
    sights: ['looked back at the village from the Lower fell', 'followed a winding trail across the Lower fell'],
  }],
]);

function curiosity(actor, minute) {
  const history = actor.interestHistory;
  const recent = time => time > minute - 7 * DAY && time <= minute;
  const heard = history?.introductions?.explore;
  // The choice is in the resident's voice. Watching shows only the underlying fact.
  if (recent(heard?.minute)) return { reason: heard.cause, evidence: 'A neighbour told them about a walk this week.' };
  if (history?.sessions?.some(s => s.key === 'explore' && recent(s.minute)))
    return { reason: 'I wonder what else I might see on a walk.', evidence: 'They explored another spot earlier this week.' };
  if (history?.sessions?.some(s => s.key === 'ramble' && recent(s.minute)))
    return { reason: 'My last walk left me wondering what lies a little farther on.', evidence: 'They took a walk along the wood’s edge this week.' };
  const sinceHunt = Math.floor(minute / DAY) - actor.outings?.hunt;
  if (sinceHunt >= 0 && sinceHunt < 3)
    return { reason: 'I wonder where the game trails lead.', evidence: 'They have been out hunting in the past few days.' };
  if (has(actor, 'restless'))
    return { reason: 'I would like to see somewhere beyond my usual rounds.', evidence: 'They’re restless by nature and have time for a walk.' };
}

export function explorationWalk(actor, state, sky, scout) {
  const { world, map } = state, { minute } = world;
  if (world.explorationEnabled === false || actor.child || actor.illness || sky.rain > 0.7 || sky.snow > 0.55) return;
  const p = activePursuit(actor, world);
  const spark = curiosity(actor, minute) ?? (p && { reason: p.text, evidence: 'They have been thinking about a walk.' });
  if (!spark) return;
  const day = Math.floor(minute / DAY), time = minute % DAY, sun = daylight(minute);
  const seen = actor.observations?.explored ?? {};
  if (time < sun.sunrise || time + VISIT >= sun.sunset ||
      Object.values(seen).some(visit => Math.floor(visit.minute / DAY) === day)) return;
  const here = [actor.position.x, actor.position.y], speed = walkingSpeed(actor);
  const possible = [];
  for (const [target, walk] of walks) {
    const site = place(map, target);
    if (site?.stage !== 2 || dist(here, site.at) < 0.05) continue;
    const out = route(map, here, target), back = route(map, site.at, actor.home);
    if (!out || !back) continue;
    const homeBy = time + Math.ceil(out.length / speed) + VISIT + Math.ceil(back.length / speed);
    if (pursuitsOn(world) && lowStamina(actor) && homeBy - time > 75) continue;
    if (homeBy >= sun.sunset) continue;
    possible.push({ target, site, walk, homeBy, last: seen[target]?.minute ?? -1 });
  }
  if (!possible.length) return;
  // Prefer new ground. Rebuilding a menu must never roll a different walk.
  const oldest = Math.min(...possible.map(p => p.last));
  const options = possible.filter(p => p.last === oldest);
  const intended = p && possible.find(option => option.target === p.target);
  if (p && !intended && !curiosity(actor, minute)) return;
  const report = !p && recentSpringReport(actor, world) && possible.find(option => option.target === FELL);
  const { target, site, walk, homeBy, last } = intended ?? (report || options[Math.floor(quirk(actor, 'walk:' + day) * options.length)]);
  const why = intended ? p.text : report ? 'I could see for myself whether there is brine where my neighbour saw it.' :
    last < 0 ? spark.reason : 'I would like to go back and see what has changed.';
  const survey = target === FELL && scout && VISIT >= scout.remaining && homeBy < world.saltPlan.end * 60;
  return { target, destination: site.name, label: walk.label, reason: why, remaining: VISIT,
    walkEvidence: intended ? (p.wait ? 'Trying again. Last time, ' + p.wait[0].toLowerCase() + p.wait.slice(1) + ' ' :
      p.origin.witnessId ? 'Inspired by a neighbour’s story. ' :
      p.origin.activity === 'hunt' ? 'An earlier hunt gave them the idea. ' :
        'An earlier visit gave them the idea. ') + '“' + p.text + '”' :
      report ? 'A neighbour told them about a brine spring on the fell.' :
        last < 0 ? spark.evidence : 'They have explored this spot before.',
    ...(report && { checkReport: true }),
    ...(intended && { pursuitKey: pursuitKey(actor, p), pursuitTopic: p.topic }),
    describe: walk.label + ' for pleasure. ' + why,
    ...(survey && { saltTask: 'scout', saltRevision: scout.saltRevision }) };
}

export function completedWalk(actor, { world, map }) {
  const { action } = actor, site = place(map, action.target);
  return world.interests && world.explorationEnabled !== false && !actor.child && action.kind === 'pastime' &&
    action.pastime === 'explore' && walks.has(action.target) && Number.isInteger(action.arrived) &&
    action.phase === 'working' && action.remaining === 0 && world.minute - action.arrived + 1 >= VISIT &&
    site && dist([actor.position.x, actor.position.y], site.at) < 0.05;
}

export function finishWalk(actor, state, emit) {
  const { world } = state, { minute } = world, { target, destination } = actor.action;
  const visits = (actor.observations ??= {}).explored ??= {};
  const previous = visits[target];
  const { sights } = walks.get(target);
  const following = pursuitsOn(world) && actor.action.pursuitKey;
  const impression = following ? returnImpression(target, minute, actor.action.pursuitTopic, previous) :
    sights[(previous?.visits ?? 0) % sights.length];
  visits[target] = { minute, visits: (previous?.visits ?? 0) + 1, impression };
  const found = exploreForBrine(actor, state, emit);
  if (target === FELL && !found) confirmReportedSpring(actor, state, emit);
  const chilled = actor.needs.cold >= 60;
  if (!chilled) feel(actor, 'cheerful', minute, 3, 'a walk out to ' + destination);
  const account = actor.name + ' ' + impression;
  told(state, emit, { kind: 'pastime', ids: [actor.id], site: target, notable: previous ? 2 : 3,
    tone: chilled ? 'sour' : 'warm', cap: 'pastime:explore',
    text: account + (chilled ? ' until the cold set in.' : '.'),
    details: { exploration: { target, returning: !!previous, ...(found != null && { found }),
      ...(following && { pursuit: following }) } } });
  notePlace(actor, world, target);
  if (found || !previous) talk(world, found ? actor.name + ' found a brine spring on the Lower fell' : account,
    [actor.id], found ? 4 : 1, { walk: target });
}

// The account describes time actually spent here. There is no hidden roll,
// deposit or special reward behind a view, a sound or a quiet return.
function returnImpression(target, minute, topic, previous) {
  const when = minute % DAY < 720 ? 'in the morning' : 'in the afternoon';
  const again = previous && previous.visits % 2;
  if (target === FELL) return topic === 'path' ? 'followed the bend in the fell path ' + when :
    (again ? 'compared the light on Dalecrest with the last visit ' : 'stopped to watch the light on the cottage roofs ') + when;
  if (target === 'fishing-bank') {
    if (topic === 'wildlife') return 'spent a quiet spell looking for wildlife by the water ' + when;
    if (topic === 'tracks') return 'searched the mud by the river for tracks ' + when;
    return (again ? 'followed the current past the bend ' : 'watched the eddies turning close to the bank ') + when;
  }
  if (topic === 'trail') return 'followed a game trail into the coppice ' + when + ', leaving the game alone';
  if (topic === 'woodland') return 'walked the woodland trail ' + when;
  return (again ? 'listened for birds under the trees ' : 'sat quietly at the wood’s edge, listening for birds ') + when;
}
