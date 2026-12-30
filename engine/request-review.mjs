// A request belongs to both parties. Evidence about whether it is still needed belongs to the requester.
export const requestIsOpen = r => r?.status === 'asked' || r?.status === 'accepted';

export function ovenFact(actor, seen) {
  return { id: ['oven', actor.id, seen.minute].join('-'), topic: 'oven', observer: actor.name, observerId: actor.id,
    minute: seen.minute, text: seen.place + ' held ' + seen.flour + ' flour and ' + seen.wood + ' firewood.',
    site: seen.site, flour: seen.flour, wood: seen.wood };
}

function produced(fact, item) {
  if (fact.produced) return fact.produced[item];
  // Older work accounts stored the engine's exact result sentence. These two had no reserve count.
  const oldResult = { wood: ' stacked three bundles of dry wood.', flour: ' ground two measures of barley into three of flour.' };
  if (oldResult[item] && fact.text === fact.observer + oldResult[item]) return 3;
}

function updateFrom(r, fact, learnedAt, speaker, trace) {
  if (!fact || learnedAt < r.since || fact.id === r.evidence) return;
  const originalMinute = r.basedOn?.minute ?? Number(r.evidence?.match(/-(\d+)$/)?.[1] ?? r.since);
  if (fact.minute <= originalMinute) return;
  const count = fact.topic === 'oven' ? fact[r.item] : fact.stock?.[r.item];
  const added = fact.topic === 'work' ? produced(fact, r.item) : undefined;
  if (!Number.isFinite(count) && !(added > 0)) return;
  return { factId: fact.id, topic: fact.topic, account: fact.text, observerId: fact.observerId, observer: fact.observer, observedAt: fact.minute, learnedAt,
    ...(speaker && { toldBy: speaker }), ...(trace != null && { learnedTrace: trace }),
    ...(count != null && { count }), ...(added > 0 && { added }) };
}

function later(candidate, previous) {
  if (!candidate) return false;
  if (!previous || candidate.observedAt !== previous.observedAt) return !previous || candidate.observedAt > previous.observedAt;
  // At the same minute the reserve count gives more information than a delivery of unknown balance.
  if ((candidate.count != null) !== (previous.count != null)) return candidate.count != null;
  if (candidate.factId === previous.factId) return false;
  if (Boolean(candidate.toldBy) !== Boolean(previous.toldBy)) return !candidate.toldBy;
  return candidate.factId > previous.factId;
}

// Existing villages can already have open requests and personal observations when this feature starts.
export function currentUpdate(actor, r) {
  if (r.askerId !== actor.id || !requestIsOpen(r)) return;
  let latest = r.update;
  if (latest) return latest;
  const seen = actor.observations?.ovenStores;
  const work = actor.observations?.lastWork;
  const personal = [seen && ovenFact(actor, seen), work].filter(Boolean);
  for (const fact of personal) {
    const candidate = updateFrom(r, fact, fact.minute);
    if (later(candidate, latest)) latest = candidate;
  }
  for (const { fact, from, heardAt } of Object.values(actor.reports || {})) {
    const candidate = updateFrom(r, fact, heardAt, from);
    if (later(candidate, latest)) latest = candidate;
  }
  return latest;
}

// The bins are shared by all ovens. Another reading of the same quantity
// confirms the account, even if it came from another oven or another witness.
// Compare with the most recent evidence, so 0 -> 3 -> 0 is still news.
function confirms(r, update, previous) {
  return update?.count != null && !update.added &&
    update.count === (previous ? previous.count : r.basedOn?.count);
}

export function reviewUpdate(actor, r, minute, quiet) {
  const update = currentUpdate(actor, r);
  if (!quiet || !update || r.due - minute <= 90) return update;
  if (update.material || !confirms(r, update)) return update;
}

export function noticeForRequests(actor, fact, minute, speaker, trace, quiet = false) {
  for (const r of Object.values(actor.helpBook || {})) {
    if (r.askerId !== actor.id || !requestIsOpen(r) || minute > r.due) continue;
    const update = updateFrom(r, fact, minute, speaker, trace);
    const previous = currentUpdate(actor, r);
    if (previous && !r.update) r.update = previous;
    const conflict = quiet && previous && update?.count != null && previous.count != null &&
      previous.observedAt === update.observedAt && previous.count !== update.count && previous.factId !== update.factId;
    if (!conflict && !later(update, previous)) continue;
    if (quiet && confirms(r, update, previous)) {
      // A confirmation must not invalidate a decision already on the way.
      // The resident's own observations/reports retain the newer reading.
      if (!previous) r.update = update;
      continue;
    }
    if (quiet) update.material = true;
    r.update = update;
    actor.lastRequestNews = minute;
    if (actor.action.kind === 'waiting') {
      actor.action.since = minute;
      actor.action.why = 'learned more about the ' + r.item + ' request';
    }
  }
}
