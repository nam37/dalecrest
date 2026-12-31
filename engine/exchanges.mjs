import { remember } from './civic.mjs';
import { villageTime } from './calendar.mjs';
import { currentUpdate, noticeForRequests, ovenFact, requestIsOpen } from './request-review.mjs';
import { appealReview, observeAppeals, reopenAppeal, settleAppeal } from './appeals.mjs';
import { agencyLevel, quietPilot } from './agency-mode.mjs';
import { breakfastStillShort } from './households.mjs';
import { PILOT } from './standing.mjs';
import { woodShortage } from './firewood.mjs';
import { knownStores, knownWood } from './observations.mjs';
import { bedJob, bedRepairRequest } from './village-work.mjs';
import { rely, standingWith, warm } from './bonds.mjs';
import { BREAD_LOW, sameShelves, storeFact } from './storehouse.mjs';
import { canOrderShoes, canPromiseShoes, cobblerJob, cobblerOf, shoeCustomer, shoeJob, shoeOrder, shoePickupJob } from './footwear.mjs';
import { knownWildPatch } from './wild-forage.mjs';
import { knownEastFishingBank } from './foraging.mjs';
import { basketCustomer, basketJob, basketRequest } from './basketry.mjs';
import { craftAt, craftCustomer, craftItem, craftRequest, isCraftOrder, noteCraftRequest } from './crafts.mjs';
import { breadCommodities, breadJobs, breadQuantity } from './commodities.mjs';

const supplies = {
  wood: { job: 'cut', terms: () => 'put in a shift stacking firewood', low: breadCommodities.wood.low, units: 2 },
  flour: { job: 'mill', terms: quantity => 'grind ' + breadQuantity('flour', quantity), low: breadCommodities.flour.low },
  grain: { job: 'harvest', terms: quantity => 'bring in ' + breadQuantity('grain', quantity), low: breadCommodities.grain.low },
  water: { job: 'draw', terms: () => 'fill four buckets at the well', low: 8, units: 4 },
  bread: { job: 'bake', terms: quantity => 'bake ' + breadQuantity('bread', quantity) + ' for the storehouse', low: BREAD_LOW }
};
// Asking for these is asking someone of the trade. Only a miller grinds and only a baker bakes.
const tradeOnly = new Set(['mill', 'bake']);

function supplyTerms(spec, item) {
  const quantity = breadJobs[spec.job]?.makes[item] ?? spec.units;
  return { quantity, terms: spec.terms(quantity) };
}

export { villageTime };

function firsthand(actor, topic, minute, text, extra = {}) {
  return { id: [topic, actor.id, minute].join('-'), topic, observer: actor.name, observerId: actor.id, minute, text, ...extra };
}

export function noteWork(actor, world, text, delta) {
  const stock = {};
  for (const item of ['water', 'grain']) {
    if (!(delta[item] > 0)) continue;
    stock[item] = world.supplies[item];
    const previous = actor.observations?.lastWork?.stock?.[item];
    if (stock[item] < supplies[item].low && !(previous < supplies[item].low)) {
      actor.lastLowCount = { minute: world.minute, item };
    }
  }
  const count = Object.entries(stock).map(([item, units]) => ' The ' + item + ' reserve then held ' + units + ' units.').join('');
  const produced = Object.fromEntries(Object.entries(delta).filter(([item, change]) => supplies[item] && change > 0));
  const fact = firsthand(actor, 'work', world.minute, text + count,
    { stock, produced, ...(actor.action.commitmentId && { requestId: actor.action.commitmentId }) });
  noticeForRequests(actor, fact, world.minute, null, actor.action.basis?.trace, agencyLevel(world));
  observeAppeals(actor, world, fact);
  actor.observations ??= {};
  actor.observations.lastWork = fact;
}

function knownFacts(actor) {
  const seen = actor.observations?.ovenStores, shelves = actor.observations?.storehouse;
  const ownOven = seen && ovenFact(actor, seen);
  const patches = new Set([...Object.keys(actor.observations?.wildPatches || {}),
    ...Object.values(actor.reports || {}).flatMap(({ fact }) => fact.patch ? [fact.patch] : [])]);
  return [newest(ownOven, actor.reports?.oven?.fact),
    newest(actor.observations?.lastWork, actor.reports?.work?.fact),
    newest(shelves && storeFact(actor, shelves), actor.reports?.store?.fact),
    knownEastFishingBank(actor),
    ...[...patches].map(id => knownWildPatch(actor, id))].filter(Boolean);
}

const newest = (own, reported) => !own || (reported && reported.minute > own.minute) ? reported : own;

export { knownStores };

