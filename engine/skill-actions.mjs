// Social activities shared by all skill trees. A performance is a real action
// at a place. Each listener takes a separate, shorter turn on their own menu.
import { byId, bond, closeMatter, defineMatter, nudge, openMatter, relieve, together, told, whereabouts } from './happenings.mjs';
import { warmthOf } from './bonds.mjs';
import { canExplore, introduce } from './interests.mjs';
import { leisureTime, noteLeisure } from './pastimes.mjs';
import { catalogFor, skillsOn, progress, recordSkill } from './skills.mjs';
import { breakfastStillShort } from './households.mjs';
import { route, walkingSpeed } from './roads.mjs';
import { weatherAt } from './seasons.mjs';

const DAY = 1440;
const OFFER_LIMIT = 3;
const activity = (world, { skill, node }) => catalogFor(world).get(skill)?.nodes.find(n => n.id === node)?.activity;
function eligibleActivity(world, host) {
  const action = host.action, a = activity(world, action);
  if (!a || !progress(host, catalogFor(world).get(action.skill)).earned.has(action.node)) return;
  if (a.audience === 'nearby' ? action.target !== a.place || action.friendId : !action.friendId) return;
  return a;
}
const free = (actor, world) => skillsOn(world) && !actor.illness && canExplore(actor, world) &&
  !breakfastStillShort(world.cottages?.[actor.home], world.minute);
function walk(actor, map, target) {
  const path = route(map, [actor.position.x, actor.position.y], target);
  return path ? Math.ceil(path.length / walkingSpeed(actor)) : Infinity;
}
function open(a, state, duration) {
  const time = state.world.minute % DAY;
  if (!a || time < a.hours[0] * 60 || time + duration > a.hours[1] * 60) return false;
  if (!a.fair) return true;
  const sky = weatherAt(state.world.minute, state.map.seed);
  return !sky.rain && !sky.snow;
}

// A private invitation needs a window in which the friend can finish
// their present activity and choose a full round before the host stops.
function reachableFriend(actor, p, state, a, request) {
  if (p === actor || p.action.indoors || !whereabouts(state, p) ||
      (request ? p.id !== request.other : warmthOf(actor, p.id) < a.warmth)) return false;
  const journey = walk(actor, state.map, p.action.target);
  const left = p.action.remaining;
  return (journey === 0 || left >= journey) && left + a.round + 2 <= journey + a.minutes;
}

export function skillChoices(actor, state, add) {
  const { world, map } = state;
  if (!free(actor, world) || !leisureTime(actor, world)) return;
  const offers = [];
  for (const spec of catalogFor(world).values()) {
    const { earned, counts } = progress(actor, spec);
    for (const node of spec.nodes) {
      const a = node.activity;
      if (!a || !earned.has(node.id)) continue;
      const request = Object.values(world.haps?.matters ?? {}).find(m => m.kind === 'skillRequest' &&
        m.owner === actor.id && m.data.skill === spec.id && m.data.node === node.id);
      const friend = a.audience === 'friend' && state.actors.filter(p => reachableFriend(actor, p, state, a, request))
        .sort((x, y) => warmthOf(actor, y.id) - warmthOf(actor, x.id))[0];
      const target = friend ? friend.action.target : a.place;
      if (!target || !open(a, state, walk(actor, map, target) + a.minutes)) continue;
      if (state.actors.some(p => p !== actor && p.action.kind === 'skill' && p.action.target === target && p.action.remaining > 0)) continue;
      const label = friend ? a.doing + ' ' + friend.name : a.doing;
      const skillEvidence = spec.name + ' · ' + counts.practice + ' completed practice sessions';
      const describe = a.label + (friend ? ' to ' + friend.name : '') +
        (request ? ' as ' + request.otherName + ' asked' : '') + '. ' + skillEvidence + '.';
      const revision = world.skillRevision > 0 && 'r' + world.skillRevision;
      const id = ['skill', spec.id, node.id, target, friend?.id, request?.id, revision].filter(Boolean).join(':');
      offers.push([id, { kind: 'skill', skill: spec.id, skillName: spec.name, node: node.id, skillPose: a.pose,
        label, describe, skillEvidence, target, remaining: a.minutes, ...(friend && { friendId: friend.id }),
        ...(request && { skillRequest: request.id }) },
      27 + (actor.needs.tedium ?? 30) * 0.35 + (request ? 10 : 0), describe]);
    }
  }
  // Skill offers are protected from menu trimming. Rotate a crowded list
  // deterministically and put outstanding invitations first.
  if (offers.length > OFFER_LIMIT) {
    offers.push(...offers.splice(0, Math.floor(world.minute / DAY) % offers.length));
    offers.sort((a, b) => Number(Boolean(b[1].skillRequest)) - Number(Boolean(a[1].skillRequest)));
  }
  for (const offer of offers.slice(0, OFFER_LIMIT)) add(...offer);
}

