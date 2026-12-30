// node tools/agency-trials.mjs save.json|--demo [variants=1] [days=30] [arms=off,routines,recall,open,full] [first=0] [ordinary|none] [trace.jsonl] [--paced] [--choices] [--recent]
// Entirely offline. Run each arm from the same save, including the 7F walk.
// 'open' offers the full pilot, with a goal reviewer who always keeps time open.
// --meals adds hourly stock, meals, spoilage and high-hunger menus to the log.
// --salt-path follows the spring through the moot, construction, deliveries and use.
// --civic-path records all moot outcomes, including hall and doorstep ballots.
// --stage=food|commitment|rounds isolates the 7H changes in a full pilot.
// --response=consistent repeats the separate six-pair sensitivity test.
// --response=attendance or --response=ballots changes just one of its two
// choices, so a change in turnout can be distinguished from a change of vote.
// --response=recorded samples attendance and votes from eight pre-pilot
// non-housing moots. This is a high-turnout, high-support comparison only.
// It changes only the offline stand-in, never the underlying choices.
// --paced simulates the standard day/night clock and action reservation
// limits. No network, API latency or provider token refunds are simulated.
import assert from 'node:assert/strict';
import { createWriteStream, readFileSync } from 'node:fs';
import { availableActions, createVillage, locationsOf, startChosen, stepVillage } from '../sim.mjs';
import { shapeActionMenu } from '../engine/action-menu.mjs';
import { configureAgency } from '../engine/agency-mode.mjs';
import { villageTime } from '../engine/calendar.mjs';
import { clockPace } from '../engine/clock.mjs';
import { quirk } from '../engine/happenings.mjs';
import { collectionVisit } from '../engine/moot-round.mjs';
import { personalActivity, supplyDecision } from '../engine/own-time.mjs';
import { choosePursuit, offerPursuit } from '../engine/pursuits.mjs';
import { defaultSaltPlan, validateSaltPlan } from '../engine/salt-plan.mjs';
import { weatherAt } from '../engine/seasons.mjs';
import { estimateActionTokens } from '../action-turns.mjs';
import { actionBody } from '../decisions.mjs';
import { mulberry, standinChoice } from './interest.mjs';

const paced = process.argv.includes('--paced'), allChoices = process.argv.includes('--choices');
const mealsLog = process.argv.includes('--meals');
const saltPath = process.argv.includes('--salt-path');
const civicPath = process.argv.includes('--civic-path');
const stageFlag = process.argv.find(v => v.startsWith('--stage='));
const stage = stageFlag?.slice(8);
const responseFlag = process.argv.find(v => v.startsWith('--response='));
const response = responseFlag?.slice('--response='.length) ?? 'standard';
assert.ok(['standard', 'consistent', 'attendance', 'ballots', 'recorded'].includes(response));
const attendOnPosition = response === 'consistent' || response === 'attendance';
const voteOnPosition = response === 'consistent' || response === 'ballots';
assert.ok(!stageFlag || ['food','commitment','rounds'].includes(stage));
const recent = process.argv.includes('--recent') ?
  JSON.parse(readFileSync(new URL('./agency-policy.json', import.meta.url), 'utf8')) : undefined;
const [file, variants = '1', days = '30', list = 'off,routines,recall,open,full', first = '0', salt = 'ordinary', log] =
  process.argv.slice(2).filter(v => !['--paced', '--choices', '--recent', '--meals', '--salt-path', '--civic-path',
    responseFlag, stageFlag].includes(v));
assert.ok(!mealsLog || log, 'Supply a new JSONL file for --meals');
assert.ok(file, 'Supply a pre-discovery save or --demo to found a new offline village');
const snapshot = file === '--demo' ? createVillage(26111, { happenings: true, interests: true }) :
  JSON.parse(readFileSync(file, 'utf8'));
