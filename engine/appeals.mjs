// Stage 7I.0. Private evidence for the five ordinary provisions. No copy of
// another resident's book, and no inference from unseen village stock.
import { breadJobs } from './commodities.mjs';
import { quietPilot } from './agency-mode.mjs';
import { currentUpdate, requestIsOpen, reviewUpdate } from './request-review.mjs';

const inputs = { flour: 'grain', bread: 'flour' };
const batches = { flour: breadJobs.mill.takes.grain, bread: breadJobs.bake.takes.flour };
const countOf = (fact, item) => fact.topic === 'oven' ? fact[item] : fact.stock?.[item];

// A withdrawal or refusal settles this reading for the asker, across helpers.
// Keep just one record per provision, separate from ordinary retry timers.
export function settleAppeal(actor, request, world, hardship, update) {
  if (!request.basedOn || !quietPilot(world, actor)) return;
  const settled = (actor.observations ??= {}).settledAppeals ??= {};
  const item = request.item;
  const input = item === 'bread' ? actor.observations.ovenStores?.flour : actor.observations.grain?.grain;
  settled[item] = { minute: world.minute, observedAt: update?.observedAt ?? request.basedOn.minute,
    count: update ? update.count ?? null : request.basedOn.count, hardship,
    inputMissing: !!inputs[item] && (!!request.obstacle || input < batches[item]) };
}

// Remember an intervening change even if a later count returns to zero.
// Repeating the very same reserve, even at a different oven, changes nothing.
export function observeAppeals(actor, world, fact) {
  const records = actor.observations?.settledAppeals;
  if (!records || !quietPilot(world, actor)) return;
  for (const [item, prior] of Object.entries(records)) {
    if (fact.minute <= prior.observedAt) continue;
    const count = countOf(fact, item), input = inputs[item];
    // A delivery of the very thing requested invalidates the old shortage.
    // It takes a subsequent low reading to justify asking for more.
    if (fact.produced?.[item] > 0) prior.deliveredAt = Math.max(prior.deliveredAt ?? 0, fact.minute);
    if ((Number.isFinite(count) && count !== prior.count) ||
        (fact.minute > prior.minute && (fact.produced?.[item] > 0 || fact.produced?.[input] > 0 ||
          (prior.inputMissing && countOf(fact, input) >= batches[item])))) prior.reopened = fact.minute;
  }
}

// Undefined leaves the existing rules in charge, including on old saves.
export function reopenAppeal(actor, item, fact, hardship) {
  const prior = actor.observations?.settledAppeals?.[item];
  if (!prior || actor.observations.lastAppeal?.[item]?.minute > prior.minute) return;
  if (fact.minute < prior.observedAt || fact.minute < prior.deliveredAt) return false;
  return !!prior.reopened || (fact.minute > prior.observedAt && countOf(fact, item) !== prior.count) ||
    (!!hardship && hardship !== prior.hardship);
}

// A promise can need attention without a new observation. Cite the actual
// original reading in that case. Never invent a recent count or witness.
export function appealReview(actor, r, minute, quiet, hardship) {
  const news = reviewUpdate(actor, r, minute, quiet);
  if (hardship === undefined || !r.basedOn || r.askerId !== actor.id || !requestIsOpen(r) || minute > r.due) return news;
  const prior = r.appealReview;
  const deadline = r.due - minute <= 90;
  const reason = deadline && !prior?.deadline ? 'deadline' :
    hardship && hardship !== prior?.hardship ? 'hardship' : null;
  if (!reason) {
    if (news && (prior?.factId === news.factId || r.reviewedFact === news.factId)) return;
    if (news && prior?.factId === r.evidence && !news.material && !news.added && news.count === r.basedOn.count) return;
    return news;
  }
  const evidence = currentUpdate(actor, r) ?? (r.evidence && {
    factId: r.evidence, count: r.basedOn.count, observedAt: r.basedOn.minute, original: true,
    account: 'The original request was based on a count of ' + r.basedOn.count + ' ' + r.item + '.'
  });
  if (evidence) return { ...evidence, reason };
}
