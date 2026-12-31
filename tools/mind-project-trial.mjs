// Offline only. node tools/mind-project-trial.mjs SAVE quiet|projects [days] [seed] [--raw] [--no-summer]
// With 'quiet' the first July also branches for a matched 30-day summer
// trial. The private snapshot stays in memory and no model is contacted.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { availableActions, startChosen, stepVillage } from '../sim.mjs';
import { collectionVisit } from '../engine/moot-round.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { currentFood } from '../engine/arrival-food.mjs';
import { HUNGRY_AT_DAWN } from '../engine/nutrition.mjs';
import { dateOf, villageTime } from '../engine/calendar.mjs';
import { offerPursuit, choosePursuit } from '../engine/pursuits.mjs';
import { offerCraft, chooseCraft } from '../engine/craft-projects.mjs';
import { buildSheet, sheetReady } from '../engine/character-sheet.mjs';
import { configureMindRebuild } from '../engine/agency-mode.mjs';
import { likes } from '../engine/pastimes.mjs';
import { quirk } from '../engine/happenings.mjs';
import { mulberry, standinChoice } from './interest.mjs';

const DAY = 1440;
const [path, mode, duration = '365', seed = '977'] = process.argv.slice(2);
assert.ok(['quiet','projects'].includes(mode) && Number.isSafeInteger(+duration) && +duration > 0);
const { map, world, actors } = JSON.parse(readFileSync(path, 'utf8'));
const profile = JSON.parse(readFileSync(new URL('./agency-policy.json', import.meta.url), 'utf8'));
// Give the stand-in the ordinary gift rate for the new, directed offer.
for (const table of [profile.overall, ...Object.values(profile.buckets)])
  if (table['matter:gift:to']) table['matter:projectGift:to'] = table['matter:gift:to'];
const state = { map, world, actors, fixedPopulation: true };
configureMindRebuild(world, mode);
for (const a of actors) {
  a.sheet = { ...buildSheet(a, world), reviewed: true, reviewRevision: 1 };
  assert.ok(sheetReady(a, world));
}
stepVillage(state, { minutes: 0 });
const log = data => console.log(JSON.stringify(data));
const add = (t, k, v = 1) => { t[k] = (t[k] ?? 0) + v; };
const childCount = w => Object.values(w.cottages).reduce((n, c) => n + (c.children?.length ?? 0), 0);
const population = [actors.length, childCount(world)];
const tally = () => ({ foodLow: Infinity, sharedLow: Infinity, woodLow: Infinity,
  byAdult: Object.fromEntries(actors.map(a => [a.id, {}])) });
const plus = (t, a, k, n) => { add(t, k, n); add(t.byAdult[a.id], k, n); };