export function socialContext(actor, minute, menu, world) {
  const quiet = agencyLevel(world);
  // Retain every witness chain in the resident record. A busy resident needs
  // the reports behind today's choices and fresh news, not weeks of old stock
  // counts on every errand. Include explicit evidence for a late confirmation.
  const offers = menu && [...menu.values()];
  const needed = new Set(offers?.map(a => a.fact?.id).filter(Boolean));
  const heard = Object.values(actor.reports || {}).filter(({ fact, heardAt, routineCount }) =>
    !menu || needed.has(fact.id) || (!(routineCount && quietPilot(world, actor)) &&
      (heardAt > (actor.decidedAt ?? minute - 180) || (minute - heardAt <= 180 && minute - fact.minute <= 1440)))).map(({ fact, from, heardAt }) => ({
    account: fact.text, witnessedBy: fact.observer, observed: villageTime(fact.minute), toldBy: from, heard: villageTime(heardAt)
  }));
  const requests = Object.values(actor.helpBook || {}).filter(r => minute <= r.due &&
    (!quiet || requestIsOpen(r) || r.proof || r.confirmation || r.answeredAt > (actor.decidedAt ?? -1))).map(r => {
    const news = appealReview(actor, r, minute, quiet, hardship(actor, world, r.item));
    return { requester: r.asker, helper: r.helper, terms: r.terms, status: r.status, due: villageTime(r.due),
      ...(r.obstacle && { obstacle: r.obstacle }),
      ...(r.helperId === actor.id && r.status === 'accepted' && { minutesLeftToFinish: r.due - minute }),
      standing: standingWith(actor, r.askerId === actor.id ? r.helperId : r.askerId),
      ...(news && { reasonToReconsider: {
        ...(news.reason && { changed: news.reason }),
        item: r.item, ...(r.basedOn && { originalCount: r.basedOn.count, originalReading: villageTime(r.basedOn.minute) }),
        account: news.account, witnessedBy: news.observer, witnessed: villageTime(news.observedAt),
        ...(news.toldBy && { toldBy: news.toldBy, heard: villageTime(news.learnedAt) }),
        ...(news.count != null && { observedReserve: news.count }), ...(news.added && { quantityAdded: news.added }),
        ...(r.reviewedFact === news.factId && { keptOpenOnThisEvidence: true })
      } }) };
  });
  const last = actor.observations?.lastWork;
  const history = (actor.requestMemories || []).slice(-3).reverse();
  const past = history.filter((r, i) => !menu || r.confirmation?.heardAt > (actor.decidedAt ?? minute - 180) ||
    (i === 0 && (r.due >= minute - 1440 || offers.some(a => a.friendId === r.helperId || a.friendId === r.askerId)))).map(r => ({
    requester: r.asker, helper: r.helper, terms: r.terms, due: villageTime(r.due), status: r.status,
    ...(r.status === 'unconfirmed' && { account: 'The deadline passed without word of the outcome.' }),
    ...(r.confirmation && { witnessedBy: r.helper, witnessed: villageTime(r.confirmation.observedAt),
      toldBy: r.confirmation.toldBy, heard: villageTime(r.confirmation.heardAt) })
  }));
  return { ...(last && { lastWork: { account: last.text, witnessed: villageTime(last.minute) } }),
    ...(heard.length && { heard }), ...(requests.length && { helpRequests: requests }), ...(past.length && { pastRequests: past }) };
}

const near = (a, b) => Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) <= 3;
const awake = a => a.action.kind !== 'rest' && a.action.kind !== 'arrive';
const RETRY_AFTER = 30; // Village minutes before trying another visit after a missed meeting.

export function recentMissedMeeting(actor, minute, recipientId) {
  return actor.memories.findLast(m => m.missedMeeting && minute - m.minute < RETRY_AFTER &&
    (!recipientId || m.missedMeeting === recipientId));
}

export function canContact(actor, other, minute) {
  return awake(other) && (!recentMissedMeeting(actor, minute, other.id) ||
    (other.action.phase !== 'travelling' && near(actor, other)));
}

export const canSpeakHere = (actor, other) => awake(other) && near(actor, other);

export function conversationDestination(actor, other, map) {
  const onSpot = near(actor, other);
  const here = onSpot && map.places.find(p => p.stage === 2 &&
    Math.hypot(actor.position.x - p.at[0], actor.position.y - p.at[1]) <= 3);
  return { target: here?.id || other.action.target || other.workplace, onSpot };
}

export function repairConversationChoices(actor, state, menu) {
  const { actors, world } = state;
  const request = bedRepairRequest(actor, world);
  if (world.cottages?.[actor.home]?.brokenBed && !request && actor.id !== 'thomas' && !actor.askedAbout?.thomas?.bed) {
    const thomas = actors.find(other => other.id === 'thomas');
    if (thomas && canContact(actor, thomas, world.minute)) {
      const target = thomas.action.target;
      menu.set(['ask', thomas.id, 'bed', actor.home, target].join(':'), {
        kind: 'conversation', verb: 'ask', label: 'Ask ' + thomas.name + ' to repair my bed', target,
        friendId: thomas.id, onSpot: near(actor, thomas), remaining: 2, repairSite: actor.home
      });
    }
  }
  const cobbler = cobblerOf(state);
  if (cobbler && actor !== cobbler && canContact(actor, cobbler, world.minute) && canOrderShoes(actor, state)) {
    const target = cobbler.action.target;
    menu.set(['ask', cobbler.id, 'shoes', target].join(':'), {
      kind: 'conversation', verb: 'ask', label: 'Ask ' + cobbler.name + ' to re-sole my worn shoes', target,
      friendId: cobbler.id, onSpot: near(actor, cobbler), remaining: 2, item: 'shoes',
    });
  }
  const basket = basketRequest(actor, state);
  if (basket && canContact(actor, basket.maker, world.minute)) {
    const { maker, terms } = basket, target = maker.action.target;
    menu.set(['ask', maker.id, 'basket', target].join(':'), {
      kind: 'conversation', verb: 'ask', label: 'Ask ' + maker.name + ' to ' + terms + ' for my household', target,
      friendId: maker.id, onSpot: near(actor, maker), remaining: 2, item: 'basket'
    });
  }
  const commission = craftRequest(actor, state);
  if (commission && canContact(actor, commission.maker, world.minute)) {
    const { maker, item, terms, site } = commission, target = maker.action.target;
    menu.set(['ask', maker.id, item, site, target].join(':'), {
      kind: 'conversation', verb: 'ask', label: 'Ask ' + maker.name + ' to ' + terms, target,
      friendId: maker.id, onSpot: near(actor, maker), remaining: 2, item, orderSite: site,
    });
  }
  for (const r of Object.values(actor.helpBook || {})) {
    if (r.helperId !== actor.id || r.status !== 'asked' || r.due < world.minute) continue;
    if (r.job !== bedJob && !shoeCustomer(state, actor, r) && !basketCustomer(state, actor, r) && !craftCustomer(state, actor, r)) continue;
    const asker = actors.find(other => other.id === r.askerId);
    if (!asker || !canContact(actor, asker, world.minute)) continue;
    const terms = r.job === bedJob ? 'repair the bed' : r.terms;
    for (const verb of ['accept', 'decline']) {
      if (verb === 'accept' && r.job === cobblerJob && !canPromiseShoes(state)) continue;
      menu.set([verb, asker.id, r.id, asker.action.target].join(':'), {
        kind: 'conversation', verb, label: verb === 'accept' ? 'Promise ' + asker.name + ' to ' + terms : 'Tell ' + asker.name + ' I cannot ' + terms,
        target: asker.action.target, friendId: asker.id, onSpot: near(actor, asker), remaining: 2, requestId: r.id
      });
    }
  }
}