assert.ok(snapshot.world.happenings && snapshot.world.interests && !snapshot.world.salt?.spring);
assert.ok([variants, days, first].every(n => Number.isSafeInteger(+n) && +n >= 0) && +variants && +days);
assert.ok(['ordinary', 'none'].includes(salt));
const arms = list.split(',');
assert.ok(arms.every(mode => ['off', 'routines', 'recall', 'open', 'full'].includes(mode)));
const trace = log && createWriteStream(log, { flags: 'wx' }), DAY = 1440;
const average = (n, d) => +(n / (d || 1)).toFixed(2);
const addDay = (m, id, day) => { if (!m.has(id)) m.set(id, new Set()); m.get(id).add(day); };
const countRepeat = m => [...m.values()].filter(d => d.size > 1).length;
const countReturning = m => new Set([...m].filter(([, d]) => d.size > 1).map(([id]) => id.split('|')[0])).size;

// Mirror the rolling hour and burst allowance in action-turns.mjs. The
// live system replaces reservations with provider usage after the reply.
function allowance() {
  const cap = 480000, log = [], user = new Map();
  let used = 0, time = 0, debt = 0, high = 0, personal = 0, peakDebt = 0, waits = 0;
  return {
    advance(minute) {
      const { seconds } = clockPace(minute - 1, { VILLAGE_CLOCK_MODE: 'day-night' });
      time += seconds;
      debt = Math.max(0, debt - seconds * cap / 3600);
      while (log[0]?.time <= time - 3600) {
        const { id, charge } = log.shift();
        used -= charge;
        user.set(id, user.get(id) - charge);
      }
    },
    take(id, charge) {
      const amount = (user.get(id) ?? 0) + charge;
      const exhausted = used + charge > cap ? 'hour' : amount > (id === 'robin' ? 60000 : 48000) ? 'resident' :
        debt + charge > Math.max(charge, cap / 4) ? 'burst' : null;
      if (exhausted) {
        waits++;
        return { exhausted, charge, resident: amount - charge, village: used, burst: Math.round(debt) };
      }
      log.push({ time, id, charge });
      used += charge;
      debt += charge;
      user.set(id, amount);
      high = Math.max(high, used);
      personal = Math.max(personal, amount);
      peakDebt = Math.max(peakDebt, debt);
      return null;
    },
    summary: () => ({ peakHour: high, peakResident: personal, peakBurst: Math.round(peakDebt), waitMinutes: waits })
  };
}

// The January save contains eight non-cottage sittings with 119 of 137
// adult places taken and 99 votes for, two against and 18 abstentions.
// The same distribution applies to every motion, independent of the
// resident's prior view. Keep these draws separate from the action RNG.
function recordedChoice(actor, state, variant, candidates, id) {
  const { world: w } = state, option = candidates.get(id);
  const draw = key => quirk(actor, 'recorded-' + variant + '-' + key);
  if (option.kind === 'ballot') {
    const roll = draw(option.mootId + '-' + option.proposalKey) * 119;
    const vote = roll < 99 ? 'support' : roll < 101 ? 'oppose' : 'abstain';
    return [...candidates].find(([, o]) => o.kind === 'ballot' && o.choice === vote)[0];
  }
  if (!candidates.has('meeting:hall')) return id;
  // One draw per resident per sitting, even if they reconsider several times.
  if (draw('attend-' + w.moot.at) < 119 / 137) return 'meeting:hall';
  if (id !== 'meeting:hall' || candidates.size <= 1) return id;
  const other = new Map(candidates);
  other.delete('meeting:hall');
  const random = mulberry(Math.floor(draw('otherwise-' + w.minute) * 2 ** 32));
  return standinChoice(actor, state, other, random, recent);
}