function invite(state, matter) {
  const host = byId(state, matter.owner), a = activity(state.world, matter.data);
  if (!host || !a) return;
  for (const p of state.actors) {
    if (p === host || matter.data.open.includes(p.id) || p.action.phase === 'travelling' || p.action.indoors || p.action.kind === 'rest') continue;
    if (matter.other ? p.id !== matter.other || !together(host, p) :
      Math.hypot(host.position.x - p.position.x, host.position.y - p.position.y) > a.reach) continue;
    matter.data.open.push(p.id);
    nudge(state, [p.id]);
  }
}

// Run on arrival and subsequent working minutes. Opening the invitation
// never credits the host or starts, stops or redirects another resident.
export function performMinute(actor, state) {
  const { world } = state, action = actor.action, a = eligibleActivity(world, actor);
  if (!free(actor, world) || !open(a, state, action.remaining - 1)) return false;
  if (action.performance) return matchesPerformance(actor, world.haps?.matters[action.performance]);
  const friend = byId(state, action.friendId);
  if (a.audience === 'friend' && (!friend || friend.action.indoors || !together(actor, friend))) return false;
  if (action.skillRequest) {
    const request = world.haps?.matters[action.skillRequest];
    if (request?.kind !== 'skillRequest' || request.owner !== actor.id ||
        request.data.skill !== action.skill || request.data.node !== action.node) return false;
    closeMatter(world, request);
  }
  const m = openMatter(state, 'performance', { owner: actor, other: friend, hours: action.remaining / 60, nudge: false,
    data: { skill: action.skill, node: action.node, target: action.target, open: [], joined: [], done: [] } });
  action.performance = m.id;
  invite(state, m);
  return true;
}

function matchesPerformance(host, m) {
  const action = host?.action;
  return m?.kind === 'performance' && action?.kind === 'skill' && m.owner === host.id &&
    action.performance === m.id && action.skill === m.data.skill && action.node === m.data.node && action.target === m.data.target;
}

function active(state, m) {
  const host = byId(state, m.owner);
  return skillsOn(state.world) && matchesPerformance(host, m) &&
    host.action.phase === 'working' && host.action.remaining > 0 && eligibleActivity(state.world, host);
}