// A miller already sees whether there is barley for a shift. Only the
// people actually present for the reply learn why the work must wait.
function obstacle(actor, request, world) {
  if (actor.trade === 'mill' && request.job === 'mill' && world.supplies.grain < breadJobs.mill.takes.grain) {
    return 'there is too little barley to grind';
  }
  if (actor.trade === 'bake' && request.job === 'bake') {
    const seen = knownStores(actor);
    if (seen && world.minute - seen.minute <= 360 && seen.flour < breadJobs.bake.takes.flour) {
      return 'the last oven count showed too little flour';
    }
  }
}

function hardship(actor, world, item) {
  // Undefined opts out of the pilot. Null means the resident is comfortable.
  if (!quietPilot(world, actor)) return;
  if (item === 'wood') {
    if (actor.needs.cold >= PILOT.urgent) return 'urgent cold';
    if (world.woodPlan && world.minute - world.woodPlan.minute <= 1440 && woodShortage(world.woodPlan)) return 'short woodpile';
  }
  if (['grain', 'flour', 'bread'].includes(item)) {
    if (breakfastStillShort(world.cottages?.[actor.home], world.minute)) return 'missed breakfast ' + Math.floor(world.minute / 1440);
    if (actor.needs.hunger >= PILOT.urgent) return 'urgent hunger';
  }
  return null;
}

function recentlyAsked(actor, item, fact, minute) {
  const prior = actor.observations?.lastAppeal?.[item];
  if (!prior || minute - prior.minute >= 1440) return false;
  const material = item === 'flour' ? 'grain' : item === 'bread' ? 'flour' : null;
  const work = newest(actor.observations?.lastWork, actor.reports?.work?.fact);
  if (work?.minute > prior.minute && (work.produced?.[item] || work.produced?.[material])) return false;
  if (material === 'grain' && actor.observations?.grain?.minute > prior.minute &&
      actor.observations.grain.grain >= breadJobs.mill.takes.grain) return false;
  if (material === 'flour' && knownStores(actor)?.minute > prior.minute &&
      knownStores(actor).flour >= breadJobs.bake.takes.flour) return false;
  const count = fact.topic === 'oven' ? fact[item] : fact.stock?.[item];
  return prior.count === count && (prior.blocked || minute - prior.minute < 360);
}

// After passing on an ordinary count or work report, leave the next telling
// to the listener. Direct obligations still need to reach the right person.
function needsReport(fact, recipient, requests) {
  // Older receipts have the requester and worker in the request id.
  if (fact.kept && (fact.forId ? recipient === fact.forId :
    fact.requestId?.startsWith(recipient + '-' + fact.observerId + '-'))) return true;
  return requests.some(r => requestIsOpen(r) && (r.askerId === recipient || r.helperId === recipient) &&
    ((fact.requestId && r.id === fact.requestId) || fact.produced?.[r.item] > 0 || fact.stock?.[r.item] != null ||
      (fact.topic === 'oven' && fact[r.item] != null)));
}

