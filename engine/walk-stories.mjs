// A conversation about a particular outing can give somebody else a reason
// to go. No requests for work, trust penalties or compulsory replies.
import { canContact, canSpeakHere, conversationDestination, missedConversation } from './exchanges.mjs';
import { bond, told } from './happenings.mjs';
import { introduce } from './interests.mjs';
import { notePlace, noteWalkExchange, pursuitsOn, walkPlace } from './pursuits.mjs';
import { place } from './roads.mjs';
import { breakfastStillShort } from './households.mjs';

const DAY = 1440;

// Give a bearing from a familiar landmark, without inventing a path,
// a river crossing or anything about what might be found there.
function directions(map, site) {
  const green = place(map, 'green');
  if (!green) return '';
  const x = site.x - green.x, y = site.y - green.y;
  if (!Number.isFinite(x + y) || !(x || y)) return '';
  const points = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return ' It lies ' + points[(Math.round(Math.atan2(y, x) * 4 / Math.PI) + 8) % 8] + ' of the village green.';
}

export function walkStoryChoices(actor, state, add) {
  const { world, actors, map } = state, a = actor.agency;
  if (!pursuitsOn(world) || !a?.places || actor.illness || actor.needs.hunger >= 50 ||
      Math.max(actor.needs.fatigue, actor.needs.cold) >= 65 || breakfastStillShort(world.cottages?.[actor.home], world.minute)) return;
  const now = world.minute, today = Math.floor(now / DAY);
  if (now % DAY < 420 || now % DAY >= 1200 || a.storyDay === today ||
      Object.values(actor.helpBook ?? {}).some(r => r.helperId === actor.id && r.status === 'accepted' && r.due >= now)) return;
  const near = other => other !== actor && canContact(actor, other, now) &&
    Math.hypot(actor.position.x - other.position.x, actor.position.y - other.position.y) <= 3;
  function offer(friend, source, type, label, question) {
    const { target, onSpot } = conversationDestination(actor, friend, map);
    const walkStory = { type, site: source.target, key: source.key, ...(question && { question: question.minute }) };
    add(['social', friend.id, target, type, source.key].join(':'), { kind: 'conversation', verb: type, friendId: friend.id,
      label, target, onSpot, remaining: 12, walkStory }, 24 + actor.needs.loneliness * 0.45, 'There is a particular walk on my mind.');
  }
  const q = a.question;
  if (q && q.minute > now - 2 * DAY) {
    const friend = actors.find(b => b.id === q.from && near(b)), sight = a.places[q.site];
    if (friend && sight && !sight.witnessId) {
      offer(friend, sight, 'answerWalk', 'Show ' + friend.name + ' the way to ' + walkPlace(q.site), q);
      offer(friend, sight, 'passWalk', 'Let ' + friend.name + ' know I prefer to keep the walk to myself', q);
      return;
    }
  }
  const source = Object.values(a.places).filter(s => s.minute >= now - 3 * DAY && s.key !== a.shared?.[s.target] && s.activity !== 'hunt')
    .sort((x, y) => y.minute - x.minute)[0];
  if (!source) return;
  const site = place(map, source.target);
  if (!site) return;
  if (source.witnessId) {
    const friend = actors.find(b => b.id === source.witnessId && near(b));
    if (friend) offer(friend, source, 'askWalk', 'Ask ' + friend.name + ' about finding the way to ' + walkPlace(site.id));
  } else {
    const friend = actors.filter(near).sort((x, y) =>
      (actor.relationships[y.id] ?? 0) - (actor.relationships[x.id] ?? 0))[0];
    if (friend) offer(friend, source, 'tellWalk', 'Share my walk to ' + walkPlace(site.id) + ' with ' + friend.name);
  }
}

export function finishWalkStory(actor, state, emit) {
  if (!pursuitsOn(state.world)) return;
  const { minute } = state.world;
  const { walkStory: s, friendId, decisionTraceId } = actor.action;
  const a = actor.agency, seen = a?.places?.[s.site], site = place(state.map, s.site);
  if (!seen) return;
  const friend = state.actors.find(b => b.id === friendId);
  if (a.storyDay === Math.floor(minute / DAY)) return;
  a.storyDay = Math.floor(minute / DAY);
  if (!friend || !canSpeakHere(actor, friend)) return missedConversation(actor, minute, emit, 'they did not meet');
  if (!site || s.key !== seen?.key || (s.question && a.question?.minute !== s.question)) return;
  const asking = s.type === 'askWalk', declining = s.type === 'passWalk';
  if (s.question) delete a.question;
  if (asking) {
    const other = friend.agency ??= {};
    if (!other.question || other.question.minute <= minute - 2 * DAY) other.question = { minute, from: actor.id, site: s.site };
  }
  (a.shared ??= {})[s.site] = seen.key;
  const where = walkPlace(s.site);
  const text = asking ? actor.name + ' asked ' + friend.name + ' about the way to ' + where + '.' :
    declining ? actor.name + ' preferred to keep the walk private when ' + friend.name + ' asked.' :
    s.type === 'answerWalk' ? actor.name + ' showed ' + friend.name + ' the way to ' + where + '.' + directions(state.map, site) :
    actor.name + ' told ' + friend.name + ' about a walk to ' + where + '. ' + seen.text;
  const shared = !asking && !declining && !seen.witnessId;
  told(state, emit, { kind: 'walkStory', ids: [actor.id, friend.id], text, tone: shared ? 'warm' : 'plain',
    notable: shared ? 3 : 2, details: { walkStory: { action: s.type, site: s.site, shared },
      ...(shared && { toldBy: actor.id, learnedBy: friend.id }), actionTraceId: decisionTraceId } });
  actor.lastChat = friend.lastChat = minute;
  if (shared) {
    bond(state, actor, friend, 2);
    // Directions answer an existing question. Treating them as a new
    // outing would invite the listener to ask for the same directions.
    if (s.type === 'tellWalk') {
      introduce(friend, 'explore', minute, actor.name + ' told me about a walk to ' + where + '.');
      notePlace(friend, state.world, s.site, actor.id);
    }
  }
  for (const who of [actor, friend]) noteWalkExchange(who, minute, text);
}