function run(state, days, arm, branch = false) {
  const { world: w, actors: people } = state, start = w.minute;
  configureMindRebuild(w, arm);
  const reviewed = new Set(), made = new Set(), settled = new Set(), first = new Map();
  const stats = tally(), firstMonth = tally();
  let summer, summerSeed, trace = 0, reviewId = 0, day;
  const homes = [...new Set(people.map(a => a.home))];
  const recent = new Map(), high = new Map();
  const raw = process.argv.includes('--raw');
  const draw = (a, label, rows) => {
    const x = quirk(a, seed + ':' + label + ':' + Math.floor(day / 3));
    // The initial comparison used the raw quirk. Mix adjacent review
    // windows in sensitivity runs so their draws are less correlated.
    const r = raw ? x : mulberry(x * 4294967296)();
    return rows[Math.floor(r * rows.length)];
  };
  function review(a) {
    // Separate deterministic draws. No simulated reviewer reads prose or
    // rewards a completed project. A pass and a decision to keep both count.
    const slot = a.id + ':' + Math.floor(day / 3);
    if (reviewed.has(slot)) return;
    reviewed.add(slot);
    const walk = offerPursuit(a, w);
    if (walk) choosePursuit(a, w, walk, draw(a, 'walk', walk.options).id, null);
    const offer = offerCraft(a, state, likes);
    if (!offer) return;
    plus(stats, a, 'reviewOffers');
    const action = draw(a, 'craft', offer.actions);
    const recipient = draw(a, 'who', ['self', ...offer.people.map(([id]) => id)]);
    const choice = { action, recipient, piece: draw(a, 'piece', offer.pieces).id, goalId: '',
      purpose: recipient === 'self' ? 'I would like to make this for myself.' : 'I would like to make a present.' };
    const result = chooseCraft(a, state, offer, choice, ++reviewId);
    if (result) plus(stats, a, result.action);
  }
  function observe() {
    const { readyDays } = currentFood(state);
    const pile = w.supplies.wood;
    const wood = homes.reduce((n, h) => n + (w.cottages[h]?.woodpile ?? 0), pile);
    assert.ok(readyDays >= 0 && pile >= 0);
    stats.foodLow = Math.min(stats.foodLow, readyDays);
    stats.sharedLow = Math.min(stats.sharedLow, pile);
    stats.woodLow = Math.min(stats.woodLow, wood);
    if (w.minute % DAY === 360) add(stats, 'coldHomes', w.coldHearths?.length ?? 0);
    if (!pile) add(stats, 'emptyWoodMinutes');
    for (const a of people) {
      const activity = a.action, p = a.agency?.craft;
      const hunger = a.needs.hunger;
      // Report the same prolonged spells as /admin separately from
      // early warnings. The latter count adult-minutes, even while eating.
      if (hunger >= 80) {
        plus(stats, a, 'minutesAt80');
        if (hunger >= HUNGRY_AT_DAWN) plus(stats, a, 'minutesAt85');
        if (w.hungerWatch?.since?.[a.id] === w.minute - 119) plus(stats, a, 'twoHourEpisodes');
        if (activity.projectKey) add(stats, 'duringProject');
        if (!high.has(a.id)) {
          const episode = { adult: a.id, from: w.minute, when: villageTime(w.minute), minutes: 0,
            before: recent.get(a.id)?.slice(-5) ?? [], current: activity.kind, actions: [] };
          high.set(a.id, episode);
          (stats.episodes ??= []).push(episode);
        }
        const episode = high.get(a.id);
        episode.minutes++;
        if (hunger >= HUNGRY_AT_DAWN) add(episode, 'minutesAt85');
        episode.peak = Math.max(Math.round(hunger * 10) / 10, episode.peak ?? 0);
      } else high.delete(a.id);
      if (activity.phase === 'working') {
        if (activity.kind === 'rest') plus(stats, a, 'restMinutes');
        if (['pastime','skill','skillWork','compose','song_lead'].includes(activity.kind)) plus(stats, a, 'activeInterest');
      }
      if (p?.object && !made.has(p.object)) {
        made.add(p.object);
        plus(stats, a, 'finished');
        if (!p.about) plus(stats, a, 'forSelf');
        if (first.has(p.id) && Math.floor(w.minute / DAY) !== first.get(p.id)) plus(stats, a, 'acrossDays');
      }
      if (p?.outcome?.to && !settled.has(p.object)) {
        settled.add(p.object);
        plus(stats, a, 'given');
        assert.equal(people.flatMap(t => t.keepsakes ?? []).filter(k => k.id === p.object).length, 1);
        assert.ok(people.find(t => t.id === p.outcome.to).keepsakes.some(k => k.id === p.object && k.from === a.id));
      }
      const visit = w.ballotRound && collectionVisit(a, state);
      if (!visit && activity.kind !== 'waiting') continue;
      if (!visit) review(a);
      const diagnostics = {}, feasible = availableActions(a, state, diagnostics);
      const { menu } = shapeActionMenu(a, state, feasible, diagnostics.ownTrade);
      if (!menu.size) continue;
      const row = stats.byAdult[a.id], next = row.choices ?? 0;
      // Use separate per-resident streams. One person's extra decision
      // cannot consume another person's next random number.
      const random = mulberry(Math.floor(quirk(a, seed + ':' + w.minute + ':' + next) * 4294967296));
      const id = standinChoice(a, state, menu, random, profile), chosen = menu.get(id);
      plus(stats, a, 'choices');
      const record = [w.minute, Math.round(hunger), chosen.kind, chosen.job ?? chosen.pastime ?? null,
        [...menu.values()].some(o => o.kind === 'food'), Boolean(chosen.projectKey)];
      const history = recent.get(a.id) ?? [];
      history.push(record);
      if (history.length > 6) history.shift();
      recent.set(a.id, history);
      if (high.has(a.id)) high.get(a.id).actions.push(record);
      if ([...feasible.values()].some(c => c.projectKey)) plus(stats, a, 'feasible');
      if ([...menu.values()].some(c => c.projectKey)) plus(stats, a, 'offered');
      if (chosen.projectKey) {
        plus(stats, a, 'chosen');
        if (chosen.continuation) plus(stats, a, 'continued');
        if (chosen.kind === 'pastime') {
          const today = Math.floor(w.minute / DAY);
          if (!first.has(a.agency.craft.id)) first.set(a.agency.craft.id, today);
          if (a.pastimes?.day === today && a.pastimes.sat === 2) plus(stats, a, 'third');
        }
      }
      assert.ok(startChosen(a, state, id, { id: String(++trace), pastimes: diagnostics.pastimes }));
    }
    w.haps?.say?.splice(0);
  }
  for (day = 0; day < days; day++) {
    const d = dateOf(w.minute);
    if (branch && d.month === 7 && d.day === 1 && days - day >= 30) {
      summer = structuredClone(state);
      summerSeed = w.seed;
    }
    const events = stepVillage(state, { minutes: DAY, externalActions: true, allowImmigration: false, observe });
    assert.deepEqual([people.length, childCount(w)], population);
    for (const { minute, outcome: o } of events) {
      if (o?.verb === 'broken') {
        add(stats, 'broken');
        const helper = o.terms?.helperId;
        if (helper && recent.get(helper)?.some(row => row[5] && row[0] <= minute)) add(stats, 'brokenNearProject');
      }
      if (o?.hungryAdults) add(stats, 'hungryAtDawn', o.hungryAdults);
      if (o?.missedBreakfasts) add(stats, 'missed', o.missedBreakfasts);
    }
    for (const a of people) {
      plus(stats, a, 'stamina', a.stamina);
      plus(stats, a, 'morale', a.morale);
    }
    if (day === 29) Object.assign(firstMonth, structuredClone(stats));
    if ((day + 1) % 60 === 0) console.error(arm, day + 1, 'days');
  }
  const report = (s, n) => {
    const { byAdult, ...counts } = s;
    log({ arm, seed, raw, day: villageTime(start), days: n, population, ...counts,
      minutesAt80: s.minutesAt80 ?? 0, minutesAt85: s.minutesAt85 ?? 0,
      twoHourEpisodes: s.twoHourEpisodes ?? 0, hungryAtDawn: s.hungryAtDawn ?? 0, missed: s.missed ?? 0,
      adultsOffered: Object.values(byAdult).filter(r => r.offered).length, byAdult });
  };
  if (days > 30) report(firstMonth, 30);
  report(stats, days);
  if (summer) {
    assert.equal(summer.world.seed, summerSeed);
    for (const level of ['quiet','projects']) run(structuredClone(summer), 30, level);
  }
}
run(state, +duration, mode, mode === 'quiet' && !process.argv.includes('--no-summer'));