// Visiting a more distant neighbour is possible. Delivery is checked in person at the destination.
export function conversationChoices(actor, state, menu) {
  const { actors, world, map } = state;
  const quiet = agencyLevel(world);
  const pilot = quietPilot(world, actor);
  const facts = knownFacts(actor).sort((a, b) => b.minute - a.minute);
  // markSpoken only records a delivered conversation. A missed meeting
  // leaves the report available. A new reading gets its own opportunity.
  const delivered = quiet && new Set(facts.filter(f => ['work', 'store', 'oven'].includes(f.topic) &&
    Object.values(actor.told ?? {}).some(t => t[f.topic] === f.id)).map(f => f.id));
  // Yesterday's low count can be old news by now. A fresh request needs
  // evidence from the last day. Keep reports, replies and promises intact.
  const wood = knownWood(actor), plan = world.woodPlan;
  const recruiting = actor.trade === 'cut' && plan && woodShortage(plan);
  // Cutting records a personal tally. Asking for help can cite it, but a
  // work story passed from neighbour to neighbour only reports the load.
  const stack = actor.observations?.woodStack;
  const evidence = recruiting && stack ? [...facts,
    firsthand(actor, 'work', stack.minute, '', { stock: { wood: stack.wood } })] : facts;
  const shortages = evidence.filter(fact => world.minute - fact.minute <= 1440).flatMap(fact => Object.entries(supplies).filter(([item, spec]) =>
    (spec.job !== 'mill' || world.supplies.grain >= breadJobs.mill.takes.grain) &&
    (item !== 'wood' || ((wood?.minute ?? -1) <= fact.minute && (!plan || plan.minute <= fact.minute || woodShortage(plan)))) &&
    (fact.topic === 'oven' ? fact[item] : fact.stock?.[item]) < (item === 'wood' && recruiting ? plan.kitchen * 2 : spec.low)).map(([item, spec]) => ({ fact, item, spec })));
  const requests = Object.values(actor.helpBook || {}).filter(r => world.minute <= r.due);
  for (const other of actors) {
    if (other.id === actor.id) continue;
    const available = canContact(actor, other, world.minute);
    const { target: destination, onSpot: nearby } = conversationDestination(actor, other, map);
    function offer(verb, label, data, key) {
      if (!available) return;
      const id = [verb, other.id, key, destination].join(':');
      menu.set(id, { kind: 'conversation', verb, label, target: destination, friendId: other.id, onSpot: nearby, remaining: 2, ...data });
    }
    for (const fact of facts) {
      const report = actor.reports?.[fact.topic];
      const relevant = quiet && needsReport(fact, other.id, requests);
      if (!relevant && delivered && delivered.has(fact.id)) continue;
      // Ordinary accounts can come up in passing. A special trip needs
      // a current shortage relevant to that trade, or a direct obligation.
      if (pilot && !relevant && ['work', 'store', 'oven'].includes(fact.topic) &&
          (world.minute - fact.minute > 1440 || (!nearby &&
            !shortages.some(s => s.fact === fact && s.spec.job === other.trade)))) continue;
      if (!relevant && quiet && fact.topic === 'oven') {
        const last = actor.observations?.ovenNews?.[other.id];
        if (world.minute - fact.minute > 1440 || (!nearby && !['bake', 'mill', 'cut'].includes(other.trade)) ||
            (last && last.flour === fact.flour && last.wood === fact.wood && world.minute - last.minute < 1440)) continue;
      }
      if (fact.patch && (!nearby || knownWildPatch(other, fact.patch))) continue;
      if (fact.fishingBank && (!nearby || knownEastFishingBank(other))) continue;
      if (fact.observerId === other.id || (report?.fact.id === fact.id && report.fromId === other.id) ||
          actor.told?.[other.id]?.[fact.topic] === fact.id) continue;
      const subject = fact.topic === 'oven' ? 'the oven count' : fact.topic === 'store' ? 'the storehouse count' : 'the work outcome';
      const label = fact.fishingBank ? ' about a fishing spot across the river'
        : fact.patch ? ' where to find ' + fact.crop + ' at ' + fact.name
        : ' about ' + subject + ' witnessed by ' + fact.observer;
      offer('share', 'Tell ' + other.name + label, { fact }, fact.id);
      if (!nearby) break;
    }
    // After another shift replaces lastWork, helpers can still report their own credited work.
    const records = [...requests, ...(actor.requestMemories || []).slice().reverse()];
    const receipt = records.find(r => r.askerId === other.id && r.proof && !r.reportedToAsker);
    if (receipt) offer('share', 'Tell ' + other.name + ' I completed the promised work to ' + receipt.terms,
      { fact: receipt.proof }, receipt.proof.id);
    for (const { fact, item, spec } of shortages) {
      if (!(item === 'wood' && recruiting && nearby) &&
          ((!nearby && other.trade !== spec.job) || (tradeOnly.has(spec.job) && other.trade !== spec.job))) continue;
      const renewed = pilot ? reopenAppeal(actor, item, fact, hardship(actor, world, item)) : undefined;
      if (quiet && ((tradeOnly.has(spec.job) && actor.trade === spec.job && obstacle(actor, spec, world)) ||
          renewed === false || (renewed == null && recentlyAsked(actor, item, fact, world.minute)))) continue;
      if (requests.some(r => r.askerId === actor.id && r.item === item && requestIsOpen(r)) ||
          requests.some(r => r.askerId === other.id && r.helperId === actor.id && r.item === item && requestIsOpen(r)) ||
          (!renewed && actor.askedAbout?.[other.id]?.[item] === fact.id)) continue;
      const offeredSupply = supplyTerms(spec, item);
      const offerId = item + '-' + fact.id + (Object.hasOwn(breadJobs, spec.job) ? '-' + offeredSupply.quantity : '');
      offer('ask', 'Ask ' + other.name + ' (' + other.role + ') to ' + offeredSupply.terms +
        (item === 'bread' ? '' : fact.topic === 'oven' ? ' for the oven' : ' for the village'), { item, fact, offeredSupply }, offerId);
    }
    for (const r of requests.filter(r => !r.site && r.job !== cobblerJob && r.helperId === actor.id && r.askerId === other.id && r.status === 'asked')) {
      const blocked = quiet && obstacle(actor, r, world);
      if (blocked) {
        offer('decline', 'Explain to ' + other.name + ' that ' + blocked, { requestId: r.id, obstacle: blocked }, r.id);
        continue;
      }
      for (const verb of ['accept', 'decline']) {
        offer(verb, (verb === 'accept' ? 'Promise ' : 'Tell ') + other.name +
          (verb === 'accept' ? ' to ' : ' I decline to ') + r.terms,
          { requestId: r.id }, r.id);
      }
    }
    for (const r of requests.filter(r => r.askerId === actor.id && r.helperId === other.id)) {
      const update = appealReview(actor, r, world.minute, quiet, hardship(actor, world, r.item));
      if (!update || (!update.reason && r.reviewedFact === update.factId)) continue;
      const key = [r.id, r.status, update.factId, ...(update.reason ? [update.reason] : [])].join(':');
      const review = { requestId: r.id, requestStatus: r.status, update };
      const here = { kind: 'review', onSpot: true, target: actor.action.target, remaining: 1, ...review };
      menu.set('retain:' + key, { ...here, verb: 'retain', label: 'Keep asking ' + other.name + ' to ' + r.terms });
      if (r.consideredFact !== update.factId || update.reason) {
        menu.set('defer:' + key, { ...here, verb: 'defer', label: 'Set the request to ' + other.name + ' aside and decide about it later' });
      }
      offer('release', 'Tell ' + other.name + ' I no longer need help to ' + r.terms, review, key);
    }
  }
  for (const r of requests.filter(r => !r.site && r.job !== cobblerJob && r.helperId === actor.id && r.status === 'accepted')) {
    const shift = [...menu.values()].find(a => a.job === r.job && !a.commitmentId);
    if (shift) menu.set('help:' + r.id + ':' + shift.target, { ...shift, commitmentId: r.id,
      label: shift.label + ' for ' + r.asker + ' as promised' });
  }
}