defineMatter('performance', {
  tick(m, state) {
    if (!active(state, m)) return closeMatter(state.world, m);
    invite(state, m);
  },
  choices(p, m, state) {
    const d = m.data, a = active(state, m);
    if (!a || !d.open.includes(p.id) || d.done.includes(p.id) || !free(p, state.world)) return [];
    const joined = d.joined.includes(p.id), answers = [];
    const host = byId(state, m.owner);
    if (host.action.remaining > walk(p, state.map, d.target) + a.round) {
      const label = a.join + ' ' + host.name + '’s ' + catalogFor(state.world).get(d.skill).name.toLowerCase();
      answers.push({ key: joined ? 'stay' : 'join', label, target: d.target, minutes: a.round, skillPose: a.guestPose,
        describe: label + (joined ? ' for another turn' : ''), score: joined ? 30 : 45, reason: label + '.' });
    }
    if (together(p, host) && host.action.remaining > 2) {
      answers.push({ key: joined ? 'leave' : 'decline', label: joined ? 'Leaving the gathering' : 'Declining the invitation',
        onSpot: true, target: d.target, minutes: 1, score: 14 });
      if (joined && host.action.remaining > 3 && !m.data.requested && !host.action.skillRequest)
        answers.push({ key: 'ask', label: 'Asking ' + host.name + ' to do this again another day',
          onSpot: true, target: d.target, minutes: 2, score: 24 });
    }
    return answers;
  },
  finish(p, m, action, state, emit) {
    const d = m.data, host = byId(state, m.owner), { world } = state;
    if (!active(state, m) || !d.open.includes(p.id) || d.done.includes(p.id) || !together(p, host)) return;
    const joined = d.joined.includes(p.id), reply = action.response;
    const spec = catalogFor(world).get(d.skill);
    if (reply === 'join' || reply === 'stay') {
      if (joined) return;
      d.joined.push(p.id);
      introduce(p, spec.pastime, world.minute, 'Joined ' + host.name + ' for ' + spec.name.toLowerCase() + '.');
      bond(state, host, p, 2);
      relieve(p, 14);
    } else {
      if (reply === 'ask') {
        if (!joined || d.requested || host.action.skillRequest) return;
        d.requested = true;
        openMatter(state, 'skillRequest', { owner: host, other: p, hours: 48,
          data: { skill: d.skill, node: d.node } });
      }
      d.done.push(p.id);
    }
    const text = reply === 'join' ? p.name + ' joined ' + host.name + ' for ' + spec.name.toLowerCase() :
      reply === 'ask' ? p.name + ' asked ' + host.name + ' to do it again another day' :
      reply === 'leave' ? p.name + ' left the gathering' : p.name + ' declined the invitation';
    told(state, emit, { text: text + '.', ids: [p.id, host.id], kind: 'performance', thread: m.id,
      tone: reply === 'join' ? 'warm' : 'plain', details: { skill: d.skill, node: d.node, reply } });
  },
});

defineMatter('skillRequest', {
  tick(m, state) {
    if (!activity(state.world, m.data)) closeMatter(state.world, m);
  },
  choices(actor, m, state) {
    if (actor.id !== m.owner || !skillsOn(state.world) || !activity(state.world, m.data)) return [];
    return [{ key: 'decline', onSpot: true, minutes: 1, target: actor.action.target, score: 12,
      label: 'Setting aside ' + m.otherName + '’s request for more ' + catalogFor(state.world).get(m.data.skill).name.toLowerCase() }];
  },
  finish(actor, m, action, state) {
    if (actor.id === m.owner) closeMatter(state.world, m);
  },
});

export function finishPerformance(actor, state, emit) {
  const { world } = state, m = world.haps?.matters[actor.action.performance];
  if (!matchesPerformance(actor, m)) return;
  closeMatter(world, m);
  if (!skillsOn(world) || !eligibleActivity(world, actor)) return;
  const { skill, node, joined } = m.data, spec = catalogFor(world).get(skill);
  noteLeisure(actor, world.minute);
  relieve(actor, 25);
  const earned = joined.length ? recordSkill(actor, spec, world.minute, node) ?? [] : [];
  const label = actor.action.label;
  const text = joined.length ? actor.name + ' finished ' + label[0].toLowerCase() + label.slice(1) + '. ' +
    joined.length + (joined.length === 1 ? ' guest took part.' : ' guests took part.') :
    skill === 'pipe' ? actor.name + ' finished a solo performance. Nobody joined in.' :
      actor.name + ' spent some time on ' + spec.name.toLowerCase() + ' alone.';
  told(state, emit, { text, ids: [actor.id], kind: 'performance', thread: m.id,
    tone: joined.length ? 'warm' : 'plain', notable: joined.length ? 4 : 2,
    details: { skill, node, guests: joined.length, milestones: earned.map(n => n.id) } });
}