function run(variant, mode) {
  const state = structuredClone(snapshot), w = state.world, start = w.minute;
  const random = mulberry(977 + variant * 131);
  const budget = paced && allowance();
  w.seed = (w.seed + 7919 * variant) >>> 0;
  w.explorationEnabled = true;
  configureAgency(w, mode === 'open' ? 'full' : mode);
  if (stage) {
    assert.equal(mode, 'full');
    w.commitmentsEnabled = stage !== 'food';
    w.ballotRoundsEnabled = stage === 'rounds';
  }
  w.saltPlan ??= validateSaltPlan({ ...defaultSaltPlan(), enabled: true }, w);
  w.saltRevision ??= 1;
  assert.ok(w.saltPlan.enabled);
  if (salt === 'none') w.saltPlan.springChance = 0;
  const previous = { ...w.salt?.springSearches };
  const r = { start: villageTime(start), variant, mode, salt, adults: state.actors.length,
    decisions: 0, tokens: 0, recalled: 0, checks: 0, reviews: 0, supply: 0, conversations: 0, available: 0, offered: 0,
    sessions: 0, walksOffered: 0, walks: 0, goalOffers: 0, plans: 0, revised: 0, paused: 0, resumed: 0, finished: 0, abandoned: 0,
    planShown: 0, planChosen: 0, followed: 0, interrupted: 0, stories: 0, answered: 0, heardThenWent: 0,
    hungryMornings: 0, missedBreakfasts: 0, longHunger: 0, promisesKept: 0, promisesBroken: 0 };
  const visits = new Map(), routes = new Map(), follow = new Map(), habits = new Map(), planners = new Set();
  const byPerson = new Map(), slots = new Map(), goalsSeen = new Map(), firstHeard = new Map();
  const pending = new Map();
  const missed = { actionable: 0, attempted: 0, duringWalk: 0, duringStory: 0, duringPastime: 0 };
  const works = { houseOffers: 0, houseProposals: 0, houseAgreedDay: '', housePostponed: 0, houseRejected: 0,
    boilOffers: 0, prospectOffers: 0, mineOffers: 0, mineProposals: 0, mineAgreedDay: '', minePostponed: 0,
    mineRejected: 0, digOffers: 0 };
  const since = event => event ? Math.ceil((event.minute - start) / DAY) : '';
  const sittings = new Set(), rounds = new Set(), rescued = new Set(), mootPlanners = new Set();
  const civic = { motions: 0, tooFew: 0, split: 0, rejected: 0, approved: 0,
    hallVotes: 0, collectedVotes: 0, declaredVotes: 0, consistentVotes: 0,
    forVotes: 0, againstVotes: 0, abstentions: 0, missingVotes: 0,
    closedRounds: 0, reached: 0, rescuedMotions: 0, resolvedAfterRound: 0,
    houseDecisions: 0, houseQuorumMisses: 0, houseNoMajority: 0, houseRescued: 0,
    mineDecisions: 0, mineQuorumMisses: 0, mineRescued: 0,
    intentions: 0, keptIntentions: 0, appeals: 0, ballotTokens: 0,
    changedAttendance: 0, changedVotes: 0,
    toldFinds: 0, verifiedFinds: 0, roundsWithVotes: 0, calls: 0, couriers: 0 };
  let exploring = 0, provisions = 0, work = 0, meals = 0;
  let living = 0, sleeping = 0, night = 0, opportunity = 0, company = 0, interests = 0, hunger = 0, cold = 0, samples = 0, morale = 0, stamina = 0;
  const note = (id, minute, stage, detail) => trace?.write(JSON.stringify({ variant, mode, salt, id,
    time: villageTime(minute), day: Math.ceil((minute - start) / DAY), stage, ...detail }) + '\n');
  function review(actor) {
    // The surrogate cannot read prose. Keep ordinary goals intact and, at
    // most once per three days, sample uniformly across the legal responses,
    // including leaving time open. Never consume the action or world RNG.
    const window = Math.floor((w.minute - start) / (3 * DAY));
    if (w.minute - (goalsSeen.get(actor.id) ?? -Infinity) < 3 * DAY) return;
    const offer = offerPursuit(actor, w);
    if (!offer) return;
    goalsSeen.set(actor.id, w.minute);
    r.goalOffers++;
    const index = Math.floor(quirk(actor, 'review-' + variant + '-' + window) * offer.options.length);
    const choice = mode === 'open' ? 'keep' : offer.options[index].id;
    const result = choosePursuit(actor, w, offer, choice, null);
    if (!result) return;
    const key = { start: 'plans', revise: 'revised', abandon: 'abandoned', pause: 'paused', resume: 'resumed', finish: 'finished' }[result.action];
    r[key]++;
    planners.add(actor.id);
    note(actor.id, w.minute, result.action, { choice, name: actor.name, question: actor.agency.pursuit.text });
  }
  function decide(a, visit) {
    if (!visit && (mode === 'full' || mode === 'open')) review(a);
    const diagnostics = {}, feasible = availableActions(a, state, diagnostics);
    const { menu, context, audit } = shapeActionMenu(a, state, feasible, diagnostics.ownTrade);
    // Same category policy and deliberate scouting exclusion as the 7F study.
    const candidates = new Map([...menu].filter(([id]) => !id.startsWith('salt:scout:')));
    if (!candidates.size) return;
    const body = actionBody(a, w, menu, locationsOf(state.map, state.actors), weatherAt(w.minute, state.map.seed).text, context, audit);
    const estimate = estimateActionTokens(body);
    const blocked = budget && budget.take(a.id, estimate);
    if (blocked) {
      note(a.id, w.minute, 'rateLimit', { ...blocked, name: a.name, hunger: a.needs.hunger, reason: a.action.why,
        due: Object.values(a.helpBook ?? {}).filter(p => p.helperId === a.id && p.status === 'accepted').map(p => p.due - w.minute),
        last: a.action.previous?.label, canEat: [...menu.values()].some(o => o.kind === 'food') });
      return;
    }
    const originalChoice = standinChoice(a, state, candidates, random, recent);
    let id = originalChoice;
    if (response === 'recorded') {
      const other = recordedChoice(a, state, variant, candidates, id);
      if (other !== id) note(a.id, w.minute, candidates.get(id).kind === 'ballot' ? 'changeBallot' : 'changeAttendance',
        { from: id, to: other });
      id = other;
    } else if (attendOnPosition || voteOnPosition) {
      // As in the earlier diagnostic, a stated objection matters just as
      // much as support. Do not create positions or decide for the undecided.
      const vote = candidates.get(id), current = p => p?.positions?.[a.id]?.position;
      const definite = value => value === 'support' || value === 'oppose';
      if (attendOnPosition && w.moot && candidates.has('meeting:hall') && w.proposals.some(p => p.saltWork && definite(current(p)))) {
        if (id !== 'meeting:hall') note(a.id, w.minute, 'changeAttendance', { from: id });
        id = 'meeting:hall';
      }
      if (voteOnPosition && vote.kind === 'ballot' && vote.proposalKey.startsWith('salt:')) {
        const p = (w.ballotRound ?? w.moot).agenda.find(p => p.key === vote.proposalKey);
        const stance = current(p);
        if (definite(stance) && stance !== vote.choice) {
          note(a.id, w.minute, 'changeBallot', { key: p.key, from: vote.choice, to: stance });
          id = [...candidates].find(([, o]) => o.kind === 'ballot' && o.proposalKey === p.key && o.choice === stance)[0];
        }
      }
    }
    if (civicPath && id !== originalChoice) {
      if (menu.get(id).kind === 'ballot') civic.changedVotes++;
      else civic.changedAttendance++;
    }
    if (civicPath && menu.get(id).kind === 'ballot') civic.ballotTokens += estimate;
    if (saltPath) for (const key of menu.keys()) {
      const task = key.match(/^(?:civic:raise:salt:(house|mine)|salt:(boil|prospect|dig)):/);
      if (task) works[(task[1] ?? task[2]) + 'Offers']++;
    }
    if (mealsLog && a.needs.hunger >= 65) note(a.id, w.minute, 'mealOptions', {
      hunger: Math.round(a.needs.hunger), selected: id,
      meals: [...menu.keys()].filter(k => menu.get(k).kind === 'food'),
      feasible: [...feasible.keys()].filter(k => feasible.get(k).kind === 'food'),
    });
    if (allChoices && trace) note(a.id, w.minute, 'choice', { name: a.name, choice: id, charge: estimate, reason: a.action.why });
    if (visit) {
      r.tokens += estimate;
      const before = a.action;
      const result = startChosen(a, state, id, { id: String(++r.decisions) });
      assert.equal(result.ballot.via, 'messenger');
      assert.equal(a.action, before);
      return;
    }
    if (trace || paced) for (const promise of Object.values(a.helpBook ?? {})) {
      if (promise.helperId !== a.id || promise.status !== 'accepted' || promise.due < w.minute) continue;
      const stats = pending.get(promise.id) ?? { choices: 0, feasible: 0, started: 0, walks: 0, stories: 0, pastimes: 0 };
      stats.choices++;
      if ([...menu.values()].some(o => o.commitmentId === promise.id)) stats.feasible++;
      const selected = menu.get(id);
      if (selected.commitmentId === promise.id) stats.started++;
      if (selected.pastime === 'explore') stats.walks++;
      if (selected.walkStory) stats.stories++;
      if (selected.pastime) stats.pastimes++;
      pending.set(promise.id, stats);
    }
    r.tokens += estimate;
    if (audit.recall) r.recalled++;
    if (audit.ownTime.possible) r.available++;
    if (audit.ownTime.offered) r.offered++;
    if ([...menu.values()].some(o => o.pastime === 'explore')) r.walksOffered++;
    if (audit.pursuit?.follow) r.planShown++;
    assert.ok(startChosen(a, state, id, { id: String(++r.decisions), pastimes: diagnostics.pastimes }));
    const action = a.action;
    if (action.pursuitKey) r.planChosen++;
    if (action.kind === 'inspect') r.checks++;
    if (action.kind === 'review') r.reviews++;
    if (supplyDecision(action)) r.supply++;
    if (action.kind === 'conversation') r.conversations++;
    if (audit.ownTime.offered) slots.set(a, { action, end: w.minute + 60 });
    if (action.pastime === 'explore') note(a.id, w.minute, 'set out', { name: a.name, target: action.target,
      following: !!action.pursuitKey, evidence: action.walkEvidence });
  }
  const recordedBacking = new Map();
  function observe() {
    if (budget) budget.advance(w.minute);
    if (trace && civicPath && saltPath && w.salt?.spring && w.minute % 20 === 1) {
      for (const p of w.proposals) {
        if (!p.saltWork) continue;
        const views = Object.values(p.positions ?? {});
        const info = { key: p.key, since: p.since, adults: state.actors.length, support: p.supporters.length,
          oppose: views.filter(v => v.position === 'oppose').length, heard: p.heard.length,
          undecided: views.filter(v => v.position === 'undecided').length,
          projects: w.projects.length, moot: w.moot?.at, due: w.ballotRound?.end };
        const signature = JSON.stringify(info);
        if (signature === recordedBacking.get(p.key)) continue;
        recordedBacking.set(p.key, signature);
        note(p.by, w.minute, 'backing', info);
      }
    }
    if (mealsLog && w.minute % 60 === 0) {
      const { bread, flour, grain, wood, cooked, preserved, fish, game, meat } = w.supplies;
      note(null, w.minute, 'pantry', { bread, flour, grain, wood, cooked, preserved, fish, game, meat,
        hungry: state.actors.filter(a => a.needs.hunger >= 85).map(a => a.id) });
    }
    for (const a of state.actors) {
      const visit = w.ballotRound && collectionVisit(a, state);
      if (visit || a.action.kind === 'waiting') decide(a, visit);
      const slot = slots.get(a), action = a.action;
      if (!byPerson.has(a.id)) byPerson.set(a.id, { id: a.id, home: a.home, lived: 0, free: 0, interests: 0, afternoons: new Set() });
      const p = byPerson.get(a.id);
      p.lived++;
      living++;
      if (slot?.action === action && slot.end > w.minute) {
        opportunity++; p.free++;
        if (w.minute % DAY >= 720 && w.minute % DAY < 1080) p.afternoons.add(Math.floor(w.minute / DAY));
      }
      if (action.kind === 'rest' && action.phase === 'working') {
        sleeping++;
        if (w.minute % DAY >= 1260 || w.minute % DAY < 340) night++;
      }
      if (a.needs.hunger >= 85) {
        hunger++;
        p.hungry = (p.hungry ?? 0) + 1;
        if (p.hungry === 120) {
          r.longHunger++;
          note(a.id, w.minute, 'hungry', { action: action.kind, basis: action.basis?.kind,
            label: action.label, target: action.target, hunger: a.needs.hunger });
        }
      } else p.hungry = 0;
      if (a.needs.cold >= 70) cold++;
      if (action.basis?.kind === 'fresh') {
        const type = personalActivity(action);
        if (type === 'interest' || type === 'follow') { interests++; p.interests++; }
        if (action.pastime === 'explore') exploring++;
        if (supplyDecision(action)) provisions++;
        if (type === 'company' || type === 'story') company++;
      }
      if (action.kind === 'work') work++;
      if (action.kind === 'food') meals++;
      const session = a.interestHistory?.sessions?.at(-1);
      if (session?.minute === w.minute && action.basis?.kind === 'fresh') {
        r.sessions++;
        addDay(habits, a.id + '|' + session.key, Math.floor(w.minute / DAY));
      }
      if (w.minute % 60 === 0) {
        stamina += a.stamina; morale += a.morale; samples++;
      }
    }
  }
  function report(day) {
    const people = [...byPerson.values()], households = new Map(), s = w.salt;
    for (const p of people) {
      if (!households.has(p.home)) households.set(p.home, { lived: 0, free: 0 });
      const h = households.get(p.home);
      h.free += p.free; h.lived += p.lived;
      note(p.id, w.minute, 'time', { home: p.home, lived: p.lived, free: p.free, interests: p.interests, afternoons: p.afternoons.size });
    }
    const spread = [...households.values()].map(p => average(p.free * DAY, p.lived)).sort((a,b) => a-b);
    const duration = n => average(n * DAY, living);
    assert.ok(r.followed <= r.planChosen && r.planChosen <= r.planShown && r.planShown <= r.walksOffered);
    if (mode !== 'full') assert.equal(r.plans + r.followed, 0);
    if (salt === 'none') assert.ok(!s.spring);
    assert.equal((s.springSearches?.scouting ?? 0) - (previous.scouting ?? 0), 0);
    const row = { ...r, days: day, remaining: state.actors.length, opportunity: duration(opportunity),
      homeMin: spread[0], homeMedian: spread[Math.floor(spread.length / 2)], homeMax: spread.at(-1),
      noAfternoon: people.filter(p => !p.afternoons.size).length, noInterests: people.filter(p => !p.interests).length,
      interestMinutes: duration(interests), companyMinutes: duration(company), restMinutes: duration(sleeping), nightRest: duration(night),
      hungryMinutes: duration(hunger), coldMinutes: duration(cold), stamina: average(stamina, samples), morale: average(morale, samples),
      repeatInterest: countReturning(habits), explorers: visits.size, repeatWalk: countRepeat(visits),
      samePlace: countReturning(routes), planners: planners.size, followers: new Set([...follow.keys()].map(k => k.split('|')[0])).size,
      repeatPlan: countReturning(follow),
      springDay: s.spring ? Math.ceil((s.spring.minute - start) / DAY) : '', method: s.spring?.method ?? '',
      ...(recent && { profile: 'recent' }),
      ...(saltPath && { ...works, houseDay: since(s.built.house), boiled: s.boiled, prospects: s.tried.prospect,
        seamDay: since(s.seam), mineDay: since(s.built.mine), mined: s.mined, delivered: s.delivered, used: s.used }),
      ...(civicPath && { stage: stage ?? 'default', response, moots: sittings.size, rounds: rounds.size,
        quorumRecovered: rescued.size, mootPlanners: mootPlanners.size, ...civic }),
      walkSearches: (s.springSearches?.exploration ?? 0) - (previous.exploration ?? 0),
      ...(budget && { ...budget.summary(), walkMinutes: duration(exploring), otherInterests: duration(interests - exploring),
        otherKinds: average([...habits.keys()].filter(key => !key.endsWith('|explore')).length, people.length),
        supplyMinutes: duration(provisions), workMinutes: duration(work), mealMinutes: duration(meals), ...missed }) };
    return row;
  }
  const results = [];
  for (let day = 1; day <= +days && state.actors.length; day++) {
    const events = stepVillage(state, { minutes: DAY, externalActions: true, observe, allowImmigration: false });
    for (const { minute, actorIds, outcome: o, text } of events) {
      if (!o) continue;
      if (civicPath && o.civic) {
        if (o.civic === 'position' && o.proposalKey.startsWith('salt:')) {
          note(actorIds[0], minute, 'position', { key: o.proposalKey, position: o.position });
        }
        if (o.civic === 'intention') {
          civic.intentions++;
          mootPlanners.add(actorIds[0]);
        }
        if (o.civic === 'keptIntention') civic.keptIntentions++;
        if (o.civic === 'appeal') civic.appeals++;
        if (o.civic === 'discovery') civic.toldFinds++;
        if (o.civic === 'verified') civic.verifiedFinds++;
        if (o.civic === 'messenger') civic.couriers++;
        if (o.civic === 'round') {
          civic.closedRounds++;
          if (o.collected) civic.roundsWithVotes++;
          civic.calls += o.visited;
        }
        if (o.civic === 'adjourned') rounds.add(o.mootId);
        if (o.civic === 'resolution') {
          sittings.add(o.mootId);
          civic.motions++;
          const house = o.proposalKey === 'salt:house', mine = o.proposalKey === 'salt:mine';
          if (house) civic.houseDecisions++;
          if (mine) civic.mineDecisions++;
          if (o.reason === 'too few attended') {
            civic.tooFew++;
            if (house) civic.houseQuorumMisses++;
            if (mine) civic.mineQuorumMisses++;
          }
          if (o.reason === 'no majority') { civic.split++; if (house) civic.houseNoMajority++; }
          if (o.status === 'rejected') civic.rejected++;
          if (['agreed','enacted'].includes(o.status)) civic.approved++;
          if (rounds.has(o.mootId) && o.status !== 'postponed') civic.resolvedAfterRound++;
          civic.forVotes += o.support;
          civic.againstVotes += o.oppose;
          civic.abstentions += o.abstain;
          civic.missingVotes += o.missing;
          assert.equal(new Set(o.ballots.map(b => b.actorId)).size, o.ballots.length);
          assert.equal(o.support + o.oppose + o.abstain, o.ballots.length);
          const voters = new Set([...o.attendees, ...o.ballots.map(b => b.actorId)]);
          if (o.status !== 'postponed') assert.ok(voters.size >= o.quorum && !o.missing);
          if (voters.size >= o.quorum) civic.reached++;
          if (o.attendees.length < o.quorum && voters.size >= o.quorum) {
            rescued.add(o.mootId);
            civic.rescuedMotions++;
            if (house) civic.houseRescued++;
            if (mine) civic.mineRescued++;
          }
          for (const b of o.ballots) {
            civic[b.via === 'messenger' ? 'collectedVotes' : 'hallVotes']++;
            const position = o.positions.find(p => p.actorId === b.actorId)?.position;
            if (['support','oppose'].includes(position)) {
              civic.declaredVotes++;
              if (position === b.choice) civic.consistentVotes++;
            }
          }
          note(o.by, minute, 'resolution', { text, key: o.proposalKey, moot: o.mootId, reason: o.reason,
            status: o.status, quorum: o.quorum, attended: o.attendees.length, voters: voters.size,
            support: o.support, oppose: o.oppose, abstain: o.abstain, missing: o.missing });
        } else if (['intention','keptIntention','appeal','discovery','verified','messenger','adjourned','round'].includes(o.civic)) {
          note(actorIds[0], minute, o.civic, { text, key: o.proposalKey, moot: o.mootId });
        }
      }
      if (saltPath) {
        if (o.salt?.found || o.salt?.task === 'built') note(actorIds[0], minute, 'salt', { text, ...o.salt });
        if (o.proposalKey === 'salt:house' || o.proposalKey === 'salt:mine') {
          const key = o.proposalKey.slice(5);
          if (o.civic === 'proposal') works[key + 'Proposals']++;
          if (o.civic === 'resolution') {
            if (o.status === 'agreed') works[key + 'AgreedDay'] = day;
            if (o.status === 'rejected') works[key + 'Rejected']++;
            if (o.status === 'postponed') works[key + 'Postponed']++;
          }
          if (o.civic === 'proposal' || o.civic === 'resolution') note(o.by ?? actorIds[0], minute, 'saltMoot',
            { key, text, civic: o.civic, status: o.status, reason: o.reason });
        }
      }
      if (mealsLog) {
        if (o.foodReserve) note(actorIds[0], minute, 'dawn', { text, reserve: o.foodReserve,
          hungryAdults: o.hungryAdults, missedBreakfasts: o.missedBreakfasts });
        else if (o.hungry) note(actorIds[0], minute, 'breakfast', { text, missedBreakfasts: o.hungry });
        else if (o.meal || o.spoiled) note(actorIds[0], minute, o.meal ? 'meal' : 'spoiled', { text });
      }
      if (o.exploration || o.interruptedWalk || o.walkStory || o.happening === 'gossip' && o.learnedBy)
        note(actorIds[0], minute, o.happening, { text, walk: o.exploration, story: o.walkStory, listener: o.learnedBy });
      if (o.exploration && o.actionTraceId != null) {
        const { target, pursuit } = o.exploration, [id] = actorIds, when = Math.floor(minute / DAY);
        r.walks++;
        addDay(visits, id, when);
        addDay(routes, id + '|' + target, when);
        if (pursuit) { r.followed++; addDay(follow, id + '|' + pursuit, when); }
        if (firstHeard.delete(id + '|' + target)) r.heardThenWent++;
      }
      if (o.interruptedWalk) r.interrupted++;
      if (o.walkStory?.shared) {
        r.stories++;
        if (o.walkStory.action === 'answerWalk') r.answered++;
        firstHeard.set(o.learnedBy + '|' + o.walkStory.site, minute);
      }
      if (o.foodReserve) { r.hungryMornings += o.hungryAdults; r.missedBreakfasts += o.missedBreakfasts; }
      if (o.verb === 'kept') r.promisesKept++;
      if (o.verb === 'broken') {
        r.promisesBroken++;
        const before = pending.get(o.requestId);
        if (before?.feasible) missed.actionable++;
        if (before?.started) missed.attempted++;
        if (before?.walks) missed.duringWalk++;
        if (before?.stories) missed.duringStory++;
        if (before?.pastimes) missed.duringPastime++;
        note(o.terms.helperId, minute, 'missed', { job: o.terms.job, ...before });
      }
      if (['kept', 'broken', 'release'].includes(o.verb)) pending.delete(o.requestId);
    }
    if (day === 30 || day === +days || !state.actors.length) results.push(report(day));
  }
  return results;
}

function csv(value) {
  const s = String(value);
  return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}
let header = true;
for (let v = +first; v < +first + +variants; v++) for (const mode of arms) {
  for (const row of run(v, mode)) {
    if (header) console.log(Object.keys(row).join(','));
    header = false;
    console.log(Object.values(row).map(csv).join(','));
  }
}
trace?.end();