// A new piece of evidence gets one explicit decision. Deferring returns the resident to their normal menu.
export function requestReviewMenu(actor, menu) {
  const pending = [...menu.values()].filter(a => a.verb === 'defer')
    .sort((a, b) => actor.helpBook[a.requestId].due - actor.helpBook[b.requestId].due);
  if (!pending.length) return menu;
  const first = pending[0];
  return new Map([...menu].filter(([, a]) => a.update && a.requestId === first.requestId));
}

function learn(actor, minute, why) {
  actor.lastSocialNews = minute;
  if (actor.action.kind === 'waiting') {
    actor.action.since = minute;
    actor.action.why = why;
  }
}

function receive(actor, speaker, fact, minute, world) {
  if (fact.observerId === actor.id) return;
  if (fact.kept && fact.topic === 'work') {
    const active = actor.helpBook?.[fact.requestId];
    const r = active || actor.requestMemories?.find(r => r.id === fact.requestId);
    if (r && actor.id === r.askerId && fact.observerId === r.helperId && fact.minute <= r.due &&
        ['accepted', 'released', 'unconfirmed'].includes(r.status)) {
      // Hearing late that a promise was kept makes up for having given it up.
      rely(actor, r.helperId, r.status === 'unconfirmed' ? 14 : 9, minute, r.helper + ' kept the promise to ' + r.terms + '.');
      warm(actor, r.helperId, 2, minute);
      r.status = 'kept';
      r.confirmation = { observedAt: fact.minute, heardAt: minute, toldBy: speaker.name };
      if (!active) storeRequestMemory(actor, r);
      learn(actor, minute, 'learned that ' + r.helper + ' had completed the promised work');
    }
  }
  noticeForRequests(actor, fact, minute, speaker.name, speaker.action.basis?.trace, agencyLevel(world));
  observeAppeals(actor, world, fact);
  const prior = actor.reports?.[fact.topic];
  if (prior && prior.fact.minute >= fact.minute) return;
  const known = fact.topic === 'oven' && knownStores(actor);
  const sameOven = known && known.flour === fact.flour && known.wood === fact.wood;
  const routineCount = quietPilot(world, actor) && !fact.requestId &&
    (sameOven || (fact.topic === 'store' && sameShelves(actor, fact.stock)));
  actor.reports ??= {};
  actor.reports[fact.topic] = { fact, from: speaker.name, fromId: speaker.id, heardAt: minute,
    ...(routineCount && { routineCount: true }) };
  if (!routineCount && !(agencyLevel(world) && sameOven))
    learn(actor, minute, 'heard news from ' + speaker.name);
  return routineCount;
}

function saveRequest(actor, request) {
  actor.helpBook ??= {};
  const prior = actor.helpBook[request.id];
  actor.helpBook[request.id] = { ...request,
    ...(requestIsOpen(request) && prior?.update && { update: prior.update }),
    ...(requestIsOpen(request) && prior?.consideredFact && { consideredFact: prior.consideredFact }),
    ...(requestIsOpen(request) && prior?.appealReview && { appealReview: prior.appealReview }),
    ...(requestIsOpen(request) && prior?.reviewedFact && { reviewedFact: prior.reviewedFact }) };
}

function storeRequestMemory(actor, r) {
  const { id, askerId, asker, helperId, helper, terms, due, status, confirmation, proof, reportedToAsker } = r;
  const memory = { id, askerId, asker, helperId, helper, terms, due, status,
    ...(confirmation && { confirmation }), ...(proof && { proof, reportedToAsker: Boolean(reportedToAsker) }) };
  actor.requestMemories = [...(actor.requestMemories || []).filter(previous => previous.id !== id), memory].slice(-12);
}

function markSpoken(actor, recipient, bucket, key, id) {
  actor[bucket] ??= {};
  actor[bucket][recipient.id] ??= {};
  actor[bucket][recipient.id][key] = id;
}

function recordExchange(speaker, listener, minute, text, outcome, emit, routineForListener) {
  const ids = [speaker.id, listener.id];
  for (const participant of [speaker, listener]) {
    remember(participant, minute, text, ids, 'social', { exchange: outcome.verb, requestId: outcome.requestId,
      ...(participant === listener && routineForListener && { routineCount: true }) });
    participant.lastChat = minute;
  }
  emit('social', text, ids, outcome);
}

