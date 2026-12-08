// What the public chronicle tells. Every event carries a salience from 0 to 10, set when it happens.
// Routine stays in each resident's own memory and in the full record, and the chronicle a visitor
// reads shows entries at PUBLIC or above.
export const PUBLIC = 3;

// A conversation that changes a request is news. Deciding privately about one is not.
const EXCHANGES = { ask: 6, accept: 6, decline: 6, kept: 7, broken: 7, unanswered: 5, unconfirmed: 4, release: 6, share: 3, retain: 2, defer: 1 };
const BY_TYPE = { meal: 0, plan: 1, fieldnote: 1, observation: 1, work: 1, village: 2, social: 2, civic: 6, build: 7, arrival: 8,
  life: 8, visit: 6, storm: 7, herd: 6, feast: 6, intention: 6, goal: 4, song: 1 };

// Kinds of entry that are news every time, however alike their wording.
const ALWAYS = new Set(['build', 'arrival', 'life', 'storm', 'civic', 'intention', 'goal']);
const SEEN_FOR = 3 * 1440;

// The same people doing the same thing again within three days is routine the second time. world.told
// remembers each public sentence, with its numbers taken out, for that long.
export function judge(world, events) {
  world.told ??= {};
  for (const event of events) {
    event.salience ??= salienceOf(event);
    // Where there is more to tell, a count of the stores passed from one neighbour to another is
    // ordinary talk. It stays in their memories and in the full record.
    if (world.happenings && event.outcome?.verb === 'share' && !event.outcome.requestId && event.salience === EXCHANGES.share) event.salience = PUBLIC - 1;
    // The same request put to a third and fourth neighbour in a day, and a goal that simply ran out of
    // time, are likewise kept out of the way of what there is to tell.
    if (world.happenings && event.salience >= PUBLIC) {
      if (event.type === 'goal' && / The time ran out\.$/.test(event.text)) event.salience = PUBLIC - 1;
      // A promise kept is told by the work itself, and a stale report of what someone saw is not news.
      if (/ completed the promised shift for | witnessed on \d| reserved judgment on | because they did not meet\.| before the request expired\./.test(event.text)) event.salience = PUBLIC - 1;
      // The village's housekeeping: bread and baskets asked for and promised, the day's deliveries, a
      // motion's reckoning passed from mouth to mouth, and a patch of nuts found. A motion put forward
      // and what becomes of it, a refusal and a promise broken are still told.
      const verb = event.type === 'social' && event.outcome?.verb, civic = event.type === 'civic' && event.outcome?.civic;
      if (verb === 'ask' || verb === 'accept' || civic === 'news' || civic === 'position' || event.outcome?.discoveredForage
        || / did not complete the promised shift | discussed the dwindling | that help was no longer needed | loaves from the oven and took them | cut a bundle of willow rods | wove .* foraging basket\.$| many feet have crossed /.test(event.text)) event.salience = PUBLIC - 1;
      if (verb === 'decline') {
        const shape = 'asked:' + verb + ':' + event.text.replace(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/g, 'X').replace(/ by \d.*$/, '').replace(/\d+/g, '#');
        const base = shape + '|' + Math.floor(event.minute / 1440) + '|';
        if (!world.told[base + 1]) world.told[base + 1] = event.minute;
        else event.salience = PUBLIC - 1;
      }
    }
    // The first report or stance on a motion is news. Later echoes stay in the full record.
    const civic = event.outcome?.civic;
    const debate = event.type === 'civic' && (civic === 'news' || civic === 'position');
    if (event.salience < PUBLIC || (ALWAYS.has(event.type) && !debate)) continue;
    // Talk of the same shortage anywhere in the village is one piece of news.
    const talk = / discussed the dwindling (.+?) (reserve|stores)/.exec(event.text);
    const key = debate ? [civic, event.outcome.proposalKey, event.outcome.position].join(':')
      : talk ? 'talk:' + talk[1] : event.text.replace(/\d+/g, '#');
    if (world.told[key] > event.minute - SEEN_FOR) event.salience = PUBLIC - 1;
    else world.told[key] = event.minute;
  }
}

// Called at dawn: sentences told more than three days ago may be told again.
export function forgetTold(world) {
  for (const [key, minute] of Object.entries(world.told || {})) if (minute <= world.minute - SEEN_FOR) delete world.told[key];
}

export function salienceOf(event) {
  if (Number.isFinite(event.salience)) return event.salience;
  const { type, outcome = {}, text = '' } = event;
  // A happening says how notable it is when it is told. See engine/happenings.mjs.
  if (Number.isFinite(outcome.notable)) return outcome.notable;
  if (outcome.lesson && outcome.first) return 6;
  if (outcome.discoveredForage) return 4;
  if (outcome.apprenticeship && outcome.sessions === 1) return 4;
  if (outcome.flock) return 6;
  if (type === 'work') {
    if (outcome.commitmentId != null) return 5;
    if (outcome.status === 'completed' && ['harvestPeas', 'harvestApples', 'takeMutton'].includes(outcome.job)) return 4;
    // A shift that could not be finished for want of stores says something about the village. A full bin does not.
    return outcome.status === 'blocked' && ['bake', 'mill', 'build'].includes(outcome.job) && /too little (flour|wood|grain) |out of use/.test(outcome.reason || '') ? 3 : 1;
  }
  if (type === 'social') {
    // A walk that ended without finding the other person is the walker's own disappointment. It is news
    // only when a request for help hung on it.
    if (outcome.delivered === false) return outcome.requestId ? PUBLIC : PUBLIC - 1;
    if (outcome.verb) return EXCHANGES[outcome.verb] ?? 3;
    // A hand lent at someone else's work is the ordinary kindness of the day. It stays in their own memories.
    if (/ lent .+ a hand /.test(text)) return 2;
    if (/ divided a warm loaf/.test(text)) return 3;
    if (/ discussed the dwindling /.test(text)) return 4;
    return 1;
  }
  if (type === 'village') {
    if (outcome.hearths || outcome.hungry) return 6;
    if (/spoiled/.test(text)) return 2;
    return 2;
  }
  if (type === 'civic') {
    if (outcome.civic === 'ballot') return 2;
    return /^Word goes round/.test(text) ? 5 : 7;
  }
  return BY_TYPE[type] ?? 4;
}