export function missedConversation(actor, minute, emit, cause) {
  const { verb, label, friendId, requestId, basis, fact, target } = actor.action;
  const text = actor.name + ' could not ' + label.replace(/^./, c => c.toLowerCase()) + ' because ' + cause + '.';
  const missedMeeting = cause === 'they did not meet' || cause === 'the meeting place could not be reached';
  remember(actor, minute, text, missedMeeting ? [actor.id, friendId] : [actor.id], 'social',
    missedMeeting ? { missedMeeting: friendId } : {});
  emit('social', text, [actor.id], { verb, delivered: false, to: friendId, cause, traceId: basis?.trace ?? null,
    target, ...(fact && { factId: fact.id }), ...(requestId && { requestId }),
    ...(actor.action.update && { evidence: actor.action.update }) });
}

export function finishConversation(actor, state, emit) {
  const { world } = state, minute = world.minute, { verb, fact, item, requestId, friendId, basis, repairSite } = actor.action;
  const other = state.actors.find(a => a.id === friendId);
  const traceId = basis?.trace ?? null;
  const request = world.helpRequests?.[requestId];
  if (!other || !canSpeakHere(actor, other)) return missedConversation(actor, minute, emit, 'they did not meet');
  if (verb === 'release') {
    const alreadyKept = !request && other.helpBook?.[requestId]?.status === 'kept';
    if (!reviewStillApplies(actor, minute) || (!alreadyKept && request?.status !== actor.action.requestStatus)) {
      return missedConversation(actor, minute, emit, 'the request or the information behind the decision had changed');
    }
    const original = actor.helpBook[requestId];
    settleAppeal(actor, original, world, hardship(actor, world, original.item), actor.action.update);
    if (request) {
      request.status = 'released';
      saveRequest(actor, request);
      saveRequest(other, request);
      delete world.helpRequests[requestId];
    } else {
      // The helper finished before this visit. Deliver the message without changing the credited shift.
      actor.helpBook[requestId].status = 'released';
    }
    learn(other, minute, 'was told that help was no longer needed');
    const text = actor.name + ' told ' + other.name + ' that help was no longer needed to ' + actor.helpBook[requestId].terms + '.';
    recordExchange(actor, other, minute, text, { verb, delivered: true, requestId, ...(request && { terms: { ...request } }),
      closedOpenRequest: Boolean(request), traceId, evidence: actor.action.update }, emit);
    return;
  }
  if (requestId && (!request || request.status !== 'asked' || request.due < minute)) {
    return missedConversation(actor, minute, emit, 'the request had closed');
  }
  if (verb === 'ask' && item === 'flour' && world.supplies.grain < breadJobs.mill.takes.grain)
    return missedConversation(actor, minute, emit, 'the last barley was already gone');
  let text, agreement, routineForListener;
  if (fact) {
    routineForListener = receive(other, actor, fact, minute, world);
    if (agencyLevel(world) && fact.topic === 'oven') {
      ((actor.observations ??= {}).ovenNews ??= {})[other.id] = { minute, flour: fact.flour, wood: fact.wood };
    }
    markSpoken(actor, other, 'told', fact.topic, fact.id);
  }
  if (verb === 'share') {
    if (fact.kept && fact.observerId === actor.id) {
      const receipt = actor.helpBook?.[fact.requestId] || actor.requestMemories?.find(r => r.id === fact.requestId);
      if (receipt?.askerId === other.id) receipt.reportedToAsker = true;
    }
    text = actor.name + ' told ' + other.name + ' what ' + fact.observer + ' witnessed on ' +
      villageTime(fact.minute) + '. ' + fact.text;
  } else if (verb === 'ask' && repairSite) {
    if (repairSite !== actor.home || !world.cottages?.[repairSite]?.brokenBed || bedRepairRequest(actor, world)) {
      return missedConversation(actor, minute, emit, 'the cottage no longer needed a new request');
    }
    const id = [actor.id, other.id, 'bed', minute].join('-');
    agreement = { id, askerId: actor.id, asker: actor.name, helperId: other.id, helper: other.name,
      item: 'bed', job: bedJob, site: repairSite, terms: 'repair the bed', since: minute, due: minute + 1440, status: 'asked' };
    world.helpRequests ??= {};
    world.helpRequests[id] = agreement;
    markSpoken(actor, other, 'askedAbout', 'bed', id);
    text = actor.name + ' asked ' + other.name + ' to repair the broken bed by ' + villageTime(agreement.due) + '.';
  } else if (verb === 'ask' && item === 'shoes') {
    if (other !== cobblerOf(state) || !canOrderShoes(actor, state)) {
      return missedConversation(actor, minute, emit, 'a new shoe repair was no longer possible');
    }
    const id = [actor.id, other.id, item, minute].join('-');
    agreement = { id, askerId: actor.id, asker: actor.name, helperId: other.id, helper: other.name,
      item, job: cobblerJob, terms: 're-sole the shoes', since: minute, due: minute + 2880, status: 'asked' };
    (world.helpRequests ??= {})[id] = agreement;
    actor.lastShoeOrderAt = minute;
    text = actor.name + ' asked ' + other.name + ' to re-sole a pair of worn shoes by ' + villageTime(agreement.due) + '.';
  } else if (verb === 'ask' && craftItem(item)) {
    const order = craftRequest(actor, state, item);
    if (other !== order?.maker || order.site !== actor.action.orderSite) {
      return missedConversation(actor, minute, emit, 'that order was no longer needed or possible');
    }
    const id = [actor.id, other.id, item, minute].join('-');
    agreement = { id, askerId: actor.id, asker: actor.name, helperId: other.id, helper: other.name,
      item, job: order.job, site: order.site, terms: order.terms, since: minute, due: minute + 3 * 1440, status: 'asked' };
    (world.helpRequests ??= {})[id] = agreement;
    noteCraftRequest(world, agreement);
    text = actor.name + ' asked ' + other.name + ' to ' + order.terms + ' by ' + villageTime(agreement.due) + '.';
  } else if (verb === 'ask' && item === 'basket') {
    const basket = basketRequest(actor, state);
    if (other !== basket?.maker) return missedConversation(actor, minute, emit, 'a new basket order was no longer needed or possible');
    const id = [actor.id, other.id, item, minute].join('-');
    agreement = { id, askerId: actor.id, asker: actor.name, helperId: other.id, helper: other.name,
      item, job: basketJob, site: actor.home, terms: basket.terms, since: minute, due: minute + 3 * 1440, status: 'asked' };
    (world.helpRequests ??= {})[id] = agreement;
    world.cottages[actor.home].lastBasketRequestAt = minute;
    text = actor.name + ' asked ' + other.name + ' to ' + basket.terms + ' by ' + villageTime(agreement.due) + '.';
  } else if (verb === 'ask') {
    const id = [actor.id, other.id, item, minute].join('-');
    agreement = { id, askerId: actor.id, asker: actor.name, helperId: other.id, helper: other.name,
      item, job: supplies[item].job, ...(actor.action.offeredSupply ?? supplyTerms(supplies[item], item)),
      since: minute, due: minute + 1440, status: 'asked', evidence: fact.id,
      basedOn: { minute: fact.minute, count: fact.topic === 'oven' ? fact[item] : fact.stock[item] } };
    world.helpRequests ??= {};
    world.helpRequests[id] = agreement;
    markSpoken(actor, other, 'askedAbout', item, fact.id);
    if (agencyLevel(world)) {
      ((actor.observations ??= {}).lastAppeal ??= {})[item] = { minute, count: agreement.basedOn.count };
    }
    text = actor.name + ' told ' + other.name + ' about the ' + item + ' reserve and asked for help to ' +
      agreement.terms + ' by ' + villageTime(agreement.due) + '.';
  } else {
    if (request.job === cobblerJob && !shoeCustomer(state, actor, request)) {
      return missedConversation(actor, minute, emit, 'the customer no longer needed the shoe repair');
    }
    if (verb === 'accept' && request.job === cobblerJob && !canPromiseShoes(state)) {
      return missedConversation(actor, minute, emit, 'there was no longer enough leather to promise another repair');
    }
    if (request.job === basketJob && !basketCustomer(state, actor, request)) {
      return missedConversation(actor, minute, emit, 'the household no longer needed that basket order');
    }
    if (isCraftOrder(request) && craftCustomer(state, actor, request) !== other) {
      return missedConversation(actor, minute, emit, 'that order was no longer needed');
    }
    const blocked = agencyLevel(world) && obstacle(actor, request, world);
    if ((actor.action.obstacle && blocked !== actor.action.obstacle) || (blocked && verb === 'accept')) {
      return missedConversation(actor, minute, emit, 'the supply situation had changed');
    }
    request.status = verb === 'accept' ? 'accepted' : 'declined';
    if (agencyLevel(world)) request.answeredAt = minute;
    agreement = request;
    if (verb === 'accept') rely(other, actor.id, 2, minute, actor.name + ' promised to ' + request.terms + '.');
    else if (blocked) {
      request.obstacle = blocked;
      ((other.observations ??= {}).lastAppeal ??= {})[request.item] = { minute, count: request.basedOn?.count, blocked };
    }
    else {
      rely(other, actor.id, -3, minute, actor.name + ' declined to ' + request.terms + '.');
      warm(other, actor.id, -1.5, minute);
    }
    text = blocked ? actor.name + ' explained to ' + other.name + ' why the work must wait. ' +
      blocked[0].toUpperCase() + blocked.slice(1) + '.' : actor.name + (verb === 'accept' ? ' promised ' : ' declined ') + 'to ' +
      agreement.terms + ' for ' + other.name + ' by ' + villageTime(agreement.due) + '.';
  }
  if (agreement) {
    saveRequest(actor, agreement);
    saveRequest(other, agreement);
    if (agreement.basedOn && verb === 'ask' && quietPilot(world, actor)) {
      actor.helpBook[agreement.id].appealReview = { hardship: hardship(actor, world, item) };
      if (actor.observations.settledAppeals) delete actor.observations.settledAppeals[item];
    }
    if (verb === 'decline') settleAppeal(other, agreement, world, hardship(other, world, agreement.item));
    learn(other, minute, verb === 'ask' ? 'was asked for help' : 'heard a reply');
    if (!requestIsOpen(agreement)) delete world.helpRequests[agreement.id];
  }
  recordExchange(actor, other, minute, text, { verb, delivered: true, traceId, ...(fact && { fact }),
    ...(verb === 'share' && fact.kept && { requestId: fact.requestId }),
    ...(agreement && { requestId: agreement.id, terms: { ...agreement } }) }, emit, verb === 'share' && routineForListener);
}

function reviewStillApplies(actor, minute) {
  const { requestId, requestStatus, update } = actor.action;
  const r = actor.helpBook?.[requestId];
  return r && r.status === requestStatus && minute <= r.due &&
    (currentUpdate(actor, r)?.factId ?? (update.original && r.evidence)) === update.factId;
}

export function recordPrivateReview(actor, minute, emit, world) {
  const { verb, requestId, update, basis } = actor.action;
  if (!reviewStillApplies(actor, minute)) return;
  const r = actor.helpBook[requestId];
  const { reason, ...evidence } = update;
  if (!update.original) r.update = evidence;
  if (quietPilot(world, actor)) r.appealReview = { factId: update.factId,
    deadline: r.due - minute <= 90, hardship: hardship(actor, world, r.item) };
  if (verb === 'retain') r.reviewedFact = update.factId;
  const text = verb === 'retain' ? actor.name + ' decided to keep the request to ' + r.helper + ' to ' + r.terms + ' open.'
    : actor.name + ' put off deciding whether help from ' + r.helper + ' was still needed.';
  remember(actor, minute, text, [actor.id], 'social', { requestId });
  emit('social', text, [actor.id], { verb, requestId, evidence: update, traceId: basis?.trace ?? null });
}

export function settleHelp(actor, { world, actors }, delta, emit) {
  const r = world.helpRequests?.[actor.action.commitmentId];
  if (!r || r.helperId !== actor.id || r.status !== 'accepted' || world.minute > r.due) return;
  const crafted = isCraftOrder(r);
  const customer = (crafted || [cobblerJob, basketJob].includes(r.job)) && actors.find(person => person.id === r.askerId);
  const completed = r.job === bedJob ? actor.action.target === r.site && world.cottages?.[r.site]?.brokenBed === false
    : r.job === cobblerJob ? customer?.shoeRepairReady?.orderId === r.id
    : r.job === basketJob ? actor.action.job === basketJob && world.cottages?.[r.site]?.basket?.uses > 0
    : crafted ? actor.action.job === r.job && actor.action.target === r.site && craftAt(world, r.item, r.site)?.orderId === r.id
      : delta[r.item] >= r.quantity;
  if (!completed) return;
  r.status = 'kept';
  actor.observations.lastWork.kept = true;
  if (agencyLevel(world)) actor.observations.lastWork.forId = r.askerId;
  saveRequest(actor, r);
  actor.helpBook[r.id].proof = actor.observations.lastWork;
  if (customer) {
    saveRequest(customer, r);
    if (crafted) {
      const proof = actor.name + ' delivered the promised ' + r.item + '.';
      rely(customer, actor.id, 4, world.minute, proof);
      warm(customer, actor.id, 2, world.minute, proof);
      remember(customer, world.minute, proof, [customer.id, actor.id], 'work', { requestId: r.id });
    }
    learn(customer, world.minute, crafted ? 'the ' + r.item + ' was delivered'
      : r.job === basketJob ? 'their household has a sound foraging basket' : 'their shoes are ready at the cobbler’s cottage');
  }
  delete world.helpRequests[r.id];
  const text = actor.name + ' completed the promised shift for ' + r.asker + '.';
  remember(actor, world.minute, text, [actor.id], 'work');
  emit('social', text, customer ? [actor.id, customer.id] : [actor.id],
    { verb: 'kept', requestId: r.id, terms: { ...r }, traceId: actor.action.basis?.trace ?? null }, customer ? actor.action.target : undefined);
}

export function settleShoeWork(actor, { world, actors }, emit) {
  delete actor.shoeWorn;
  if (actor.action.job === shoePickupJob) {
    const { cobblerId } = actor.shoeRepairReady;
    rely(actor, cobblerId, 9, world.minute, 'Collected the shoes that the cobbler promised to mend.');
    warm(actor, cobblerId, 2, world.minute);
    delete actor.shoeRepairReady;
  } else if (actor.action.job === shoeJob) {
    const order = shoeOrder(actor, world);
    if (!order) return;
    order.status = 'released';
    saveRequest(actor, order);
    const helper = actors.find(person => person.id === order.helperId);
    if (helper) saveRequest(helper, order);
    delete world.helpRequests[order.id];
    emit('social', actor.name + ' repaired their own shoes. The request for the cobbler was closed.', [actor.id],
      { verb: 'release', requestId: order.id, terms: { ...order }, closedOpenRequest: true });
  }
}

export function expireHelp({ world, actors }, emit) {
  for (const r of Object.values(world.helpRequests || {})) {
    if (world.minute <= r.due) continue;
    r.status = r.status === 'asked' ? 'unanswered' : 'broken';
    const text = r.status === 'unanswered' ? r.asker + ' received no answer from ' + r.helper + ' before the request expired.'
      : r.helper + ' did not complete the promised shift for ' + r.asker + ' by the agreed time.';
    emit('social', text, [r.askerId, r.helperId], { verb: r.status, requestId: r.id, terms: { ...r } });
    delete world.helpRequests[r.id];
  }
  for (const a of actors) for (const r of Object.values(a.helpBook || {})) {
    if (world.minute <= r.due) continue;
    if (requestIsOpen(r)) {
      if (r.status === 'asked') r.status = 'unanswered';
      else r.status = a.id === r.helperId ? 'broken' : 'unconfirmed';
      if (a.id === r.askerId) {
        if (r.status === 'unanswered') rely(a, r.helperId, -5, world.minute, 'No answer came from ' + r.helper + ' before the request to ' + r.terms + ' ran out.');
        else rely(a, r.helperId, -10, world.minute, r.helper + ' promised to ' + r.terms + ', and no word came that it was done.');
      }
      learn(a, world.minute, 'reached the deadline for the request to ' + r.terms);
    }
    storeRequestMemory(a, r);
    delete a.helpBook[r.id];
  }
}
